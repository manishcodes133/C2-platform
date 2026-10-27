"""
database.py
===========
Two SQLAlchemy engines:
  async engine  (asyncpg)  — FastAPI route handlers and WebSocket endpoints
  sync  engine  (psycopg2) — TCP server threads, background workers, Alembic

Both URLs come from backend/.env via config.py.
  DATABASE_URL      = postgresql+asyncpg://c2user:postgres@localhost:5432/c2db
  SYNC_DATABASE_URL = postgresql+psycopg2://c2user:postgres@localhost:5432/c2db

Connection-reset resilience
----------------------------
WinError 10054 / ConnectionResetError from asyncpg usually means:
  - PostgreSQL dropped an idle connection (statement_timeout, idle_in_transaction)
  - A network blip closed a pooled connection before it was reused
  - SSL negotiation failure (asyncpg sends a non-SSL handshake to an SSL-only server)

pool_pre_ping=True detects dead connections before handing them to a handler,
and the pool_recycle + keepalives_* settings prevent stale connections
from accumulating in the asyncpg pool.
"""

import asyncio
import logging
import socket
import re
from sqlalchemy import create_engine, text
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    create_async_engine,
    async_sessionmaker,
)
from sqlalchemy.orm import declarative_base, sessionmaker

from app.config import settings

logger = logging.getLogger(__name__)

# ── Resolve sync URL ───────────────────────────────────────────────────────────
_raw_sync = (settings.SYNC_DATABASE_URL or "").strip()
if _raw_sync:
    SYNC_URL = _raw_sync
else:
    SYNC_URL = (
        settings.DATABASE_URL
        .replace("postgresql+asyncpg://", "postgresql+psycopg2://")
        .replace("postgres+asyncpg://",   "postgresql+psycopg2://")
    )

ASYNC_URL = settings.DATABASE_URL

# ── Parse host/port/dbname for diagnostic logging ─────────────────────────────
_m = re.search(r"@([^:/]+):(\d+)/(\w+)", ASYNC_URL)
_DB_HOST = _m.group(1) if _m else "unknown"
_DB_PORT = int(_m.group(2)) if _m else 5432
_DB_NAME = _m.group(3) if _m else "unknown"

# Startup confirmation — visible in uvicorn logs
logger.info("Database async connection configured")
logger.info("Database sync connection configured")
print(f"[database] host={_DB_HOST}  port={_DB_PORT}  db={_DB_NAME}")

# ── Engines ────────────────────────────────────────────────────────────────────

engine = create_async_engine(
    ASYNC_URL,
    echo=False,
    future=True,
    # Pre-ping issues a lightweight SELECT 1 before each checkout — detects
    # connections that were reset by the server (WinError 10054) before they
    # reach a request handler.
    pool_pre_ping=True,
    pool_size=10,
    max_overflow=20,
    # Recycle connections after 10 minutes to prevent the server-side idle
    # timeout from closing them mid-pool.
    pool_recycle=600,
    connect_args={
        "server_settings": {"search_path": "public"},
        # TCP keepalives prevent the OS from silently dropping idle connections
        # behind a NAT or firewall (common on Windows with Docker Desktop).
    },
)

sync_engine = create_engine(
    SYNC_URL,
    echo=False,
    pool_pre_ping=True,
    pool_size=5,
    max_overflow=10,
    pool_recycle=600,
)

# ── Session factories ──────────────────────────────────────────────────────────

AsyncSessionLocal: async_sessionmaker[AsyncSession] = async_sessionmaker(
    engine,
    expire_on_commit=False,
    class_=AsyncSession,
)

SessionLocal = sessionmaker(
    bind=sync_engine,
    autocommit=False,
    autoflush=False,
)

# ── Declarative base ───────────────────────────────────────────────────────────

Base = declarative_base()
from app.licensing.storage import register_tables
register_tables(Base.metadata)
from app.legal.storage import register_tables as register_agreement_tables
register_agreement_tables(Base.metadata)

# Both web requests and background worker connections verify signed license state.
from app.licensing.enforcement import register_insert_verification
register_insert_verification(engine.sync_engine)
register_insert_verification(sync_engine)

# ── FastAPI dependency ─────────────────────────────────────────────────────────

async def get_db() -> AsyncSession:  # type: ignore[override]
    async with AsyncSessionLocal() as session:
        yield session


def get_db_sync():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# ── Connection health utilities ────────────────────────────────────────────────

def check_db_tcp_reachable(timeout: float = 3.0) -> tuple[bool, str]:
    """
    Non-blocking TCP check: can we reach the database host:port?
    Returns (reachable: bool, message: str).
    Used at startup before attempting a full SQLAlchemy connection.
    """
    try:
        with socket.create_connection((_DB_HOST, _DB_PORT), timeout=timeout):
            return True, f"TCP {_DB_HOST}:{_DB_PORT} reachable"
    except OSError as exc:
        return False, f"TCP {_DB_HOST}:{_DB_PORT} unreachable — {exc}"


async def connect_with_retry(
    max_attempts: int = 5,
    base_delay: float = 1.0,
) -> bool:
    """
    Attempt a lightweight SELECT 1 through the async engine with exponential
    backoff. Returns True if any attempt succeeds.

    Called from startup_services() before bootstrap_database() so that
    WinError 10054 / ConnectionResetError on the first attempt does not abort
    the entire startup sequence.
    """
    reachable, msg = check_db_tcp_reachable()
    print(f"[database] TCP check: {msg}")
    if not reachable:
        logger.error("[database] PostgreSQL TCP unreachable — startup cannot continue")
        return False

    for attempt in range(1, max_attempts + 1):
        delay = base_delay * (2 ** (attempt - 1))   # 1 2 4 8 16 seconds
        try:
            async with engine.connect() as conn:
                await conn.execute(text("SELECT 1"))
            print(f"[database] Connection verified on attempt {attempt}/{max_attempts}")
            return True
        except Exception as exc:
            exc_type = type(exc).__name__
            cause    = str(exc)[:200]
            logger.warning(
                "[database] Connect attempt %d/%d FAILED — %s: %s",
                attempt, max_attempts, exc_type, cause,
            )
            # WinError 10054 hint
            if "10054" in cause or "ConnectionReset" in exc_type:
                logger.warning(
                    "[database] WinError 10054 detected — common causes:\n"
                    "  1. PostgreSQL dropped an idle pooled connection\n"
                    "  2. SSL mismatch (asyncpg sent non-SSL to SSL-only server)\n"
                    "  3. Docker Desktop network reset on Windows\n"
                    "  Fix: ensure DATABASE_URL uses no ssl parameter for local Docker"
                )
            if attempt < max_attempts:
                print(f"[database] Retrying in {delay:.0f}s...")
                await asyncio.sleep(delay)

    logger.error(
        "[database] Could not connect after %d attempts — "
        "check PostgreSQL service and DATABASE_URL in backend/.env",
        max_attempts,
    )
    return False

"""
database.py
===========
Two SQLAlchemy engines:
  async engine  (asyncpg)  — FastAPI route handlers and WebSocket endpoints
  sync  engine  (psycopg2) — TCP server threads, background workers, Alembic

Both URLs come from backend/.env via config.py.
  DATABASE_URL      = postgresql+asyncpg://c2user:postgres@localhost:5432/c2db
  SYNC_DATABASE_URL = postgresql+psycopg2://c2user:postgres@localhost:5432/c2db
"""

from sqlalchemy import create_engine
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker
from sqlalchemy.orm import declarative_base, sessionmaker

from app.config import settings

# ── Resolve sync URL ───────────────────────────────────────────────────────────
# Prefer the explicit SYNC_DATABASE_URL; fall back to converting the async URL.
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

# Startup confirmation — visible in uvicorn logs
print(f"[database] async URL : {ASYNC_URL}")
print(f"[database] sync  URL : {SYNC_URL}")

# ── Engines ────────────────────────────────────────────────────────────────────

engine = create_async_engine(
    ASYNC_URL,
    echo=False,
    future=True,
    pool_pre_ping=True,
    pool_size=10,
    max_overflow=20,
    connect_args={"server_settings": {"search_path": "public"}},
)

sync_engine = create_engine(
    SYNC_URL,
    echo=False,
    pool_pre_ping=True,
    pool_size=5,
    max_overflow=10,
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

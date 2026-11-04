"""
Alembic migration environment
==============================
Loads DATABASE_URL from backend/.env via python-dotenv.
Converts async URL (asyncpg) → sync URL (psycopg2) automatically.
Prints the resolved URL at startup so you can verify it.
Protects PostGIS system tables from accidental drops.
"""

import os
import sys
from logging.config import fileConfig
from pathlib import Path

from sqlalchemy import engine_from_config, pool
from alembic import context

# ── Ensure the `app` package is importable when running alembic from backend/ ─
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

# ── Load backend/.env before importing any app modules ────────────────────────
try:
    from dotenv import load_dotenv
    _env_path = Path(__file__).resolve().parent.parent / ".env"
    load_dotenv(dotenv_path=_env_path, override=False)
    print(f"[alembic] Loaded .env from: {_env_path}")
except ImportError:
    print("[alembic] WARNING: python-dotenv not installed — relying on shell environment")

# ── Import models so autogenerate detects schema changes ──────────────────────
#
# Every SQLAlchemy model must be imported here (side-effect import) before
# Alembic reads `Base.metadata`, otherwise `alembic revision --autogenerate`
# will not see the tables and the diff will be incomplete.
#
# Rules for contributors:
#   • Single-file model modules → `import app.<module>`  (e.g. app.models)
#   • Per-module model packages → `import app.modules.<mod>.models`
#   • Do NOT import from anything that touches the event loop / network here.
#
from app.database import Base                     # noqa: E402
import app.models                                 # noqa: E402, F401  — core tables
import app.models_tracking                        # noqa: E402, F401  — asset tracking
import app.models_jammer                          # noqa: E402, F401  — jammer EW tables
import app.modules.vms.models                     # noqa: E402, F401  — VMS module
import app.modules.pids.models                    # noqa: E402, F401  — PIDS module

import app.modules.access_control.models          # noqa: E402, F401  — Access Control module
import app.modules.flood_light.models             # noqa: E402, F401  — Flood Light module
import app.modules.rule_engine.models             # noqa: E402, F401  — Rule Engine module

# ── Alembic config ─────────────────────────────────────────────────────────────
config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


# ── Resolve sync DATABASE_URL ──────────────────────────────────────────────────

def _get_sync_url() -> str:
    """
    Resolution order:
      1. SYNC_DATABASE_URL env var  (explicit psycopg2 URL — preferred)
      2. DATABASE_URL env var       (auto-convert asyncpg → psycopg2)
      3. sqlalchemy.url in alembic.ini  (last resort — should be blank)
    """
    # 1. Explicit sync URL
    sync_url = os.environ.get("SYNC_DATABASE_URL", "").strip()
    if sync_url:
        return sync_url

    # 2. Convert async URL
    async_url = os.environ.get("DATABASE_URL", "").strip()
    if async_url:
        return (
            async_url
            .replace("postgresql+asyncpg://", "postgresql+psycopg2://")
            .replace("postgres+asyncpg://",   "postgresql+psycopg2://")
        )

    # 3. alembic.ini fallback (should be blank in this project)
    ini_url = config.get_main_option("sqlalchemy.url", "")
    if ini_url and not ini_url.startswith(";"):
        return ini_url

    raise RuntimeError(
        "No DATABASE_URL found. "
        "Set SYNC_DATABASE_URL or DATABASE_URL in backend/.env"
    )


SYNC_URL = _get_sync_url()
print(f"[alembic] Using DATABASE_URL: {SYNC_URL}")

# Inject into alembic config so engine_from_config picks it up
config.set_main_option("sqlalchemy.url", SYNC_URL)


# ── PostGIS table filter ───────────────────────────────────────────────────────

_PROTECTED_TABLES = {
    "spatial_ref_sys",
    "topology",
    "layer",
    "geography_columns",
    "geometry_columns",
}


def include_object(object, name, type_, reflected, compare_to):
    if type_ == "table" and name in _PROTECTED_TABLES:
        return False
    # Never emit DROP TABLE for tables that exist in DB but not in models
    if type_ == "table" and reflected and compare_to is None:
        return False
    return True


# ── Migration runners ──────────────────────────────────────────────────────────

def run_migrations_offline() -> None:
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        include_object=include_object,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    with connectable.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            include_object=include_object,
        )
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()

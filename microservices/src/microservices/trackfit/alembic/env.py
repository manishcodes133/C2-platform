from logging.config import fileConfig
from pathlib import Path
import sys
import asyncio

from alembic import context
from sqlalchemy import pool
from sqlalchemy.ext.asyncio import async_engine_from_config

# ------------------------------------------------------------------
# Python path
# ------------------------------------------------------------------

SRC_PATH = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(SRC_PATH))

# ------------------------------------------------------------------
# TrackFit imports
# ------------------------------------------------------------------

from microservices.trackfit.core.config import settings
from microservices.trackfit.db.base import Base
from microservices.trackfit.models import Location



# ------------------------------------------------------------------
# Alembic config
# ------------------------------------------------------------------

config = context.config

config.set_main_option(
    "sqlalchemy.url",
    settings.TRACKFIT_DATABASE_URL.replace("%", "%%"),
)

if config.config_file_name is not None:
    fileConfig(config.config_file_name)


target_metadata = Base.metadata


# ------------------------------------------------------------------
# Offline migrations
# ------------------------------------------------------------------

def run_migrations_offline() -> None:
    """Run migrations without a database connection."""

    url = config.get_main_option("sqlalchemy.url")

    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={
            "paramstyle": "named",
        },
    )

    with context.begin_transaction():
        context.run_migrations()


# ------------------------------------------------------------------
# Online migrations
# ------------------------------------------------------------------

def do_run_migrations(connection) -> None:
    """Run migrations using an active database connection."""

    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        compare_type=True,
    )

    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    """Create async engine and run migrations."""

    connectable = async_engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)

    await connectable.dispose()


def run_migrations_online() -> None:
    """Run migrations online."""

    asyncio.run(run_async_migrations())


# ------------------------------------------------------------------
# Entry point
# ------------------------------------------------------------------

if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
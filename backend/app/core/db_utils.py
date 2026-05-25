"""
db_utils.py
===========
Startup-safe database introspection helpers.

Use check_column_exists() before any startup query that depends on a column
that may not yet exist in the database (e.g. after a partial or missing
Alembic migration).
"""

import logging
from sqlalchemy import inspect, text
from app.database import sync_engine

logger = logging.getLogger(__name__)


def check_column_exists(table_name: str, column_name: str) -> bool:
    """
    Return True if *column_name* exists in *table_name* in the live database.

    Uses the synchronous engine so it can be called safely before the async
    event-loop is fully running (e.g. during startup validation).

    TODO: Remove this guard once all Alembic migrations are fully applied and
          the schema is stable.
    """
    try:
        inspector = inspect(sync_engine)
        columns = [col["name"] for col in inspector.get_columns(table_name)]
        exists = column_name in columns
        if not exists:
            logger.warning(
                "[db_utils] Column '%s.%s' not found in database. "
                "A migration may be missing — skipping dependent startup query.",
                table_name,
                column_name,
            )
        return exists
    except Exception as exc:
        logger.warning(
            "[db_utils] Could not inspect table '%s': %s — assuming column '%s' is absent.",
            table_name,
            exc,
            column_name,
        )
        return False


def check_table_exists(table_name: str) -> bool:
    """
    Return True if *table_name* exists in the live database.

    TODO: Remove once schema is fully stable and all migrations are applied.
    """
    try:
        inspector = inspect(sync_engine)
        exists = table_name in inspector.get_table_names()
        if not exists:
            logger.warning(
                "[db_utils] Table '%s' not found in database. "
                "A migration may be missing — skipping dependent startup query.",
                table_name,
            )
        return exists
    except Exception as exc:
        logger.warning(
            "[db_utils] Could not inspect database tables: %s — assuming table '%s' is absent.",
            exc,
            table_name,
        )
        return False

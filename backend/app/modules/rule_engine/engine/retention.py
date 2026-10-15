"""Execution-log retention: prunes RuleExecutionLog rows older than
RULE_ENGINE_LOG_RETENTION_DAYS (default 30). Runs as a slow periodic task
alongside the dispatcher worker — see ``runtime.py``.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import settings as rule_engine_settings
from ..models.rule_execution_log import RuleExecutionLog

logger = logging.getLogger(__name__)

PRUNE_INTERVAL_SECONDS = 3600  # hourly


async def prune_once(db: AsyncSession) -> int:
    cutoff = datetime.now(timezone.utc) - timedelta(days=rule_engine_settings.log_retention_days)
    result = await db.execute(delete(RuleExecutionLog).where(RuleExecutionLog.executed_at < cutoff))
    await db.commit()
    return result.rowcount or 0


async def retention_loop(stop_event: asyncio.Event) -> None:
    from app.database import AsyncSessionLocal

    logger.info("rule_engine.retention.started retention_days=%d", rule_engine_settings.log_retention_days)

    while not stop_event.is_set():
        try:
            async with AsyncSessionLocal() as db:
                deleted = await prune_once(db)
                if deleted:
                    logger.info("rule_engine.retention.pruned count=%d", deleted)
        except asyncio.CancelledError:
            break
        except Exception:
            logger.exception("rule_engine.retention.prune_failed")

        try:
            await asyncio.wait_for(stop_event.wait(), timeout=PRUNE_INTERVAL_SECONDS)
        except asyncio.TimeoutError:
            continue
        except asyncio.CancelledError:
            break

    logger.info("rule_engine.retention.stopped")

"""Background poller for Milestone alarms.

Milestone is pull-based: nothing reaches the C2 unless we ask. This loop asks
every MILESTONE_EVENT_POLL_INTERVAL seconds (default 12) through the existing
VMSService.sync_events_from_provider(), so dedup, camera filtering, alert
creation and WebSocket broadcast all stay in EventService.ingest_event().

Started from main.py via licensing.runtime.register_worker under the 'vms'
feature, which also prevents a second instance and stops it on shutdown.
"""
import asyncio
import logging
import os
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import func, select

logger = logging.getLogger(__name__)

POLL_INTERVAL_SECONDS = max(5.0, float(os.getenv("MILESTONE_EVENT_POLL_INTERVAL", "12")))
PER_CONFIG_TIMEOUT_SECONDS = 30.0
EVENT_LIMIT = 50

_last_success_at: Optional[datetime] = None


def get_poller_status() -> dict:
    return {
        "interval_s": POLL_INTERVAL_SECONDS,
        "last_success_at": _last_success_at.isoformat() if _last_success_at else None,
    }


async def _milestone_configs() -> list:
    """Enabled Milestone configurations (id, name), read in a short session of their own."""
    from app.database import AsyncSessionLocal
    from app.models import VMSConfiguration

    async with AsyncSessionLocal() as session:
        rows = await session.execute(
            select(VMSConfiguration.id, VMSConfiguration.name).where(
                VMSConfiguration.is_enabled.is_(True),
                func.lower(VMSConfiguration.provider) == "milestone",
            )
        )
        return list(rows.all())


def _is_new(created_at, cycle_start: datetime) -> bool:
    """ingest_event returns the stored row for duplicates, so 'new' = created during this cycle."""
    if not isinstance(created_at, datetime):
        return False
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    return created_at >= cycle_start


async def _poll_config(config_id, config_name: str, cycle_start: datetime) -> int:
    """Poll one config in a fresh session. Returns the number of newly stored events."""
    from app.database import AsyncSessionLocal
    from app.modules.vms.services.vms_service import VMSService

    async with AsyncSessionLocal() as session:
        events = await asyncio.wait_for(
            VMSService(session).sync_events_from_provider(config_id=config_id, limit=EVENT_LIMIT),
            timeout=PER_CONFIG_TIMEOUT_SECONDS,
        )
    new = sum(1 for e in events if _is_new(e.get("created_at"), cycle_start))
    logger.debug(
        "[MilestonePoller] config=%s accepted=%d new=%d duplicates=%d",
        config_name, len(events), new, len(events) - new,
    )
    return new


async def milestone_event_poll_loop() -> None:
    """Sequential loop: a cycle always finishes before the next sleep, so cycles never overlap."""
    global _last_success_at
    logger.info("[MilestonePoller] started interval=%ss", POLL_INTERVAL_SECONDS)
    try:
        while True:
            cycle_start = datetime.now(timezone.utc)
            try:
                configs = await _milestone_configs()
                logger.debug("[MilestonePoller] poll started configs=%d", len(configs))
                total_new, failures = 0, 0
                for config_id, name in configs:
                    try:
                        total_new += await _poll_config(config_id, name, cycle_start)
                    except asyncio.CancelledError:
                        raise
                    except asyncio.TimeoutError:
                        failures += 1
                        logger.warning(
                            "[MilestonePoller] config=%s timed out after %ss",
                            name, PER_CONFIG_TIMEOUT_SECONDS,
                        )
                    except Exception as exc:
                        failures += 1
                        logger.warning("[MilestonePoller] config=%s poll failed: %s", name, exc)
                if total_new:
                    logger.info("[MilestonePoller] persisted %d new Milestone event(s)", total_new)
                if configs and failures < len(configs):
                    _last_success_at = datetime.now(timezone.utc)
                    logger.debug("[MilestonePoller] last successful poll %s", _last_success_at.isoformat())
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning(
                    "[MilestonePoller] cycle failed (last success %s): %s",
                    _last_success_at.isoformat() if _last_success_at else "never", exc,
                )
            await asyncio.sleep(POLL_INTERVAL_SECONDS)
    finally:
        logger.info("[MilestonePoller] stopped")

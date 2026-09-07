"""
Background poller lifecycle for the Access Control module.

A single module-level task loops on ``ACCESS_SYNC_INTERVAL_SECONDS`` calling
:func:`services.run_sync_cycle`. It is started and stopped from the FastAPI
lifecycle in ``app.main``, exactly like the PIDS and Flood Light runtimes.

Design notes:
  * Each cycle gets its own session and never shares one with a request.
  * Every exception is caught inside the cycle, so a FaceChk outage can slow
    the feed but can never kill the loop or the app.
  * The loop still runs when no token is configured; it just no-ops, which
    keeps the health endpoint honest instead of silently absent.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Optional

from app.database import AsyncSessionLocal

from .config import settings
from .seed import seed_access_control
from .services import run_sync_cycle

logger = logging.getLogger(__name__)

_task: Optional[asyncio.Task] = None
_stop_event: Optional[asyncio.Event] = None


async def _loop() -> None:
    assert _stop_event is not None
    cycle = 0
    # Employee roster refreshes far less often than punches.
    employee_every = max(
        1, settings.employee_sync_interval_seconds // settings.sync_interval_seconds
    )

    logger.info(
        "access_control.runtime.started interval=%ds lookback=%dh mark_synced=%s",
        settings.sync_interval_seconds,
        settings.sync_lookback_hours,
        settings.sync_mark_synced,
    )

    while not _stop_event.is_set():
        try:
            async with AsyncSessionLocal() as session:
                await run_sync_cycle(
                    session,
                    include_employees=(cycle % employee_every == 0),
                )
        except Exception:                               # noqa: BLE001
            # run_sync_cycle already swallows its own errors; this guard is for
            # a failure to even open a session (e.g. Postgres briefly down).
            logger.exception("access_control.runtime.cycle_failed")

        cycle += 1
        try:
            await asyncio.wait_for(
                _stop_event.wait(), timeout=settings.sync_interval_seconds
            )
        except asyncio.TimeoutError:
            continue

    logger.info("access_control.runtime.stopped")


async def start_runtime() -> None:
    """Start the poller. Safe to call twice; the second call is a no-op."""
    global _task, _stop_event

    if not settings.enabled:
        logger.info("access_control.runtime.disabled ACCESS_CONTROL_ENABLED=false")
        return

    if settings.seed_on_startup:
        # Idempotent: a no-op once any door exists. Failure here must not stop
        # the module coming up, so it is logged and swallowed.
        try:
            async with AsyncSessionLocal() as session:
                if await seed_access_control(session):
                    logger.info("access_control.runtime.seeded initial inventory")
        except Exception:                               # noqa: BLE001
            logger.exception("access_control.runtime.seed_failed")

    if not settings.sync_enabled:
        logger.info("access_control.runtime.sync_disabled ACCESS_SYNC_ENABLED=false")
        return
    if _task is not None and not _task.done():
        return

    _stop_event = asyncio.Event()
    _task = asyncio.create_task(_loop(), name="access_control_sync")


async def stop_runtime() -> None:
    """Signal the poller to stop and wait briefly for it to unwind."""
    global _task, _stop_event

    if _stop_event is not None:
        _stop_event.set()
    if _task is not None and not _task.done():
        try:
            await asyncio.wait_for(_task, timeout=10)
        except (asyncio.TimeoutError, asyncio.CancelledError):
            _task.cancel()
    _task = None
    _stop_event = None


def is_running() -> bool:
    return _task is not None and not _task.done()

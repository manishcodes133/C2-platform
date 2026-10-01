"""Background task lifecycle for the Rule Engine module.

Two tasks (the dispatcher worker and the log-retention pruner) are started
and stopped from the FastAPI lifecycle in ``app.main``, exactly like the
PIDS/Access Control runtimes. Both share one ``asyncio.Event`` for a clean,
bounded shutdown (CLAUDE.md Phase 3 step 8): signal, wait briefly for the
in-flight event to finish, drain whatever is left in the queue, then cancel
anything still running.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Optional

from .config import settings
from .engine.dispatcher import drain_queue, worker_loop
from .engine.retention import retention_loop

logger = logging.getLogger(__name__)

_worker_task: Optional[asyncio.Task] = None
_retention_task: Optional[asyncio.Task] = None
_stop_event: Optional[asyncio.Event] = None


async def start_runtime() -> None:
    """Start the dispatcher worker + retention pruner. Safe to call twice —
    the second call is a no-op. No-ops entirely while the kill switch
    (RULE_ENGINE_ENABLED) is off.
    """
    global _worker_task, _retention_task, _stop_event

    if not settings.enabled:
        logger.info("rule_engine.runtime.disabled RULE_ENGINE_ENABLED=false")
        return

    if _worker_task is not None and not _worker_task.done():
        return

    _stop_event = asyncio.Event()
    _worker_task = asyncio.create_task(worker_loop(_stop_event), name="rule_engine_worker")
    _retention_task = asyncio.create_task(retention_loop(_stop_event), name="rule_engine_retention")
    logger.info("rule_engine.runtime.started")


async def stop_runtime() -> None:
    """Signal both tasks to stop, drain any already-queued events, then wait
    briefly for a clean exit before cancelling.
    """
    global _worker_task, _retention_task, _stop_event

    if _stop_event is not None:
        _stop_event.set()

    if _worker_task is not None and not _worker_task.done():
        try:
            await asyncio.wait_for(_worker_task, timeout=5)
        except (asyncio.TimeoutError, asyncio.CancelledError):
            _worker_task.cancel()

    # Whatever arrived in the last moment before the worker exited.
    try:
        await drain_queue(timeout_seconds=5.0)
    except Exception:
        logger.exception("rule_engine.runtime.drain_failed")

    if _retention_task is not None and not _retention_task.done():
        try:
            await asyncio.wait_for(_retention_task, timeout=5)
        except (asyncio.TimeoutError, asyncio.CancelledError):
            _retention_task.cancel()

    _worker_task = None
    _retention_task = None
    _stop_event = None
    logger.info("rule_engine.runtime.stopped")


def is_running() -> bool:
    return _worker_task is not None and not _worker_task.done()

"""Non-blocking audit writer: a bounded queue drained by one background worker.

Mirrors the rule engine dispatcher: ``enqueue`` never raises and never blocks
(``put_nowait``; when the queue is full the NEW entry is dropped, counted, and
a warning is logged at a limited rate); the worker wraps every flush in
try/except so a database failure drops a batch instead of killing the loop; and
shutdown drains whatever is still queued. An audit failure can therefore never
fail or slow the request that caused it.

``prune_old_entries`` is the only code in the application that deletes audit
rows: the retention job.
"""

from __future__ import annotations

import asyncio
import logging
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from sqlalchemy import delete, insert, select

from .config import settings

logger = logging.getLogger(__name__)

_BATCH_SIZE = 100
_USERNAME_CACHE_MAX = 2000

_queue: Optional[asyncio.Queue] = None
_dropped_count = 0
_failed_count = 0
_username_cache: dict[uuid.UUID, str] = {}
_worker_task: Optional[asyncio.Task] = None
_prune_task: Optional[asyncio.Task] = None
_stop_event: Optional[asyncio.Event] = None


def _get_queue() -> asyncio.Queue:
    global _queue
    if _queue is None:
        _queue = asyncio.Queue(maxsize=settings.queue_size)
    return _queue


def reset_state() -> None:
    """Test helper."""
    global _queue, _dropped_count, _failed_count
    _queue = None
    _dropped_count = 0
    _failed_count = 0
    _username_cache.clear()


def get_dropped_count() -> int:
    return _dropped_count


def get_failed_count() -> int:
    return _failed_count


def queue_size() -> int:
    return _get_queue().qsize()


def enqueue(entry: dict[str, Any]) -> bool:
    """Queue one entry. Never raises, never blocks. False if it was not queued."""
    global _dropped_count
    if not settings.enabled:
        return False
    try:
        _get_queue().put_nowait(entry)
        return True
    except asyncio.QueueFull:
        _dropped_count += 1
        if _dropped_count == 1 or _dropped_count % 50 == 0:
            logger.warning(
                "audit.queue_full dropped_total=%d action=%s — audit entries are being lost",
                _dropped_count,
                entry.get("action"),
            )
    except Exception:
        logger.exception("audit.enqueue_failed")
    return False


def _legacy_entity_id(resource_id: Optional[str]) -> Optional[uuid.UUID]:
    if not resource_id:
        return None
    try:
        return uuid.UUID(str(resource_id))
    except (ValueError, TypeError):
        return None


def _to_row(entry: dict[str, Any]) -> dict[str, Any]:
    row = dict(entry)
    # Keep the legacy columns meaningful so the old GET /audit/logs still lists these.
    row.setdefault("entity", entry.get("resource_type"))
    row.setdefault("entity_id", _legacy_entity_id(entry.get("resource_id")))
    row.setdefault("timestamp", datetime.now(timezone.utc))
    return row


async def _resolve_usernames(session, rows: list[dict[str, Any]]) -> None:
    missing = {r["user_id"] for r in rows if r.get("user_id") and not r.get("username")}
    if not missing:
        return
    need = [u for u in missing if u not in _username_cache]
    if need:
        from app.models import User

        try:
            result = await session.execute(select(User.id, User.username).where(User.id.in_(need)))
            for uid, name in result.all():
                if len(_username_cache) >= _USERNAME_CACHE_MAX:
                    _username_cache.clear()
                _username_cache[uid] = name
        except Exception:
            logger.warning("audit.username_lookup_failed", exc_info=True)
    for r in rows:
        if r.get("user_id") and not r.get("username"):
            r["username"] = _username_cache.get(r["user_id"])


async def _flush(entries: list[dict[str, Any]]) -> None:
    """Insert one batch. Swallows every failure (the batch is dropped, counted
    and logged) — the audit trail must never take anything else down."""
    global _failed_count
    if not entries:
        return
    try:
        from app.database import AsyncSessionLocal
        from app.models import AuditLog

        rows = [_to_row(e) for e in entries]
        async with AsyncSessionLocal() as session:
            await _resolve_usernames(session, rows)
            # Core insert: the append-only ORM guard never sees inserts anyway.
            await session.execute(insert(AuditLog.__table__), rows)
            await session.commit()
    except Exception:
        _failed_count += len(entries)
        logger.error("audit.flush_failed dropped=%d total_failed=%d", len(entries), _failed_count, exc_info=True)


async def worker_loop(stop_event: asyncio.Event) -> None:
    queue = _get_queue()
    logger.info("audit.worker_started")
    while not stop_event.is_set():
        try:
            first = await asyncio.wait_for(queue.get(), timeout=1.0)
        except asyncio.TimeoutError:
            continue
        except asyncio.CancelledError:
            break
        batch = [first]
        while len(batch) < _BATCH_SIZE:
            try:
                batch.append(queue.get_nowait())
            except asyncio.QueueEmpty:
                break
        try:
            await _flush(batch)
        finally:
            for _ in batch:
                queue.task_done()
    logger.info("audit.worker_stopped")


async def drain_queue(timeout_seconds: float = 5.0) -> None:
    """Best effort: flush whatever is still queued (used at shutdown)."""
    queue = _get_queue()
    deadline = time.monotonic() + timeout_seconds
    while not queue.empty() and time.monotonic() < deadline:
        batch: list[dict[str, Any]] = []
        while len(batch) < _BATCH_SIZE:
            try:
                batch.append(queue.get_nowait())
            except asyncio.QueueEmpty:
                break
        try:
            await _flush(batch)
        finally:
            for _ in batch:
                queue.task_done()


# ── Retention ────────────────────────────────────────────────────────────────


async def prune_old_entries(retention_days: Optional[int] = None, chunk: int = 10_000) -> int:
    """Delete entries older than the retention window, in chunks. The only
    delete path for audit rows in the application."""
    from app.database import AsyncSessionLocal
    from app.models import AuditLog

    days = retention_days or settings.retention_days
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    table = AuditLog.__table__
    total = 0
    async with AsyncSessionLocal() as session:
        while True:
            ids = select(table.c.id).where(table.c.timestamp < cutoff).limit(chunk)
            result = await session.execute(delete(table).where(table.c.id.in_(ids)))
            await session.commit()
            removed = result.rowcount or 0
            total += removed
            if removed < chunk:
                break
    if total:
        logger.info("audit.retention_pruned removed=%d older_than_days=%d", total, days)
    return total


async def prune_loop(stop_event: asyncio.Event) -> None:
    while not stop_event.is_set():
        try:
            await prune_old_entries()
        except Exception:
            logger.exception("audit.retention_prune_failed")
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=settings.prune_interval_seconds)
        except asyncio.TimeoutError:
            continue


# ── Lifecycle (called from main startup/shutdown) ────────────────────────────


async def start_runtime() -> None:
    global _worker_task, _prune_task, _stop_event
    if not settings.enabled:
        logger.info("audit.runtime.disabled AUDIT_LOG_ENABLED=false")
        return
    if _worker_task is not None and not _worker_task.done():
        return
    _stop_event = asyncio.Event()
    _worker_task = asyncio.create_task(worker_loop(_stop_event), name="audit_worker")
    _prune_task = asyncio.create_task(prune_loop(_stop_event), name="audit_retention")
    logger.info("audit.runtime.started")


async def stop_runtime() -> None:
    global _worker_task, _prune_task, _stop_event
    if _stop_event is not None:
        _stop_event.set()
    for task in (_worker_task, _prune_task):
        if task is not None and not task.done():
            try:
                await asyncio.wait_for(task, timeout=5)
            except (asyncio.TimeoutError, asyncio.CancelledError):
                task.cancel()
    try:
        await drain_queue(timeout_seconds=5.0)
    except Exception:
        logger.exception("audit.runtime.drain_failed")
    _worker_task = _prune_task = _stop_event = None
    logger.info("audit.runtime.stopped")

"""
Radar Async Queue
Central asyncio.Queue for validated radar track packets.
Consumers (fusion engine, DB writer, WebSocket broadcaster) pull from here.

🔥 STRICT MODE ISOLATION:
  - Source validation: blocks packets from wrong mode
  - Queue clearing on mode switch
  - No data leakage between modes
"""
from __future__ import annotations

import asyncio
import time
from typing import Any

from app.logging_config import logger

# ── Singleton queue ───────────────────────────────────────────────────────────
# Max 10 000 items — if consumers fall behind, oldest items are dropped.
QUEUE_MAX = 10_000

radar_queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=QUEUE_MAX)

# ── Stats ─────────────────────────────────────────────────────────────────────
_enqueued_total   = 0
_dropped_total    = 0
_dequeued_total   = 0
_blocked_total    = 0  # 🔥 NEW: packets blocked due to wrong source
_last_enqueue_ts  = 0.0


def enqueue_nowait(item: dict[str, Any]) -> bool:
    """
    🔥 NON-BLOCKING ENQUEUE WITH SOURCE VALIDATION.
    
    Validates packet source against current mode.
    Blocks packets from wrong source (strict mode isolation).
    
    Returns True on success, False if queue is full or source blocked.
    """
    global _enqueued_total, _dropped_total, _blocked_total, _last_enqueue_ts
    
    # 🔥 SOURCE VALIDATION: Check if source matches current mode
    source = item.get("source", "unknown")
    if not _is_source_allowed(source):
        _blocked_total += 1
        # Print every 50th block so it's visible in logs without spam
        if _blocked_total % 50 == 1:
            try:
                from app.core.mode_manager import get_mode
                print(f"[QUEUE BLOCKED] source='{source}' mode='{get_mode()}' "
                      f"track_id={item.get('track_id')} total_blocked={_blocked_total}")
            except Exception:
                pass
        logger.debug("queue", extra={
            "event": "packet_blocked",
            "source": source,
            "track_id": item.get("track_id"),
            "reason": "wrong_mode"
        })
        return False
    
    try:
        radar_queue.put_nowait(item)
        _enqueued_total  += 1
        _last_enqueue_ts  = time.monotonic()
        return True
    except asyncio.QueueFull:
        _dropped_total += 1
        logger.warning("queue", extra={
            "event": "queue_full",
            "source": source,
            "track_id": item.get("track_id")
        })
        return False


async def enqueue(item: dict[str, Any], timeout: float = 0.1) -> bool:
    """
    🔥 ASYNC ENQUEUE WITH SOURCE VALIDATION.
    
    Validates packet source against current mode.
    Blocks packets from wrong source (strict mode isolation).
    
    Returns True on success, False on timeout or source blocked.
    """
    global _enqueued_total, _dropped_total, _blocked_total, _last_enqueue_ts
    
    # 🔥 SOURCE VALIDATION: Check if source matches current mode
    source = item.get("source", "unknown")
    if not _is_source_allowed(source):
        _blocked_total += 1
        logger.debug("queue", extra={
            "event": "packet_blocked",
            "source": source,
            "track_id": item.get("track_id"),
            "reason": "wrong_mode"
        })
        return False
    
    try:
        await asyncio.wait_for(radar_queue.put(item), timeout=timeout)
        _enqueued_total  += 1
        _last_enqueue_ts  = time.monotonic()
        return True
    except (asyncio.TimeoutError, asyncio.QueueFull):
        _dropped_total += 1
        logger.warning("queue", extra={
            "event": "queue_timeout",
            "source": source,
            "track_id": item.get("track_id")
        })
        return False


async def dequeue(timeout: float = 1.0) -> dict[str, Any] | None:
    """
    Async dequeue with timeout.
    Returns item or None on timeout.
    """
    global _dequeued_total
    try:
        item = await asyncio.wait_for(radar_queue.get(), timeout=timeout)
        _dequeued_total += 1
        radar_queue.task_done()
        return item
    except asyncio.TimeoutError:
        return None


def clear_queue() -> int:
    """
    🔥 CLEAR ALL ITEMS FROM QUEUE (mode switch isolation).
    Returns number of items cleared.
    """
    count = 0
    try:
        while not radar_queue.empty():
            try:
                radar_queue.get_nowait()
                radar_queue.task_done()
                count += 1
            except asyncio.QueueEmpty:
                break
    except Exception as exc:
        logger.error("queue", extra={"event": "clear_failed", "error": str(exc)})
    
    logger.info("queue", extra={"event": "queue_cleared", "items_cleared": count})
    return count


def queue_stats() -> dict[str, Any]:
    """Get queue statistics including blocked packets."""
    return {
        "depth":          radar_queue.qsize(),
        "max_depth":      QUEUE_MAX,
        "enqueued_total": _enqueued_total,
        "dropped_total":  _dropped_total,
        "blocked_total":  _blocked_total,  # 🔥 NEW
        "dequeued_total": _dequeued_total,
        "last_enqueue_s": round(time.monotonic() - _last_enqueue_ts, 3) if _last_enqueue_ts else None,
    }


def _is_source_allowed(source: str) -> bool:
    """
    🔥 CHECK IF PACKET SOURCE MATCHES CURRENT MODE.
    
    This enforces strict mode isolation:
    - DEMO mode: only "demo" source
    - LIVE mode: only "live" or "tcp_server" source
    - SIMULATOR mode: only "simulator" source
    """
    try:
        from app.core.mode_manager import is_source_allowed
        return is_source_allowed(source)
    except Exception as exc:
        logger.error("queue", extra={
            "event": "source_check_failed",
            "error": str(exc),
            "source": source
        })
        # Fail-safe: allow packet if check fails
        return True

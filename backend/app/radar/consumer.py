"""
Radar Queue Consumer
Drains radar_queue and dispatches items to downstream systems:
  - Fusion engine (already fed directly in tcp_server, this is a fallback/batch path)
  - Future: PostgreSQL batch writer, Kafka producer, Redis pub/sub

Run as an asyncio background task from FastAPI startup.
"""
from __future__ import annotations

import asyncio
from typing import Any

from app.logging_config import logger
from app.radar.queue import dequeue, queue_stats
from app.services.fusion_service import fusion_engine

_running = False


async def radar_queue_consumer() -> None:
    """
    Background consumer — drains radar_queue continuously.
    Dispatches each item to the fusion engine.
    Logs queue depth every 100 items.
    """
    global _running
    _running = True
    processed = 0

    logger.info("radar_queue_consumer", extra={"event": "consumer_started"})

    while _running:
        item: dict[str, Any] | None = await dequeue(timeout=1.0)
        if item is None:
            continue

        try:
            await _dispatch(item)
            processed += 1
            if processed % 100 == 0:
                stats = queue_stats()
                logger.info("radar_queue_consumer", extra={
                    "event":     "queue_stats",
                    "processed": processed,
                    **stats,
                })
        except Exception as exc:
            logger.error("radar_queue_consumer", extra={
                "event":    "dispatch_error",
                "error":    str(exc),
                "track_id": item.get("track_id"),
            })

    logger.info("radar_queue_consumer", extra={"event": "consumer_stopped", "processed": processed})


async def _dispatch(item: dict[str, Any]) -> None:
    """Send one queue item to all downstream consumers."""
    # Map queue item → fusion engine radar detection format
    det = {
        "id":         item["track_id"],
        "lat":        item["lat"],
        "lon":        item["lon"],
        "altitude":   item.get("altitude") or 0.0,
        "speed":      item.get("speed") or 0.0,
        "heading":    item.get("heading") or 0.0,
        "confidence": _signal_to_confidence(item.get("signal_strength")),
        "drone_type": item.get("drone_type", "UNKNOWN"),
        "status":     item.get("status", "TRACKED"),
        "timestamp":  item.get("timestamp"),
    }
    await fusion_engine.ingest_radar(det)


def _signal_to_confidence(signal_dbm: float | None) -> float:
    if signal_dbm is None:
        return 0.7
    return round(max(0.10, min(0.99, (signal_dbm + 100) / 70)), 3)


def stop_consumer() -> None:
    global _running
    _running = False

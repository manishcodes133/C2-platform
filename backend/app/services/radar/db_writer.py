"""
Industrial batch DB writer — PostgreSQL persistence only.
No WebSocket or in-memory bypass; all UI data flows from DB.
"""

from __future__ import annotations

import asyncio
import uuid
from collections import deque
from datetime import datetime, timezone, timedelta
from typing import Any

from sqlalchemy import text

from app.database import AsyncSessionLocal
from app.logging_config import logger
from app.services.radar.radar_processor import to_db_row, to_history_row
from app.services.radar.radar_repository import radar_repository

FLUSH_INTERVAL_SEC = 0.5
METRICS_INTERVAL_SEC = 10.0
CLEANUP_INTERVAL_SEC = 3600.0
HISTORY_RETENTION_DAYS = 30
STALE_TRACK_PURGE_SEC = 30  # keep tracks for 30s (matches fetch_multi_radar_buckets window)
BATCH_MAX = 500

_track_buffer: dict[str, dict[str, Any]] = {}
_history_buffer: deque[dict[str, Any]] = deque(maxlen=BATCH_MAX * 4)
_event_buffer: deque[dict[str, Any]] = deque(maxlen=BATCH_MAX * 2)

_running = False
_stats: dict[str, Any] = {
    "tracks_upserted": 0,
    "history_inserted": 0,
    "events_inserted": 0,
    "flush_errors": 0,
    "last_flush_at": None,
}


def buffer_track(enriched: dict[str, Any]) -> None:
    """Buffer enriched track from processor (canonical path)."""
    tid = enriched.get("track_id")
    if not tid:
        return
    _track_buffer[tid] = enriched
    _history_buffer.append(enriched)


def buffer_simulator_track(validated: dict[str, Any]) -> None:
    """
    Buffer validated simulator track for DB flush (parallel to queue/processor).
    Guarantees PostgreSQL ingestion even if processor queue is slow/blocked.
    """
    from app.services.radar.radar_processor import normalize_for_db
    from app.services.radar.pipeline_debug import log_buffer

    data = normalize_for_db(validated)
    tid = data.get("track_id")
    if not tid:
        return

    enriched = {
        **data,
        "anomalies": [],
        "is_approaching": False,
        "in_restricted_zone": False,
        "threat_level": data.get("threat_level", "LOW"),
    }
    _track_buffer[tid] = enriched
    _history_buffer.append(enriched)
    rid = data.get("radar_id", "RADAR_1")
    log_buffer(rid, tid)
    # print(f"[BUFFER ADD] radar_id={rid} track_id={tid}")
    # print("!!!!!!!!!",_track_buffer[tid])
    # print("@@@@@@",data)


def buffer_event(event: dict[str, Any]) -> None:
    if event.get("event") == "TRACK_UPDATE":
        return
    _event_buffer.append(event)


async def _flush_events(session: Any) -> int:
    if not _event_buffer:
        return 0
    rows = [_event_buffer.popleft() for _ in range(min(BATCH_MAX, len(_event_buffer)))]
    insert_sql = text("""
        INSERT INTO radar_events (
            event_id, event_type, track_id, severity, description, detail,
            lat, lon, altitude, speed_kmh, drone_type, threat_level,
            distance_m, occurred_at
        ) VALUES (
            :event_id, :event_type, :track_id, :severity, :description, :detail,
            :lat, :lon, :altitude, :speed_kmh, :drone_type, :threat_level,
            :distance_m, :occurred_at
        )
        ON CONFLICT (event_id) DO NOTHING
    """)
    for ev in rows:

        ts = ev.get("timestamp")

        if isinstance(ts, str):
            try:
                ts = datetime.fromisoformat(ts)
            except ValueError:
                ts = datetime.now(timezone.utc)

        if ts is None:
            ts = datetime.now(timezone.utc)
        
        await session.execute(
            insert_sql,
            {
                "event_id": ev.get("event_id") or f"EV_{uuid.uuid4().hex[:8].upper()}",
                "event_type": ev.get("event", "UNKNOWN"),
                "track_id": ev.get("track_id", ""),
                "severity": ev.get("severity", "LOW"),
                "description": ev.get("detail") or ev.get("event", ""),
                "detail": ev.get("detail"),
                "lat": ev.get("lat"),
                "lon": ev.get("lon"),
                "altitude": ev.get("altitude"),
                "speed_kmh": ev.get("speed_kmh"),
                "drone_type": ev.get("drone_type"),
                "threat_level": ev.get("threat_level"),
                "distance_m": ev.get("distance_m"),
                # "occurred_at": ev.get("timestamp")
                # or datetime.now(timezone.utc)
                "occurred_at": ts,
            },
        )
    return len(rows)


async def _write_metrics_snapshot(session: Any) -> None:
    from app.radar.processor import get_processor_stats
    from app.radar.state_manager import track_state_manager

    stats = get_processor_stats()
    q = stats.get("queue", {})
    await session.execute(
        text("""
        INSERT INTO radar_system_metrics (
            active_tracks, messages_per_sec, queue_depth,
            events_total, dropped_total, recorded_at
        ) VALUES (
            :active_tracks, :messages_per_sec, :queue_depth,
            :events_total, :dropped_total, :recorded_at
        )
    """),
        {
            "active_tracks": track_state_manager.active_count(),
            "messages_per_sec": 0.0,
            "queue_depth": q.get("depth", 0),
            "events_total": stats.get("events_total", 0),
            "dropped_total": q.get("dropped_total", 0),
            "recorded_at": datetime.now(timezone.utc),
        },
    )


async def _retention_cleanup(session: Any) -> None:
    cutoff = datetime.now(timezone.utc) - timedelta(days=HISTORY_RETENTION_DAYS)
    await session.execute(
        text("DELETE FROM radar_track_history WHERE recorded_at < :cutoff"),
        {"cutoff": cutoff.isoformat()},
    )


async def db_writer_loop() -> None:
    global _running
    _running = True
    metrics_tick = 0
    cleanup_tick = 0
    purge_tick = 0

    try:
        await radar_repository.ensure_schema()
        print("[DB WRITER] Schema verified (radar_id, source columns)")
    except Exception as exc:
        print(f"[DB WRITER] Schema ensure warning: {exc}")

    print(f"[DB WRITER] started — flush every {FLUSH_INTERVAL_SEC}s (DB-only pipeline)")

    while _running:
        await asyncio.sleep(FLUSH_INTERVAL_SEC)
        metrics_tick += 1
        cleanup_tick += 1
        purge_tick += 1

        buf_n = len(_track_buffer)
        if not _track_buffer and not _history_buffer and not _event_buffer:
            continue

        # print(
        #     f"[DB WRITER] queue={len(_track_buffer)} history={len(_history_buffer)} events={len(_event_buffer)}"
        # )

        e = 0
        try:
            track_rows = [
                to_db_row(_track_buffer[tid])
                for tid in list(_track_buffer.keys())[:BATCH_MAX]
            ]
            history_rows: list[dict[str, Any]] = []
            for _ in range(min(BATCH_MAX, len(_history_buffer))):
                if _history_buffer:
                    history_rows.append(to_history_row(_history_buffer.popleft()))
            flushed_ids = [r["track_id"] for r in track_rows]

            # print(
            #     f"[UPSERT] radar_tracks count={len(track_rows)} history_rows={len(history_rows)}"
            # )
            t = await radar_repository.upsert_tracks_batch(track_rows)
            h = await radar_repository.insert_history_batch(history_rows)

            # print("[UPSERT SUCCESS]")
            # if t or h:
            #     print(f"[DB INSERT] radar_tracks updated={t}")
            #     print(f"[DB HISTORY] radar_track_history inserted={h}")

            for tid in flushed_ids:
                _track_buffer.pop(tid, None)

            async with AsyncSessionLocal() as session:
                async with session.begin():
                    e = await _flush_events(session)
                    if metrics_tick >= int(METRICS_INTERVAL_SEC / FLUSH_INTERVAL_SEC):
                        await _write_metrics_snapshot(session)
                        metrics_tick = 0
                    if cleanup_tick >= int(CLEANUP_INTERVAL_SEC / FLUSH_INTERVAL_SEC):
                        await _retention_cleanup(session)
                        cleanup_tick = 0

            if purge_tick >= int(5 / FLUSH_INTERVAL_SEC):
                purged = await radar_repository.purge_stale_tracks(
                    STALE_TRACK_PURGE_SEC
                )
                # if purged:
                #     print(f"[DB WRITER] purged {purged} stale tracks")
                purge_tick = 0

            _stats["tracks_upserted"] += t
            _stats["history_inserted"] += h
            _stats["events_inserted"] += e
            _stats["last_flush_at"] = datetime.now(timezone.utc)

            # if t or h:
            #     print(f"[DB INSERT] radar_tracks updated={t}")
            #     print(f"[DB HISTORY] radar_track_history inserted={h}")

        except Exception as exc:
            _stats["flush_errors"] += 1
            print(f"[DB INSERT FAILED] {exc}")
            logger.exception("DB INSERT FAILED")
            from app.services.radar.pipeline_debug import log_db_error

            log_db_error(exc, "db_writer_loop")


def stop_writer() -> None:
    global _running
    _running = False


def get_writer_stats() -> dict[str, Any]:
    return {
        **_stats,
        "buffer_tracks": len(_track_buffer),
        "buffer_history": len(_history_buffer),
        "buffer_events": len(_event_buffer),
    }

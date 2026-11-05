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
_detection_event_buffer: deque[dict[str, Any]] = deque(maxlen=BATCH_MAX * 4)

_running = False
_stats: dict[str, Any] = {
    "tracks_upserted": 0,
    "history_inserted": 0,
    "detection_events_inserted": 0,
    "events_inserted": 0,
    "flush_errors": 0,
    "last_flush_at": None,
}


def buffer_detection_event(detection: dict[str, Any]) -> None:
    """Buffer individual radar target observation into detection event log."""
    if not detection:
        return
    _detection_event_buffer.append(detection)


def buffer_track(enriched: dict[str, Any]) -> None:
    """Buffer enriched track from processor (canonical path)."""
    tid = enriched.get("track_id")
    if not tid:
        return
    _track_buffer[tid] = enriched
    _history_buffer.append(enriched)
    buffer_detection_event(enriched)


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
    buffer_detection_event(enriched)
    rid = data.get("radar_id", "RADAR_1")
    log_buffer(rid, tid)


def _to_detection_event_db_row(data: dict[str, Any]) -> dict[str, Any]:
    """Convert an incoming enriched radar detection into a structured DB row."""
    import json

    rid = str(data.get("radar_id") or data.get("asset_id") or "RADAR_1")
    rname = str(data.get("radar_name") or data.get("asset_name") or rid)
    tid = str(data.get("target_id") or data.get("display_id") or data.get("track_id") or "UNKNOWN")

    ts_raw = data.get("source_timestamp") or data.get("timestamp") or data.get("last_updated") or data.get("last_seen")
    if isinstance(ts_raw, datetime):
        source_ts = ts_raw if ts_raw.tzinfo else ts_raw.replace(tzinfo=timezone.utc)
    elif isinstance(ts_raw, str):
        try:
            source_ts = datetime.fromisoformat(ts_raw.replace("Z", "+00:00"))
        except Exception:
            source_ts = datetime.now(timezone.utc)
    else:
        source_ts = datetime.now(timezone.utc)

    event_id = data.get("event_id")
    if not event_id:
        ts_ms = int(source_ts.timestamp() * 1000)
        event_id = f"EV-{rid[:8]}-{tid[:16]}-{ts_ms}-{uuid.uuid4().hex[:4].upper()}"

    rng_km = data.get("range_km")
    rng_m = data.get("range_m") or data.get("distance_m")
    if rng_km is not None:
        try:
            range_km = float(rng_km)
        except (ValueError, TypeError):
            range_km = 0.0
    elif rng_m is not None:
        try:
            range_km = round(float(rng_m) / 1000.0, 3)
        except (ValueError, TypeError):
            range_km = 0.0
    else:
        range_km = 0.0

    if rng_m is not None:
        try:
            range_m = float(rng_m)
        except (ValueError, TypeError):
            range_m = range_km * 1000.0
    else:
        range_m = range_km * 1000.0

    spd_kmh = data.get("speed_kmh")
    spd_mps = data.get("speed_mps") or data.get("velocity_mps")
    if spd_kmh is not None:
        try:
            speed_kmh = float(spd_kmh)
        except (ValueError, TypeError):
            speed_kmh = 0.0
    elif spd_mps is not None:
        try:
            speed_kmh = round(float(spd_mps) * 3.6, 2)
        except (ValueError, TypeError):
            speed_kmh = 0.0
    else:
        speed_kmh = 0.0

    if spd_mps is not None:
        try:
            speed_mps = float(spd_mps)
        except (ValueError, TypeError):
            speed_mps = round(speed_kmh / 3.6, 2)
    else:
        speed_mps = round(speed_kmh / 3.6, 2)

    bearing_val = data.get("bearing_deg") or data.get("azimuth_deg") or data.get("bearing") or 0.0
    try:
        bearing_deg = round(float(bearing_val) % 360.0, 2)
    except (ValueError, TypeError):
        bearing_deg = 0.0

    try:
        elevation_deg = float(data.get("elevation_deg", 0.0))
    except (ValueError, TypeError):
        elevation_deg = 0.0

    try:
        heading_deg = float(data.get("heading_deg", data.get("heading", 0.0)))
    except (ValueError, TypeError):
        heading_deg = 0.0

    lat = data.get("lat")
    lon = data.get("lon")
    try:
        lat = float(lat) if lat is not None else None
        lon = float(lon) if lon is not None else None
    except (ValueError, TypeError):
        lat, lon = None, None

    alt = data.get("altitude_m") or data.get("altitude") or 0.0
    try:
        altitude_m = float(alt)
    except (ValueError, TypeError):
        altitude_m = 0.0

    conf = data.get("confidence") or 0.85
    try:
        confidence = float(conf)
    except (ValueError, TypeError):
        confidence = 0.85

    sig = data.get("signal_dbm") or data.get("signal_strength")
    try:
        signal_dbm = float(sig) if sig is not None else None
    except (ValueError, TypeError):
        signal_dbm = None

    classification = str(data.get("classification") or data.get("drone_type") or "UNKNOWN").upper()
    track_status = str(data.get("track_status") or data.get("status") or "ACTIVE").upper()

    last_seen_raw = data.get("last_seen")
    if isinstance(last_seen_raw, datetime):
        last_seen = last_seen_raw if last_seen_raw.tzinfo else last_seen_raw.replace(tzinfo=timezone.utc)
    elif isinstance(last_seen_raw, str):
        try:
            last_seen = datetime.fromisoformat(last_seen_raw.replace("Z", "+00:00"))
        except Exception:
            last_seen = source_ts
    else:
        last_seen = source_ts

    raw_payload = data.get("raw_payload")
    if not isinstance(raw_payload, dict):
        raw_payload = {
            "source_type": data.get("source_type"),
            "rcs": data.get("rcs"),
            "update_count": data.get("update_count"),
        }

    return {
        "event_id": str(event_id),
        "radar_id": rid,
        "radar_name": rname,
        "target_id": tid,
        "classification": classification,
        "range_km": range_km,
        "range_m": range_m,
        "speed_kmh": speed_kmh,
        "speed_mps": speed_mps,
        "bearing_deg": bearing_deg,
        "elevation_deg": elevation_deg,
        "heading_deg": heading_deg,
        "lat": lat,
        "lon": lon,
        "altitude_m": altitude_m,
        "confidence": confidence,
        "signal_dbm": signal_dbm,
        "track_status": track_status,
        "source_timestamp": source_ts,
        "ingested_at": datetime.now(timezone.utc),
        "last_seen": last_seen,
        "raw_payload": json.dumps(raw_payload),
    }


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
        ts = ev.get("timestamp") or ev.get("occurred_at")

        if isinstance(ts, str):
            try:
                ts = datetime.fromisoformat(ts.replace("Z", "+00:00"))
            except ValueError:
                ts = datetime.now(timezone.utc)

        if ts is None:
            ts = datetime.now(timezone.utc)

        data = ev.get("data") or {}
        event_type = ev.get("alert_type") or ev.get("event_type") or ev.get("type") or ev.get("event", "ALERT")
        track_id = str(ev.get("target_id") or ev.get("track_id") or "")
        drone_type = ev.get("classification") or ev.get("drone_type") or data.get("classification")
        dist_m = ev.get("distance_m")
        if dist_m is None and "range_km" in data:
            dist_m = float(data["range_km"]) * 1000.0
        spd_kmh = ev.get("speed_kmh")
        if spd_kmh is None and "speed_kmh" in data:
            spd_kmh = float(data["speed_kmh"])

        await session.execute(
            insert_sql,
            {
                "event_id": ev.get("alert_id") or ev.get("event_id") or f"EV_{uuid.uuid4().hex[:8].upper()}",
                "event_type": str(event_type),
                "track_id": track_id,
                "severity": str(ev.get("severity", "LOW")),
                "description": str(ev.get("message") or ev.get("description") or ev.get("detail") or event_type),
                "detail": str(ev.get("detail") or ev.get("message") or ""),
                "lat": ev.get("lat") or data.get("lat"),
                "lon": ev.get("lon") or data.get("lon"),
                "altitude": ev.get("altitude") or data.get("altitude"),
                "speed_kmh": spd_kmh,
                "drone_type": drone_type,
                "threat_level": ev.get("threat_level") or ev.get("severity", "LOW"),
                "distance_m": dist_m,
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
        if not _track_buffer and not _history_buffer and not _event_buffer and not _detection_event_buffer:
            continue

        e = 0
        d = 0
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

            det_rows: list[dict[str, Any]] = []
            for _ in range(min(BATCH_MAX, len(_detection_event_buffer))):
                if _detection_event_buffer:
                    det_rows.append(_to_detection_event_db_row(_detection_event_buffer.popleft()))

            t = await radar_repository.upsert_tracks_batch(track_rows)
            h = await radar_repository.insert_history_batch(history_rows)
            if det_rows:
                d = await radar_repository.insert_detection_events_batch(det_rows)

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
                purge_tick = 0

            _stats["tracks_upserted"] += t
            _stats["history_inserted"] += h
            _stats["detection_events_inserted"] += d
            _stats["events_inserted"] += e
            _stats["last_flush_at"] = datetime.now(timezone.utc)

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
        "buffer_detection_events": len(_detection_event_buffer),
    }

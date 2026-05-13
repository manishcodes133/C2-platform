"""
Radar Batch DB Writer
Buffers enriched track data and events, then flushes to PostgreSQL every 2s.

Design:
  - Never blocks the processing pipeline (fire-and-forget buffer)
  - Batch upsert for radar_tracks (latest state)
  - Batch insert for radar_track_history (time-series)
  - Batch insert for radar_events
  - Metrics snapshot insert every 10s
  - Retention cleanup: purge history older than 30 days (runs hourly)

Tables (defined in database/init.sql):
  radar_tracks        — latest state per track (UPSERT on track_id)
  radar_track_history — time-series position log (INSERT, partitioned by month)
  radar_events        — event log (INSERT)
  radar_system_metrics — health snapshots (INSERT)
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

# ── Configuration ─────────────────────────────────────────────────────────────
FLUSH_INTERVAL_SEC    = 2.0     # flush every 2 seconds
METRICS_INTERVAL_SEC  = 10.0   # write metrics snapshot every 10s
CLEANUP_INTERVAL_SEC  = 3600.0 # retention cleanup every hour
HISTORY_RETENTION_DAYS = 30    # keep 30 days of history
BATCH_MAX             = 500    # max rows per flush

# ── Buffers ───────────────────────────────────────────────────────────────────
_track_buffer:   dict[str, dict[str, Any]] = {}   # track_id → latest enriched data
_history_buffer: deque[dict[str, Any]]     = deque(maxlen=BATCH_MAX * 4)
_event_buffer:   deque[dict[str, Any]]     = deque(maxlen=BATCH_MAX * 2)

_running = False
_stats = {
    "tracks_upserted":   0,
    "history_inserted":  0,
    "events_inserted":   0,
    "flush_errors":      0,
    "last_flush_at":     None,
}


# ── Public API (called from processor) ───────────────────────────────────────

def buffer_track(enriched: dict[str, Any]) -> None:
    """Buffer an enriched track for batch upsert. Latest wins per track_id."""
    tid = enriched.get("track_id")
    if not tid:
        return
    _track_buffer[tid] = enriched
    # Also buffer for history
    _history_buffer.append(enriched)


def buffer_raw_simulator_track(raw: dict[str, Any]) -> None:
    """
    Buffer a raw simulator track DIRECTLY into the DB writer,
    bypassing the queue/mode-check pipeline.

    This ensures DB is populated regardless of mode state.
    Called from multi_simulator_client after adapt().
    """
    tid = raw.get("track_id")
    if not tid:
        return

    # Build a minimal enriched-compatible dict from raw adapter output
    track = {
        "track_id":        tid,
        "lat":             raw.get("lat", 0.0),
        "lon":             raw.get("lon", 0.0),
        "altitude":        raw.get("altitude", 0.0),
        "speed_kmh":       round(float(raw.get("speed", 0.0)) * 3.6, 2),
        "heading":         raw.get("heading", 0.0),
        "signal_strength": raw.get("signal_strength") or raw.get("power_dbm") or -80.0,
        "drone_type":      raw.get("drone_type", "DRONE"),
        "status":          raw.get("status", "DETECTED"),
        "threat_level":    raw.get("threat_level", "LOW"),
        "distance_m":      raw.get("distance_m") or raw.get("range_m") or 0.0,
        "is_approaching":  False,
        "in_restricted_zone": False,
        "anomalies":       [],
        "timestamp":       raw.get("timestamp") or datetime.now(timezone.utc).isoformat(),
        "source":          "simulator",
        "radar_id":        raw.get("radar_id", "RADAR_1"),
    }

    _track_buffer[tid] = track
    _history_buffer.append(track)
    print(f"[DB BUFFER] {track['radar_id']} | {tid} | lat={track['lat']:.4f} lon={track['lon']:.4f}")

    # 🔥 Feed fusion engine directly so /ws/fusion also gets data
    try:
        from app.services.fusion_service import fusion_engine
        import asyncio
        loop = asyncio.get_event_loop()
        if loop.is_running():
            asyncio.create_task(fusion_engine.ingest_radar({
                "id":         tid,
                "lat":        track["lat"],
                "lon":        track["lon"],
                "altitude":   track["altitude"],
                "speed":      float(raw.get("speed", 0.0)),
                "heading":    track["heading"],
                "confidence": raw.get("confidence", 0.75),
                "drone_type": track["drone_type"],
                "status":     track["status"],
                "timestamp":  track["timestamp"],
                "doa":        raw.get("doa", 0.0),
                "frequency":  raw.get("frequency", "2.4GHz"),
                "signal_dbm": track["signal_strength"],
                "radar_id":   track["radar_id"],
            }))
    except Exception:
        pass

    # 🔥 ALSO update the WebSocket multi-radar state directly
    # This makes the /ws/multi-radar endpoint show data immediately
    # without waiting for the full queue → processor → fusion pipeline
    try:
        from app.routers.anti_drone_router import update_multi_radar_state
        radar_id = track["radar_id"]
        # Build a WebSocket-compatible track dict
        ws_track = {
            "track_id":    tid,
            "lat":         track["lat"],
            "lon":         track["lon"],
            "altitude":    track["altitude"],
            "speed_kmh":   track["speed_kmh"],
            "heading":     track["heading"],
            "drone_type":  track["drone_type"],
            "status":      track["status"],
            "threat_level": track["threat_level"],
            "distance_m":  track["distance_m"],
            "timestamp":   track["timestamp"],
            "radar_id":    radar_id,
            "signal_strength": track["signal_strength"],
            "doa":         raw.get("doa", 0.0),
            "frequency":   raw.get("frequency", "2.4GHz"),
            "confidence":  raw.get("confidence", 0.75),
            "signal_type": raw.get("signal_type", "DRONE"),
        }
        # Append to existing state (don't replace — accumulate per radar)
        from app.routers.anti_drone_router import _multi_radar_state
        if radar_id in _multi_radar_state:
            # Update existing track or append new one
            existing = _multi_radar_state[radar_id]
            updated = False
            for i, t in enumerate(existing):
                if t.get("track_id") == tid:
                    existing[i] = ws_track
                    updated = True
                    break
            if not updated:
                existing.append(ws_track)
            # Keep max 200 tracks per radar
            if len(existing) > 200:
                _multi_radar_state[radar_id] = existing[-200:]
    except Exception as exc:
        print(f"[DB WRITER] WS state update error (non-fatal): {exc}")


def buffer_event(event: dict[str, Any]) -> None:
    """Buffer a radar event for batch insert."""
    if event.get("event") == "TRACK_UPDATE":
        return  # skip high-frequency updates
    _event_buffer.append(event)


# ── Flush logic ───────────────────────────────────────────────────────────────

async def _flush_tracks(session: Any) -> int:
    """Upsert latest track state into radar_tracks."""
    if not _track_buffer:
        return 0

    rows = list(_track_buffer.values())[:BATCH_MAX]
    flushed_ids = [r["track_id"] for r in rows]

    upsert_sql = text("""
        INSERT INTO radar_tracks (
            track_id, lat, lon, altitude, speed_kmh, heading,
            signal_dbm, drone_type, status,
            threat_level, distance_m,
            is_approaching, in_restricted_zone,
            anomalies, last_updated, update_count
        ) VALUES (
            :track_id, :lat, :lon, :altitude, :speed_kmh, :heading,
            :signal_dbm, :drone_type, :status,
            :threat_level, :distance_m,
            :is_approaching, :in_restricted_zone,
            CAST(:anomalies AS jsonb), :last_updated, 1
        )
        ON CONFLICT (track_id) DO UPDATE SET
            lat              = EXCLUDED.lat,
            lon              = EXCLUDED.lon,
            altitude         = EXCLUDED.altitude,
            speed_kmh        = EXCLUDED.speed_kmh,
            heading          = EXCLUDED.heading,
            signal_dbm       = EXCLUDED.signal_dbm,
            drone_type       = EXCLUDED.drone_type,
            status           = EXCLUDED.status,
            threat_level     = EXCLUDED.threat_level,
            distance_m       = EXCLUDED.distance_m,
            is_approaching   = EXCLUDED.is_approaching,
            in_restricted_zone = EXCLUDED.in_restricted_zone,
            anomalies        = EXCLUDED.anomalies,
            last_updated     = EXCLUDED.last_updated,
            update_count     = radar_tracks.update_count + 1
    """)

    import json
    for row in rows:
        await session.execute(upsert_sql, {
            "track_id":           row["track_id"],
            "lat":                row.get("lat", 0.0),
            "lon":                row.get("lon", 0.0),
            "altitude":           row.get("altitude", 0.0),
            "speed_kmh":          row.get("speed_kmh", 0.0),
            "heading":            row.get("heading", 0.0),
            "signal_dbm":         row.get("signal_strength"),
            "drone_type":         row.get("drone_type", "UNKNOWN"),
            "status":             row.get("status", "TRACKED"),
            "threat_level":       row.get("threat_level", "LOW"),
            "distance_m":         row.get("distance_m"),
            "is_approaching":     row.get("is_approaching", False),
            "in_restricted_zone": row.get("in_restricted_zone", False),
            "anomalies":          json.dumps(row.get("anomalies", [])),
            "last_updated":       row.get("timestamp") or datetime.now(timezone.utc).isoformat(),
        })

    # Remove flushed tracks from buffer
    for tid in flushed_ids:
        _track_buffer.pop(tid, None)

    return len(rows)


async def _flush_history(session: Any) -> int:
    """Insert position history rows into radar_track_history."""
    if not _history_buffer:
        return 0

    rows = [_history_buffer.popleft() for _ in range(min(BATCH_MAX, len(_history_buffer)))]

    insert_sql = text("""
        INSERT INTO radar_track_history (
            track_id, lat, lon, altitude, speed_kmh, heading,
            signal_dbm, drone_type, status, threat_level, recorded_at
        ) VALUES (
            :track_id, :lat, :lon, :altitude, :speed_kmh, :heading,
            :signal_dbm, :drone_type, :status, :threat_level, :recorded_at
        )
    """)

    for row in rows:
        await session.execute(insert_sql, {
            "track_id":    row["track_id"],
            "lat":         row.get("lat", 0.0),
            "lon":         row.get("lon", 0.0),
            "altitude":    row.get("altitude", 0.0),
            "speed_kmh":   row.get("speed_kmh", 0.0),
            "heading":     row.get("heading", 0.0),
            "signal_dbm":  row.get("signal_strength"),
            "drone_type":  row.get("drone_type", "UNKNOWN"),
            "status":      row.get("status", "TRACKED"),
            "threat_level": row.get("threat_level", "LOW"),
            "recorded_at": row.get("timestamp") or datetime.now(timezone.utc).isoformat(),
        })

    return len(rows)


async def _flush_events(session: Any) -> int:
    """Insert radar events into radar_events."""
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
        await session.execute(insert_sql, {
            "event_id":    ev.get("event_id") or f"EV_{uuid.uuid4().hex[:8].upper()}",
            "event_type":  ev.get("event", "UNKNOWN"),
            "track_id":    ev.get("track_id", ""),
            "severity":    ev.get("severity", "LOW"),
            "description": ev.get("detail") or ev.get("event", ""),
            "detail":      ev.get("detail"),
            "lat":         ev.get("lat"),
            "lon":         ev.get("lon"),
            "altitude":    ev.get("altitude"),
            "speed_kmh":   ev.get("speed_kmh"),
            "drone_type":  ev.get("drone_type"),
            "threat_level": ev.get("threat_level"),
            "distance_m":  ev.get("distance_m"),
            "occurred_at": ev.get("timestamp") or datetime.now(timezone.utc).isoformat(),
        })

    return len(rows)


async def _write_metrics_snapshot(session: Any) -> None:
    """Write a system health snapshot to radar_system_metrics."""
    from app.radar.processor import get_processor_stats
    from app.radar.state_manager import track_state_manager

    stats = get_processor_stats()
    q     = stats.get("queue", {})

    await session.execute(text("""
        INSERT INTO radar_system_metrics (
            active_tracks, messages_per_sec, queue_depth,
            events_total, dropped_total, recorded_at
        ) VALUES (
            :active_tracks, :messages_per_sec, :queue_depth,
            :events_total, :dropped_total, :recorded_at
        )
    """), {
        "active_tracks":    track_state_manager.active_count(),
        "messages_per_sec": 0.0,
        "queue_depth":      q.get("depth", 0),
        "events_total":     stats.get("events_total", 0),
        "dropped_total":    q.get("dropped_total", 0),
        "recorded_at":      datetime.now(timezone.utc).isoformat(),
    })


async def _retention_cleanup(session: Any) -> None:
    """Delete history older than HISTORY_RETENTION_DAYS."""
    cutoff = datetime.now(timezone.utc) - timedelta(days=HISTORY_RETENTION_DAYS)
    result = await session.execute(
        text("DELETE FROM radar_track_history WHERE recorded_at < :cutoff"),
        {"cutoff": cutoff.isoformat()},
    )
    deleted = result.rowcount if hasattr(result, "rowcount") else 0
    if deleted:
        logger.info("db_writer", extra={"event": "retention_cleanup", "deleted": deleted})


# ── Main flush loop ───────────────────────────────────────────────────────────

async def db_writer_loop() -> None:
    """
    Background task — flushes buffers to PostgreSQL every FLUSH_INTERVAL_SEC.
    Gracefully skips if DB is unavailable (data stays in buffer).
    """
    global _running
    _running = True
    metrics_tick = 0
    cleanup_tick = 0

    logger.info("db_writer", extra={"event": "writer_started"})
    print(f"[DB WRITER] started — flush every {FLUSH_INTERVAL_SEC}s, retention {HISTORY_RETENTION_DAYS}d")

    # ── Startup DB connectivity test ──────────────────────────────────────────
    try:
        async with AsyncSessionLocal() as session:
            result = await session.execute(text("SELECT current_database(), current_schema()"))
            db_name, schema = result.fetchone()
            print(f"[DB WRITER] ✅ Connected to PostgreSQL: db={db_name} schema={schema}")
            # Verify radar_tracks table exists
            tbl = await session.execute(text(
                "SELECT COUNT(*) FROM information_schema.tables "
                "WHERE table_name='radar_tracks'"
            ))
            count = tbl.scalar()
            print(f"[DB WRITER] radar_tracks table exists: {count > 0}")
    except Exception as exc:
        print(f"[DB WRITER] ❌ DB connection FAILED at startup: {exc}")
        print(f"[DB WRITER] Check DATABASE_URL — inside Docker use 'postgres' not 'localhost'")

    while _running:
        await asyncio.sleep(FLUSH_INTERVAL_SEC)
        metrics_tick += 1
        cleanup_tick += 1

        if not _track_buffer and not _history_buffer and not _event_buffer:
            continue  # nothing to write

        print(f"[DB WRITER] Flushing: tracks={len(_track_buffer)} history={len(_history_buffer)} events={len(_event_buffer)}")

        try:
            async with AsyncSessionLocal() as session:
                async with session.begin():
                    t = await _flush_tracks(session)
                    h = await _flush_history(session)
                    e = await _flush_events(session)

                    if metrics_tick >= int(METRICS_INTERVAL_SEC / FLUSH_INTERVAL_SEC):
                        await _write_metrics_snapshot(session)
                        metrics_tick = 0

                    if cleanup_tick >= int(CLEANUP_INTERVAL_SEC / FLUSH_INTERVAL_SEC):
                        await _retention_cleanup(session)
                        cleanup_tick = 0

            _stats["tracks_upserted"]  += t
            _stats["history_inserted"] += h
            _stats["events_inserted"]  += e
            _stats["last_flush_at"]     = datetime.now(timezone.utc).isoformat()

            if t or h or e:
                print(f"[DB WRITER] flush OK — tracks={t} history={h} events={e}")
                logger.debug("db_writer", extra={
                    "event": "flush", "tracks": t, "history": h, "events": e,
                })

        except Exception as exc:
            _stats["flush_errors"] += 1
            print(f"[DB ERROR] flush failed: {exc}")
            logger.warning("db_writer", extra={"event": "flush_error", "error": str(exc)})
            # Data stays in buffer — will retry next tick


def stop_writer() -> None:
    global _running
    _running = False


def get_writer_stats() -> dict[str, Any]:
    return {
        **_stats,
        "buffer_tracks":  len(_track_buffer),
        "buffer_history": len(_history_buffer),
        "buffer_events":  len(_event_buffer),
    }

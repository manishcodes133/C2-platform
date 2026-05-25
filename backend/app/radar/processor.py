"""
Radar Stream Processor
The core intelligence pipeline — sits between the async queue and all consumers.

Pipeline per packet:
  1. Dequeue from radar_queue
  2. Normalize (speed → km/h, heading clamp, timestamp parse)
  3. Upsert into TrackStateManager → detect anomalies
  4. Enrich (GeoJSON, speed category, threat classification, approach vector)
  5. Generate events (NEW_TRACK, TRACK_UPDATE, ANOMALY, CRITICAL, THREAT_CHANGE)
  6. Dispatch to:
       a. Fusion engine (ingest_radar)
       b. WebSocket broadcaster
       c. Event broadcaster (event_queue → WebSocket)

Background tasks:
  - Lost track watchdog (runs every 2s)
  - Event broadcaster (drains event_queue → WebSocket)
  - Stats logger (every 500 processed)
"""
from __future__ import annotations

import asyncio
import time
from datetime import datetime, timezone
from typing import Any

from app.core.websocket_manager import manager
from app.logging_config import logger
from app.radar.enrichment import enrich
from app.radar.event_engine import (
    event_queue,
    event_queue_stats,
    generate_events,
    generate_lost_event,
)
from app.radar.queue import dequeue, queue_stats
from app.radar.state_manager import track_state_manager
from app.services.fusion_service import fusion_engine
from app.core.redis_pubsub import publish_track, publish_event
from app.core.fault_tolerance import (
    dlq,
    packet_loss_detector,
    interpolate_position,
    cb_fusion,
)
from app.services.radar.db_writer import buffer_track, buffer_event
from app.services.radar.radar_processor import normalize_for_db

# ── Configuration ─────────────────────────────────────────────────────────────
LOST_WATCHDOG_INTERVAL = 2.0    # seconds between lost-track scans
STATS_LOG_INTERVAL     = 500    # log stats every N processed packets
BATCH_DRAIN_MAX        = 32     # max items to drain per loop iteration

# ── Processor stats ───────────────────────────────────────────────────────────
_stats = {
    "processed":    0,
    "events_total": 0,
    "anomalies":    0,
    "lost_tracks":  0,
    "errors":       0,
    "started_at":   None,
}

_running = False


# ── Normalization ─────────────────────────────────────────────────────────────

def _normalize(raw: dict[str, Any]) -> dict[str, Any]:
    """
    Normalize a validated radar packet.
    - speed: raw value is m/s from simulator/hardware → convert to km/h
    - heading: clamp to 0–360
    - timestamp: ensure ISO string
    """
    data = dict(raw)

    # Speed: validator stores as m/s (from hardware), convert to km/h
    speed_raw = float(data.get("speed") or 0.0)
    data["speed_kmh"] = round(speed_raw * 3.6, 2)   # m/s → km/h

    # Heading: clamp
    data["heading"] = float(data.get("heading") or 0.0) % 360.0

    # Altitude: ensure float
    data["altitude"] = float(data.get("altitude") or 0.0)

    # Timestamp: ensure ISO string (validator already normalizes, but be safe)
    if not data.get("timestamp"):
        data["timestamp"] = datetime.now(timezone.utc).isoformat()

    return data


# ── Single packet pipeline ────────────────────────────────────────────────────

async def _process_one(raw: dict[str, Any]) -> None:
    """Full pipeline for one radar packet."""
    try:
        # Step 1: Normalize (includes radar_id for DB + UI bucketing)
        data = normalize_for_db(_normalize(raw))
        tid  = data["track_id"]

        # Step 2: Packet loss detection — update last-seen timestamp
        packet_loss_detector.update(tid)

        # Step 3: State upsert + anomaly detection
        track, is_new, anomalies = track_state_manager.upsert(data)

    except Exception as exc:
        _stats["errors"] += 1
        dlq.push(raw, reason=str(exc), source="processor")
        logger.error("radar_processor", extra={
            "event":    "process_error",
            "error":    str(exc),
            "track_id": raw.get("track_id"),
        })
        return

    try:

        # Step 3: Enrich
        enriched = enrich(data, anomalies=anomalies)

        # Step 4: Generate events
        events = generate_events(enriched, is_new=is_new, anomalies=anomalies)

        # Step 5a: Feed fusion engine
        asyncio.create_task(_feed_fusion(enriched))

        # Step 5b: Broadcast enriched track to WebSocket + Redis
        asyncio.create_task(_broadcast_track(enriched, events))

        # Step 5c: Publish significant events to Redis
        for ev in events:
            if ev["event"] not in ("TRACK_UPDATE",):
                asyncio.create_task(publish_event(ev))

        # Step 5d: Buffer for DB batch write
        buffer_track(enriched)
        for ev in events:
            buffer_event(ev)

        # Update stats
        _stats["processed"]    += 1
        _stats["events_total"] += len(events)
        if anomalies:
            _stats["anomalies"] += len(anomalies)

        if _stats["processed"] % STATS_LOG_INTERVAL == 0:
            logger.info("radar_processor", extra={
                "event":   "stats",
                **_stats,
                "queue":   queue_stats(),
                "events":  event_queue_stats(),
                "tracks":  track_state_manager.active_count(),
            })

    except Exception as exc:
        _stats["errors"] += 1
        logger.error("radar_processor", extra={
            "event":    "process_error",
            "error":    str(exc),
            "track_id": raw.get("track_id"),
        })


# ── Downstream dispatch ───────────────────────────────────────────────────────

async def _feed_fusion(enriched: dict[str, Any]) -> None:
    """Push enriched track into the fusion engine."""
    try:
        det = {
            "id":         enriched["track_id"],
            "lat":        enriched["lat"],
            "lon":        enriched["lon"],
            "altitude":   enriched.get("altitude", 0.0),
            "speed":      enriched.get("speed_kmh", 0.0) / 3.6,  # back to m/s for fusion
            "heading":    enriched.get("heading", 0.0),
            "confidence": enriched.get("confidence") or _signal_to_confidence(enriched.get("signal_strength")),
            "drone_type": enriched.get("drone_type", "DRONE"),
            "status":     enriched.get("status", "TRACKED"),
            "timestamp":  enriched.get("timestamp"),
            # 🔥 Pass all simulator/RF fields so fusion track has full data
            "doa":        enriched.get("doa", 0.0),
            "frequency":  enriched.get("frequency", "2.4GHz"),
            "signal_dbm": enriched.get("power_dbm") or enriched.get("signal_strength") or -80.0,
            "hop_count":  enriched.get("hop_count", 0),
            "burst":      enriched.get("burst", False),
            "radar_id":   enriched.get("radar_id") or enriched.get("radar_id_tag"),
        }
        await fusion_engine.ingest_radar(det)
    except Exception as exc:
        logger.error("radar_processor", extra={"event": "fusion_feed_error", "error": str(exc)})


async def _broadcast_track(enriched: dict[str, Any], events: list[dict[str, Any]]) -> None:
    """Broadcast processed track + events to all WebSocket clients and Redis."""
    from app.core.channel_manager import channel_manager
    try:
        track_msg = {
            "type":    "track",
            "track_id":     enriched["track_id"],
            "lat":          enriched["lat"],
            "lon":          enriched["lon"],
            "altitude":     enriched.get("altitude"),
            "speed_kmh":    enriched.get("speed_kmh"),
            "heading":      enriched.get("heading"),
            "drone_type":   enriched.get("drone_type"),
            "threat_level": enriched.get("threat_level"),
            "speed_category": enriched.get("speed_category"),
            "distance_m":   enriched.get("distance_m"),
            "is_approaching": enriched.get("is_approaching"),
            "in_restricted_zone": enriched.get("in_restricted_zone"),
            "anomalies":    enriched.get("anomalies", []),
            "geojson":      enriched.get("geojson"),
            "timestamp":    enriched.get("timestamp"),
            "status":       enriched.get("status", "TRACKED"),
            # DOA — Signal Intelligence panel
            "doa":          enriched.get("doa"),
            "doa_delta":    enriched.get("doa_delta"),
            # RF — FFT / Spectrogram / RF Detection
            "frequency":    enriched.get("frequency"),
            "freq_mhz":     enriched.get("freq_mhz"),
            "bandwidth_mhz": enriched.get("bandwidth_mhz"),
            "power_dbm":    enriched.get("power_dbm"),
            "snr_db":       enriched.get("snr_db"),
            # Detection History
            "confidence":   enriched.get("confidence"),
            "signal_type":  enriched.get("signal_type"),
            "range_m":      enriched.get("range_m"),
            "signal_strength": enriched.get("signal_strength"),
        }
        # Broadcast to legacy manager (all WS clients)
        await manager.broadcast({
            "type":    "radar_track",
            "track":   track_msg,
            "events": [
                {k: v for k, v in ev.items() if k != "geojson"}
                for ev in events
                if ev["event"] != "TRACK_UPDATE"
            ],
            "ts": datetime.now(timezone.utc).isoformat(),
        })
        # Broadcast to dedicated tracks channel
        await channel_manager.broadcast(track_msg, "tracks")
        # Publish to Redis for horizontal scaling
        asyncio.create_task(publish_track(track_msg))
    except Exception as exc:
        logger.error("radar_processor", extra={"event": "broadcast_error", "error": str(exc)})


def _signal_to_confidence(signal_dbm: float | None) -> float:
    if signal_dbm is None:
        return 0.7
    return round(max(0.10, min(0.99, (signal_dbm + 100) / 70)), 3)


# ── Background tasks ──────────────────────────────────────────────────────────

async def _lost_track_watchdog() -> None:
    """Periodically scan for lost tracks, emit LOST_TRACK events, and interpolate positions."""
    while _running:
        await asyncio.sleep(LOST_WATCHDOG_INTERVAL)
        try:
            lost = track_state_manager.check_lost_tracks()
            for track in lost:
                # Clean up packet loss detector
                packet_loss_detector.remove(track.track_id)
                ev = generate_lost_event(track.to_dict())
                _stats["lost_tracks"] += 1
                logger.info("radar_processor", extra={
                    "event":    "lost_track",
                    "track_id": track.track_id,
                    "last_seen_s": round(track.age_seconds(), 1),
                })
                asyncio.create_task(manager.broadcast({
                    "type":   "radar_event",
                    "event":  ev,
                    "ts":     datetime.now(timezone.utc).isoformat(),
                }))

            # Dead-reckoning: interpolate positions for tracks with packet loss
            for track in track_state_manager.all_tracks():
                if track.status in ("LOST", "JAMMED"):
                    continue
                if packet_loss_detector.check(track.track_id, source="radar"):
                    delta = track.age_seconds()
                    if delta > 0.5 and track.speed_kmh > 0:
                        est_lat, est_lon = interpolate_position(
                            track.lat, track.lon,
                            track.speed_kmh, track.heading, delta,
                        )
                        # Update position estimate (mark as interpolated)
                        track.lat = est_lat
                        track.lon = est_lon
                        logger.debug("radar_processor", extra={
                            "event":    "interpolated",
                            "track_id": track.track_id,
                            "delta_s":  round(delta, 2),
                        })

        except Exception as exc:
            logger.error("radar_processor", extra={"event": "watchdog_error", "error": str(exc)})


async def _event_broadcaster() -> None:
    """Drain event_queue and broadcast each event to WebSocket clients."""
    from app.core.channel_manager import channel_manager
    from app.routers.radar_api import append_event
    while _running:
        try:
            ev = await asyncio.wait_for(event_queue.get(), timeout=0.5)
            event_queue.task_done()
            # Persist to REST-queryable store
            append_event(dict(ev))
            # Only broadcast significant events (skip TRACK_UPDATE noise)
            if ev.get("event") not in ("TRACK_UPDATE",):
                # Dedicated events channel
                await channel_manager.broadcast({
                    "type":  "radar_event",
                    "event": ev,
                    "ts":    datetime.now(timezone.utc).isoformat(),
                }, "events")
                # Legacy broadcast
                await manager.broadcast({
                    "type":  "radar_event",
                    "event": ev,
                    "ts":    datetime.now(timezone.utc).isoformat(),
                })
        except asyncio.TimeoutError:
            continue
        except Exception as exc:
            logger.error("radar_processor", extra={"event": "event_broadcast_error", "error": str(exc)})


# ── Main processor loop ───────────────────────────────────────────────────────

async def radar_stream_processor() -> None:
    """
    Main processing loop.
    Reads from radar_queue, runs full pipeline per packet.
    Also starts background watchdog and event broadcaster.
    """
    global _running
    _running = True
    _stats["started_at"] = datetime.now(timezone.utc).isoformat()

    logger.info("radar_processor", extra={"event": "processor_started"})

    # Start background tasks
    asyncio.create_task(_lost_track_watchdog(),  name="radar-lost-watchdog")
    asyncio.create_task(_event_broadcaster(),    name="radar-event-broadcaster")

    while _running:
        # Drain up to BATCH_DRAIN_MAX items per iteration for throughput
        drained = 0
        while drained < BATCH_DRAIN_MAX:
            item = await dequeue(timeout=0.05)
            if item is None:
                break
            await _process_one(item)
            drained += 1

        if drained == 0:
            # Nothing in queue — yield to event loop
            await asyncio.sleep(0.01)

    logger.info("radar_processor", extra={
        "event":     "processor_stopped",
        "processed": _stats["processed"],
    })


def stop_processor() -> None:
    global _running
    _running = False


def get_processor_stats() -> dict[str, Any]:
    return {
        **_stats,
        "queue":   queue_stats(),
        "events":  event_queue_stats(),
        "tracks":  track_state_manager.active_count(),
        "track_snapshot_count": len(track_state_manager.all_tracks()),
    }

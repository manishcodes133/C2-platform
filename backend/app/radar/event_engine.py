"""
Radar Event Engine
Generates structured events from enriched radar track data.

Event types:
  NEW_TRACK      — first time a track_id is seen
  TRACK_UPDATE   — position / state updated
  LOST_TRACK     — no update for LOST_TIMEOUT_SEC seconds
  ANOMALY        — sudden speed jump or heading change
  CRITICAL       — track enters restricted zone or threat = CRITICAL
  THREAT_CHANGE  — threat level escalated (LOW→MEDIUM, etc.)

Each event is a dict pushed to the event_queue for downstream consumers
(WebSocket broadcaster, DB writer, alert system).
"""
from __future__ import annotations

import asyncio
import time
from datetime import datetime, timezone
from typing import Any

from app.logging_config import logger

# ── Event queue ───────────────────────────────────────────────────────────────
# Separate from radar_queue — events are higher-priority, lower-volume
EVENT_QUEUE_MAX = 5_000
event_queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=EVENT_QUEUE_MAX)

# ── Severity ordering ─────────────────────────────────────────────────────────
_SEVERITY_ORDER = {"LOW": 0, "MEDIUM": 1, "HIGH": 2, "CRITICAL": 3}

# ── Per-track previous threat level (for escalation detection) ────────────────
_prev_threat: dict[str, str] = {}


# ── Event builders ────────────────────────────────────────────────────────────

def _make_event(
    event_type: str,
    track_id: str,
    severity: str,
    enriched: dict[str, Any],
    detail: str = "",
) -> dict[str, Any]:
    return {
        "event":      event_type,
        "track_id":   track_id,
        "severity":   severity,
        "timestamp":  datetime.now(timezone.utc).isoformat(),
        "lat":        enriched.get("lat"),
        "lon":        enriched.get("lon"),
        "altitude":   enriched.get("altitude"),
        "speed_kmh":  enriched.get("speed_kmh"),
        "heading":    enriched.get("heading"),
        "drone_type": enriched.get("drone_type", "UNKNOWN"),
        "threat_level": enriched.get("threat_level", "LOW"),
        "distance_m": enriched.get("distance_m"),
        "detail":     detail,
        "geojson":    enriched.get("geojson"),
    }


def _emit(event: dict[str, Any]) -> None:
    """Non-blocking push to event_queue. Drops if full (log warning)."""
    try:
        event_queue.put_nowait(event)
        logger.debug("event_engine", extra={
            "event_type": event["event"],
            "track_id":   event["track_id"],
            "severity":   event["severity"],
        })
    except asyncio.QueueFull:
        logger.warning("event_engine", extra={
            "event":    "event_queue_full_drop",
            "track_id": event.get("track_id"),
        })


# ── Main event generation ─────────────────────────────────────────────────────

def generate_events(
    enriched: dict[str, Any],
    is_new: bool,
    anomalies: list[str],
) -> list[dict[str, Any]]:
    """
    Generate all events for one processed radar packet.
    Emits to event_queue and returns the list for the processor to log/forward.
    """
    tid      = enriched["track_id"]
    threat   = enriched.get("threat_level", "LOW")
    in_zone  = enriched.get("in_restricted_zone", False)
    events: list[dict[str, Any]] = []

    # ── NEW_TRACK ─────────────────────────────────────────────────────────────
    if is_new:
        ev = _make_event(
            "NEW_TRACK", tid, threat, enriched,
            detail=f"First detection — {enriched.get('drone_type', 'UNKNOWN')} "
                   f"@ {enriched.get('distance_m', 0):.0f}m",
        )
        events.append(ev)
        _emit(ev)
        _prev_threat[tid] = threat

    else:
        # ── TRACK_UPDATE ──────────────────────────────────────────────────────
        ev = _make_event(
            "TRACK_UPDATE", tid, "LOW", enriched,
            detail=f"pos ({enriched.get('lat'):.5f}, {enriched.get('lon'):.5f}) "
                   f"spd {enriched.get('speed_kmh', 0):.1f} km/h",
        )
        events.append(ev)
        _emit(ev)

        # ── THREAT_CHANGE (escalation only) ───────────────────────────────────
        prev = _prev_threat.get(tid, "LOW")
        if _SEVERITY_ORDER.get(threat, 0) > _SEVERITY_ORDER.get(prev, 0):
            ev2 = _make_event(
                "THREAT_CHANGE", tid, threat, enriched,
                detail=f"Escalated {prev} → {threat}: {', '.join(enriched.get('threat_reasons', [])[:3])}",
            )
            events.append(ev2)
            _emit(ev2)
        _prev_threat[tid] = threat

    # ── ANOMALY ───────────────────────────────────────────────────────────────
    for anom in anomalies:
        ev = _make_event(
            "ANOMALY", tid, "HIGH", enriched,
            detail=anom,
        )
        events.append(ev)
        _emit(ev)

    # ── CRITICAL (restricted zone) ────────────────────────────────────────────
    if in_zone:
        zone = enriched.get("restricted_zone_name", "UNKNOWN")
        ev = _make_event(
            "CRITICAL", tid, "CRITICAL", enriched,
            detail=f"Inside restricted zone: {zone}",
        )
        events.append(ev)
        _emit(ev)

    return events


def generate_lost_event(track_dict: dict[str, Any]) -> dict[str, Any]:
    """Generate a LOST_TRACK event from a TrackState.to_dict() snapshot."""
    ev = {
        "event":      "LOST_TRACK",
        "track_id":   track_dict["track_id"],
        "severity":   "MEDIUM",
        "timestamp":  datetime.now(timezone.utc).isoformat(),
        "lat":        track_dict.get("lat"),
        "lon":        track_dict.get("lon"),
        "altitude":   track_dict.get("altitude"),
        "speed_kmh":  track_dict.get("speed_kmh"),
        "heading":    track_dict.get("heading"),
        "drone_type": track_dict.get("drone_type", "UNKNOWN"),
        "threat_level": "LOW",
        "distance_m": None,
        "detail":     f"No update for >{10}s — track lost",
        "geojson":    None,
    }
    _emit(ev)
    _prev_threat.pop(track_dict["track_id"], None)
    return ev


def event_queue_stats() -> dict[str, Any]:
    return {
        "depth":    event_queue.qsize(),
        "max":      EVENT_QUEUE_MAX,
        "tracked":  len(_prev_threat),
    }

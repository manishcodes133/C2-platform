"""
RadarProcessor — normalize simulator/hardware packets for DB persistence.
Used by the canonical queue → processor → db_writer pipeline.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any


def _coerce_datetime(value: Any) -> datetime:
    """Normalize ISO string or datetime for asyncpg TIMESTAMP columns."""
    if isinstance(value, datetime):
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)
    if isinstance(value, str) and value.strip():
        raw = value.strip().replace("Z", "+00:00")
        try:
            dt = datetime.fromisoformat(raw)
        except ValueError:
            return datetime.now(timezone.utc)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    return datetime.now(timezone.utc)


RADAR_PORT_MAP = {
    9100: "RADAR_1",
    9101: "RADAR_2",
    9102: "RADAR_3",
    9103: "RADAR_4",
}


def resolve_radar_id(raw: dict[str, Any], fallback: str = "RADAR_1") -> str:
    rid = raw.get("radar_id") or raw.get("radar_id_tag") or fallback
    if rid in RADAR_PORT_MAP.values():
        return rid
    port = raw.get("port")
    if port in RADAR_PORT_MAP:
        return RADAR_PORT_MAP[port]
    return fallback


def build_track_id(radar_id: str, raw_id: str | int) -> str:
    s = str(raw_id)
    if s.startswith(radar_id):
        return s
    return f"{radar_id}_{s}"


def normalize_for_db(raw: dict[str, Any]) -> dict[str, Any]:
    """
      Normalize validated packet → enriched-compatible dict with radar_id.
    speed in raw is m/s from validator; speed_kmh computed here.
    """
    data = dict(raw)
    print("$$$$$$$", data)
    radar_id = resolve_radar_id(data)

    tid = data.get("track_id") or data.get("id")
    if tid:
        data["track_id"] = build_track_id(radar_id, tid)

    speed_raw = float(data.get("speed") or 0.0)
    if data.get("speed_kmh") is None:
        data["speed_kmh"] = round(speed_raw * 3.6, 2)

    data["heading"] = float(data.get("heading") or 0.0) % 360.0
    data["altitude"] = float(data.get("altitude") or 0.0)
    data["radar_id"] = radar_id
    data["source"] = data.get("source") or "simulator"

    if not data.get("timestamp"):
        data["timestamp"] = datetime.now(timezone.utc).isoformat()

    if not data.get("threat_level"):
        data["threat_level"] = "LOW"

    if not data.get("status"):
        data["status"] = "TRACKED"

    if data.get("source_port") is not None:
        try:
            data["source_port"] = int(data["source_port"])
        except (TypeError, ValueError):
            data["source_port"] = None

    dist = data.get("distance_m") or data.get("range_m")
    if dist is not None:
        data["distance_m"] = float(dist)

    return data


def to_db_row(enriched: dict[str, Any]) -> dict[str, Any]:
    """Map enriched track → radar_tracks UPSERT row."""
    import json

    radar_id = resolve_radar_id(enriched)
    return {
        "track_id": enriched["track_id"],
        "radar_id": radar_id,
        "lat": enriched.get("lat", 0.0),
        "lon": enriched.get("lon", 0.0),
        "altitude": enriched.get("altitude", 0.0),
        "speed_kmh": enriched.get("speed_kmh", 0.0),
        "heading": enriched.get("heading", 0.0),
        "signal_dbm": enriched.get("signal_strength")
        or enriched.get("power_dbm")
        or -80.0,
        "drone_type": enriched.get("drone_type", "UNKNOWN"),
        "status": enriched.get("status", "TRACKED"),
        "threat_level": enriched.get("threat_level", "LOW"),
        "distance_m": enriched.get("distance_m"),
        "source_port": enriched.get("source_port"),
        "source": enriched.get("source", "simulator"),
        "is_approaching": enriched.get("is_approaching", False),
        "in_restricted_zone": enriched.get("in_restricted_zone", False),
        "anomalies": json.dumps(enriched.get("anomalies", [])),
        "last_updated": _coerce_datetime(
            enriched.get("received_at") or enriched.get("timestamp")
        ),
    }


def to_history_row(enriched: dict[str, Any]) -> dict[str, Any]:
    return {
        "track_id": enriched["track_id"],
        "lat": enriched.get("lat", 0.0),
        "lon": enriched.get("lon", 0.0),
        "altitude": enriched.get("altitude", 0.0),
        "speed_kmh": enriched.get("speed_kmh", 0.0),
        "heading": enriched.get("heading", 0.0),
        "signal_dbm": enriched.get("signal_strength") or enriched.get("power_dbm"),
        "drone_type": enriched.get("drone_type", "UNKNOWN"),
        "status": enriched.get("status", "TRACKED"),
        "threat_level": enriched.get("threat_level", "LOW"),
        "recorded_at": _coerce_datetime(
            enriched.get("received_at") or enriched.get("timestamp")
        ),
    }

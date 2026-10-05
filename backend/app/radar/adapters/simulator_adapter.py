"""
Simulator Adapter — Cartesian / flat-track → full radar intelligence format

Converts external simulator frames into the complete field set expected by
the entire pipeline:
  validator → processor → enrichment → event_engine → fusion → WebSocket → UI

Supported input formats
-----------------------
Format A — Cartesian multi-target frame:
    {
        "targets": [
            {
                "target_id":     1,
                "position_x_m":  1027,
                "position_y_m": -11555,
                "velocity_mps":  59,
                "heading_deg":  -132,
                "angle_deg":     47,        ← DOA
                "range_m":       11600,
                "timestamp_utc": "2026-04-26T14:23:45Z"
            }
        ]
    }

Format B — flat single track (already lat/lon):
    {
        "track_id":  "TRK_001",
        "lat":        28.61,
        "lon":        77.20,
        "speed":      45,
        "heading":    270,
        "timestamp":  "..."
    }

Output (per track) — complete field set for ALL UI modules
----------------------------------------------------------
    {
        # Core (required by validator)
        "track_id":        "SIM_001",
        "lat":             12.9820,
        "lon":             77.6039,
        "altitude":        150.0,
        "speed":           59.0,          # m/s  (processor converts to km/h)
        "heading":         228.0,         # [0, 360)
        "signal_strength": -75.0,
        "drone_type":      "DRONE",
        "timestamp":       "2026-04-26T14:23:45+00:00",
        "source":          "simulator",

        # DOA — Signal Intelligence panel
        "doa":             47.0,          # angle_deg from simulator

        # RF — FFT / Spectrogram / RF Detection panel
        "frequency":       "2.4GHz",
        "freq_mhz":        2440,
        "bandwidth_mhz":   22,
        "power_dbm":       -75.0,

        # Detection History
        "status":          "DETECTED",
        "confidence":      0.82,
        "signal_type":     "DRONE",

        # Radar geometry
        "range_m":         11600.0,
        "distance_m":      11600.0,
    }
"""
from __future__ import annotations

import math
import os
import random
from datetime import datetime, timezone
from typing import Any

from app.logging_config import logger

from app.services.radar.radar_registry import RADAR_CACHE1, get_radar_origin

# RADAR_ORIGINS = {
#     "RADAR_2": (12.9716, 77.5946),  # Bangalore
#     "RADAR_1": (18.5204, 73.8567),  # Pune
#     "RADAR_3": (19.0760, 72.8777),  # Mumbai
# }

# ── Reference origin ──────────────────────────────────────────────────────────
# BASE_LAT: float = float(os.getenv("RADAR_BASE_LAT", "12.9716"))
# BASE_LON: float = float(os.getenv("RADAR_BASE_LON", "77.5946"))
_M_PER_DEG_LAT: float = 111_320.0

# ── RF frequency pool (realistic drone bands) ─────────────────────────────────
_FREQ_POOL = [
    ("2.4GHz", 2440, 22),
    ("5.8GHz", 5800, 38),
    ("900MHz",  915, 12),
]



# origin = get_radar_origin("RADAR1")

# print("0000000000000000000000", RADAR_CACHE)

# Per-track frequency assignment (stable across updates)
_track_freq: dict[str, tuple[str, int, int]] = {}


def _assign_freq(track_id: str) -> tuple[str, int, int]:
    """Assign a stable RF frequency to a track (deterministic per track_id)."""
    if track_id not in _track_freq:
        _track_freq[track_id] = random.choice(_FREQ_POOL)
    return _track_freq[track_id]


# ── Helpers ───────────────────────────────────────────────────────────────────

# def _xy_to_latlon(x_m: float, y_m: float) -> tuple[float, float]:
#     """Radar-local Cartesian (x=East, y=North) metres → WGS-84."""
#     lat = BASE_LAT + (y_m / _M_PER_DEG_LAT)
#     lon = BASE_LON + (x_m / (_M_PER_DEG_LAT * math.cos(math.radians(lat))))
#     return round(lat, 6), round(lon, 6)

# def _xy_to_latlon(x_m: float, y_m: float, radar_id: str):
#     base_lat, base_lon = RADAR_ORIGINS.get(
#         radar_id,
#         (12.9716, 77.5946)  # default
#     )

#     lat = base_lat + (y_m / _M_PER_DEG_LAT)
#     lon = base_lon + (
#         x_m / (_M_PER_DEG_LAT * math.cos(math.radians(lat)))
#     )

#     return round(lat, 6), round(lon, 6)

def _xy_to_latlon(x_m: float, y_m: float, radar_id: str) -> tuple[float, float]:
    """
    Convert radar-local Cartesian (x=East, y=North) metres to WGS-84.
    Uses radar origin from DB cache; falls back to env-var if not found.
    """
    origin = get_radar_origin(radar_id)
    # get_radar_origin() always returns a valid tuple (never None)
    base_lat, base_lon = origin

    lat = base_lat + (y_m / _M_PER_DEG_LAT)
    lon = (
        base_lon
        + x_m
        / (_M_PER_DEG_LAT * math.cos(math.radians(lat)))
    )

    return round(lat, 6), round(lon, 6)


def _calculate_range(
    lat: float,
    lon: float,
    radar_id: str,
) -> float:
    """Calculate distance in metres from the radar origin to the given lat/lon."""
    # get_radar_origin() always returns a valid tuple (never None)
    base_lat, base_lon = get_radar_origin(radar_id)

    dx = (
        (lon - base_lon)
        * _M_PER_DEG_LAT
        * math.cos(math.radians(lat))
    )

    dy = (
        (lat - base_lat)
        * _M_PER_DEG_LAT
    )

    return math.sqrt(dx**2 + dy**2)

def _norm_heading(deg: Any) -> float:
    """Normalise any heading value to [0, 360)."""
    if deg is None:
        return 0.0
    return float(deg) % 360.0


def _parse_ts(raw: Any) -> str:
    """Return ISO-8601 UTC string from whatever timestamp the simulator sends."""
    if not raw:
        return datetime.now(timezone.utc).isoformat()
    if isinstance(raw, (int, float)):
        return datetime.fromtimestamp(raw, tz=timezone.utc).isoformat()
    ts = str(raw).strip()
    for fmt in (
        "%Y-%m-%dT%H:%M:%SZ",
        "%Y-%m-%dT%H:%M:%S.%fZ",
        "%Y-%m-%dT%H:%M:%S%z",
        "%Y-%m-%dT%H:%M:%S.%f%z",
        "%Y-%m-%dT%H:%M:%S",
        "%Y-%m-%dT%H:%M:%S.%f",
    ):
        try:
            dt = datetime.strptime(ts, fmt)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(timezone.utc).isoformat()
        except ValueError:
            continue
    return datetime.now(timezone.utc).isoformat()


def _confidence_from_signal(signal_dbm: float) -> float:
    """Map signal strength (dBm) to confidence [0.60, 0.95]."""
    # -50 dBm → 0.95, -100 dBm → 0.60
    return round(max(0.60, min(0.95, (signal_dbm + 100) / 70 + 0.30)), 2)


def _build_track(
    track_id: str,
    lat: float,
    lon: float,
    altitude: float,
    speed: float,
    heading: float,
    signal_strength: float,
    drone_type: str,
    timestamp: str,
    doa: float,
    range_m: float,
) -> dict[str, Any]:
    """Assemble the complete track dict for the pipeline."""
    freq_str, freq_mhz, bw_mhz = _assign_freq(track_id)
    confidence = _confidence_from_signal(signal_strength)

    track = {
        # ── Core (validator required) ──────────────────────────────────────
        "track_id":        track_id,
        "lat":             round(lat, 6),
        "lon":             round(lon, 6),
        "altitude":        round(altitude, 1),
        "speed":           round(speed, 2),       # m/s — processor converts to km/h
        "heading":         round(heading, 1),
        "signal_strength": round(signal_strength, 1),
        "drone_type":      drone_type,
        "timestamp":       timestamp,
        "source":          "simulator",

        # ── DOA — Signal Intelligence panel ───────────────────────────────
        "doa":             round(doa, 1),
        "doa_delta":       round(random.uniform(0, 5), 1),

        # ── RF fields — FFT / Spectrogram / RF Detection ───────────────────
        "frequency":       freq_str,
        "freq_mhz":        freq_mhz,
        "bandwidth_mhz":   bw_mhz,
        "power_dbm":       round(signal_strength, 1),
        "snr_db":          round(random.uniform(8, 30), 1),

        # ── Detection History ──────────────────────────────────────────────
        "status":          "DETECTED",
        "confidence":      confidence,
        "signal_type":     "DRONE",

        # ── Radar geometry ─────────────────────────────────────────────────
        "range_m":         round(range_m, 1),
        "distance_m":      round(range_m, 1),
    }

    return track


# ── Format detection ──────────────────────────────────────────────────────────

def is_cartesian_frame(raw: dict[str, Any]) -> bool:
    return "targets" in raw and isinstance(raw["targets"], list)


# ── Format A: Cartesian multi-target frame ────────────────────────────────────

def adapt_cartesian_frame(raw: dict[str, Any]) -> list[dict[str, Any]]:
    """Convert a Cartesian multi-target frame into normalised track dicts."""
    targets = raw.get("targets", [])
    frame_ts = raw.get("timestamp_utc") or raw.get("timestamp") or raw.get("ts")

    logger.info("sim_adapter", extra={
        "event":        "SIM RAW FRAME RECEIVED",
        "target_count": len(targets),
    })

    tracks: list[dict[str, Any]] = []

    for t in targets:
        if not isinstance(t, dict):
            continue

        # ── ID + radar ────────────────────────────────────────────────────
        raw_radar = raw.get("radar_id") or t.get("radar_id") or "RADAR_1"
        frame_radar = str(raw_radar).upper()
        
        raw_id = (
            t.get("target_id")
            or t.get("id")
            or t.get("track_id")
            or t.get("uid")
        )
        if raw_id is None:
            continue
        rid_str = str(raw_id)
        track_id = rid_str if rid_str.startswith(frame_radar) else f"{frame_radar}_{rid_str}"
        
        # ── Position (lat/lon preferred — multi_radar_simulator format) ───
        if t.get("lat") is not None and t.get("lon") is not None:
            lat = float(t["lat"])
            lon = float(t["lon"])
        else:
            x_m = float(t.get("position_x_m") or t.get("position_x") or t.get("x_m") or t.get("x") or 0.0)
            y_m = float(t.get("position_y_m") or t.get("position_y") or t.get("y_m") or t.get("y") or 0.0)
            lat, lon = _xy_to_latlon(x_m, y_m, frame_radar)

        # ── Kinematics ────────────────────────────────────────────────────
        speed   = float(t.get("velocity_mps") or t.get("speed") or t.get("velocity") or 0.0)
        heading = _norm_heading(t.get("heading_deg") or t.get("heading") or t.get("course"))

        # ── DOA — angle_deg is the Direction of Arrival ───────────────────
        doa = _norm_heading(
            t.get("angle_deg")
            or t.get("doa")
            or t.get("doa_deg")
            or t.get("azimuth_deg")
            or heading   # fallback: use heading if no DOA field
        )

        # ── Range ─────────────────────────────────────────────────────────
        range_m = float(t.get("range_m") or t.get("distance_m") or t.get("range") or 0.0)
        if range_m == 0.0:
            range_m = _calculate_range(
                lat,
                lon,
                frame_radar,
            )

        # ── Altitude ──────────────────────────────────────────────────────
        altitude = float(
            t.get("altitude_m") or t.get("altitude") or t.get("alt") or t.get("height") or 100.0
        )

        # ── Signal ────────────────────────────────────────────────────────
        signal_strength = float(
            t.get("signal_strength") or t.get("power_dbm") or t.get("rssi") or -75.0
        )

        # ── Drone type ────────────────────────────────────────────────────
        drone_type = str(
            t.get("drone_type") or t.get("type") or t.get("classification") or "DRONE"
        )
        if drone_type in ("UNKNOWN", ""):
            drone_type = "DRONE"

        # ── Timestamp ─────────────────────────────────────────────────────
        ts = _parse_ts(
            t.get("timestamp_utc") or t.get("timestamp") or t.get("ts") or frame_ts
        )

        threat_level = str(
            t.get("threat_level") or raw.get("threat_level") or "LOW"
        ).upper()

        track = _build_track(
            track_id, lat, lon, altitude, speed, heading,
            signal_strength, drone_type, ts, doa, range_m,
        )
        track["radar_id"] = frame_radar
        track["threat_level"] = threat_level
        tracks.append(track)

    logger.info("sim_adapter", extra={
        "event": "SIM TARGETS PARSED",
        "count": len(tracks),
    })

    return tracks


class SimulatorAdapter:
    """Wrapper class providing normalize method for simulator payloads."""
    @staticmethod
    def normalize(raw: dict[str, Any], radar_id: str = "RADAR_1") -> list[dict[str, Any]]:
        return adapt(raw, radar_id=radar_id)


# ── Format B: flat lat/lon track ──────────────────────────────────────────────

def adapt_flat_track(raw: dict[str, Any]) -> dict[str, Any] | None:
    """Normalise a single flat track dict (already lat/lon)."""
    raw_id = (
        raw.get("track_id") or raw.get("id")
        or raw.get("target_id") or raw.get("uid")
    )
    if not raw_id:
        return None

    lat = raw.get("lat") or raw.get("latitude")
    lon = raw.get("lon") or raw.get("longitude")
    if lat is None or lon is None:
        return None

    frame_radar = str(raw.get("radar_id") or raw.get("radar_id_tag") )
    track_id = str(raw_id)
    if not track_id.startswith(frame_radar):
        track_id = f"{frame_radar}_{track_id}"

    speed   = float(raw.get("speed") or raw.get("velocity_mps") or raw.get("velocity") or 0.0)
    heading = _norm_heading(raw.get("heading") or raw.get("heading_deg") or raw.get("course"))
    doa     = _norm_heading(
        raw.get("doa") or raw.get("angle_deg") or raw.get("doa_deg") or heading
    )
    altitude = float(raw.get("altitude") or raw.get("alt") or raw.get("altitude_m") or 100.0)
    signal_strength = float(
        raw.get("signal_strength") or raw.get("power_dbm") or raw.get("rssi") or -75.0
    )
    drone_type = str(raw.get("drone_type") or raw.get("type") or "DRONE").upper()
    if drone_type in ("UNKNOWN", ""):
        drone_type = "DRONE"
    ts = _parse_ts(raw.get("timestamp") or raw.get("timestamp_utc") or raw.get("ts"))

    # Range: compute from lat/lon if not provided
    range_m = float(raw.get("range_m") or raw.get("distance_m") or 0.0)
    # if range_m == 0.0:
    #     dx = (float(lon) - BASE_LON) * _M_PER_DEG_LAT * math.cos(math.radians(float(lat)))
    #     dy = (float(lat) - BASE_LAT) * _M_PER_DEG_LAT
    #     range_m = math.sqrt(dx**2 + dy**2)

    if range_m == 0.0:
        range_m = _calculate_range(
            float(lat),
            float(lon),
            frame_radar,
        )

    track = _build_track(
        track_id, float(lat), float(lon), altitude, speed, heading,
        signal_strength, drone_type, ts, doa, range_m,
    )
    track["radar_id"] = frame_radar
    track["threat_level"] = str(raw.get("threat_level") or "LOW").upper()
    return track


# ── Universal entry point ─────────────────────────────────────────────────────

def adapt(raw: dict[str, Any], radar_id: str | None = None) -> list[dict[str, Any]]:
    """
    Detect format and return list of fully-normalised track dicts.
    Handles Cartesian frames and flat single-track dicts.
    """
    if radar_id and "radar_id" not in raw:
        raw = dict(raw)
        raw["radar_id"] = radar_id

    if is_cartesian_frame(raw):
        return adapt_cartesian_frame(raw)

    track = adapt_flat_track(raw)
    if track:
        return [track]

    logger.debug("sim_adapter", extra={
        "event": "unrecognised_format",
        "keys":  list(raw.keys()),
    })
    return []

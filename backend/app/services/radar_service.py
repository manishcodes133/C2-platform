"""
Radar Service — manages the in-memory radar state and pre-generates
the 3000-point detection dataset for REST access and WebSocket streaming.
"""
import math
import random
from datetime import datetime, timezone
from typing import Any

from app.core.websocket_manager import manager


# ── Drone profiles ────────────────────────────────────────────────────────────

DRONE_PROFILES: dict[str, dict] = {
    "QUADCOPTER":         {"speed_min": 5,  "speed_max": 20,  "alt_min": 30,  "alt_max": 150, "rcs_min": 0.010, "rcs_max": 0.050, "maneuver": 0.30, "threat": "LOW",      "weight": 35},
    "FPV_RACER":          {"speed_min": 15, "speed_max": 40,  "alt_min": 10,  "alt_max": 100, "rcs_min": 0.008, "rcs_max": 0.030, "maneuver": 0.60, "threat": "MEDIUM",   "weight": 25},
    "MILITARY_UAV":       {"speed_min": 20, "speed_max": 60,  "alt_min": 100, "alt_max": 500, "rcs_min": 0.050, "rcs_max": 0.150, "maneuver": 0.20, "threat": "HIGH",     "weight": 15},
    "NANO_DRONE":         {"speed_min": 3,  "speed_max": 12,  "alt_min": 10,  "alt_max": 50,  "rcs_min": 0.002, "rcs_max": 0.010, "maneuver": 0.50, "threat": "MEDIUM",   "weight": 10},
    "LOITERING_MUNITION": {"speed_min": 25, "speed_max": 80,  "alt_min": 50,  "alt_max": 300, "rcs_min": 0.030, "rcs_max": 0.100, "maneuver": 0.40, "threat": "CRITICAL", "weight": 8},
    "BIRD":               {"speed_min": 5,  "speed_max": 18,  "alt_min": 20,  "alt_max": 200, "rcs_min": 0.005, "rcs_max": 0.020, "maneuver": 0.80, "threat": "LOW",      "weight": 7},
}

BASE_LAT     = 12.9716
BASE_LON     = 77.5946
MAX_RANGE_M  = 15_000.0


def _rand(a: float, b: float) -> float:
    return a + random.random() * (b - a)


def _spawn_target(tid: int) -> dict:
    """Create one simulated target."""
    keys    = list(DRONE_PROFILES.keys())
    weights = [DRONE_PROFILES[k]["weight"] for k in keys]
    dtype   = random.choices(keys, weights=weights)[0]
    p       = DRONE_PROFILES[dtype]

    angle   = _rand(0, 2 * math.pi)
    range_m = _rand(MAX_RANGE_M * 0.3, MAX_RANGE_M * 0.95)
    x = range_m * math.cos(angle)
    y = range_m * math.sin(angle)
    lat = BASE_LAT + y / 111_320
    lon = BASE_LON + x / (111_320 * math.cos(math.radians(BASE_LAT)))

    return {
        "id":       f"TGT_{tid:04d}",
        "dtype":    dtype,
        "lat":      lat,
        "lon":      lon,
        "altitude": _rand(p["alt_min"], p["alt_max"]),
        "speed":    _rand(p["speed_min"], p["speed_max"]),
        "heading":  _rand(0, 360),
        "rcs":      _rand(p["rcs_min"], p["rcs_max"]),
        "maneuver": p["maneuver"],
        "threat":   p["threat"],
        "status":   "NEW",
        "age":      0,
    }


def _detection_from_target(t: dict) -> dict:
    """Convert a target state to a radar detection payload."""
    dx = (t["lon"] - BASE_LON) * 111_320 * math.cos(math.radians(t["lat"]))
    dy = (t["lat"] - BASE_LAT) * 111_320
    range_m   = math.sqrt(dx**2 + dy**2)
    azimuth   = (math.degrees(math.atan2(dx, dy)) + 360) % 360
    elevation = math.degrees(math.atan2(t["altitude"], max(range_m, 1)))

    # Confidence model
    base_conf      = 0.95 - (range_m / MAX_RANGE_M) * 0.30
    rcs_factor     = min(1.0, t["rcs"] / 0.05)
    maneuver_pen   = t["maneuver"] * 0.15
    noise          = _rand(-0.05, 0.05)
    confidence     = max(0.20, min(0.99, base_conf * rcs_factor - maneuver_pen + noise))

    if t["dtype"] == "BIRD":
        confidence = _rand(0.20, 0.55)

    return {
        "type":       "radar_detection",
        "id":         t["id"],
        "drone_type": t["dtype"],
        "range_m":    round(range_m, 1),
        "azimuth":    round(azimuth, 2),
        "elevation":  round(elevation, 2),
        "speed":      round(t["speed"], 1),
        "rcs":        round(t["rcs"], 4),
        "confidence": round(confidence, 3),
        "lat":        round(t["lat"], 6),
        "lon":        round(t["lon"], 6),
        "altitude":   round(t["altitude"], 1),
        "heading":    round(t["heading"], 1),
        "threat":     t["threat"],
        "status":     t["status"],
        "timestamp":  datetime.now(timezone.utc).isoformat(),
    }


def _update_target(t: dict, dt: float = 0.1) -> dict:
    """Advance target state by dt seconds."""
    t["age"] += 1
    rad  = math.radians(t["heading"])
    step = t["speed"] * dt
    t["lat"] += (step * math.cos(rad)) / 111_320
    t["lon"] += (step * math.sin(rad)) / (111_320 * math.cos(math.radians(t["lat"])))

    if random.random() < t["maneuver"] * 0.05:
        t["heading"] = (t["heading"] + _rand(-30, 30)) % 360

    p = DRONE_PROFILES[t["dtype"]]
    t["speed"] = max(p["speed_min"], min(p["speed_max"], t["speed"] + _rand(-1, 1)))
    t["altitude"] = max(5.0, t["altitude"] + _rand(-2, 2))

    if t["status"] == "NEW" and t["age"] > 3:
        t["status"] = "TRACKING"
    if t["age"] > 250:
        t["status"] = "LOST"

    return t


# ── Pre-generated dataset (3000 points) ──────────────────────────────────────

def generate_dataset(n: int = 3000) -> list[dict]:
    """
    Generate n radar detection records by simulating targets over time.
    Returns a list of detection dicts ready for REST or bulk export.
    """
    targets: list[dict] = []
    records: list[dict] = []
    tid = 0

    for tick in range(n):
        # Spawn new targets
        if tick % 40 == 0 and len(targets) < 15:
            targets.append(_spawn_target(tid))
            tid += 1

        # Update + collect
        for t in targets:
            _update_target(t, dt=0.1)
            records.append(_detection_from_target(t))

        # Remove lost
        targets = [t for t in targets if t["status"] != "LOST"]

        if len(records) >= n:
            break

    return records[:n]


# ── Live streaming state ──────────────────────────────────────────────────────

class RadarStreamState:
    """Holds live target state for the streaming WebSocket endpoint."""

    def __init__(self):
        self._targets: list[dict] = []
        self._tid = 0
        self._tick = 0

    def tick(self) -> list[dict]:
        self._tick += 1

        # Spawn
        if self._tick % 50 == 0 and len(self._targets) < 12:
            self._targets.append(_spawn_target(self._tid))
            self._tid += 1

        # Update
        for t in self._targets:
            _update_target(t, dt=0.1)

        # Remove lost
        self._targets = [t for t in self._targets if t["status"] != "LOST"]

        return [_detection_from_target(t) for t in self._targets]


_stream_state = RadarStreamState()


async def radar_tick() -> list[dict]:
    """Called every 100ms by the WebSocket endpoint."""
    detections = _stream_state.tick()
    for det in detections:
        await manager.broadcast(det)
    return detections

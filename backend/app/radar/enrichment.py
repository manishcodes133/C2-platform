"""
Radar Data Enrichment
Transforms a validated + normalized radar packet into an intelligence object.

Adds:
  - GeoJSON point
  - Speed category (slow / medium / fast)
  - Rule-based threat classification
  - Distance to base
  - Approach vector analysis
  - Altitude band
"""
from __future__ import annotations

import math
from typing import Any

# ── Base / protected zone config ──────────────────────────────────────────────
BASE_LAT = 12.9716
BASE_LON = 77.5946

# Restricted zones: list of (lat, lon, radius_m, name)
RESTRICTED_ZONES: list[tuple[float, float, float, str]] = [
    (BASE_LAT, BASE_LON, 500.0,   "COMMAND_CENTER"),
    (BASE_LAT + 0.02, BASE_LON + 0.01, 300.0, "RADAR_SITE"),
    (BASE_LAT - 0.01, BASE_LON + 0.03, 400.0, "COMMS_TOWER"),
]


# ── Haversine ─────────────────────────────────────────────────────────────────

def _haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    R = 6_371_000.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (math.sin(dlat / 2) ** 2
         + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2))
         * math.sin(dlon / 2) ** 2)
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _bearing_deg(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """True bearing from point 1 → point 2 (0–360)."""
    dlon = math.radians(lon2 - lon1)
    lat1r = math.radians(lat1)
    lat2r = math.radians(lat2)
    x = math.sin(dlon) * math.cos(lat2r)
    y = math.cos(lat1r) * math.sin(lat2r) - math.sin(lat1r) * math.cos(lat2r) * math.cos(dlon)
    return (math.degrees(math.atan2(x, y)) + 360) % 360


# ── Speed category ────────────────────────────────────────────────────────────

def _speed_category(speed_kmh: float) -> str:
    if speed_kmh < 20:
        return "slow"
    if speed_kmh <= 100:
        return "medium"
    return "fast"


# ── Altitude band ─────────────────────────────────────────────────────────────

def _altitude_band(alt_m: float) -> str:
    if alt_m < 30:
        return "ground_level"
    if alt_m < 150:
        return "low"
    if alt_m < 500:
        return "medium"
    return "high"


# ── Restricted zone check ─────────────────────────────────────────────────────

def _in_restricted_zone(lat: float, lon: float) -> tuple[bool, str | None]:
    for zlat, zlon, radius_m, name in RESTRICTED_ZONES:
        dist = _haversine_m(lat, lon, zlat, zlon)
        if dist <= radius_m:
            return True, name
    return False, None


# ── Approach vector ───────────────────────────────────────────────────────────

def _approach_analysis(lat: float, lon: float, heading: float) -> dict[str, Any]:
    """
    Determine if the target is heading towards the base.
    Returns approach_angle (0 = direct approach) and is_approaching flag.
    """
    bearing_to_base = _bearing_deg(lat, lon, BASE_LAT, BASE_LON)
    approach_angle  = abs((heading - bearing_to_base + 180) % 360 - 180)
    return {
        "bearing_to_base": round(bearing_to_base, 1),
        "approach_angle":  round(approach_angle, 1),
        "is_approaching":  approach_angle < 45.0,
    }


# ── Threat classification ─────────────────────────────────────────────────────

def _classify_threat(
    speed_kmh: float,
    dist_m: float,
    drone_type: str,
    in_restricted: bool,
    is_approaching: bool,
    altitude_m: float,
    anomalies: list[str],
) -> tuple[str, list[str]]:
    """
    Rule-based threat classification.
    Returns (threat_level, reasons).
    """
    reasons: list[str] = []
    score = 0

    # Restricted zone — immediate CRITICAL
    if in_restricted:
        return "CRITICAL", ["inside_restricted_zone"]

    # Speed rules
    if speed_kmh > 100:
        score += 40
        reasons.append(f"high_speed_{speed_kmh:.0f}_kmh")
    elif speed_kmh > 80:
        score += 30
        reasons.append(f"fast_{speed_kmh:.0f}_kmh")
    elif speed_kmh > 50:
        score += 15
        reasons.append(f"medium_speed_{speed_kmh:.0f}_kmh")

    # Proximity
    if dist_m < 500:
        score += 35
        reasons.append(f"proximity_{dist_m:.0f}m")
    elif dist_m < 1_500:
        score += 20
        reasons.append(f"proximity_{dist_m:.0f}m")
    elif dist_m < 5_000:
        score += 8
        reasons.append(f"proximity_{dist_m:.0f}m")

    # Approach vector
    if is_approaching:
        score += 15
        reasons.append("approaching_base")

    # Drone type
    if drone_type in ("LOITERING_MUNITION", "MILITARY_UAV"):
        score += 20
        reasons.append(f"type_{drone_type}")
    elif drone_type in ("FPV_RACER",):
        score += 10
        reasons.append(f"type_{drone_type}")
    elif drone_type == "UNKNOWN":
        score += 12
        reasons.append("unknown_type")

    # Anomalies
    if anomalies:
        score += min(15, len(anomalies) * 8)
        reasons.append(f"anomalies_{len(anomalies)}")

    # Low altitude — harder to detect, more dangerous
    if altitude_m < 30:
        score += 10
        reasons.append("low_altitude")

    if score >= 70:
        return "CRITICAL", reasons
    if score >= 50:
        return "HIGH", reasons
    if score >= 25:
        return "MEDIUM", reasons
    return "LOW", reasons


# ── Main enrichment function ──────────────────────────────────────────────────

def enrich(
    data: dict[str, Any],
    anomalies: list[str] | None = None,
) -> dict[str, Any]:
    """
    Enrich a normalized radar packet with intelligence fields.

    Input:  validated + normalized dict from validator.py
    Output: enriched dict ready for event engine + downstream consumers
    """
    lat       = float(data["lat"])
    lon       = float(data["lon"])
    altitude  = float(data.get("altitude") or 0.0)
    speed_kmh = float(data.get("speed_kmh") or data.get("speed") or 0.0)
    heading   = float(data.get("heading") or 0.0)
    dtype     = str(data.get("drone_type", "UNKNOWN")).upper()
    anom      = anomalies or []

    dist_m          = _haversine_m(lat, lon, BASE_LAT, BASE_LON)
    in_restricted, zone_name = _in_restricted_zone(lat, lon)
    approach        = _approach_analysis(lat, lon, heading)
    speed_cat       = _speed_category(speed_kmh)
    alt_band        = _altitude_band(altitude)
    threat_level, reasons = _classify_threat(
        speed_kmh, dist_m, dtype,
        in_restricted, approach["is_approaching"],
        altitude, anom,
    )

    enriched = {
        **data,
        # GeoJSON
        "geojson": {
            "type":        "Point",
            "coordinates": [round(lon, 6), round(lat, 6)],
        },
        # Intelligence
        "speed_kmh":       round(speed_kmh, 2),
        "speed_category":  speed_cat,
        "altitude_band":   alt_band,
        "distance_m":      round(dist_m, 1),
        "threat_level":    threat_level,
        "threat_reasons":  reasons,
        "in_restricted_zone": in_restricted,
        "restricted_zone_name": zone_name,
        # Approach
        "bearing_to_base": approach["bearing_to_base"],
        "approach_angle":  approach["approach_angle"],
        "is_approaching":  approach["is_approaching"],
        # Anomalies
        "anomalies":       anom,
    }
    return enriched

"""
DF Intelligence — Step 5: Pair-wise Intersection Baseline / Diagnostic Localization
====================================================================================
Formalizes pair-wise DOA bearing intersections as a diagnostic baseline for:
 - Algorithm validation
 - Sensor consistency analysis
 - Debugging & telemetry integrity
 - Benchmark reference for future localization engines (Weighted AOA, TDOA)
 - Tactical operator visibility

NOTE: This is NOT the final target localization engine.
Terminology strictly enforced: BASELINE, DIAGNOSTIC, PAIRWISE INTERSECTION.
Raw measurements are NEVER mutated. Calibrated DOA is prioritized when applied.
"""

from dataclasses import dataclass, field, asdict
from datetime import datetime, timezone
import math
from typing import Any, Sequence

from app.services.df_calibration_service import normalize_angle_360
from app.services.df_quality_service import angular_difference_deg
from app.services.df_coordinate_service import (
    COORDINATE_REFERENCE,
    COORDINATE_VERSION,
    ReferenceOrigin,
    bearing_unit_vector_enu,
    compute_deterministic_reference_origin,
    create_reference_origin,
    enu_to_wgs84,
    haversine_distance_m,
    is_within_operational_area,
    wgs84_to_enu,
    DEFAULT_MAX_ENU_RANGE_M,
)

# ── Global Constants & Defaults ───────────────────────────────────────────────

EARTH_RADIUS_M: float = 6_371_000.0
BASELINE_ALGORITHM_VERSION: str = "PAIRWISE-BASELINE-v1"

# Controlled Diagnostic Reason Codes
REASON_INVALID_DOA = "INVALID_DOA"
REASON_INVALID_SENSOR_POSITION = "INVALID_SENSOR_POSITION"
REASON_MISSING_CALIBRATION = "MISSING_CALIBRATION"
REASON_INVALID_MEASUREMENT = "INVALID_MEASUREMENT"
REASON_NEAR_PARALLEL_BEARINGS = "NEAR_PARALLEL_BEARINGS"
REASON_BEHIND_SENSOR = "BEHIND_SENSOR"
REASON_STALE_MEASUREMENT = "STALE_MEASUREMENT"
REASON_FREQUENCY_MISMATCH = "FREQUENCY_MISMATCH"
REASON_OUT_OF_OPERATIONAL_AREA = "OUT_OF_OPERATIONAL_AREA"
REASON_INSUFFICIENT_DATA = "INSUFFICIENT_DATA"
REASON_NUMERICAL_FAILURE = "NUMERICAL_FAILURE"
REASON_REFERENCE_FRAME_LIMIT = "REFERENCE_FRAME_LIMIT"

DEFAULT_MIN_CROSS_ANGLE_DEG: float = 5.0
DEFAULT_MAX_RANGE_M: float = DEFAULT_MAX_ENU_RANGE_M  # 150 km operational envelope
DEFAULT_TIME_WINDOW_SEC: float = 10.0
DEFAULT_FREQ_TOLERANCE_MHZ: float = 0.050  # 50 kHz tolerance for frequency grouping


# ── Geographic & Coordinate Math Utilities (Delegated to Coordinate Service) ──

def to_local_enu(
    lat: float, lon: float, origin_lat: float, origin_lon: float, alt: float = 0.0
) -> tuple[float, float]:
    """
    Project WGS84 Lat/Lon onto a local East-North-Up (ENU) tangent plane in meters.
    x = East (m), y = North (m). Uses WGS84/ECEF/ENU geodesy.
    """
    origin = create_reference_origin(origin_lat, origin_lon, 0.0)
    e, n, _ = wgs84_to_enu(lat, lon, alt, origin)
    return e, n


def from_local_enu(
    x: float, y: float, origin_lat: float, origin_lon: float
) -> tuple[float, float]:
    """
    Convert local ENU coordinates (x=East, y=North) back to WGS84 Lat/Lon in degrees.
    """
    origin = create_reference_origin(origin_lat, origin_lon, 0.0)
    lat, lon, _ = enu_to_wgs84(x, y, 0.0, origin)
    return round(lat, 7), round(lon, 7)


# ── Data Structures ───────────────────────────────────────────────────────────

@dataclass(frozen=True, slots=True)
class PairwiseIntersectionResult:
    pair_id: str
    sensor_a: str
    sensor_b: str
    bearing_a: float | None
    bearing_b: float | None
    raw_bearing_a: float | None
    raw_bearing_b: float | None
    intersection_lat: float | None
    intersection_lon: float | None
    valid: bool
    status: str  # "VALID", "DEGRADED", "EXCLUDED", "NEAR_PARALLEL", etc.
    reason: str | None
    quality_a: str | None
    quality_b: str | None
    pair_quality: str | None  # "GOOD", "DEGRADED", "EXCLUDED"
    calibration_version_a: str | None
    calibration_version_b: str | None
    distance_a_m: float | None
    distance_b_m: float | None
    distance_to_consensus_m: float | None = None
    is_outlier: bool = False
    outlier_reason: str | None = None
    calculation_version: str = BASELINE_ALGORITHM_VERSION
    event_id: str | None = None
    frequency_mhz: float | None = None
    intersection_east_m: float | None = None
    intersection_north_m: float | None = None
    coordinate_reference: str = COORDINATE_REFERENCE
    coordinate_version: str = COORDINATE_VERSION
    reference_origin: dict[str, Any] | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True, slots=True)
class BaselineConsistencyResult:
    status: str  # "GOOD", "MODERATE", "POOR", "INSUFFICIENT_DATA"
    spread_m: float | None
    valid_pairs_count: int
    total_pairs_count: int
    outlier_count: int
    centroid_lat: float | None
    centroid_lon: float | None
    calculation_version: str = BASELINE_ALGORITHM_VERSION
    centroid_east_m: float | None = None
    centroid_north_m: float | None = None
    coordinate_reference: str = COORDINATE_REFERENCE
    coordinate_version: str = COORDINATE_VERSION
    reference_origin: dict[str, Any] | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


# ── Pair Generation ───────────────────────────────────────────────────────────

def generate_canonical_pair_key(sensor_id_a: str, sensor_id_b: str) -> tuple[str, str, str]:
    """
    Generates a deterministic unordered pair key.
    Always orders lexically: min(sensor_id) + ":" + max(sensor_id).
    Returns (canonical_key, first_sensor_id, second_sensor_id).
    """
    if sensor_id_a <= sensor_id_b:
        return f"{sensor_id_a}:{sensor_id_b}", sensor_id_a, sensor_id_b
    return f"{sensor_id_b}:{sensor_id_a}", sensor_id_b, sensor_id_a


def generate_sensor_pairs(
    measurements: Sequence[dict[str, Any]],
) -> list[tuple[dict[str, Any], dict[str, Any]]]:
    """
    For N DF sensors, generates exactly N*(N-1)/2 unique unordered pairs.
    No duplicate permutations (e.g. A-B exists, B-A is rejected).
    """
    # Deduplicate by system_id keeping latest observation
    by_sensor: dict[str, dict[str, Any]] = {}
    for m in measurements:
        sid = str(m.get("system_id") or m.get("sensor_id") or "")
        if sid:
            by_sensor[sid] = m

    sensors = sorted(by_sensor.values(), key=lambda s: str(s.get("system_id") or s.get("sensor_id")))
    pairs: list[tuple[dict[str, Any], dict[str, Any]]] = []
    n = len(sensors)

    for i in range(n):
        for j in range(i + 1, n):
            pairs.append((sensors[i], sensors[j]))

    return pairs


# ── Core Pairwise Forward Bearing Intersection ────────────────────────────────

def compute_pairwise_intersection(
    sensor_a: dict[str, Any],
    sensor_b: dict[str, Any],
    min_cross_angle_deg: float = DEFAULT_MIN_CROSS_ANGLE_DEG,
    max_range_m: float = DEFAULT_MAX_RANGE_M,
    time_window_sec: float = DEFAULT_TIME_WINDOW_SEC,
    freq_tolerance_mhz: float = DEFAULT_FREQ_TOLERANCE_MHZ,
    origin: ReferenceOrigin | None = None,
) -> PairwiseIntersectionResult:
    """
    Computes diagnostic forward-bearing intersection between two DF sensors.
    
    1. Validates sensor positions (lat/lon).
    2. Validates DOAs (uses calibrated_doa if applied/valid, falls back to raw_doa).
    3. Validates timestamps (time-window matching).
    4. Validates frequency/signal matching.
    5. Validates Step 4 measurement quality (excludes hard INVALID).
    6. Projects to local ENU coordinate plane at deterministic event/pair origin.
    7. Computes forward ray intersection. Rejects near-parallel & behind-sensor rays.
    8. Determines quality-aware status (GOOD vs DEGRADED).
    """
    sid_a_raw = str(sensor_a.get("system_id") or sensor_a.get("sensor_id") or "UNKNOWN_A")
    sid_b_raw = str(sensor_b.get("system_id") or sensor_b.get("sensor_id") or "UNKNOWN_B")
    pair_id, sid_a, sid_b = generate_canonical_pair_key(sid_a_raw, sid_b_raw)

    # Re-order inputs to match canonical pair order if needed
    if sid_a != sid_a_raw:
        sensor_a, sensor_b = sensor_b, sensor_a

    # Metadata extraction
    def _extract_doa_val(m: dict[str, Any]) -> float | None:
        for k in ("raw_doa", "doa", "doa_deg", "DOA"):
            val = m.get(k)
            if val is not None:
                try:
                    return float(val)
                except (ValueError, TypeError):
                    pass
        return None

    raw_doa_a = _extract_doa_val(sensor_a)
    raw_doa_b = _extract_doa_val(sensor_b)

    calibrated_doa_a = sensor_a.get("calibrated_doa")
    calibrated_doa_b = sensor_b.get("calibrated_doa")
    cal_applied_a = bool(sensor_a.get("calibration_applied"))
    cal_applied_b = bool(sensor_b.get("calibration_applied"))

    cal_ver_a = sensor_a.get("calibration_version")
    cal_ver_b = sensor_b.get("calibration_version")

    # Priority: use calibrated DOA if valid and applied, else raw DOA
    doa_a = calibrated_doa_a if (cal_applied_a and calibrated_doa_a is not None) else raw_doa_a
    doa_b = calibrated_doa_b if (cal_applied_b and calibrated_doa_b is not None) else raw_doa_b

    quality_a = (sensor_a.get("measurement_quality") or "UNKNOWN").upper()
    quality_b = (sensor_b.get("measurement_quality") or "UNKNOWN").upper()

    event_id = sensor_a.get("event_id") or sensor_b.get("event_id")
    freq_a = sensor_a.get("freq") or sensor_a.get("frequency_mhz")
    freq_b = sensor_b.get("freq") or sensor_b.get("frequency_mhz")

    # ── Check 1: Sensor Positions ──────────────────────────────────────────────
    try:
        lat_a = float(sensor_a["lat"] if "lat" in sensor_a else sensor_a["latitude"])
        lon_a = float(sensor_a["lon"] if "lon" in sensor_a else sensor_a["longitude"])
        lat_b = float(sensor_b["lat"] if "lat" in sensor_b else sensor_b["latitude"])
        lon_b = float(sensor_b["lon"] if "lon" in sensor_b else sensor_b["longitude"])
        if not (-90.0 <= lat_a <= 90.0 and -180.0 <= lon_a <= 180.0 and -90.0 <= lat_b <= 90.0 and -180.0 <= lon_b <= 180.0):
            raise ValueError("Lat/Lon outside valid geographic range")
    except (KeyError, TypeError, ValueError) as exc:
        return PairwiseIntersectionResult(
            pair_id=pair_id,
            sensor_a=sid_a,
            sensor_b=sid_b,
            bearing_a=doa_a,
            bearing_b=doa_b,
            raw_bearing_a=raw_doa_a,
            raw_bearing_b=raw_doa_b,
            intersection_lat=None,
            intersection_lon=None,
            valid=False,
            status="INVALID_SENSOR_POSITION",
            reason=f"{REASON_INVALID_SENSOR_POSITION}: {exc}",
            quality_a=quality_a,
            quality_b=quality_b,
            pair_quality="EXCLUDED",
            calibration_version_a=cal_ver_a,
            calibration_version_b=cal_ver_b,
            distance_a_m=None,
            distance_b_m=None,
            event_id=event_id,
            frequency_mhz=freq_a,
        )

    # ── Check 2: DOA Validation ────────────────────────────────────────────────
    try:
        if doa_a is None or doa_b is None:
            raise ValueError("DOA measurement is missing")
        doa_a = float(doa_a)
        doa_b = float(doa_b)
        if math.isnan(doa_a) or math.isinf(doa_a) or math.isnan(doa_b) or math.isinf(doa_b):
            raise ValueError("DOA is NaN or Infinite")
        doa_a = normalize_angle_360(doa_a)
        doa_b = normalize_angle_360(doa_b)
    except (TypeError, ValueError) as exc:
        return PairwiseIntersectionResult(
            pair_id=pair_id,
            sensor_a=sid_a,
            sensor_b=sid_b,
            bearing_a=None,
            bearing_b=None,
            raw_bearing_a=raw_doa_a,
            raw_bearing_b=raw_doa_b,
            intersection_lat=None,
            intersection_lon=None,
            valid=False,
            status="INVALID_DOA",
            reason=f"{REASON_INVALID_DOA}: {exc}",
            quality_a=quality_a,
            quality_b=quality_b,
            pair_quality="EXCLUDED",
            calibration_version_a=cal_ver_a,
            calibration_version_b=cal_ver_b,
            distance_a_m=None,
            distance_b_m=None,
            event_id=event_id,
            frequency_mhz=freq_a,
        )

    # ── Check 3: Step 4 Quality Engine Status ──────────────────────────────────
    if quality_a == "INVALID" or quality_b == "INVALID":
        invalid_sensor = sid_a if quality_a == "INVALID" else sid_b
        return PairwiseIntersectionResult(
            pair_id=pair_id,
            sensor_a=sid_a,
            sensor_b=sid_b,
            bearing_a=doa_a,
            bearing_b=doa_b,
            raw_bearing_a=raw_doa_a,
            raw_bearing_b=raw_doa_b,
            intersection_lat=None,
            intersection_lon=None,
            valid=False,
            status="EXCLUDED",
            reason=f"{REASON_INVALID_MEASUREMENT}: {invalid_sensor} quality is INVALID",
            quality_a=quality_a,
            quality_b=quality_b,
            pair_quality="EXCLUDED",
            calibration_version_a=cal_ver_a,
            calibration_version_b=cal_ver_b,
            distance_a_m=None,
            distance_b_m=None,
            event_id=event_id,
            frequency_mhz=freq_a,
        )

    # ── Check 4: Frequency & Signal Matching ───────────────────────────────────
    if freq_a is not None and freq_b is not None:
        try:
            freq_diff = abs(float(freq_a) - float(freq_b))
            if freq_diff > freq_tolerance_mhz:
                return PairwiseIntersectionResult(
                    pair_id=pair_id,
                    sensor_a=sid_a,
                    sensor_b=sid_b,
                    bearing_a=doa_a,
                    bearing_b=doa_b,
                    raw_bearing_a=raw_doa_a,
                    raw_bearing_b=raw_doa_b,
                    intersection_lat=None,
                    intersection_lon=None,
                    valid=False,
                    status="FREQUENCY_MISMATCH",
                    reason=f"{REASON_FREQUENCY_MISMATCH}: {freq_a} MHz vs {freq_b} MHz (diff {freq_diff:.3f} > {freq_tolerance_mhz})",
                    quality_a=quality_a,
                    quality_b=quality_b,
                    pair_quality="EXCLUDED",
                    calibration_version_a=cal_ver_a,
                    calibration_version_b=cal_ver_b,
                    distance_a_m=None,
                    distance_b_m=None,
                    event_id=event_id,
                    frequency_mhz=freq_a,
                )
        except (ValueError, TypeError):
            pass

    # ── Check 5: Timestamp Time Window Matching ────────────────────────────────
    ts_a = sensor_a.get("timestamp")
    ts_b = sensor_b.get("timestamp")
    if ts_a and ts_b:
        try:
            dt_a = datetime.fromisoformat(str(ts_a).replace("Z", "+00:00")) if isinstance(ts_a, str) else ts_a
            dt_b = datetime.fromisoformat(str(ts_b).replace("Z", "+00:00")) if isinstance(ts_b, str) else ts_b
            if isinstance(dt_a, datetime) and isinstance(dt_b, datetime):
                age_diff_sec = abs((dt_a - dt_b).total_seconds())
                if age_diff_sec > time_window_sec:
                    return PairwiseIntersectionResult(
                        pair_id=pair_id,
                        sensor_a=sid_a,
                        sensor_b=sid_b,
                        bearing_a=doa_a,
                        bearing_b=doa_b,
                        raw_bearing_a=raw_doa_a,
                        raw_bearing_b=raw_doa_b,
                        intersection_lat=None,
                        intersection_lon=None,
                        valid=False,
                        status="STALE_MEASUREMENT",
                        reason=f"{REASON_STALE_MEASUREMENT}: Observation time delta {age_diff_sec:.1f}s > {time_window_sec}s",
                        quality_a=quality_a,
                        quality_b=quality_b,
                        pair_quality="EXCLUDED",
                        calibration_version_a=cal_ver_a,
                        calibration_version_b=cal_ver_b,
                        distance_a_m=None,
                        distance_b_m=None,
                        event_id=event_id,
                        frequency_mhz=freq_a,
                    )
        except Exception:
            pass  # Non-fatal if timestamp string parsing varies

    # ── Check 6: Parallel / Near-Parallel Bearings ─────────────────────────────
    # Angular separation between bearing directions
    bearing_diff = angular_difference_deg(doa_a, doa_b)
    # Check collinearity: parallel (0°) or anti-parallel (180°)
    if bearing_diff < min_cross_angle_deg or abs(180.0 - bearing_diff) < min_cross_angle_deg:
        return PairwiseIntersectionResult(
            pair_id=pair_id,
            sensor_a=sid_a,
            sensor_b=sid_b,
            bearing_a=doa_a,
            bearing_b=doa_b,
            raw_bearing_a=raw_doa_a,
            raw_bearing_b=raw_doa_b,
            intersection_lat=None,
            intersection_lon=None,
            valid=False,
            status="NEAR_PARALLEL",
            reason=f"{REASON_NEAR_PARALLEL_BEARINGS}: Angular separation {bearing_diff:.1f}° < {min_cross_angle_deg}°",
            quality_a=quality_a,
            quality_b=quality_b,
            pair_quality="EXCLUDED",
            calibration_version_a=cal_ver_a,
            calibration_version_b=cal_ver_b,
            distance_a_m=None,
            distance_b_m=None,
            event_id=event_id,
            frequency_mhz=freq_a,
        )

    # ── Check 7: Local ENU Geometric Forward Ray Intersection ──────────────────
    if origin is None:
        origin = create_reference_origin((lat_a + lat_b) / 2.0, (lon_a + lon_b) / 2.0, 0.0)

    alt_a = float(sensor_a.get("alt") if "alt" in sensor_a else sensor_a.get("altitude") or 0.0)
    alt_b = float(sensor_b.get("alt") if "alt" in sensor_b else sensor_b.get("altitude") or 0.0)

    xa, ya, _ = wgs84_to_enu(lat_a, lon_a, alt_a, origin)
    xb, yb, _ = wgs84_to_enu(lat_b, lon_b, alt_b, origin)

    # Direction vectors in ENU: x = sin(azimuth), y = cos(azimuth) (True North convention)
    va_x, va_y = bearing_unit_vector_enu(doa_a)
    vb_x, vb_y = bearing_unit_vector_enu(doa_b)

    # Cross product of 2D direction vectors
    cross = va_x * vb_y - va_y * vb_x
    if abs(cross) < 1e-9:
        return PairwiseIntersectionResult(
            pair_id=pair_id,
            sensor_a=sid_a,
            sensor_b=sid_b,
            bearing_a=doa_a,
            bearing_b=doa_b,
            raw_bearing_a=raw_doa_a,
            raw_bearing_b=raw_doa_b,
            intersection_lat=None,
            intersection_lon=None,
            valid=False,
            status="NEAR_PARALLEL",
            reason=f"{REASON_NEAR_PARALLEL_BEARINGS}: Direction cross product singular ({cross:.2e})",
            quality_a=quality_a,
            quality_b=quality_b,
            pair_quality="EXCLUDED",
            calibration_version_a=cal_ver_a,
            calibration_version_b=cal_ver_b,
            distance_a_m=None,
            distance_b_m=None,
            event_id=event_id,
            frequency_mhz=freq_a,
            reference_origin=origin.to_dict(),
        )

    dx = xb - xa
    dy = yb - ya

    # Ray scale parameters: distance along rays A and B
    t = (dx * vb_y - dy * vb_x) / cross
    u = (dx * va_y - dy * va_x) / cross

    # Must intersect FORWARD from both sensors (t >= 0, u >= 0)
    if t < 0 or u < 0:
        behind_who = []
        if t < 0:
            behind_who.append(sid_a)
        if u < 0:
            behind_who.append(sid_b)
        return PairwiseIntersectionResult(
            pair_id=pair_id,
            sensor_a=sid_a,
            sensor_b=sid_b,
            bearing_a=doa_a,
            bearing_b=doa_b,
            raw_bearing_a=raw_doa_a,
            raw_bearing_b=raw_doa_b,
            intersection_lat=None,
            intersection_lon=None,
            valid=False,
            status="BEHIND_SENSOR",
            reason=f"{REASON_BEHIND_SENSOR}: Intersection lies behind {', '.join(behind_who)} (t={t:.0f}m, u={u:.0f}m)",
            quality_a=quality_a,
            quality_b=quality_b,
            pair_quality="EXCLUDED",
            calibration_version_a=cal_ver_a,
            calibration_version_b=cal_ver_b,
            distance_a_m=round(t, 1),
            distance_b_m=round(u, 1),
            event_id=event_id,
            frequency_mhz=freq_a,
            reference_origin=origin.to_dict(),
        )

    # Intersection point in local ENU
    x_int = xa + t * va_x
    y_int = ya + t * va_y

    # Operational area boundary check
    if t > max_range_m or u > max_range_m or not is_within_operational_area(x_int, y_int, max_range_m):
        return PairwiseIntersectionResult(
            pair_id=pair_id,
            sensor_a=sid_a,
            sensor_b=sid_b,
            bearing_a=doa_a,
            bearing_b=doa_b,
            raw_bearing_a=raw_doa_a,
            raw_bearing_b=raw_doa_b,
            intersection_lat=None,
            intersection_lon=None,
            valid=False,
            status="OUT_OF_OPERATIONAL_AREA",
            reason=f"{REASON_OUT_OF_OPERATIONAL_AREA}: Range exceeds {max_range_m/1000:.0f}km (t={t/1000:.1f}km, u={u/1000:.1f}km, origin_dist={math.hypot(x_int, y_int)/1000:.1f}km)",
            quality_a=quality_a,
            quality_b=quality_b,
            pair_quality="EXCLUDED",
            calibration_version_a=cal_ver_a,
            calibration_version_b=cal_ver_b,
            distance_a_m=round(t, 1),
            distance_b_m=round(u, 1),
            event_id=event_id,
            frequency_mhz=freq_a,
            intersection_east_m=round(x_int, 2),
            intersection_north_m=round(y_int, 2),
            reference_origin=origin.to_dict(),
        )

    # Convert back to WGS84 Lat/Lon
    res_lat, res_lon, _ = enu_to_wgs84(x_int, y_int, 0.0, origin)

    # Quality classification
    if quality_a == "LOW" or quality_b == "LOW":
        pair_quality = "DEGRADED"
        pair_status = "DEGRADED"
        quality_reason = f"Degraded geometry/sensor quality ({sid_a}: {quality_a}, {sid_b}: {quality_b})"
    else:
        pair_quality = "GOOD"
        pair_status = "VALID"
        quality_reason = None

    return PairwiseIntersectionResult(
        pair_id=pair_id,
        sensor_a=sid_a,
        sensor_b=sid_b,
        bearing_a=round(doa_a, 2),
        bearing_b=round(doa_b, 2),
        raw_bearing_a=round(raw_doa_a, 2) if raw_doa_a is not None else None,
        raw_bearing_b=round(raw_doa_b, 2) if raw_doa_b is not None else None,
        intersection_lat=round(res_lat, 7),
        intersection_lon=round(res_lon, 7),
        valid=True,
        status=pair_status,
        reason=quality_reason,
        quality_a=quality_a,
        quality_b=quality_b,
        pair_quality=pair_quality,
        calibration_version_a=cal_ver_a,
        calibration_version_b=cal_ver_b,
        distance_a_m=round(t, 1),
        distance_b_m=round(u, 1),
        event_id=event_id,
        frequency_mhz=freq_a,
        intersection_east_m=round(x_int, 2),
        intersection_north_m=round(y_int, 2),
        coordinate_reference=COORDINATE_REFERENCE,
        coordinate_version=COORDINATE_VERSION,
        reference_origin=origin.to_dict(),
    )


# ── Consistency Metric & Outlier Identification ───────────────────────────────

def evaluate_pairwise_consistency(
    pairs: list[PairwiseIntersectionResult],
    origin: ReferenceOrigin | None = None,
) -> tuple[BaselineConsistencyResult, list[PairwiseIntersectionResult]]:
    """
    Evaluates geometric consistency of valid baseline intersections:
    - Calculates geographic spread (max distance between valid points in meters).
    - Classifies status: GOOD (<= 500m), MODERATE (500-3000m), POOR (> 3000m).
    - Detects outliers (> 2.5x median deviation from centroid for >= 3 points).
    Does NOT delete outliers — annotates them diagnostically.
    """
    origin_dict = origin.to_dict() if origin else (pairs[0].reference_origin if pairs and pairs[0].reference_origin else None)
    valid_pairs = [p for p in pairs if p.valid and p.intersection_lat is not None and p.intersection_lon is not None]

    if not valid_pairs:
        consistency = BaselineConsistencyResult(
            status="INSUFFICIENT_DATA",
            spread_m=None,
            valid_pairs_count=0,
            total_pairs_count=len(pairs),
            outlier_count=0,
            centroid_lat=None,
            centroid_lon=None,
            centroid_east_m=None,
            centroid_north_m=None,
            coordinate_reference=COORDINATE_REFERENCE,
            coordinate_version=COORDINATE_VERSION,
            reference_origin=origin_dict,
        )
        return consistency, pairs

    if len(valid_pairs) == 1:
        p = valid_pairs[0]
        c_east = p.intersection_east_m
        c_north = p.intersection_north_m
        if (c_east is None or c_north is None) and origin and p.intersection_lat is not None and p.intersection_lon is not None:
            c_east, c_north, _ = wgs84_to_enu(p.intersection_lat, p.intersection_lon, 0.0, origin)
        consistency = BaselineConsistencyResult(
            status="GOOD",
            spread_m=0.0,
            valid_pairs_count=1,
            total_pairs_count=len(pairs),
            outlier_count=0,
            centroid_lat=p.intersection_lat,
            centroid_lon=p.intersection_lon,
            centroid_east_m=round(c_east, 2) if c_east is not None else None,
            centroid_north_m=round(c_north, 2) if c_north is not None else None,
            coordinate_reference=COORDINATE_REFERENCE,
            coordinate_version=COORDINATE_VERSION,
            reference_origin=origin_dict,
        )
        return consistency, pairs

    # Multi-point consistency
    centroid_lat = sum(p.intersection_lat for p in valid_pairs) / len(valid_pairs)
    centroid_lon = sum(p.intersection_lon for p in valid_pairs) / len(valid_pairs)

    c_east, c_north = None, None
    if origin:
        c_east, c_north, _ = wgs84_to_enu(centroid_lat, centroid_lon, 0.0, origin)

    # Distances to centroid & pairwise distances
    distances_to_centroid = [
        haversine_distance_m(p.intersection_lat, p.intersection_lon, centroid_lat, centroid_lon)
        for p in valid_pairs
    ]

    max_pairwise_spread_m = 0.0
    for i in range(len(valid_pairs)):
        for j in range(i + 1, len(valid_pairs)):
            d = haversine_distance_m(
                valid_pairs[i].intersection_lat, valid_pairs[i].intersection_lon,
                valid_pairs[j].intersection_lat, valid_pairs[j].intersection_lon
            )
            if d > max_pairwise_spread_m:
                max_pairwise_spread_m = d

    # Consistency status classification
    if max_pairwise_spread_m <= 500.0:
        status = "GOOD"
    elif max_pairwise_spread_m <= 3000.0:
        status = "MODERATE"
    else:
        status = "POOR"

    # Outlier detection (effective when valid_pairs >= 3)
    min_neighbor_dists: dict[str, float] = {}
    if len(valid_pairs) >= 3:
        for i, p in enumerate(valid_pairs):
            other_dists = [
                haversine_distance_m(p.intersection_lat, p.intersection_lon, q.intersection_lat, q.intersection_lon)
                for j, q in enumerate(valid_pairs) if j != i
            ]
            min_neighbor_dists[p.pair_id] = min(other_dists) if other_dists else 0.0

        sorted_min_dists = sorted(min_neighbor_dists.values())
        base_cluster_spread = sorted_min_dists[0]
        outlier_threshold_m = max(1500.0, 2.5 * base_cluster_spread)
    else:
        outlier_threshold_m = float("inf")

    updated_pairs: list[PairwiseIntersectionResult] = []
    outlier_count = 0

    for p in pairs:
        if p.valid and p.intersection_lat is not None and p.intersection_lon is not None:
            dist_to_c = haversine_distance_m(p.intersection_lat, p.intersection_lon, centroid_lat, centroid_lon)
            nearest_d = min_neighbor_dists.get(p.pair_id, 0.0)
            is_outlier = (len(valid_pairs) >= 3 and nearest_d > outlier_threshold_m)
            ref_orig = p.reference_origin or origin_dict
            if is_outlier:
                outlier_count += 1
                updated_pairs.append(
                    PairwiseIntersectionResult(
                        pair_id=p.pair_id,
                        sensor_a=p.sensor_a,
                        sensor_b=p.sensor_b,
                        bearing_a=p.bearing_a,
                        bearing_b=p.bearing_b,
                        raw_bearing_a=p.raw_bearing_a,
                        raw_bearing_b=p.raw_bearing_b,
                        intersection_lat=p.intersection_lat,
                        intersection_lon=p.intersection_lon,
                        valid=p.valid,
                        status="OUTLIER",
                        reason=p.reason or "PAIRWISE_POSITION_DEVIATION",
                        quality_a=p.quality_a,
                        quality_b=p.quality_b,
                        pair_quality="DEGRADED",
                        calibration_version_a=p.calibration_version_a,
                        calibration_version_b=p.calibration_version_b,
                        distance_a_m=p.distance_a_m,
                        distance_b_m=p.distance_b_m,
                        distance_to_consensus_m=round(dist_to_c, 1),
                        is_outlier=True,
                        outlier_reason="PAIRWISE_POSITION_DEVIATION",
                        calculation_version=p.calculation_version,
                        event_id=p.event_id,
                        frequency_mhz=p.frequency_mhz,
                        intersection_east_m=p.intersection_east_m,
                        intersection_north_m=p.intersection_north_m,
                        coordinate_reference=p.coordinate_reference,
                        coordinate_version=p.coordinate_version,
                        reference_origin=ref_orig,
                    )
                )
            else:
                updated_pairs.append(
                    PairwiseIntersectionResult(
                        pair_id=p.pair_id,
                        sensor_a=p.sensor_a,
                        sensor_b=p.sensor_b,
                        bearing_a=p.bearing_a,
                        bearing_b=p.bearing_b,
                        raw_bearing_a=p.raw_bearing_a,
                        raw_bearing_b=p.raw_bearing_b,
                        intersection_lat=p.intersection_lat,
                        intersection_lon=p.intersection_lon,
                        valid=p.valid,
                        status=p.status,
                        reason=p.reason,
                        quality_a=p.quality_a,
                        quality_b=p.quality_b,
                        pair_quality=p.pair_quality,
                        calibration_version_a=p.calibration_version_a,
                        calibration_version_b=p.calibration_version_b,
                        distance_a_m=p.distance_a_m,
                        distance_b_m=p.distance_b_m,
                        distance_to_consensus_m=round(dist_to_c, 1),
                        is_outlier=False,
                        outlier_reason=None,
                        calculation_version=p.calculation_version,
                        event_id=p.event_id,
                        frequency_mhz=p.frequency_mhz,
                        intersection_east_m=p.intersection_east_m,
                        intersection_north_m=p.intersection_north_m,
                        coordinate_reference=p.coordinate_reference,
                        coordinate_version=p.coordinate_version,
                        reference_origin=ref_orig,
                    )
                )
        else:
            updated_pairs.append(p)

    consistency = BaselineConsistencyResult(
        status=status,
        spread_m=round(max_pairwise_spread_m, 1),
        valid_pairs_count=len(valid_pairs),
        total_pairs_count=len(pairs),
        outlier_count=outlier_count,
        centroid_lat=round(centroid_lat, 7),
        centroid_lon=round(centroid_lon, 7),
        centroid_east_m=round(c_east, 2) if c_east is not None else None,
        centroid_north_m=round(c_north, 2) if c_north is not None else None,
        coordinate_reference=COORDINATE_REFERENCE,
        coordinate_version=COORDINATE_VERSION,
        reference_origin=origin_dict,
    )
    return consistency, updated_pairs


# ── Main Entry Point: Batch Pairwise Diagnostic Engine ────────────────────────

def calculate_pairwise_baseline(
    measurements: Sequence[dict[str, Any]],
    min_cross_angle_deg: float = DEFAULT_MIN_CROSS_ANGLE_DEG,
    max_range_m: float = DEFAULT_MAX_RANGE_M,
    time_window_sec: float = DEFAULT_TIME_WINDOW_SEC,
    freq_tolerance_mhz: float = DEFAULT_FREQ_TOLERANCE_MHZ,
    origin: ReferenceOrigin | None = None,
) -> tuple[list[PairwiseIntersectionResult], BaselineConsistencyResult]:
    """
    Main diagnostic baseline engine:
    1. Computes a single deterministic event reference origin for all pairs.
    2. Generates unique unordered pairs N*(N-1)/2.
    3. Computes forward ray intersection for each pair in shared ENU frame.
    4. Analyzes pairwise consistency & flags spatial outliers.
    """
    if origin is None:
        origin = compute_deterministic_reference_origin(measurements)

    pairs = generate_sensor_pairs(measurements)
    raw_results: list[PairwiseIntersectionResult] = []

    for s_a, s_b in pairs:
        res = compute_pairwise_intersection(
            sensor_a=s_a,
            sensor_b=s_b,
            min_cross_angle_deg=min_cross_angle_deg,
            max_range_m=max_range_m,
            time_window_sec=time_window_sec,
            freq_tolerance_mhz=freq_tolerance_mhz,
            origin=origin,
        )
        raw_results.append(res)

    consistency, evaluated_pairs = evaluate_pairwise_consistency(raw_results, origin=origin)
    return evaluated_pairs, consistency

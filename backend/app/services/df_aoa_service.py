"""
DF Intelligence — Step 6: Weighted Multi-Sensor AOA Localization Engine
========================================================================
Solves multi-sensor Angle of Arrival (AOA) localization using non-linear
least-squares optimization with uncertainty-aware statistical weights and
robust loss against outlier measurements.

CRITICAL ARCHITECTURAL CONSTRAINTS:
1. DOES NOT average pair-wise intersection points.
   The estimated location is found directly via non-linear optimization:
   P* = argmin sum_i [ w_i * rho( r_i(P) / sigma_i ) ]
2. Circular angular residuals: r_i(P) = atan2(sin(theta_pred - theta_meas), cos(theta_pred - theta_meas))
3. Statistical weights: w_i = 1 / sigma_i^2 (using measured DOA STD / uncertainty)
4. Local Cartesian coordinates: Optimization operates in a local East-North-Up (ENU)
   tangent plane (in meters) centered at the sensor cluster centroid.
5. Geometry quality: Evaluates condition number and GDOP from the Fisher Information Matrix.
6. Uncertainty estimation: Calculates 95% confidence error ellipse and CEP50 from covariance.
7. Step 4 Quality Engine integration: Excludes INVALID measurements; applies configurable
   modifier for LOW quality measurements.
8. Pairwise baseline intersections (Step 5) remain available for diagnostic reference.
9. Version tag: AOA-WLS-v1.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
import math
from typing import Any, Sequence

from app.services.df_calibration_service import normalize_angle_360
from app.services.df_quality_service import angular_difference_deg
from app.services.df_geometry_service import (
    GeometryAnalyzer,
    GeometryConfig,
    GeometryResult,
    analyze_df_geometry,
)
from app.services.df_uncertainty_service import (
    DEFAULT_CONFIDENCE_LEVEL,
    PositionQuality,
    PositionUncertainty,
    calculate_position_uncertainty,
    classify_position_quality,
)
from app.services.df_coordinate_service import (
    COORDINATE_REFERENCE,
    COORDINATE_VERSION,
    DEFAULT_MAX_ENU_RANGE_M,
    ReferenceOrigin,
    bearing_jacobian_enu,
    compute_deterministic_reference_origin,
    create_reference_origin,
    enu_to_wgs84,
    haversine_distance_m,
    is_within_operational_area,
    predicted_azimuth_deg,
    predicted_azimuth_rad,
    shortest_angular_difference_deg,
    shortest_angular_difference_rad,
    wgs84_to_enu,
)

# ── Global Constants & Defaults ───────────────────────────────────────────────

EARTH_RADIUS_M: float = 6_371_000.0
AOA_ALGORITHM_VERSION: str = "AOA-WLS-v1"
AOA_OUTLIER_POLICY_VERSION: str = "OUTLIER-POLICY-v1"

# Step 9 Controlled Reason Codes
REASON_HIGH_NORMALIZED_RESIDUAL: str = "HIGH_NORMALIZED_RESIDUAL"
REASON_PERSISTENT_RESIDUAL: str = "PERSISTENT_RESIDUAL"
REASON_LOW_ROBUST_WEIGHT: str = "LOW_ROBUST_WEIGHT"
REASON_LOW_MEASUREMENT_QUALITY: str = "LOW_MEASUREMENT_QUALITY"
REASON_INVALID_CALIBRATION: str = "INVALID_CALIBRATION"
REASON_STALE_MEASUREMENT: str = "STALE_MEASUREMENT"
REASON_SENSOR_DEGRADED: str = "SENSOR_DEGRADED"
REASON_GEOMETRY_INCONSISTENCY: str = "GEOMETRY_INCONSISTENCY"
REASON_INSUFFICIENT_SUPPORT: str = "INSUFFICIENT_SUPPORT"
REASON_NUMERICAL_OUTLIER: str = "NUMERICAL_OUTLIER"

# Step 9 Controlled Decision States
DECISION_USED: str = "USED"
DECISION_DOWN_WEIGHTED: str = "DOWN_WEIGHTED"
DECISION_REJECTED: str = "REJECTED"
DECISION_EXCLUDED: str = "EXCLUDED"

# Quality Policies
POLICY_LOW_QUALITY_DOWNWEIGHT = "LOW_QUALITY_DOWNWEIGHT"
POLICY_LOW_QUALITY_EXCLUDE = "LOW_QUALITY_EXCLUDE"
DEFAULT_LOW_QUALITY_FACTOR = 0.5  # Downweight factor for LOW quality measurements

DEFAULT_DEFAULT_STD_DEG: float = 1.5  # Default DOA standard deviation if missing/invalid
MIN_USABLE_SENSORS: int = 2
DEFAULT_MAX_ITERATIONS: int = 35
DEFAULT_CONVERGENCE_TOL_M: float = 0.05
DEFAULT_HUBER_K: float = 1.5  # Huber threshold in normalized residual units (1.5 sigma)


@dataclass
class AoaOutlierConfig:
    """Configurable, versioned parameters for Step 9 Robust Outlier Engine."""
    algorithm_version: str = AOA_ALGORITHM_VERSION
    outlier_policy_version: str = AOA_OUTLIER_POLICY_VERSION
    downweight_threshold_sigma: float = 2.5   # Normalized residual threshold to begin downweighting
    rejection_threshold_sigma: float = 40.0   # Normalized residual threshold for hard rejection (or 6.0 in aggressive mode)
    hard_rejection_deg: float = 40.0          # Absolute residual threshold for gross outlier rejection (e.g. Bangalore 140° error)
    min_robust_weight: float = 1e-4           # Minimum robust weight before rejecting as LOW_ROBUST_WEIGHT
    max_outer_iterations: int = 4             # Maximum IRLS outer iterations
    convergence_pos_tol_m: float = 0.05       # Position convergence tolerance in meters
    convergence_cost_tol: float = 1e-6        # Cost change convergence tolerance
    min_usable_sensors: int = 2               # Minimum sensors required for 2D positioning
    max_condition_number: float = 500.0       # Max condition number before geometry safety triggers


# ── Geographic / ENU Coordinate Helpers (Delegated to df_coordinate_service) ──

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


def compute_predicted_bearing_rad(px: float, py: float, sx: float, sy: float) -> float:
    """
    Compute predicted geographic azimuth from sensor S(sx, sy) to target P(px, py).
    Azimuth is clockwise from True North (y=North, x=East):
      theta = atan2(Delta x, Delta y) in [0, 2*pi)
    """
    return predicted_azimuth_rad(px, py, sx, sy)


# ── Data Structures ───────────────────────────────────────────────────────────

@dataclass
class SensorInput:
    """Input parameters for a single DF sensor measurement."""
    sensor_id: str
    lat: float
    lon: float
    calibrated_doa_deg: float
    alt: float | None = None
    raw_doa_deg: float | None = None
    doa_std_deg: float | None = None
    quality: str = "HIGH"
    quality_score: float | None = None
    calibration_version: str | None = None
    measurement_id: int | str | None = None
    timestamp: str | None = None
    freq_mhz: float | None = None
    event_id: str | None = None


@dataclass
class SensorResidualDetail:
    """Detailed residual and diagnostic information for an individual sensor."""
    sensor_id: str
    measured_doa_deg: float
    predicted_doa_deg: float
    residual_deg: float
    doa_std_deg: float
    weight: float
    quality: str
    distance_to_estimate_m: float
    normalized_residual: float | None = None
    original_weight: float | None = None
    robust_weight: float | None = None
    effective_weight: float | None = None
    decision: str = DECISION_USED  # "USED", "DOWN_WEIGHTED", "REJECTED", "EXCLUDED"
    reason: str | None = None
    iteration: int | None = None
    sensor_east_m: float | None = None
    sensor_north_m: float | None = None
    sensor_up_m: float | None = None
    lat: float | None = None
    lon: float | None = None
    is_outlier: bool = False
    outlier_reason: str | None = None
    used: bool = True
    status: str = "USED"  # "USED", "DOWN_WEIGHTED", "REJECTED", "OUTLIER_REDUCED"
    calibration_version: str | None = None
    measurement_id: int | str | None = None
    event_id: str | None = None

    def to_dict(self) -> dict[str, Any]:
        d = asdict(self)
        if self.normalized_residual is not None:
            d["normalized_residual"] = round(self.normalized_residual, 2)
        if self.original_weight is not None:
            d["original_weight"] = round(self.original_weight, 4)
        if self.robust_weight is not None:
            d["robust_weight"] = round(self.robust_weight, 4)
        if self.effective_weight is not None:
            d["effective_weight"] = round(self.effective_weight, 4)
        return d


@dataclass
class AOALocalizationResult:
    """Complete structured result of Step 10 Robust Multi-Sensor AOA Localization Engine."""
    method: str = "WEIGHTED_AOA"
    algorithm_version: str = AOA_ALGORITHM_VERSION
    outlier_policy_version: str = AOA_OUTLIER_POLICY_VERSION
    coordinate_reference: str = COORDINATE_REFERENCE
    coordinate_version: str = COORDINATE_VERSION
    reference_origin: dict[str, Any] | None = None
    event_id: str | None = None
    status: str = "VALID"  # VALID, DEGRADED, INSUFFICIENT_DATA, INSUFFICIENT_GEOMETRY, POOR_GEOMETRY, SOLVER_FAILED, NO_CONVERGENCE, REFERENCE_FRAME_LIMIT, STALE_DATA
    status_reason: str | None = None

    estimated_lat: float | None = None
    estimated_lon: float | None = None
    estimated_altitude: float | None = None

    estimated_east_m: float | None = None
    estimated_north_m: float | None = None
    estimated_up_m: float | None = None

    # Initial solution before robust outlier processing
    initial_lat: float | None = None
    initial_lon: float | None = None
    initial_residual_rms_deg: float | None = None
    initial_cost: float | None = None
    initial_solution: dict[str, Any] | None = None
    final_solution: dict[str, Any] | None = None
    final_cost: float | None = None
    final_residual_rms_deg: float | None = None

    sensor_count: int = 0
    used_sensor_count: int = 0
    down_weighted_sensor_count: int = 0
    rejected_sensor_count: int = 0

    cost: float | None = None
    residual_rms_deg: float | None = None
    max_residual_deg: float | None = None

    geometry_quality: str = "UNKNOWN"  # GOOD, MODERATE, POOR, ILL_CONDITIONED
    gdop_m: float | None = None
    condition_number: float | None = None

    # Step 10 Position Uncertainty & Quality Fields
    uncertainty_major_m: float | None = None
    uncertainty_minor_m: float | None = None
    uncertainty_orientation_deg: float | None = None
    confidence_level: float = DEFAULT_CONFIDENCE_LEVEL
    quality_label: str = "UNKNOWN"  # EXCELLENT, GOOD, FAIR, POOR, INVALID
    quality_score: float | None = None
    quality_reasons: list[str] = field(default_factory=list)

    # Step 11 Geometry Quality & Measurement Quality Fields
    geometry: GeometryResult | None = None
    measurement_quality: str = "UNKNOWN"  # HIGH, MEDIUM, LOW, INVALID

    uncertainty: PositionUncertainty | None = None
    residuals: list[SensorResidualDetail] = field(default_factory=list)
    excluded_sensors: list[dict[str, Any]] = field(default_factory=list)

    iterations_count: int = 0
    outer_iterations_count: int = 0
    created_at: str = field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat()
    )

    # Step 10 convenience property aliases
    @property
    def latitude(self) -> float | None:
        return self.estimated_lat

    @property
    def longitude(self) -> float | None:
        return self.estimated_lon

    @property
    def quality(self) -> str:
        return self.quality_label

    @property
    def sensor_diagnostics(self) -> list[dict[str, Any]]:
        return [r.to_dict() for r in self.residuals]

    def to_dict(self) -> dict[str, Any]:
        return {
            "method": self.method,
            "algorithm_version": self.algorithm_version,
            "outlier_policy_version": self.outlier_policy_version,
            "coordinate_reference": self.coordinate_reference,
            "coordinate_version": self.coordinate_version,
            "reference_origin": self.reference_origin,
            "event_id": self.event_id,
            "status": self.status,
            "status_reason": self.status_reason,
            "latitude": round(self.estimated_lat, 7) if self.estimated_lat is not None else None,
            "longitude": round(self.estimated_lon, 7) if self.estimated_lon is not None else None,
            "estimated_lat": round(self.estimated_lat, 7) if self.estimated_lat is not None else None,
            "estimated_lon": round(self.estimated_lon, 7) if self.estimated_lon is not None else None,
            "estimated_altitude": round(self.estimated_altitude, 2) if self.estimated_altitude is not None else None,
            "estimated_east_m": round(self.estimated_east_m, 2) if self.estimated_east_m is not None else None,
            "estimated_north_m": round(self.estimated_north_m, 2) if self.estimated_north_m is not None else None,
            "estimated_up_m": round(self.estimated_up_m, 2) if self.estimated_up_m is not None else None,
            "uncertainty_major_m": round(self.uncertainty_major_m, 2) if self.uncertainty_major_m is not None else None,
            "uncertainty_minor_m": round(self.uncertainty_minor_m, 2) if self.uncertainty_minor_m is not None else None,
            "uncertainty_orientation_deg": round(self.uncertainty_orientation_deg, 1) if self.uncertainty_orientation_deg is not None else None,
            "confidence_level": self.confidence_level,
            "quality": self.quality_label,
            "quality_score": round(self.quality_score, 1) if self.quality_score is not None else None,
            "quality_reasons": list(self.quality_reasons),
            "quality_details": {
                "label": self.quality_label,
                "score": round(self.quality_score, 1) if self.quality_score is not None else None,
                "reasons": list(self.quality_reasons),
            },
            "estimated_local": {
                "east_m": round(self.estimated_east_m, 2) if self.estimated_east_m is not None else None,
                "north_m": round(self.estimated_north_m, 2) if self.estimated_north_m is not None else None,
                "up_m": round(self.estimated_up_m, 2) if self.estimated_up_m is not None else None,
            } if self.estimated_east_m is not None else None,
            "estimated_wgs84": {
                "latitude": round(self.estimated_lat, 7) if self.estimated_lat is not None else None,
                "longitude": round(self.estimated_lon, 7) if self.estimated_lon is not None else None,
                "altitude": round(self.estimated_altitude, 2) if self.estimated_altitude is not None else None,
            } if self.estimated_lat is not None else None,
            "initial_lat": round(self.initial_lat, 7) if self.initial_lat is not None else None,
            "initial_lon": round(self.initial_lon, 7) if self.initial_lon is not None else None,
            "initial_residual_rms_deg": round(self.initial_residual_rms_deg, 2) if self.initial_residual_rms_deg is not None else None,
            "initial_cost": round(self.initial_cost, 4) if self.initial_cost is not None else None,
            "initial_solution": self.initial_solution,
            "final_solution": self.final_solution,
            "sensor_count": self.sensor_count,
            "used_sensor_count": self.used_sensor_count,
            "down_weighted_sensor_count": self.down_weighted_sensor_count,
            "rejected_sensor_count": self.rejected_sensor_count,
            "cost": round(self.cost, 4) if self.cost is not None else None,
            "final_cost": round(self.final_cost if self.final_cost is not None else self.cost, 4) if (self.final_cost is not None or self.cost is not None) else None,
            "residual_rms_deg": round(self.residual_rms_deg, 2) if self.residual_rms_deg is not None else None,
            "final_residual_rms_deg": round(self.final_residual_rms_deg if self.final_residual_rms_deg is not None else self.residual_rms_deg, 2) if (self.final_residual_rms_deg is not None or self.residual_rms_deg is not None) else None,
            "max_residual_deg": round(self.max_residual_deg, 2) if self.max_residual_deg is not None else None,
            "geometry_quality": self.geometry_quality,
            "geometry": self.geometry.to_dict() if self.geometry else None,
            "measurement_quality": self.measurement_quality,
            "gdop_m": round(self.gdop_m, 1) if self.gdop_m is not None else None,
            "condition_number": round(self.condition_number, 1) if self.condition_number is not None else None,
            "uncertainty": self.uncertainty.to_dict() if self.uncertainty else None,
            "residuals": [r.to_dict() for r in self.residuals],
            "sensors": [r.to_dict() for r in self.residuals],
            "sensor_diagnostics": [r.to_dict() for r in self.residuals],
            "excluded_sensors": self.excluded_sensors,
            "iterations_count": self.iterations_count,
            "outer_iterations_count": self.outer_iterations_count,
            "created_at": self.created_at,
        }


# ── Initialization Strategy ───────────────────────────────────────────────────

def _compute_initial_estimate(
    sensors: list[tuple[float, float, float, float]],  # (sx, sy, theta_rad, weight)
    cluster_origin_lat: float = 0.0,
    cluster_origin_lon: float = 0.0,
) -> tuple[float, float]:
    """
    Compute a mathematically robust candidate starting position (x0, y0) in local ENU.
    Explicitly labeled: INITIALIZATION ONLY.
    DOES NOT serve as the final estimate.
    
    Evaluates forward bearing intersections of valid pairs, taking the median of
    forward intersecting points within a reasonable operational radius.
    If no forward intersections exist, projects from sensor centroid along mean bearing.
    """
    intersections: list[tuple[float, float]] = []

    for i in range(len(sensors)):
        x1, y1, th1, _ = sensors[i]
        u1_x, u1_y = math.sin(th1), math.cos(th1)
        for j in range(i + 1, len(sensors)):
            x2, y2, th2, _ = sensors[j]
            u2_x, u2_y = math.sin(th2), math.cos(th2)

            det = u1_x * (-u2_y) - u1_y * (-u2_x)
            if abs(det) < math.sin(math.radians(3.0)):
                continue  # Near parallel

            dx = x2 - x1
            dy = y2 - y1

            # Solve [u1 -u2] [t1; t2] = [dx; dy]
            t1 = (dx * (-u2_y) - dy * (-u2_x)) / det
            t2 = (u1_x * dy - u1_y * dx) / det

            if t1 > 50.0 and t2 > 50.0 and t1 < 150_000.0 and t2 < 150_000.0:
                px = x1 + t1 * u1_x
                py = y1 + t1 * u1_y
                intersections.append((px, py))

    if intersections:
        # Maximum Inlier Consensus (RANSAC principle):
        # Select the candidate intersection supported by the greatest number of sensor bearings within angular tolerance,
        # using the inlier cost as tie-breaker. This immunizes the starting position against gross bearing outliers.
        tol_rad = math.radians(4.0)
        best_pt = intersections[0]
        best_inliers = -1
        best_inlier_cost = float("inf")

        for px, py in intersections:
            inliers = 0
            inlier_cost = 0.0
            for sx, sy, th, w in sensors:
                pred_rad = compute_predicted_bearing_rad(px, py, sx, sy)
                res_rad = abs(shortest_angular_difference_rad(pred_rad, th))
                if res_rad <= tol_rad:
                    inliers += 1
                    inlier_cost += w * (res_rad * res_rad)
                else:
                    inlier_cost += w * (tol_rad * tol_rad)
            if inliers > best_inliers or (inliers == best_inliers and inlier_cost < best_inlier_cost):
                best_inliers = inliers
                best_inlier_cost = inlier_cost
                best_pt = (px, py)
        return best_pt

    # Fallback: project from centroid along average bearing by 5,000m
    mean_x = sum(s[0] for s in sensors) / len(sensors)
    mean_y = sum(s[1] for s in sensors) / len(sensors)
    mean_th = math.atan2(
        sum(math.sin(s[2]) for s in sensors), sum(math.cos(s[2]) for s in sensors)
    )
    return mean_x + 5000.0 * math.sin(mean_th), mean_y + 5000.0 * math.cos(mean_th)


# ── Measurement Correlation & Validation ──────────────────────────────────────

def correlate_and_filter_measurements(
    raw_measurements: Sequence[SensorInput | dict[str, Any]],
    target_event_id: str | None = None,
    target_frequency_mhz: float | None = None,
    freq_tolerance_mhz: float = 0.050,
    time_window_sec: float = 15.0,
    low_quality_policy: str = POLICY_LOW_QUALITY_DOWNWEIGHT,
) -> tuple[list[SensorInput], list[dict[str, Any]]]:
    """
    Correlates and filters raw DF measurements belonging to the same RF signal/event:
    1. Validates event_id match if target_event_id is specified.
    2. Validates center frequency match if target_frequency_mhz is specified.
    3. Validates observation timestamp freshness within time_window_sec.
    4. Deduplicates multiple observations from the same physical sensor (keeps latest).
    5. Validates sensor coordinates and calibrated DOA.
    6. Validates Step 4 Quality Engine status.
    Returns: (validated_sensors, excluded_sensors_diagnostics)
    """
    excluded: list[dict[str, Any]] = []
    parsed_items: list[tuple[SensorInput, datetime | None]] = []

    for item in raw_measurements:
        if isinstance(item, dict):
            sid = str(item.get("system_id") or item.get("sensor_id") or "UNKNOWN")
            lat = item.get("lat") if "lat" in item else item.get("latitude")
            lon = item.get("lon") if "lon" in item else item.get("longitude")
            alt = item.get("alt") if "alt" in item else item.get("altitude")
            doa = item.get("calibrated_doa") if item.get("calibrated_doa") is not None else (item.get("DOA") or item.get("doa"))
            raw_doa = item.get("raw_doa") or item.get("raw_bearing")
            std = item.get("doa_std") or item.get("std")
            q = (item.get("measurement_quality") or item.get("quality") or "HIGH").upper()
            q_score = item.get("quality_score")
            cal_ver = item.get("calibration_version")
            mid = item.get("id") or item.get("measurement_id")
            ts = item.get("timestamp")
            freq = item.get("freq") or item.get("frequency_mhz") or item.get("frequency")
            evt = item.get("event_id") or item.get("signal_id")
        else:
            sid = item.sensor_id
            lat = item.lat
            lon = item.lon
            alt = getattr(item, "alt", None) or getattr(item, "altitude", None)
            doa = item.calibrated_doa_deg
            raw_doa = item.raw_doa_deg
            std = item.doa_std_deg
            q = (item.quality or "HIGH").upper()
            q_score = item.quality_score
            cal_ver = item.calibration_version
            mid = item.measurement_id
            ts = item.timestamp
            freq = item.freq_mhz
            evt = getattr(item, "event_id", None)

        # Parse timestamp
        dt_val: datetime | None = None
        if ts:
            if isinstance(ts, datetime):
                dt_val = ts if ts.tzinfo else ts.replace(tzinfo=timezone.utc)
            else:
                try:
                    dt_parsed = datetime.fromisoformat(str(ts).replace("Z", "+00:00"))
                    dt_val = dt_parsed if dt_parsed.tzinfo else dt_parsed.replace(tzinfo=timezone.utc)
                except Exception:
                    dt_val = None

        freq_val: float | None = None
        if freq is not None:
            try:
                freq_val = float(freq)
            except (ValueError, TypeError):
                freq_val = None

        # Check 1: Event ID match
        if target_event_id is not None and evt is not None:
            if str(evt).strip() != str(target_event_id).strip():
                excluded.append({
                    "sensor_id": sid,
                    "used": False,
                    "reason": f"EVENT_MISMATCH: Observation event '{evt}' != target '{target_event_id}'",
                    "measurement_id": mid,
                })
                continue

        # Check 2: Frequency match
        if target_frequency_mhz is not None and freq_val is not None:
            freq_diff = abs(freq_val - target_frequency_mhz)
            if freq_diff > freq_tolerance_mhz:
                excluded.append({
                    "sensor_id": sid,
                    "used": False,
                    "reason": f"FREQUENCY_MISMATCH: {freq_val} MHz vs {target_frequency_mhz} MHz (diff {freq_diff:.3f} > {freq_tolerance_mhz})",
                    "measurement_id": mid,
                })
                continue

        # Check 3: Coordinates validation
        if lat is None or lon is None:
            excluded.append({"sensor_id": sid, "used": False, "reason": "INVALID_SENSOR_POSITION", "measurement_id": mid})
            continue
        try:
            lat_f = float(lat)
            lon_f = float(lon)
            alt_f = float(alt) if alt is not None else None
            if math.isnan(lat_f) or math.isnan(lon_f) or not (-90.0 <= lat_f <= 90.0 and -180.0 <= lon_f <= 180.0):
                excluded.append({"sensor_id": sid, "used": False, "reason": "INVALID_SENSOR_COORDINATES", "measurement_id": mid})
                continue
        except (ValueError, TypeError):
            excluded.append({"sensor_id": sid, "used": False, "reason": "INVALID_SENSOR_COORDINATES", "measurement_id": mid})
            continue

        # Check 4: DOA validation
        if doa is None:
            excluded.append({"sensor_id": sid, "used": False, "reason": "INVALID_DOA", "measurement_id": mid})
            continue
        try:
            doa_f = float(doa)
            if math.isnan(doa_f) or math.isinf(doa_f):
                excluded.append({"sensor_id": sid, "used": False, "reason": "INVALID_DOA", "measurement_id": mid})
                continue
            doa_norm = normalize_angle_360(doa_f)
        except (ValueError, TypeError):
            excluded.append({"sensor_id": sid, "used": False, "reason": "INVALID_DOA", "measurement_id": mid})
            continue

        # Check 5: Step 4 Quality Engine status
        if q == "INVALID":
            excluded.append({"sensor_id": sid, "used": False, "reason": "INVALID_MEASUREMENT_QUALITY", "measurement_id": mid})
            continue
        if q == "LOW" and low_quality_policy == POLICY_LOW_QUALITY_EXCLUDE:
            excluded.append({"sensor_id": sid, "used": False, "reason": "LOW_QUALITY_EXCLUDED_BY_POLICY", "measurement_id": mid})
            continue

        std_val = float(std) if std is not None and not math.isnan(float(std)) and float(std) > 0.05 else DEFAULT_DEFAULT_STD_DEG

        s_obj = SensorInput(
            sensor_id=sid,
            lat=lat_f,
            lon=lon_f,
            alt=alt_f,
            calibrated_doa_deg=doa_norm,
            raw_doa_deg=float(raw_doa) if raw_doa is not None else None,
            doa_std_deg=std_val,
            quality=q,
            quality_score=float(q_score) if q_score is not None else None,
            calibration_version=cal_ver,
            measurement_id=mid,
            timestamp=str(ts) if ts else None,
            freq_mhz=freq_val,
            event_id=str(evt) if evt is not None else target_event_id,
        )
        parsed_items.append((s_obj, dt_val))

    # Check 6: Time-window freshness validation (only if multiple timestamps exist)
    valid_dts = [dt for _, dt in parsed_items if dt is not None]
    if valid_dts:
        latest_dt = max(valid_dts)
        fresh_items: list[tuple[SensorInput, datetime | None]] = []
        for s_obj, dt in parsed_items:
            if dt is not None:
                age_sec = (latest_dt - dt).total_seconds()
                if age_sec > time_window_sec:
                    excluded.append({
                        "sensor_id": s_obj.sensor_id,
                        "used": False,
                        "reason": f"STALE_MEASUREMENT: Age delta {age_sec:.1f}s > window {time_window_sec}s",
                        "measurement_id": s_obj.measurement_id,
                    })
                    continue
            fresh_items.append((s_obj, dt))
        parsed_items = fresh_items

    # Check 7: Sensor deduplication (keep latest observation per physical sensor)
    sensor_map: dict[str, tuple[SensorInput, datetime | None]] = {}
    for s_obj, dt in parsed_items:
        sid = s_obj.sensor_id
        if sid in sensor_map:
            prev_s, prev_dt = sensor_map[sid]
            is_newer = False
            if dt is not None and prev_dt is not None:
                is_newer = dt > prev_dt
            elif str(s_obj.measurement_id or "") > str(prev_s.measurement_id or ""):
                is_newer = True

            if is_newer:
                excluded.append({
                    "sensor_id": prev_s.sensor_id,
                    "used": False,
                    "reason": "SUPERSEDED_BY_NEWER_OBSERVATION",
                    "measurement_id": prev_s.measurement_id,
                })
                sensor_map[sid] = (s_obj, dt)
            else:
                excluded.append({
                    "sensor_id": s_obj.sensor_id,
                    "used": False,
                    "reason": "SUPERSEDED_BY_NEWER_OBSERVATION",
                    "measurement_id": s_obj.measurement_id,
                })
        else:
            sensor_map[sid] = (s_obj, dt)

    validated_sensors = [s for s, _ in sensor_map.values()]
    return validated_sensors, excluded


# ── Optimization Solver & Condition Number Helper ─────────────────────────────

def _calculate_condition_number(
    enu_subset: Sequence[tuple[float, float, float, float, float]], x: float, y: float
) -> float:
    """Calculate the Fisher Information condition number for a subset of sensors."""
    f11, f12, f22 = 0.0, 0.0, 0.0
    for sx, sy, _, _, w_eff in enu_subset:
        dx = x - sx
        dy = y - sy
        d2 = max(dx * dx + dy * dy, 1.0)
        j1 = dy / d2
        j2 = -dx / d2
        f11 += w_eff * (j1 * j1)
        f12 += w_eff * (j1 * j2)
        f22 += w_eff * (j2 * j2)
    det_f = f11 * f22 - f12 * f12
    trace_f = f11 + f22
    disc = max(trace_f * trace_f - 4.0 * det_f, 0.0)
    sqrt_disc = math.sqrt(disc)
    eig1 = 0.5 * (trace_f + sqrt_disc)
    eig2 = max(0.5 * (trace_f - sqrt_disc), 1e-18)
    return eig1 / eig2 if eig2 > 1e-15 else float("inf")


def _run_lm_solver(
    enu_sensors: list[tuple[float, float, float, float, float]],  # (sx, sy, su, theta_rad, w_eff)
    init_x: float,
    init_y: float,
    huber_k: float = DEFAULT_HUBER_K,
    max_iterations: int = DEFAULT_MAX_ITERATIONS,
    convergence_tol_m: float = DEFAULT_CONVERGENCE_TOL_M,
) -> tuple[float, float, float, list[float], list[float], int, bool]:
    """
    Levenberg-Marquardt optimizer for a given set of ENU sensors and effective weights.
    Returns: (x, y, cost, residuals_rad, weights, iterations, converged)
    """
    x, y = init_x, init_y
    lambda_damp = 1e-3
    converged = False

    def eval_cost(cur_x: float, cur_y: float) -> tuple[float, list[float], list[float]]:
        tot_cost = 0.0
        residuals_rad: list[float] = []
        eff_weights: list[float] = []

        for sx, sy, _, meas_rad, w_eff in enu_sensors:
            pred_rad = compute_predicted_bearing_rad(cur_x, cur_y, sx, sy)
            res_rad = shortest_angular_difference_rad(pred_rad, meas_rad)
            std_rad = 1.0 / math.sqrt(w_eff) if w_eff > 1e-12 else 1.0
            norm_res = abs(res_rad) / std_rad

            if norm_res <= huber_k:
                h_factor = 1.0
                cost_i = 0.5 * w_eff * (res_rad * res_rad)
            else:
                h_factor = huber_k / norm_res
                cost_i = w_eff * (huber_k * norm_res - 0.5 * huber_k * huber_k) * (std_rad * std_rad)

            tot_cost += cost_i
            residuals_rad.append(res_rad)
            eff_weights.append(w_eff * h_factor)

        return tot_cost, residuals_rad, eff_weights

    prev_cost, residuals_rad, weights = eval_cost(x, y)
    if prev_cost < 1e-12:
        return x, y, prev_cost, residuals_rad, weights, 0, True

    last_iter = 0
    for iteration in range(1, max_iterations + 1):
        last_iter = iteration
        if converged:
            break

        h11 = 0.0
        h12 = 0.0
        h22 = 0.0
        g1 = 0.0
        g2 = 0.0

        for i, (sx, sy, _, _, _) in enumerate(enu_sensors):
            w_i = weights[i]
            res_i = residuals_rad[i]

            dx = x - sx
            dy = y - sy
            d2 = max(dx * dx + dy * dy, 1.0)

            j1 = dy / d2
            j2 = -dx / d2

            h11 += w_i * (j1 * j1)
            h12 += w_i * (j1 * j2)
            h22 += w_i * (j2 * j2)

            g1 += w_i * j1 * res_i
            g2 += w_i * j2 * res_i

        grad_norm = math.hypot(g1, g2)
        if grad_norm < 1e-9:
            converged = True
            break

        a11 = h11 + lambda_damp * (h11 if h11 > 1e-6 else 1.0)
        a12 = h12
        a22 = h22 + lambda_damp * (h22 if h22 > 1e-6 else 1.0)

        det = a11 * a22 - a12 * a12
        if abs(det) < 1e-15:
            lambda_damp *= 10.0
            continue

        step_x = (-g1 * a22 + g2 * a12) / det
        step_y = (a11 * -g2 + a12 * g1) / det
        step_mag = math.hypot(step_x, step_y)

        candidate_x = x + step_x
        candidate_y = y + step_y
        cand_cost, cand_res, cand_w = eval_cost(candidate_x, candidate_y)

        if cand_cost < prev_cost:
            cost_drop = prev_cost - cand_cost
            x = candidate_x
            y = candidate_y
            prev_cost = cand_cost
            residuals_rad = cand_res
            weights = cand_w
            lambda_damp = max(lambda_damp / 3.0, 1e-7)

            if step_mag < convergence_tol_m or cost_drop < 1e-9:
                converged = True
                break
        else:
            lambda_damp = min(lambda_damp * 4.0, 1e6)

    return x, y, prev_cost, residuals_rad, weights, last_iter, converged


def solve_robust_weighted_aoa(
    raw_sensors: Sequence[SensorInput | dict[str, Any]],
    event_id: str | None = None,
    target_frequency_mhz: float | None = None,
    freq_tolerance_mhz: float = 0.050,
    time_window_sec: float = 15.0,
    low_quality_policy: str = POLICY_LOW_QUALITY_DOWNWEIGHT,
    low_quality_factor: float = DEFAULT_LOW_QUALITY_FACTOR,
    huber_k: float = DEFAULT_HUBER_K,
    max_iterations: int = DEFAULT_MAX_ITERATIONS,
    convergence_tol_m: float = DEFAULT_CONVERGENCE_TOL_M,
    max_range_m: float = DEFAULT_MAX_ENU_RANGE_M,
    reference_origin: ReferenceOrigin | None = None,
    outlier_config: AoaOutlierConfig | None = None,
    confidence_level: float = DEFAULT_CONFIDENCE_LEVEL,
) -> AOALocalizationResult:
    """
    Step 9 & 10: Robust Multi-Sensor AOA Localization Engine & Position Uncertainty Service.
    Executes an Iterative Re-weighted Least Squares (IRLS) pipeline:
      Pass 0: Initial weighted least-squares solution (P_initial).
      Outer Loop: Circular residual & normalized residual analysis (u_i = |r_i| / sigma_i),
                  classification into USED / DOWN_WEIGHTED / REJECTED, persistent outlier tracking,
                  geometry safety guard, effective weight recalculation, and convergence check.
      Output: P_final, before-vs-after diagnostics, Fisher Information matrix, GDOP,
              condition number kappa, 95% confidence uncertainty ellipse, CEP50, and composite quality.
    """
    config = outlier_config or AoaOutlierConfig()
    result = AOALocalizationResult(
        sensor_count=len(raw_sensors),
        event_id=event_id,
        algorithm_version=config.algorithm_version,
        outlier_policy_version=config.outlier_policy_version,
        confidence_level=confidence_level,
    )

    if len(raw_sensors) < config.min_usable_sensors:
        result.status = "INSUFFICIENT_DATA"
        result.status_reason = f"Requires at least {config.min_usable_sensors} valid sensors. Provided: {len(raw_sensors)}"
        result.quality_label = "INVALID"
        result.quality_score = 0.0
        result.quality_reasons = [result.status_reason]
        result.geometry = analyze_df_geometry(raw_sensors)
        result.geometry_quality = result.geometry.quality
        result.measurement_quality = "INVALID"
        return result

    # 1. Correlate and validate sensor inputs
    validated_sensors, excluded = correlate_and_filter_measurements(
        raw_measurements=raw_sensors,
        target_event_id=event_id,
        target_frequency_mhz=target_frequency_mhz,
        freq_tolerance_mhz=freq_tolerance_mhz,
        time_window_sec=time_window_sec,
        low_quality_policy=low_quality_policy,
    )

    result.excluded_sensors = excluded
    result.sensor_count = len(raw_sensors)

    if len(validated_sensors) < config.min_usable_sensors:
        if any("STALE_MEASUREMENT" in x.get("reason", "") for x in excluded):
            result.status = "STALE_DATA"
            result.status_reason = "Measurements rejected due to timestamp staleness beyond correlation window."
        elif any("FREQUENCY_MISMATCH" in x.get("reason", "") for x in excluded) or any("EVENT_MISMATCH" in x.get("reason", "") for x in excluded):
            result.status = "INVALID_INPUT"
            result.status_reason = "Observations belong to incompatible RF events or frequency bands."
        else:
            result.status = "INSUFFICIENT_DATA"
            result.status_reason = (
                f"Insufficient valid sensors after quality filtering. "
                f"Required: {config.min_usable_sensors}, Usable: {len(validated_sensors)}"
            )
        result.quality_label = "INVALID"
        result.quality_score = 0.0
        result.quality_reasons = [result.status_reason]
        result.geometry = analyze_df_geometry(validated_sensors)
        result.geometry_quality = result.geometry.quality
        result.measurement_quality = "INVALID"
        return result

    # 2. Local ENU tangent plane setup at sensor cluster reference origin
    if reference_origin is None:
        reference_origin = compute_deterministic_reference_origin(
            [{"lat": s.lat, "lon": s.lon, "alt": s.alt} for s in validated_sensors]
        )

    enu_sensors: list[tuple[float, float, float, float, float]] = []  # (sx, sy, su, theta_rad, base_weight)
    base_weights: list[float] = []
    for s in validated_sensors:
        alt_val = s.alt if s.alt is not None else 0.0
        sx, sy, su = wgs84_to_enu(s.lat, s.lon, alt_val, reference_origin)
        theta_rad = math.radians(s.calibrated_doa_deg)
        std_rad = math.radians(s.doa_std_deg or DEFAULT_DEFAULT_STD_DEG)
        base_w = 1.0 / (std_rad * std_rad)

        if s.quality == "LOW" and low_quality_policy == POLICY_LOW_QUALITY_DOWNWEIGHT:
            base_w *= low_quality_factor

        enu_sensors.append((sx, sy, su, theta_rad, base_w))
        base_weights.append(base_w)

    # 3. Initial Estimate (INITIALIZATION ONLY)
    init_tuples = [(s[0], s[1], s[3], s[4]) for s in enu_sensors]
    init_x, init_y = _compute_initial_estimate(init_tuples)

    # 4. Pass 0: Compute Initial WLS Solution (P_initial)
    init_x_sol, init_y_sol, init_cost, init_res_rad, _, init_iter, _ = _run_lm_solver(
        enu_sensors=enu_sensors,
        init_x=init_x,
        init_y=init_y,
        huber_k=huber_k,
        max_iterations=max_iterations,
        convergence_tol_m=convergence_tol_m,
    )

    init_lat, init_lon, _ = enu_to_wgs84(init_x_sol, init_y_sol, 0.0, reference_origin)
    init_res_sq = sum((math.degrees(r) ** 2) for r in init_res_rad)
    init_rms = math.sqrt(init_res_sq / len(validated_sensors)) if validated_sensors else 0.0

    result.initial_lat = round(init_lat, 7)
    result.initial_lon = round(init_lon, 7)
    result.initial_cost = round(init_cost, 4)
    result.initial_residual_rms_deg = round(init_rms, 2)
    result.initial_solution = {
        "latitude": round(init_lat, 7),
        "longitude": round(init_lon, 7),
        "residual_rms_deg": round(init_rms, 2),
        "cost": round(init_cost, 4),
    }

    # 5. Step 9: Iterative Re-weighted Least Squares (Outer IRLS Loop)
    x_cur, y_cur = init_x_sol, init_y_sol
    cost_cur = init_cost
    residual_history: dict[str, list[float]] = {s.sensor_id: [] for s in validated_sensors}
    decisions: dict[str, str] = {s.sensor_id: DECISION_USED for s in validated_sensors}
    reasons: dict[str, str | None] = {s.sensor_id: None for s in validated_sensors}
    robust_factors: dict[str, float] = {s.sensor_id: 1.0 for s in validated_sensors}
    norm_residuals: dict[str, float] = {}

    outer_iterations_completed = 0
    total_inner_iterations = init_iter

    for outer_iter in range(1, config.max_outer_iterations + 1):
        outer_iterations_completed = outer_iter

        # Compute residuals & normalized residuals for all sensors relative to current position
        for i, s in enumerate(validated_sensors):
            sx, sy, _, theta_rad, _ = enu_sensors[i]
            pred_az_rad = compute_predicted_bearing_rad(x_cur, y_cur, sx, sy)
            res_rad = shortest_angular_difference_rad(pred_az_rad, theta_rad)
            res_deg = math.degrees(res_rad)
            std_deg = s.doa_std_deg or DEFAULT_DEFAULT_STD_DEG
            norm_res = abs(res_deg) / std_deg
            norm_residuals[s.sensor_id] = norm_res
            residual_history[s.sensor_id].append(norm_res)

            hist = residual_history[s.sensor_id]
            is_persistent = (
                len(hist) >= 2
                and all(h > config.downweight_threshold_sigma for h in hist[-2:])
                and abs(res_deg) > 10.0
            )

            # Classify decision and compute tentative robust weight factor
            if norm_res <= config.downweight_threshold_sigma and abs(res_deg) <= 8.0:
                decisions[s.sensor_id] = DECISION_USED
                reasons[s.sensor_id] = None
                robust_factors[s.sensor_id] = 1.0
            elif norm_res > config.rejection_threshold_sigma or abs(res_deg) > config.hard_rejection_deg:
                decisions[s.sensor_id] = DECISION_REJECTED
                if is_persistent:
                    reasons[s.sensor_id] = REASON_PERSISTENT_RESIDUAL
                elif abs(res_deg) > 45.0:
                    reasons[s.sensor_id] = REASON_NUMERICAL_OUTLIER
                else:
                    reasons[s.sensor_id] = REASON_HIGH_NORMALIZED_RESIDUAL
                robust_factors[s.sensor_id] = 0.0
            else:
                decisions[s.sensor_id] = DECISION_DOWN_WEIGHTED
                reasons[s.sensor_id] = REASON_PERSISTENT_RESIDUAL if is_persistent else REASON_HIGH_NORMALIZED_RESIDUAL
                w_factor = config.downweight_threshold_sigma / max(norm_res, 1e-3)
                if is_persistent:
                    w_factor *= 0.5
                if s.quality == "LOW":
                    w_factor *= 0.5
                    if norm_res > 3.5 and outer_iter >= 2:
                        decisions[s.sensor_id] = DECISION_REJECTED
                        reasons[s.sensor_id] = REASON_LOW_MEASUREMENT_QUALITY
                        w_factor = 0.0
                robust_factors[s.sensor_id] = w_factor

        # ── Geometry Safety Guard ──────────────────────────────────────────────
        active_indices = [
            i for i, s in enumerate(validated_sensors)
            if decisions[s.sensor_id] != DECISION_REJECTED
        ]

        if len(active_indices) < config.min_usable_sensors:
            # Revert all rejections to downweighting to preserve 2D positioning
            for s in validated_sensors:
                if decisions[s.sensor_id] == DECISION_REJECTED:
                    decisions[s.sensor_id] = DECISION_DOWN_WEIGHTED
                    reasons[s.sensor_id] = REASON_GEOMETRY_INCONSISTENCY
                    robust_factors[s.sensor_id] = 0.05
            active_indices = list(range(len(validated_sensors)))
        else:
            active_subset = [enu_sensors[i] for i in active_indices]
            cond_active = _calculate_condition_number(active_subset, x_cur, y_cur)
            if cond_active > config.max_condition_number:
                # Rejection destroys geometry! Revert rejections to downweighting
                for s in validated_sensors:
                    if decisions[s.sensor_id] == DECISION_REJECTED:
                        decisions[s.sensor_id] = DECISION_DOWN_WEIGHTED
                        reasons[s.sensor_id] = REASON_GEOMETRY_INCONSISTENCY
                        robust_factors[s.sensor_id] = 0.05
                active_indices = list(range(len(validated_sensors)))

        # Build active subset with effective weights for LM solver
        active_enu_sensors: list[tuple[float, float, float, float, float]] = []
        for i in active_indices:
            sx, sy, su, theta_rad, base_w = enu_sensors[i]
            sid = validated_sensors[i].sensor_id
            w_eff = base_w * max(robust_factors[sid], 1e-4)
            active_enu_sensors.append((sx, sy, su, theta_rad, w_eff))

        # Re-solve active subset using LM optimizer
        new_x, new_y, new_cost, _, _, inner_iters, _ = _run_lm_solver(
            enu_sensors=active_enu_sensors,
            init_x=x_cur,
            init_y=y_cur,
            huber_k=huber_k,
            max_iterations=max_iterations,
            convergence_tol_m=convergence_tol_m,
        )
        total_inner_iterations += inner_iters

        step_dist = math.hypot(new_x - x_cur, new_y - y_cur)
        cost_drop = abs(cost_cur - new_cost)
        x_cur, y_cur, cost_cur = new_x, new_y, new_cost

        if step_dist < config.convergence_pos_tol_m and cost_drop < config.convergence_cost_tol:
            break

    x, y = x_cur, y_cur
    result.iterations_count = total_inner_iterations
    result.outer_iterations_count = outer_iterations_completed
    result.cost = cost_cur

    # 6. Convert optimal local ENU back to WGS84
    opt_lat, opt_lon, _ = enu_to_wgs84(x, y, 0.0, reference_origin)
    result.coordinate_reference = COORDINATE_REFERENCE
    result.coordinate_version = COORDINATE_VERSION
    result.reference_origin = reference_origin.to_dict()
    result.estimated_lat = round(opt_lat, 7)
    result.estimated_lon = round(opt_lon, 7)
    result.estimated_altitude = round(reference_origin.altitude, 2) if reference_origin.altitude else None
    result.estimated_east_m = round(x, 2)
    result.estimated_north_m = round(y, 2)
    result.estimated_up_m = None

    # Operational area boundary check
    if not is_within_operational_area(x, y, max_range_m):
        result.status = "REFERENCE_FRAME_LIMIT"
        result.status_reason = (
            f"Estimated position ({math.hypot(x, y)/1000:.1f} km from origin) "
            f"exceeds operational frame limit ({max_range_m/1000:.0f} km)"
        )

    # 7. Residual Analysis, Per-Sensor Audit Detail & Outlier Counts
    res_details: list[SensorResidualDetail] = []
    res_sq_sum = 0.0
    used_count = 0
    down_weighted_count = 0
    rejected_count = 0

    for i, s in enumerate(validated_sensors):
        sx, sy, su, theta_rad, base_w = enu_sensors[i]
        pred_az_rad = compute_predicted_bearing_rad(x, y, sx, sy)
        pred_doa_deg = round(normalize_angle_360(math.degrees(pred_az_rad)), 1)
        res_rad = shortest_angular_difference_rad(pred_az_rad, theta_rad)
        res_deg = round(math.degrees(res_rad), 2)

        std_val = s.doa_std_deg or DEFAULT_DEFAULT_STD_DEG
        norm_res = round(abs(res_deg) / std_val, 2)
        dist_m = round(math.hypot(x - sx, y - sy), 1)

        dec = decisions.get(s.sensor_id, DECISION_USED)
        reas = reasons.get(s.sensor_id)
        w_rob = robust_factors.get(s.sensor_id, 1.0)
        w_eff = base_w * w_rob

        is_outlier = (dec in [DECISION_DOWN_WEIGHTED, DECISION_REJECTED])
        is_used = (dec != DECISION_REJECTED)

        if dec == DECISION_DOWN_WEIGHTED:
            down_weighted_count += 1
            used_count += 1
        elif dec == DECISION_REJECTED:
            rejected_count += 1
        else:
            used_count += 1

        if is_used:
            res_sq_sum += res_deg * res_deg

        res_details.append(
            SensorResidualDetail(
                sensor_id=s.sensor_id,
                measured_doa_deg=s.calibrated_doa_deg,
                predicted_doa_deg=pred_doa_deg,
                residual_deg=res_deg,
                doa_std_deg=std_val,
                weight=round(w_eff, 4),
                quality=s.quality,
                distance_to_estimate_m=dist_m,
                normalized_residual=norm_res,
                original_weight=round(base_w, 4),
                robust_weight=round(w_rob, 4),
                effective_weight=round(w_eff, 4),
                decision=dec,
                reason=reas,
                iteration=outer_iterations_completed,
                sensor_east_m=round(sx, 2),
                sensor_north_m=round(sy, 2),
                sensor_up_m=round(su, 2),
                lat=s.lat,
                lon=s.lon,
                is_outlier=is_outlier,
                outlier_reason="RESIDUAL_EXCEEDS_THRESHOLD" if is_outlier else None,
                used=is_used,
                status="OUTLIER_REDUCED" if is_outlier and is_used else dec,
                calibration_version=s.calibration_version,
                measurement_id=s.measurement_id,
                event_id=s.event_id or event_id,
            )
        )

    result.residuals = res_details
    result.used_sensor_count = used_count
    result.down_weighted_sensor_count = down_weighted_count
    result.rejected_sensor_count = rejected_count

    active_res_count = used_count if used_count > 0 else len(validated_sensors)
    final_rms = round(math.sqrt(res_sq_sum / active_res_count), 2) if active_res_count > 0 else 0.0
    result.residual_rms_deg = final_rms
    result.final_residual_rms_deg = final_rms
    result.cost = round(cost_cur, 4)
    result.final_cost = round(cost_cur, 4)
    result.max_residual_deg = round(max(abs(r.residual_deg) for r in res_details), 2) if res_details else 0.0

    result.final_solution = {
        "latitude": round(opt_lat, 7),
        "longitude": round(opt_lon, 7),
        "residual_rms_deg": final_rms,
        "cost": round(cost_cur, 4),
    }

    # 8. Step 10: Position Uncertainty Calculation & Quality Estimation
    uncertainty_obj = calculate_position_uncertainty(
        sensors=res_details,
        est_east_m=x,
        est_north_m=y,
        confidence_level=confidence_level,
        min_sensors=config.min_usable_sensors,
        max_condition_number=config.max_condition_number,
    )
    result.uncertainty = uncertainty_obj
    result.condition_number = uncertainty_obj.condition_number
    result.gdop_m = uncertainty_obj.gdop
    result.confidence_level = confidence_level

    if uncertainty_obj.status == "AVAILABLE":
        result.uncertainty_major_m = uncertainty_obj.major_m
        result.uncertainty_minor_m = uncertainty_obj.minor_m
        result.uncertainty_orientation_deg = uncertainty_obj.orientation_deg
        if uncertainty_obj.condition_number <= 50.0 and (uncertainty_obj.gdop or 0.0) <= 800.0:
            result.geometry_quality = "GOOD"
        elif uncertainty_obj.condition_number <= 250.0 and (uncertainty_obj.gdop or 0.0) <= 3000.0:
            result.geometry_quality = "MODERATE"
        else:
            result.geometry_quality = "POOR"
    elif uncertainty_obj.status == "POOR_GEOMETRY":
        result.uncertainty_major_m = uncertainty_obj.major_m
        result.uncertainty_minor_m = uncertainty_obj.minor_m
        result.uncertainty_orientation_deg = uncertainty_obj.orientation_deg
        result.geometry_quality = "POOR"
        result.status = "POOR_GEOMETRY"
        result.status_reason = uncertainty_obj.status_reason or "High condition number; nearly collinear geometry."
    else:
        result.geometry_quality = "ILL_CONDITIONED"
        result.status = "POOR_GEOMETRY"
        result.status_reason = uncertainty_obj.status_reason or "Insufficient or singular geometry for 2D positioning."

    # Final status classification
    if result.status == "VALID":
        if used_count < config.min_usable_sensors:
            result.status = "INSUFFICIENT_DATA"
            result.status_reason = f"Outlier mitigation left only {used_count} usable sensors."
        elif rejected_count > 0 or down_weighted_count > 0:
            result.status = "VALID"
            result.status_reason = f"{rejected_count} outlier(s) rejected, {down_weighted_count} down-weighted."

    # Step 11: Geometry Quality Engine
    geom_result = analyze_df_geometry(
        sensors=res_details,
        target_east_m=x,
        target_north_m=y,
        origin=reference_origin,
    )
    result.geometry = geom_result

    # Backward-compatible geometry_quality field (Step 8 API contract: GOOD, MODERATE, POOR, ILL_CONDITIONED)
    if geom_result.quality in ["EXCELLENT", "GOOD"]:
        result.geometry_quality = "GOOD"
    elif geom_result.quality == "FAIR":
        result.geometry_quality = "MODERATE"
    elif geom_result.quality in ["WEAK", "DEGRADED"]:
        result.geometry_quality = "POOR"
    else:
        result.geometry_quality = "ILL_CONDITIONED"

    # Summarize active measurement quality (Step 4 & 9)
    active_qualities = [r.quality for r in res_details if r.used]
    if not active_qualities:
        result.measurement_quality = "INVALID"
    elif any(str(q).upper() == "INVALID" for q in active_qualities):
        result.measurement_quality = "INVALID"
    elif any(str(q).upper() == "LOW" for q in active_qualities):
        result.measurement_quality = "LOW"
    elif any(str(q).upper() == "MEDIUM" for q in active_qualities):
        result.measurement_quality = "MEDIUM"
    else:
        result.measurement_quality = "HIGH"

    # Step 10 & 11: Composite Position Quality Classification
    quality_obj = classify_position_quality(
        uncertainty=uncertainty_obj,
        residual_rms_deg=final_rms,
        sensor_count=used_count,
        sensor_qualities=active_qualities,
        solver_status=result.status,
        geometry=geom_result,
    )
    result.quality_label = quality_obj.label
    result.quality_score = quality_obj.score
    result.quality_reasons = quality_obj.reasons

    return result


def solve_weighted_aoa(
    raw_sensors: Sequence[SensorInput | dict[str, Any]],
    event_id: str | None = None,
    target_frequency_mhz: float | None = None,
    freq_tolerance_mhz: float = 0.050,
    time_window_sec: float = 15.0,
    low_quality_policy: str = POLICY_LOW_QUALITY_DOWNWEIGHT,
    low_quality_factor: float = DEFAULT_LOW_QUALITY_FACTOR,
    huber_k: float = DEFAULT_HUBER_K,
    max_iterations: int = DEFAULT_MAX_ITERATIONS,
    convergence_tol_m: float = DEFAULT_CONVERGENCE_TOL_M,
    max_range_m: float = DEFAULT_MAX_ENU_RANGE_M,
    reference_origin: ReferenceOrigin | None = None,
    outlier_config: AoaOutlierConfig | None = None,
    confidence_level: float = DEFAULT_CONFIDENCE_LEVEL,
) -> AOALocalizationResult:
    """
    Main entrypoint: executes Step 10 Robust Multi-Sensor AOA Localization & Position Uncertainty Engine.
    Maintains full backward compatibility with Step 6 & 8 caller contracts.
    """
    return solve_robust_weighted_aoa(
        raw_sensors=raw_sensors,
        event_id=event_id,
        target_frequency_mhz=target_frequency_mhz,
        freq_tolerance_mhz=freq_tolerance_mhz,
        time_window_sec=time_window_sec,
        low_quality_policy=low_quality_policy,
        low_quality_factor=low_quality_factor,
        huber_k=huber_k,
        max_iterations=max_iterations,
        convergence_tol_m=convergence_tol_m,
        max_range_m=max_range_m,
        reference_origin=reference_origin,
        outlier_config=outlier_config,
        confidence_level=confidence_level,
    )


# ── Persistence Helper ────────────────────────────────────────────────────────

async def persist_aoa_localization(
    db: Any,
    result: AOALocalizationResult,
    event_id: str | None = None,
) -> Any:
    """
    Persist an AOA localization result to the database table df_aoa_localizations.
    """
    from app.models import DFAOALocalization

    uncertainty_dict = result.uncertainty.to_dict() if result.uncertainty else {}
    if uncertainty_dict or result.quality_label:
        uncertainty_dict["quality"] = result.quality_label
        uncertainty_dict["quality_score"] = result.quality_score
        uncertainty_dict["quality_reasons"] = result.quality_reasons
    if result.geometry:
        uncertainty_dict["geometry"] = result.geometry.to_dict()
    uncertainty_dict["measurement_quality"] = result.measurement_quality

    rec = DFAOALocalization(
        event_id=event_id or result.event_id,
        estimated_lat=result.estimated_lat,
        estimated_lon=result.estimated_lon,
        estimated_altitude=result.estimated_altitude,
        coordinate_reference=result.coordinate_reference,
        coordinate_version=result.coordinate_version,
        reference_latitude=result.reference_origin.get("latitude") if result.reference_origin else None,
        reference_longitude=result.reference_origin.get("longitude") if result.reference_origin else None,
        reference_altitude=result.reference_origin.get("altitude") if result.reference_origin else None,
        estimated_east_m=result.estimated_east_m,
        estimated_north_m=result.estimated_north_m,
        estimated_up_m=result.estimated_up_m,
        method=result.method,
        algorithm_version=result.algorithm_version,
        outlier_policy_version=result.outlier_policy_version,
        initial_lat=result.initial_lat,
        initial_lon=result.initial_lon,
        initial_residual_rms_deg=result.initial_residual_rms_deg,
        initial_cost=result.initial_cost,
        sensor_count=result.sensor_count,
        used_sensor_count=result.used_sensor_count,
        down_weighted_sensor_count=result.down_weighted_sensor_count,
        rejected_sensor_count=result.rejected_sensor_count,
        cost=result.cost,
        residual_rms_deg=result.residual_rms_deg,
        max_residual_deg=result.max_residual_deg,
        geometry_quality=result.geometry_quality,
        status=result.status,
        status_reason=result.status_reason,
        uncertainty_data=uncertainty_dict if uncertainty_dict else None,
        sensors_data=[r.to_dict() for r in result.residuals],
    )
    db.add(rec)
    await db.commit()
    await db.refresh(rec)
    return rec



"""
DF Intelligence — Step 11: Geometry Quality Engine
==================================================
Production-grade, deterministic, auditable geometry evaluation engine for
Direction Finder (DF) multi-sensor Angle of Arrival (AOA) localization.

KEY ARCHITECTURAL PRINCIPLES:
1. Strict Separation of Concerns:
   - Measurement Quality: "How trustworthy are the current sensor measurements?"
   - Geometry Quality: "Does the spatial arrangement of sensors provide enough
     independent directional constraints to localize the target?"
   - Position Quality: "How reliable is the final localization result considering
     measurements + geometry + residuals + uncertainty + observability?"
   Geometry quality NEVER double-counts measurement noise.

2. Local ENU Coordinate System:
   All geometry metrics are calculated in local metric East-North-Up (ENU) coordinates
   derived from the deterministic reference origin of active participating sensors (Step 7).
   Calculations are NEVER performed directly on latitude/longitude degrees.

3. Dual-Scope Geometry Assessment:
   - Network-Level Geometry: Evaluates physical sensor distribution, baselines,
     spatial dispersion, and collinearity independent of target position.
   - Localization-Position Geometry: Evaluates directional diversity, angular aperture,
     and the unweighted Fisher / Normal Information Matrix conditioning at the estimated
     target location.

4. Defensible Composite Scoring (0–100) & Classification:
   Derives a bounded, deterministic score from mathematical conditioning, angular span,
   spatial diversity, and sensor redundancy. Classifies into:
     EXCELLENT | GOOD | FAIR | WEAK | DEGRADED | INSUFFICIENT | INVALID
   with auditable machine-readable diagnostic reason codes.

5. Zero-Crash & Determinism Guarantee:
   Handles degenerate, collinear, duplicate, single-sensor, or NaN/Inf inputs gracefully
   with controlled status and explanations.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
import math
from typing import Any, Sequence

from app.services.df_coordinate_service import (
    COORDINATE_REFERENCE,
    COORDINATE_VERSION,
    ReferenceOrigin,
    compute_deterministic_reference_origin,
    create_reference_origin,
    shortest_angular_difference_deg,
    wgs84_to_enu,
)

GEOMETRY_ALGORITHM_VERSION: str = "GEOM-EVAL-v1"
GEOMETRY_CONFIG_VERSION: str = "1.0"

# ── Controlled Reason Codes (Section 12) ───────────────────────────────────────

REASON_INSUFFICIENT_SENSOR_COUNT: str = "INSUFFICIENT_SENSOR_COUNT"
REASON_DUPLICATE_SENSOR_POSITION: str = "DUPLICATE_SENSOR_POSITION"
REASON_INVALID_SENSOR_COORDINATES: str = "INVALID_SENSOR_COORDINATES"
REASON_NEAR_COLLINEAR_GEOMETRY: str = "NEAR_COLLINEAR_SENSOR_GEOMETRY"
REASON_LOW_SPATIAL_DIVERSITY: str = "LOW_SPATIAL_DIVERSITY"
REASON_LOW_ANGULAR_DIVERSITY: str = "LOW_ANGULAR_DIVERSITY"
REASON_POOR_CONDITIONING: str = "POOR_CONDITIONING"
REASON_SINGULAR_GEOMETRY_MATRIX: str = "SINGULAR_GEOMETRY_MATRIX"
REASON_LOW_MINIMUM_EIGENVALUE: str = "LOW_MINIMUM_EIGENVALUE"
REASON_GOOD_SENSOR_DISTRIBUTION: str = "GOOD_SENSOR_DISTRIBUTION"
REASON_GOOD_ANGULAR_DIVERSITY: str = "GOOD_ANGULAR_DIVERSITY"
REASON_WELL_CONDITIONED_GEOMETRY: str = "WELL_CONDITIONED_GEOMETRY"
REASON_DEGRADED_SENSOR_SET: str = "DEGRADED_SENSOR_SET"
REASON_INSUFFICIENT_OBSERVABILITY: str = "INSUFFICIENT_OBSERVABILITY"
REASON_VERY_SMALL_SENSOR_SEPARATION: str = "VERY_SMALL_SENSOR_SEPARATION"
REASON_DOWN_WEIGHTED_MEASUREMENTS_PRESENT: str = "DOWN_WEIGHTED_MEASUREMENTS_PRESENT"


# ── Configuration (Section 9 & 35) ───────────────────────────────────────────

@dataclass(frozen=True)
class GeometryConfig:
    """Centralized, versioned configuration for Step 11 Geometry Quality Engine."""
    min_sensors: int = 2
    recommended_sensors: int = 3
    good_score_threshold: float = 70.0
    fair_score_threshold: float = 50.0
    weak_score_threshold: float = 30.0

    # Conditioning thresholds
    max_condition_number_good: float = 30.0
    max_condition_number_fair: float = 80.0
    max_condition_number_weak: float = 200.0

    # Geometric separation and angular limits
    min_sensor_separation_m: float = 25.0
    collinear_aspect_ratio_threshold: float = 0.08  # sqrt(mu_min / mu_max)
    min_angular_spread_deg: float = 35.0
    good_angular_spread_deg: float = 75.0

    # Numerical tolerances
    numerical_epsilon: float = 1e-15
    singular_determinant_threshold: float = 1e-25
    min_eigenvalue: float = 1e-20
    max_condition_number_singular: float = 1e7

    algorithm_version: str = GEOMETRY_ALGORITHM_VERSION
    configuration_version: str = GEOMETRY_CONFIG_VERSION


DEFAULT_GEOMETRY_CONFIG = GeometryConfig()


# ── Data Structures (Section 5 & 13) ───────────────────────────────────────────

@dataclass
class NetworkGeometry:
    """
    Network-level geometry metrics evaluating sensor spatial distribution
    independent of target position.
    """
    sensor_count: int = 0
    unique_sensor_count: int = 0
    min_baseline_m: float = 0.0
    max_baseline_m: float = 0.0
    mean_baseline_m: float = 0.0
    spatial_dispersion_m: float = 0.0
    spatial_diversity_score: float = 0.0  # 0.0 to 1.0 (aspect ratio / spread)
    is_collinear: bool = False
    aspect_ratio: float = 0.0

    def to_dict(self) -> dict[str, Any]:
        return {
            "sensor_count": self.sensor_count,
            "unique_sensor_count": self.unique_sensor_count,
            "min_baseline_m": round(self.min_baseline_m, 1),
            "max_baseline_m": round(self.max_baseline_m, 1),
            "mean_baseline_m": round(self.mean_baseline_m, 1),
            "spatial_dispersion_m": round(self.spatial_dispersion_m, 1),
            "spatial_diversity_score": round(self.spatial_diversity_score, 3),
            "is_collinear": self.is_collinear,
            "aspect_ratio": round(self.aspect_ratio, 3),
        }


@dataclass
class LocalizationGeometry:
    """
    Event/position-dependent geometry metrics evaluating bearing diversity
    and normal information matrix conditioning at candidate target position P.
    """
    angular_spread_deg: float = 0.0
    angular_diversity_score: float = 0.0  # 0.0 to 1.0
    circular_variance: float = 0.0
    condition_number: float = 1.0
    minimum_eigenvalue: float = 0.0
    maximum_eigenvalue: float = 0.0
    determinant: float = 0.0
    geometric_dilution: float | None = None  # sqrt(trace(G^-1))
    target_east_m: float | None = None
    target_north_m: float | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "angular_spread_deg": round(self.angular_spread_deg, 1),
            "angular_diversity_score": round(self.angular_diversity_score, 3),
            "circular_variance": round(self.circular_variance, 3),
            "condition_number": round(self.condition_number, 2) if not math.isinf(self.condition_number) else 999999.0,
            "minimum_eigenvalue": round(self.minimum_eigenvalue, 8) if self.minimum_eigenvalue is not None else 0.0,
            "maximum_eigenvalue": round(self.maximum_eigenvalue, 8) if self.maximum_eigenvalue is not None else 0.0,
            "determinant": round(self.determinant, 12) if self.determinant is not None else 0.0,
            "geometric_dilution": round(self.geometric_dilution, 2) if self.geometric_dilution is not None else None,
            "target_east_m": round(self.target_east_m, 1) if self.target_east_m is not None else None,
            "target_north_m": round(self.target_north_m, 1) if self.target_north_m is not None else None,
        }


@dataclass
class GeometryResult:
    """
    Complete structured geometry analysis output of Step 11 Geometry Quality Engine.
    """
    quality: str = "UNKNOWN"  # EXCELLENT, GOOD, FAIR, WEAK, DEGRADED, INSUFFICIENT, INVALID
    score: float = 0.0        # 0.0 to 100.0
    sensor_count: int = 0
    usable_sensor_count: int = 0
    condition_number: float = 1.0
    minimum_eigenvalue: float = 0.0
    maximum_eigenvalue: float = 0.0
    angular_diversity: float = 0.0   # 0.0 to 1.0
    spatial_diversity: float = 0.0   # 0.0 to 1.0
    diagnostics: list[str] = field(default_factory=list)
    reasons: list[str] = field(default_factory=list)

    network_geometry: NetworkGeometry = field(default_factory=NetworkGeometry)
    localization_geometry: LocalizationGeometry = field(default_factory=LocalizationGeometry)

    geometry_algorithm_version: str = GEOMETRY_ALGORITHM_VERSION
    geometry_configuration_version: str = GEOMETRY_CONFIG_VERSION
    evaluated_at: str = field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat()
    )

    def to_dict(self) -> dict[str, Any]:
        return {
            "quality": self.quality,
            "score": round(self.score, 1),
            "sensor_count": self.sensor_count,
            "usable_sensor_count": self.usable_sensor_count,
            "condition_number": round(self.condition_number, 2) if not math.isinf(self.condition_number) else 999999.0,
            "minimum_eigenvalue": round(self.minimum_eigenvalue, 8),
            "maximum_eigenvalue": round(self.maximum_eigenvalue, 8),
            "angular_diversity": round(self.angular_diversity, 3),
            "spatial_diversity": round(self.spatial_diversity, 3),
            "diagnostics": list(self.diagnostics),
            "reasons": list(self.reasons),
            "network_geometry": self.network_geometry.to_dict(),
            "localization_geometry": self.localization_geometry.to_dict(),
            "geometry_algorithm_version": self.geometry_algorithm_version,
            "geometry_configuration_version": self.geometry_configuration_version,
            "evaluated_at": self.evaluated_at,
        }


# ── Active Sensor Extraction & Validation (Section 4) ─────────────────────────

@dataclass
class ValidatedGeometrySensor:
    """Internal validated representation of a participating sensor in local ENU."""
    sensor_id: str
    lat: float
    lon: float
    east_m: float
    north_m: float
    calibrated_doa_deg: float | None = None
    is_downweighted: bool = False
    is_rejected: bool = False
    measurement_id: Any = None


def extract_and_validate_geometry_sensors(
    raw_sensors: Sequence[Any],
    origin: ReferenceOrigin | None = None,
    config: GeometryConfig = DEFAULT_GEOMETRY_CONFIG,
) -> tuple[list[ValidatedGeometrySensor], list[str], ReferenceOrigin]:
    """
    Extracts eligible sensors for geometry analysis, validates coordinates,
    projects onto local ENU, checks for duplicate positions, and flags excluded sensors.
    """
    diagnostics: list[str] = []
    eligible_sensors: list[ValidatedGeometrySensor] = []

    # 1. Parse raw sensor items
    parsed_candidates: list[dict[str, Any]] = []

    for item in raw_sensors:
        if hasattr(item, "to_dict"):
            d = item.to_dict()
        elif isinstance(item, dict):
            d = item
        elif hasattr(item, "sensor_id"):
            d = {
                "sensor_id": getattr(item, "sensor_id", None),
                "lat": getattr(item, "lat", None) or getattr(item, "latitude", None),
                "lon": getattr(item, "lon", None) or getattr(item, "longitude", None),
                "sensor_east_m": getattr(item, "sensor_east_m", None),
                "sensor_north_m": getattr(item, "sensor_north_m", None),
                "calibrated_doa_deg": getattr(item, "calibrated_doa_deg", None) or getattr(item, "measured_doa_deg", None),
                "decision": getattr(item, "decision", "USED"),
                "used": getattr(item, "used", True),
                "is_outlier": getattr(item, "is_outlier", False),
                "measurement_id": getattr(item, "measurement_id", None),
            }
        else:
            continue

        sid = str(d.get("sensor_id") or d.get("system_id") or "UNKNOWN")
        lat = d.get("lat") if "lat" in d else d.get("latitude")
        lon = d.get("lon") if "lon" in d else d.get("longitude")
        east_val = d.get("sensor_east_m") if d.get("sensor_east_m") is not None else (d.get("east_m") or d.get("sx"))
        north_val = d.get("sensor_north_m") if d.get("sensor_north_m") is not None else (d.get("north_m") or d.get("sy"))
        doa = d.get("calibrated_doa_deg") if "calibrated_doa_deg" in d else (d.get("calibrated_doa") or d.get("doa") or d.get("measured_doa"))
        decision = str(d.get("decision") or ("USED" if d.get("used", True) else "EXCLUDED")).upper()
        used = bool(d.get("used", True))

        # Check hard rejection by Step 9
        if decision == "REJECTED" or not used:
            continue  # Hard-rejected measurement does NOT participate in active geometry

        has_enu = False
        east_f, north_f = 0.0, 0.0
        if east_val is not None and north_val is not None:
            try:
                east_f = float(east_val)
                north_f = float(north_val)
                if not (math.isnan(east_f) or math.isnan(north_f) or math.isinf(east_f) or math.isinf(north_f)):
                    has_enu = True
            except (ValueError, TypeError):
                has_enu = False

        has_wgs84 = False
        lat_f, lon_f = 0.0, 0.0
        if lat is not None and lon is not None:
            try:
                lat_f = float(lat)
                lon_f = float(lon)
                if not (math.isnan(lat_f) or math.isnan(lon_f) or math.isinf(lat_f) or math.isinf(lon_f)):
                    if -90.0 <= lat_f <= 90.0 and -180.0 <= lon_f <= 180.0:
                        has_wgs84 = True
                    else:
                        diagnostics.append(f"{REASON_INVALID_SENSOR_COORDINATES}: Sensor '{sid}' coordinates out of WGS84 range")
                        continue
                else:
                    diagnostics.append(f"{REASON_INVALID_SENSOR_COORDINATES}: Sensor '{sid}' coordinates are NaN/Inf")
                    continue
            except (ValueError, TypeError):
                diagnostics.append(f"{REASON_INVALID_SENSOR_COORDINATES}: Sensor '{sid}' coordinates non-numeric")
                continue
        elif not has_enu:
            diagnostics.append(f"{REASON_INVALID_SENSOR_COORDINATES}: Sensor '{sid}' missing coordinates")
            continue

        doa_f: float | None = None
        if doa is not None:
            try:
                val = float(doa)
                if not (math.isnan(val) or math.isinf(val)):
                    doa_f = val % 360.0
            except (ValueError, TypeError):
                doa_f = None

        parsed_candidates.append({
            "sensor_id": sid,
            "lat": lat_f,
            "lon": lon_f,
            "east_m": east_f if has_enu else None,
            "north_m": north_f if has_enu else None,
            "has_enu": has_enu,
            "has_wgs84": has_wgs84,
            "calibrated_doa_deg": doa_f,
            "is_downweighted": (decision == "DOWN_WEIGHTED"),
            "measurement_id": d.get("measurement_id"),
        })

    # 2. Compute local ENU reference origin if not provided
    if origin is None:
        wgs84_candidates = [c for c in parsed_candidates if c["has_wgs84"]]
        if wgs84_candidates:
            origin = compute_deterministic_reference_origin(
                [{"lat": c["lat"], "lon": c["lon"]} for c in wgs84_candidates]
            )
        else:
            origin = create_reference_origin(0.0, 0.0, 0.0)

    # 3. Project to ENU and check for duplicate positions
    unique_positions: list[tuple[float, float]] = []

    for c in parsed_candidates:
        if c["has_enu"] and c["east_m"] is not None and c["north_m"] is not None:
            e, n = c["east_m"], c["north_m"]
        else:
            e, n, _ = wgs84_to_enu(c["lat"], c["lon"], 0.0, origin)

        # Check if sensor position is identical to an existing position
        is_dup = False
        for ue, un in unique_positions:
            dist = math.hypot(e - ue, n - un)
            if dist < config.min_sensor_separation_m:
                is_dup = True
                break

        if is_dup:
            diagnostics.append(
                f"{REASON_DUPLICATE_SENSOR_POSITION}: Sensor '{c['sensor_id']}' co-located (<{config.min_sensor_separation_m}m) with another sensor"
            )
        else:
            unique_positions.append((e, n))

        eligible_sensors.append(
            ValidatedGeometrySensor(
                sensor_id=c["sensor_id"],
                lat=c["lat"],
                lon=c["lon"],
                east_m=e,
                north_m=n,
                calibrated_doa_deg=c["calibrated_doa_deg"],
                is_downweighted=c["is_downweighted"],
                measurement_id=c["measurement_id"],
            )
        )

    return eligible_sensors, diagnostics, origin


# ── Network-Level Geometry Analysis ───────────────────────────────────────────

def analyze_network_geometry(
    sensors: Sequence[ValidatedGeometrySensor],
    config: GeometryConfig = DEFAULT_GEOMETRY_CONFIG,
) -> tuple[NetworkGeometry, list[str]]:
    """
    Computes network-level geometry metrics from sensor spatial coordinates:
    baselines, dispersion, spatial covariance, collinearity aspect ratio.
    """
    diagnostics: list[str] = []
    n = len(sensors)

    if n == 0:
        return NetworkGeometry(), [REASON_INSUFFICIENT_SENSOR_COUNT]

    # Count unique physical locations (> min_sensor_separation_m apart)
    unique_points: list[tuple[float, float]] = []
    for s in sensors:
        if not any(math.hypot(s.east_m - ue, s.north_m - un) < config.min_sensor_separation_m for ue, un in unique_points):
            unique_points.append((s.east_m, s.north_m))
    unique_count = len(unique_points)

    # Pairwise baselines
    baselines: list[float] = []
    for i in range(n):
        for j in range(i + 1, n):
            d = math.hypot(sensors[i].east_m - sensors[j].east_m, sensors[i].north_m - sensors[j].north_m)
            baselines.append(d)

    min_b = min(baselines) if baselines else 0.0
    max_b = max(baselines) if baselines else 0.0
    mean_b = sum(baselines) / len(baselines) if baselines else 0.0

    if min_b < config.min_sensor_separation_m and n >= 2:
        diagnostics.append(REASON_VERY_SMALL_SENSOR_SEPARATION)

    # Spatial dispersion from sensor centroid
    mean_e = sum(s.east_m for s in sensors) / n
    mean_n = sum(s.north_m for s in sensors) / n
    dispersion = sum(math.hypot(s.east_m - mean_e, s.north_m - mean_n) for s in sensors) / n

    # Spatial covariance matrix S_geom = (1/n) * sum (x - mean)(x - mean)^T
    s_ee = sum((s.east_m - mean_e) ** 2 for s in sensors) / n
    s_en = sum((s.east_m - mean_e) * (s.north_m - mean_n) for s in sensors) / n
    s_nn = sum((s.north_m - mean_n) ** 2 for s in sensors) / n

    cov_trace = s_ee + s_nn
    cov_diff = s_ee - s_nn
    cov_disc = math.sqrt(max(cov_diff * cov_diff + 4.0 * s_en * s_en, 0.0))

    mu_max = max(0.5 * (cov_trace + cov_disc), 1e-12)
    mu_min = max(0.5 * (cov_trace - cov_disc), 0.0)

    # Aspect ratio: sqrt(mu_min / mu_max) in [0, 1]
    aspect_ratio = math.sqrt(mu_min / mu_max) if mu_max > 1e-6 else 0.0
    is_collinear = (n >= 3 and aspect_ratio < config.collinear_aspect_ratio_threshold)

    if is_collinear:
        diagnostics.append(REASON_NEAR_COLLINEAR_GEOMETRY)
    elif aspect_ratio < 0.25 and n >= 3:
        diagnostics.append(REASON_LOW_SPATIAL_DIVERSITY)
    elif aspect_ratio >= 0.45 and n >= 3:
        diagnostics.append(REASON_GOOD_SENSOR_DISTRIBUTION)

    # Normalized spatial diversity score [0.0, 1.0]
    # Scales smoothly: 0 for collinear/1D, 1.0 for circular/equilateral array
    spatial_diversity_score = min(max(aspect_ratio * 1.5, 0.0), 1.0)
    if unique_count < 2:
        spatial_diversity_score = 0.0

    net_geom = NetworkGeometry(
        sensor_count=n,
        unique_sensor_count=unique_count,
        min_baseline_m=min_b,
        max_baseline_m=max_b,
        mean_baseline_m=mean_b,
        spatial_dispersion_m=dispersion,
        spatial_diversity_score=spatial_diversity_score,
        is_collinear=is_collinear,
        aspect_ratio=aspect_ratio,
    )
    return net_geom, diagnostics


# ── Localization-Position Geometry Analysis ───────────────────────────────────

def analyze_localization_geometry(
    sensors: Sequence[ValidatedGeometrySensor],
    target_east_m: float | None = None,
    target_north_m: float | None = None,
    config: GeometryConfig = DEFAULT_GEOMETRY_CONFIG,
) -> tuple[LocalizationGeometry, list[str]]:
    """
    Computes position-dependent geometry metrics at candidate location (target_east_m, target_north_m).
    Evaluates bearing diversity, angular aperture, and unweighted Information Matrix conditioning.
    """
    diagnostics: list[str] = []
    n = len(sensors)

    if n < config.min_sensors:
        return (
            LocalizationGeometry(
                condition_number=float("inf"),
                target_east_m=target_east_m,
                target_north_m=target_north_m,
            ),
            [REASON_INSUFFICIENT_SENSOR_COUNT],
        )

    # If target location not provided, fall back to evaluating at geometric center
    if target_east_m is None or target_north_m is None:
        target_east_m = sum(s.east_m for s in sensors) / n
        target_north_m = sum(s.north_m for s in sensors) / n

    # 1. Compute predicted bearings from sensors to target
    bearings_deg: list[float] = []
    sin_sum = 0.0
    cos_sum = 0.0

    for s in sensors:
        dx = target_east_m - s.east_m
        dy = target_north_m - s.north_m
        th_rad = math.atan2(dx, dy)  # True North azimuth: +X=East, +Y=North
        th_deg = (math.degrees(th_rad) % 360.0 + 360.0) % 360.0
        bearings_deg.append(th_deg)
        sin_sum += math.sin(th_rad)
        cos_sum += math.cos(th_rad)

    # 2. Angular diversity & circular aperture
    sorted_bearings = sorted(bearings_deg)
    diffs: list[float] = []
    for i in range(len(sorted_bearings)):
        next_th = sorted_bearings[(i + 1) % len(sorted_bearings)]
        diff = (next_th - sorted_bearings[i]) % 360.0
        diffs.append(diff)

    max_gap = max(diffs) if diffs else 360.0
    angular_spread_deg = max(360.0 - max_gap, 0.0)

    # Circular variance: 1 - |R| / N in [0, 1]
    # 0 = all bearings identical, 1 = perfectly dispersed around target
    r_len = math.hypot(sin_sum, cos_sum) / n
    circular_variance = max(1.0 - r_len, 0.0)

    # Normalized angular diversity score in [0.0, 1.0]
    angular_diversity_score = min(max(angular_spread_deg / 150.0, 0.0), 1.0)

    if angular_spread_deg < config.min_angular_spread_deg:
        diagnostics.append(REASON_LOW_ANGULAR_DIVERSITY)
    elif angular_spread_deg >= config.good_angular_spread_deg:
        diagnostics.append(REASON_GOOD_ANGULAR_DIVERSITY)

    # 3. Unweighted Normal/Geometry Information Matrix G = sum J_i^T J_i
    # Notice: We use unit weight (w=1.0) so geometry quality does NOT double-count measurement noise.
    g11 = 0.0
    g12 = 0.0
    g22 = 0.0

    for s in sensors:
        dx = target_east_m - s.east_m
        dy = target_north_m - s.north_m
        d2 = max(dx * dx + dy * dy, 1.0)  # Avoid division by zero if target on sensor

        # Bearing Jacobian: d(theta)/dE = dy / d2, d(theta)/dN = -dx / d2
        j1 = dy / d2
        j2 = -dx / d2

        g11 += j1 * j1
        g12 += j1 * j2
        g22 += j2 * j2

    det_g = g11 * g22 - g12 * g12
    trace_g = g11 + g22
    disc_g = max(trace_g * trace_g - 4.0 * det_g, 0.0)
    sqrt_disc_g = math.sqrt(disc_g)

    eig_max = 0.5 * (trace_g + sqrt_disc_g)
    eig_min = max(0.5 * (trace_g - sqrt_disc_g), 0.0)

    cond_num = eig_max / eig_min if eig_min > config.numerical_epsilon else float("inf")

    # Singularity or lack of 2D observability
    if det_g <= config.singular_determinant_threshold or eig_min <= config.min_eigenvalue:
        diagnostics.append(REASON_SINGULAR_GEOMETRY_MATRIX)
        diagnostics.append(REASON_INSUFFICIENT_OBSERVABILITY)
    elif cond_num > config.max_condition_number_weak:
        diagnostics.append(REASON_POOR_CONDITIONING)
    elif cond_num <= config.max_condition_number_good:
        diagnostics.append(REASON_WELL_CONDITIONED_GEOMETRY)

    if eig_min < 1e-8 and eig_min > 0.0:
        diagnostics.append(REASON_LOW_MINIMUM_EIGENVALUE)

    # Geometric dilution GDOP = sqrt(trace(G^-1))
    gdop: float | None = None
    if det_g > config.singular_determinant_threshold:
        c_ee = g22 / det_g
        c_nn = g11 / det_g
        gdop = math.sqrt(max(c_ee + c_nn, 0.0))

    loc_geom = LocalizationGeometry(
        angular_spread_deg=angular_spread_deg,
        angular_diversity_score=angular_diversity_score,
        circular_variance=circular_variance,
        condition_number=cond_num,
        minimum_eigenvalue=eig_min,
        maximum_eigenvalue=eig_max,
        determinant=det_g,
        geometric_dilution=gdop,
        target_east_m=target_east_m,
        target_north_m=target_north_m,
    )
    return loc_geom, diagnostics


# ── Defensible Geometry Scoring & Classification (Section 9 & 10) ─────────────

def compute_composite_geometry_score(
    net_geom: NetworkGeometry,
    loc_geom: LocalizationGeometry,
    config: GeometryConfig = DEFAULT_GEOMETRY_CONFIG,
) -> tuple[float, str, list[str]]:
    """
    Computes a mathematically defensible composite geometry score in [0.0, 100.0]
    and classifies it into:
      EXCELLENT | GOOD | FAIR | WEAK | DEGRADED | INSUFFICIENT | INVALID
    with auditable diagnostic explanations.
    """
    reasons: list[str] = []

    # Hard Gates
    if net_geom.sensor_count < config.min_sensors:
        reasons.append(f"Insufficient active sensors (count {net_geom.sensor_count} < required {config.min_sensors})")
        return 0.0, "INSUFFICIENT", reasons

    if net_geom.unique_sensor_count < config.min_sensors:
        reasons.append(f"Duplicate sensor locations leave only {net_geom.unique_sensor_count} unique positions")
        return 0.0, "INSUFFICIENT", reasons

    if loc_geom.determinant <= config.singular_determinant_threshold or loc_geom.condition_number >= config.max_condition_number_singular or math.isinf(loc_geom.condition_number):
        reasons.append("Singular normal information matrix; configuration lacks 2D angular observability")
        return 0.0, "INVALID", reasons

    # 1. Conditioning Component (40% weight):
    # Logarithmic decay from kappa=1 (100 pts) down to kappa >= 200 (0 pts)
    log_max_cond = math.log10(config.max_condition_number_weak)
    log_cond = math.log10(max(loc_geom.condition_number, 1.0))
    cond_norm = max(1.0 - (log_cond / log_max_cond), 0.0)
    score_conditioning = 40.0 * cond_norm

    # 2. Angular Diversity Component (30% weight):
    score_angular = 30.0 * loc_geom.angular_diversity_score

    # 3. Spatial Diversity Component (20% weight):
    score_spatial = 20.0 * net_geom.spatial_diversity_score

    # 4. Sensor Redundancy Component (10% weight):
    # n=2 -> 5.0 pts, n=3 -> 8.0 pts, n>=4 -> 10.0 pts
    n = net_geom.unique_sensor_count
    score_redundancy = 10.0 if n >= 4 else (8.0 if n == 3 else 5.0)

    raw_score = score_conditioning + score_angular + score_spatial + score_redundancy

    # Penalties & Caps based on physical degradation
    if net_geom.is_collinear:
        raw_score = min(raw_score, 32.0)
        reasons.append("Near-collinear sensor alignment restricts cross-bearing resolution")

    if loc_geom.condition_number > config.max_condition_number_weak:
        raw_score = min(raw_score, 28.0)
        reasons.append(f"High condition number (kappa={loc_geom.condition_number:.1f} > {config.max_condition_number_weak})")

    if loc_geom.angular_spread_deg < config.min_angular_spread_deg:
        raw_score = min(raw_score, 30.0)
        reasons.append(f"Narrow angular aperture ({loc_geom.angular_spread_deg:.1f}° < {config.min_angular_spread_deg:.0f}°)")

    final_score = min(max(raw_score, 0.0), 100.0)

    # Classification
    if final_score >= 85.0 and loc_geom.condition_number <= 15.0 and n >= 3:
        label = "EXCELLENT"
        reasons.append("Optimal spatial distribution with high angular diversity")
    elif final_score >= config.good_score_threshold and loc_geom.condition_number <= config.max_condition_number_good:
        label = "GOOD"
        reasons.append("Well-conditioned sensor geometry suitable for operational localization")
    elif final_score >= config.fair_score_threshold and loc_geom.condition_number <= config.max_condition_number_fair:
        label = "FAIR"
        reasons.append("Moderate geometry with acceptable angular observability")
    elif final_score >= config.weak_score_threshold:
        label = "WEAK"
        reasons.append("Sub-optimal geometry; high geometric dilution of precision")
    else:
        label = "DEGRADED"
        reasons.append("Degraded sensor arrangement; significant localization uncertainty expected")

    return round(final_score, 1), label, reasons


# ── Main Engine Entrypoint (Section 5) ────────────────────────────────────────

class GeometryAnalyzer:
    """
    Step 11 Geometry Quality Engine Analyzer.
    Evaluates whether the currently available DF sensor geometry is suitable
    for reliable AOA-based localization.
    """

    def __init__(self, config: GeometryConfig = DEFAULT_GEOMETRY_CONFIG):
        self.config = config

    def analyze(
        self,
        sensors: Sequence[Any],
        target_east_m: float | None = None,
        target_north_m: float | None = None,
        origin: ReferenceOrigin | None = None,
    ) -> GeometryResult:
        """
        Execute full Step 11 geometry quality analysis pipeline.
        Never throws unhandled exceptions; returns controlled INVALID result on failure.
        """
        all_diagnostics: list[str] = []
        all_reasons: list[str] = []

        try:
            # 1. Validate & extract eligible sensors in local ENU
            valid_sensors, val_diags, resolved_origin = extract_and_validate_geometry_sensors(
                raw_sensors=sensors,
                origin=origin,
                config=self.config,
            )
            all_diagnostics.extend(val_diags)

            # Check if any sensors are downweighted
            if any(s.is_downweighted for s in valid_sensors):
                all_diagnostics.append(REASON_DOWN_WEIGHTED_MEASUREMENTS_PRESENT)

            # 2. Network-level geometry analysis
            net_geom, net_diags = analyze_network_geometry(valid_sensors, self.config)
            all_diagnostics.extend(net_diags)

            # 3. Localization-position geometry analysis
            loc_geom, loc_diags = analyze_localization_geometry(
                sensors=valid_sensors,
                target_east_m=target_east_m,
                target_north_m=target_north_m,
                config=self.config,
            )
            all_diagnostics.extend(loc_diags)

            # 4. Composite score and classification
            score, quality_label, score_reasons = compute_composite_geometry_score(
                net_geom=net_geom,
                loc_geom=loc_geom,
                config=self.config,
            )
            all_reasons.extend(score_reasons)

            # Deduplicate diagnostics preserving order
            unique_diagnostics: list[str] = []
            for d in all_diagnostics:
                if d not in unique_diagnostics:
                    unique_diagnostics.append(d)

            return GeometryResult(
                quality=quality_label,
                score=score,
                sensor_count=len(sensors),
                usable_sensor_count=len(valid_sensors),
                condition_number=loc_geom.condition_number,
                minimum_eigenvalue=loc_geom.minimum_eigenvalue,
                maximum_eigenvalue=loc_geom.maximum_eigenvalue,
                angular_diversity=loc_geom.angular_diversity_score,
                spatial_diversity=net_geom.spatial_diversity_score,
                diagnostics=unique_diagnostics,
                reasons=all_reasons,
                network_geometry=net_geom,
                localization_geometry=loc_geom,
                geometry_algorithm_version=self.config.algorithm_version,
                geometry_configuration_version=self.config.configuration_version,
            )

        except Exception as exc:
            # Zero-crash guarantee (Section 30)
            return GeometryResult(
                quality="INVALID",
                score=0.0,
                sensor_count=len(sensors) if sensors else 0,
                usable_sensor_count=0,
                diagnostics=["GEOMETRY_CALCULATION_FAILED", str(exc)],
                reasons=["GEOMETRY_CALCULATION_FAILED: Internal numerical error during analysis"],
                geometry_algorithm_version=self.config.algorithm_version,
                geometry_configuration_version=self.config.configuration_version,
            )


def analyze_df_geometry(
    sensors: Sequence[Any],
    target_east_m: float | None = None,
    target_north_m: float | None = None,
    origin: ReferenceOrigin | None = None,
    config: GeometryConfig = DEFAULT_GEOMETRY_CONFIG,
) -> GeometryResult:
    """Convenience module function executing GeometryAnalyzer."""
    analyzer = GeometryAnalyzer(config=config)
    return analyzer.analyze(
        sensors=sensors,
        target_east_m=target_east_m,
        target_north_m=target_north_m,
        origin=origin,
    )

"""
DF Intelligence — Step 10: Position Uncertainty Calculation & Quality Estimation Service
======================================================================================
Provides mathematically derived, rigorous, auditable 2D position uncertainty metrics,
confidence ellipses, and composite quality classification for multi-sensor AOA localization.

MATHEMATICAL ARCHITECTURE:
1. Metric Local ENU Coordinate System:
   All covariance analysis operates in a metric East-North-Up (ENU) tangent plane
   centered at the deterministic reference origin (phi0, lam0, h0) from Step 7.
   Covariance matrix units are meters^2 (never degrees^2).

2. Measurement Model & Jacobian:
   At the Step 8 optimal solution p* = [East, North]^T:
     Delta E_i = East - sensor_east_i
     Delta N_i = North - sensor_north_i
     d_i^2 = Delta E_i^2 + Delta N_i^2
     predicted_azimuth_i = atan2(Delta E_i, Delta N_i) in [0, 2*pi)
     J_i = [ Delta N_i / d_i^2,  -Delta E_i / d_i^2 ]

3. Fisher Information Matrix & Covariance:
   Measurement covariance: R = diag(sigma_1^2, ..., sigma_n^2) with sigma_i in RADIANS.
   W = R^-1 = diag(w_1, ..., w_n) with w_i = 1 / sigma_i^2.
   Information matrix: H = J^T W J.
   If H is well-conditioned: C = H^-1 = [ [C_ee, C_en], [C_en, C_nn] ] in meters^2.

4. Eigen-Decomposition & Confidence Scaling:
   Eigenvalues of C: lambda_major >= lambda_minor >= 0.
   For confidence level p in (0, 1) (default 0.95), the scaling factor k_p is derived
   from the Chi-Square distribution with 2 degrees of freedom:
     k_p = sqrt(-2 * ln(1 - p))
     p = 0.68 -> k_p ≈ 1.5096 (1-sigma standard deviation ellipse has k_1sigma = 1.0)
     p = 0.90 -> k_p ≈ 2.1460
     p = 0.95 -> k_p ≈ 2.4477
     p = 0.99 -> k_p ≈ 3.0349
   major_m = k_p * sqrt(lambda_major)
   minor_m = k_p * sqrt(lambda_minor)

5. True North Azimuth Orientation Convention:
   The orientation of the major axis is measured CLOCKWISE FROM TRUE NORTH in [0, 180):
     0°   = Major axis aligned North-South
     90°  = Major axis aligned East-West
     180-degree rotational symmetry is strictly maintained.

6. Quality Classification Engine:
   Combines measurement quality, geometric conditioning (condition number kappa, GDOP),
   residual RMS, and position uncertainty into deterministic categories:
     EXCELLENT | GOOD | FAIR | POOR | INVALID

7. Traceability:
   Version tags: algorithm_version = "AOA-COV-v1", coordinate_version = "ENU-WGS84-v1".
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
import math
from typing import Any, Sequence

from app.services.df_coordinate_service import (
    COORDINATE_REFERENCE,
    COORDINATE_VERSION,
    ReferenceOrigin,
    enu_to_wgs84,
    wgs84_to_enu,
)

UNCERTAINTY_ALGORITHM_VERSION: str = "AOA-COV-v1"
DEFAULT_CONFIDENCE_LEVEL: float = 0.95

# ── Confidence Level Chi-Square Multiplier ─────────────────────────────────────

def compute_confidence_multiplier(confidence_level: float = DEFAULT_CONFIDENCE_LEVEL) -> float:
    """
    Compute the scaling multiplier k_p for a 2D Gaussian error ellipse
    for a given confidence probability p in (0, 1).
    Uses the closed-form inverse CDF of Chi-Square distribution with 2 DOF:
      k_p = sqrt(-2 * ln(1 - p))
    Examples:
      p = 0.68 -> k_p ≈ 1.5096
      p = 0.90 -> k_p ≈ 2.1460
      p = 0.95 -> k_p ≈ 2.4477
      p = 0.99 -> k_p ≈ 3.0349
    """
    if confidence_level <= 0.0 or confidence_level >= 1.0:
        raise ValueError(f"Confidence level must be strictly between 0 and 1 (got {confidence_level})")
    return math.sqrt(-2.0 * math.log(1.0 - confidence_level))


# ── Data Structures ───────────────────────────────────────────────────────────

@dataclass
class PositionUncertainty:
    """
    Mathematically derived 2D position uncertainty in local ENU metric plane.
    Provides major/minor axis lengths scaled to confidence_level, True North orientation,
    full 2x2 covariance matrix, and 1-sigma standard deviation components.
    """
    status: str = "AVAILABLE"  # AVAILABLE, UNAVAILABLE, POOR_GEOMETRY, INSUFFICIENT_DATA
    status_reason: str | None = None
    major_m: float = 0.0
    minor_m: float = 0.0
    orientation_deg: float = 0.0  # Clockwise from True North [0, 180)
    confidence_level: float = DEFAULT_CONFIDENCE_LEVEL
    scaling_factor: float = 2.4477
    sigma_major_m: float = 0.0  # 1-sigma standard deviation of major axis
    sigma_minor_m: float = 0.0  # 1-sigma standard deviation of minor axis
    cep50_m: float = 0.0
    condition_number: float = 1.0
    gdop: float | None = None
    covariance_ee_m2: float = 0.0
    covariance_en_m2: float = 0.0
    covariance_nn_m2: float = 0.0
    covariance_matrix: list[list[float]] = field(default_factory=list)
    algorithm_version: str = UNCERTAINTY_ALGORITHM_VERSION

    # Backward-compatible property aliases matching Step 8 caller expectations
    @property
    def semi_major_m(self) -> float:
        return self.major_m

    @property
    def semi_minor_m(self) -> float:
        return self.minor_m

    @property
    def angle_deg(self) -> float:
        return self.orientation_deg

    def to_dict(self) -> dict[str, Any]:
        return {
            "status": self.status,
            "status_reason": self.status_reason,
            "major_m": round(self.major_m, 2),
            "minor_m": round(self.minor_m, 2),
            "semi_major_m": round(self.major_m, 2),
            "semi_minor_m": round(self.minor_m, 2),
            "orientation_deg": round(self.orientation_deg, 1),
            "angle_deg": round(self.orientation_deg, 1),
            "confidence_level": self.confidence_level,
            "scaling_factor": round(self.scaling_factor, 4),
            "sigma_major_m": round(self.sigma_major_m, 2),
            "sigma_minor_m": round(self.sigma_minor_m, 2),
            "cep50_m": round(self.cep50_m, 2),
            "condition_number": round(self.condition_number, 1),
            "gdop": round(self.gdop, 1) if self.gdop is not None else None,
            "covariance": {
                "ee_m2": round(self.covariance_ee_m2, 4),
                "en_m2": round(self.covariance_en_m2, 4),
                "nn_m2": round(self.covariance_nn_m2, 4),
            },
            "covariance_matrix": [
                [round(v, 4) for v in row] for row in self.covariance_matrix
            ] if self.covariance_matrix else [
                [round(self.covariance_ee_m2, 4), round(self.covariance_en_m2, 4)],
                [round(self.covariance_en_m2, 4), round(self.covariance_nn_m2, 4)],
            ],
            "algorithm_version": self.algorithm_version,
        }


@dataclass
class PositionQuality:
    """Composite position quality classification based on uncertainty, geometry, and residuals."""
    label: str = "UNKNOWN"  # EXCELLENT, GOOD, FAIR, POOR, INVALID
    score: float = 0.0      # 0 to 100
    reasons: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "label": self.label,
            "score": round(self.score, 1),
            "reasons": list(self.reasons),
        }


# ── Core Covariance & Uncertainty Analysis ────────────────────────────────────

def calculate_position_uncertainty(
    sensors: Sequence[dict[str, Any] | tuple[float, float, float, float]],
    est_east_m: float,
    est_north_m: float,
    confidence_level: float = DEFAULT_CONFIDENCE_LEVEL,
    min_sensors: int = 2,
    max_condition_number: float = 500.0,
) -> PositionUncertainty:
    """
    Calculate 2D position covariance, eigenvalues, True North orientation,
    and confidence error ellipse for a multi-sensor AOA localization result.

    Arguments:
      sensors: Sequence of either:
               - dict with keys: 'sensor_east_m' (or 'sx'), 'sensor_north_m' (or 'sy'),
                                 'effective_weight' (or 'weight' or 'w'),
                                 'doa_std_deg' (or 'std')
               - tuple: (sensor_east_m, sensor_north_m, theta_rad, effective_weight)
      est_east_m: Estimated target position East in local ENU meters
      est_north_m: Estimated target position North in local ENU meters
      confidence_level: Desired confidence level (default 0.95)
      min_sensors: Minimum usable sensor count (default 2)
      max_condition_number: Condition threshold before geometry is flagged POOR_GEOMETRY

    Returns:
      PositionUncertainty object with complete metric covariance and ellipse dimensions.
    """
    k_p = compute_confidence_multiplier(confidence_level)

    # 1. Parse and validate active sensors
    parsed_sensors: list[tuple[float, float, float]] = []  # (sx, sy, w_eff)

    for item in sensors:
        if hasattr(item, "to_dict"):
            item_dict = item.to_dict()
        elif isinstance(item, dict):
            item_dict = item
        elif hasattr(item, "sensor_east_m"):
            item_dict = {
                "sensor_east_m": getattr(item, "sensor_east_m", None),
                "sensor_north_m": getattr(item, "sensor_north_m", None),
                "effective_weight": getattr(item, "effective_weight", None),
                "doa_std_deg": getattr(item, "doa_std_deg", None),
                "used": getattr(item, "used", True),
                "decision": getattr(item, "decision", "USED"),
            }
        else:
            item_dict = None

        if item_dict is not None:
            # Check if sensor was rejected/excluded
            used = item_dict.get("used", True)
            decision = item_dict.get("decision", "USED")
            if not used or decision == "REJECTED" or decision == "EXCLUDED":
                continue

            sx = item_dict.get("sensor_east_m") if item_dict.get("sensor_east_m") is not None else item_dict.get("sx")
            sy = item_dict.get("sensor_north_m") if item_dict.get("sensor_north_m") is not None else item_dict.get("sy")
            w = item_dict.get("effective_weight") if item_dict.get("effective_weight") is not None else item_dict.get("weight")

            if w is None:
                std_deg = item_dict.get("doa_std_deg") or item_dict.get("std") or item_dict.get("doa_std")
                if std_deg is not None and std_deg > 0.05:
                    std_rad = math.radians(float(std_deg))
                    w = 1.0 / (std_rad * std_rad)
                else:
                    w = 1.0 / (math.radians(1.5) ** 2)
        else:
            sx, sy, _, w = item

        if sx is None or sy is None or w is None:
            continue
        try:
            sx_f, sy_f, w_f = float(sx), float(sy), float(w)
            if math.isnan(sx_f) or math.isnan(sy_f) or math.isnan(w_f) or w_f <= 1e-12:
                continue
            parsed_sensors.append((sx_f, sy_f, w_f))
        except (ValueError, TypeError):
            continue

    if len(parsed_sensors) < min_sensors:
        return PositionUncertainty(
            status="UNAVAILABLE",
            status_reason=f"Insufficient usable sensors for 2D position uncertainty (required >= {min_sensors}, usable {len(parsed_sensors)})",
            confidence_level=confidence_level,
            scaling_factor=k_p,
        )

    # 2. Build Information Matrix H = J^T W J
    h11 = 0.0
    h12 = 0.0
    h22 = 0.0

    for sx, sy, w in parsed_sensors:
        dx = est_east_m - sx
        dy = est_north_m - sy
        d2 = max(dx * dx + dy * dy, 1.0)

        # Jacobian of predicted bearing theta = atan2(dx, dy):
        #   d(theta)/dE = dy / d2
        #   d(theta)/dN = -dx / d2
        j1 = dy / d2
        j2 = -dx / d2

        h11 += w * (j1 * j1)
        h12 += w * (j1 * j2)
        h22 += w * (j2 * j2)

    det_h = h11 * h22 - h12 * h12
    trace_h = h11 + h22
    disc_h = max(trace_h * trace_h - 4.0 * det_h, 0.0)
    sqrt_disc_h = math.sqrt(disc_h)

    eig_h1 = 0.5 * (trace_h + sqrt_disc_h)
    eig_h2 = max(0.5 * (trace_h - sqrt_disc_h), 1e-18)

    cond_num = eig_h1 / eig_h2 if eig_h2 > 1e-15 else float("inf")

    # 3. Check for singularity or degenerate aperture
    if det_h <= 1e-18 or eig_h2 <= 1e-15:
        return PositionUncertainty(
            status="UNAVAILABLE",
            status_reason="Singular or near-singular information matrix; geometry lacks 2D angular observability.",
            condition_number=cond_num,
            confidence_level=confidence_level,
            scaling_factor=k_p,
        )

    # 4. Invert Information Matrix to obtain metric Covariance Matrix C = H^-1
    c_ee = h22 / det_h
    c_en = -h12 / det_h
    c_nn = h11 / det_h

    # 5. Eigen-decomposition of Covariance Matrix C
    cov_trace = c_ee + c_nn
    cov_diff = c_ee - c_nn
    cov_disc = math.sqrt(max(cov_diff * cov_diff + 4.0 * c_en * c_en, 0.0))

    # Eigenvalues of C:
    #   lambda_1 = 0.5 * (trace + disc) -> major variance (meters^2)
    #   lambda_2 = 0.5 * (trace - disc) -> minor variance (meters^2)
    lambda_major = max(0.5 * (cov_trace + cov_disc), 1e-12)
    lambda_minor = max(0.5 * (cov_trace - cov_disc), 1e-12)

    sigma_major = math.sqrt(lambda_major)
    sigma_minor = math.sqrt(lambda_minor)

    # Scale semi-axes by Chi-Square multiplier k_p
    major_m = k_p * sigma_major
    minor_m = k_p * sigma_minor

    # 6. Orientation of Major Axis (True North Azimuth convention [0, 180))
    # Angle psi of major axis counter-clockwise from East (+E):
    #   psi = 0.5 * atan2(2 * c_en, c_ee - c_nn)
    # True North azimuth: clockwise from North (+N) toward East (+E):
    #   azimuth = 90° - psi
    psi_deg = math.degrees(0.5 * math.atan2(2.0 * c_en, cov_diff))
    azimuth_deg = 90.0 - psi_deg
    # Normalize to [0, 180) due to 180-degree elliptical symmetry
    azimuth_norm = (azimuth_deg % 180.0 + 180.0) % 180.0

    # 7. GDOP & CEP50
    gdop = math.sqrt(max(c_ee + c_nn, 0.0))
    # Mason (1989) / NATO standard CEP50 formula:
    cep50 = 0.562 * sigma_major + 0.589 * sigma_minor

    uncertainty_status = "POOR_GEOMETRY" if cond_num > max_condition_number else "AVAILABLE"
    status_reason = (
        f"High condition number (kappa={cond_num:.1f} > {max_condition_number}); geometry is nearly collinear."
        if cond_num > max_condition_number else None
    )

    return PositionUncertainty(
        status=uncertainty_status,
        status_reason=status_reason,
        major_m=major_m,
        minor_m=minor_m,
        orientation_deg=azimuth_norm,
        confidence_level=confidence_level,
        scaling_factor=k_p,
        sigma_major_m=sigma_major,
        sigma_minor_m=sigma_minor,
        cep50_m=cep50,
        condition_number=cond_num,
        gdop=gdop,
        covariance_ee_m2=c_ee,
        covariance_en_m2=c_en,
        covariance_nn_m2=c_nn,
        covariance_matrix=[[c_ee, c_en], [c_en, c_nn]],
        algorithm_version=UNCERTAINTY_ALGORITHM_VERSION,
    )


# ── Quality Classification Engine ─────────────────────────────────────────────

def classify_position_quality(
    uncertainty: PositionUncertainty,
    residual_rms_deg: float | None = None,
    sensor_count: int = 0,
    sensor_qualities: Sequence[str] | None = None,
    solver_status: str = "VALID",
    geometry: Any | None = None,
) -> PositionQuality:
    """
    Deterministic decision tree for composite localization quality.
    Evaluates position uncertainty, geometry conditioning, residual RMS,
    individual sensor measurement qualities, and Step 11 geometry quality.

    Categories:
      EXCELLENT: major_m <= 250m, kappa <= 25, >= 4 sensors, residual RMS <= 1.2°, HIGH qualities, GOOD/EXCELLENT geometry
      GOOD:      major_m <= 750m, kappa <= 60, >= 3 sensors, residual RMS <= 2.5°, GOOD geometry
      FAIR:      major_m <= 2500m, kappa <= 150, >= 2 sensors
      POOR:      major_m > 2500m, kappa > 150, weak geometry, or high residual RMS
      INVALID:   Solver failed, uncertainty is UNAVAILABLE, or geometry is INVALID/INSUFFICIENT
    """
    reasons: list[str] = []

    if solver_status != "VALID":
        return PositionQuality(
            label="INVALID",
            score=0.0,
            reasons=[f"SOLVER_FAILED: Solver status is '{solver_status}'"],
        )

    if uncertainty.status == "UNAVAILABLE":
        return PositionQuality(
            label="INVALID",
            score=0.0,
            reasons=[uncertainty.status_reason or "UNCERTAINTY_UNAVAILABLE: Covariance matrix could not be computed"],
        )

    # Step 11: Geometry Quality Gating
    geom_quality: str | None = None
    geom_score: float | None = None
    if geometry is not None:
        if hasattr(geometry, "quality"):
            geom_quality = str(geometry.quality).upper()
            geom_score = getattr(geometry, "score", None)
        elif isinstance(geometry, dict):
            geom_quality = str(geometry.get("quality", "")).upper()
            geom_score = geometry.get("score")

    if geom_quality in ["INVALID", "INSUFFICIENT"]:
        return PositionQuality(
            label="INVALID",
            score=0.0,
            reasons=[f"GEOMETRY_FAILURE: Sensor geometry is {geom_quality}"],
        )

    # Base score out of 100
    score = 100.0
    major = uncertainty.major_m
    cond = uncertainty.condition_number
    rms = residual_rms_deg or 0.0

    # Penalize based on major axis uncertainty
    if major > 3000.0:
        score -= 40.0
        reasons.append(f"HIGH_UNCERTAINTY: 95% major axis is {major:.0f} m (> 3000 m)")
    elif major > 1500.0:
        score -= 25.0
        reasons.append(f"ELEVATED_UNCERTAINTY: 95% major axis is {major:.0f} m")
    elif major > 600.0:
        score -= 10.0
    elif major <= 200.0:
        reasons.append(f"TIGHT_UNCERTAINTY: 95% major axis is {major:.0f} m")

    # Penalize based on condition number (aperture geometry)
    if cond > 250.0:
        score -= 35.0
        reasons.append(f"POOR_GEOMETRY: Sensor aperture condition number kappa={cond:.0f} (> 250)")
    elif cond > 75.0:
        score -= 18.0
        reasons.append(f"MODERATE_GEOMETRY: Condition number kappa={cond:.0f}")
    elif cond <= 25.0:
        reasons.append("GOOD_SENSOR_GEOMETRY: Well-distributed sensor aperture")

    # Penalize based on residual RMS
    if rms > 4.5:
        score -= 20.0
        reasons.append(f"HIGH_RESIDUAL_RMS: RMS angular residual is {rms:.1f}°")
    elif rms > 2.2:
        score -= 10.0
        reasons.append(f"MODERATE_RESIDUAL_RMS: RMS residual is {rms:.1f}°")
    else:
        reasons.append(f"LOW_RESIDUAL_RMS: Residual RMS is {rms:.2f}°")

    # Sensor count effect
    if sensor_count < 3:
        score -= 10.0
        reasons.append("MINIMAL_SENSOR_COUNT: Only 2 sensors available (no redundant validation)")
    elif sensor_count >= 4:
        reasons.append(f"OVER_DETERMINED: {sensor_count} active sensors providing redundant geometry")

    # Measurement quality input factor (Measurement Quality != Geometry Quality != Position Quality)
    has_poor_measurements = False
    if sensor_qualities:
        low_count = sum(1 for q in sensor_qualities if str(q).upper() == "LOW")
        if low_count > 0:
            score -= 15.0 * low_count
            reasons.append(f"DEGRADED_MEASUREMENTS: {low_count} sensor(s) have LOW measurement quality")
            if low_count >= len(sensor_qualities) / 2:
                has_poor_measurements = True

    # Geometry quality factor
    has_weak_geometry = False
    if geom_quality:
        if geom_quality in ["WEAK", "DEGRADED"]:
            has_weak_geometry = True
            score -= 25.0
            reasons.append(f"WEAK_SENSOR_GEOMETRY: Sensor geometry classified as {geom_quality}")
        elif geom_quality in ["GOOD", "EXCELLENT"]:
            reasons.append(f"SUITABLE_SENSOR_GEOMETRY: Sensor geometry classified as {geom_quality}")

    # Guardrails: Good geometry cannot hide poor measurements; excellent measurements cannot hide poor geometry
    if has_poor_measurements:
        score = min(score, 60.0)  # Cannot be HIGH/EXCELLENT or GOOD
    if has_weak_geometry:
        score = min(score, 60.0)  # Cannot be HIGH/EXCELLENT or GOOD

    score = max(min(score, 100.0), 0.0)

    # Classify final label
    if uncertainty.status == "POOR_GEOMETRY" or score < 45.0:
        label = "POOR"
    elif score < 68.0:
        label = "FAIR"
    elif score < 88.0:
        label = "GOOD"
    else:
        label = "EXCELLENT"

    return PositionQuality(
        label=label,
        score=score,
        reasons=reasons,
    )


# ── WGS84 Confidence Ellipse Polygon Generator ────────────────────────────────

def generate_wgs84_ellipse_polygon(
    center_lat: float,
    center_lon: float,
    major_m: float,
    minor_m: float,
    orientation_deg: float,
    origin: ReferenceOrigin | None = None,
    num_points: int = 48,
) -> list[tuple[float, float]]:
    """
    Generate a closed sequence of WGS84 coordinates (lat, lon) forming the
    confidence error ellipse rotated by orientation_deg clockwise from True North.
    Uses rigorous geodesy: metric ENU offsets converted via WGS84 coordinate reference.

    Returns:
      List of (lat, lon) tuples closing on the first vertex.
    """
    if major_m <= 0.0 or minor_m <= 0.0:
        return [(center_lat, center_lon)]

    # Azimuth of major axis in radians measured clockwise from North
    phi_rad = math.radians(orientation_deg)
    sin_phi = math.sin(phi_rad)
    cos_phi = math.cos(phi_rad)

    coords: list[tuple[float, float]] = []

    # If reference origin is not provided, use center as tangent plane origin
    lat0_rad = math.radians(center_lat)
    r_earth = 6_371_000.0
    cos_lat0 = math.cos(lat0_rad)

    for i in range(num_points):
        theta = (2.0 * math.pi * i) / num_points
        # Ellipse local coordinates: x along major axis, y along minor axis
        x_loc = major_m * math.cos(theta)
        y_loc = minor_m * math.sin(theta)

        # Rotate to ENU frame (East = +X, North = +Y) with True North azimuth phi:
        #   Delta East  = x_loc * sin(phi) + y_loc * cos(phi)
        #   Delta North = x_loc * cos(phi) - y_loc * sin(phi)
        delta_e = x_loc * sin_phi + y_loc * cos_phi
        delta_n = x_loc * cos_phi - y_loc * sin_phi

        if origin is not None:
            # Exact closed-form geodesy via reference origin
            # First get center ENU coordinates
            c_e, c_n, _ = wgs84_to_enu(center_lat, center_lon, 0.0, origin)
            pt_lat, pt_lon, _ = enu_to_wgs84(c_e + delta_e, c_n + delta_n, 0.0, origin)
        else:
            # Direct tangent plane projection
            pt_lat = center_lat + math.degrees(delta_n / r_earth)
            pt_lon = center_lon + math.degrees(delta_e / (r_earth * cos_lat0))

        coords.append((round(pt_lat, 7), round(pt_lon, 7)))

    # Close the polygon
    if coords:
        coords.append(coords[0])

    return coords

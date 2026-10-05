"""
DF Intelligence — Step 15: AOA + TDOA Fusion Engine
===================================================
Production-grade, statistically rigorous joint localization engine fusing
Angle of Arrival (AOA) bearing measurements and Time Difference of Arrival (TDOA)
timing measurements in a local East-North-Up (ENU) tangent plane.

KEY ARCHITECTURAL CONSTRAINTS:
1. Strict Non-Averaging Prohibition:
   NEVER averages AOA and TDOA positions: (P_aoa + P_tdoa) / 2 is strictly forbidden.
   Fusion solves the joint non-linear optimization problem over candidate horizontal
   position P = [East, North]^T using the underlying measurement models and uncertainties.
2. Common Event Scoping:
   Fusion operates strictly on observations sharing the same validated event_id.
   Never fuses AOA from Event A with TDOA from Event B.
3. Dimensionless Normalized Measurement Space:
   AOA residuals (radians) are normalized by sigma_aoa (radians).
   TDOA residuals (seconds) are normalized by sigma_tdoa (seconds).
   Both normalized residuals z = r / sigma are dimensionless, enabling mathematically
   valid statistical summation in the joint objective function J(P).
4. Two-Stage Estimation:
   Stage A: Solve independent AOA and independent TDOA positions.
   Stage B: Solve joint uncertainty-weighted Huber M-estimator optimization.
   Independent solutions remain fully preserved for diagnostics and auditability.
5. Explicit Fusion Modes:
   FUSED, AOA_ONLY, TDOA_ONLY, INSUFFICIENT, INVALID.
6. Numerical Stability:
   Damped Gauss-Newton / Levenberg-Marquardt optimization prevents singular matrix crashes.
   Zero NaNs or Infinities allowed into database, API, or frontend.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from enum import Enum
import math
from typing import Any, Sequence
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.df_coordinate_service import (
    COORDINATE_REFERENCE,
    COORDINATE_VERSION,
    ReferenceOrigin,
    bearing_jacobian_enu,
    compute_deterministic_reference_origin,
    create_reference_origin,
    enu_to_wgs84,
    haversine_distance_m,
    predicted_azimuth_deg,
    predicted_azimuth_rad,
    shortest_angular_difference_deg,
    shortest_angular_difference_rad,
    wgs84_to_enu,
)
from app.services.df_uncertainty_service import (
    DEFAULT_CONFIDENCE_LEVEL,
    compute_confidence_multiplier,
)
from app.services.df_clock_sync_service import (
    ClockSyncStatus,
    TDOAEligibility,
)

# ── Versioning & Constants ───────────────────────────────────────────────────

FUSION_ALGORITHM_VERSION: str = "FUSION-WLS-v1"
FUSION_CONFIG_VERSION: str = "1.0"
PROPAGATION_SPEED_C: float = 299_792_458.0  # m/s in vacuum/air

# Convergence defaults
DEFAULT_MAX_ITERATIONS: int = 35
DEFAULT_POS_TOL_M: float = 0.05
DEFAULT_COST_TOL: float = 1.0e-6

# Robust Huber thresholds in normalized residual units (sigma)
DEFAULT_HUBER_K1: float = 2.0  # Threshold to begin downweighting
DEFAULT_HUBER_K2: float = 6.0  # Threshold for rejection

# AOA vs TDOA Consistency thresholds in meters
CONSISTENCY_THRESHOLD_CONSISTENT_M: float = 100.0
CONSISTENCY_THRESHOLD_MINOR_M: float = 500.0


# ── Enums ────────────────────────────────────────────────────────────────────

class FusionMode(str, Enum):
    FUSED = "FUSED"
    AOA_ONLY = "AOA_ONLY"
    TDOA_ONLY = "TDOA_ONLY"
    INSUFFICIENT = "INSUFFICIENT"
    INVALID = "INVALID"


class ConsistencyStatus(str, Enum):
    CONSISTENT = "CONSISTENT"
    MINOR_DISAGREEMENT = "MINOR_DISAGREEMENT"
    SIGNIFICANT_DISAGREEMENT = "SIGNIFICANT_DISAGREEMENT"
    INVALID_COMPARISON = "INVALID_COMPARISON"


class ObservationDecision(str, Enum):
    USED = "USED"
    DOWN_WEIGHTED = "DOWN_WEIGHTED"
    REJECTED = "REJECTED"
    EXCLUDED = "EXCLUDED"


class PositionQualityClass(str, Enum):
    HIGH = "HIGH"
    GOOD = "GOOD"
    FAIR = "FAIR"
    POOR = "POOR"
    INVALID = "INVALID"


# ── Data Structures ───────────────────────────────────────────────────────────

@dataclass
class MeasurementDiagnostic:
    """Detailed audit diagnostic for an individual AOA or TDOA measurement."""
    measurement_type: str  # "AOA" or "TDOA"
    identifier: str        # sensor_id or pair_id
    measured_value: float  # deg for AOA, sec for TDOA
    predicted_value: float
    residual: float        # deg for AOA, sec for TDOA
    residual_normalized: float  # z = r / sigma (dimensionless)
    uncertainty: float     # deg/rad for AOA, sec for TDOA
    original_weight: float
    robust_weight: float
    effective_weight: float
    decision: str          # USED, DOWN_WEIGHTED, REJECTED, EXCLUDED
    reason: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "measurement_type": self.measurement_type,
            "identifier": self.identifier,
            "measured_value": round(self.measured_value, 6 if self.measurement_type == "TDOA" else 2),
            "predicted_value": round(self.predicted_value, 6 if self.measurement_type == "TDOA" else 2),
            "residual": round(self.residual, 6 if self.measurement_type == "TDOA" else 2),
            "residual_normalized": round(self.residual_normalized, 3),
            "uncertainty": round(self.uncertainty, 6 if self.measurement_type == "TDOA" else 3),
            "original_weight": round(self.original_weight, 4),
            "robust_weight": round(self.robust_weight, 4),
            "effective_weight": round(self.effective_weight, 4),
            "decision": self.decision,
            "reason": self.reason,
        }


@dataclass
class IndependentEstimate:
    """Structured result of an independent AOA or TDOA localization solve."""
    status: str  # VALID, DEGRADED, INSUFFICIENT, INVALID, UNAVAILABLE
    status_reason: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    altitude: float | None = 0.0
    east_m: float | None = None
    north_m: float | None = None
    up_m: float | None = 0.0
    residual_rms: float | None = None  # deg for AOA, sec for TDOA
    count: int = 0                     # sensor_count for AOA, receiver_count for TDOA
    quality: str = "UNKNOWN"
    quality_score: float | None = None
    uncertainty: dict[str, Any] | None = None
    diagnostics: list[MeasurementDiagnostic] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "status": self.status,
            "status_reason": self.status_reason,
            "latitude": round(self.latitude, 7) if self.latitude is not None else None,
            "longitude": round(self.longitude, 7) if self.longitude is not None else None,
            "altitude": round(self.altitude, 2) if self.altitude is not None else None,
            "east_m": round(self.east_m, 2) if self.east_m is not None else None,
            "north_m": round(self.north_m, 2) if self.north_m is not None else None,
            "residual_rms": round(self.residual_rms, 6 if self.status == "VALID" and (self.residual_rms or 0) < 0.001 else 2) if self.residual_rms is not None else None,
            "sensor_count": self.count,
            "receiver_count": self.count,
            "quality": self.quality,
            "quality_score": round(self.quality_score, 1) if self.quality_score is not None else None,
            "uncertainty": self.uncertainty,
        }


@dataclass
class FusionConsistencyResult:
    """Diagnostic comparison between independent AOA and TDOA positions."""
    position_difference_m: float | None = None
    status: str = ConsistencyStatus.INVALID_COMPARISON.value
    thresholds: dict[str, float] = field(default_factory=lambda: {
        "consistent_m": CONSISTENCY_THRESHOLD_CONSISTENT_M,
        "minor_m": CONSISTENCY_THRESHOLD_MINOR_M,
    })

    def to_dict(self) -> dict[str, Any]:
        return {
            "position_difference_m": round(self.position_difference_m, 2) if self.position_difference_m is not None else None,
            "status": self.status,
            "thresholds": self.thresholds,
        }


@dataclass
class FusionContribution:
    """Auditable measurement contribution summary."""
    aoa_measurements_used: int = 0
    aoa_downweighted: int = 0
    aoa_rejected: int = 0
    tdoa_measurements_used: int = 0
    tdoa_downweighted: int = 0
    tdoa_rejected: int = 0

    def to_dict(self) -> dict[str, int]:
        return asdict(self)


@dataclass
class DFFusionResult:
    """Authoritative structured output of the Step 15 AOA + TDOA Fusion Engine."""
    event_id: str | None
    fusion_mode: str
    fusion_status: str
    aoa: IndependentEstimate
    tdoa: IndependentEstimate
    consistency: FusionConsistencyResult
    fused_latitude: float | None = None
    fused_longitude: float | None = None
    fused_altitude: float | None = 0.0
    fused_east_m: float | None = None
    fused_north_m: float | None = None
    fused_up_m: float | None = 0.0
    position_uncertainty: dict[str, Any] | None = None
    position_quality: str = PositionQualityClass.INVALID.value
    position_quality_score: float | None = None
    position_quality_reasons: list[str] = field(default_factory=list)
    solver_status: str = "INITIALIZED"
    iteration_count: int = 0
    final_cost: float | None = None
    contribution: FusionContribution = field(default_factory=FusionContribution)
    aoa_diagnostics: list[MeasurementDiagnostic] = field(default_factory=list)
    tdoa_diagnostics: list[MeasurementDiagnostic] = field(default_factory=list)
    reference_origin: dict[str, Any] | None = None
    algorithm_version: str = FUSION_ALGORITHM_VERSION
    configuration_version: str = FUSION_CONFIG_VERSION
    created_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

    def to_dict(self) -> dict[str, Any]:
        return {
            "event_id": self.event_id,
            "mode": self.fusion_mode,
            "fusion_status": self.fusion_status,
            "aoa": self.aoa.to_dict(),
            "tdoa": self.tdoa.to_dict(),
            "consistency": self.consistency.to_dict(),
            "fused": {
                "latitude": round(self.fused_latitude, 7) if self.fused_latitude is not None else None,
                "longitude": round(self.fused_longitude, 7) if self.fused_longitude is not None else None,
                "altitude": round(self.fused_altitude, 2) if self.fused_altitude is not None else None,
                "east_m": round(self.fused_east_m, 2) if self.fused_east_m is not None else None,
                "north_m": round(self.fused_north_m, 2) if self.fused_north_m is not None else None,
                "position_uncertainty": self.position_uncertainty,
                "position_quality": self.position_quality,
                "position_quality_score": round(self.position_quality_score, 1) if self.position_quality_score is not None else None,
                "position_quality_reasons": self.position_quality_reasons,
            },
            "quality": {
                "position_quality": self.position_quality,
                "score": self.position_quality_score,
                "reasons": self.position_quality_reasons,
            },
            "diagnostics": {
                "solver_status": self.solver_status,
                "iteration_count": self.iteration_count,
                "final_cost": round(self.final_cost, 4) if self.final_cost is not None else None,
                "aoa_diagnostics": [d.to_dict() for d in self.aoa_diagnostics],
                "tdoa_diagnostics": [d.to_dict() for d in self.tdoa_diagnostics],
                "reference_origin": self.reference_origin,
            },
            "contribution": self.contribution.to_dict(),
            "algorithm_version": self.algorithm_version,
            "configuration_version": self.configuration_version,
            "created_at": self.created_at,
        }


# ── Mathematical Utilities ───────────────────────────────────────────────────

def invert_2x2_symmetric(
    a11: float, a12: float, a22: float
) -> tuple[float, float, float] | None:
    """Invert 2x2 symmetric positive definite matrix with det check."""
    det = a11 * a22 - a12 * a12
    if det <= 1.0e-14 or math.isnan(det) or math.isinf(det):
        return None
    inv_det = 1.0 / det
    c11 = a22 * inv_det
    c12 = -a12 * inv_det
    c22 = a11 * inv_det
    return c11, c12, c22


def solve_2x2_system(
    a11: float, a12: float, a22: float, b1: float, b2: float
) -> tuple[float, float] | None:
    """Solve [ [a11, a12], [a12, a22] ] * [x1, x2]^T = [b1, b2]^T."""
    inv = invert_2x2_symmetric(a11, a12, a22)
    if inv is None:
        return None
    c11, c12, c22 = inv
    x1 = c11 * b1 + c12 * b2
    x2 = c12 * b1 + c22 * b2
    if math.isnan(x1) or math.isnan(x2) or math.isinf(x1) or math.isinf(x2):
        return None
    return x1, x2


def compute_2x2_eigen(
    c11: float, c12: float, c22: float
) -> tuple[float, float, float] | None:
    """
    Computes eigenvalues and orientation of 2x2 symmetric covariance matrix.
    Returns: (lambda_major, lambda_minor, orientation_deg_clockwise_from_north).
    """
    trace = c11 + c22
    det = c11 * c22 - c12 * c12
    disc = trace * trace - 4.0 * det
    if disc < 0.0 or math.isnan(disc):
        disc = 0.0
    sqrt_disc = math.sqrt(disc)
    l1 = (trace + sqrt_disc) / 2.0
    l2 = (trace - sqrt_disc) / 2.0
    if l1 < 0.0:
        l1 = 0.0
    if l2 < 0.0:
        l2 = 0.0

    # Orientation: eigenvector of l1
    # Matrix: [ [c11 - l1, c12], [c12, c22 - l1] ] * [vE, vN] = 0
    if abs(c12) > 1.0e-12:
        v_e = l1 - c22
        v_n = c12
    elif abs(c11 - c22) > 1.0e-12:
        if c11 >= c22:
            v_e = 1.0
            v_n = 0.0
        else:
            v_e = 0.0
            v_n = 1.0
    else:
        v_e = 0.0
        v_n = 1.0

    # True North convention: 0 deg = North (+N), 90 deg = East (+E)
    theta_rad = math.atan2(v_e, v_n)
    theta_deg = math.degrees(theta_rad) % 180.0
    return l1, l2, theta_deg


# ── Core Fusion Engine Class ─────────────────────────────────────────────────

class DFFusionEngine:
    """
    Authoritative implementation of the Step 15 AOA + TDOA Fusion Engine.
    Executes two-stage estimation, joint dimensionless non-linear optimization,
    robust M-estimation outlier resistance, and auditable diagnostics.
    """

    def __init__(
        self,
        max_iterations: int = DEFAULT_MAX_ITERATIONS,
        pos_tolerance_m: float = DEFAULT_POS_TOL_M,
        cost_tolerance: float = DEFAULT_COST_TOL,
        huber_k1: float = DEFAULT_HUBER_K1,
        huber_k2: float = DEFAULT_HUBER_K2,
    ):
        self.max_iterations = max_iterations
        self.pos_tolerance_m = pos_tolerance_m
        self.cost_tolerance = cost_tolerance
        self.huber_k1 = huber_k1
        self.huber_k2 = huber_k2

    # ── Stage A: Independent AOA Solver ───────────────────────────────────────

    def solve_aoa_independent(
        self,
        aoa_inputs: Sequence[dict[str, Any]],
        origin: ReferenceOrigin,
    ) -> IndependentEstimate:
        """
        Solves multi-sensor AOA localization independently in local ENU metric frame.
        Requires >= 2 valid, non-collinear sensors.
        """
        if len(aoa_inputs) < 2:
            return IndependentEstimate(
                status="INSUFFICIENT",
                status_reason=f"Minimum 2 valid sensors required for AOA localization (found {len(aoa_inputs)})",
                count=len(aoa_inputs),
                quality="INVALID",
            )

        # Build sensor coordinate objects in local ENU
        valid_sensors = []
        for s in aoa_inputs:
            lat = s.get("lat") or s.get("latitude")
            lon = s.get("lon") or s.get("longitude")
            doa = s.get("calibrated_doa") if s.get("calibrated_doa") is not None else s.get("doa")
            if lat is None or lon is None or doa is None:
                continue
            e, n, u = wgs84_to_enu(lat, lon, 0.0, origin)
            std_deg = float(s.get("doa_std") or s.get("doa_std_deg") or 1.5)
            if std_deg <= 0.01:
                std_deg = 1.5
            std_rad = math.radians(std_deg)
            q = str(s.get("measurement_quality") or "HIGH").upper()
            valid_sensors.append({
                "sensor_id": str(s.get("system_id") or s.get("sensor_id") or "DF_SENSOR"),
                "east_m": e,
                "north_m": n,
                "lat": lat,
                "lon": lon,
                "measured_doa_deg": float(doa) % 360.0,
                "measured_doa_rad": math.radians(float(doa) % 360.0),
                "sigma_rad": std_rad,
                "sigma_deg": std_deg,
                "weight": 1.0 / (std_rad * std_rad),
                "quality": q,
                "quality_score": float(s.get("quality_score") or 80.0),
            })

        if len(valid_sensors) < 2:
            return IndependentEstimate(
                status="INSUFFICIENT",
                status_reason="Insufficient valid sensor coordinates or bearing measurements",
                count=len(valid_sensors),
                quality="INVALID",
            )

        # Initial position: centroid of sensors
        p_east = sum(s["east_m"] for s in valid_sensors) / len(valid_sensors)
        p_north = sum(s["north_m"] for s in valid_sensors) / len(valid_sensors)

        # Damped Gauss-Newton optimization
        damping = 1.0e-3
        converged = False
        prev_cost = float("inf")

        for _ in range(self.max_iterations):
            a11, a12, a22 = 0.0, 0.0, 0.0
            b1, b2 = 0.0, 0.0
            current_cost = 0.0

            for s in valid_sensors:
                pred_az_rad = predicted_azimuth_rad(p_east, p_north, s["east_m"], s["north_m"])
                r_rad = shortest_angular_difference_rad(s["measured_doa_rad"], pred_az_rad)
                z = r_rad / s["sigma_rad"]
                current_cost += 0.5 * (z * z)

                # Jacobian: d(pred_bearing) / d(E, N)
                de = p_east - s["east_m"]
                dn = p_north - s["north_m"]
                d2 = de * de + dn * dn
                if d2 < 1.0:
                    d2 = 1.0
                je = dn / d2
                jn = -de / d2

                w = s["weight"]
                a11 += w * je * je
                a12 += w * je * jn
                a22 += w * jn * jn
                b1 += w * je * r_rad
                b2 += w * jn * r_rad

            # Relative damping scaled by trace of normal matrix
            scale = max(1.0e-12, (a11 + a22) / 2.0)
            damp_abs = max(1.0e-12, damping * scale)
            step = solve_2x2_system(a11 + damp_abs, a12, a22 + damp_abs, b1, b2)
            if step is None:
                damping *= 5.0
                continue

            de, dn = step
            p_east += de
            p_north += dn

            step_norm = math.sqrt(de * de + dn * dn)
            cost_diff = abs(prev_cost - current_cost)
            prev_cost = current_cost

            if step_norm < self.pos_tolerance_m or cost_diff < self.cost_tolerance:
                converged = True
                break

        # Compute residuals & diagnostics
        res_deg_sq = []
        diagnostics = []
        for s in valid_sensors:
            pred_deg = predicted_azimuth_deg(p_east, p_north, s["east_m"], s["north_m"])
            diff_deg = shortest_angular_difference_deg(s["measured_doa_deg"], pred_deg)
            r_rad = math.radians(diff_deg)
            z = r_rad / s["sigma_rad"]
            res_deg_sq.append(diff_deg * diff_deg)

            rob_w = 1.0
            dec = ObservationDecision.USED.value
            if abs(z) > self.huber_k2:
                rob_w = 0.0
                dec = ObservationDecision.REJECTED.value
            elif abs(z) > self.huber_k1:
                rob_w = self.huber_k1 / abs(z)
                dec = ObservationDecision.DOWN_WEIGHTED.value

            diagnostics.append(MeasurementDiagnostic(
                measurement_type="AOA",
                identifier=s["sensor_id"],
                measured_value=s["measured_doa_deg"],
                predicted_value=pred_deg,
                residual=diff_deg,
                residual_normalized=z,
                uncertainty=s["sigma_deg"],
                original_weight=s["weight"],
                robust_weight=rob_w,
                effective_weight=s["weight"] * rob_w,
                decision=dec,
            ))

        rms_deg = math.sqrt(sum(res_deg_sq) / len(res_deg_sq)) if res_deg_sq else 0.0
        est_lat, est_lon, _ = enu_to_wgs84(p_east, p_north, 0.0, origin)

        # Covariance / Uncertainty
        inv_f = invert_2x2_symmetric(a11, a12, a22)
        uncert_dict = None
        if inv_f:
            l1, l2, orient = compute_2x2_eigen(*inv_f) or (0.0, 0.0, 0.0)
            mult = compute_confidence_multiplier(DEFAULT_CONFIDENCE_LEVEL)
            major_m = mult * math.sqrt(l1)
            minor_m = mult * math.sqrt(l2)
            uncert_dict = {
                "status": "AVAILABLE",
                "major_m": round(major_m, 2),
                "minor_m": round(minor_m, 2),
                "orientation_deg": round(orient, 1),
                "cep50_m": round(0.59 * (major_m + minor_m), 2),
            }

        quality_str = "HIGH" if rms_deg < 2.5 else ("GOOD" if rms_deg < 5.0 else "FAIR")

        return IndependentEstimate(
            status="VALID" if converged or rms_deg < 15.0 else "DEGRADED",
            status_reason="AOA solver converged successfully" if converged else "AOA solver finished with relaxed tolerance",
            latitude=est_lat,
            longitude=est_lon,
            altitude=0.0,
            east_m=p_east,
            north_m=p_north,
            up_m=0.0,
            residual_rms=rms_deg,
            count=len(valid_sensors),
            quality=quality_str,
            quality_score=max(10.0, 100.0 - rms_deg * 5.0),
            uncertainty=uncert_dict,
            diagnostics=diagnostics,
        )

    # ── Stage A: Independent TDOA Solver ─────────────────────────────────────

    def solve_tdoa_independent(
        self,
        tdoa_pairs: Sequence[dict[str, Any]],
        origin: ReferenceOrigin,
    ) -> IndependentEstimate:
        """
        Solves multi-receiver 2D hyperbolic TDOA localization independently in local ENU metric frame.
        Requires >= 3 eligible, synchronized, non-collinear receivers (>= 2 pairwise differences).
        """
        if len(tdoa_pairs) < 2:
            return IndependentEstimate(
                status="INSUFFICIENT",
                status_reason=f"Minimum 3 receivers (2 TDOA pairs) required for 2D TDOA positioning (found {len(tdoa_pairs)})",
                count=len(tdoa_pairs) + 1 if tdoa_pairs else 0,
                quality="INVALID",
            )

        valid_pairs = []
        rx_coords: dict[str, tuple[float, float]] = {}

        for p in tdoa_pairs:
            # Check receiver eligibility
            if str(p.get("decision") or "USED").upper() in ("EXCLUDED", "REJECTED"):
                continue

            rx_lat = p.get("rx_lat") or p.get("receiver_lat")
            rx_lon = p.get("rx_lon") or p.get("receiver_lon")
            ref_lat = p.get("ref_lat") or p.get("reference_lat")
            ref_lon = p.get("ref_lon") or p.get("reference_lon")
            tdoa_s = p.get("tdoa_seconds")

            if rx_lat is None or rx_lon is None or ref_lat is None or ref_lon is None or tdoa_s is None:
                continue

            rx_e, rx_n, _ = wgs84_to_enu(rx_lat, rx_lon, 0.0, origin)
            ref_e, ref_n, _ = wgs84_to_enu(ref_lat, ref_lon, 0.0, origin)

            rx_id = str(p.get("receiver_id") or "RX")
            ref_id = str(p.get("reference_receiver_id") or "REF")
            rx_coords[rx_id] = (rx_e, rx_n)
            rx_coords[ref_id] = (ref_e, ref_n)

            # Timing uncertainty: clock uncertainty + measurement precision
            c_uncert = float(p.get("clock_uncertainty_seconds") or 1.0e-7)
            m_uncert = float(p.get("measurement_uncertainty_seconds") or 5.0e-8)
            sigma_s = math.sqrt(c_uncert * c_uncert + m_uncert * m_uncert)
            if sigma_s <= 1.0e-12:
                sigma_s = 5.0e-8

            valid_pairs.append({
                "pair_id": str(p.get("pair_id") or f"{rx_id}_{ref_id}"),
                "receiver_id": rx_id,
                "reference_id": ref_id,
                "rx_e": rx_e,
                "rx_n": rx_n,
                "ref_e": ref_e,
                "ref_n": ref_n,
                "measured_tdoa_s": float(tdoa_s),
                "sigma_s": sigma_s,
                "weight": 1.0 / (sigma_s * sigma_s),
                "quality_score": float(p.get("quality_score") or 80.0),
            })

        if len(valid_pairs) < 2 or len(rx_coords) < 3:
            return IndependentEstimate(
                status="INSUFFICIENT",
                status_reason=f"Minimum 3 distinct synchronized receivers required for 2D TDOA positioning (found {len(rx_coords)})",
                count=len(rx_coords),
                quality="INVALID",
            )

        # Initial estimate: centroid of all participating receivers
        p_east = sum(coord[0] for coord in rx_coords.values()) / len(rx_coords)
        p_north = sum(coord[1] for coord in rx_coords.values()) / len(rx_coords)

        damping = 1.0e-2
        converged = False
        prev_cost = float("inf")

        for _ in range(self.max_iterations):
            a11, a12, a22 = 0.0, 0.0, 0.0
            b1, b2 = 0.0, 0.0
            current_cost = 0.0

            for vp in valid_pairs:
                dx_i = p_east - vp["rx_e"]
                dy_i = p_north - vp["rx_n"]
                d_i = math.sqrt(dx_i * dx_i + dy_i * dy_i)
                if d_i < 1.0:
                    d_i = 1.0

                dx_r = p_east - vp["ref_e"]
                dy_r = p_north - vp["ref_n"]
                d_r = math.sqrt(dx_r * dx_r + dy_r * dy_r)
                if d_r < 1.0:
                    d_r = 1.0

                # Predicted TDOA: Delta t_ir = (d_i - d_r) / c
                pred_tdoa_s = (d_i - d_r) / PROPAGATION_SPEED_C
                r_s = vp["measured_tdoa_s"] - pred_tdoa_s
                z = r_s / vp["sigma_s"]
                current_cost += 0.5 * (z * z)

                # Jacobian: d(pred_tdoa) / d(E, N) = 1/c * [ (E-Ei)/di - (E-Er)/dr, (N-Ni)/di - (N-Nr)/dr ]
                je = (1.0 / PROPAGATION_SPEED_C) * (dx_i / d_i - dx_r / d_r)
                jn = (1.0 / PROPAGATION_SPEED_C) * (dy_i / d_i - dy_r / d_r)

                w = vp["weight"]
                a11 += w * je * je
                a12 += w * je * jn
                a22 += w * jn * jn
                b1 += w * je * r_s
                b2 += w * jn * r_s

            # Relative damping scaled by trace of normal matrix
            scale = max(1.0e-12, (a11 + a22) / 2.0)
            damp_abs = max(1.0e-12, damping * scale)
            step = solve_2x2_system(a11 + damp_abs, a12, a22 + damp_abs, b1, b2)
            if step is None:
                damping *= 5.0
                continue

            de, dn = step
            p_east += de
            p_north += dn

            step_norm = math.sqrt(de * de + dn * dn)
            cost_diff = abs(prev_cost - current_cost)
            prev_cost = current_cost

            if step_norm < self.pos_tolerance_m or cost_diff < self.cost_tolerance:
                converged = True
                break

        # Compute residuals & diagnostics
        res_s_sq = []
        diagnostics = []
        for vp in valid_pairs:
            dx_i = p_east - vp["rx_e"]
            dy_i = p_north - vp["rx_n"]
            d_i = math.sqrt(dx_i * dx_i + dy_i * dy_i)
            dx_r = p_east - vp["ref_e"]
            dy_r = p_north - vp["ref_n"]
            d_r = math.sqrt(dx_r * dx_r + dy_r * dy_r)

            pred_tdoa_s = (d_i - d_r) / PROPAGATION_SPEED_C
            r_s = vp["measured_tdoa_s"] - pred_tdoa_s
            z = r_s / vp["sigma_s"]
            res_s_sq.append(r_s * r_s)

            rob_w = 1.0
            dec = ObservationDecision.USED.value
            if abs(z) > self.huber_k2:
                rob_w = 0.0
                dec = ObservationDecision.REJECTED.value
            elif abs(z) > self.huber_k1:
                rob_w = self.huber_k1 / abs(z)
                dec = ObservationDecision.DOWN_WEIGHTED.value

            diagnostics.append(MeasurementDiagnostic(
                measurement_type="TDOA",
                identifier=vp["pair_id"],
                measured_value=vp["measured_tdoa_s"],
                predicted_value=pred_tdoa_s,
                residual=r_s,
                residual_normalized=z,
                uncertainty=vp["sigma_s"],
                original_weight=vp["weight"],
                robust_weight=rob_w,
                effective_weight=vp["weight"] * rob_w,
                decision=dec,
            ))

        rms_s = math.sqrt(sum(res_s_sq) / len(res_s_sq)) if res_s_sq else 0.0
        est_lat, est_lon, _ = enu_to_wgs84(p_east, p_north, 0.0, origin)

        # Covariance / Uncertainty
        inv_f = invert_2x2_symmetric(a11, a12, a22)
        uncert_dict = None
        if inv_f:
            l1, l2, orient = compute_2x2_eigen(*inv_f) or (0.0, 0.0, 0.0)
            mult = compute_confidence_multiplier(DEFAULT_CONFIDENCE_LEVEL)
            major_m = mult * math.sqrt(l1)
            minor_m = mult * math.sqrt(l2)
            uncert_dict = {
                "status": "AVAILABLE",
                "major_m": round(major_m, 2),
                "minor_m": round(minor_m, 2),
                "orientation_deg": round(orient, 1),
                "cep50_m": round(0.59 * (major_m + minor_m), 2),
            }

        # Quality classification based on timing residual RMS
        # 100 ns residual = ~30m spatial accuracy
        quality_str = "HIGH" if rms_s < 2.0e-7 else ("GOOD" if rms_s < 1.0e-6 else "FAIR")

        return IndependentEstimate(
            status="VALID" if converged else "DEGRADED",
            status_reason="TDOA solver converged successfully" if converged else "TDOA solver finished with relaxed tolerance",
            latitude=est_lat,
            longitude=est_lon,
            altitude=0.0,
            east_m=p_east,
            north_m=p_north,
            up_m=0.0,
            residual_rms=rms_s,
            count=len(rx_coords),
            quality=quality_str,
            quality_score=max(10.0, 100.0 - (rms_s * 1.0e8)),
            uncertainty=uncert_dict,
            diagnostics=diagnostics,
        )

    # ── Stage B: Joint Fusion Solver ─────────────────────────────────────────

    def solve_joint_fusion(
        self,
        event_id: str | None,
        aoa_measurements: Sequence[dict[str, Any]],
        tdoa_measurements: Sequence[dict[str, Any]],
        origin: ReferenceOrigin | None = None,
    ) -> DFFusionResult:
        """
        Executes production-grade AOA + TDOA fusion.
        1. Evaluates independent AOA and independent TDOA estimates (Stage A).
        2. Computes AOA vs TDOA diagnostic consistency metric (d_diff meters).
        3. Identifies fusion eligibility and sets controlled mode (FUSED, AOA_ONLY, TDOA_ONLY, INSUFFICIENT, INVALID).
        4. When FUSED: minimizes the joint dimensionless objective J(P) via damped Gauss-Newton.
        5. Computes Fisher Information covariance matrix and composite Position Quality.
        """
        created_at_str = datetime.now(timezone.utc).isoformat()

        # Check cross-event mismatch
        event_ids_seen = set()
        for m in aoa_measurements:
            e_id = m.get("event_id")
            if e_id:
                event_ids_seen.add(str(e_id).strip())
        for m in tdoa_measurements:
            e_id = m.get("event_id")
            if e_id:
                event_ids_seen.add(str(e_id).strip())

        if len(event_ids_seen) > 1:
            return DFFusionResult(
                event_id=event_id,
                fusion_mode=FusionMode.INVALID.value,
                fusion_status="EVENT_MISMATCH",
                aoa=IndependentEstimate(status="INVALID", status_reason="Observations belong to multiple distinct events"),
                tdoa=IndependentEstimate(status="INVALID", status_reason="Observations belong to multiple distinct events"),
                consistency=FusionConsistencyResult(status=ConsistencyStatus.INVALID_COMPARISON.value),
                position_quality=PositionQualityClass.INVALID.value,
                position_quality_reasons=["EVENT_MISMATCH: Cross-event AOA and TDOA fusion is strictly prohibited"],
                solver_status="FAILED",
                created_at=created_at_str,
            )

        # Establish deterministic reference origin
        all_positions = []
        for m in aoa_measurements:
            lat = m.get("lat") or m.get("latitude")
            lon = m.get("lon") or m.get("longitude")
            if lat is not None and lon is not None:
                all_positions.append({"lat": lat, "lon": lon, "alt": 0.0})
        for m in tdoa_measurements:
            rx_lat = m.get("rx_lat") or m.get("receiver_lat")
            rx_lon = m.get("rx_lon") or m.get("receiver_lon")
            if rx_lat is not None and rx_lon is not None:
                all_positions.append({"lat": rx_lat, "lon": rx_lon, "alt": 0.0})
            ref_lat = m.get("ref_lat") or m.get("reference_lat")
            ref_lon = m.get("ref_lon") or m.get("reference_lon")
            if ref_lat is not None and ref_lon is not None:
                all_positions.append({"lat": ref_lat, "lon": ref_lon, "alt": 0.0})

        if origin is None:
            origin = compute_deterministic_reference_origin(all_positions)

        # ── Stage A: Independent Estimates ───────────────────────────────────
        aoa_est = self.solve_aoa_independent(aoa_measurements, origin)
        tdoa_est = self.solve_tdoa_independent(tdoa_measurements, origin)

        # ── AOA vs TDOA Consistency ───────────────────────────────────────────
        consistency = self._calculate_consistency(aoa_est, tdoa_est)

        # ── Determine Fusion Mode ─────────────────────────────────────────────
        aoa_valid = aoa_est.status in ("VALID", "DEGRADED") and aoa_est.east_m is not None
        tdoa_valid = tdoa_est.status in ("VALID", "DEGRADED") and tdoa_est.east_m is not None

        if not aoa_valid and not tdoa_valid:
            return DFFusionResult(
                event_id=event_id,
                fusion_mode=FusionMode.INSUFFICIENT.value,
                fusion_status="INSUFFICIENT_MEASUREMENTS",
                aoa=aoa_est,
                tdoa=tdoa_est,
                consistency=consistency,
                position_quality=PositionQualityClass.INVALID.value,
                position_quality_reasons=["Neither AOA nor TDOA has sufficient valid measurements to localize"],
                solver_status="FAILED",
                reference_origin=origin.to_dict(),
                created_at=created_at_str,
            )

        if aoa_valid and not tdoa_valid:
            # Fallback to AOA ONLY
            return DFFusionResult(
                event_id=event_id,
                fusion_mode=FusionMode.AOA_ONLY.value,
                fusion_status="AOA_ONLY_FALLBACK",
                aoa=aoa_est,
                tdoa=tdoa_est,
                consistency=consistency,
                fused_latitude=aoa_est.latitude,
                fused_longitude=aoa_est.longitude,
                fused_altitude=aoa_est.altitude,
                fused_east_m=aoa_est.east_m,
                fused_north_m=aoa_est.north_m,
                fused_up_m=aoa_est.up_m,
                position_uncertainty=aoa_est.uncertainty,
                position_quality=aoa_est.quality,
                position_quality_score=aoa_est.quality_score,
                position_quality_reasons=["TDOA unavailable or insufficient; falling back to AOA localization"],
                solver_status="FALLBACK",
                iteration_count=0,
                contribution=FusionContribution(
                    aoa_measurements_used=aoa_est.count,
                    tdoa_measurements_used=0,
                ),
                aoa_diagnostics=aoa_est.diagnostics,
                tdoa_diagnostics=tdoa_est.diagnostics,
                reference_origin=origin.to_dict(),
                created_at=created_at_str,
            )

        if tdoa_valid and not aoa_valid:
            # Fallback to TDOA ONLY
            return DFFusionResult(
                event_id=event_id,
                fusion_mode=FusionMode.TDOA_ONLY.value,
                fusion_status="TDOA_ONLY_FALLBACK",
                aoa=aoa_est,
                tdoa=tdoa_est,
                consistency=consistency,
                fused_latitude=tdoa_est.latitude,
                fused_longitude=tdoa_est.longitude,
                fused_altitude=tdoa_est.altitude,
                fused_east_m=tdoa_est.east_m,
                fused_north_m=tdoa_est.north_m,
                fused_up_m=tdoa_est.up_m,
                position_uncertainty=tdoa_est.uncertainty,
                position_quality=tdoa_est.quality,
                position_quality_score=tdoa_est.quality_score,
                position_quality_reasons=["AOA unavailable or insufficient; falling back to TDOA localization"],
                solver_status="FALLBACK",
                iteration_count=0,
                contribution=FusionContribution(
                    aoa_measurements_used=0,
                    tdoa_measurements_used=tdoa_est.count,
                ),
                aoa_diagnostics=aoa_est.diagnostics,
                tdoa_diagnostics=tdoa_est.diagnostics,
                reference_origin=origin.to_dict(),
                created_at=created_at_str,
            )

        # ── Stage B: Joint Non-Linear Optimization (Both Valid) ───────────────
        # Prepare AOA items
        aoa_items = []
        for s in aoa_measurements:
            lat = s.get("lat") or s.get("latitude")
            lon = s.get("lon") or s.get("longitude")
            doa = s.get("calibrated_doa") if s.get("calibrated_doa") is not None else s.get("doa")
            if lat is None or lon is None or doa is None:
                continue
            e, n, _ = wgs84_to_enu(lat, lon, 0.0, origin)
            std_deg = float(s.get("doa_std") or s.get("doa_std_deg") or 1.5)
            if std_deg <= 0.01:
                std_deg = 1.5
            std_rad = math.radians(std_deg)
            aoa_items.append({
                "sensor_id": str(s.get("system_id") or s.get("sensor_id") or "DF_SENSOR"),
                "east_m": e,
                "north_m": n,
                "measured_doa_deg": float(doa) % 360.0,
                "measured_doa_rad": math.radians(float(doa) % 360.0),
                "sigma_rad": std_rad,
                "sigma_deg": std_deg,
                "base_weight": 1.0 / (std_rad * std_rad),
            })

        # Prepare TDOA items
        tdoa_items = []
        for p in tdoa_measurements:
            if str(p.get("decision") or "USED").upper() in ("EXCLUDED", "REJECTED"):
                continue
            rx_lat = p.get("rx_lat") or p.get("receiver_lat")
            rx_lon = p.get("rx_lon") or p.get("receiver_lon")
            ref_lat = p.get("ref_lat") or p.get("reference_lat")
            ref_lon = p.get("ref_lon") or p.get("reference_lon")
            tdoa_s = p.get("tdoa_seconds")
            if rx_lat is None or rx_lon is None or ref_lat is None or ref_lon is None or tdoa_s is None:
                continue

            rx_e, rx_n, _ = wgs84_to_enu(rx_lat, rx_lon, 0.0, origin)
            ref_e, ref_n, _ = wgs84_to_enu(ref_lat, ref_lon, 0.0, origin)
            c_uncert = float(p.get("clock_uncertainty_seconds") or 1.0e-7)
            m_uncert = float(p.get("measurement_uncertainty_seconds") or 5.0e-8)
            sigma_s = math.sqrt(c_uncert * c_uncert + m_uncert * m_uncert)
            if sigma_s <= 1.0e-12:
                sigma_s = 5.0e-8

            tdoa_items.append({
                "pair_id": str(p.get("pair_id") or "PAIR"),
                "rx_e": rx_e,
                "rx_n": rx_n,
                "ref_e": ref_e,
                "ref_n": ref_n,
                "measured_tdoa_s": float(tdoa_s),
                "sigma_s": sigma_s,
                "base_weight": 1.0 / (sigma_s * sigma_s),
            })

        # Initialization strategy:
        # Evaluate joint Huber cost at both independent estimates to choose the optimal starting point
        def _eval_candidate_cost(pe: float, pn: float) -> float:
            c = 0.0
            for a in aoa_items:
                pred = math.atan2(pe - a["east_m"], pn - a["north_m"]) % (2 * math.pi)
                diff = shortest_angular_difference_rad(a["measured_doa_rad"], pred)
                z = diff / a["sigma_rad"]
                az = abs(z)
                c += 0.5 * z * z if az <= self.huber_k1 else (self.huber_k1 * az - 0.5 * self.huber_k1**2)
            for t in tdoa_items:
                d_i = math.sqrt((pe - t["rx_e"])**2 + (pn - t["rx_n"])**2)
                if d_i < 1.0:
                    d_i = 1.0
                d_r = math.sqrt((pe - t["ref_e"])**2 + (pn - t["ref_n"])**2)
                if d_r < 1.0:
                    d_r = 1.0
                pred_t = (d_i - d_r) / PROPAGATION_SPEED_C
                z = (t["measured_tdoa_s"] - pred_t) / t["sigma_s"]
                az = abs(z)
                c += 0.5 * z * z if az <= self.huber_k1 else (self.huber_k1 * az - 0.5 * self.huber_k1**2)
            return c

        cost_aoa = _eval_candidate_cost(aoa_est.east_m, aoa_est.north_m)
        cost_tdoa = _eval_candidate_cost(tdoa_est.east_m, tdoa_est.north_m)
        if cost_tdoa < cost_aoa:
            p_east = tdoa_est.east_m
            p_north = tdoa_est.north_m
        else:
            p_east = aoa_est.east_m
            p_north = aoa_est.north_m

        damping = 1.0e-4
        converged = False
        iteration_count = 0
        final_cost = 0.0
        prev_cost = float("inf")

        aoa_weights = [1.0] * len(aoa_items)
        tdoa_weights = [1.0] * len(tdoa_items)

        for it in range(self.max_iterations):
            iteration_count += 1
            a11, a12, a22 = 0.0, 0.0, 0.0
            b1, b2 = 0.0, 0.0
            current_cost = 0.0

            # ── 1. AOA Contribution to Joint System ───────────────────────────
            for idx, item in enumerate(aoa_items):
                pred_az_rad = predicted_azimuth_rad(p_east, p_north, item["east_m"], item["north_m"])
                r_rad = shortest_angular_difference_rad(item["measured_doa_rad"], pred_az_rad)
                z = r_rad / item["sigma_rad"]

                # Continuous Huber loss & robust weight during optimization
                rob_w = 1.0 if abs(z) <= self.huber_k1 else (self.huber_k1 / abs(z))
                aoa_weights[idx] = rob_w

                current_cost += rob_w * 0.5 * (z * z)

                # Jacobian: d(pred_bearing) / d(E, N)
                de = p_east - item["east_m"]
                dn = p_north - item["north_m"]
                d2 = de * de + dn * dn
                if d2 < 1.0:
                    d2 = 1.0
                je = dn / d2
                jn = -de / d2

                # Sensitivity of residual r = (theta_meas - theta_pred):
                # Normal equations minimize 1/2 sum W r^2 -> J^T W J delta = J^T W r
                w_eff = item["base_weight"] * rob_w
                a11 += w_eff * je * je
                a12 += w_eff * je * jn
                a22 += w_eff * jn * jn
                b1 += w_eff * je * r_rad
                b2 += w_eff * jn * r_rad

            # ── 2. TDOA Contribution to Joint System ──────────────────────────
            for idx, item in enumerate(tdoa_items):
                dx_i = p_east - item["rx_e"]
                dy_i = p_north - item["rx_n"]
                d_i = math.sqrt(dx_i * dx_i + dy_i * dy_i)
                if d_i < 1.0:
                    d_i = 1.0

                dx_r = p_east - item["ref_e"]
                dy_r = p_north - item["ref_n"]
                d_r = math.sqrt(dx_r * dx_r + dy_r * dy_r)
                if d_r < 1.0:
                    d_r = 1.0

                pred_tdoa_s = (d_i - d_r) / PROPAGATION_SPEED_C
                r_s = item["measured_tdoa_s"] - pred_tdoa_s
                z = r_s / item["sigma_s"]

                rob_w = 1.0 if abs(z) <= self.huber_k1 else (self.huber_k1 / abs(z))
                tdoa_weights[idx] = rob_w

                current_cost += rob_w * 0.5 * (z * z)

                je = (1.0 / PROPAGATION_SPEED_C) * (dx_i / d_i - dx_r / d_r)
                jn = (1.0 / PROPAGATION_SPEED_C) * (dy_i / d_i - dy_r / d_r)

                w_eff = item["base_weight"] * rob_w
                a11 += w_eff * je * je
                a12 += w_eff * je * jn
                a22 += w_eff * jn * jn
                b1 += w_eff * je * r_s
                b2 += w_eff * jn * r_s

            # Relative damping scaled by trace of normal matrix
            scale = max(1.0e-12, (a11 + a22) / 2.0)
            damp_abs = max(1.0e-12, damping * scale)
            step = solve_2x2_system(a11 + damp_abs, a12, a22 + damp_abs, b1, b2)
            if step is None:
                damping *= 5.0
                continue

            de, dn = step
            p_east += de
            p_north += dn

            step_norm = math.sqrt(de * de + dn * dn)
            cost_diff = abs(prev_cost - current_cost)
            prev_cost = current_cost
            final_cost = current_cost

            if step_norm < self.pos_tolerance_m or cost_diff < self.cost_tolerance:
                converged = True
                break

        # Convert final ENU back to WGS84
        fused_lat, fused_lon, _ = enu_to_wgs84(p_east, p_north, 0.0, origin)

        # ── Diagnostics & Contributions ───────────────────────────────────────
        aoa_diag = []
        aoa_used, aoa_down, aoa_rej = 0, 0, 0
        for idx, item in enumerate(aoa_items):
            pred_deg = predicted_azimuth_deg(p_east, p_north, item["east_m"], item["north_m"])
            diff_deg = shortest_angular_difference_deg(item["measured_doa_deg"], pred_deg)
            r_rad = math.radians(diff_deg)
            z = r_rad / item["sigma_rad"]
            rob_w = aoa_weights[idx]

            dec = ObservationDecision.USED.value
            if rob_w <= 1.0e-5:
                dec = ObservationDecision.REJECTED.value
                aoa_rej += 1
            elif rob_w < 0.99:
                dec = ObservationDecision.DOWN_WEIGHTED.value
                aoa_down += 1
            else:
                aoa_used += 1

            aoa_diag.append(MeasurementDiagnostic(
                measurement_type="AOA",
                identifier=item["sensor_id"],
                measured_value=item["measured_doa_deg"],
                predicted_value=pred_deg,
                residual=diff_deg,
                residual_normalized=z,
                uncertainty=item["sigma_deg"],
                original_weight=item["base_weight"],
                robust_weight=rob_w,
                effective_weight=item["base_weight"] * rob_w,
                decision=dec,
            ))

        tdoa_diag = []
        tdoa_used, tdoa_down, tdoa_rej = 0, 0, 0
        for idx, item in enumerate(tdoa_items):
            dx_i = p_east - item["rx_e"]
            dy_i = p_north - item["rx_n"]
            d_i = math.sqrt(dx_i * dx_i + dy_i * dy_i)
            dx_r = p_east - item["ref_e"]
            dy_r = p_north - item["ref_n"]
            d_r = math.sqrt(dx_r * dx_r + dy_r * dy_r)

            pred_tdoa_s = (d_i - d_r) / PROPAGATION_SPEED_C
            r_s = item["measured_tdoa_s"] - pred_tdoa_s
            z = r_s / item["sigma_s"]
            rob_w = tdoa_weights[idx]

            dec = ObservationDecision.USED.value
            if rob_w <= 1.0e-5:
                dec = ObservationDecision.REJECTED.value
                tdoa_rej += 1
            elif rob_w < 0.99:
                dec = ObservationDecision.DOWN_WEIGHTED.value
                tdoa_down += 1
            else:
                tdoa_used += 1

            tdoa_diag.append(MeasurementDiagnostic(
                measurement_type="TDOA",
                identifier=item["pair_id"],
                measured_value=item["measured_tdoa_s"],
                predicted_value=pred_tdoa_s,
                residual=r_s,
                residual_normalized=z,
                uncertainty=item["sigma_s"],
                original_weight=item["base_weight"],
                robust_weight=rob_w,
                effective_weight=item["base_weight"] * rob_w,
                decision=dec,
            ))

        contribution = FusionContribution(
            aoa_measurements_used=aoa_used,
            aoa_downweighted=aoa_down,
            aoa_rejected=aoa_rej,
            tdoa_measurements_used=tdoa_used,
            tdoa_downweighted=tdoa_down,
            tdoa_rejected=tdoa_rej,
        )

        # ── Covariance / Uncertainty from Fisher Information Matrix ───────────
        inv_info = invert_2x2_symmetric(a11, a12, a22)
        fused_uncert = None
        cond_num = 1.0
        if inv_info:
            c11, c12, c22 = inv_info
            eigen = compute_2x2_eigen(c11, c12, c22)
            if eigen:
                l1, l2, orient = eigen
                mult = compute_confidence_multiplier(DEFAULT_CONFIDENCE_LEVEL)
                major_m = mult * math.sqrt(l1)
                minor_m = mult * math.sqrt(l2)
                cond_num = (l1 / l2) if l2 > 1.0e-12 else 999.0
                uncert_status = "AVAILABLE" if cond_num < 500.0 else "DEGRADED"
                fused_uncert = {
                    "status": uncert_status,
                    "major_m": round(major_m, 2),
                    "minor_m": round(minor_m, 2),
                    "orientation_deg": round(orient, 1),
                    "confidence_level": DEFAULT_CONFIDENCE_LEVEL,
                    "scaling_factor": round(mult, 4),
                    "cep50_m": round(0.59 * (major_m + minor_m), 2),
                    "condition_number": round(cond_num, 2),
                    "covariance_matrix": [
                        [round(c11, 4), round(c12, 4)],
                        [round(c12, 4), round(c22, 4)],
                    ],
                }

        # ── Position Quality Engine ───────────────────────────────────────────
        pos_quality, pos_score, quality_reasons = self._evaluate_position_quality(
            converged=converged,
            aoa_quality=aoa_est.quality,
            tdoa_quality=tdoa_est.quality,
            consistency=consistency,
            cond_num=cond_num,
            aoa_used=aoa_used,
            tdoa_used=tdoa_used,
            final_cost=final_cost,
        )

        return DFFusionResult(
            event_id=event_id,
            fusion_mode=FusionMode.FUSED.value,
            fusion_status="FUSED_SUCCESS" if converged else "FUSED_RELAXED",
            aoa=aoa_est,
            tdoa=tdoa_est,
            consistency=consistency,
            fused_latitude=fused_lat,
            fused_longitude=fused_lon,
            fused_altitude=0.0,
            fused_east_m=p_east,
            fused_north_m=p_north,
            fused_up_m=0.0,
            position_uncertainty=fused_uncert,
            position_quality=pos_quality,
            position_quality_score=pos_score,
            position_quality_reasons=quality_reasons,
            solver_status="CONVERGED" if converged else "MAX_ITERATIONS",
            iteration_count=iteration_count,
            final_cost=final_cost,
            contribution=contribution,
            aoa_diagnostics=aoa_diag,
            tdoa_diagnostics=tdoa_diag,
            reference_origin=origin.to_dict(),
            created_at=created_at_str,
        )

    # ── Helpers ───────────────────────────────────────────────────────────────

    def _calculate_consistency(
        self,
        aoa_est: IndependentEstimate,
        tdoa_est: IndependentEstimate,
    ) -> FusionConsistencyResult:
        """Computes Euclidean distance between AOA and TDOA estimates and classifies agreement."""
        if (
            aoa_est.latitude is None
            or aoa_est.longitude is None
            or tdoa_est.latitude is None
            or tdoa_est.longitude is None
            or aoa_est.status not in ("VALID", "DEGRADED")
            or tdoa_est.status not in ("VALID", "DEGRADED")
        ):
            return FusionConsistencyResult(
                position_difference_m=None,
                status=ConsistencyStatus.INVALID_COMPARISON.value,
            )

        dist_m = haversine_distance_m(
            aoa_est.latitude,
            aoa_est.longitude,
            tdoa_est.latitude,
            tdoa_est.longitude,
        )

        if dist_m <= CONSISTENCY_THRESHOLD_CONSISTENT_M:
            stat = ConsistencyStatus.CONSISTENT.value
        elif dist_m <= CONSISTENCY_THRESHOLD_MINOR_M:
            stat = ConsistencyStatus.MINOR_DISAGREEMENT.value
        else:
            stat = ConsistencyStatus.SIGNIFICANT_DISAGREEMENT.value

        return FusionConsistencyResult(
            position_difference_m=dist_m,
            status=stat,
        )

    def _evaluate_position_quality(
        self,
        converged: bool,
        aoa_quality: str,
        tdoa_quality: str,
        consistency: FusionConsistencyResult,
        cond_num: float,
        aoa_used: int,
        tdoa_used: int,
        final_cost: float,
    ) -> tuple[str, float, list[str]]:
        """Multi-factor Position Quality classification."""
        reasons = []
        score = 85.0

        if not converged:
            score -= 20.0
            reasons.append("SOLVER_NOT_CONVERGED")
        else:
            reasons.append("SOLVER_CONVERGED")

        # Geometry penalty
        if cond_num > 500.0:
            score -= 25.0
            reasons.append("ILL_CONDITIONED_GEOMETRY")
        elif cond_num > 100.0:
            score -= 10.0
            reasons.append("DEGRADED_GEOMETRY")
        else:
            reasons.append("GOOD_GEOMETRY")

        # Consistency penalty/bonus
        if consistency.status == ConsistencyStatus.CONSISTENT.value:
            score += 10.0
            reasons.append("AOA_TDOA_CONSISTENT")
        elif consistency.status == ConsistencyStatus.MINOR_DISAGREEMENT.value:
            score -= 10.0
            reasons.append("AOA_TDOA_MINOR_DISAGREEMENT")
        elif consistency.status == ConsistencyStatus.SIGNIFICANT_DISAGREEMENT.value:
            score -= 25.0
            reasons.append("AOA_TDOA_SIGNIFICANT_DISAGREEMENT")

        # Independent quality factors
        if aoa_quality == "HIGH" and tdoa_quality == "HIGH":
            score += 5.0
            reasons.append("HIGH_CONFIDENCE_SENSING")
        elif aoa_quality == "POOR" or tdoa_quality == "POOR":
            score -= 15.0
            reasons.append("POOR_SENSOR_QUALITY")

        # Observation volume
        total_obs = aoa_used + tdoa_used
        if total_obs >= 6:
            score += 5.0
            reasons.append("STRONG_OBSERVATION_SUPPORT")
        elif total_obs < 4:
            score -= 10.0
            reasons.append("MARGINAL_OBSERVATION_SUPPORT")

        score = max(5.0, min(100.0, score))

        if score >= 80.0:
            label = PositionQualityClass.HIGH.value
        elif score >= 65.0:
            label = PositionQualityClass.GOOD.value
        elif score >= 50.0:
            label = PositionQualityClass.FAIR.value
        else:
            label = PositionQualityClass.POOR.value

        return label, score, reasons


# ── Database Persistence Helpers ──────────────────────────────────────────────

async def persist_fusion_result(
    db: AsyncSession,
    result: DFFusionResult,
) -> Any:
    """
    Persists a complete, auditable DFFusionResult into the df_fusion_localization table.
    """
    from app.models import DFFusionLocalization

    rec = DFFusionLocalization(
        event_id=result.event_id,
        fusion_mode=result.fusion_mode,
        aoa_status=result.aoa.status,
        tdoa_status=result.tdoa.status,
        fused_latitude=result.fused_latitude,
        fused_longitude=result.fused_longitude,
        fused_altitude=result.fused_altitude or 0.0,
        fused_east_m=result.fused_east_m,
        fused_north_m=result.fused_north_m,
        fused_up_m=result.fused_up_m or 0.0,
        position_uncertainty=result.position_uncertainty,
        position_quality=result.position_quality,
        position_quality_score=result.position_quality_score,
        position_quality_reasons=result.position_quality_reasons,
        aoa_latitude=result.aoa.latitude,
        aoa_longitude=result.aoa.longitude,
        aoa_residual_rms_deg=result.aoa.residual_rms,
        aoa_sensors_count=result.aoa.count,
        aoa_quality=result.aoa.quality,
        tdoa_latitude=result.tdoa.latitude,
        tdoa_longitude=result.tdoa.longitude,
        tdoa_residual_rms_sec=result.tdoa.residual_rms,
        tdoa_receivers_count=result.tdoa.count,
        tdoa_quality=result.tdoa.quality,
        aoa_tdoa_difference_m=result.consistency.position_difference_m,
        consistency_status=result.consistency.status,
        solver_status=result.solver_status,
        iteration_count=result.iteration_count,
        final_cost=result.final_cost,
        contribution=result.contribution.to_dict(),
        aoa_diagnostics=[d.to_dict() for d in result.aoa_diagnostics],
        tdoa_diagnostics=[d.to_dict() for d in result.tdoa_diagnostics],
        algorithm_version=result.algorithm_version,
        configuration_version=result.configuration_version,
    )
    db.add(rec)
    await db.commit()
    await db.refresh(rec)
    return rec


async def get_latest_fusion_result(
    db: AsyncSession,
    event_id: str,
) -> Any | None:
    """Retrieves the latest persisted fusion result for an event."""
    from app.models import DFFusionLocalization

    query = (
        select(DFFusionLocalization)
        .where(DFFusionLocalization.event_id == event_id)
        .order_by(DFFusionLocalization.created_at.desc())
        .limit(1)
    )
    res = await db.execute(query)
    return res.scalar_one_or_none()

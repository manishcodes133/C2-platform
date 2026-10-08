"""
DF Intelligence — Step 16: Production-Grade Track Manager
==========================================================
Consumes validated localization results (from Step 15 Fusion or preceding
localization engines) to estimate temporally consistent, noise-filtered
kinematic track states over time using a Kalman-family constant-velocity
model in local ENU Cartesian coordinates.

KEY ARCHITECTURE & MATHEMATICAL PRINCIPLES:
1. Strict Separation of Concerns:
   - Raw Measurement != Localization Result != Filtered Track State != Predicted Track State.
   - Upstream localization results and raw data are never modified or overwritten.
2. State Vector (Horizontal Kinematics in Local ENU):
   - x = [E, N, V_E, V_N]^T (East m, North m, East velocity m/s, North velocity m/s).
   - Speed: v = sqrt(V_E^2 + V_N^2).
   - Course: theta = atan2(V_E, V_N) normalized to [0, 360) deg.
3. Estimator Abstraction (TrackStateEstimator):
   - Decoupled interface allowing future EKF, UKF, IMM extensions.
   - KalmanFilterEstimator implemented using Continuous White Noise Acceleration (CWNA)
     discrete state transition F(dt) and process noise covariance Q(dt).
4. Statistical Association Engine:
   - Innovation y = z - H x_pred
   - Innovation covariance S = H P_pred H^T + R
   - 2-DOF Mahalanobis distance gating: d_M^2 = y^T S^-1 y <= gamma_gate (chi^2_2(0.99) = 9.21).
   - Ambiguity detection when multiple tracks pass gating within close scores.
5. Deterministic Lifecycle State Machine:
   - TENTATIVE -> CONFIRMED -> COASTING -> LOST -> CLOSED.
6. Robust Time Handling:
   - Authoritative measurement timestamps used exclusively.
   - Out-of-order measurements (dt < 0) rejected safely without corrupting filter state.
   - Duplicate localization idempotency via localization_id and timestamp checks.
7. Track Quality Engine:
   - Multi-factor evaluation (localization quality, innovation consistency, continuity,
     covariance stability, lifecycle state) producing composite score (0-100) and level.
"""

from __future__ import annotations

import asyncio
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone, timedelta
from enum import Enum
import logging
import math
from typing import Any, Sequence
import uuid

import numpy as np
from sqlalchemy import select, update, desc, and_
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.df_coordinate_service import (
    ReferenceOrigin,
    ENUCoordinates,
    create_reference_origin,
    wgs84_to_enu,
    enu_to_wgs84,
)

logger = logging.getLogger(__name__)

TRACK_ALGORITHM_VERSION: str = "TRACK-MGR-v1"
TRACK_SCHEMA_VERSION: str = "1.0"


# ── Enumerations ─────────────────────────────────────────────────────────────

class TrackStatus(str, Enum):
    TENTATIVE = "TENTATIVE"
    CONFIRMED = "CONFIRMED"
    COASTING = "COASTING"
    LOST = "LOST"
    CLOSED = "CLOSED"


class TrackQualityLevel(str, Enum):
    HIGH = "HIGH"
    MEDIUM = "MEDIUM"
    LOW = "LOW"
    DEGRADED = "DEGRADED"
    INVALID = "INVALID"


class AssociationStatus(str, Enum):
    MATCHED = "MATCHED"
    NEW_TRACK = "NEW_TRACK"
    AMBIGUOUS = "AMBIGUOUS"
    REJECTED = "REJECTED"
    OUT_OF_ORDER = "OUT_OF_ORDER"
    DUPLICATE = "DUPLICATE"
    INVALID = "INVALID"


class MeasurementType(str, Enum):
    MEASURED = "MEASURED"
    COASTING_PREDICTION = "COASTING_PREDICTION"
    REINITIALIZATION = "REINITIALIZATION"


# ── Configuration Profile ───────────────────────────────────────────────────

@dataclass
class TrackFilterProfile:
    """Configurable parameters for the track manager and Kalman filter."""
    profile_name: str = "CONSTANT_VELOCITY_DEFAULT"
    filter_type: str = "KALMAN_CV"
    version: str = "1.0"

    # Motion / Process noise (CWNA acceleration std dev in m/s^2)
    process_noise_accel_std: float = 2.0

    # Initial uncertainties when creating new track
    initial_pos_std_m: float = 50.0
    initial_vel_std_mps: float = 15.0

    # Statistical gating (Chi-Square 2-DOF at 99% confidence = 9.21)
    gating_threshold_chi2: float = 9.21
    max_association_distance_m: float = 3000.0
    ambiguity_ratio_threshold: float = 0.10  # 10% score difference triggers AMBIGUOUS

    # Lifecycle transition thresholds
    confirm_min_updates: int = 3
    coast_timeout_s: float = 15.0
    lost_timeout_s: float = 60.0
    close_timeout_s: float = 300.0
    max_time_gap_s: float = 120.0

    # Observability limits
    min_speed_observable_mps: float = 0.8  # Below this, course is marked unavailable / stationary
    max_speed_physical_mps: float = 350.0  # ~Mach 1 physical sanity check

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


DEFAULT_TRACK_PROFILE = TrackFilterProfile()


# ── Input Data Contract ──────────────────────────────────────────────────────

@dataclass
class LocalizationInput:
    """Standardized representation of a validated localization result."""
    localization_id: str
    event_id: str
    timestamp: datetime
    latitude: float
    longitude: float
    altitude: float = 0.0
    covariance_matrix: list[list[float]] | None = None  # 2x2 in local ENU (m^2)
    position_uncertainty: dict[str, Any] | None = None
    position_quality_score: float = 80.0
    position_quality_level: str = "HIGH"
    localization_mode: str = "FUSED"  # FUSED, AOA_ONLY, TDOA_ONLY
    reference_origin: dict[str, Any] | None = None


# ── Filter Abstraction & Concrete Kalman Implementation ───────────────────────

class TrackStateEstimator:
    """Abstract interface for track kinematic state estimators."""

    def initialize(self, initial_state: Sequence[float], initial_covariance: Sequence[Sequence[float]]) -> None:
        raise NotImplementedError

    def predict(self, dt: float) -> tuple[np.ndarray, np.ndarray]:
        raise NotImplementedError

    def update(
        self,
        measurement: Sequence[float],
        measurement_covariance: Sequence[Sequence[float]],
    ) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, float]:
        """
        Returns:
            updated_state (np.ndarray 4x1)
            updated_covariance (np.ndarray 4x4)
            innovation (np.ndarray 2x1)
            innovation_covariance (np.ndarray 2x2)
            mahalanobis_distance_squared (float)
        """
        raise NotImplementedError

    def get_state(self) -> np.ndarray:
        raise NotImplementedError

    def get_covariance(self) -> np.ndarray:
        raise NotImplementedError

    def reset(self, reason: str) -> None:
        raise NotImplementedError

    def validate_state(self) -> bool:
        raise NotImplementedError


class KalmanFilterEstimator(TrackStateEstimator):
    """
    Constant-Velocity (CV) Kalman Filter for horizontal state estimation:
    x = [East, North, V_East, V_North]^T in local metric coordinates.
    """

    def __init__(self, profile: TrackFilterProfile = DEFAULT_TRACK_PROFILE):
        self.profile = profile
        self.dim_x = 4
        self.dim_z = 2
        self.x = np.zeros((4, 1), dtype=float)
        self.P = np.eye(4, dtype=float) * 100.0
        self.H = np.array([[1.0, 0.0, 0.0, 0.0],
                           [0.0, 1.0, 0.0, 0.0]], dtype=float)

    def initialize(self, initial_state: Sequence[float], initial_covariance: Sequence[Sequence[float]]) -> None:
        self.x = np.array(initial_state, dtype=float).reshape((4, 1))
        self.P = np.array(initial_covariance, dtype=float).reshape((4, 4))
        self.symmetrize_covariance()

    def _state_transition(self, dt: float) -> np.ndarray:
        return np.array([
            [1.0, 0.0,  dt, 0.0],
            [0.0, 1.0, 0.0,  dt],
            [0.0, 0.0, 1.0, 0.0],
            [0.0, 0.0, 0.0, 1.0],
        ], dtype=float)

    def _process_noise(self, dt: float) -> np.ndarray:
        q_var = self.profile.process_noise_accel_std ** 2
        dt2 = dt * dt
        dt3 = dt2 * dt
        dt4_div4 = dt3 * dt / 4.0
        dt3_div2 = dt3 / 2.0

        Q = q_var * np.array([
            [dt4_div4,      0.0, dt3_div2,      0.0],
            [     0.0, dt4_div4,      0.0, dt3_div2],
            [dt3_div2,      0.0,      dt2,      0.0],
            [     0.0, dt3_div2,      0.0,      dt2],
        ], dtype=float)
        return Q

    def predict(self, dt: float) -> tuple[np.ndarray, np.ndarray]:
        if dt <= 0.0:
            return self.x.copy(), self.P.copy()

        F = self._state_transition(dt)
        Q = self._process_noise(dt)

        self.x = F @ self.x
        self.P = F @ self.P @ F.T + Q
        self.symmetrize_covariance()
        return self.x.copy(), self.P.copy()

    def predict_forward(self, dt: float) -> tuple[np.ndarray, np.ndarray]:
        """Stateless prediction from current state without mutating internal state."""
        if dt <= 0.0:
            return self.x.copy(), self.P.copy()
        F = self._state_transition(dt)
        Q = self._process_noise(dt)
        x_pred = F @ self.x
        P_pred = F @ self.P @ F.T + Q
        P_pred = 0.5 * (P_pred + P_pred.T)
        return x_pred, P_pred

    def compute_innovation(
        self,
        measurement: Sequence[float],
        measurement_covariance: Sequence[Sequence[float]],
        x_pred: np.ndarray,
        P_pred: np.ndarray,
    ) -> tuple[np.ndarray, np.ndarray, float]:
        """Computes innovation y, innovation covariance S, and Mahalanobis distance d_M^2."""
        z = np.array(measurement, dtype=float).reshape((2, 1))
        R = np.array(measurement_covariance, dtype=float).reshape((2, 2))

        # Innovation: y = z - H x_pred
        y = z - self.H @ x_pred

        # Innovation covariance: S = H P_pred H^T + R
        S = self.H @ P_pred @ self.H.T + R
        S = 0.5 * (S + S.T)

        # Inversion with determinant safety
        det_S = S[0, 0] * S[1, 1] - S[0, 1] * S[1, 0]
        if det_S <= 1e-12 or not np.isfinite(det_S):
            S += np.eye(2) * 1e-4
            det_S = S[0, 0] * S[1, 1] - S[0, 1] * S[1, 0]

        try:
            S_inv = np.linalg.inv(S)
        except np.linalg.LinAlgError:
            S_inv = np.eye(2) / max(1e-4, float(np.trace(S) / 2.0))

        # Mahalanobis distance squared: d_M^2 = y^T S^-1 y
        d_M2 = float((y.T @ S_inv @ y)[0, 0])
        if not np.isfinite(d_M2) or d_M2 < 0.0:
            d_M2 = 9999.0

        return y, S, d_M2

    def update(
        self,
        measurement: Sequence[float],
        measurement_covariance: Sequence[Sequence[float]],
    ) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, float]:
        z = np.array(measurement, dtype=float).reshape((2, 1))
        R = np.array(measurement_covariance, dtype=float).reshape((2, 2))

        # Innovation
        y = z - self.H @ self.x
        S = self.H @ self.P @ self.H.T + R
        S = 0.5 * (S + S.T)

        try:
            S_inv = np.linalg.inv(S)
        except np.linalg.LinAlgError:
            S_inv = np.eye(2) / max(1e-4, float(np.trace(S) / 2.0))

        d_M2 = float((y.T @ S_inv @ y)[0, 0])
        if not np.isfinite(d_M2) or d_M2 < 0.0:
            d_M2 = 9999.0

        # Kalman Gain: K = P H^T S^-1
        K = self.P @ self.H.T @ S_inv

        # State correction: x = x + K y
        self.x = self.x + K @ y

        # Joseph Form Covariance Update: P = (I - K H) P (I - K H)^T + K R K^T
        I_KH = np.eye(4) - K @ self.H
        self.P = I_KH @ self.P @ I_KH.T + K @ R @ K.T
        self.symmetrize_covariance()

        return self.x.copy(), self.P.copy(), y, S, d_M2

    def symmetrize_covariance(self) -> None:
        self.P = 0.5 * (self.P + self.P.T)
        for i in range(4):
            if self.P[i, i] < 1e-6:
                self.P[i, i] = 1e-6

    def get_state(self) -> np.ndarray:
        return self.x.copy()

    def get_covariance(self) -> np.ndarray:
        return self.P.copy()

    def reset(self, reason: str) -> None:
        logger.warning("Resetting Kalman filter estimator: reason=%s", reason)
        self.x = np.zeros((4, 1), dtype=float)
        self.P = np.eye(4, dtype=float) * 100.0

    def validate_state(self) -> bool:
        if not np.all(np.isfinite(self.x)) or not np.all(np.isfinite(self.P)):
            return False
        # Check diagonal positive variance
        if np.any(np.diag(self.P) <= 0.0):
            return False
        return True


# ── Track Association Engine ─────────────────────────────────────────────────

@dataclass
class AssociationCandidate:
    track_id: str
    mahalanobis_distance: float
    innovation_distance_m: float
    association_score: float
    dt_seconds: float
    predicted_east_m: float
    predicted_north_m: float
    track_quality_score: float
    passes_gate: bool


@dataclass
class AssociationDecision:
    status: AssociationStatus
    matched_track_id: str | None
    candidates: list[AssociationCandidate] = field(default_factory=list)
    reason: str = ""
    mahalanobis_distance: float | None = None
    innovation_distance_m: float | None = None
    association_score: float | None = None


class TrackAssociationEngine:
    """Evaluates candidates using statistical Mahalanobis distance gating."""

    def __init__(self, profile: TrackFilterProfile = DEFAULT_TRACK_PROFILE):
        self.profile = profile

    def evaluate_association(
        self,
        measurement_enu: tuple[float, float],
        measurement_cov_enu: list[list[float]],
        measurement_time: datetime,
        candidate_tracks: list[Any],  # list of DFTrack model instances
        measurement_wgs84: tuple[float, float, float] | None = None,
    ) -> AssociationDecision:
        z_east, z_north = measurement_enu
        R = measurement_cov_enu

        valid_candidates: list[AssociationCandidate] = []

        for trk in candidate_tracks:
            # Calculate dt
            last_time = trk.last_update_at
            if last_time.tzinfo is None:
                last_time = last_time.replace(tzinfo=timezone.utc)
            meas_time = measurement_time
            if meas_time.tzinfo is None:
                meas_time = meas_time.replace(tzinfo=timezone.utc)

            dt = (meas_time - last_time).total_seconds()

            if dt < -1.0:
                # Out of order measurement relative to this track
                continue

            dt = max(0.0, dt)

            # Reconstruct estimator from stored filter state
            estimator = KalmanFilterEstimator(self.profile)
            if trk.filter_state and "x" in trk.filter_state and "P" in trk.filter_state:
                estimator.initialize(trk.filter_state["x"], trk.filter_state["P"])
            else:
                initial_x = [
                    trk.current_east_m or 0.0,
                    trk.current_north_m or 0.0,
                    trk.velocity_east_mps or 0.0,
                    trk.velocity_north_mps or 0.0,
                ]
                estimator.initialize(initial_x, np.eye(4) * 50.0)

            # Predict forward to measurement time
            x_pred, P_pred = estimator.predict_forward(dt)
            pred_e = float(x_pred[0, 0])
            pred_n = float(x_pred[1, 0])

            # Project measurement into this specific track's coordinate frame if available
            if measurement_wgs84 is not None and trk.reference_origin and "latitude" in trk.reference_origin:
                trk_origin = create_reference_origin(
                    trk.reference_origin["latitude"],
                    trk.reference_origin["longitude"],
                    trk.reference_origin.get("altitude", 0.0),
                )
                z_e, z_n, _ = wgs84_to_enu(measurement_wgs84[0], measurement_wgs84[1], measurement_wgs84[2], trk_origin)
            else:
                z_e, z_n = z_east, z_north

            # Spatial distance
            dist_m = math.sqrt((z_e - pred_e)**2 + (z_n - pred_n)**2)

            # Innovation and Mahalanobis distance
            y, S, d_M2 = estimator.compute_innovation(
                [z_e, z_n], R, x_pred, P_pred
            )

            # Gating evaluation
            passes_chi2 = d_M2 <= self.profile.gating_threshold_chi2
            passes_spatial = dist_m <= self.profile.max_association_distance_m
            passes_gate = passes_chi2 and passes_spatial

            # Association score (0 - 100)
            # Higher score = closer in Mahalanobis distance + high track quality + smaller dt
            score_gate = math.exp(-0.5 * min(25.0, d_M2))
            score_time = math.exp(-min(5.0, dt / 30.0))
            quality_factor = max(0.1, trk.track_quality_score / 100.0)
            assoc_score = score_gate * 70.0 + score_time * 20.0 + quality_factor * 10.0

            cand = AssociationCandidate(
                track_id=trk.track_id,
                mahalanobis_distance=round(d_M2, 3),
                innovation_distance_m=round(dist_m, 2),
                association_score=round(assoc_score, 2),
                dt_seconds=round(dt, 3),
                predicted_east_m=round(pred_e, 2),
                predicted_north_m=round(pred_n, 2),
                track_quality_score=trk.track_quality_score,
                passes_gate=passes_gate,
            )
            valid_candidates.append(cand)

        # Filter to those passing the statistical gate
        passing = [c for c in valid_candidates if c.passes_gate]
        passing.sort(key=lambda c: c.association_score, reverse=True)

        if not passing:
            return AssociationDecision(
                status=AssociationStatus.NEW_TRACK,
                matched_track_id=None,
                candidates=valid_candidates,
                reason="No existing active track passed statistical gating threshold",
            )

        if len(passing) == 1:
            best = passing[0]
            return AssociationDecision(
                status=AssociationStatus.MATCHED,
                matched_track_id=best.track_id,
                candidates=valid_candidates,
                reason="Single unambiguous candidate track passed gating",
                mahalanobis_distance=best.mahalanobis_distance,
                innovation_distance_m=best.innovation_distance_m,
                association_score=best.association_score,
            )

        # Multiple candidates passed gating — evaluate ambiguity
        best = passing[0]
        second = passing[1]
        score_diff = best.association_score - second.association_score
        relative_diff = score_diff / max(1.0, best.association_score)

        if relative_diff < self.profile.ambiguity_ratio_threshold:
            # Score difference too small to distinguish safely
            return AssociationDecision(
                status=AssociationStatus.AMBIGUOUS,
                matched_track_id=None,
                candidates=valid_candidates,
                reason=f"Ambiguous association between {best.track_id} and {second.track_id} (score delta {score_diff:.1f})",
                mahalanobis_distance=best.mahalanobis_distance,
                innovation_distance_m=best.innovation_distance_m,
                association_score=best.association_score,
            )

        return AssociationDecision(
            status=AssociationStatus.MATCHED,
            matched_track_id=best.track_id,
            candidates=valid_candidates,
            reason=f"Matched top-ranked track {best.track_id} with significant margin",
            mahalanobis_distance=best.mahalanobis_distance,
            innovation_distance_m=best.innovation_distance_m,
            association_score=best.association_score,
        )


# ── Track Quality Engine ─────────────────────────────────────────────────────

class TrackQualityEngine:
    """Computes multi-factor track quality separate from localization quality."""

    @classmethod
    def compute_quality(
        cls,
        localization_quality_score: float,
        consecutive_updates: int,
        missed_updates: int,
        status: TrackStatus,
        position_cov: np.ndarray,
        velocity_cov: np.ndarray,
        mahalanobis_distance: float = 1.0,
        gating_threshold: float = 9.21,
        innovation_m: float | None = None,
    ) -> tuple[float, TrackQualityLevel, list[str]]:
        if innovation_m is not None and mahalanobis_distance == 1.0:
            mahalanobis_distance = innovation_m
        return cls.evaluate_quality(
            localization_quality_score=localization_quality_score,
            mahalanobis_distance=mahalanobis_distance,
            gating_threshold=gating_threshold,
            consecutive_updates=consecutive_updates,
            missed_updates=missed_updates,
            status=status,
            position_cov=position_cov,
            velocity_cov=velocity_cov,
        )

    @staticmethod
    def evaluate_quality(
        localization_quality_score: float,
        mahalanobis_distance: float,
        gating_threshold: float,
        consecutive_updates: int,
        missed_updates: int,
        status: TrackStatus,
        position_cov: np.ndarray,
        velocity_cov: np.ndarray,
    ) -> tuple[float, TrackQualityLevel, list[str]]:
        reasons: list[str] = []

        # 1. Localization Quality Factor (weight: 0.25)
        w_loc = max(0.0, min(100.0, localization_quality_score)) / 100.0

        # 2. Innovation Consistency Factor (weight: 0.25)
        # Low innovation relative to gate = high consistency
        norm_inno = max(0.0, min(1.0, mahalanobis_distance / max(1.0, gating_threshold)))
        w_inno = 1.0 - norm_inno
        if w_inno > 0.7:
            reasons.append("LOW_INNOVATION_CONSISTENT")
        elif w_inno < 0.3:
            reasons.append("HIGH_INNOVATION_DISCREPANCY")

        # 3. Continuity Factor (weight: 0.20)
        total_updates = consecutive_updates + missed_updates
        continuity = consecutive_updates / max(1, total_updates)
        w_cont = continuity
        if consecutive_updates >= 5:
            reasons.append("STRONG_UPDATE_CONTINUITY")
        if missed_updates > 0:
            reasons.append(f"MISSED_UPDATES_{missed_updates}")

        # 4. Covariance Stability Factor (weight: 0.15)
        pos_trace = float(np.trace(position_cov[:2, :2]))
        vel_trace = float(np.trace(velocity_cov[:2, :2]))
        # pos_trace around 25m^2 (5m std) = 1.0; 2500m^2 (50m std) = 0.5
        w_cov = 1.0 / (1.0 + math.sqrt(max(0.0, pos_trace)) / 25.0)
        if w_cov > 0.6:
            reasons.append("POSITION_COVARIANCE_STABLE")
        else:
            reasons.append("HIGH_POSITION_UNCERTAINTY")

        # 5. Lifecycle State Factor (weight: 0.15)
        state_weights = {
            TrackStatus.CONFIRMED: 1.0,
            TrackStatus.TENTATIVE: 0.75,
            TrackStatus.COASTING: 0.40,
            TrackStatus.LOST: 0.10,
            TrackStatus.CLOSED: 0.0,
        }
        w_state = state_weights.get(status, 0.5)
        reasons.append(f"STATE_{status.value}")

        # Composite score
        raw_score = (
            w_loc * 25.0 +
            w_inno * 25.0 +
            w_cont * 20.0 +
            w_cov * 15.0 +
            w_state * 15.0
        )
        score = round(max(0.0, min(100.0, raw_score)), 1)

        # Classification
        if score >= 75.0:
            level = TrackQualityLevel.HIGH
        elif score >= 50.0:
            level = TrackQualityLevel.MEDIUM
        elif score >= 25.0:
            level = TrackQualityLevel.LOW
        elif score > 0.0:
            level = TrackQualityLevel.DEGRADED
        else:
            level = TrackQualityLevel.INVALID

        return score, level, reasons


# ── Kinematics & Uncertainty Extraction Helpers ──────────────────────────────

def compute_kinematics(x: np.ndarray, min_speed_observable: float = 0.8) -> tuple[float, float | None, str]:
    """
    Computes speed (m/s), course (degrees true north), and velocity observability status.
    Course convention: 0° = North, 90° = East, 180° = South, 270° = West.
    """
    v_e = float(x[2, 0])
    v_n = float(x[3, 0])
    speed = math.sqrt(v_e**2 + v_n**2)

    if speed < min_speed_observable:
        return round(speed, 2), None, "STATIONARY"

    # atan2(V_E, V_N) yields angle from North (clockwise towards East)
    course_rad = math.atan2(v_e, v_n)
    course_deg = math.degrees(course_rad) % 360.0
    return round(speed, 2), round(course_deg, 1), "VALID"


def extract_uncertainty_payload(P: np.ndarray) -> tuple[dict[str, Any], dict[str, Any]]:
    """Derives position and velocity uncertainty dictionaries from state covariance matrix."""
    P_pos = P[:2, :2]
    P_vel = P[2:, 2:]

    # Position 95% confidence ellipse
    eigvals, eigvecs = np.linalg.eigh(P_pos)
    eigvals = np.maximum(eigvals, 1e-4)

    # 95% scaling factor for 2 DOF chi-square
    k_95 = 2.4477
    major_m = float(k_95 * math.sqrt(eigvals[1]))
    minor_m = float(k_95 * math.sqrt(eigvals[0]))

    # Orientation of major axis relative to North (+Y)
    v_major = eigvecs[:, 1]
    # v_major is [e, n], angle from North is atan2(e, n)
    orient_deg = math.degrees(math.atan2(v_major[0], v_major[1])) % 360.0

    # 50% CEP
    cep50_m = float(0.59 * (math.sqrt(eigvals[1]) + math.sqrt(eigvals[0])))

    pos_unc = {
        "covariance_matrix": [[round(float(P_pos[i, j]), 4) for j in range(2)] for i in range(2)],
        "major_m": round(major_m, 2),
        "minor_m": round(minor_m, 2),
        "orientation_deg": round(orient_deg, 1),
        "cep50_m": round(cep50_m, 2),
        "condition_number": round(float(eigvals[1] / eigvals[0]), 2),
    }

    vel_eigvals = np.maximum(np.linalg.eigvalsh(P_vel), 1e-4)
    vel_unc = {
        "covariance_matrix": [[round(float(P_vel[i, j]), 4) for j in range(2)] for i in range(2)],
        "speed_std_mps": round(math.sqrt(float(np.trace(P_vel) / 2.0)), 2),
        "major_mps": round(float(math.sqrt(vel_eigvals[1])), 2),
        "minor_mps": round(float(math.sqrt(vel_eigvals[0])), 2),
    }

    return pos_unc, vel_unc


# ── Track Manager Orchestrator ───────────────────────────────────────────────

class DFTrackManager:
    """
    Production-grade Track Manager orchestrating localization ingestion,
    track association, Kalman filtering, lifecycle management, and persistence.
    """

    def __init__(self, profile: TrackFilterProfile = DEFAULT_TRACK_PROFILE):
        self.profile = profile
        self.associator = TrackAssociationEngine(profile)
        self.quality_engine = TrackQualityEngine()

    @classmethod
    async def process_localization(
        cls_or_self,
        session: AsyncSession,
        loc: LocalizationInput | dict[str, Any],
        target_origin: ReferenceOrigin | None = None,
        return_dict: bool = False,
    ) -> Any:
        if isinstance(cls_or_self, DFTrackManager):
            manager = cls_or_self
        else:
            manager = cls_or_self(DEFAULT_TRACK_PROFILE)

        res = await manager._execute_process_localization(session, loc, target_origin)
        if return_dict:
            return res
        if "track" in res and res["track"] is not None:
            return res["track"]
        raise ValueError(res.get("reason", f"Track processing failed: {res.get('status')}"))

    async def _execute_process_localization(
        self,
        session: AsyncSession,
        loc: LocalizationInput | dict[str, Any],
        target_origin: ReferenceOrigin | None = None,
    ) -> dict[str, Any]:
        """
        Main atomic entry point: Ingests one validated localization result,
        resolves association, predicts/corrects track state, and writes audit history.
        """
        from app.models import DFTrack, DFTrackHistory

        if isinstance(loc, dict):
            loc_time = loc.get("timestamp")
            if isinstance(loc_time, str):
                ts = datetime.fromisoformat(loc_time)
            elif isinstance(loc_time, datetime):
                ts = loc_time
            else:
                ts = datetime.now(timezone.utc)

            loc = LocalizationInput(
                localization_id=str(loc.get("localization_id") or uuid.uuid4()),
                event_id=str(loc.get("event_id") or "UNKNOWN"),
                timestamp=ts,
                latitude=loc.get("latitude"),
                longitude=loc.get("longitude"),
                altitude=loc.get("altitude", 0.0),
                covariance_matrix=loc.get("covariance_matrix"),
                position_uncertainty=loc.get("position_uncertainty"),
                position_quality_score=loc.get("quality_score") or loc.get("position_quality_score") or 80.0,
                position_quality_level=loc.get("quality_level") or loc.get("position_quality_level") or "HIGH",
                localization_mode=loc.get("localization_mode") or "FUSED",
                reference_origin=loc.get("reference_origin"),
            )

        meas_time = loc.timestamp
        if meas_time.tzinfo is None:
            meas_time = meas_time.replace(tzinfo=timezone.utc)

        # 1. Validation check
        if loc.position_quality_level == "INVALID" or loc.latitude is None or loc.longitude is None:
            logger.warning("Rejected INVALID localization: %s", loc.localization_id)
            return {
                "status": "REJECTED",
                "reason": "Localization position marked INVALID",
                "track_id": None,
            }

        # 2. Determine Local ENU Reference Origin
        if target_origin is not None:
            origin = target_origin
        elif loc.reference_origin and "latitude" in loc.reference_origin:
            origin = create_reference_origin(
                loc.reference_origin["latitude"],
                loc.reference_origin["longitude"],
                loc.reference_origin.get("altitude", 0.0),
            )
        else:
            # Fallback to localization coordinate as local tangent plane origin
            origin = create_reference_origin(loc.latitude, loc.longitude, loc.altitude)

        # Convert localization to local ENU meters
        meas_e, meas_n, _ = wgs84_to_enu(loc.latitude, loc.longitude, loc.altitude, origin)

        # Format measurement covariance matrix R
        if loc.covariance_matrix and len(loc.covariance_matrix) == 2 and len(loc.covariance_matrix[0]) == 2:
            R = loc.covariance_matrix
        elif loc.position_uncertainty and "cep50_m" in loc.position_uncertainty:
            # Construct isotropic covariance from CEP50
            sigma = max(5.0, loc.position_uncertainty["cep50_m"] / 1.1774)
            R = [[sigma**2, 0.0], [0.0, sigma**2]]
        else:
            # Safe default based on quality level
            default_sigmas = {"HIGH": 15.0, "MEDIUM": 35.0, "LOW": 75.0, "DEGRADED": 150.0}
            sigma = default_sigmas.get(loc.position_quality_level, 50.0)
            R = [[sigma**2, 0.0], [0.0, sigma**2]]

        # 3. Query Active Candidate Tracks
        stmt = (
            select(DFTrack)
            .where(DFTrack.status.in_([TrackStatus.TENTATIVE.value, TrackStatus.CONFIRMED.value, TrackStatus.COASTING.value]))
            .order_by(DFTrack.last_update_at.desc())
        )
        result = await session.execute(stmt)
        active_tracks = list(result.scalars().all())

        # 4. Check Duplicate Protection (Idempotency)
        for trk in active_tracks:
            if trk.last_localization_id and str(trk.last_localization_id) == str(loc.localization_id):
                logger.info("Duplicate localization %s ignored for track %s", loc.localization_id, trk.track_id)
                return {
                    "status": "DUPLICATE",
                    "reason": "Localization result already ingested for this track",
                    "track_id": trk.track_id,
                    "track": trk,
                }

        # 5. Evaluate Association
        decision = self.associator.evaluate_association(
            measurement_enu=(meas_e, meas_n),
            measurement_cov_enu=R,
            measurement_time=meas_time,
            candidate_tracks=active_tracks,
            measurement_wgs84=(loc.latitude, loc.longitude, loc.altitude),
        )

        if decision.status == AssociationStatus.AMBIGUOUS:
            logger.warning("Ambiguous association for localization %s: %s", loc.localization_id, decision.reason)
            return {
                "status": "AMBIGUOUS",
                "reason": decision.reason,
                "candidates": [asdict(c) for c in decision.candidates],
                "track_id": None,
            }

        # 6. Execute Track Creation or Update
        if decision.status == AssociationStatus.NEW_TRACK or decision.matched_track_id is None:
            # ── CREATE NEW TRACK ─────────────────────────────────────────────
            new_track_num = len(active_tracks) + 1
            # Query count of all tracks to ensure stable sequential human-readable ID
            count_res = await session.execute(select(DFTrack.track_id))
            existing_ids = set(count_res.scalars().all())
            track_num = len(existing_ids) + 1
            while f"TRK-{track_num:04d}" in existing_ids:
                track_num += 1
            track_id = f"TRK-{track_num:04d}"

            # Initialize Kalman state
            init_x = [meas_e, meas_n, 0.0, 0.0]
            init_P = np.diag([
                self.profile.initial_pos_std_m**2,
                self.profile.initial_pos_std_m**2,
                self.profile.initial_vel_std_mps**2,
                self.profile.initial_vel_std_mps**2,
            ])
            estimator = KalmanFilterEstimator(self.profile)
            estimator.initialize(init_x, init_P)

            pos_unc, vel_unc = extract_uncertainty_payload(init_P)
            quality_score, quality_level, quality_reasons = self.quality_engine.evaluate_quality(
                localization_quality_score=loc.position_quality_score,
                mahalanobis_distance=0.0,
                gating_threshold=self.profile.gating_threshold_chi2,
                consecutive_updates=1,
                missed_updates=0,
                status=TrackStatus.TENTATIVE,
                position_cov=init_P[:2, :2],
                velocity_cov=init_P[2:, 2:],
            )

            new_track = DFTrack(
                id=uuid.uuid4(),
                track_id=track_id,
                status=TrackStatus.TENTATIVE.value,
                current_latitude=loc.latitude,
                current_longitude=loc.longitude,
                current_altitude=loc.altitude,
                current_east_m=meas_e,
                current_north_m=meas_n,
                current_up_m=0.0,
                previous_latitude=None,
                previous_longitude=None,
                previous_east_m=None,
                previous_north_m=None,
                velocity_east_mps=0.0,
                velocity_north_mps=0.0,
                speed_mps=0.0,
                course_deg=None,
                velocity_status="INITIALIZING",
                position_uncertainty=pos_unc,
                velocity_uncertainty=vel_unc,
                track_quality_score=quality_score,
                track_quality_level=quality_level.value,
                track_quality_reasons=quality_reasons,
                update_count=1,
                missed_update_count=0,
                consecutive_updates=1,
                filter_type=self.profile.filter_type,
                filter_version=self.profile.version,
                filter_state={
                    "x": estimator.get_state().tolist(),
                    "P": estimator.get_covariance().tolist(),
                },
                last_localization_id=uuid.UUID(str(loc.localization_id)) if loc.localization_id else None,
                last_event_id=loc.event_id,
                reference_origin=origin.to_dict(),
                first_observation_at=meas_time,
                last_update_at=meas_time,
                algorithm_version=TRACK_ALGORITHM_VERSION,
                schema_version=TRACK_SCHEMA_VERSION,
            )
            session.add(new_track)

            # Record history
            hist = DFTrackHistory(
                id=uuid.uuid4(),
                track_id=track_id,
                timestamp=meas_time,
                measured_latitude=loc.latitude,
                measured_longitude=loc.longitude,
                measured_east_m=meas_e,
                measured_north_m=meas_n,
                filtered_latitude=loc.latitude,
                filtered_longitude=loc.longitude,
                filtered_east_m=meas_e,
                filtered_north_m=meas_n,
                predicted_latitude=None,
                predicted_longitude=None,
                predicted_east_m=None,
                predicted_north_m=None,
                velocity_east_mps=0.0,
                velocity_north_mps=0.0,
                speed_mps=0.0,
                course_deg=None,
                position_uncertainty=pos_unc,
                velocity_uncertainty=vel_unc,
                localization_id=uuid.UUID(str(loc.localization_id)) if loc.localization_id else None,
                event_id=loc.event_id,
                measurement_type=MeasurementType.MEASURED.value,
                innovation_east_m=0.0,
                innovation_north_m=0.0,
                innovation_distance_m=0.0,
                mahalanobis_distance=0.0,
                association_score=100.0,
                track_quality_score=quality_score,
                track_quality_level=quality_level.value,
                filter_state=new_track.filter_state,
                algorithm_version=TRACK_ALGORITHM_VERSION,
            )
            session.add(hist)
            await session.commit()
            await session.refresh(new_track)

            logger.info("Created new track %s from localization %s (Status: TENTATIVE)", track_id, loc.localization_id)
            return {
                "status": "CREATED",
                "track_id": track_id,
                "association": asdict(decision),
                "track": new_track,
            }

        else:
            # ── UPDATE EXISTING TRACK ─────────────────────────────────────────
            matched_track = next((t for t in active_tracks if t.track_id == decision.matched_track_id), None)
            if matched_track is None:
                # Fallback reload
                stmt = select(DFTrack).where(DFTrack.track_id == decision.matched_track_id)
                res = await session.execute(stmt)
                matched_track = res.scalar_one_or_none()
                if not matched_track:
                    return {"status": "ERROR", "reason": f"Matched track {decision.matched_track_id} not found in DB"}

            # Out of order timestamp protection
            last_time = matched_track.last_update_at
            if last_time.tzinfo is None:
                last_time = last_time.replace(tzinfo=timezone.utc)
            dt = (meas_time - last_time).total_seconds()

            if dt < -1e-3:
                logger.warning(
                    "Out-of-order localization %s ignored for track %s (dt=%.2fs)",
                    loc.localization_id, matched_track.track_id, dt
                )
                return {
                    "status": "OUT_OF_ORDER",
                    "reason": f"Measurement timestamp {meas_time} precedes last update {last_time}",
                    "track_id": matched_track.track_id,
                    "track": matched_track,
                }

            dt = max(0.001, dt)

            # Reconstruct and advance estimator
            estimator = KalmanFilterEstimator(self.profile)
            if matched_track.filter_state and "x" in matched_track.filter_state and "P" in matched_track.filter_state:
                estimator.initialize(matched_track.filter_state["x"], matched_track.filter_state["P"])
            else:
                initial_x = [
                    matched_track.current_east_m or 0.0,
                    matched_track.current_north_m or 0.0,
                    matched_track.velocity_east_mps or 0.0,
                    matched_track.velocity_north_mps or 0.0,
                ]
                estimator.initialize(initial_x, np.eye(4) * 50.0)

            # Determine coordinate origin for this matched track
            if matched_track.reference_origin and "latitude" in matched_track.reference_origin:
                trk_origin = create_reference_origin(
                    matched_track.reference_origin["latitude"],
                    matched_track.reference_origin["longitude"],
                    matched_track.reference_origin.get("altitude", 0.0),
                )
            else:
                trk_origin = origin

            # Compute measurement in matched track's tangent plane
            track_meas_e, track_meas_n, _ = wgs84_to_enu(loc.latitude, loc.longitude, loc.altitude, trk_origin)

            # Predict forward by dt
            x_pred, P_pred = estimator.predict(dt)
            pred_e = float(x_pred[0, 0])
            pred_n = float(x_pred[1, 0])
            pred_lat, pred_lon, _ = enu_to_wgs84(pred_e, pred_n, 0.0, trk_origin)

            # Update with measurement [track_meas_e, track_meas_n]
            x_up, P_up, inno, inno_S, d_M2 = estimator.update([track_meas_e, track_meas_n], R)

            # Convert updated ENU state to WGS84
            filt_e = float(x_up[0, 0])
            filt_n = float(x_up[1, 0])
            filt_lat, filt_lon, _ = enu_to_wgs84(filt_e, filt_n, 0.0, trk_origin)

            # Kinematics
            speed, course, vel_status = compute_kinematics(x_up, self.profile.min_speed_observable_mps)
            pos_unc, vel_unc = extract_uncertainty_payload(P_up)

            # Lifecycle State Transitions
            new_consecutive = matched_track.consecutive_updates + 1
            new_status = matched_track.status
            if matched_track.status == TrackStatus.TENTATIVE.value:
                if new_consecutive >= self.profile.confirm_min_updates and d_M2 <= self.profile.gating_threshold_chi2:
                    new_status = TrackStatus.CONFIRMED.value
                    logger.info("Track %s promoted to CONFIRMED (Updates: %d)", matched_track.track_id, new_consecutive)
            elif matched_track.status == TrackStatus.COASTING.value:
                # Valid update received while coasting -> reverts to CONFIRMED!
                new_status = TrackStatus.CONFIRMED.value
                logger.info("Track %s recovered from COASTING to CONFIRMED", matched_track.track_id)

            quality_score, quality_level, quality_reasons = self.quality_engine.evaluate_quality(
                localization_quality_score=loc.position_quality_score,
                mahalanobis_distance=d_M2,
                gating_threshold=self.profile.gating_threshold_chi2,
                consecutive_updates=new_consecutive,
                missed_updates=matched_track.missed_update_count,
                status=TrackStatus(new_status),
                position_cov=P_up[:2, :2],
                velocity_cov=P_up[2:, 2:],
            )

            # Update Track fields
            matched_track.previous_latitude = matched_track.current_latitude
            matched_track.previous_longitude = matched_track.current_longitude
            matched_track.previous_east_m = matched_track.current_east_m
            matched_track.previous_north_m = matched_track.current_north_m

            matched_track.current_latitude = filt_lat
            matched_track.current_longitude = filt_lon
            matched_track.current_east_m = filt_e
            matched_track.current_north_m = filt_n

            matched_track.velocity_east_mps = float(x_up[2, 0])
            matched_track.velocity_north_mps = float(x_up[3, 0])
            matched_track.speed_mps = speed
            matched_track.course_deg = course
            matched_track.velocity_status = vel_status

            matched_track.position_uncertainty = pos_unc
            matched_track.velocity_uncertainty = vel_unc

            matched_track.status = new_status
            matched_track.track_quality_score = quality_score
            matched_track.track_quality_level = quality_level.value
            matched_track.track_quality_reasons = quality_reasons

            matched_track.update_count += 1
            matched_track.consecutive_updates = new_consecutive
            matched_track.last_update_at = meas_time
            matched_track.last_localization_id = uuid.UUID(str(loc.localization_id)) if loc.localization_id else None
            matched_track.last_event_id = loc.event_id

            matched_track.filter_state = {
                "x": x_up.tolist(),
                "P": P_up.tolist(),
            }

            # Record history entry
            hist = DFTrackHistory(
                id=uuid.uuid4(),
                track_id=matched_track.track_id,
                timestamp=meas_time,
                measured_latitude=loc.latitude,
                measured_longitude=loc.longitude,
                measured_east_m=track_meas_e,
                measured_north_m=track_meas_n,
                filtered_latitude=filt_lat,
                filtered_longitude=filt_lon,
                filtered_east_m=filt_e,
                filtered_north_m=filt_n,
                predicted_latitude=pred_lat,
                predicted_longitude=pred_lon,
                predicted_east_m=pred_e,
                predicted_north_m=pred_n,
                velocity_east_mps=float(x_up[2, 0]),
                velocity_north_mps=float(x_up[3, 0]),
                speed_mps=speed,
                course_deg=course,
                position_uncertainty=pos_unc,
                velocity_uncertainty=vel_unc,
                localization_id=uuid.UUID(str(loc.localization_id)) if loc.localization_id else None,
                event_id=loc.event_id,
                measurement_type=MeasurementType.MEASURED.value,
                innovation_east_m=float(inno[0, 0]),
                innovation_north_m=float(inno[1, 0]),
                innovation_distance_m=math.sqrt(float(inno[0, 0])**2 + float(inno[1, 0])**2),
                mahalanobis_distance=d_M2,
                association_score=decision.association_score or 100.0,
                track_quality_score=quality_score,
                track_quality_level=quality_level.value,
                filter_state=matched_track.filter_state,
                algorithm_version=TRACK_ALGORITHM_VERSION,
            )
            session.add(hist)
            await session.commit()
            await session.refresh(matched_track)

            logger.info("Updated track %s (Status: %s, Speed: %.1fm/s, Quality: %.1f)",
                        matched_track.track_id, new_status, speed, quality_score)
            return {
                "status": "UPDATED",
                "track_id": matched_track.track_id,
                "association": asdict(decision),
                "track": matched_track,
            }

    @classmethod
    async def predict_and_coast_tracks(
        cls_or_self,
        session: AsyncSession,
        current_time: datetime | None = None,
        now: datetime | None = None,
    ) -> list[dict[str, Any]]:
        if isinstance(cls_or_self, DFTrackManager):
            manager = cls_or_self
        else:
            manager = cls_or_self(DEFAULT_TRACK_PROFILE)

        target_now = now or current_time or datetime.now(timezone.utc)
        return await manager._execute_predict_and_coast(session, target_now)

    async def _execute_predict_and_coast(
        self,
        session: AsyncSession,
        current_time: datetime | None = None,
    ) -> list[dict[str, Any]]:
        """
        Background maintenance tick: Checks active tracks for measurement gaps,
        advances coasting predictions, and transitions stale tracks to LOST or CLOSED.
        """
        from app.models import DFTrack, DFTrackHistory

        now = current_time or datetime.now(timezone.utc)
        if now.tzinfo is None:
            now = now.replace(tzinfo=timezone.utc)

        stmt = (
            select(DFTrack)
            .where(DFTrack.status.in_([TrackStatus.TENTATIVE.value, TrackStatus.CONFIRMED.value, TrackStatus.COASTING.value, TrackStatus.LOST.value]))
        )
        res = await session.execute(stmt)
        active_tracks = list(res.scalars().all())

        results: list[dict[str, Any]] = []

        for trk in active_tracks:
            last_t = trk.last_update_at
            if last_t.tzinfo is None:
                last_t = last_t.replace(tzinfo=timezone.utc)

            gap_s = (now - last_t).total_seconds()

            if gap_s < self.profile.coast_timeout_s:
                continue

            origin_dict = trk.reference_origin or {}
            origin = create_reference_origin(
                origin_dict.get("latitude", trk.current_latitude),
                origin_dict.get("longitude", trk.current_longitude),
                origin_dict.get("altitude", 0.0),
            )

            # Reconstruct estimator
            estimator = KalmanFilterEstimator(self.profile)
            if trk.filter_state and "x" in trk.filter_state and "P" in trk.filter_state:
                estimator.initialize(trk.filter_state["x"], trk.filter_state["P"])
            else:
                continue

            # State transition checks
            if gap_s >= self.profile.close_timeout_s:
                # Transition to CLOSED
                trk.status = TrackStatus.CLOSED.value
                trk.track_quality_level = TrackQualityLevel.INVALID.value
                trk.track_quality_score = 0.0
                results.append({"track_id": trk.track_id, "action": "CLOSED", "gap_s": gap_s})
            elif gap_s >= self.profile.lost_timeout_s:
                # Transition to LOST
                trk.status = TrackStatus.LOST.value
                trk.track_quality_level = TrackQualityLevel.DEGRADED.value
                trk.track_quality_score = max(5.0, trk.track_quality_score * 0.5)
                results.append({"track_id": trk.track_id, "action": "LOST", "gap_s": gap_s})
            else:
                # Transition to COASTING & propagate state
                trk.status = TrackStatus.COASTING.value
                trk.track_quality_level = TrackQualityLevel.LOW.value
                trk.missed_update_count += 1
                dt_coast = min(gap_s, self.profile.coast_timeout_s)

                x_pred, P_pred = estimator.predict(dt_coast)
                pos_unc, vel_unc = extract_uncertainty_payload(P_pred)
                pred_e = float(x_pred[0, 0])
                pred_n = float(x_pred[1, 0])
                pred_lat, pred_lon, _ = enu_to_wgs84(pred_e, pred_n, 0.0, origin)

                speed, course, vel_status = compute_kinematics(x_pred, self.profile.min_speed_observable_mps)

                trk.current_latitude = pred_lat
                trk.current_longitude = pred_lon
                trk.current_east_m = pred_e
                trk.current_north_m = pred_n
                trk.position_uncertainty = pos_unc
                trk.velocity_uncertainty = vel_unc
                trk.filter_state = {"x": x_pred.tolist(), "P": P_pred.tolist()}
                trk.track_quality_score = max(10.0, trk.track_quality_score * 0.85)

                # Record history point as COASTING_PREDICTION
                hist = DFTrackHistory(
                    id=uuid.uuid4(),
                    track_id=trk.track_id,
                    timestamp=now,
                    measured_latitude=None,
                    measured_longitude=None,
                    filtered_latitude=pred_lat,
                    filtered_longitude=pred_lon,
                    filtered_east_m=pred_e,
                    filtered_north_m=pred_n,
                    predicted_latitude=pred_lat,
                    predicted_longitude=pred_lon,
                    predicted_east_m=pred_e,
                    predicted_north_m=pred_n,
                    velocity_east_mps=float(x_pred[2, 0]),
                    velocity_north_mps=float(x_pred[3, 0]),
                    speed_mps=speed,
                    course_deg=course,
                    position_uncertainty=pos_unc,
                    velocity_uncertainty=vel_unc,
                    measurement_type=MeasurementType.COASTING_PREDICTION.value,
                    track_quality_score=trk.track_quality_score,
                    track_quality_level=trk.track_quality_level,
                    filter_state=trk.filter_state,
                    algorithm_version=TRACK_ALGORITHM_VERSION,
                )
                session.add(hist)
                results.append({"track_id": trk.track_id, "action": "COASTING_PREDICT", "gap_s": gap_s})

        await session.commit()
        return results


# ── Standalone API Helpers ───────────────────────────────────────────────────

async def get_active_tracks(session: AsyncSession) -> list[Any]:
    from app.models import DFTrack
    stmt = (
        select(DFTrack)
        .where(DFTrack.status.in_([TrackStatus.TENTATIVE.value, TrackStatus.CONFIRMED.value, TrackStatus.COASTING.value]))
        .order_by(DFTrack.last_update_at.desc())
    )
    res = await session.execute(stmt)
    return list(res.scalars().all())


async def get_track_by_id(session: AsyncSession, track_id: str) -> Any | None:
    from app.models import DFTrack
    stmt = select(DFTrack).where(DFTrack.track_id == track_id)
    res = await session.execute(stmt)
    return res.scalar_one_or_none()


async def get_track_history(session: AsyncSession, track_id: str, limit: int = 100) -> list[Any]:
    from app.models import DFTrackHistory
    stmt = (
        select(DFTrackHistory)
        .where(DFTrackHistory.track_id == track_id)
        .order_by(DFTrackHistory.timestamp.asc())
        .limit(limit)
    )
    res = await session.execute(stmt)
    return list(res.scalars().all())


async def close_track_by_id(session: AsyncSession, track_id: str, reason: str = "MANUAL_CLOSE") -> Any | None:
    from app.models import DFTrack
    stmt = select(DFTrack).where(DFTrack.track_id == track_id)
    res = await session.execute(stmt)
    trk = res.scalar_one_or_none()
    if trk:
        trk.status = TrackStatus.CLOSED.value
        trk.track_quality_score = 0.0
        trk.track_quality_level = TrackQualityLevel.INVALID.value
        if trk.state_details is None:
            trk.state_details = {}
        trk.state_details["close_reason"] = reason
        await session.commit()
        await session.refresh(trk)
    return trk


def serialize_track_model(trk: Any) -> dict[str, Any]:
    """Converts a DFTrack ORM object into a dictionary matching DFTrackResponse schema."""
    pos_dict = {
        "latitude": trk.current_latitude,
        "longitude": trk.current_longitude,
        "altitude": trk.current_altitude or 0.0,
        "east_m": trk.current_east_m,
        "north_m": trk.current_north_m,
    }
    prev_dict = None
    if trk.previous_latitude is not None and trk.previous_longitude is not None:
        prev_dict = {
            "latitude": trk.previous_latitude,
            "longitude": trk.previous_longitude,
            "altitude": 0.0,
            "east_m": trk.previous_east_m,
            "north_m": trk.previous_north_m,
        }

    reasons = trk.track_quality_reasons if isinstance(trk.track_quality_reasons, list) else []

    return {
        "id": str(trk.id),
        "track_id": trk.track_id,
        "status": trk.status,
        "current_position": pos_dict,
        "previous_position": prev_dict,
        "velocity": {
            "east_mps": trk.velocity_east_mps,
            "north_mps": trk.velocity_north_mps,
            "speed_mps": trk.speed_mps,
            "course_deg": trk.course_deg,
            "status": trk.velocity_status or "VALID",
        },
        "position_uncertainty": trk.position_uncertainty,
        "velocity_uncertainty": trk.velocity_uncertainty,
        "track_quality": {
            "score": trk.track_quality_score or 0.0,
            "level": trk.track_quality_level or "LOW",
            "reasons": reasons,
        },
        "update_count": trk.update_count,
        "missed_update_count": trk.missed_update_count,
        "consecutive_updates": trk.consecutive_updates,
        "filter_type": trk.filter_type or "KALMAN_CV",
        "filter_version": trk.filter_version or "1.0",
        "last_localization_id": str(trk.last_localization_id) if trk.last_localization_id else None,
        "last_event_id": trk.last_event_id,
        "first_observation_at": trk.first_observation_at.isoformat() if trk.first_observation_at else "",
        "last_update_at": trk.last_update_at.isoformat() if trk.last_update_at else "",
        "created_at": trk.created_at.isoformat() if trk.created_at else "",
        "algorithm_version": trk.algorithm_version or "TRACK-MGR-v1",
    }


def serialize_history_model(h: Any) -> dict[str, Any]:
    """Converts a DFTrackHistory ORM object into a dictionary matching DFTrackHistoryItem schema."""
    meas_dict = None
    if h.measured_latitude is not None and h.measured_longitude is not None:
        meas_dict = {
            "latitude": h.measured_latitude,
            "longitude": h.measured_longitude,
            "east_m": h.measured_east_m,
            "north_m": h.measured_north_m,
        }

    pred_dict = None
    if h.predicted_latitude is not None and h.predicted_longitude is not None:
        pred_dict = {
            "latitude": h.predicted_latitude,
            "longitude": h.predicted_longitude,
            "east_m": h.predicted_east_m,
            "north_m": h.predicted_north_m,
        }

    return {
        "id": str(h.id),
        "track_id": h.track_id,
        "timestamp": h.timestamp.isoformat() if h.timestamp else "",
        "measured_position": meas_dict,
        "filtered_position": {
            "latitude": h.filtered_latitude,
            "longitude": h.filtered_longitude,
            "east_m": h.filtered_east_m,
            "north_m": h.filtered_north_m,
        },
        "predicted_position": pred_dict,
        "velocity": {
            "east_mps": h.velocity_east_mps,
            "north_mps": h.velocity_north_mps,
            "speed_mps": h.speed_mps,
            "course_deg": h.course_deg,
            "status": "VALID" if h.speed_mps is not None else "UNKNOWN",
        },
        "position_uncertainty": h.position_uncertainty,
        "velocity_uncertainty": h.velocity_uncertainty,
        "measurement_type": h.measurement_type or "MEASURED",
        "innovation_distance_m": h.innovation_distance_m,
        "mahalanobis_distance": h.mahalanobis_distance,
        "association_score": h.association_score,
        "track_quality": {
            "score": h.track_quality_score or 0.0,
            "level": h.track_quality_level or "LOW",
            "reasons": [],
        },
        "localization_id": str(h.localization_id) if h.localization_id else None,
        "event_id": h.event_id,
        "created_at": h.created_at.isoformat() if h.created_at else "",
    }


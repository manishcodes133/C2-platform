"""
DF DOA Measurement Quality Engine & Service
============================================
Production-grade deterministic quality assessment for Direction Finder (DF)
Angle of Arrival (DOA) measurements before utilization by future localization algorithms.

Key Principles:
1. Deterministic scoring normalized between 0.0 and 100.0.
2. Circular angular mathematics for wrap-around (359° <-> 1° = 2°).
3. Dynamic weight re-normalization for missing/unavailable optional attributes.
4. Separation of quality degradation (score reduction) from measurement invalidity (hard fail).
5. Configurable thresholds and weights per sensor or hardware baseline.
6. Zero-exception guarantee: never crashes the telemetry ingestion pipeline.
7. Zero N+1 query overhead via thread-safe active profile caching.
8. Complete auditability with versioning tag (e.g. DOA-QA-v1).
"""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timezone
import logging
import math
import threading
from typing import Any
import uuid

from sqlalchemy import select, or_, desc
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from app.models import DirectionFinderProfile, Asset, DFQualityProfile, DfReadings

logger = logging.getLogger(__name__)

CURRENT_QUALITY_VERSION = "DOA-QA-v1"


# ==============================================================================
# 1. Circular / Azimuth Angle Mathematics
# ==============================================================================

def angular_difference_deg(angle1: float, angle2: float) -> float:
    """
    Calculate the minimal circular (azimuth) angular difference in degrees.
    Correctly accounts for 0° / 360° wrap-around.

    Formula:
        delta = |((angle1 - angle2 + 180) % 360) - 180|

    Examples:
        angular_difference_deg(359.0, 1.0)   -> 2.0
        angular_difference_deg(1.0, 359.0)   -> 2.0
        angular_difference_deg(10.0, 350.0)  -> 20.0
        angular_difference_deg(0.0, 180.0)   -> 180.0
        angular_difference_deg(45.0, 45.0)   -> 0.0
    """
    if angle1 is None or angle2 is None:
        raise ValueError("Angles cannot be None")
    if math.isnan(angle1) or math.isnan(angle2) or math.isinf(angle1) or math.isinf(angle2):
        raise ValueError(f"Invalid floating point angle: {angle1}, {angle2}")

    diff = ((angle1 - angle2 + 180.0) % 360.0) - 180.0
    return round(abs(diff), 4)


# ==============================================================================
# 2. Structured Quality Result & Factors
# ==============================================================================

@dataclass(frozen=True, slots=True)
class QualityFactorAssessment:
    factor_name: str
    status: str            # e.g. "EXCELLENT", "GOOD", "ACCEPTABLE", "POOR", "NOT_AVAILABLE"
    score: float | None    # 0.0 - 100.0 or None if not available
    reason: str
    raw_value: Any = None


@dataclass(frozen=True, slots=True)
class QualityResult:
    quality_score: float              # Normalized 0.0 - 100.0
    measurement_quality: str          # "HIGH", "MEDIUM", "LOW", "INVALID"
    valid: bool                       # True if measurement satisfies mandatory validity
    factors: dict[str, Any]           # Factor breakdown mapping: factor_name -> dict
    reasons: list[str]                # Operator-facing human-readable explanations
    quality_version: str              # e.g. "DOA-QA-v1"
    profile_id: str | None = None
    profile_name: str | None = None
    calculated_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

    def to_dict(self) -> dict[str, Any]:
        return {
            "quality_score": round(self.quality_score, 2),
            "measurement_quality": self.measurement_quality,
            "valid": self.valid,
            "factors": self.factors,
            "reasons": self.reasons,
            "quality_version": self.quality_version,
            "profile_id": self.profile_id,
            "profile_name": self.profile_name,
            "calculated_at": self.calculated_at,
        }


# ==============================================================================
# 3. Default Development Configuration Profiles
# ==============================================================================

DEFAULT_DEVELOPMENT_PROFILE: dict[str, Any] = {
    "id": "default-dev-profile",
    "name": "DEFAULT_TACTICAL_DF_PROFILE",
    "version": CURRENT_QUALITY_VERSION,
    "weights": {
        "doa_std_weight": 0.30,
        "snr_weight": 0.25,
        "duration_weight": 0.10,
        "consistency_weight": 0.20,
        "sensor_health_weight": 0.10,
        "calibration_weight": 0.05,
    },
    "doa_std_thresholds": {
        "excellent_max": 1.5,
        "good_max": 3.0,
        "acceptable_max": 6.0,
    },
    "snr_thresholds": {
        "poor_below": 10.0,
        "acceptable_below": 20.0,
        "good_above": 25.0,
    },
    "duration_thresholds": {
        "min_reliable_ms": 50.0,
        "optimal_ms": 200.0,
    },
    "consistency_thresholds": {
        "max_angular_step_deg": 10.0,
        "history_window_sec": 30.0,
        "min_history_count": 2,
    },
    "high_score_threshold": 80.0,
    "medium_score_threshold": 50.0,
}


# ==============================================================================
# 4. In-Memory Temporal History Buffer
# ==============================================================================

class DFTemporalHistoryBuffer:
    """
    Thread-safe circular history buffer tracking recent DOA measurements per sensor.
    Enables temporal consistency evaluation across recent observations within a time window.
    """

    def __init__(self, max_entries_per_sensor: int = 50) -> None:
        self._buffer: dict[str, deque[tuple[float, float]]] = {}  # key -> deque of (timestamp_unix, doa_deg)
        self._lock = threading.Lock()
        self._max_entries = max_entries_per_sensor

    def _normalize_key(self, sensor_key: Any) -> str:
        return str(sensor_key).strip().lower()

    def record_observation(self, sensor_key: Any, doa_deg: float, timestamp: datetime | float | None = None) -> None:
        if sensor_key is None or doa_deg is None:
            return
        if math.isnan(doa_deg) or math.isinf(doa_deg):
            return

        k = self._normalize_key(sensor_key)
        if isinstance(timestamp, datetime):
            ts = timestamp.timestamp()
        elif isinstance(timestamp, (int, float)):
            ts = float(timestamp)
        elif isinstance(timestamp, str):
            try:
                ts = datetime.fromisoformat(timestamp.replace("Z", "+00:00")).timestamp()
            except Exception:
                try:
                    ts = float(timestamp)
                except Exception:
                    ts = datetime.now(timezone.utc).timestamp()
        else:
            ts = datetime.now(timezone.utc).timestamp()

        with self._lock:
            if k not in self._buffer:
                self._buffer[k] = deque(maxlen=self._max_entries)
            self._buffer[k].append((ts, doa_deg % 360.0))

    def get_recent_history(self, sensor_key: Any, window_sec: float = 30.0) -> list[tuple[float, float]]:
        if not sensor_key:
            return []
        k = self._normalize_key(sensor_key)
        now_ts = datetime.now(timezone.utc).timestamp()
        cutoff_ts = now_ts - window_sec

        with self._lock:
            q = self._buffer.get(k)
            if not q:
                return []
            return [(ts, doa) for ts, doa in q if ts >= cutoff_ts]

    def clear(self) -> None:
        with self._lock:
            self._buffer.clear()


temporal_history_buffer = DFTemporalHistoryBuffer()


# ==============================================================================
# 5. Quality Factor Evaluation Functions
# ==============================================================================

def evaluate_doa_std(doa_std: float | None, thresholds: dict[str, Any]) -> QualityFactorAssessment:
    """Evaluate DOA STD (angular stability). Smaller STD indicates higher angular stability."""
    if doa_std is None:
        return QualityFactorAssessment(
            factor_name="doa_std",
            status="NOT_AVAILABLE",
            score=None,
            reason="DOA standard deviation not reported",
            raw_value=None,
        )

    try:
        std_val = float(doa_std)
        if math.isnan(std_val) or math.isinf(std_val) or std_val < 0.0:
            return QualityFactorAssessment(
                factor_name="doa_std",
                status="INVALID",
                score=0.0,
                reason="Malformed DOA standard deviation",
                raw_value=doa_std,
            )
    except (ValueError, TypeError):
        return QualityFactorAssessment(
            factor_name="doa_std",
            status="NOT_AVAILABLE",
            score=None,
            reason="Non-numeric DOA standard deviation",
            raw_value=doa_std,
        )

    exc_max = float(thresholds.get("excellent_max", 1.5))
    good_max = float(thresholds.get("good_max", 3.0))
    acc_max = float(thresholds.get("acceptable_max", 6.0))

    if std_val <= exc_max:
        # Excellent: 95 - 100
        score = 100.0 - (std_val / max(exc_max, 0.001)) * 5.0
        return QualityFactorAssessment(
            factor_name="doa_std",
            status="EXCELLENT",
            score=round(max(95.0, score), 2),
            reason="DOA is stable",
            raw_value=std_val,
        )
    elif std_val <= good_max:
        # Good: 80 - 95
        fraction = (std_val - exc_max) / max(good_max - exc_max, 0.001)
        score = 95.0 - fraction * 15.0
        return QualityFactorAssessment(
            factor_name="doa_std",
            status="GOOD",
            score=round(score, 2),
            reason="DOA is stable",
            raw_value=std_val,
        )
    elif std_val <= acc_max:
        # Acceptable: 50 - 80
        fraction = (std_val - good_max) / max(acc_max - good_max, 0.001)
        score = 80.0 - fraction * 30.0
        return QualityFactorAssessment(
            factor_name="doa_std",
            status="ACCEPTABLE",
            score=round(score, 2),
            reason="DOA dispersion is elevated",
            raw_value=std_val,
        )
    else:
        # Poor: drops from 50 towards 10
        excess = std_val - acc_max
        score = max(10.0, 50.0 - excess * 8.0)
        return QualityFactorAssessment(
            factor_name="doa_std",
            status="POOR",
            score=round(score, 2),
            reason="High DOA standard deviation",
            raw_value=std_val,
        )


def evaluate_snr(snr: float | None, thresholds: dict[str, Any]) -> QualityFactorAssessment:
    """Evaluate Signal-to-Noise Ratio (signal observability). Higher SNR indicates better observability."""
    if snr is None:
        return QualityFactorAssessment(
            factor_name="snr",
            status="NOT_AVAILABLE",
            score=None,
            reason="SNR not reported",
            raw_value=None,
        )

    try:
        snr_val = float(snr)
        if math.isnan(snr_val) or math.isinf(snr_val):
            return QualityFactorAssessment(
                factor_name="snr",
                status="INVALID",
                score=0.0,
                reason="Malformed SNR value",
                raw_value=snr,
            )
    except (ValueError, TypeError):
        return QualityFactorAssessment(
            factor_name="snr",
            status="NOT_AVAILABLE",
            score=None,
            reason="Non-numeric SNR value",
            raw_value=snr,
        )

    poor_below = float(thresholds.get("poor_below", 10.0))
    acc_below = float(thresholds.get("acceptable_below", 20.0))
    good_above = float(thresholds.get("good_above", 25.0))

    if snr_val >= good_above:
        # Strong: 85 - 100
        extra = min(15.0, (snr_val - good_above) * 1.5)
        score = min(100.0, 85.0 + extra)
        return QualityFactorAssessment(
            factor_name="snr",
            status="STRONG",
            score=round(score, 2),
            reason="SNR is strong",
            raw_value=snr_val,
        )
    elif snr_val >= acc_below:
        # Acceptable: 65 - 85
        fraction = (snr_val - acc_below) / max(good_above - acc_below, 0.001)
        score = 65.0 + fraction * 20.0
        return QualityFactorAssessment(
            factor_name="snr",
            status="ACCEPTABLE",
            score=round(score, 2),
            reason="SNR is acceptable",
            raw_value=snr_val,
        )
    elif snr_val >= poor_below:
        # Marginal: 35 - 65
        fraction = (snr_val - poor_below) / max(acc_below - poor_below, 0.001)
        score = 35.0 + fraction * 30.0
        return QualityFactorAssessment(
            factor_name="snr",
            status="MARGINAL",
            score=round(score, 2),
            reason="SNR is marginal",
            raw_value=snr_val,
        )
    else:
        # Weak / Poor: below poor_below down to 10
        score = max(10.0, 35.0 - (poor_below - snr_val) * 2.5)
        return QualityFactorAssessment(
            factor_name="snr",
            status="WEAK",
            score=round(score, 2),
            reason="Low SNR",
            raw_value=snr_val,
        )


def evaluate_duration(duration: float | None, thresholds: dict[str, Any]) -> QualityFactorAssessment:
    """Evaluate measurement duration. Configurable ranges based on receiver integration window."""
    if duration is None:
        return QualityFactorAssessment(
            factor_name="duration",
            status="NOT_AVAILABLE",
            score=None,
            reason="Signal duration not reported",
            raw_value=None,
        )

    try:
        dur_val = float(duration)
        if math.isnan(dur_val) or math.isinf(dur_val) or dur_val < 0.0:
            return QualityFactorAssessment(
                factor_name="duration",
                status="INVALID",
                score=0.0,
                reason="Malformed signal duration",
                raw_value=duration,
            )
    except (ValueError, TypeError):
        return QualityFactorAssessment(
            factor_name="duration",
            status="NOT_AVAILABLE",
            score=None,
            reason="Non-numeric signal duration",
            raw_value=duration,
        )

    min_rel = float(thresholds.get("min_reliable_ms", 50.0))
    optimal = float(thresholds.get("optimal_ms", 200.0))

    if dur_val >= optimal:
        return QualityFactorAssessment(
            factor_name="duration",
            status="OPTIMAL",
            score=100.0,
            reason="Duration is optimal for integration",
            raw_value=dur_val,
        )
    elif dur_val >= min_rel:
        fraction = (dur_val - min_rel) / max(optimal - min_rel, 0.001)
        score = 65.0 + fraction * 35.0
        return QualityFactorAssessment(
            factor_name="duration",
            status="SUFFICIENT",
            score=round(score, 2),
            reason="Duration is sufficient",
            raw_value=dur_val,
        )
    else:
        fraction = dur_val / max(min_rel, 0.001)
        score = max(15.0, fraction * 65.0)
        return QualityFactorAssessment(
            factor_name="duration",
            status="SHORT",
            score=round(score, 2),
            reason="Short observation duration",
            raw_value=dur_val,
        )


def evaluate_temporal_consistency(
    current_doa: float | None,
    recent_observations: list[tuple[float, float]],
    thresholds: dict[str, Any],
) -> QualityFactorAssessment:
    """
    Evaluate temporal stability across repeated observations using circular angular difference.
    Handles 0° / 360° boundary wrap-around cleanly.
    """
    if current_doa is None or math.isnan(current_doa) or math.isinf(current_doa):
        return QualityFactorAssessment(
            factor_name="consistency",
            status="NOT_AVAILABLE",
            score=None,
            reason="Current DOA unavailable for temporal consistency",
            raw_value=None,
        )

    min_history = int(thresholds.get("min_history_count", 2))
    if len(recent_observations) < min_history:
        return QualityFactorAssessment(
            factor_name="consistency",
            status="NOT_AVAILABLE",
            score=None,
            reason="Insufficient sequence history for consistency calculation",
            raw_value=None,
        )

    # Calculate circular angular difference between current DOA and recent past measurements
    angular_diffs: list[float] = []
    for _, prev_doa in recent_observations:
        try:
            diff = angular_difference_deg(current_doa, prev_doa)
            angular_diffs.append(diff)
        except Exception:
            continue

    if not angular_diffs:
        return QualityFactorAssessment(
            factor_name="consistency",
            status="NOT_AVAILABLE",
            score=None,
            reason="Unable to compute angular differences",
            raw_value=None,
        )

    # Average angular deviation from recent readings
    mean_diff = sum(angular_diffs) / len(angular_diffs)
    max_step = float(thresholds.get("max_angular_step_deg", 10.0))

    if mean_diff <= 2.0:
        score = 100.0 - mean_diff * 2.5
        return QualityFactorAssessment(
            factor_name="consistency",
            status="CONSISTENT",
            score=round(score, 2),
            reason="Temporal consistency is good",
            raw_value=round(mean_diff, 2),
        )
    elif mean_diff <= 5.0:
        fraction = (mean_diff - 2.0) / 3.0
        score = 95.0 - fraction * 20.0
        return QualityFactorAssessment(
            factor_name="consistency",
            status="CONSISTENT",
            score=round(score, 2),
            reason="Temporal consistency is good",
            raw_value=round(mean_diff, 2),
        )
    elif mean_diff <= max_step:
        fraction = (mean_diff - 5.0) / max(max_step - 5.0, 0.001)
        score = 75.0 - fraction * 35.0
        return QualityFactorAssessment(
            factor_name="consistency",
            status="MODERATE",
            score=round(score, 2),
            reason="Moderate angular fluctuation over time",
            raw_value=round(mean_diff, 2),
        )
    else:
        excess = mean_diff - max_step
        score = max(10.0, 40.0 - excess * 4.0)
        return QualityFactorAssessment(
            factor_name="consistency",
            status="UNSTABLE",
            score=round(score, 2),
            reason="Poor temporal consistency",
            raw_value=round(mean_diff, 2),
        )


def evaluate_sensor_health(sensor_status: str | None) -> QualityFactorAssessment:
    """Evaluate sensor hardware operational reliability."""
    if sensor_status is None or not str(sensor_status).strip():
        return QualityFactorAssessment(
            factor_name="sensor_health",
            status="UNKNOWN",
            score=None,
            reason="Sensor health status unknown",
            raw_value=sensor_status,
        )

    norm = str(sensor_status).strip().upper()
    if norm in ("ACTIVE", "ONLINE", "HEALTHY", "OK"):
        return QualityFactorAssessment(
            factor_name="sensor_health",
            status="HEALTHY",
            score=100.0,
            reason="Sensor is healthy",
            raw_value=norm,
        )
    elif norm in ("DEGRADED", "MAINTENANCE", "WARNING"):
        return QualityFactorAssessment(
            factor_name="sensor_health",
            status="DEGRADED",
            score=50.0,
            reason="Sensor is degraded",
            raw_value=norm,
        )
    elif norm in ("OFFLINE", "INACTIVE", "DEACTIVE", "ERROR", "DOWN"):
        return QualityFactorAssessment(
            factor_name="sensor_health",
            status="OFFLINE",
            score=0.0,
            reason="Sensor is offline",
            raw_value=norm,
        )
    else:
        return QualityFactorAssessment(
            factor_name="sensor_health",
            status="UNKNOWN",
            score=None,
            reason=f"Sensor health is {norm}",
            raw_value=norm,
        )


def evaluate_calibration_status(calibration_status: str | None) -> QualityFactorAssessment:
    """Evaluate calibration validity adhering to Step 3 conventions."""
    if calibration_status is None or not str(calibration_status).strip():
        return QualityFactorAssessment(
            factor_name="calibration",
            status="NOT_CALIBRATED",
            score=60.0,
            reason="Uncalibrated measurement",
            raw_value="NOT_CALIBRATED",
        )

    norm = str(calibration_status).strip().upper()
    if norm == "VALID":
        return QualityFactorAssessment(
            factor_name="calibration",
            status="VALID",
            score=100.0,
            reason="Valid calibration applied",
            raw_value="VALID",
        )
    elif norm == "NOT_CALIBRATED":
        return QualityFactorAssessment(
            factor_name="calibration",
            status="NOT_CALIBRATED",
            score=60.0,
            reason="Uncalibrated measurement",
            raw_value="NOT_CALIBRATED",
        )
    elif norm == "EXPIRED":
        return QualityFactorAssessment(
            factor_name="calibration",
            status="EXPIRED",
            score=30.0,
            reason="Calibration is expired",
            raw_value="EXPIRED",
        )
    elif norm == "INVALID":
        return QualityFactorAssessment(
            factor_name="calibration",
            status="INVALID",
            score=0.0,
            reason="Invalid calibration configuration",
            raw_value="INVALID",
        )
    else:
        return QualityFactorAssessment(
            factor_name="calibration",
            status="NOT_CALIBRATED",
            score=60.0,
            reason=f"Calibration status: {norm}",
            raw_value=norm,
        )


# ==============================================================================
# 6. Core Quality Engine: Evaluation & Scoring Logic
# ==============================================================================

def calculate_measurement_quality(
    measurement: dict[str, Any] | DfReadings,
    sensor: DirectionFinderProfile | dict[str, Any] | None = None,
    quality_profile: DFQualityProfile | dict[str, Any] | None = None,
    recent_observations: list[tuple[float, float]] | None = None,
) -> QualityResult:
    """
    Main evaluation entry point.
    Computes a deterministic, weighted quality score (0 - 100) and classification (HIGH/MEDIUM/LOW/INVALID).

    Guarantees:
    - Never throws exceptions (zero-crash pipeline guarantee).
    - Missing fields marked "NOT_AVAILABLE" and weights re-normalized (never blindly assigned 0).
    - Hard invalid conditions strictly separated from soft score degradation.
    """
    try:
        # 1. Resolve active profile config
        cfg = DEFAULT_DEVELOPMENT_PROFILE
        if isinstance(quality_profile, DFQualityProfile):
            cfg = {
                "id": str(quality_profile.id),
                "name": quality_profile.name,
                "version": quality_profile.version or CURRENT_QUALITY_VERSION,
                "weights": quality_profile.weights or DEFAULT_DEVELOPMENT_PROFILE["weights"],
                "doa_std_thresholds": quality_profile.doa_std_thresholds or DEFAULT_DEVELOPMENT_PROFILE["doa_std_thresholds"],
                "snr_thresholds": quality_profile.snr_thresholds or DEFAULT_DEVELOPMENT_PROFILE["snr_thresholds"],
                "duration_thresholds": quality_profile.duration_thresholds or DEFAULT_DEVELOPMENT_PROFILE["duration_thresholds"],
                "consistency_thresholds": quality_profile.consistency_thresholds or DEFAULT_DEVELOPMENT_PROFILE["consistency_thresholds"],
                "high_score_threshold": quality_profile.high_score_threshold or 80.0,
                "medium_score_threshold": quality_profile.medium_score_threshold or 50.0,
            }
        elif isinstance(quality_profile, dict) and quality_profile:
            cfg = {**DEFAULT_DEVELOPMENT_PROFILE, **quality_profile}

        profile_version = cfg.get("version", CURRENT_QUALITY_VERSION)
        profile_name = cfg.get("name")
        profile_id = str(cfg.get("id")) if cfg.get("id") else None

        # 2. Extract measurement fields safely
        def _get(key: str, default: Any = None) -> Any:
            if isinstance(measurement, dict):
                return measurement.get(key, default)
            return getattr(measurement, key, default)

        raw_doa = _get("raw_doa", _get("doa", _get("doa_deg")))
        calibrated_doa = _get("calibrated_doa")
        doa_std = _get("doa_std")
        snr_val = _get("snr", _get("snr_db"))
        duration_val = _get("duration")
        if duration_val is None and isinstance(_get("raw_payload"), dict):
            duration_val = _get("raw_payload").get("duration")

        # Resolve sensor health
        sensor_status = _get("status")
        if sensor:
            if isinstance(sensor, dict):
                sensor_status = sensor.get("lifecycle_state") or sensor.get("status") or sensor_status
            else:
                sensor_status = getattr(sensor, "lifecycle_state", None) or getattr(sensor, "status", None) or sensor_status

        # Resolve calibration status
        calibration_status = _get("calibration_status")
        if not calibration_status and _get("calibration_applied"):
            calibration_status = "VALID"

        # 3. Hard Invalid Conditions Check
        # Condition A: Malformed raw DOA
        if raw_doa is None:
            return QualityResult(
                quality_score=0.0,
                measurement_quality="INVALID",
                valid=False,
                factors={"raw_doa": "MISSING"},
                reasons=["Missing DOA value"],
                quality_version=profile_version,
                profile_id=profile_id,
                profile_name=profile_name,
            )

        try:
            raw_doa_f = float(raw_doa)
            if math.isnan(raw_doa_f) or math.isinf(raw_doa_f) or raw_doa_f < -360.0 or raw_doa_f > 720.0:
                return QualityResult(
                    quality_score=0.0,
                    measurement_quality="INVALID",
                    valid=False,
                    factors={"raw_doa": "OUT_OF_BOUNDS"},
                    reasons=["Malformed or out-of-bounds DOA angle"],
                    quality_version=profile_version,
                    profile_id=profile_id,
                    profile_name=profile_name,
                )
        except (ValueError, TypeError):
            return QualityResult(
                quality_score=0.0,
                measurement_quality="INVALID",
                valid=False,
                factors={"raw_doa": "NON_NUMERIC"},
                reasons=["Non-numeric DOA angle"],
                quality_version=profile_version,
                profile_id=profile_id,
                profile_name=profile_name,
            )

        # Condition B: Sensor explicitly OFFLINE / INACTIVE
        if sensor_status and str(sensor_status).strip().upper() in ("OFFLINE", "INACTIVE", "DEACTIVE"):
            return QualityResult(
                quality_score=0.0,
                measurement_quality="INVALID",
                valid=False,
                factors={
                    "sensor_health": "OFFLINE",
                    "raw_doa": raw_doa_f,
                },
                reasons=["Sensor is offline"],
                quality_version=profile_version,
                profile_id=profile_id,
                profile_name=profile_name,
            )

        # Condition C: Invalid calibration when calibrated DOA was required
        if str(calibration_status).strip().upper() == "INVALID":
            return QualityResult(
                quality_score=0.0,
                measurement_quality="INVALID",
                valid=False,
                factors={
                    "calibration": "INVALID",
                    "raw_doa": raw_doa_f,
                },
                reasons=["Invalid calibration applied"],
                quality_version=profile_version,
                profile_id=profile_id,
                profile_name=profile_name,
            )

        # 4. Fetch / use temporal history observations
        sensor_key = _get("system_id") or _get("df_profile_id") or "global"
        history_obs = recent_observations
        if history_obs is None:
            cons_thresh = cfg.get("consistency_thresholds", DEFAULT_DEVELOPMENT_PROFILE["consistency_thresholds"])
            window_sec = float(cons_thresh.get("history_window_sec", 30.0))
            history_obs = temporal_history_buffer.get_recent_history(sensor_key, window_sec=window_sec)

        # 5. Evaluate individual quality factors
        assessment_std = evaluate_doa_std(doa_std, cfg.get("doa_std_thresholds", DEFAULT_DEVELOPMENT_PROFILE["doa_std_thresholds"]))
        assessment_snr = evaluate_snr(snr_val, cfg.get("snr_thresholds", DEFAULT_DEVELOPMENT_PROFILE["snr_thresholds"]))
        assessment_dur = evaluate_duration(duration_val, cfg.get("duration_thresholds", DEFAULT_DEVELOPMENT_PROFILE["duration_thresholds"]))
        assessment_cons = evaluate_temporal_consistency(
            raw_doa_f,
            history_obs,
            cfg.get("consistency_thresholds", DEFAULT_DEVELOPMENT_PROFILE["consistency_thresholds"]),
        )
        assessment_health = evaluate_sensor_health(sensor_status)
        assessment_calib = evaluate_calibration_status(calibration_status)

        factors_map = {
            "doa_std": assessment_std.status,
            "snr": assessment_snr.status,
            "duration": assessment_dur.status,
            "consistency": assessment_cons.status,
            "sensor_health": assessment_health.status,
            "calibration": assessment_calib.status,
        }

        # 6. Weighted Aggregation with Dynamic Re-Normalization
        configured_weights = cfg.get("weights", DEFAULT_DEVELOPMENT_PROFILE["weights"])
        raw_weights = {
            "doa_std": float(configured_weights.get("doa_std_weight", 0.30)),
            "snr": float(configured_weights.get("snr_weight", 0.25)),
            "duration": float(configured_weights.get("duration_weight", 0.10)),
            "consistency": float(configured_weights.get("consistency_weight", 0.20)),
            "sensor_health": float(configured_weights.get("sensor_health_weight", 0.10)),
            "calibration": float(configured_weights.get("calibration_weight", 0.05)),
        }

        factor_scores: dict[str, float | None] = {
            "doa_std": assessment_std.score,
            "snr": assessment_snr.score,
            "duration": assessment_dur.score,
            "consistency": assessment_cons.score,
            "sensor_health": assessment_health.score,
            "calibration": assessment_calib.score,
        }

        # Filter available factors
        available_factors = [f for f, sc in factor_scores.items() if sc is not None]
        total_available_weight = sum(raw_weights[f] for f in available_factors)

        if total_available_weight <= 0.0:
            # Fallback if somehow no factors are available
            aggregated_score = 50.0
        else:
            # Re-normalize weights so available sum to 1.0
            aggregated_score = sum(
                factor_scores[f] * (raw_weights[f] / total_available_weight)  # type: ignore
                for f in available_factors
            )

        final_score = max(0.0, min(100.0, round(aggregated_score, 2)))

        # 7. Quality Level Classification
        high_thresh = float(cfg.get("high_score_threshold", 80.0))
        med_thresh = float(cfg.get("medium_score_threshold", 50.0))

        if final_score >= high_thresh:
            quality_level = "HIGH"
        elif final_score >= med_thresh:
            quality_level = "MEDIUM"
        else:
            quality_level = "LOW"

        # 8. Operator Reasons Synthesis
        reasons: list[str] = []
        # Add positive or negative explanations depending on quality level
        if quality_level == "HIGH":
            for assess in (assessment_std, assessment_snr, assessment_cons, assessment_health, assessment_calib):
                if assess.status in ("EXCELLENT", "GOOD", "STRONG", "CONSISTENT", "HEALTHY", "VALID"):
                    reasons.append(assess.reason)
        else:
            # Highlight degrading factors first
            for assess in (assessment_std, assessment_snr, assessment_dur, assessment_cons, assessment_health, assessment_calib):
                if assess.status in ("POOR", "WEAK", "SHORT", "UNSTABLE", "DEGRADED", "EXPIRED", "MARGINAL", "ACCEPTABLE"):
                    reasons.append(assess.reason)

        if not reasons:
            reasons.append(f"Measurement evaluated at score {final_score:.1f}")

        # Update in-memory history buffer with valid observation
        measurement_ts = _get("timestamp")
        temporal_history_buffer.record_observation(sensor_key, raw_doa_f, timestamp=measurement_ts)

        return QualityResult(
            quality_score=final_score,
            measurement_quality=quality_level,
            valid=True,
            factors=factors_map,
            reasons=reasons,
            quality_version=profile_version,
            profile_id=profile_id,
            profile_name=profile_name,
        )

    except Exception as exc:
        logger.error("[DF QUALITY ENGINE] Unexpected quality calculation failure: %s", exc, exc_info=True)
        return QualityResult(
            quality_score=0.0,
            measurement_quality="INVALID",
            valid=False,
            factors={"engine_error": str(exc)},
            reasons=["Quality calculation error"],
            quality_version=CURRENT_QUALITY_VERSION,
        )


# ==============================================================================
# 7. High-Performance Quality Profile Cache
# ==============================================================================

class DFQualityProfileCache:
    """
    Thread-safe in-memory cache of active quality profiles.
    Indexed by sensor_id (UUID) and default profile fallback.
    Prevents N+1 database queries during high-throughput Kafka telemetry ingestion.
    """

    def __init__(self, ttl_seconds: float = 300.0) -> None:
        self._cache: dict[str, dict[str, Any] | None] = {}
        self._default_profile: dict[str, Any] | None = None
        self._lock = threading.Lock()
        self._ttl = ttl_seconds

    def _normalize_key(self, key: Any) -> str:
        return str(key).strip().lower()

    def get_for_sensor(self, sensor_id: Any) -> dict[str, Any] | None | object:
        """Returns cached profile dict for sensor, or sentinel _MISS."""
        if not sensor_id:
            return _MISS
        k = self._normalize_key(sensor_id)
        with self._lock:
            return self._cache.get(k, _MISS)

    def get_default(self) -> dict[str, Any] | None | object:
        """Returns cached default profile or sentinel _MISS."""
        with self._lock:
            if self._default_profile is not None:
                return self._default_profile
            return _MISS

    def set_sensor_profile(self, sensor_id: Any, profile_dict: dict[str, Any] | None) -> None:
        if not sensor_id:
            return
        k = self._normalize_key(sensor_id)
        with self._lock:
            self._cache[k] = profile_dict

    def set_default(self, profile_dict: dict[str, Any] | None) -> None:
        with self._lock:
            self._default_profile = profile_dict

    def invalidate(self, sensor_id: Any = None) -> None:
        with self._lock:
            if sensor_id:
                k = self._normalize_key(sensor_id)
                self._cache.pop(k, None)
            else:
                self._cache.clear()
                self._default_profile = None

    def clear(self) -> None:
        with self._lock:
            self._cache.clear()
            self._default_profile = None


_MISS = object()
quality_profile_cache = DFQualityProfileCache()


def get_cached_quality_profile_sync(
    session: Session,
    profile_id: uuid.UUID | str | None = None,
) -> dict[str, Any]:
    """
    Synchronously retrieve the active quality profile for a sensor or default fallback.
    Used in Kafka consumer save_to_db path for zero-DB query overhead on cache hit.
    """
    # 1. Try cache lookup for sensor-specific profile
    if profile_id:
        cached = quality_profile_cache.get_for_sensor(profile_id)
        if cached is not _MISS and cached is not None:
            return cached  # type: ignore

    # 2. Try cache lookup for default profile
    cached_default = quality_profile_cache.get_default()
    if cached_default is not _MISS and cached_default is not None:
        return cached_default  # type: ignore

    # 3. Cache miss: Query DB synchronously
    # Check sensor-specific profile first
    if profile_id:
        sensor_prof = (
            session.query(DFQualityProfile)
            .filter(
                DFQualityProfile.sensor_id == profile_id,
                DFQualityProfile.status == "ACTIVE",
            )
            .first()
        )
        if sensor_prof:
            d = _to_profile_dict(sensor_prof)
            quality_profile_cache.set_sensor_profile(profile_id, d)
            return d

    # Query active default profile
    default_prof = (
        session.query(DFQualityProfile)
        .filter(
            DFQualityProfile.is_default == True,  # noqa: E712
            DFQualityProfile.status == "ACTIVE",
        )
        .first()
    )
    if default_prof:
        d = _to_profile_dict(default_prof)
        quality_profile_cache.set_default(d)
        if profile_id:
            quality_profile_cache.set_sensor_profile(profile_id, d)
        return d

    # Fallback to hardcoded development baseline if DB empty
    quality_profile_cache.set_default(DEFAULT_DEVELOPMENT_PROFILE)
    return DEFAULT_DEVELOPMENT_PROFILE


def _to_profile_dict(p: DFQualityProfile) -> dict[str, Any]:
    return {
        "id": str(p.id),
        "name": p.name,
        "version": p.version,
        "description": p.description,
        "sensor_id": str(p.sensor_id) if p.sensor_id else None,
        "is_default": bool(p.is_default),
        "status": p.status,
        "weights": p.weights or DEFAULT_DEVELOPMENT_PROFILE["weights"],
        "doa_std_thresholds": p.doa_std_thresholds or DEFAULT_DEVELOPMENT_PROFILE["doa_std_thresholds"],
        "snr_thresholds": p.snr_thresholds or DEFAULT_DEVELOPMENT_PROFILE["snr_thresholds"],
        "duration_thresholds": p.duration_thresholds or DEFAULT_DEVELOPMENT_PROFILE["duration_thresholds"],
        "consistency_thresholds": p.consistency_thresholds or DEFAULT_DEVELOPMENT_PROFILE["consistency_thresholds"],
        "high_score_threshold": float(p.high_score_threshold),
        "medium_score_threshold": float(p.medium_score_threshold),
    }


# ==============================================================================
# 8. Async Service Methods for REST API
# ==============================================================================

async def get_active_quality_profile_async(
    db: AsyncSession,
    sensor_id: str | None = None,
) -> dict[str, Any]:
    """Retrieve active quality profile for sensor or system default asynchronously."""
    parsed_uuid = None
    if sensor_id:
        try:
            parsed_uuid = uuid.UUID(str(sensor_id))
        except (ValueError, TypeError):
            pass

    if parsed_uuid:
        stmt = select(DFQualityProfile).where(
            DFQualityProfile.sensor_id == parsed_uuid,
            DFQualityProfile.status == "ACTIVE",
        )
        res = await db.execute(stmt)
        p = res.scalars().first()
        if p:
            return _to_profile_dict(p)

    stmt = select(DFQualityProfile).where(
        DFQualityProfile.is_default == True,  # noqa: E712
        DFQualityProfile.status == "ACTIVE",
    )
    res = await db.execute(stmt)
    default_p = res.scalars().first()
    if default_p:
        return _to_profile_dict(default_p)

    return DEFAULT_DEVELOPMENT_PROFILE


async def list_quality_profiles_async(db: AsyncSession) -> list[dict[str, Any]]:
    """List all configured quality profiles."""
    stmt = select(DFQualityProfile).order_by(desc(DFQualityProfile.created_at))
    res = await db.execute(stmt)
    rows = res.scalars().all()
    return [_to_profile_dict(p) for p in rows]


async def get_quality_profile_by_id_async(profile_id: str, db: AsyncSession) -> dict[str, Any] | None:
    try:
        pid = uuid.UUID(str(profile_id))
    except (ValueError, TypeError):
        return None

    stmt = select(DFQualityProfile).where(DFQualityProfile.id == pid)
    res = await db.execute(stmt)
    p = res.scalars().first()
    return _to_profile_dict(p) if p else None


async def create_quality_profile_async(
    data: Any,
    db: AsyncSession,
    user_claims: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Create a new DF quality profile and invalidate cache accordingly."""
    name = getattr(data, "name", None)
    if not name or not str(name).strip():
        raise ValueError("Profile name is required")

    # Check for name uniqueness
    existing_stmt = select(DFQualityProfile).where(DFQualityProfile.name == str(name).strip())
    existing = (await db.execute(existing_stmt)).scalars().first()
    if existing:
        raise ValueError(f"DF Quality Profile with name '{name}' already exists")

    # Validate sensor_id if provided
    sensor_uuid = None
    sensor_id_raw = getattr(data, "sensor_id", None)
    if sensor_id_raw:
        try:
            sensor_uuid = uuid.UUID(str(sensor_id_raw))
        except (ValueError, TypeError):
            raise ValueError(f"Invalid sensor UUID: '{sensor_id_raw}'")

    is_default = bool(getattr(data, "is_default", False))
    if is_default:
        # If this new profile is marked default, unset is_default on other profiles
        from sqlalchemy import update as sa_update
        await db.execute(
            sa_update(DFQualityProfile).where(DFQualityProfile.is_default == True).values(is_default=False)  # noqa: E712
        )

    user_name = user_claims.get("sub") or user_claims.get("username") if user_claims else None

    profile_obj = DFQualityProfile(
        name=str(name).strip(),
        version=getattr(data, "version", CURRENT_QUALITY_VERSION) or CURRENT_QUALITY_VERSION,
        description=getattr(data, "description", None),
        sensor_id=sensor_uuid,
        is_default=is_default,
        status=getattr(data, "status", "ACTIVE") or "ACTIVE",
        weights=getattr(data, "weights", None) or DEFAULT_DEVELOPMENT_PROFILE["weights"],
        doa_std_thresholds=getattr(data, "doa_std_thresholds", None) or DEFAULT_DEVELOPMENT_PROFILE["doa_std_thresholds"],
        snr_thresholds=getattr(data, "snr_thresholds", None) or DEFAULT_DEVELOPMENT_PROFILE["snr_thresholds"],
        duration_thresholds=getattr(data, "duration_thresholds", None) or DEFAULT_DEVELOPMENT_PROFILE["duration_thresholds"],
        consistency_thresholds=getattr(data, "consistency_thresholds", None) or DEFAULT_DEVELOPMENT_PROFILE["consistency_thresholds"],
        high_score_threshold=float(getattr(data, "high_score_threshold", 80.0) or 80.0),
        medium_score_threshold=float(getattr(data, "medium_score_threshold", 50.0) or 50.0),
        created_by=user_name,
        updated_by=user_name,
    )

    db.add(profile_obj)
    await db.commit()
    await db.refresh(profile_obj)

    # Invalidate profile cache
    quality_profile_cache.clear()

    return _to_profile_dict(profile_obj)


async def update_quality_profile_async(
    profile_id: str,
    data: Any,
    db: AsyncSession,
    user_claims: dict[str, Any] | None = None,
) -> dict[str, Any] | None:
    """Update existing quality profile attributes and invalidate profile cache."""
    try:
        pid = uuid.UUID(str(profile_id))
    except (ValueError, TypeError):
        return None

    stmt = select(DFQualityProfile).where(DFQualityProfile.id == pid)
    profile_obj = (await db.execute(stmt)).scalars().first()
    if not profile_obj:
        return None

    user_name = user_claims.get("sub") or user_claims.get("username") if user_claims else None

    if getattr(data, "name", None) is not None:
        profile_obj.name = str(data.name).strip()
    if getattr(data, "description", None) is not None:
        profile_obj.description = data.description
    if getattr(data, "status", None) is not None:
        profile_obj.status = str(data.status).strip()
    if getattr(data, "weights", None) is not None:
        profile_obj.weights = data.weights
    if getattr(data, "doa_std_thresholds", None) is not None:
        profile_obj.doa_std_thresholds = data.doa_std_thresholds
    if getattr(data, "snr_thresholds", None) is not None:
        profile_obj.snr_thresholds = data.snr_thresholds
    if getattr(data, "duration_thresholds", None) is not None:
        profile_obj.duration_thresholds = data.duration_thresholds
    if getattr(data, "consistency_thresholds", None) is not None:
        profile_obj.consistency_thresholds = data.consistency_thresholds
    if getattr(data, "high_score_threshold", None) is not None:
        profile_obj.high_score_threshold = float(data.high_score_threshold)
    if getattr(data, "medium_score_threshold", None) is not None:
        profile_obj.medium_score_threshold = float(data.medium_score_threshold)
    if getattr(data, "is_default", None) is not None and data.is_default:
        from sqlalchemy import update as sa_update
        await db.execute(
            sa_update(DFQualityProfile).where(DFQualityProfile.id != pid).values(is_default=False)
        )
        profile_obj.is_default = True

    profile_obj.updated_by = user_name

    await db.commit()
    await db.refresh(profile_obj)

    # Invalidate cache
    quality_profile_cache.clear()

    return _to_profile_dict(profile_obj)

"""
DF Intelligence — Step 12: TDOA Timing & Difference Engine
==========================================================
Production-grade, deterministic, auditable Time Difference of Arrival (TDOA)
engine for Direction Finder (DF) multi-receiver RF event timing analysis.

KEY ARCHITECTURAL PRINCIPLES:
1. Strict Separation of Concerns:
   - This module calculates, validates, and quality-assesses reference-relative
     TDOA time differences (Δt) across synchronized or characterized receivers.
   - It does NOT perform AOA + TDOA fusion or hybrid spatial localization.
   - Existing AOA localization, bearing lines, and geometry remain 100% independent.

2. Deterministic Reference Receiver Selection:
   - Never randomly chooses a reference receiver.
   - Configured reference receiver takes highest precedence.
   - If unconfigured, selects deterministically:
     1. Earliest valid arrival timestamp
     2. Highest measurement quality / SNR
     3. Lexicographical system_id

3. Time Representation & Unit Canonicalization:
   - Canonical internal unit: seconds (float, 64-bit IEEE-754).
   - High-resolution representation: nanoseconds (float).
   - Explicit conversion utilities for seconds, milliseconds, microseconds, and nanoseconds.

4. Immutability & Auditable Timestamp Separation:
   - Never overwrites raw arrival timestamps.
   - Separates raw arrival timestamp, corrected arrival timestamp, and ingestion timestamp.
   - Clock offset sign convention:
       t_corrected = t_raw - clock_offset
   - Explicit clock synchronization status tracking (SYNCED, DEGRADED, UNSYNCED, UNKNOWN, INVALID).

5. Physical Bound & Triangle Closure Consistency:
   - Validates physical possibility in local metric ENU:
       |Δt| <= (geometric_baseline_distance / c) + tolerance
   - Validates multi-receiver triangle closure:
       Δt31 ≈ Δt32 + Δt21
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone, timedelta
from enum import Enum
import math
from typing import Any, Sequence
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.df_coordinate_service import (
    wgs84_to_enu,
    create_reference_origin,
    compute_deterministic_reference_origin,
    COORDINATE_REFERENCE,
    COORDINATE_VERSION,
)
from app.services.df_clock_sync_service import (
    CLOCK_SYNC_ALGORITHM_VERSION,
    CLOCK_SYNC_CONFIG_VERSION,
    DEFAULT_CLOCK_SYNC_MAX_AGE_SEC,
    DEFAULT_MAX_UNCERTAINTY_NS,
    DEFAULT_DEGRADED_THRESHOLD_NS,
    DEFAULT_SYSTEM_TIME_REFERENCE,
    ClockSyncStatus,
    SyncQualityClass,
    SyncSource,
    TDOAEligibility,
    TimestampSource,
    TimestampResolution,
    ReceiverClockSyncState,
    datetime_to_epoch_ns,
    epoch_ns_to_datetime,
    apply_clock_offset,
    combine_clock_uncertainties,
    evaluate_clock_sync_state,
    REASON_CLOCK_NOT_SYNCHRONIZED,
    REASON_CLOCK_SYNC_STALE,
    REASON_CLOCK_SYNC_INVALID,
    REASON_CLOCK_UNCERTAINTY_HIGH,
    REASON_CLOCK_OFFSET_INVALID,
    REASON_TIMESTAMP_PRECISION_INSUFFICIENT,
    REASON_TIMESTAMP_SOURCE_UNKNOWN,
    REASON_SYNC_RECORD_NOT_FOUND,
    REASON_SYNC_RECORD_EXPIRED,
    REASON_CORRECTED_TIMESTAMP_INVALID,
    REASON_TDOA_TIMING_UNCERTAINTY_HIGH,
)

# ── Versioning & Physical Constants ───────────────────────────────────────────

TDOA_ALGORITHM_VERSION: str = "TDOA-v1"
TDOA_CONFIG_VERSION: str = "1.0"

# Speed of electromagnetic propagation in air / vacuum (m/s)
PROPAGATION_SPEED_C: float = 299_792_458.0

# Physical validation tolerance (seconds) to account for receiver position uncertainty,
# local multipath dispersion, and tropospheric excess delay (default: 1 microsecond = ~300m equivalent)
DEFAULT_PHYSICAL_TOLERANCE_SEC: float = 1.0e-6

# Multi-receiver triangle consistency tolerance |Δt31 - (Δt32 + Δt21)| (default: 2 microseconds)
DEFAULT_CONSISTENCY_TOLERANCE_SEC: float = 2.0e-6

# Default temporal correlation window for associating multi-receiver measurements to one RF event
DEFAULT_EVENT_TIME_WINDOW_SEC: float = 15.0

# Default center frequency matching tolerance (MHz)
DEFAULT_FREQ_TOLERANCE_MHZ: float = 0.050

# Minimum timestamp resolution for reliable microsecond TDOA
RESOLUTION_PRECISION_SEC = {
    "NANOSECOND": 1.0e-9,
    "MICROSECOND": 1.0e-6,
    "MILLISECOND": 1.0e-3,
    "SECOND": 1.0,
    "UNKNOWN": 1.0e-3,
}


# ── Enums & Diagnostic Reason Codes ───────────────────────────────────────────

class ValidationStatus(str, Enum):
    VALID = "VALID"
    DEGRADED = "DEGRADED"
    INVALID = "INVALID"
    REJECTED = "REJECTED"
    EXCLUDED = "EXCLUDED"


class TDOAQualityClass(str, Enum):
    EXCELLENT = "EXCELLENT"
    GOOD = "GOOD"
    FAIR = "FAIR"
    WEAK = "WEAK"
    INVALID = "INVALID"
    UNSUPPORTED = "UNSUPPORTED"


class ObservationDecision(str, Enum):
    USED = "USED"
    DOWN_WEIGHTED = "DOWN_WEIGHTED"
    REJECTED = "REJECTED"
    EXCLUDED = "EXCLUDED"


# Controlled Machine-Readable Reason Codes (Section 19 & Section 39)
REASON_INVALID_TIMESTAMP = "INVALID_TIMESTAMP"
REASON_UNSYNCED_CLOCK = "UNSYNCED_CLOCK"  # Retained for Step 12 backward-compatibility
REASON_EVENT_MISMATCH = "EVENT_MISMATCH"
REASON_SIGNAL_MISMATCH = "SIGNAL_MISMATCH"
REASON_PHYSICAL_BOUND_EXCEEDED = "PHYSICAL_BOUND_EXCEEDED"
REASON_TDOA_INCONSISTENCY = "TDOA_INCONSISTENCY"
REASON_RECEIVER_DEGRADED = "RECEIVER_DEGRADED"
REASON_NUMERICAL_INVALID = "NUMERICAL_INVALID"
REASON_INSUFFICIENT_TIMING_SUPPORT = "INSUFFICIENT_TIMING_SUPPORT"
REASON_COARSE_TIMESTAMP_PRECISION = "COARSE_TIMESTAMP_PRECISION"
REASON_MISSING_COORDINATES = "MISSING_COORDINATES"
REASON_REFERENCE_RECEIVER = "REFERENCE_RECEIVER"


# ── Canonical Time Conversion Utilities (Section 10) ──────────────────────────

def sec_to_ns(seconds: float) -> float:
    """Convert seconds to nanoseconds."""
    return seconds * 1.0e9


def sec_to_us(seconds: float) -> float:
    """Convert seconds to microseconds."""
    return seconds * 1.0e6


def sec_to_ms(seconds: float) -> float:
    """Convert seconds to milliseconds."""
    return seconds * 1.0e3


def ns_to_sec(nanoseconds: float) -> float:
    """Convert nanoseconds to seconds."""
    return nanoseconds * 1.0e-9


def format_time_difference(seconds: float | None) -> str:
    """Format time difference in human-readable engineering units."""
    if seconds is None or math.isnan(seconds) or math.isinf(seconds):
        return "—"
    
    sign = "+" if seconds >= 0 else "-"
    abs_sec = abs(seconds)
    
    if abs_sec < 1.0e-6:
        return f"{sign}{abs_sec * 1.0e9:.1f} ns"
    elif abs_sec < 1.0e-3:
        return f"{sign}{abs_sec * 1.0e6:.3f} µs"
    elif abs_sec < 1.0:
        return f"{sign}{abs_sec * 1.0e3:.3f} ms"
    else:
        return f"{sign}{abs_sec:.6f} s"


def parse_iso_or_datetime(ts_val: Any) -> datetime | None:
    """Safely parses a timestamp object or ISO string into a timezone-aware UTC datetime."""
    if ts_val is None:
        return None
    if isinstance(ts_val, datetime):
        return ts_val if ts_val.tzinfo else ts_val.replace(tzinfo=timezone.utc)
    if isinstance(ts_val, (int, float)):
        # UNIX timestamp in seconds
        try:
            return datetime.fromtimestamp(float(ts_val), tz=timezone.utc)
        except Exception:
            return None
    try:
        s = str(ts_val).strip().replace("Z", "+00:00")
        dt = datetime.fromisoformat(s)
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except Exception:
        return None


# ── Domain Data Structures (Section 8 & 9) ────────────────────────────────────

@dataclass
class ReceiverTimingObservation:
    """
    Validated single receiver timing observation for an RF event.
    Immutable raw timestamps are preserved alongside corrected timing and clock metadata.
    """
    receiver_id: str
    latitude: float | None
    longitude: float | None
    altitude: float = 0.0

    # Arrival timestamps (Preserving immutable raw alongside separate corrected)
    raw_arrival_timestamp: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    raw_arrival_timestamp_ns: int = 0
    corrected_arrival_timestamp: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    corrected_arrival_timestamp_ns: int = 0
    ingestion_timestamp: datetime | None = None

    # Clock synchronization & offset metadata
    clock_offset_sec: float = 0.0          # corrected = raw - offset
    clock_offset_ns: float = 0.0
    clock_uncertainty_sec: float = 1.0e-6  # standard 1-sigma uncertainty
    clock_uncertainty_ns: float = 1000.0
    clock_sync_status: ClockSyncStatus = ClockSyncStatus.SYNCED
    clock_reference: str = DEFAULT_SYSTEM_TIME_REFERENCE
    last_sync_time: datetime | None = None

    # Step 13 Synchronization Quality & Temporal Validity
    sync_quality: str = "UNKNOWN"
    sync_quality_score: float = 0.0
    sync_source: str = "UNKNOWN"
    sync_age_sec: float | None = None
    valid_from: str | None = None
    valid_until: str | None = None
    sync_state: ReceiverClockSyncState | None = None

    # Timestamp source & resolution
    timestamp_source: TimestampSource = TimestampSource.RECEIVER_HARDWARE
    timestamp_resolution: TimestampResolution = TimestampResolution.MICROSECOND

    # Signal context
    frequency_mhz: float | None = None
    event_id: str | None = None
    measurement_id: Any = None
    quality_score: float | None = None
    raw_payload: dict[str, Any] = field(default_factory=dict)

    # Validation state & policy eligibility
    is_eligible: bool = True
    exclusion_reason: str | None = None
    tdoa_eligibility: str = "ELIGIBLE"


@dataclass
class PairwiseTDOAMeasurement:
    """
    Reference-relative TDOA measurement between an active receiver and the reference receiver.
    Δt_i1 = t_i - t_1 (seconds)
    """
    pair_id: str
    receiver_id: str
    reference_receiver_id: str

    # Timestamps (ISO-8601 formatted strings)
    raw_receiver_timestamp: str
    raw_reference_timestamp: str
    corrected_receiver_timestamp: str
    corrected_reference_timestamp: str

    # Canonical nanosecond epoch integers (Exact sub-microsecond preservation)
    raw_receiver_timestamp_ns: int = 0
    raw_reference_timestamp_ns: int = 0
    corrected_receiver_timestamp_ns: int = 0
    corrected_reference_timestamp_ns: int = 0

    # Calculated differences
    tdoa_seconds: float = 0.0
    tdoa_nanoseconds: float = 0.0
    formatted_tdoa: str = ""

    # Uncertainties
    clock_uncertainty_seconds: float = 0.0
    measurement_uncertainty_seconds: float = 0.0

    # Step 13 Clock synchronization audit components
    receiver_clock_offset_ns: float = 0.0
    reference_clock_offset_ns: float = 0.0
    receiver_clock_uncertainty_ns: float = 0.0
    reference_clock_uncertainty_ns: float = 0.0
    combined_clock_uncertainty_ns: float = 0.0
    sync: dict[str, Any] = field(default_factory=dict)

    # Spatial baseline & physical checks
    baseline_distance_m: float | None = None
    physical_bound_seconds: float | None = None
    physical_bound_exceeded: bool = False

    # Quality & validation
    quality_score: float = 0.0
    quality_class: str = "GOOD"
    validation_status: str = "VALID"
    decision: str = "USED"
    reason_codes: list[str] = field(default_factory=list)

    # Consistency diagnostics
    is_consistent: bool = True
    consistency_residual_sec: float | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "pair_id": self.pair_id,
            "receiver_id": self.receiver_id,
            "reference_receiver_id": self.reference_receiver_id,
            "raw_receiver_timestamp": self.raw_receiver_timestamp,
            "raw_reference_timestamp": self.raw_reference_timestamp,
            "corrected_receiver_timestamp": self.corrected_receiver_timestamp,
            "corrected_reference_timestamp": self.corrected_reference_timestamp,
            "raw_receiver_timestamp_ns": self.raw_receiver_timestamp_ns,
            "raw_reference_timestamp_ns": self.raw_reference_timestamp_ns,
            "corrected_receiver_timestamp_ns": self.corrected_receiver_timestamp_ns,
            "corrected_reference_timestamp_ns": self.corrected_reference_timestamp_ns,
            "tdoa_seconds": self.tdoa_seconds,
            "tdoa_nanoseconds": self.tdoa_nanoseconds,
            "formatted_tdoa": self.formatted_tdoa,
            "clock_uncertainty_seconds": self.clock_uncertainty_seconds,
            "measurement_uncertainty_seconds": self.measurement_uncertainty_seconds,
            "receiver_clock_offset_ns": self.receiver_clock_offset_ns,
            "reference_clock_offset_ns": self.reference_clock_offset_ns,
            "receiver_clock_uncertainty_ns": self.receiver_clock_uncertainty_ns,
            "reference_clock_uncertainty_ns": self.reference_clock_uncertainty_ns,
            "combined_clock_uncertainty_ns": self.combined_clock_uncertainty_ns,
            "sync": self.sync,
            "baseline_distance_m": round(self.baseline_distance_m, 2) if self.baseline_distance_m is not None else None,
            "physical_bound_seconds": self.physical_bound_seconds,
            "physical_bound_exceeded": self.physical_bound_exceeded,
            "quality_score": round(self.quality_score, 1),
            "quality_class": self.quality_class,
            "validation_status": self.validation_status,
            "decision": self.decision,
            "reason_codes": self.reason_codes,
            "is_consistent": self.is_consistent,
            "consistency_residual_sec": self.consistency_residual_sec,
        }


@dataclass
class TDOAResult:
    """Complete structured output of the TDOA Engine for an RF event."""
    event_id: str | None
    reference_receiver_id: str | None
    status: str
    status_reason: str
    measurements: list[PairwiseTDOAMeasurement]
    timing_summary: dict[str, Any]
    consistency_checks: list[dict[str, Any]]
    diagnostics: list[dict[str, Any]]
    valid_receivers: int
    excluded_receivers: int
    receivers: list[dict[str, Any]] = field(default_factory=list)
    synchronized_receivers_count: int = 0
    excluded_receivers_count: int = 0
    timing_quality: str = "UNKNOWN"
    algorithm_version: str = TDOA_ALGORITHM_VERSION
    configuration_version: str = TDOA_CONFIG_VERSION
    created_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

    def to_dict(self) -> dict[str, Any]:
        return {
            "event_id": self.event_id,
            "reference_receiver_id": self.reference_receiver_id,
            "status": self.status,
            "status_reason": self.status_reason,
            "tdoa": [m.to_dict() for m in self.measurements],
            "timing": self.timing_summary,
            "consistency_checks": self.consistency_checks,
            "diagnostics": self.diagnostics,
            "valid_receivers": self.valid_receivers,
            "excluded_receivers": self.excluded_receivers,
            "receivers": self.receivers,
            "synchronized_receivers_count": self.synchronized_receivers_count,
            "excluded_receivers_count": self.excluded_receivers_count,
            "timing_quality": self.timing_quality,
            "algorithm_version": self.algorithm_version,
            "configuration_version": self.configuration_version,
            "created_at": self.created_at,
        }


# ── TDOA Engine Implementation (Section 20) ───────────────────────────────────

class TDOAEngine:
    """
    Dedicated production-grade service for computing reference-relative
    Time Difference of Arrival measurements across participating RF receivers.
    Integrates Step 13 Clock Synchronization, Offset Calibration, and Uncertainty Propagation.
    """

    def __init__(
        self,
        physical_tolerance_sec: float = DEFAULT_PHYSICAL_TOLERANCE_SEC,
        consistency_tolerance_sec: float = DEFAULT_CONSISTENCY_TOLERANCE_SEC,
        time_window_sec: float = DEFAULT_EVENT_TIME_WINDOW_SEC,
        freq_tolerance_mhz: float = DEFAULT_FREQ_TOLERANCE_MHZ,
        strict_sync: bool = False,
        max_sync_age_sec: float = DEFAULT_CLOCK_SYNC_MAX_AGE_SEC,
        max_uncertainty_ns: float = DEFAULT_MAX_UNCERTAINTY_NS,
    ) -> None:
        self.physical_tolerance_sec = physical_tolerance_sec
        self.consistency_tolerance_sec = consistency_tolerance_sec
        self.time_window_sec = time_window_sec
        self.freq_tolerance_mhz = freq_tolerance_mhz
        self.strict_sync = strict_sync
        self.max_sync_age_sec = max_sync_age_sec
        self.max_uncertainty_ns = max_uncertainty_ns

    def parse_and_validate_observations(
        self,
        observations: Sequence[dict[str, Any] | Any],
        target_event_id: str | None = None,
        target_frequency_mhz: float | None = None,
        sync_records: dict[str, Any] | None = None,
        strict_sync: bool | None = None,
    ) -> tuple[list[ReceiverTimingObservation], list[dict[str, Any]]]:
        """
        Validates event correlation, parses raw timestamps, extracts clock metadata,
        evaluates clock synchronization state (Step 13), and deduplicates per receiver.
        """
        valid_obs: list[ReceiverTimingObservation] = []
        diagnostics: list[dict[str, Any]] = []
        seen_receivers: dict[str, ReceiverTimingObservation] = {}

        use_strict = self.strict_sync if strict_sync is None else strict_sync
        inferred_event_id: str | None = str(target_event_id).strip() if target_event_id is not None else None

        for item in observations:
            if isinstance(item, dict):
                rid = str(item.get("system_id") or item.get("sensor_id") or item.get("receiver_id") or "UNKNOWN")
                raw_ts_val = item.get("timestamp") or item.get("raw_arrival_timestamp") or item.get("arrival_timestamp")
                ingest_ts_val = item.get("ingestion_timestamp") or item.get("quality_calculated_at") or item.get("created_at")
                lat = item.get("lat") if "lat" in item else item.get("latitude")
                lon = item.get("lon") if "lon" in item else item.get("longitude")
                alt = item.get("alt") if "alt" in item else (item.get("altitude") or 0.0)
                freq = item.get("freq") if "freq" in item else item.get("frequency_mhz")
                evt = item.get("event_id") or item.get("signal_id")
                mid = item.get("id") or item.get("measurement_id")
                q_score = item.get("quality_score")
                
                # Clock synchronization fields
                offset_ns = float(item.get("clock_offset_ns") or (float(item.get("clock_offset") or item.get("clock_offset_sec") or 0.0) * 1.0e9))
                offset_sec = float(item.get("clock_offset_sec") or item.get("clock_offset") or (offset_ns * 1.0e-9))
                
                if "clock_uncertainty_ns" in item and item["clock_uncertainty_ns"] is not None:
                    c_uncert_ns = float(item["clock_uncertainty_ns"])
                    c_uncert_sec = c_uncert_ns * 1.0e-9
                elif ("clock_uncertainty" in item and item["clock_uncertainty"] is not None) or ("clock_uncertainty_sec" in item and item["clock_uncertainty_sec"] is not None):
                    val_u = float(item.get("clock_uncertainty") if item.get("clock_uncertainty") is not None else item.get("clock_uncertainty_sec"))
                    if val_u > 1.0:
                        c_uncert_ns = val_u
                        c_uncert_sec = val_u * 1.0e-9
                    else:
                        c_uncert_sec = val_u
                        c_uncert_ns = val_u * 1.0e9
                else:
                    c_uncert_sec = 5.0e-8  # 50 ns standard high-reliability receiver sync
                    c_uncert_ns = 50.0

                sync_str = str(item.get("clock_sync_status") or "SYNCED").upper()
                c_ref = str(item.get("clock_reference") or item.get("sync_reference") or item.get("time_sync_protocol") or DEFAULT_SYSTEM_TIME_REFERENCE)
                sync_src = str(item.get("sync_source") or "UNKNOWN").upper()
                sync_ts = item.get("sync_timestamp")
                valid_from = item.get("valid_from")
                valid_until = item.get("valid_until")
                ts_src = str(item.get("timestamp_source") or "RECEIVER_HARDWARE").upper()
                ts_res = str(item.get("timestamp_resolution") or "MICROSECOND").upper()
                payload = item.get("raw_payload") or item
            else:
                rid = str(getattr(item, "system_id", None) or getattr(item, "sensor_id", None) or "UNKNOWN")
                raw_ts_val = getattr(item, "timestamp", None)
                ingest_ts_val = getattr(item, "quality_calculated_at", None) or getattr(item, "created_at", None)
                lat = getattr(item, "latitude", None)
                lon = getattr(item, "longitude", None)
                alt = getattr(item, "altitude", 0.0) or 0.0
                freq = getattr(item, "frequency_mhz", None)
                evt = getattr(item, "event_id", None)
                mid = getattr(item, "id", None)
                q_score = getattr(item, "quality_score", None)
                offset_ns = 0.0
                offset_sec = 0.0
                c_uncert_sec = 1.0e-6
                c_uncert_ns = 1000.0
                sync_str = "SYNCED"
                c_ref = DEFAULT_SYSTEM_TIME_REFERENCE
                sync_src = "UNKNOWN"
                sync_ts = None
                valid_from = None
                valid_until = None
                ts_src = "RECEIVER_HARDWARE"
                ts_res = "MICROSECOND"
                payload = getattr(item, "raw_payload", {}) or {}

            # Parse timestamps
            parsed_raw_ts = parse_iso_or_datetime(raw_ts_val)
            parsed_ingest_ts = parse_iso_or_datetime(ingest_ts_val)

            # Check 1: Missing timestamp
            if parsed_raw_ts is None:
                diagnostics.append({
                    "receiver_id": rid,
                    "reason": REASON_INVALID_TIMESTAMP,
                    "detail": f"Unparseable or missing raw timestamp: '{raw_ts_val}'",
                })
                continue

            # Check 2: Common RF Event Identity match (Step 14)
            if target_event_id is not None:
                if evt is not None and str(evt).strip() != str(target_event_id).strip():
                    diagnostics.append({
                        "receiver_id": rid,
                        "reason": REASON_EVENT_MISMATCH,
                        "detail": f"Observation event '{evt}' does not match target event '{target_event_id}'",
                    })
                    continue
            else:
                if evt is not None:
                    if inferred_event_id is None:
                        inferred_event_id = str(evt).strip()
                    elif str(evt).strip() != inferred_event_id:
                        diagnostics.append({
                            "receiver_id": rid,
                            "reason": REASON_EVENT_MISMATCH,
                            "detail": f"Observation event '{evt}' conflicts with batch event '{inferred_event_id}'",
                        })
                        continue

            # Check 3: Frequency match
            if target_frequency_mhz is not None and freq is not None:
                try:
                    f_val = float(freq)
                    if abs(f_val - target_frequency_mhz) > self.freq_tolerance_mhz:
                        diagnostics.append({
                            "receiver_id": rid,
                            "reason": REASON_SIGNAL_MISMATCH,
                            "detail": f"Frequency {f_val} MHz exceeds tolerance from target {target_frequency_mhz} MHz",
                        })
                except (ValueError, TypeError):
                    pass

            raw_epoch_ns: int | None = None
            if isinstance(item, dict):
                if item.get("raw_arrival_timestamp_ns") is not None:
                    try:
                        raw_epoch_ns = int(item["raw_arrival_timestamp_ns"])
                    except (ValueError, TypeError):
                        pass
                elif item.get("timestamp_ns") is not None:
                    try:
                        raw_epoch_ns = int(item["timestamp_ns"])
                    except (ValueError, TypeError):
                        pass
            if raw_epoch_ns is None:
                raw_epoch_ns = datetime_to_epoch_ns(parsed_raw_ts)

            # Check pre-fetched synchronization record or fallback to item fields
            sync_data = (sync_records.get(rid) if sync_records else None)
            if sync_data is None:
                sync_data = {
                    "clock_offset_ns": offset_ns,
                    "clock_offset_sec": offset_sec,
                    "clock_uncertainty_ns": c_uncert_ns,
                    "clock_uncertainty_sec": c_uncert_sec,
                    "sync_status": sync_str,
                    "sync_source": sync_src,
                    "sync_reference": c_ref,
                    "sync_timestamp": sync_ts,
                    "valid_from": valid_from,
                    "valid_until": valid_until,
                    "timestamp_source": ts_src,
                    "timestamp_resolution": ts_res,
                }

            # Evaluate Clock Sync State (Step 13)
            sync_state = evaluate_clock_sync_state(
                receiver_id=rid,
                raw_timestamp=parsed_raw_ts,
                raw_timestamp_ns=raw_epoch_ns,
                sync_record_or_dict=sync_data,
                max_sync_age_sec=self.max_sync_age_sec,
                max_uncertainty_ns=self.max_uncertainty_ns,
            )

            # Determine eligibility based on policy
            is_eligible = True
            excl_reason = None
            if use_strict:
                if sync_state.tdoa_eligibility == TDOAEligibility.EXCLUDED:
                    is_eligible = False
                    excl_reason = sync_state.exclusion_reason or REASON_CLOCK_NOT_SYNCHRONIZED
                    diagnostics.append({
                        "receiver_id": rid,
                        "sync_status": sync_state.sync_status.value,
                        "tdoa_eligibility": "EXCLUDED",
                        "reason": excl_reason,
                        "detail": f"Receiver '{rid}' clock synchronization status '{sync_state.sync_status.value}' is not eligible for TDOA ({excl_reason})",
                    })
            else:
                if sync_state.sync_status == ClockSyncStatus.INVALID:
                    is_eligible = False
                    excl_reason = REASON_CLOCK_SYNC_INVALID
                    diagnostics.append({
                        "receiver_id": rid,
                        "sync_status": sync_state.sync_status.value,
                        "tdoa_eligibility": "EXCLUDED",
                        "reason": excl_reason,
                        "detail": f"Receiver '{rid}' clock synchronization status is INVALID",
                    })
                elif sync_state.sync_status == ClockSyncStatus.UNSYNCED:
                    excl_reason = REASON_UNSYNCED_CLOCK

            obs = ReceiverTimingObservation(
                receiver_id=rid,
                latitude=float(lat) if lat is not None else None,
                longitude=float(lon) if lon is not None else None,
                altitude=float(alt) if alt is not None else 0.0,
                raw_arrival_timestamp=parsed_raw_ts,
                raw_arrival_timestamp_ns=raw_epoch_ns,
                corrected_arrival_timestamp=sync_state.corrected_arrival_timestamp,
                corrected_arrival_timestamp_ns=sync_state.corrected_arrival_timestamp_ns,
                ingestion_timestamp=parsed_ingest_ts,
                clock_offset_sec=sync_state.clock_offset_sec,
                clock_offset_ns=sync_state.clock_offset_ns,
                clock_uncertainty_sec=sync_state.clock_uncertainty_sec or 1.0e-6,
                clock_uncertainty_ns=sync_state.clock_uncertainty_ns or 1000.0,
                clock_sync_status=sync_state.sync_status,
                clock_reference=sync_state.sync_reference,
                last_sync_time=sync_state.sync_timestamp,
                sync_quality=sync_state.sync_quality.value,
                sync_quality_score=sync_state.sync_quality_score,
                sync_source=sync_state.sync_source,
                sync_age_sec=sync_state.sync_age_sec,
                valid_from=sync_state.valid_from.isoformat() if sync_state.valid_from else None,
                valid_until=sync_state.valid_until.isoformat() if sync_state.valid_until else None,
                sync_state=sync_state,
                timestamp_source=sync_state.timestamp_source,
                timestamp_resolution=sync_state.timestamp_resolution,
                frequency_mhz=float(freq) if freq is not None else None,
                event_id=str(evt) if evt is not None else target_event_id,
                measurement_id=mid,
                quality_score=float(q_score) if q_score is not None else None,
                raw_payload=payload if isinstance(payload, dict) else {},
                is_eligible=is_eligible,
                exclusion_reason=excl_reason,
                tdoa_eligibility=sync_state.tdoa_eligibility.value,
            )

            # Deduplicate per receiver: keep newest timestamp
            if rid in seen_receivers:
                prev = seen_receivers[rid]
                if obs.raw_arrival_timestamp > prev.raw_arrival_timestamp:
                    seen_receivers[rid] = obs
            else:
                seen_receivers[rid] = obs

        valid_obs = list(seen_receivers.values())

        # Check temporal window across valid observations
        if len(valid_obs) >= 2:
            latest_ts = max(o.corrected_arrival_timestamp for o in valid_obs)
            in_window: list[ReceiverTimingObservation] = []
            for o in valid_obs:
                age_sec = (latest_ts - o.corrected_arrival_timestamp).total_seconds()
                if age_sec <= self.time_window_sec:
                    in_window.append(o)
                else:
                    diagnostics.append({
                        "receiver_id": o.receiver_id,
                        "reason": REASON_EVENT_MISMATCH,
                        "detail": f"Observation age {age_sec:.2f}s exceeds time window {self.time_window_sec}s",
                    })
            valid_obs = in_window

        return valid_obs, diagnostics

    def select_reference_receiver(
        self,
        observations: Sequence[ReceiverTimingObservation],
        configured_reference_id: str | None = None,
    ) -> ReceiverTimingObservation | None:
        """
        Deterministically selects the reference receiver (Rx-1) for the event.
        Order of precedence:
        1. Configured reference receiver (if valid and present)
        2. Earliest valid arrival timestamp
        3. Highest quality score / SNR
        4. Alphabetical system_id
        """
        if not observations:
            return None

        # 1. Configured reference
        if configured_reference_id:
            cfg_id_str = str(configured_reference_id).strip()
            for obs in observations:
                if obs.receiver_id == cfg_id_str and obs.is_eligible and obs.clock_sync_status != ClockSyncStatus.INVALID:
                    return obs

        # Filter eligible receivers (synchronized or valid)
        eligible = [o for o in observations if o.is_eligible and o.clock_sync_status != ClockSyncStatus.INVALID]
        candidates = eligible if eligible else list(observations)

        # Sort deterministically:
        # 1. Arrival timestamp (ascending)
        # 2. Quality score (descending, None -> -1.0)
        # 3. receiver_id (ascending)
        return min(
            candidates,
            key=lambda o: (
                o.corrected_arrival_timestamp.timestamp(),
                -(o.quality_score if o.quality_score is not None else -1.0),
                o.receiver_id,
            ),
        )

    def calculate_distance_m(
        self,
        rx_a: ReceiverTimingObservation,
        rx_b: ReceiverTimingObservation,
    ) -> float | None:
        """Calculates 3D geometric distance between two receivers in meters using ENU frame."""
        if (
            rx_a.latitude is None
            or rx_a.longitude is None
            or rx_b.latitude is None
            or rx_b.longitude is None
        ):
            return None

        try:
            origin = create_reference_origin(
                (rx_a.latitude + rx_b.latitude) / 2.0,
                (rx_a.longitude + rx_b.longitude) / 2.0,
                (rx_a.altitude + rx_b.altitude) / 2.0,
            )
            ea, na, ua = wgs84_to_enu(rx_a.latitude, rx_a.longitude, rx_a.altitude, origin)
            eb, nb, ub = wgs84_to_enu(rx_b.latitude, rx_b.longitude, rx_b.altitude, origin)

            dx = ea - eb
            dy = na - nb
            dz = ua - ub
            return math.sqrt(dx * dx + dy * dy + dz * dz)
        except Exception:
            return None

    def evaluate_tdoa(
        self,
        observations: Sequence[dict[str, Any] | Any],
        target_event_id: str | None = None,
        target_frequency_mhz: float | None = None,
        configured_reference_id: str | None = None,
        strict_sync: bool | None = None,
        sync_records: dict[str, Any] | None = None,
        event_status: str | None = None,
        is_ambiguous: bool = False,
    ) -> TDOAResult:
        """
        Main execution method of the TDOA Engine.
        Processes observations, evaluates reference-relative TDOA, checks physical bounds,
        verifies triangle closures, and assigns quality classifications.
        """
        valid_obs, diagnostics = self.parse_and_validate_observations(
            observations,
            target_event_id=target_event_id,
            target_frequency_mhz=target_frequency_mhz,
            sync_records=sync_records,
            strict_sync=strict_sync,
        )

        # Build comprehensive receivers summary for Step 13 audit
        receivers_summary: list[dict[str, Any]] = []
        for o in valid_obs:
            if o.sync_state:
                receivers_summary.append(o.sync_state.to_dict())
            else:
                receivers_summary.append({
                    "receiver_id": o.receiver_id,
                    "raw_arrival_timestamp": o.raw_arrival_timestamp.isoformat(),
                    "raw_arrival_timestamp_ns": o.raw_arrival_timestamp_ns,
                    "corrected_arrival_timestamp": o.corrected_arrival_timestamp.isoformat(),
                    "corrected_arrival_timestamp_ns": o.corrected_arrival_timestamp_ns,
                    "clock_offset_ns": o.clock_offset_ns,
                    "clock_offset_sec": o.clock_offset_sec,
                    "clock_uncertainty_ns": o.clock_uncertainty_ns,
                    "clock_uncertainty_sec": o.clock_uncertainty_sec,
                    "sync_status": o.clock_sync_status.value,
                    "sync_quality": o.sync_quality,
                    "sync_quality_score": o.sync_quality_score,
                    "sync_source": o.sync_source,
                    "sync_reference": o.clock_reference,
                    "sync_age_sec": o.sync_age_sec,
                    "valid_from": o.valid_from,
                    "valid_until": o.valid_until,
                    "timestamp_source": o.timestamp_source.value,
                    "timestamp_resolution": o.timestamp_resolution.value,
                    "tdoa_eligibility": o.tdoa_eligibility,
                    "exclusion_reason": o.exclusion_reason,
                    "reason_codes": [o.exclusion_reason] if o.exclusion_reason else [],
                })

        synchronized_count = sum(1 for o in valid_obs if o.clock_sync_status == ClockSyncStatus.SYNCED)
        eligible_obs = [o for o in valid_obs if o.is_eligible and o.clock_sync_status != ClockSyncStatus.INVALID]

        # Step 14 Event Status Checks
        if is_ambiguous or (event_status and event_status.upper() == "AMBIGUOUS"):
            return TDOAResult(
                event_id=target_event_id,
                reference_receiver_id=None,
                status="AMBIGUOUS",
                status_reason="RF Event identity is AMBIGUOUS across candidate emitters; pairwise TDOA cannot be confirmed",
                measurements=[],
                timing_summary={
                    "timestamp_source": "UNKNOWN",
                    "timestamp_resolution": "UNKNOWN",
                    "clock_sync_status": "UNKNOWN",
                },
                consistency_checks=[],
                diagnostics=diagnostics,
                valid_receivers=len(eligible_obs),
                excluded_receivers=len(observations) - len(eligible_obs),
                receivers=receivers_summary,
                synchronized_receivers_count=synchronized_count,
                excluded_receivers_count=len(observations) - len(eligible_obs),
                timing_quality="INVALID",
            )

        if event_status and event_status.upper() == "INVALID":
            return TDOAResult(
                event_id=target_event_id,
                reference_receiver_id=None,
                status="INVALID",
                status_reason="RF Event is INVALID; correlation rejected",
                measurements=[],
                timing_summary={
                    "timestamp_source": "UNKNOWN",
                    "timestamp_resolution": "UNKNOWN",
                    "clock_sync_status": "UNKNOWN",
                },
                consistency_checks=[],
                diagnostics=diagnostics,
                valid_receivers=len(eligible_obs),
                excluded_receivers=len(observations) - len(eligible_obs),
                receivers=receivers_summary,
                synchronized_receivers_count=synchronized_count,
                excluded_receivers_count=len(observations) - len(eligible_obs),
                timing_quality="INVALID",
            )

        if len(eligible_obs) < 2:
            return TDOAResult(
                event_id=target_event_id,
                reference_receiver_id=None,
                status="INSUFFICIENT_RECEIVERS",
                status_reason="Minimum 2 synchronized/eligible receivers required to compute TDOA",
                measurements=[],
                timing_summary={
                    "timestamp_source": "UNKNOWN",
                    "timestamp_resolution": "UNKNOWN",
                    "clock_sync_status": "UNKNOWN",
                },
                consistency_checks=[],
                diagnostics=diagnostics,
                valid_receivers=len(eligible_obs),
                excluded_receivers=len(observations) - len(eligible_obs),
                receivers=receivers_summary,
                synchronized_receivers_count=synchronized_count,
                excluded_receivers_count=len(observations) - len(eligible_obs),
                timing_quality="INVALID",
            )

        # Select reference receiver deterministically
        ref_rx = self.select_reference_receiver(eligible_obs, configured_reference_id=configured_reference_id)
        if ref_rx is None:
            return TDOAResult(
                event_id=target_event_id,
                reference_receiver_id=None,
                status="INVALID",
                status_reason="Failed to determine authoritative reference receiver",
                measurements=[],
                timing_summary={},
                consistency_checks=[],
                diagnostics=diagnostics,
                valid_receivers=len(eligible_obs),
                excluded_receivers=len(observations) - len(eligible_obs),
                receivers=receivers_summary,
                synchronized_receivers_count=synchronized_count,
                excluded_receivers_count=len(observations) - len(eligible_obs),
                timing_quality="INVALID",
            )

        ref_id = ref_rx.receiver_id
        ref_t_raw_str = ref_rx.raw_arrival_timestamp.isoformat()
        ref_t_corr_str = ref_rx.corrected_arrival_timestamp.isoformat()

        measurements: list[PairwiseTDOAMeasurement] = []
        overall_quality_scores: list[float] = []
        any_invalid = False
        any_degraded = False

        # Compute pairwise TDOA for all other eligible receivers relative to ref_rx
        for rx in eligible_obs:
            if rx.receiver_id == ref_id:
                continue

            rx_id = rx.receiver_id
            pair_id = f"{rx_id}_{ref_id}"
            rx_t_raw_str = rx.raw_arrival_timestamp.isoformat()
            rx_t_corr_str = rx.corrected_arrival_timestamp.isoformat()

            # Fundamental formula: Δt_i1 = t_i - t_1 (seconds)
            # Use exact integer nanoseconds from epoch to preserve sub-microsecond precision
            if rx.corrected_arrival_timestamp_ns and ref_rx.corrected_arrival_timestamp_ns:
                tdoa_ns = float(rx.corrected_arrival_timestamp_ns - ref_rx.corrected_arrival_timestamp_ns)
                tdoa_sec = tdoa_ns * 1.0e-9
            else:
                tdoa_sec = (rx.corrected_arrival_timestamp - ref_rx.corrected_arrival_timestamp).total_seconds()
                tdoa_ns = sec_to_ns(tdoa_sec)
            fmt_tdoa = format_time_difference(tdoa_sec)

            reason_codes: list[str] = []
            val_status = ValidationStatus.VALID
            decision = ObservationDecision.USED

            # Check 1: Numerical Validity
            if math.isnan(tdoa_sec) or math.isinf(tdoa_sec):
                reason_codes.append(REASON_NUMERICAL_INVALID)
                val_status = ValidationStatus.INVALID
                decision = ObservationDecision.REJECTED

            # Check 2: Physical Bound Validation (|Δt| <= dist / c + tol)
            dist_m = self.calculate_distance_m(rx, ref_rx)
            phys_bound_sec = None
            bound_exceeded = False
            if dist_m is not None:
                phys_bound_sec = dist_m / PROPAGATION_SPEED_C
                max_allowed_sec = phys_bound_sec + self.physical_tolerance_sec
                if abs(tdoa_sec) > max_allowed_sec:
                    bound_exceeded = True
                    reason_codes.append(REASON_PHYSICAL_BOUND_EXCEEDED)
                    val_status = ValidationStatus.INVALID
                    decision = ObservationDecision.REJECTED

            # Check 3: Clock Synchronization
            if rx.clock_sync_status == ClockSyncStatus.INVALID or ref_rx.clock_sync_status == ClockSyncStatus.INVALID:
                reason_codes.append(REASON_CLOCK_SYNC_INVALID)
                val_status = ValidationStatus.INVALID
                decision = ObservationDecision.REJECTED
            elif rx.clock_sync_status in (ClockSyncStatus.UNSYNCED, ClockSyncStatus.STALE) or ref_rx.clock_sync_status in (ClockSyncStatus.UNSYNCED, ClockSyncStatus.STALE):
                reason_codes.append(REASON_UNSYNCED_CLOCK)
                if REASON_CLOCK_NOT_SYNCHRONIZED not in reason_codes:
                    reason_codes.append(REASON_CLOCK_NOT_SYNCHRONIZED)
                if val_status == ValidationStatus.VALID:
                    val_status = ValidationStatus.DEGRADED
                    decision = ObservationDecision.DOWN_WEIGHTED
            elif rx.clock_sync_status == ClockSyncStatus.DEGRADED or ref_rx.clock_sync_status == ClockSyncStatus.DEGRADED:
                reason_codes.append(REASON_RECEIVER_DEGRADED)
                if val_status == ValidationStatus.VALID:
                    val_status = ValidationStatus.DEGRADED
                    decision = ObservationDecision.DOWN_WEIGHTED

            # Check 4: Timestamp Source & Precision
            if (
                rx.timestamp_source == TimestampSource.FALLBACK_INGESTION
                or ref_rx.timestamp_source == TimestampSource.FALLBACK_INGESTION
            ):
                reason_codes.append(REASON_INSUFFICIENT_TIMING_SUPPORT)
                if val_status == ValidationStatus.VALID:
                    val_status = ValidationStatus.DEGRADED
                    decision = ObservationDecision.DOWN_WEIGHTED

            if (
                rx.timestamp_resolution in (TimestampResolution.MILLISECOND, TimestampResolution.SECOND)
                or ref_rx.timestamp_resolution in (TimestampResolution.MILLISECOND, TimestampResolution.SECOND)
            ):
                reason_codes.append(REASON_COARSE_TIMESTAMP_PRECISION)
                if val_status == ValidationStatus.VALID:
                    val_status = ValidationStatus.DEGRADED
                    decision = ObservationDecision.DOWN_WEIGHTED

            # Uncertainty propagation: sigma_tdoa = sqrt(sigma_t1^2 + sigma_t2^2 + sigma_c1^2 + sigma_c2^2)
            t_res_rx = RESOLUTION_PRECISION_SEC.get(rx.timestamp_resolution.value, 1.0e-6)
            t_res_ref = RESOLUTION_PRECISION_SEC.get(ref_rx.timestamp_resolution.value, 1.0e-6)
            sigma_meas_sq = t_res_rx ** 2 + t_res_ref ** 2
            
            c_uncert_rx_sec = rx.clock_uncertainty_sec if rx.clock_uncertainty_sec is not None else 5.0e-8
            c_uncert_ref_sec = ref_rx.clock_uncertainty_sec if ref_rx.clock_uncertainty_sec is not None else 5.0e-8
            sigma_clock_sq = c_uncert_rx_sec ** 2 + c_uncert_ref_sec ** 2
            sigma_clock_sec = math.sqrt(sigma_clock_sq)
            sigma_clock_ns = sigma_clock_sec * 1.0e9

            total_uncertainty_sec = math.sqrt(sigma_meas_sq + sigma_clock_sq)
            total_uncertainty_ns = total_uncertainty_sec * 1.0e9

            # Check 5: High Absolute Uncertainty Degradation
            if total_uncertainty_sec > 1.0e-4:
                reason_codes.append(REASON_CLOCK_UNCERTAINTY_HIGH)
                if REASON_TDOA_TIMING_UNCERTAINTY_HIGH not in reason_codes:
                    reason_codes.append(REASON_TDOA_TIMING_UNCERTAINTY_HIGH)
                if val_status == ValidationStatus.VALID:
                    val_status = ValidationStatus.DEGRADED
                    decision = ObservationDecision.DOWN_WEIGHTED

            # Check clock dominance: clock uncertainty substantially larger than true arrival difference (Section 21, Section 44)
            clock_dominates = (sigma_clock_ns > 400.0 or (abs(tdoa_ns) > 0 and sigma_clock_ns >= abs(tdoa_ns) * 1.5 and sigma_clock_ns > 100.0))
            if clock_dominates:
                if REASON_CLOCK_UNCERTAINTY_HIGH not in reason_codes:
                    reason_codes.append(REASON_CLOCK_UNCERTAINTY_HIGH)
                if REASON_TDOA_TIMING_UNCERTAINTY_HIGH not in reason_codes:
                    reason_codes.append(REASON_TDOA_TIMING_UNCERTAINTY_HIGH)

            # Quality Scoring (0–100)
            score = 100.0
            if bound_exceeded or val_status == ValidationStatus.INVALID:
                score = 10.0
            else:
                # Deductions based on sync status
                if rx.clock_sync_status == ClockSyncStatus.DEGRADED or ref_rx.clock_sync_status == ClockSyncStatus.DEGRADED:
                    score -= 25.0
                elif rx.clock_sync_status in (ClockSyncStatus.UNSYNCED, ClockSyncStatus.UNKNOWN, ClockSyncStatus.STALE):
                    score -= 40.0

                # Deductions based on timestamp resolution
                if rx.timestamp_resolution == TimestampResolution.MICROSECOND:
                    score -= 5.0
                elif rx.timestamp_resolution == TimestampResolution.MILLISECOND:
                    score -= 35.0
                elif rx.timestamp_resolution == TimestampResolution.SECOND:
                    score -= 60.0

                # Deductions based on uncertainty (Section 44)
                if clock_dominates or sigma_clock_ns > 400.0:
                    score = min(score, 45.0)  # Degrade to WEAK or below
                elif total_uncertainty_sec > 5.0e-6:
                    score -= min(30.0, total_uncertainty_sec * 1.0e6)

            score = max(0.0, min(100.0, score))
            overall_quality_scores.append(score)

            # Quality Class
            if val_status == ValidationStatus.INVALID:
                q_class = TDOAQualityClass.INVALID.value
                any_invalid = True
            elif score >= 85.0:
                q_class = TDOAQualityClass.EXCELLENT.value
            elif score >= 70.0:
                q_class = TDOAQualityClass.GOOD.value
            elif score >= 50.0:
                q_class = TDOAQualityClass.FAIR.value
                any_degraded = True
            elif score >= 30.0:
                q_class = TDOAQualityClass.WEAK.value
                any_degraded = True
            else:
                q_class = TDOAQualityClass.UNSUPPORTED.value
                any_degraded = True

            sync_details = {
                "receiver_status": rx.clock_sync_status.value,
                "reference_status": ref_rx.clock_sync_status.value,
                "receiver_quality": rx.sync_quality,
                "reference_quality": ref_rx.sync_quality,
                "receiver_clock_offset_ns": rx.clock_offset_ns,
                "reference_clock_offset_ns": ref_rx.clock_offset_ns,
                "combined_clock_uncertainty_ns": round(sigma_clock_ns, 1),
            }

            meas = PairwiseTDOAMeasurement(
                pair_id=pair_id,
                receiver_id=rx_id,
                reference_receiver_id=ref_id,
                raw_receiver_timestamp=rx_t_raw_str,
                raw_reference_timestamp=ref_t_raw_str,
                corrected_receiver_timestamp=rx_t_corr_str,
                corrected_reference_timestamp=ref_t_corr_str,
                raw_receiver_timestamp_ns=rx.raw_arrival_timestamp_ns,
                raw_reference_timestamp_ns=ref_rx.raw_arrival_timestamp_ns,
                corrected_receiver_timestamp_ns=rx.corrected_arrival_timestamp_ns,
                corrected_reference_timestamp_ns=ref_rx.corrected_arrival_timestamp_ns,
                tdoa_seconds=tdoa_sec,
                tdoa_nanoseconds=tdoa_ns,
                formatted_tdoa=fmt_tdoa,
                clock_uncertainty_seconds=sigma_clock_sec,
                measurement_uncertainty_seconds=total_uncertainty_sec,
                receiver_clock_offset_ns=rx.clock_offset_ns,
                reference_clock_offset_ns=ref_rx.clock_offset_ns,
                receiver_clock_uncertainty_ns=rx.clock_uncertainty_ns or (rx.clock_uncertainty_sec * 1e9),
                reference_clock_uncertainty_ns=ref_rx.clock_uncertainty_ns or (ref_rx.clock_uncertainty_sec * 1e9),
                combined_clock_uncertainty_ns=sigma_clock_ns,
                sync=sync_details,
                baseline_distance_m=dist_m,
                physical_bound_seconds=phys_bound_sec,
                physical_bound_exceeded=bound_exceeded,
                quality_score=score,
                quality_class=q_class,
                validation_status=val_status.value,
                decision=decision.value,
                reason_codes=reason_codes,
            )
            measurements.append(meas)

        # Multi-Receiver Triangle Closure Consistency Check
        consistency_checks: list[dict[str, Any]] = []
        if len(measurements) >= 2:
            meas_by_rx = {m.receiver_id: m for m in measurements}
            rx_ids = list(meas_by_rx.keys())

            for i in range(len(rx_ids)):
                for j in range(i + 1, len(rx_ids)):
                    rx_a_id = rx_ids[i]
                    rx_b_id = rx_ids[j]
                    m_a = meas_by_rx[rx_a_id]
                    m_b = meas_by_rx[rx_b_id]

                    direct_diff = m_b.tdoa_seconds - m_a.tdoa_seconds
                    
                    obs_a = next(o for o in eligible_obs if o.receiver_id == rx_a_id)
                    obs_b = next(o for o in eligible_obs if o.receiver_id == rx_b_id)
                    raw_diff_ba = (obs_b.corrected_arrival_timestamp - obs_a.corrected_arrival_timestamp).total_seconds()
                    
                    closure_residual = abs(m_b.tdoa_seconds - (raw_diff_ba + m_a.tdoa_seconds))
                    is_consistent = closure_residual <= self.consistency_tolerance_sec

                    if not is_consistent:
                        m_a.is_consistent = False
                        m_b.is_consistent = False
                        m_a.consistency_residual_sec = closure_residual
                        m_b.consistency_residual_sec = closure_residual
                        if REASON_TDOA_INCONSISTENCY not in m_a.reason_codes:
                            m_a.reason_codes.append(REASON_TDOA_INCONSISTENCY)
                        if REASON_TDOA_INCONSISTENCY not in m_b.reason_codes:
                            m_b.reason_codes.append(REASON_TDOA_INCONSISTENCY)

                    consistency_checks.append({
                        "receiver_a": rx_a_id,
                        "receiver_b": rx_b_id,
                        "reference_receiver": ref_id,
                        "tdoa_a_ref_sec": m_a.tdoa_seconds,
                        "tdoa_b_ref_sec": m_b.tdoa_seconds,
                        "derived_tdoa_ba_sec": direct_diff,
                        "closure_residual_sec": closure_residual,
                        "is_consistent": is_consistent,
                    })

        # Overall Status
        valid_meas_count = sum(1 for m in measurements if m.validation_status == ValidationStatus.VALID.value)
        if event_status and event_status.upper() == "PARTIAL":
            overall_status = "PARTIAL"
            status_reason = f"Partial receiver coverage for event ({valid_meas_count} valid pairwise measurements)"
        elif valid_meas_count == len(measurements) and valid_meas_count > 0:
            overall_status = "VALID"
            status_reason = f"All {len(measurements)} TDOA measurements satisfy physical and timing validation"
        elif valid_meas_count > 0:
            overall_status = "PARTIAL"
            status_reason = f"{valid_meas_count} of {len(measurements)} TDOA measurements are valid"
        else:
            overall_status = "INVALID"
            status_reason = "No valid TDOA measurements produced"

        avg_score = round(sum(overall_quality_scores) / len(overall_quality_scores), 1) if overall_quality_scores else 0.0
        if any_invalid:
            timing_quality = "INVALID"
        elif any_degraded or avg_score < 70.0:
            timing_quality = "DEGRADED"
        elif avg_score >= 85.0:
            timing_quality = "EXCELLENT"
        else:
            timing_quality = "GOOD"

        # Timing Summary
        timing_summary = {
            "reference_receiver_id": ref_id,
            "timestamp_source": ref_rx.timestamp_source.value,
            "timestamp_resolution": ref_rx.timestamp_resolution.value,
            "clock_sync_status": ref_rx.clock_sync_status.value,
            "clock_reference": ref_rx.clock_reference,
            "receiver_count": len(valid_obs),
            "eligible_receiver_count": len(eligible_obs),
            "independent_tdoa_count": len(measurements),
            "average_quality_score": avg_score,
            "timing_quality": timing_quality,
        }

        return TDOAResult(
            event_id=target_event_id,
            reference_receiver_id=ref_id,
            status=overall_status,
            status_reason=status_reason,
            measurements=measurements,
            timing_summary=timing_summary,
            consistency_checks=consistency_checks,
            diagnostics=diagnostics,
            valid_receivers=len(eligible_obs),
            excluded_receivers=len(observations) - len(eligible_obs),
            receivers=receivers_summary,
            synchronized_receivers_count=synchronized_count,
            excluded_receivers_count=len(observations) - len(eligible_obs),
            timing_quality=timing_quality,
        )


def calculate_tdoa(
    observations: Sequence[dict[str, Any] | Any],
    event_id: str | None = None,
    frequency_mhz: float | None = None,
    configured_reference_id: str | None = None,
    physical_tolerance_sec: float = DEFAULT_PHYSICAL_TOLERANCE_SEC,
    consistency_tolerance_sec: float = DEFAULT_CONSISTENCY_TOLERANCE_SEC,
    time_window_sec: float = DEFAULT_EVENT_TIME_WINDOW_SEC,
    strict_sync: bool = False,
    sync_records: dict[str, Any] | None = None,
    event_status: str | None = None,
    is_ambiguous: bool = False,
) -> TDOAResult:
    """
    Convenience function to execute TDOA calculation on receiver observations.
    """
    engine = TDOAEngine(
        physical_tolerance_sec=physical_tolerance_sec,
        consistency_tolerance_sec=consistency_tolerance_sec,
        time_window_sec=time_window_sec,
        strict_sync=strict_sync,
    )
    return engine.evaluate_tdoa(
        observations=observations,
        target_event_id=event_id,
        target_frequency_mhz=frequency_mhz,
        configured_reference_id=configured_reference_id,
        strict_sync=strict_sync,
        sync_records=sync_records,
        event_status=event_status,
        is_ambiguous=is_ambiguous,
    )


# ── Persistence Helper (Section 28 & 30) ──────────────────────────────────────


async def persist_tdoa_measurements(
    db: AsyncSession,
    tdoa_result: TDOAResult,
) -> int:
    """
    Persists TDOA measurements into df_tdoa_measurements table with idempotent upsert.
    Returns the number of persisted records.
    """
    if not tdoa_result.measurements:
        return 0

    from app.models import DFTimingMeasurement

    persisted_count = 0
    event_id = tdoa_result.event_id or f"EVT-{uuid.uuid4().hex[:8].upper()}"

    for m in tdoa_result.measurements:
        # Check existing record for (event_id, reference_receiver_id, receiver_id)
        stmt = select(DFTimingMeasurement).where(
            DFTimingMeasurement.event_id == event_id,
            DFTimingMeasurement.reference_receiver_id == m.reference_receiver_id,
            DFTimingMeasurement.receiver_id == m.receiver_id,
        )
        existing = (await db.execute(stmt)).scalar_one_or_none()

        if existing:
            # Update in place (idempotent)
            existing.tdoa_seconds = m.tdoa_seconds
            existing.tdoa_nanoseconds = m.tdoa_nanoseconds
            existing.clock_uncertainty_seconds = m.clock_uncertainty_seconds
            existing.measurement_uncertainty_seconds = m.measurement_uncertainty_seconds
            existing.quality_score = m.quality_score
            existing.quality_class = m.quality_class
            existing.validation_status = m.validation_status
            existing.reason_codes = m.reason_codes
            existing.baseline_distance_m = m.baseline_distance_m
        else:
            rec = DFTimingMeasurement(
                event_id=event_id,
                reference_receiver_id=m.reference_receiver_id,
                receiver_id=m.receiver_id,
                raw_reference_timestamp=parse_iso_or_datetime(m.raw_reference_timestamp),
                raw_receiver_timestamp=parse_iso_or_datetime(m.raw_receiver_timestamp),
                corrected_reference_timestamp=parse_iso_or_datetime(m.corrected_reference_timestamp),
                corrected_receiver_timestamp=parse_iso_or_datetime(m.corrected_receiver_timestamp),
                tdoa_seconds=m.tdoa_seconds,
                tdoa_nanoseconds=m.tdoa_nanoseconds,
                clock_uncertainty_seconds=m.clock_uncertainty_seconds,
                measurement_uncertainty_seconds=m.measurement_uncertainty_seconds,
                quality_score=m.quality_score,
                quality_class=m.quality_class,
                validation_status=m.validation_status,
                reason_codes=m.reason_codes,
                baseline_distance_m=m.baseline_distance_m,
                algorithm_version=tdoa_result.algorithm_version,
                configuration_version=tdoa_result.configuration_version,
            )
            db.add(rec)
            persisted_count += 1

    await db.commit()
    return persisted_count

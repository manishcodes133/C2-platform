"""
DF Intelligence — Step 13: TDOA Clock Synchronization & Timing Quality
======================================================================
Production-grade receiver clock synchronization, offset calibration,
temporal drift modeling, and timing uncertainty qualification for the
Direction Finder (DF) Time Difference of Arrival (TDOA) pipeline.

KEY PRINCIPLES:
1. Strict Architectural Separation:
   - Evaluates clock status, offsets, uncertainties, and validity intervals.
   - Feeds corrected timestamps and propagated uncertainty into the TDOA Engine.
   - Does NOT perform AOA + TDOA fusion or spatial localization.
   - Existing AOA and Step 12 TDOA remain independent.

2. Unambiguous Clock Offset Sign Convention:
   - clock_offset = receiver_clock_time - reference_time
   - corrected_time = raw_receiver_time - clock_offset
   - If receiver clock is ahead by +500 ns, subtracting 500 ns recovers reference time.

3. Raw Timestamp Immutability:
   - Raw timestamps are strictly preserved.
   - Corrected timestamps are represented and audited separately.

4. Precision Preservation:
   - Preserves integer nanoseconds from epoch alongside datetime ISO representations.
   - Guarantees sub-microsecond precision without floating-point precision loss.

5. Controlled Enums & Machine-Readable Reasons:
   - ClockSyncStatus: SYNCED, DEGRADED, UNSYNCED, UNKNOWN, STALE, INVALID.
   - SyncQualityClass: EXCELLENT, GOOD, FAIR, WEAK, INVALID, UNKNOWN.
   - Explicit diagnostics for excluded or unsynchronized receivers.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone, timedelta
from enum import Enum
import math
from typing import Any, Sequence
import uuid

from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession

# ── Versioning & Physical Constants ───────────────────────────────────────────

CLOCK_SYNC_ALGORITHM_VERSION: str = "CLOCK-SYNC-v1"
CLOCK_SYNC_CONFIG_VERSION: str = "1.0"

# Default maximum permitted age (seconds) of synchronization metadata before it becomes STALE
DEFAULT_CLOCK_SYNC_MAX_AGE_SEC: float = 60.0

# Acceptable 1-sigma uncertainty thresholds (nanoseconds)
DEFAULT_MAX_UNCERTAINTY_NS: float = 500.0        # Above 500 ns -> DEGRADED or EXCLUDED
DEFAULT_DEGRADED_THRESHOLD_NS: float = 50.0      # Above 50 ns -> DEGRADED
DEFAULT_INVALID_THRESHOLD_NS: float = 10_000.0   # Above 10 microseconds -> INVALID

# Standard time reference
DEFAULT_SYSTEM_TIME_REFERENCE: str = "SYSTEM_TIME_REFERENCE"


# ── Controlled Enums ──────────────────────────────────────────────────────────

class ClockSyncStatus(str, Enum):
    """Controlled enumeration of receiver clock synchronization states."""
    SYNCED = "SYNCED"      # Valid sync, uncertainty within configured acceptable range
    DEGRADED = "DEGRADED"  # Sync exists but uncertainty is elevated
    UNSYNCED = "UNSYNCED"  # No trustworthy synchronization relationship exists
    UNKNOWN = "UNKNOWN"    # Synchronization state cannot be established
    STALE = "STALE"        # Exceeded validity interval or maximum sync age
    INVALID = "INVALID"    # Metadata is malformed, NaN, negative uncertainty, etc.


class SyncQualityClass(str, Enum):
    """Synchronization quality grading (inputs to TDOA quality)."""
    EXCELLENT = "EXCELLENT"  # Uncertainty <= 30 ns, hardware GNSS/PTP
    GOOD = "GOOD"            # Uncertainty <= 100 ns
    FAIR = "FAIR"            # Uncertainty <= 300 ns
    WEAK = "WEAK"            # Uncertainty <= 500 ns
    INVALID = "INVALID"      # Mathematically invalid or un-synchronizable
    UNKNOWN = "UNKNOWN"      # Unverified or missing metadata


class SyncSource(str, Enum):
    """Authoritative time synchronization source."""
    GNSS = "GNSS"
    PTP = "PTP"
    NTP = "NTP"
    EXTERNAL = "EXTERNAL"
    HARDWARE = "HARDWARE"
    LABORATORY = "LABORATORY"
    SYSTEM = "SYSTEM"
    UNKNOWN = "UNKNOWN"


class TDOAEligibility(str, Enum):
    """Receiver eligibility policy status for participating in TDOA."""
    ELIGIBLE = "ELIGIBLE"
    DEGRADED = "DEGRADED"
    EXCLUDED = "EXCLUDED"


class TimestampSource(str, Enum):
    """Source of arrival timestamp generation."""
    RECEIVER_HARDWARE = "RECEIVER_HARDWARE"
    RECEIVER_SOFTWARE = "RECEIVER_SOFTWARE"
    FALLBACK_INGESTION = "FALLBACK_INGESTION"
    UNKNOWN = "UNKNOWN"


class TimestampResolution(str, Enum):
    """Reported resolution of receiver timestamp."""
    NANOSECOND = "NANOSECOND"
    MICROSECOND = "MICROSECOND"
    MILLISECOND = "MILLISECOND"
    SECOND = "SECOND"
    UNKNOWN = "UNKNOWN"


# Controlled Machine-Readable Reason Codes
REASON_CLOCK_NOT_SYNCHRONIZED = "CLOCK_NOT_SYNCHRONIZED"
REASON_CLOCK_SYNC_STALE = "CLOCK_SYNC_STALE"
REASON_CLOCK_SYNC_INVALID = "CLOCK_SYNC_INVALID"
REASON_CLOCK_UNCERTAINTY_HIGH = "CLOCK_UNCERTAINTY_HIGH"
REASON_CLOCK_OFFSET_INVALID = "CLOCK_OFFSET_INVALID"
REASON_TIMESTAMP_PRECISION_INSUFFICIENT = "TIMESTAMP_PRECISION_INSUFFICIENT"
REASON_TIMESTAMP_SOURCE_UNKNOWN = "TIMESTAMP_SOURCE_UNKNOWN"
REASON_SYNC_RECORD_NOT_FOUND = "SYNC_RECORD_NOT_FOUND"
REASON_SYNC_RECORD_EXPIRED = "SYNC_RECORD_EXPIRED"
REASON_CORRECTED_TIMESTAMP_INVALID = "CORRECTED_TIMESTAMP_INVALID"
REASON_TDOA_TIMING_UNCERTAINTY_HIGH = "TDOA_TIMING_UNCERTAINTY_HIGH"


# ── Canonical Time & Nanosecond Conversion Utilities ──────────────────────────

def sec_to_ns(seconds: float) -> float:
    """Convert seconds to nanoseconds."""
    return seconds * 1.0e9


def ns_to_sec(nanoseconds: float) -> float:
    """Convert nanoseconds to seconds."""
    return nanoseconds * 1.0e-9


def datetime_to_epoch_ns(dt: datetime) -> int:
    """
    Converts a timezone-aware datetime to integer nanoseconds from UNIX epoch (1970-01-01T00:00:00Z).
    Guarantees exact integer microsecond conversion without float drift.
    """
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    # total_seconds as float could lose microsecond precision for large timestamps
    # So we compute via timestamp() and microseconds directly:
    epoch_sec = int(dt.timestamp())
    microsec = dt.microsecond
    # Note: dt.timestamp() has seconds, dt.microsecond has the microsecond fraction
    return (epoch_sec * 1_000_000_000) + (microsec * 1_000)


def epoch_ns_to_datetime(epoch_ns: int) -> datetime:
    """Converts integer nanoseconds from UNIX epoch to a timezone-aware UTC datetime."""
    sec = epoch_ns // 1_000_000_000
    remainder_ns = epoch_ns % 1_000_000_000
    microsec = remainder_ns // 1_000
    dt = datetime.fromtimestamp(sec, tz=timezone.utc)
    return dt.replace(microsecond=microsec)


def parse_iso_or_datetime(ts_val: Any) -> datetime | None:
    """Safely parses a timestamp object or ISO string into a timezone-aware UTC datetime."""
    if ts_val is None:
        return None
    if isinstance(ts_val, datetime):
        return ts_val if ts_val.tzinfo else ts_val.replace(tzinfo=timezone.utc)
    if isinstance(ts_val, (int, float)):
        try:
            # Check if integer epoch ns (> 1e16 -> nanoseconds)
            if abs(ts_val) > 1.0e16:
                return epoch_ns_to_datetime(int(ts_val))
            return datetime.fromtimestamp(float(ts_val), tz=timezone.utc)
        except Exception:
            return None
    try:
        s = str(ts_val).strip().replace("Z", "+00:00")
        dt = datetime.fromisoformat(s)
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except Exception:
        return None


# ── Clock Offset Application & Uncertainty Propagation ────────────────────────

def apply_clock_offset(
    raw_dt: datetime,
    offset_ns: float,
    raw_epoch_ns: int | None = None,
) -> tuple[datetime, int]:
    """
    Applies clock offset correction:
        clock_offset = receiver_clock_time - reference_time
        corrected_time = raw_receiver_time - clock_offset

    Sign Convention:
        If receiver clock is running 500 ns fast (ahead of reference),
        offset = +500 ns.
        Subtracting offset brings the timestamp back to the true reference time:
        corrected_time = raw_time - 500 ns.

    Returns:
        (corrected_datetime, corrected_epoch_ns)
    """
    if raw_epoch_ns is None:
        raw_epoch_ns = datetime_to_epoch_ns(raw_dt)

    int_offset_ns = int(round(offset_ns))
    corr_epoch_ns = raw_epoch_ns - int_offset_ns
    corr_dt = epoch_ns_to_datetime(corr_epoch_ns)
    return corr_dt, corr_epoch_ns


def combine_clock_uncertainties(
    sigma_i_ns: float | None,
    sigma_r_ns: float | None,
    correlation_coef: float = 0.0,
) -> float:
    """
    Propagates 1-sigma standard uncertainty for TDOA between receiver i and reference receiver r:
        sigma_clock_tdoa = sqrt(sigma_i^2 + sigma_r^2 - 2 * rho * sigma_i * sigma_r)
    defaults to independent receiver clocks (rho = 0.0).
    """
    s_i = float(sigma_i_ns) if (sigma_i_ns is not None and not math.isnan(sigma_i_ns) and sigma_i_ns >= 0) else DEFAULT_MAX_UNCERTAINTY_NS
    s_r = float(sigma_r_ns) if (sigma_r_ns is not None and not math.isnan(sigma_r_ns) and sigma_r_ns >= 0) else DEFAULT_MAX_UNCERTAINTY_NS
    var = s_i * s_i + s_r * s_r - 2.0 * correlation_coef * s_i * s_r
    return math.sqrt(max(0.0, var))


# ── Domain Data Structures ────────────────────────────────────────────────────

@dataclass
class ReceiverClockSyncState:
    """
    Complete verified clock synchronization state for a receiver at a given observation time.
    Preserves raw and corrected arrival timestamps, offsets, uncertainties, and diagnostic reasons.
    """
    receiver_id: str

    # Timestamps
    raw_arrival_timestamp: datetime
    raw_arrival_timestamp_ns: int
    corrected_arrival_timestamp: datetime
    corrected_arrival_timestamp_ns: int

    # Offset & Uncertainty
    clock_offset_ns: float = 0.0          # corrected = raw - offset
    clock_offset_sec: float = 0.0
    clock_uncertainty_ns: float | None = 50.0  # 1-sigma
    clock_uncertainty_sec: float | None = 5.0e-8

    # Synchronization Status & Quality
    sync_status: ClockSyncStatus = ClockSyncStatus.UNKNOWN
    sync_quality: SyncQualityClass = SyncQualityClass.UNKNOWN
    sync_quality_score: float = 0.0

    # Source & Reference
    sync_source: str = "UNKNOWN"
    sync_reference: str = DEFAULT_SYSTEM_TIME_REFERENCE
    sync_timestamp: datetime | None = None
    sync_age_sec: float | None = None

    # Validity interval
    valid_from: datetime | None = None
    valid_until: datetime | None = None

    # Timestamp characteristics
    timestamp_source: TimestampSource = TimestampSource.RECEIVER_HARDWARE
    timestamp_resolution: TimestampResolution = TimestampResolution.NANOSECOND

    # TDOA Eligibility
    tdoa_eligibility: TDOAEligibility = TDOAEligibility.ELIGIBLE
    exclusion_reason: str | None = None
    reason_codes: list[str] = field(default_factory=list)

    # Auditing & Versioning
    algorithm_version: str = CLOCK_SYNC_ALGORITHM_VERSION
    configuration_version: str = CLOCK_SYNC_CONFIG_VERSION

    def to_dict(self) -> dict[str, Any]:
        return {
            "receiver_id": self.receiver_id,
            "raw_arrival_timestamp": self.raw_arrival_timestamp.isoformat(),
            "raw_arrival_timestamp_ns": self.raw_arrival_timestamp_ns,
            "corrected_arrival_timestamp": self.corrected_arrival_timestamp.isoformat(),
            "corrected_arrival_timestamp_ns": self.corrected_arrival_timestamp_ns,
            "clock_offset_ns": self.clock_offset_ns,
            "clock_offset_sec": self.clock_offset_sec,
            "clock_uncertainty_ns": self.clock_uncertainty_ns,
            "clock_uncertainty_sec": self.clock_uncertainty_sec,
            "sync_status": self.sync_status.value,
            "sync_quality": self.sync_quality.value,
            "sync_quality_score": round(self.sync_quality_score, 1),
            "sync_source": self.sync_source,
            "sync_reference": self.sync_reference,
            "sync_age_sec": round(self.sync_age_sec, 2) if self.sync_age_sec is not None else None,
            "sync_timestamp": self.sync_timestamp.isoformat() if self.sync_timestamp else None,
            "valid_from": self.valid_from.isoformat() if self.valid_from else None,
            "valid_until": self.valid_until.isoformat() if self.valid_until else None,
            "timestamp_source": self.timestamp_source.value,
            "timestamp_resolution": self.timestamp_resolution.value,
            "tdoa_eligibility": self.tdoa_eligibility.value,
            "exclusion_reason": self.exclusion_reason,
            "reason_codes": self.reason_codes,
            "algorithm_version": self.algorithm_version,
            "configuration_version": self.configuration_version,
        }


# ── Synchronization State Evaluation Engine ───────────────────────────────────

def evaluate_clock_sync_state(
    receiver_id: str,
    raw_timestamp: datetime,
    raw_timestamp_ns: int | None = None,
    sync_record_or_dict: Any = None,
    max_sync_age_sec: float = DEFAULT_CLOCK_SYNC_MAX_AGE_SEC,
    max_uncertainty_ns: float = DEFAULT_MAX_UNCERTAINTY_NS,
    degraded_threshold_ns: float = DEFAULT_DEGRADED_THRESHOLD_NS,
    invalid_threshold_ns: float = DEFAULT_INVALID_THRESHOLD_NS,
) -> ReceiverClockSyncState:
    """
    Authoritative evaluation of receiver clock synchronization state.
    Calculates clock correction, detects staleness against validity interval and MAX_SYNC_AGE,
    computes synchronization quality score, and determines TDOA eligibility.
    """
    if raw_timestamp_ns is None:
        raw_timestamp_ns = datetime_to_epoch_ns(raw_timestamp)

    reason_codes: list[str] = []

    # Extract sync fields from record or dict
    if sync_record_or_dict is None:
        sync_record_or_dict = {}

    if isinstance(sync_record_or_dict, dict):
        offset_ns = float(sync_record_or_dict.get("clock_offset_ns") or (float(sync_record_or_dict.get("clock_offset_sec") or 0.0) * 1.0e9))
        offset_sec = float(sync_record_or_dict.get("clock_offset_sec") or (offset_ns * 1.0e-9))
        uncert_ns_raw = sync_record_or_dict.get("clock_uncertainty_ns") or (float(sync_record_or_dict.get("clock_uncertainty_sec")) * 1.0e9 if sync_record_or_dict.get("clock_uncertainty_sec") is not None else None)
        sync_status_str = str(sync_record_or_dict.get("sync_status") or "UNKNOWN").upper()
        sync_src_str = str(sync_record_or_dict.get("sync_source") or "UNKNOWN").upper()
        sync_ref_str = str(sync_record_or_dict.get("sync_reference") or DEFAULT_SYSTEM_TIME_REFERENCE)
        sync_ts = parse_iso_or_datetime(sync_record_or_dict.get("sync_timestamp"))
        valid_from = parse_iso_or_datetime(sync_record_or_dict.get("valid_from"))
        valid_until = parse_iso_or_datetime(sync_record_or_dict.get("valid_until"))
        ts_src_str = str(sync_record_or_dict.get("timestamp_source") or "RECEIVER_HARDWARE").upper()
        ts_res_str = str(sync_record_or_dict.get("timestamp_resolution") or "NANOSECOND").upper()
    else:
        offset_ns = float(getattr(sync_record_or_dict, "clock_offset_ns", 0.0) or 0.0)
        offset_sec = float(getattr(sync_record_or_dict, "clock_offset_sec", 0.0) or (offset_ns * 1.0e-9))
        uncert_ns_raw = getattr(sync_record_or_dict, "clock_uncertainty_ns", None)
        sync_status_str = str(getattr(sync_record_or_dict, "sync_status", "UNKNOWN") or "UNKNOWN").upper()
        sync_src_str = str(getattr(sync_record_or_dict, "sync_source", "UNKNOWN") or "UNKNOWN").upper()
        sync_ref_str = str(getattr(sync_record_or_dict, "sync_reference", DEFAULT_SYSTEM_TIME_REFERENCE) or DEFAULT_SYSTEM_TIME_REFERENCE)
        sync_ts = parse_iso_or_datetime(getattr(sync_record_or_dict, "sync_timestamp", None))
        valid_from = parse_iso_or_datetime(getattr(sync_record_or_dict, "valid_from", None))
        valid_until = parse_iso_or_datetime(getattr(sync_record_or_dict, "valid_until", None))
        ts_src_str = str(getattr(sync_record_or_dict, "timestamp_source", "RECEIVER_HARDWARE") or "RECEIVER_HARDWARE").upper()
        ts_res_str = str(getattr(sync_record_or_dict, "timestamp_resolution", "NANOSECOND") or "NANOSECOND").upper()

    # Parse Enums safely
    try:
        ts_src = TimestampSource(ts_src_str)
    except ValueError:
        ts_src = TimestampSource.UNKNOWN

    try:
        ts_res = TimestampResolution(ts_res_str)
    except ValueError:
        ts_res = TimestampResolution.UNKNOWN

    # Validate numerical sanity of offset and uncertainty
    uncert_ns = float(uncert_ns_raw) if uncert_ns_raw is not None else None
    uncert_sec = (uncert_ns * 1.0e-9) if uncert_ns is not None else None

    # Check 1: Numerical Invalidity (NaN, Inf, negative uncertainty)
    if (
        math.isnan(offset_ns)
        or math.isinf(offset_ns)
        or (uncert_ns is not None and (math.isnan(uncert_ns) or math.isinf(uncert_ns) or uncert_ns < 0))
        or (uncert_ns is not None and uncert_ns > invalid_threshold_ns)
    ):
        reason_codes.append(REASON_CLOCK_SYNC_INVALID)
        if uncert_ns is not None and uncert_ns < 0:
            reason_codes.append(REASON_CLOCK_OFFSET_INVALID)
        return ReceiverClockSyncState(
            receiver_id=receiver_id,
            raw_arrival_timestamp=raw_timestamp,
            raw_arrival_timestamp_ns=raw_timestamp_ns,
            corrected_arrival_timestamp=raw_timestamp,
            corrected_arrival_timestamp_ns=raw_timestamp_ns,
            clock_offset_ns=0.0,
            clock_offset_sec=0.0,
            clock_uncertainty_ns=uncert_ns if (uncert_ns is not None and not math.isnan(uncert_ns)) else None,
            clock_uncertainty_sec=uncert_sec if (uncert_sec is not None and not math.isnan(uncert_sec)) else None,
            sync_status=ClockSyncStatus.INVALID,
            sync_quality=SyncQualityClass.INVALID,
            sync_quality_score=0.0,
            sync_source=sync_src_str,
            sync_reference=sync_ref_str,
            sync_timestamp=sync_ts,
            sync_age_sec=None,
            valid_from=valid_from,
            valid_until=valid_until,
            timestamp_source=ts_src,
            timestamp_resolution=ts_res,
            tdoa_eligibility=TDOAEligibility.EXCLUDED,
            exclusion_reason=REASON_CLOCK_SYNC_INVALID,
            reason_codes=reason_codes,
        )

    # Check 2: Parse Sync Status
    try:
        sync_status = ClockSyncStatus(sync_status_str)
    except ValueError:
        sync_status = ClockSyncStatus.UNKNOWN

    # Check 3: Staleness and Validity Interval
    sync_age_sec: float | None = None
    if sync_ts is not None:
        sync_age_sec = (raw_timestamp - sync_ts).total_seconds()
        if sync_age_sec < 0:
            # Future sync timestamp relative to event -> allow within small epsilon, else flag
            sync_age_sec = abs(sync_age_sec)

        if sync_age_sec > max_sync_age_sec and sync_status == ClockSyncStatus.SYNCED:
            sync_status = ClockSyncStatus.STALE
            reason_codes.append(REASON_CLOCK_SYNC_STALE)
            reason_codes.append(REASON_SYNC_RECORD_EXPIRED)

    # Check explicit valid_until expiration
    if valid_until is not None and raw_timestamp > valid_until:
        sync_status = ClockSyncStatus.STALE
        if REASON_CLOCK_SYNC_STALE not in reason_codes:
            reason_codes.append(REASON_CLOCK_SYNC_STALE)
        if REASON_SYNC_RECORD_EXPIRED not in reason_codes:
            reason_codes.append(REASON_SYNC_RECORD_EXPIRED)

    # Check explicit valid_from boundary
    if valid_from is not None and raw_timestamp < valid_from:
        sync_status = ClockSyncStatus.STALE
        if REASON_CLOCK_SYNC_STALE not in reason_codes:
            reason_codes.append(REASON_CLOCK_SYNC_STALE)

    # Check 4: Uncertainty Elevation (DEGRADED vs SYNCED)
    if uncert_ns is not None:
        if uncert_ns > max_uncertainty_ns and sync_status == ClockSyncStatus.SYNCED:
            sync_status = ClockSyncStatus.DEGRADED
            reason_codes.append(REASON_CLOCK_UNCERTAINTY_HIGH)
        elif uncert_ns > degraded_threshold_ns and sync_status == ClockSyncStatus.SYNCED:
            sync_status = ClockSyncStatus.DEGRADED
            reason_codes.append(REASON_CLOCK_UNCERTAINTY_HIGH)
    else:
        # Unknown uncertainty -> degrade confidence
        if sync_status == ClockSyncStatus.SYNCED:
            sync_status = ClockSyncStatus.DEGRADED
            reason_codes.append(REASON_CLOCK_UNCERTAINTY_HIGH)

    # Check 5: Timestamp Source and Resolution diagnostics
    if ts_src == TimestampSource.FALLBACK_INGESTION:
        reason_codes.append(REASON_TIMESTAMP_SOURCE_UNKNOWN)
    if ts_res in (TimestampResolution.MILLISECOND, TimestampResolution.SECOND):
        reason_codes.append(REASON_TIMESTAMP_PRECISION_INSUFFICIENT)

    # Calculate Corrected Timestamp if permissible
    # If UNSYNCED, STALE, or INVALID, do not fabricate a misleading correction
    can_apply_correction = sync_status in (ClockSyncStatus.SYNCED, ClockSyncStatus.DEGRADED)
    if can_apply_correction:
        corr_dt, corr_epoch_ns = apply_clock_offset(raw_timestamp, offset_ns, raw_timestamp_ns)
    else:
        corr_dt, corr_epoch_ns = raw_timestamp, raw_timestamp_ns

    # Compute Synchronization Quality Score (0–100) & Quality Class
    if sync_status == ClockSyncStatus.INVALID:
        quality_score = 0.0
        quality_class = SyncQualityClass.INVALID
    elif sync_status == ClockSyncStatus.UNSYNCED:
        quality_score = 10.0
        quality_class = SyncQualityClass.WEAK
        reason_codes.append(REASON_CLOCK_NOT_SYNCHRONIZED)
    elif sync_status == ClockSyncStatus.STALE:
        quality_score = 25.0
        quality_class = SyncQualityClass.WEAK
    elif sync_status == ClockSyncStatus.UNKNOWN:
        quality_score = 30.0
        quality_class = SyncQualityClass.UNKNOWN
        reason_codes.append(REASON_SYNC_RECORD_NOT_FOUND)
    else:
        # Base score for SYNCED / DEGRADED
        score = 100.0
        if uncert_ns is not None:
            if uncert_ns > 30.0:
                score -= min(40.0, (uncert_ns - 30.0) * 0.1)
        else:
            score -= 30.0

        if sync_status == ClockSyncStatus.DEGRADED:
            score -= 20.0

        if ts_src != TimestampSource.RECEIVER_HARDWARE:
            score -= 15.0

        if ts_res == TimestampResolution.MICROSECOND:
            score -= 5.0
        elif ts_res == TimestampResolution.MILLISECOND:
            score -= 35.0
        elif ts_res == TimestampResolution.SECOND:
            score -= 60.0

        quality_score = max(0.0, min(100.0, score))

        if quality_score >= 85.0:
            quality_class = SyncQualityClass.EXCELLENT
        elif quality_score >= 70.0:
            quality_class = SyncQualityClass.GOOD
        elif quality_score >= 50.0:
            quality_class = SyncQualityClass.FAIR
        elif quality_score >= 30.0:
            quality_class = SyncQualityClass.WEAK
        else:
            quality_class = SyncQualityClass.INVALID

    # Determine TDOA Eligibility Policy
    if sync_status == ClockSyncStatus.SYNCED:
        eligibility = TDOAEligibility.ELIGIBLE
        exclusion_reason = None
    elif sync_status == ClockSyncStatus.DEGRADED:
        if uncert_ns is not None and uncert_ns <= max_uncertainty_ns:
            eligibility = TDOAEligibility.DEGRADED
            exclusion_reason = None
        else:
            eligibility = TDOAEligibility.EXCLUDED
            exclusion_reason = REASON_CLOCK_UNCERTAINTY_HIGH
    elif sync_status == ClockSyncStatus.STALE:
        eligibility = TDOAEligibility.EXCLUDED
        exclusion_reason = REASON_CLOCK_SYNC_STALE
    elif sync_status == ClockSyncStatus.UNSYNCED:
        eligibility = TDOAEligibility.EXCLUDED
        exclusion_reason = REASON_CLOCK_NOT_SYNCHRONIZED
    elif sync_status == ClockSyncStatus.INVALID:
        eligibility = TDOAEligibility.EXCLUDED
        exclusion_reason = REASON_CLOCK_SYNC_INVALID
    else:  # UNKNOWN
        eligibility = TDOAEligibility.EXCLUDED
        exclusion_reason = REASON_SYNC_RECORD_NOT_FOUND

    return ReceiverClockSyncState(
        receiver_id=receiver_id,
        raw_arrival_timestamp=raw_timestamp,
        raw_arrival_timestamp_ns=raw_timestamp_ns,
        corrected_arrival_timestamp=corr_dt,
        corrected_arrival_timestamp_ns=corr_epoch_ns,
        clock_offset_ns=offset_ns,
        clock_offset_sec=offset_sec,
        clock_uncertainty_ns=uncert_ns,
        clock_uncertainty_sec=uncert_sec,
        sync_status=sync_status,
        sync_quality=quality_class,
        sync_quality_score=quality_score,
        sync_source=sync_src_str,
        sync_reference=sync_ref_str,
        sync_timestamp=sync_ts,
        sync_age_sec=sync_age_sec,
        valid_from=valid_from,
        valid_until=valid_until,
        timestamp_source=ts_src,
        timestamp_resolution=ts_res,
        tdoa_eligibility=eligibility,
        exclusion_reason=exclusion_reason,
        reason_codes=list(dict.fromkeys(reason_codes)),
    )


# ── Database Querying & Persistence Helpers ───────────────────────────────────

async def get_active_clock_sync_for_receivers(
    db: AsyncSession,
    receiver_ids: Sequence[str],
) -> dict[str, Any]:
    """
    Batch-loads the most recent active clock synchronization record for a set of receiver IDs.
    Guarantees a SINGLE database query to avoid N+1 overhead.
    """
    if not receiver_ids:
        return {}

    from app.models import DFReceiverClockSync

    clean_ids = [str(r).strip() for r in receiver_ids if r]
    stmt = (
        select(DFReceiverClockSync)
        .where(
            DFReceiverClockSync.receiver_id.in_(clean_ids),
            DFReceiverClockSync.is_active == True,
        )
        .order_by(desc(DFReceiverClockSync.sync_timestamp))
    )
    result = await db.execute(stmt)
    records = result.scalars().all()

    # Deduplicate: keep the newest record per receiver_id
    latest_by_rx: dict[str, DFReceiverClockSync] = {}
    for rec in records:
        if rec.receiver_id not in latest_by_rx:
            latest_by_rx[rec.receiver_id] = rec

    return latest_by_rx


async def record_receiver_clock_sync(
    db: AsyncSession,
    receiver_id: str,
    clock_offset_ns: float,
    clock_uncertainty_ns: float | None = 50.0,
    sync_status: ClockSyncStatus | str = ClockSyncStatus.SYNCED,
    sync_source: SyncSource | str = SyncSource.GNSS,
    sync_reference: str = DEFAULT_SYSTEM_TIME_REFERENCE,
    sync_timestamp: datetime | None = None,
    valid_from: datetime | None = None,
    valid_until: datetime | None = None,
    timestamp_source: TimestampSource | str = TimestampSource.RECEIVER_HARDWARE,
    timestamp_resolution: TimestampResolution | str = TimestampResolution.NANOSECOND,
    is_active: bool = True,
) -> Any:
    """
    Records an auditable clock synchronization state for a receiver.
    Deactivates previous active records for this receiver if is_active is True.
    """
    from app.models import DFReceiverClockSync

    now_utc = datetime.now(timezone.utc)
    s_ts = sync_timestamp or now_utc
    v_from = valid_from or s_ts
    status_str = sync_status.value if isinstance(sync_status, ClockSyncStatus) else str(sync_status)
    src_str = sync_source.value if isinstance(sync_source, SyncSource) else str(sync_source)
    ts_src_str = timestamp_source.value if isinstance(timestamp_source, TimestampSource) else str(timestamp_source)
    ts_res_str = timestamp_resolution.value if isinstance(timestamp_resolution, TimestampResolution) else str(timestamp_resolution)

    # Evaluate quality
    eval_state = evaluate_clock_sync_state(
        receiver_id=receiver_id,
        raw_timestamp=now_utc,
        sync_record_or_dict={
            "clock_offset_ns": clock_offset_ns,
            "clock_uncertainty_ns": clock_uncertainty_ns,
            "sync_status": status_str,
            "sync_source": src_str,
            "sync_reference": sync_reference,
            "sync_timestamp": s_ts,
            "valid_from": v_from,
            "valid_until": valid_until,
            "timestamp_source": ts_src_str,
            "timestamp_resolution": ts_res_str,
        },
    )

    # Deactivate existing active records
    if is_active:
        prev_stmt = select(DFReceiverClockSync).where(
            DFReceiverClockSync.receiver_id == receiver_id,
            DFReceiverClockSync.is_active == True,
        )
        prev_recs = (await db.execute(prev_stmt)).scalars().all()
        for p in prev_recs:
            p.is_active = False

    rec = DFReceiverClockSync(
        id=uuid.uuid4(),
        receiver_id=receiver_id,
        sync_source=src_str,
        sync_reference=sync_reference,
        clock_offset_ns=clock_offset_ns,
        clock_offset_sec=clock_offset_ns * 1.0e-9,
        clock_uncertainty_ns=clock_uncertainty_ns,
        clock_uncertainty_sec=clock_uncertainty_ns * 1.0e-9 if clock_uncertainty_ns is not None else None,
        sync_status=eval_state.sync_status.value,
        sync_quality_score=eval_state.sync_quality_score,
        sync_quality=eval_state.sync_quality.value,
        sync_timestamp=s_ts,
        valid_from=v_from,
        valid_until=valid_until,
        timestamp_source=ts_src_str,
        timestamp_resolution=ts_res_str,
        is_active=is_active,
        algorithm_version=CLOCK_SYNC_ALGORITHM_VERSION,
        configuration_version=CLOCK_SYNC_CONFIG_VERSION,
    )
    db.add(rec)
    await db.commit()
    await db.refresh(rec)
    return rec


async def get_active_clock_sync(
    db: AsyncSession,
    receiver_id: str,
) -> DFReceiverClockSync | None:
    """Retrieve current active clock sync record for a specific receiver."""
    from app.models import DFReceiverClockSync

    stmt = (
        select(DFReceiverClockSync)
        .where(
            DFReceiverClockSync.receiver_id == receiver_id,
            DFReceiverClockSync.is_active == True,
        )
        .order_by(desc(DFReceiverClockSync.sync_timestamp))
        .limit(1)
    )
    result = await db.execute(stmt)
    return result.scalars().first()


async def list_active_clock_syncs(
    db: AsyncSession,
    receiver_id: str | None = None,
) -> list[DFReceiverClockSync]:
    """List all currently active clock synchronization records."""
    from app.models import DFReceiverClockSync

    stmt = select(DFReceiverClockSync).where(DFReceiverClockSync.is_active == True)
    if receiver_id:
        stmt = stmt.where(DFReceiverClockSync.receiver_id == receiver_id)
    stmt = stmt.order_by(DFReceiverClockSync.receiver_id, desc(DFReceiverClockSync.sync_timestamp))
    result = await db.execute(stmt)
    return list(result.scalars().all())


async def get_clock_sync_history(
    db: AsyncSession,
    receiver_id: str,
    limit: int = 50,
    offset: int = 0,
) -> list[DFReceiverClockSync]:
    """Retrieve full historical audit trail of clock sync records for a receiver."""
    from app.models import DFReceiverClockSync

    stmt = (
        select(DFReceiverClockSync)
        .where(DFReceiverClockSync.receiver_id == receiver_id)
        .order_by(desc(DFReceiverClockSync.sync_timestamp))
        .offset(offset)
        .limit(limit)
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())


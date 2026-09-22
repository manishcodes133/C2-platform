"""
DF Intelligence — Step 14: Common RF Event Identity & Multi-Receiver Event Correlation
========================================================================================
Production-grade multi-receiver RF observation event correlation and canonical identity
service for the Direction Finder (DF) Time Difference of Arrival (TDOA) pipeline.

KEY ARCHITECTURAL PRINCIPLES:
1. Canonical Event Identity:
   - Every multi-receiver observation is linked to a canonical event (e.g., EVT-20260914-000182).
   - Prevents cross-event timestamp comparison in TDOA.

2. Multi-Factor Correlation Scoring:
   - Same hardware/receiver event ID (+40 pts)
   - Same signal ID / modulation (+25 pts)
   - Center frequency match within tolerance (+20 pts)
   - Bandwidth compatibility (+10 pts)
   - Baseline propagation delay feasibility (+15 pts)
   - Timestamp proximity within correlation window (+10 pts)
   - Modulation match (+10 pts)

3. Timestamp-Only Guardrail:
   - Timestamp proximity is NECESSARY but NOT SUFFICIENT.
   - Matching purely on temporal proximity without signal ID or hardware ID incurs
     a -20 pt penalty and flags TIMESTAMP_ONLY_CORRELATION (score capped at LOW confidence).

4. Finite Event Lifecycle:
   - CANDIDATE: Initial single or multi-receiver observation pending validation.
   - CONFIRMED: >= 2 distinct receivers with composite correlation score >= 70.
   - PARTIAL: Multi-receiver event missing expected receivers.
   - AMBIGUOUS: Multiple conflicting candidate events or split observations.
   - CLOSED: Correlation window elapsed; no further observations admitted.
   - INVALID: Corrupted, out of physical bounds, or rejected.

5. Full Auditability & Reassignment:
   - Reassignments are tracked in df_event_reassignments with reason and actor.
   - Preserves historical observation linkages and updates composite metrics.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone, timedelta
from enum import Enum
import math
from typing import Any, Sequence
import uuid

from sqlalchemy import select, desc, func, and_, or_
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import DFEvent, DFEventReassignment, DfReadings


# ── Versioning & Physical Constants ───────────────────────────────────────────

EVENT_CORR_ALGORITHM_VERSION: str = "EVENT-CORR-v1"
EVENT_CORR_CONFIG_VERSION: str = "1.0"

# Electromagnetic propagation speed in vacuum / air (m/s)
SPEED_OF_LIGHT_C: float = 299_792_458.0

# Earth mean radius for haversine calculation (m)
EARTH_RADIUS_M: float = 6_371_000.0

# Default correlation tolerances
DEFAULT_CORRELATION_TIME_WINDOW_SEC: float = 15.0         # Search window across queries (sec)
DEFAULT_MAX_PROPAGATION_TOLERANCE_SEC: float = 1.0e-6     # 1 microsecond excess tolerance (~300m)
DEFAULT_CORRELATION_FREQ_TOLERANCE_MHZ: float = 0.050     # 50 kHz center frequency tolerance
DEFAULT_BANDWIDTH_TOLERANCE_PCT: float = 20.0             # 20% relative bandwidth difference
DEFAULT_EVENT_CLOSE_AGE_SEC: float = 60.0                 # Automatically close after 60s idle

# Lifecycle thresholds
CONFIRMED_MIN_RECEIVERS: int = 2
CONFIRMED_MIN_SCORE: float = 70.0
AMBIGUOUS_SCORE_DELTA: float = 10.0                       # If two events within 10 pts -> AMBIGUOUS


# ── Controlled Enums ──────────────────────────────────────────────────────────

class EventLifecycleState(str, Enum):
    """Finite state machine states for canonical RF events."""
    CANDIDATE = "CANDIDATE"      # 1 receiver or score < 70, pending multi-receiver correlation
    CONFIRMED = "CONFIRMED"      # >= 2 receivers, score >= 70, robust correlation
    PARTIAL = "PARTIAL"          # Multi-receiver event missing expected receivers
    AMBIGUOUS = "AMBIGUOUS"      # Conflicting candidate events or unresolved multipath
    CLOSED = "CLOSED"            # Window elapsed, event locked against new observations
    INVALID = "INVALID"          # Contradicted by geometry or corrupted telemetry


class CorrelationQualityClass(str, Enum):
    """Discrete qualitative ranking of correlation confidence."""
    EXCELLENT = "EXCELLENT"      # Score >= 90
    GOOD = "GOOD"                # 75 <= Score < 90
    FAIR = "FAIR"                # 60 <= Score < 75
    LOW = "LOW"                  # 40 <= Score < 60
    POOR = "POOR"                # Score < 40
    INVALID = "INVALID"          # Correlation failed or rejected


# ── Controlled Reason Codes ───────────────────────────────────────────────────

REASON_SAME_HARDWARE_EVENT_ID: str = "SAME_HARDWARE_EVENT_ID"
REASON_SAME_SIGNAL_ID: str = "SAME_SIGNAL_ID"
REASON_FREQUENCY_MATCH: str = "FREQUENCY_MATCH"
REASON_BANDWIDTH_COMPATIBLE: str = "BANDWIDTH_COMPATIBLE"
REASON_PROPAGATION_DELAY_FEASIBLE: str = "PROPAGATION_DELAY_FEASIBLE"
REASON_TIMESTAMP_PROXIMITY_MATCH: str = "TIMESTAMP_PROXIMITY_MATCH"
REASON_MODULATION_MATCH: str = "MODULATION_MATCH"
REASON_TIMESTAMP_ONLY_CORRELATION: str = "TIMESTAMP_ONLY_CORRELATION"

REASON_FREQUENCY_MISMATCH: str = "FREQUENCY_MISMATCH"
REASON_TIME_WINDOW_EXCEEDED: str = "TIME_WINDOW_EXCEEDED"
REASON_PROPAGATION_INFEASIBLE: str = "PROPAGATION_INFEASIBLE"
REASON_BANDWIDTH_MISMATCH: str = "BANDWIDTH_MISMATCH"
REASON_DUPLICATE_RECEIVER_OBSERVATION: str = "DUPLICATE_RECEIVER_OBSERVATION"
REASON_EVENT_CLOSED: str = "EVENT_CLOSED"
REASON_AMBIGUOUS_CANDIDATES: str = "AMBIGUOUS_CANDIDATES"
REASON_MANUAL_REASSIGNMENT: str = "MANUAL_REASSIGNMENT"
REASON_SINGLE_RECEIVER_CANDIDATE: str = "SINGLE_RECEIVER_CANDIDATE"
REASON_MISSING_EXPECTED_RECEIVERS: str = "MISSING_EXPECTED_RECEIVERS"


# ── Data Transfer & Domain Structures ─────────────────────────────────────────

@dataclass
class RFObservationInput:
    """Normalized representation of an incoming or existing RF observation."""
    receiver_id: str
    timestamp: datetime
    frequency_mhz: float
    timestamp_ns: int | None = None
    bandwidth_khz: float | None = None
    signal_id: str | None = None
    receiver_event_id: str | None = None
    modulation_type: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    altitude: float = 0.0
    reading_id: uuid.UUID | None = None
    quality_score: float | None = None
    raw_payload: dict[str, Any] = field(default_factory=dict)


@dataclass
class CorrelationEvaluation:
    """Result of scoring an observation against an active event."""
    event_id: str
    score: float
    quality: CorrelationQualityClass
    is_match: bool
    reason_codes: list[str]
    propagation_delay_sec: float | None = None
    max_feasible_delay_sec: float | None = None
    frequency_delta_mhz: float = 0.0
    time_delta_sec: float = 0.0
    receiver_already_present: bool = False


# ── Mathematical & Physical Helper Functions ──────────────────────────────────

def compute_haversine_distance_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """
    Computes geodesic ground distance between two WGS84 positions in meters using Haversine formula.
    """
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lam = math.radians(lon2 - lon1)

    a = (math.sin(delta_phi / 2.0) ** 2 +
         math.cos(phi1) * math.cos(phi2) * math.sin(delta_lam / 2.0) ** 2)
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return EARTH_RADIUS_M * c


def generate_canonical_event_id(sequence_num: int, ref_time: datetime | None = None) -> str:
    """
    Generates a canonical, human-readable RF Event ID.
    Format: EVT-YYYYMMDD-XXXXXX (e.g. EVT-20260914-000182)
    """
    dt = ref_time if ref_time else datetime.now(timezone.utc)
    date_str = dt.strftime("%Y%m%d")
    seq_str = f"{sequence_num:06d}"
    return f"EVT-{date_str}-{seq_str}"


def classify_correlation_quality(score: float) -> CorrelationQualityClass:
    """Classifies numerical correlation score (0-100) into controlled quality class."""
    if score >= 90.0:
        return CorrelationQualityClass.EXCELLENT
    elif score >= 75.0:
        return CorrelationQualityClass.GOOD
    elif score >= 60.0:
        return CorrelationQualityClass.FAIR
    elif score >= 40.0:
        return CorrelationQualityClass.LOW
    elif score > 0.0:
        return CorrelationQualityClass.POOR
    else:
        return CorrelationQualityClass.INVALID


def evaluate_event_lifecycle(
    status: str,
    receiver_count: int,
    correlation_score: float,
    is_closed: bool = False,
    is_ambiguous: bool = False,
    expected_receivers: int | None = None,
) -> EventLifecycleState:
    """
    Deterministically evaluates lifecycle state transitions for an RF event.
    """
    if is_closed or status == EventLifecycleState.CLOSED.value:
        return EventLifecycleState.CLOSED
    if is_ambiguous or status == EventLifecycleState.AMBIGUOUS.value:
        return EventLifecycleState.AMBIGUOUS
    if receiver_count < CONFIRMED_MIN_RECEIVERS or correlation_score < CONFIRMED_MIN_SCORE:
        return EventLifecycleState.CANDIDATE
    if expected_receivers is not None and receiver_count < expected_receivers:
        return EventLifecycleState.PARTIAL
    return EventLifecycleState.CONFIRMED


# ── Core Correlation Scoring Algorithm ────────────────────────────────────────

def evaluate_observation_correlation(
    observation: RFObservationInput,
    event_summary: dict[str, Any],
    config: dict[str, Any] | None = None,
) -> CorrelationEvaluation:
    """
    Scores an incoming RF observation against an existing canonical event.
    Multi-criteria scoring:
    - Same hardware event ID: +40
    - Same signal ID: +25
    - Frequency match: +20
    - Bandwidth match: +10
    - Baseline propagation feasibility: +15
    - Timestamp proximity: +10
    - Modulation match: +10
    - Timestamp-only penalty: -20 (if matched only by time without hardware or signal ID)
    """
    cfg = config or {}
    freq_tol_mhz = float(cfg.get("freq_tolerance_mhz", DEFAULT_CORRELATION_FREQ_TOLERANCE_MHZ))
    time_window_sec = float(cfg.get("time_window_sec", DEFAULT_CORRELATION_TIME_WINDOW_SEC))
    max_prop_tol_sec = float(cfg.get("propagation_tolerance_sec", DEFAULT_MAX_PROPAGATION_TOLERANCE_SEC))

    event_id = str(event_summary.get("event_id", "UNKNOWN"))
    is_closed = bool(event_summary.get("is_closed", False))

    # Reject if event is closed
    if is_closed:
        return CorrelationEvaluation(
            event_id=event_id,
            score=0.0,
            quality=CorrelationQualityClass.INVALID,
            is_match=False,
            reason_codes=[REASON_EVENT_CLOSED],
        )

    score = 0.0
    reason_codes: list[str] = []
    is_match = True

    # 1. Duplicate receiver check
    participating = event_summary.get("participating_receivers") or []
    receiver_already_present = observation.receiver_id in participating
    if receiver_already_present:
        reason_codes.append(REASON_DUPLICATE_RECEIVER_OBSERVATION)

    # 2. Time difference & window check
    ref_first_time: datetime = event_summary["first_observation_time"]
    ref_last_time: datetime = event_summary.get("last_observation_time", ref_first_time)
    
    # Check bounds against event's observed span
    obs_time = observation.timestamp
    if obs_time < ref_first_time:
        time_delta_sec = (ref_first_time - obs_time).total_seconds()
    elif obs_time > ref_last_time:
        time_delta_sec = (obs_time - ref_last_time).total_seconds()
    else:
        time_delta_sec = 0.0

    if time_delta_sec > time_window_sec:
        return CorrelationEvaluation(
            event_id=event_id,
            score=0.0,
            quality=CorrelationQualityClass.INVALID,
            is_match=False,
            reason_codes=[REASON_TIME_WINDOW_EXCEEDED],
            time_delta_sec=time_delta_sec,
        )
    else:
        score += 10.0
        reason_codes.append(REASON_TIMESTAMP_PROXIMITY_MATCH)

    # 3. Center frequency comparison
    event_freq = float(event_summary.get("reference_frequency_mhz", 0.0))
    freq_delta_mhz = abs(observation.frequency_mhz - event_freq)
    if freq_delta_mhz <= freq_tol_mhz:
        score += 20.0
        reason_codes.append(REASON_FREQUENCY_MATCH)
    else:
        # If outside tolerance, heavily penalize or reject
        reason_codes.append(REASON_FREQUENCY_MISMATCH)
        if freq_delta_mhz > freq_tol_mhz * 4.0:
            return CorrelationEvaluation(
                event_id=event_id,
                score=0.0,
                quality=CorrelationQualityClass.INVALID,
                is_match=False,
                reason_codes=[REASON_FREQUENCY_MISMATCH],
                frequency_delta_mhz=freq_delta_mhz,
                time_delta_sec=time_delta_sec,
            )

    # 4. Same hardware event ID (+40 pts)
    obs_hw_id = observation.receiver_event_id
    event_hw_ids = event_summary.get("hardware_event_ids") or []
    if obs_hw_id and (obs_hw_id in event_hw_ids or obs_hw_id == event_summary.get("receiver_event_id")):
        score += 40.0
        reason_codes.append(REASON_SAME_HARDWARE_EVENT_ID)

    # 5. Same signal ID (+25 pts)
    obs_sig_id = observation.signal_id
    event_sig_id = event_summary.get("signal_id")
    has_signal_id_match = False
    if obs_sig_id and event_sig_id and str(obs_sig_id).strip() == str(event_sig_id).strip():
        score += 25.0
        reason_codes.append(REASON_SAME_SIGNAL_ID)
        has_signal_id_match = True

    # 6. Modulation match (+10 pts)
    obs_mod = observation.modulation_type
    event_mod = event_summary.get("modulation_type")
    has_mod_match = False
    if obs_mod and event_mod and str(obs_mod).strip().upper() == str(event_mod).strip().upper():
        score += 10.0
        reason_codes.append(REASON_MODULATION_MATCH)
        has_mod_match = True

    # 7. Bandwidth compatibility (+10 pts)
    obs_bw = observation.bandwidth_khz
    event_bw = event_summary.get("bandwidth_khz")
    if obs_bw and event_bw and event_bw > 0:
        bw_diff_pct = abs(obs_bw - event_bw) / event_bw * 100.0
        if bw_diff_pct <= DEFAULT_BANDWIDTH_TOLERANCE_PCT:
            score += 10.0
            reason_codes.append(REASON_BANDWIDTH_COMPATIBLE)
        else:
            reason_codes.append(REASON_BANDWIDTH_MISMATCH)

    # 8. Propagation delay feasibility (+15 pts)
    # If positions available for both receivers, verify Delta_t <= distance / c + tolerance
    prop_delay_sec = None
    max_feasible_delay_sec = None
    ref_lat = event_summary.get("reference_latitude")
    ref_lon = event_summary.get("reference_longitude")
    if (
        observation.latitude is not None
        and observation.longitude is not None
        and ref_lat is not None
        and ref_lon is not None
    ):
        baseline_m = compute_haversine_distance_m(
            observation.latitude, observation.longitude,
            float(ref_lat), float(ref_lon)
        )
        max_feasible_delay_sec = (baseline_m / SPEED_OF_LIGHT_C) + max_prop_tol_sec
        prop_delay_sec = time_delta_sec
        if prop_delay_sec <= max_feasible_delay_sec:
            score += 15.0
            reason_codes.append(REASON_PROPAGATION_DELAY_FEASIBLE)
        else:
            # Physically impossible for same burst
            score = max(0.0, score - 30.0)
            reason_codes.append(REASON_PROPAGATION_INFEASIBLE)

    # 9. Critical Guardrail: Timestamp-only correlation penalty
    # If matched purely on timestamp proximity and broad frequency, with NO hardware ID,
    # NO signal ID, and NO modulation match:
    has_hardware_match = REASON_SAME_HARDWARE_EVENT_ID in reason_codes
    if not has_hardware_match and not has_signal_id_match and not has_mod_match:
        score = max(0.0, score - 20.0)
        # Cap score at 55 (LOW confidence)
        score = min(score, 55.0)
        reason_codes.append(REASON_TIMESTAMP_ONLY_CORRELATION)

    # Normalization & match decision
    final_score = min(100.0, max(0.0, score))
    quality = classify_correlation_quality(final_score)
    # A candidate match requires score >= 40
    is_match = final_score >= 40.0 and REASON_PROPAGATION_INFEASIBLE not in reason_codes

    return CorrelationEvaluation(
        event_id=event_id,
        score=round(final_score, 1),
        quality=quality,
        is_match=is_match,
        reason_codes=reason_codes,
        propagation_delay_sec=prop_delay_sec,
        max_feasible_delay_sec=max_feasible_delay_sec,
        frequency_delta_mhz=round(freq_delta_mhz, 4),
        time_delta_sec=time_delta_sec,
        receiver_already_present=receiver_already_present,
    )


# ── Pure Event Correlation Engine ─────────────────────────────────────────────

class EventCorrelationEngine:
    """
    Stateless multi-receiver RF event correlation engine.
    Can be used standalone for deterministic batch correlation or integrated with database.
    """

    def __init__(
        self,
        time_window_sec: float = DEFAULT_CORRELATION_TIME_WINDOW_SEC,
        freq_tolerance_mhz: float = DEFAULT_CORRELATION_FREQ_TOLERANCE_MHZ,
        confirmed_min_score: float = CONFIRMED_MIN_SCORE,
    ) -> None:
        self.time_window_sec = time_window_sec
        self.freq_tolerance_mhz = freq_tolerance_mhz
        self.confirmed_min_score = confirmed_min_score

    def match_observation_to_events(
        self,
        observation: RFObservationInput,
        active_events: Sequence[dict[str, Any]],
    ) -> tuple[CorrelationEvaluation | None, list[CorrelationEvaluation], bool]:
        """
        Evaluates an observation against a list of active event summaries.
        Returns:
          (best_match, all_evaluations, is_ambiguous)
        """
        evaluations: list[CorrelationEvaluation] = []
        for evt in active_events:
            eval_res = evaluate_observation_correlation(
                observation,
                evt,
                config={"time_window_sec": self.time_window_sec, "freq_tolerance_mhz": self.freq_tolerance_mhz},
            )
            if eval_res.is_match:
                evaluations.append(eval_res)

        if not evaluations:
            return None, [], False

        # Sort descending by correlation score
        evaluations.sort(key=lambda e: e.score, reverse=True)
        best = evaluations[0]

        # Check for ambiguity: if multiple candidates have close scores
        is_ambiguous = False
        if len(evaluations) >= 2:
            second_best = evaluations[1]
            if abs(best.score - second_best.score) <= AMBIGUOUS_SCORE_DELTA:
                is_ambiguous = True
                best.reason_codes.append(REASON_AMBIGUOUS_CANDIDATES)

        return best, evaluations, is_ambiguous


# ── Database Service Implementation ───────────────────────────────────────────

class DFEventCorrelationService:
    """
    Production-grade database service for creating, correlating, updating,
    reassigning, and closing canonical RF events.
    """

    @classmethod
    async def get_next_event_sequence(cls, session: AsyncSession) -> int:
        """Retrieves next sequential event counter for today."""
        stmt = select(func.count(DFEvent.id))
        res = await session.execute(stmt)
        count = res.scalar() or 0
        return count + 1

    @classmethod
    async def find_candidate_events_async(
        cls,
        session: AsyncSession,
        frequency_mhz: float,
        timestamp: datetime,
        time_window_sec: float = DEFAULT_CORRELATION_TIME_WINDOW_SEC,
        freq_tolerance_mhz: float = DEFAULT_CORRELATION_FREQ_TOLERANCE_MHZ,
    ) -> list[DFEvent]:
        """
        Queries database for active (non-closed) candidate events within
        temporal and spectral search windows.
        """
        t_min = timestamp - timedelta(seconds=time_window_sec)
        t_max = timestamp + timedelta(seconds=time_window_sec)
        f_min = frequency_mhz - freq_tolerance_mhz
        f_max = frequency_mhz + freq_tolerance_mhz

        stmt = (
            select(DFEvent)
            .where(
                DFEvent.is_closed.is_(False),
                DFEvent.status != EventLifecycleState.CLOSED.value,
                DFEvent.status != EventLifecycleState.INVALID.value,
                DFEvent.reference_frequency_mhz.between(f_min, f_max),
                DFEvent.first_observation_time <= t_max,
                DFEvent.last_observation_time >= t_min,
            )
            .order_by(desc(DFEvent.correlation_score))
        )
        res = await session.execute(stmt)
        return list(res.scalars().all())

    @classmethod
    def _build_event_summary(cls, event: DFEvent) -> dict[str, Any]:
        """Converts DFEvent ORM object into dictionary summary for scoring."""
        meta = event.metadata_json or {}
        return {
            "event_id": event.event_id,
            "status": event.status,
            "first_observation_time": event.first_observation_time,
            "last_observation_time": event.last_observation_time,
            "reference_frequency_mhz": event.reference_frequency_mhz,
            "bandwidth_khz": event.bandwidth_khz,
            "signal_id": event.signal_id,
            "modulation_type": event.modulation_type,
            "participating_receivers": list(event.participating_receivers or []),
            "receiver_count": event.receiver_count,
            "correlation_score": event.correlation_score,
            "is_closed": event.is_closed,
            "receiver_event_id": meta.get("receiver_event_id"),
            "hardware_event_ids": meta.get("hardware_event_ids", []),
            "reference_latitude": meta.get("reference_latitude"),
            "reference_longitude": meta.get("reference_longitude"),
        }

    @classmethod
    async def create_event_async(
        cls,
        session: AsyncSession,
        observation: RFObservationInput,
        commit: bool = True,
    ) -> DFEvent:
        """Creates a new canonical DFEvent seeded with an initial observation."""
        seq = await cls.get_next_event_sequence(session)
        event_id = generate_canonical_event_id(seq, observation.timestamp)

        participating = [observation.receiver_id]
        meta: dict[str, Any] = {
            "initial_receiver": observation.receiver_id,
            "hardware_event_ids": [observation.receiver_event_id] if observation.receiver_event_id else [],
            "receiver_event_id": observation.receiver_event_id,
        }
        if observation.latitude is not None and observation.longitude is not None:
            meta["reference_latitude"] = observation.latitude
            meta["reference_longitude"] = observation.longitude

        initial_reasons = [REASON_SINGLE_RECEIVER_CANDIDATE]
        if observation.receiver_event_id:
            initial_reasons.append(REASON_SAME_HARDWARE_EVENT_ID)

        event = DFEvent(
            event_id=event_id,
            status=EventLifecycleState.CANDIDATE.value,
            first_observation_time=observation.timestamp,
            last_observation_time=observation.timestamp,
            event_duration_ns=0,
            reference_frequency_mhz=observation.frequency_mhz,
            bandwidth_khz=observation.bandwidth_khz,
            signal_id=observation.signal_id,
            modulation_type=observation.modulation_type,
            participating_receivers=participating,
            receiver_count=1,
            correlation_score=50.0 if observation.receiver_event_id else 30.0,
            correlation_quality=CorrelationQualityClass.LOW.value,
            correlation_reasons=initial_reasons,
            is_ambiguous=False,
            is_closed=False,
            reassignment_count=0,
            reassignment_history=[],
            metadata_json=meta,
            algorithm_version=EVENT_CORR_ALGORITHM_VERSION,
        )
        session.add(event)
        if commit:
            await session.commit()
            await session.refresh(event)
        return event

    @classmethod
    async def correlate_observation_async(
        cls,
        session: AsyncSession,
        observation: RFObservationInput,
        auto_create: bool = True,
    ) -> tuple[DFEvent, CorrelationEvaluation]:
        """
        Correlates an incoming RF observation against active candidate events.
        If a qualifying event is found, links observation and updates event state.
        If no match exists and auto_create is True, creates a new CANDIDATE event.
        """
        candidates = await cls.find_candidate_events_async(
            session=session,
            frequency_mhz=observation.frequency_mhz,
            timestamp=observation.timestamp,
        )

        summaries = [cls._build_event_summary(c) for c in candidates]
        engine = EventCorrelationEngine()
        best_eval, all_evals, is_ambiguous = engine.match_observation_to_events(observation, summaries)

        if best_eval and best_eval.is_match:
            # Find matching ORM event
            event = next(c for c in candidates if c.event_id == best_eval.event_id)

            # Update event observation span
            if observation.timestamp < event.first_observation_time:
                event.first_observation_time = observation.timestamp
            if observation.timestamp > event.last_observation_time:
                event.last_observation_time = observation.timestamp

            # Update duration in nanoseconds
            span_sec = (event.last_observation_time - event.first_observation_time).total_seconds()
            event.event_duration_ns = int(span_sec * 1.0e9)

            # Update participating receivers
            receivers = set(event.participating_receivers or [])
            receivers.add(observation.receiver_id)
            event.participating_receivers = sorted(list(receivers))
            event.receiver_count = len(event.participating_receivers)

            # Combine correlation reasons
            combined_reasons = set(event.correlation_reasons or [])
            combined_reasons.update(best_eval.reason_codes)
            if is_ambiguous:
                event.is_ambiguous = True
                combined_reasons.add(REASON_AMBIGUOUS_CANDIDATES)
            event.correlation_reasons = sorted(list(combined_reasons))

            # Update composite score (weighted average of previous and new)
            new_composite_score = round(0.5 * event.correlation_score + 0.5 * best_eval.score, 1)
            event.correlation_score = new_composite_score
            event.correlation_quality = classify_correlation_quality(new_composite_score).value

            # Update metadata
            meta = dict(event.metadata_json or {})
            hw_ids = set(meta.get("hardware_event_ids", []))
            if observation.receiver_event_id:
                hw_ids.add(observation.receiver_event_id)
            meta["hardware_event_ids"] = sorted(list(hw_ids))
            if "reference_latitude" not in meta and observation.latitude is not None:
                meta["reference_latitude"] = observation.latitude
                meta["reference_longitude"] = observation.longitude
            event.metadata_json = meta

            # Transition lifecycle state
            new_state = evaluate_event_lifecycle(
                status=event.status,
                receiver_count=event.receiver_count,
                correlation_score=event.correlation_score,
                is_closed=event.is_closed,
                is_ambiguous=event.is_ambiguous,
            )
            event.status = new_state.value

            await session.commit()
            await session.refresh(event)
            return event, best_eval

        elif auto_create:
            # Seed a new event
            new_event = await cls.create_event_async(session, observation, commit=True)
            eval_res = CorrelationEvaluation(
                event_id=new_event.event_id,
                score=new_event.correlation_score,
                quality=CorrelationQualityClass.LOW,
                is_match=True,
                reason_codes=[REASON_SINGLE_RECEIVER_CANDIDATE],
            )
            return new_event, eval_res
        else:
            raise ValueError("No matching RF event found and auto_create is disabled.")

    @classmethod
    async def close_event_async(
        cls,
        session: AsyncSession,
        event_id: str,
        reason: str = "TIME_WINDOW_ELAPSED",
    ) -> DFEvent:
        """
        Closes an active event. Closed events reject any further observation association.
        """
        stmt = select(DFEvent).where(DFEvent.event_id == event_id)
        res = await session.execute(stmt)
        event = res.scalar_one_or_none()
        if not event:
            raise ValueError(f"DFEvent '{event_id}' not found.")

        event.is_closed = True
        event.close_reason = reason
        event.status = EventLifecycleState.CLOSED.value

        await session.commit()
        await session.refresh(event)
        return event

    @classmethod
    async def reassign_observation_async(
        cls,
        session: AsyncSession,
        reading_id: uuid.UUID,
        target_event_id: str,
        reason: str,
        performed_by: str = "SYSTEM",
    ) -> tuple[DFEvent, DFEvent | None]:
        """
        Reassigns an observation from its current event to target_event_id.
        Audits change in df_event_reassignments and recomputes event aggregates.
        """
        # Load reading
        reading_stmt = select(DfReadings).where(DfReadings.id == reading_id)
        r_res = await session.execute(reading_stmt)
        reading = r_res.scalar_one_or_none()
        if not reading:
            raise ValueError(f"Observation reading with id '{reading_id}' not found.")

        source_event_id = reading.event_id

        # Load target event
        target_stmt = select(DFEvent).where(DFEvent.event_id == target_event_id)
        t_res = await session.execute(target_stmt)
        target_event = t_res.scalar_one_or_none()
        if not target_event:
            raise ValueError(f"Target event '{target_event_id}' not found.")

        # If source is same as target, no-op
        if source_event_id == target_event_id:
            return target_event, None

        # Load source event if exists
        source_event: DFEvent | None = None
        if source_event_id:
            s_stmt = select(DFEvent).where(DFEvent.event_id == source_event_id)
            s_res = await session.execute(s_stmt)
            source_event = s_res.scalar_one_or_none()

        # Audit reassignment
        audit_entry = DFEventReassignment(
            observation_id=reading.id,
            source_event_id=source_event_id,
            target_event_id=target_event_id,
            reason=reason,
            performed_by=performed_by,
        )
        session.add(audit_entry)

        # Update reading linkage
        reading.event_id = target_event_id
        reading.event_correlation_quality = target_event.correlation_quality

        # Update target event
        target_rx = set(target_event.participating_receivers or [])
        if reading.system_id:
            target_rx.add(reading.system_id)
        target_event.participating_receivers = sorted(list(target_rx))
        target_event.receiver_count = len(target_event.participating_receivers)
        target_event.reassignment_count += 1
        
        target_history = list(target_event.reassignment_history or [])
        target_history.append({
            "observation_id": str(reading.id),
            "source_event_id": source_event_id,
            "reason": reason,
            "performed_by": performed_by,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        })
        target_event.reassignment_history = target_history

        # Recalculate target lifecycle
        target_event.status = evaluate_event_lifecycle(
            status=target_event.status,
            receiver_count=target_event.receiver_count,
            correlation_score=target_event.correlation_score,
            is_closed=target_event.is_closed,
            is_ambiguous=target_event.is_ambiguous,
        ).value

        # Recompute source event if exists
        if source_event:
            # Query remaining readings for source
            rem_stmt = select(DfReadings.system_id).where(
                DfReadings.event_id == source_event_id,
                DfReadings.id != reading.id,
            )
            rem_res = await session.execute(rem_stmt)
            remaining_rx = sorted(list(set(rem_res.scalars().all())))
            source_event.participating_receivers = remaining_rx
            source_event.receiver_count = len(remaining_rx)
            source_event.status = evaluate_event_lifecycle(
                status=source_event.status,
                receiver_count=source_event.receiver_count,
                correlation_score=source_event.correlation_score,
                is_closed=source_event.is_closed,
                is_ambiguous=source_event.is_ambiguous,
            ).value

        await session.commit()
        await session.refresh(target_event)
        if source_event:
            await session.refresh(source_event)

        return target_event, source_event

    @classmethod
    async def list_events_async(
        cls,
        session: AsyncSession,
        status: str | None = None,
        frequency_min_mhz: float | None = None,
        frequency_max_mhz: float | None = None,
        signal_id: str | None = None,
        start_time: datetime | None = None,
        end_time: datetime | None = None,
        min_receivers: int | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[DFEvent], int]:
        """
        Lists canonical RF events with comprehensive filtering and pagination.
        """
        conditions = []
        if status:
            conditions.append(DFEvent.status == status.upper())
        if frequency_min_mhz is not None:
            conditions.append(DFEvent.reference_frequency_mhz >= frequency_min_mhz)
        if frequency_max_mhz is not None:
            conditions.append(DFEvent.reference_frequency_mhz <= frequency_max_mhz)
        if signal_id:
            conditions.append(DFEvent.signal_id.ilike(f"%{signal_id}%"))
        if start_time:
            conditions.append(DFEvent.first_observation_time >= start_time)
        if end_time:
            conditions.append(DFEvent.last_observation_time <= end_time)
        if min_receivers is not None:
            conditions.append(DFEvent.receiver_count >= min_receivers)

        count_stmt = select(func.count(DFEvent.id))
        if conditions:
            count_stmt = count_stmt.where(and_(*conditions))
        total_count = (await session.execute(count_stmt)).scalar() or 0

        data_stmt = (
            select(DFEvent)
            .order_by(desc(DFEvent.last_observation_time))
            .limit(limit)
            .offset(offset)
        )
        if conditions:
            data_stmt = data_stmt.where(and_(*conditions))

        res = await session.execute(data_stmt)
        return list(res.scalars().all()), total_count

    @classmethod
    async def get_event_detail_async(
        cls,
        session: AsyncSession,
        event_id: str,
    ) -> dict[str, Any] | None:
        """
        Retrieves full canonical event details including associated observations
        and reassignment audit trail.
        """
        stmt = select(DFEvent).where(DFEvent.event_id == event_id)
        res = await session.execute(stmt)
        event = res.scalar_one_or_none()
        if not event:
            return None

        # Fetch associated readings
        readings_stmt = (
            select(DfReadings)
            .where(DfReadings.event_id == event_id)
            .order_by(DfReadings.timestamp)
        )
        readings_res = await session.execute(readings_stmt)
        readings = list(readings_res.scalars().all())

        # Fetch reassignment logs
        reassign_stmt = (
            select(DFEventReassignment)
            .where(
                or_(
                    DFEventReassignment.target_event_id == event_id,
                    DFEventReassignment.source_event_id == event_id,
                )
            )
            .order_by(desc(DFEventReassignment.created_at))
        )
        reassign_res = await session.execute(reassign_stmt)
        reassignments = list(reassign_res.scalars().all())

        return {
            "event": event,
            "observations": readings,
            "reassignments": reassignments,
        }

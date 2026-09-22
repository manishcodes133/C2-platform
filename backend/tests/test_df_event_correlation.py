"""
Tests for DF Intelligence — Step 14: Common RF Event Identity & Multi-Receiver Correlation
========================================================================================
Comprehensive verification of:
1. Canonical Event ID format (EVT-YYYYMMDD-XXXXXX)
2. Hardware Event ID correlation (+40 pts, SAME_HARDWARE_EVENT_ID)
3. Signal ID correlation (+25 pts, SAME_SIGNAL_ID)
4. Center Frequency matching & mismatching (within 50 kHz -> +20 pts)
5. Bandwidth compatibility & mismatching (within 20% -> +10 pts)
6. Propagation delay feasibility across receiver baseline (d/c + tolerance)
7. Timestamp-only correlation penalty guardrail (-20 pts penalty, capped at LOW)
8. Duplicate receiver observation detection
9. Lifecycle state transitions (CANDIDATE, CONFIRMED, PARTIAL, AMBIGUOUS, CLOSED, INVALID)
10. Closed event rejection
11. Ambiguous event detection (close scores delta <= 10 pts)
12. TDOA single-event isolation (cross-event pairing strictly rejected with EVENT_MISMATCH)
13. TDOA lifecycle handling (AMBIGUOUS -> AMBIGUOUS, PARTIAL -> PARTIAL)
14. Database async event correlation, audit trail, and reassignment
"""

import asyncio
from datetime import datetime, timezone, timedelta
import math
import unittest
import uuid

from sqlalchemy import select

import app.modules.vms.models  # Register SQLAlchemy mappers
from app.database import AsyncSessionLocal, engine
from app.models import DFEvent, DFEventReassignment, DfReadings, DirectionFinderProfile
from app.services.df_event_correlation_service import (
    EventLifecycleState,
    CorrelationQualityClass,
    RFObservationInput,
    CorrelationEvaluation,
    EventCorrelationEngine,
    DFEventCorrelationService,
    generate_canonical_event_id,
    evaluate_observation_correlation,
    evaluate_event_lifecycle,
    classify_correlation_quality,
    compute_haversine_distance_m,
    REASON_SAME_HARDWARE_EVENT_ID,
    REASON_SAME_SIGNAL_ID,
    REASON_FREQUENCY_MATCH,
    REASON_FREQUENCY_MISMATCH,
    REASON_BANDWIDTH_COMPATIBLE,
    REASON_BANDWIDTH_MISMATCH,
    REASON_PROPAGATION_DELAY_FEASIBLE,
    REASON_PROPAGATION_INFEASIBLE,
    REASON_TIMESTAMP_PROXIMITY_MATCH,
    REASON_MODULATION_MATCH,
    REASON_TIMESTAMP_ONLY_CORRELATION,
    REASON_DUPLICATE_RECEIVER_OBSERVATION,
    REASON_EVENT_CLOSED,
    REASON_AMBIGUOUS_CANDIDATES,
    CONFIRMED_MIN_RECEIVERS,
    CONFIRMED_MIN_SCORE,
)
from app.services.df_tdoa_service import (
    TDOAEngine,
    calculate_tdoa,
    REASON_EVENT_MISMATCH,
    ValidationStatus,
)


class TestDFEventCorrelation(unittest.TestCase):
    """Unit and integration tests for Step 14 RF Event Correlation."""

    def setUp(self):
        self.base_time = datetime(2026, 9, 14, 12, 0, 0, tzinfo=timezone.utc)
        self.engine = EventCorrelationEngine()

    def test_01_canonical_event_id_format(self):
        """Format must follow EVT-YYYYMMDD-XXXXXX."""
        dt = datetime(2026, 9, 14, 15, 30, 0, tzinfo=timezone.utc)
        evt_id = generate_canonical_event_id(182, ref_time=dt)
        self.assertEqual(evt_id, "EVT-20260914-000182")
        self.assertTrue(evt_id.startswith("EVT-20260914-"))
        self.assertEqual(len(evt_id), 19)

    def test_02_correlation_same_hardware_event_id(self):
        """Hardware/receiver event ID match yields +40 pts and SAME_HARDWARE_EVENT_ID."""
        event_summary = {
            "event_id": "EVT-20260914-000001",
            "status": "CANDIDATE",
            "first_observation_time": self.base_time,
            "last_observation_time": self.base_time,
            "reference_frequency_mhz": 433.92,
            "receiver_event_id": "HW-BURST-9988",
            "hardware_event_ids": ["HW-BURST-9988"],
            "participating_receivers": ["DF01"],
            "is_closed": False,
        }
        obs = RFObservationInput(
            receiver_id="DF02",
            timestamp=self.base_time + timedelta(microseconds=50),
            frequency_mhz=433.92,
            receiver_event_id="HW-BURST-9988",
        )
        eval_res = evaluate_observation_correlation(obs, event_summary)
        self.assertTrue(eval_res.is_match)
        self.assertIn(REASON_SAME_HARDWARE_EVENT_ID, eval_res.reason_codes)
        self.assertIn(REASON_FREQUENCY_MATCH, eval_res.reason_codes)
        self.assertIn(REASON_TIMESTAMP_PROXIMITY_MATCH, eval_res.reason_codes)
        # Score: 40 (hw) + 20 (freq) + 10 (time) = 70.0
        self.assertGreaterEqual(eval_res.score, 70.0)

    def test_03_correlation_same_signal_id(self):
        """Signal ID match yields +25 pts and SAME_SIGNAL_ID."""
        event_summary = {
            "event_id": "EVT-20260914-000002",
            "status": "CANDIDATE",
            "first_observation_time": self.base_time,
            "last_observation_time": self.base_time,
            "reference_frequency_mhz": 915.0,
            "signal_id": "SIG-FHSS-ALPHA-42",
            "participating_receivers": ["DF01"],
            "is_closed": False,
        }
        obs = RFObservationInput(
            receiver_id="DF02",
            timestamp=self.base_time + timedelta(microseconds=20),
            frequency_mhz=915.0,
            signal_id="SIG-FHSS-ALPHA-42",
        )
        eval_res = evaluate_observation_correlation(obs, event_summary)
        self.assertTrue(eval_res.is_match)
        self.assertIn(REASON_SAME_SIGNAL_ID, eval_res.reason_codes)
        # Score: 25 (sig) + 20 (freq) + 10 (time) = 55.0
        self.assertAlmostEqual(eval_res.score, 55.0, places=1)

    def test_04_correlation_frequency_match_and_mismatch(self):
        """Frequency within tolerance matches; outside tolerance flags mismatch."""
        event_summary = {
            "event_id": "EVT-20260914-000003",
            "status": "CANDIDATE",
            "first_observation_time": self.base_time,
            "last_observation_time": self.base_time,
            "reference_frequency_mhz": 156.800,  # Marine VHF Ch 16
            "signal_id": "VHF-CH16",
            "participating_receivers": ["DF01"],
            "is_closed": False,
        }
        # Case A: Frequency matches within 0.02 MHz (< 0.05 MHz tolerance)
        obs_match = RFObservationInput(
            receiver_id="DF02",
            timestamp=self.base_time + timedelta(microseconds=10),
            frequency_mhz=156.820,
            signal_id="VHF-CH16",
        )
        res_a = evaluate_observation_correlation(obs_match, event_summary)
        self.assertIn(REASON_FREQUENCY_MATCH, res_a.reason_codes)

        # Case B: Frequency deviates significantly (e.g. 158.500 MHz, > 1.0 MHz delta)
        obs_mismatch = RFObservationInput(
            receiver_id="DF02",
            timestamp=self.base_time + timedelta(microseconds=10),
            frequency_mhz=158.500,
            signal_id="VHF-CH16",
        )
        res_b = evaluate_observation_correlation(obs_mismatch, event_summary)
        self.assertFalse(res_b.is_match)
        self.assertIn(REASON_FREQUENCY_MISMATCH, res_b.reason_codes)

    def test_05_correlation_bandwidth_compatibility(self):
        """Bandwidth within 20% matches (+10 pts); large divergence flags mismatch."""
        event_summary = {
            "event_id": "EVT-20260914-000004",
            "status": "CANDIDATE",
            "first_observation_time": self.base_time,
            "last_observation_time": self.base_time,
            "reference_frequency_mhz": 400.0,
            "bandwidth_khz": 25.0,
            "signal_id": "UHF-NB",
            "participating_receivers": ["DF01"],
            "is_closed": False,
        }
        # Case A: 27 kHz is within 8% of 25 kHz
        obs_comp = RFObservationInput(
            receiver_id="DF02",
            timestamp=self.base_time + timedelta(microseconds=10),
            frequency_mhz=400.0,
            bandwidth_khz=27.0,
            signal_id="UHF-NB",
        )
        res_a = evaluate_observation_correlation(obs_comp, event_summary)
        self.assertIn(REASON_BANDWIDTH_COMPATIBLE, res_a.reason_codes)

        # Case B: 100 kHz vs 25 kHz is 300% difference
        obs_diff = RFObservationInput(
            receiver_id="DF02",
            timestamp=self.base_time + timedelta(microseconds=10),
            frequency_mhz=400.0,
            bandwidth_khz=100.0,
            signal_id="UHF-NB",
        )
        res_b = evaluate_observation_correlation(obs_diff, event_summary)
        self.assertIn(REASON_BANDWIDTH_MISMATCH, res_b.reason_codes)

    def test_06_correlation_propagation_delay_feasibility(self):
        """Tests physical delay bounds: delta_t <= distance / c + tolerance."""
        # 2 receivers spaced ~1.11 km apart (28.45 vs 28.46 lat)
        # Propagation time across 1.11 km = 3.7 microseconds.
        event_summary = {
            "event_id": "EVT-20260914-000005",
            "status": "CANDIDATE",
            "first_observation_time": self.base_time,
            "last_observation_time": self.base_time,
            "reference_frequency_mhz": 400.0,
            "signal_id": "TEST-SIG",
            "reference_latitude": 28.4500,
            "reference_longitude": 77.0200,
            "participating_receivers": ["DF01"],
            "is_closed": False,
        }

        # Case A: Time difference 2 microseconds (feasible, travel time < 3.7us + 1us tol)
        obs_feasible = RFObservationInput(
            receiver_id="DF02",
            timestamp=self.base_time + timedelta(microseconds=2),
            frequency_mhz=400.0,
            signal_id="TEST-SIG",
            latitude=28.4600,
            longitude=77.0200,
        )
        res_a = evaluate_observation_correlation(obs_feasible, event_summary)
        self.assertIn(REASON_PROPAGATION_DELAY_FEASIBLE, res_a.reason_codes)

        # Case B: Time difference 100 microseconds across 1.11 km (physically impossible)
        obs_infeasible = RFObservationInput(
            receiver_id="DF02",
            timestamp=self.base_time + timedelta(microseconds=100),
            frequency_mhz=400.0,
            signal_id="TEST-SIG",
            latitude=28.4600,
            longitude=77.0200,
        )
        res_b = evaluate_observation_correlation(obs_infeasible, event_summary)
        self.assertIn(REASON_PROPAGATION_INFEASIBLE, res_b.reason_codes)
        self.assertFalse(res_b.is_match)

    def test_07_timestamp_only_guardrail_penalty(self):
        """
        CRITICAL GUARDRAIL:
        If observation matches ONLY on timestamp proximity and broad frequency,
        with NO hardware event ID, NO signal ID, and NO modulation match:
        Must apply -20 pt penalty, cap score <= 55, and flag TIMESTAMP_ONLY_CORRELATION.
        """
        event_summary = {
            "event_id": "EVT-20260914-000006",
            "status": "CANDIDATE",
            "first_observation_time": self.base_time,
            "last_observation_time": self.base_time,
            "reference_frequency_mhz": 400.0,
            "participating_receivers": ["DF01"],
            "is_closed": False,
        }
        # Observation has matching frequency and close timestamp, but NO signal ID and NO hardware ID
        obs_ts_only = RFObservationInput(
            receiver_id="DF02",
            timestamp=self.base_time + timedelta(microseconds=5),
            frequency_mhz=400.0,
            signal_id=None,
            receiver_event_id=None,
            modulation_type=None,
        )
        eval_res = evaluate_observation_correlation(obs_ts_only, event_summary)
        self.assertIn(REASON_TIMESTAMP_ONLY_CORRELATION, eval_res.reason_codes)
        self.assertLessEqual(eval_res.score, 55.0)
        self.assertIn(eval_res.quality, [CorrelationQualityClass.LOW, CorrelationQualityClass.POOR])

    def test_08_duplicate_receiver_flag(self):
        """Observation from a receiver already participating in the event is flagged."""
        event_summary = {
            "event_id": "EVT-20260914-000007",
            "status": "CANDIDATE",
            "first_observation_time": self.base_time,
            "last_observation_time": self.base_time,
            "reference_frequency_mhz": 400.0,
            "signal_id": "TEST-SIG",
            "participating_receivers": ["DF01", "DF02"],
            "is_closed": False,
        }
        obs_dup = RFObservationInput(
            receiver_id="DF01",  # Already present
            timestamp=self.base_time + timedelta(microseconds=10),
            frequency_mhz=400.0,
            signal_id="TEST-SIG",
        )
        eval_res = evaluate_observation_correlation(obs_dup, event_summary)
        self.assertTrue(eval_res.receiver_already_present)
        self.assertIn(REASON_DUPLICATE_RECEIVER_OBSERVATION, eval_res.reason_codes)

    def test_09_lifecycle_transitions(self):
        """Tests deterministic lifecycle state transitions."""
        # 1 receiver -> CANDIDATE
        self.assertEqual(
            evaluate_event_lifecycle(status="CANDIDATE", receiver_count=1, correlation_score=85.0),
            EventLifecycleState.CANDIDATE,
        )
        # 2 receivers but score < 70 -> CANDIDATE
        self.assertEqual(
            evaluate_event_lifecycle(status="CANDIDATE", receiver_count=2, correlation_score=65.0),
            EventLifecycleState.CANDIDATE,
        )
        # 2 receivers, score >= 70 -> CONFIRMED
        self.assertEqual(
            evaluate_event_lifecycle(status="CANDIDATE", receiver_count=2, correlation_score=75.0),
            EventLifecycleState.CONFIRMED,
        )
        # Missing expected receivers -> PARTIAL
        self.assertEqual(
            evaluate_event_lifecycle(status="CANDIDATE", receiver_count=2, correlation_score=80.0, expected_receivers=4),
            EventLifecycleState.PARTIAL,
        )
        # Ambiguous flag -> AMBIGUOUS
        self.assertEqual(
            evaluate_event_lifecycle(status="CANDIDATE", receiver_count=2, correlation_score=80.0, is_ambiguous=True),
            EventLifecycleState.AMBIGUOUS,
        )
        # Closed flag -> CLOSED
        self.assertEqual(
            evaluate_event_lifecycle(status="CONFIRMED", receiver_count=3, correlation_score=95.0, is_closed=True),
            EventLifecycleState.CLOSED,
        )

    def test_10_closed_event_rejection(self):
        """Closed event rejects new observations with EVENT_CLOSED."""
        event_summary = {
            "event_id": "EVT-20260914-000008",
            "status": "CLOSED",
            "first_observation_time": self.base_time,
            "last_observation_time": self.base_time,
            "reference_frequency_mhz": 400.0,
            "participating_receivers": ["DF01", "DF02"],
            "is_closed": True,
        }
        obs = RFObservationInput(
            receiver_id="DF03",
            timestamp=self.base_time + timedelta(microseconds=10),
            frequency_mhz=400.0,
            signal_id="TEST-SIG",
        )
        eval_res = evaluate_observation_correlation(obs, event_summary)
        self.assertFalse(eval_res.is_match)
        self.assertIn(REASON_EVENT_CLOSED, eval_res.reason_codes)

    def test_11_ambiguous_event_detection(self):
        """Engine flags AMBIGUOUS when two candidate events have score delta <= 10."""
        evt_a = {
            "event_id": "EVT-20260914-000010",
            "status": "CANDIDATE",
            "first_observation_time": self.base_time,
            "last_observation_time": self.base_time,
            "reference_frequency_mhz": 433.92,
            "signal_id": "SHARED-EMITTER",
            "participating_receivers": ["DF01"],
            "is_closed": False,
        }
        evt_b = {
            "event_id": "EVT-20260914-000011",
            "status": "CANDIDATE",
            "first_observation_time": self.base_time,
            "last_observation_time": self.base_time,
            "reference_frequency_mhz": 433.94,  # within 0.02 MHz
            "signal_id": "SHARED-EMITTER",
            "participating_receivers": ["DF02"],
            "is_closed": False,
        }
        # Observation matches both candidate events with signal ID and close frequencies
        obs = RFObservationInput(
            receiver_id="DF03",
            timestamp=self.base_time + timedelta(microseconds=5),
            frequency_mhz=433.93,
            signal_id="SHARED-EMITTER",
        )
        best, all_evals, is_ambiguous = self.engine.match_observation_to_events(obs, [evt_a, evt_b])
        self.assertTrue(is_ambiguous)
        self.assertIn(REASON_AMBIGUOUS_CANDIDATES, best.reason_codes)

    def test_12_tdoa_cross_event_rejection(self):
        """TDOA engine rejects observations with conflicting event IDs."""
        tdoa_engine = TDOAEngine()
        obs = [
            {
                "receiver_id": "RX-1",
                "lat": 28.45, "lon": 77.02, "alt": 10.0,
                "timestamp": self.base_time.isoformat(),
                "event_id": "EVT-20260914-000001",
            },
            {
                "receiver_id": "RX-2",
                "lat": 28.46, "lon": 77.02, "alt": 10.0,
                "timestamp": (self.base_time + timedelta(microseconds=1)).isoformat(),
                "event_id": "EVT-20260914-000002",  # Different event!
            },
        ]
        res = tdoa_engine.evaluate_tdoa(obs, configured_reference_id="RX-1")
        # Since RX-2 conflicts with RX-1's inferred event, RX-2 is excluded
        self.assertEqual(res.status, "INSUFFICIENT_RECEIVERS")
        event_mismatches = [d for d in res.diagnostics if d.get("reason") == REASON_EVENT_MISMATCH]
        self.assertGreaterEqual(len(event_mismatches), 1)

    def test_13_tdoa_ambiguous_and_partial_handling(self):
        """TDOA engine handles AMBIGUOUS and PARTIAL event lifecycle states."""
        tdoa_engine = TDOAEngine()
        obs = [
            {
                "receiver_id": "RX-1",
                "lat": 28.45, "lon": 77.02, "alt": 10.0,
                "timestamp": self.base_time.isoformat(),
                "event_id": "EVT-20260914-000001",
            },
            {
                "receiver_id": "RX-2",
                "lat": 28.46, "lon": 77.02, "alt": 10.0,
                "timestamp": (self.base_time + timedelta(microseconds=1)).isoformat(),
                "event_id": "EVT-20260914-000001",
            },
        ]

        # Case A: Ambiguous event
        res_amb = tdoa_engine.evaluate_tdoa(
            obs,
            target_event_id="EVT-20260914-000001",
            is_ambiguous=True,
        )
        self.assertEqual(res_amb.status, "AMBIGUOUS")
        self.assertEqual(len(res_amb.measurements), 0)

        # Case B: Partial event with 2 receivers
        res_part = tdoa_engine.evaluate_tdoa(
            obs,
            target_event_id="EVT-20260914-000001",
            event_status="PARTIAL",
        )
        self.assertEqual(res_part.status, "PARTIAL")
        self.assertEqual(len(res_part.measurements), 1)

    def test_14_database_event_correlation_and_reassignment(self):
        """Tests async DB service for observation correlation and reassignment."""
        async def run_async():
            from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
            from app.config import settings

            local_engine = create_async_engine(settings.DATABASE_URL)
            LocalSession = async_sessionmaker(local_engine, class_=AsyncSession, expire_on_commit=False)

            async with LocalSession() as session:
                # 1. Create a sensor profile for foreign keys if needed
                prof_stmt = select(DirectionFinderProfile).limit(1)
                p_res = await session.execute(prof_stmt)
                prof = p_res.scalar_one_or_none()
                if not prof:
                    await local_engine.dispose()
                    self.skipTest("No DirectionFinderProfile found in test database.")

                # 2. Correlate first reading -> Seeds Event A
                t0 = datetime.now(timezone.utc) + timedelta(days=365)
                test_freq = 499.876
                test_sig = f"TEST-BURST-{uuid.uuid4().hex[:6]}"
                test_hw_id = f"BURST-{uuid.uuid4().hex[:6]}"
                obs1 = RFObservationInput(
                    receiver_id="DF-UNIT-01",
                    timestamp=t0,
                    frequency_mhz=test_freq,
                    signal_id=test_sig,
                    receiver_event_id=test_hw_id,
                    latitude=28.450,
                    longitude=77.020,
                )
                evt_a, eval_1 = await DFEventCorrelationService.correlate_observation_async(
                    session, obs1, auto_create=True
                )
                self.assertIsNotNone(evt_a.event_id)
                self.assertEqual(evt_a.status, "CANDIDATE")
                self.assertEqual(evt_a.receiver_count, 1)

                # 3. Correlate second reading -> Matches Event A, upgrades to CONFIRMED
                obs2 = RFObservationInput(
                    receiver_id="DF-UNIT-02",
                    timestamp=t0 + timedelta(microseconds=2),
                    frequency_mhz=test_freq,
                    signal_id=test_sig,
                    receiver_event_id=test_hw_id,
                    latitude=28.455,
                    longitude=77.025,
                )
                evt_a_updated, eval_2 = await DFEventCorrelationService.correlate_observation_async(
                    session, obs2, auto_create=True
                )
                self.assertEqual(evt_a_updated.event_id, evt_a.event_id)
                self.assertEqual(evt_a_updated.receiver_count, 2)
                self.assertEqual(evt_a_updated.status, "CONFIRMED")
                self.assertGreaterEqual(evt_a_updated.correlation_score, 70.0)

                # 4. Create a separate reading in df_readings (legacy timestamp is naive)
                reading = DfReadings(
                    df_profile_id=prof.id,
                    system_id="DF-UNIT-03",
                    timestamp=t0.replace(tzinfo=None),
                    frequency_mhz=test_freq,
                    event_id=evt_a.event_id,
                )
                session.add(reading)
                await session.commit()
                await session.refresh(reading)

                # 5. Create Event B
                obs3 = RFObservationInput(
                    receiver_id="DF-UNIT-04",
                    timestamp=t0,
                    frequency_mhz=868.0,
                    signal_id="LORA-BURST-01",
                )
                evt_b, _ = await DFEventCorrelationService.correlate_observation_async(
                    session, obs3, auto_create=True
                )

                # 6. Reassign reading from Event A to Event B
                target_evt, src_evt = await DFEventCorrelationService.reassign_observation_async(
                    session=session,
                    reading_id=reading.id,
                    target_event_id=evt_b.event_id,
                    reason="Carrier frequency verified on 868 MHz",
                    performed_by="ANALYST-1",
                )
                self.assertEqual(target_evt.event_id, evt_b.event_id)
                self.assertIn("DF-UNIT-03", target_evt.participating_receivers)
                self.assertEqual(target_evt.reassignment_count, 1)

                # 7. Verify audit log entry
                reassign_stmt = select(DFEventReassignment).where(
                    DFEventReassignment.observation_id == reading.id
                )
                r_res = await session.execute(reassign_stmt)
                reassign_rec = r_res.scalar_one_or_none()
                self.assertIsNotNone(reassign_rec)
                self.assertEqual(reassign_rec.source_event_id, evt_a.event_id)
                self.assertEqual(reassign_rec.target_event_id, evt_b.event_id)
                self.assertEqual(reassign_rec.performed_by, "ANALYST-1")

                # Clean up test records
                await session.delete(reading)
                if reassign_rec:
                    await session.delete(reassign_rec)
                await session.delete(evt_a)
                await session.delete(evt_b)
                await session.commit()

            await local_engine.dispose()

        asyncio.run(run_async())


if __name__ == "__main__":
    unittest.main()

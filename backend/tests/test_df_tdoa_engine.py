"""
DF Intelligence — Step 12: Comprehensive Unit and Integration Tests for TDOA Engine
===================================================================================
Covers all 24 required test scenarios from Section 34 of Step 12 specification:
 1. Basic 2-receiver positive TDOA (t2 > t1)
 2. Basic 2-receiver negative TDOA (t2 < t1)
 3. Identical arrival times (Delta t = 0)
 4. 3-receiver reference-relative computation (Delta t_21, Delta t_31)
 5. N-receiver reference-relative scaling (N receivers -> N-1 independent pairs)
 6. Configured reference receiver selection precedence
 7. Default reference receiver selection: earliest timestamp
 8. Tie-breaking by SNR / quality score
 9. Tie-breaking by lexicographical system ID
10. Clock offset correction: positive offset (t_raw - offset)
11. Clock offset correction: negative offset
12. Unsynchronized receiver handling (UNSYNCED_CLOCK reason code, score penalty)
13. Degraded clock status handling
14. Missing arrival timestamp rejection
15. Unparseable timestamp string handling
16. Out-of-order / non-monotonic timestamp arrival handling
17. Physical bound satisfied (|Delta t| <= d/c + tol)
18. Physical bound violated (|Delta t| > d/c + tol -> PHYSICAL_BOUND_EXCEEDED)
19. Physical bound tolerance edge cases
20. NaN / Infinity input sanitization
21. Timestamp precision resolution penalty (COARSE_TIMESTAMP_PRECISION)
22. Uncertainty propagation calculation (sqrt(sigma_t1^2 + sigma_t2^2 + sigma_c1^2 + sigma_c2^2))
23. Multi-receiver triangle closure consistency check
24. Database persistence and idempotency
"""

import asyncio
from datetime import datetime, timezone, timedelta
import math
import unittest
import uuid

import app.modules.vms.models  # Register SQLAlchemy mappers
from app.main import app
from app.database import engine, AsyncSessionLocal
from app.models import DFTimingMeasurement
from app.services.df_tdoa_service import (
    ClockSyncStatus,
    PROPAGATION_SPEED_C,
    PairwiseTDOAMeasurement,
    REASON_CLOCK_UNCERTAINTY_HIGH,
    REASON_COARSE_TIMESTAMP_PRECISION,
    REASON_INVALID_TIMESTAMP,
    REASON_PHYSICAL_BOUND_EXCEEDED,
    REASON_TDOA_INCONSISTENCY,
    REASON_UNSYNCED_CLOCK,
    ReceiverTimingObservation,
    TDOA_ALGORITHM_VERSION,
    TDOAEngine,
    TDOAQualityClass,
    TimestampResolution,
    TimestampSource,
    ValidationStatus,
    calculate_tdoa,
    format_time_difference,
    ns_to_sec,
    persist_tdoa_measurements,
    sec_to_ms,
    sec_to_ns,
    sec_to_us,
)


class TestTDOAConversionUtilities(unittest.TestCase):
    """Tests canonical time unit conversions and human formatting."""

    def test_unit_conversions(self):
        self.assertAlmostEqual(sec_to_ns(1.0e-6), 1000.0, places=3)
        self.assertAlmostEqual(sec_to_us(1.0e-3), 1000.0, places=3)
        self.assertAlmostEqual(sec_to_ms(1.0), 1000.0, places=3)
        self.assertAlmostEqual(ns_to_sec(1500.0), 1.5e-6, places=9)

    def test_formatting(self):
        self.assertEqual(format_time_difference(15.2e-9), "+15.2 ns")
        self.assertEqual(format_time_difference(-2.456e-6), "-2.456 µs")
        self.assertEqual(format_time_difference(1.234e-3), "+1.234 ms")
        self.assertEqual(format_time_difference(None), "—")
        self.assertEqual(format_time_difference(float("nan")), "—")


class TestTDOAEngineScenarios(unittest.TestCase):
    """Validates the 24 core TDOA engine scenarios."""

    def setUp(self):
        self.engine = TDOAEngine(
            physical_tolerance_sec=1.0e-6,
            consistency_tolerance_sec=2.0e-6,
        )
        self.base_time = datetime(2026, 9, 13, 12, 0, 0, tzinfo=timezone.utc)
        # 1 degree lat is ~111 km. At (28.45, 77.02) and (28.46, 77.02), baseline is ~1.11 km.
        # Max travel time across 1.11 km is ~3.7 microseconds.

    # 1. Basic 2-receiver positive TDOA (t2 > t1)
    def test_01_basic_2_receiver_positive_tdoa(self):
        obs = [
            {
                "receiver_id": "RX-1",
                "lat": 28.4500, "lon": 77.0200, "alt": 10.0,
                "timestamp": self.base_time.isoformat(),
            },
            {
                "receiver_id": "RX-2",
                "lat": 28.4600, "lon": 77.0200, "alt": 10.0,
                "timestamp": (self.base_time + timedelta(microseconds=2)).isoformat(),
            },
        ]
        res = self.engine.evaluate_tdoa(obs, configured_reference_id="RX-1")
        self.assertEqual(res.status, "VALID")
        self.assertEqual(len(res.measurements), 1)
        m = res.measurements[0]
        self.assertEqual(m.receiver_id, "RX-2")
        self.assertEqual(m.reference_receiver_id, "RX-1")
        self.assertAlmostEqual(m.tdoa_seconds, 2.0e-6, places=9)
        self.assertGreater(m.tdoa_seconds, 0)
        self.assertFalse(m.physical_bound_exceeded)

    # 2. Basic 2-receiver negative TDOA (t2 < t1)
    def test_02_basic_2_receiver_negative_tdoa(self):
        obs = [
            {
                "receiver_id": "RX-1",
                "lat": 28.4500, "lon": 77.0200, "alt": 10.0,
                "timestamp": self.base_time.isoformat(),
            },
            {
                "receiver_id": "RX-2",
                "lat": 28.4600, "lon": 77.0200, "alt": 10.0,
                "timestamp": (self.base_time - timedelta(microseconds=2)).isoformat(),
            },
        ]
        res = self.engine.evaluate_tdoa(obs, configured_reference_id="RX-1")
        self.assertEqual(len(res.measurements), 1)
        m = res.measurements[0]
        self.assertAlmostEqual(m.tdoa_seconds, -2.0e-6, places=9)
        self.assertLess(m.tdoa_seconds, 0)
        self.assertFalse(m.physical_bound_exceeded)

    # 3. Identical arrival times (Delta t = 0)
    def test_03_identical_arrival_times(self):
        obs = [
            {
                "receiver_id": "RX-1",
                "lat": 28.4500, "lon": 77.0200, "alt": 10.0,
                "timestamp": self.base_time.isoformat(),
            },
            {
                "receiver_id": "RX-2",
                "lat": 28.4600, "lon": 77.0200, "alt": 10.0,
                "timestamp": self.base_time.isoformat(),
            },
        ]
        res = self.engine.evaluate_tdoa(obs, configured_reference_id="RX-1")
        self.assertEqual(len(res.measurements), 1)
        self.assertAlmostEqual(res.measurements[0].tdoa_seconds, 0.0, places=9)
        self.assertEqual(res.measurements[0].tdoa_nanoseconds, 0.0)

    # 4. 3-receiver reference-relative computation (Delta t_21, Delta t_31)
    def test_04_three_receiver_reference_relative(self):
        obs = [
            {
                "receiver_id": "RX-1",
                "lat": 28.4500, "lon": 77.0200, "alt": 10.0,
                "timestamp": self.base_time.isoformat(),
            },
            {
                "receiver_id": "RX-2",
                "lat": 28.4600, "lon": 77.0200, "alt": 10.0,
                "timestamp": (self.base_time + timedelta(microseconds=1)).isoformat(),
            },
            {
                "receiver_id": "RX-3",
                "lat": 28.4500, "lon": 77.0300, "alt": 10.0,
                "timestamp": (self.base_time + timedelta(microseconds=2)).isoformat(),
            },
        ]
        res = self.engine.evaluate_tdoa(obs, configured_reference_id="RX-1")
        self.assertEqual(len(res.measurements), 2)
        # Measurements should be RX-2 relative to RX-1, and RX-3 relative to RX-1
        ref_ids = {m.reference_receiver_id for m in res.measurements}
        self.assertEqual(ref_ids, {"RX-1"})
        rx_ids = {m.receiver_id for m in res.measurements}
        self.assertEqual(rx_ids, {"RX-2", "RX-3"})

    # 5. N-receiver reference-relative scaling (4 receivers -> 3 independent pairs)
    def test_05_n_receiver_scaling(self):
        obs = [
            {"receiver_id": f"RX-{i}", "lat": 28.45 + 0.005 * i, "lon": 77.02, "timestamp": (self.base_time + timedelta(microseconds=i)).isoformat()}
            for i in range(1, 5)
        ]
        res = self.engine.evaluate_tdoa(obs, configured_reference_id="RX-1")
        self.assertEqual(res.valid_receivers, 4)
        self.assertEqual(len(res.measurements), 3)  # N - 1

    # 6. Configured reference receiver selection
    def test_06_configured_reference_selection(self):
        obs = [
            {"receiver_id": "RX-A", "lat": 28.45, "lon": 77.02, "timestamp": self.base_time.isoformat()},
            {"receiver_id": "RX-B", "lat": 28.46, "lon": 77.02, "timestamp": (self.base_time + timedelta(microseconds=1)).isoformat()},
        ]
        res = self.engine.evaluate_tdoa(obs, configured_reference_id="RX-B")
        self.assertEqual(res.reference_receiver_id, "RX-B")
        self.assertEqual(res.measurements[0].receiver_id, "RX-A")

    # 7. Default reference receiver selection: earliest timestamp
    def test_07_default_reference_earliest_timestamp(self):
        obs = [
            {"receiver_id": "RX-LATE", "lat": 28.45, "lon": 77.02, "timestamp": (self.base_time + timedelta(microseconds=5)).isoformat()},
            {"receiver_id": "RX-EARLY", "lat": 28.46, "lon": 77.02, "timestamp": self.base_time.isoformat()},
        ]
        res = self.engine.evaluate_tdoa(obs)
        self.assertEqual(res.reference_receiver_id, "RX-EARLY")

    # 8. Tie-breaking by SNR / quality score
    def test_08_tie_breaking_by_quality_score(self):
        obs = [
            {"receiver_id": "RX-LOW-Q", "lat": 28.45, "lon": 77.02, "timestamp": self.base_time.isoformat(), "quality_score": 60.0},
            {"receiver_id": "RX-HIGH-Q", "lat": 28.46, "lon": 77.02, "timestamp": self.base_time.isoformat(), "quality_score": 95.0},
        ]
        res = self.engine.evaluate_tdoa(obs)
        self.assertEqual(res.reference_receiver_id, "RX-HIGH-Q")

    # 9. Tie-breaking by lexicographical system ID
    def test_09_tie_breaking_by_system_id(self):
        obs = [
            {"receiver_id": "RX-ZULU", "lat": 28.45, "lon": 77.02, "timestamp": self.base_time.isoformat(), "quality_score": 80.0},
            {"receiver_id": "RX-ALPHA", "lat": 28.46, "lon": 77.02, "timestamp": self.base_time.isoformat(), "quality_score": 80.0},
        ]
        res = self.engine.evaluate_tdoa(obs)
        self.assertEqual(res.reference_receiver_id, "RX-ALPHA")

    # 10. Clock offset correction: positive offset (t_raw - offset)
    def test_10_clock_offset_correction_positive(self):
        # If RX-2 clock is running 1 microsecond ahead, offset = +1e-6 s
        # Corrected time = raw - offset = base + 3us - 1us = base + 2us
        obs = [
            {"receiver_id": "RX-1", "lat": 28.45, "lon": 77.02, "timestamp": self.base_time.isoformat(), "clock_offset": 0.0},
            {"receiver_id": "RX-2", "lat": 28.46, "lon": 77.02, "timestamp": (self.base_time + timedelta(microseconds=3)).isoformat(), "clock_offset": 1.0e-6},
        ]
        res = self.engine.evaluate_tdoa(obs, configured_reference_id="RX-1")
        self.assertAlmostEqual(res.measurements[0].tdoa_seconds, 2.0e-6, places=9)

    # 11. Clock offset correction: negative offset
    def test_11_clock_offset_correction_negative(self):
        # If RX-2 clock is running 1 microsecond behind, offset = -1e-6 s
        # Corrected time = raw - (-1us) = raw + 1us
        obs = [
            {"receiver_id": "RX-1", "lat": 28.45, "lon": 77.02, "timestamp": self.base_time.isoformat(), "clock_offset": 0.0},
            {"receiver_id": "RX-2", "lat": 28.46, "lon": 77.02, "timestamp": (self.base_time + timedelta(microseconds=1)).isoformat(), "clock_offset": -1.0e-6},
        ]
        res = self.engine.evaluate_tdoa(obs, configured_reference_id="RX-1")
        self.assertAlmostEqual(res.measurements[0].tdoa_seconds, 2.0e-6, places=9)

    # 12. Unsynchronized receiver handling (UNSYNCED_CLOCK code, score degradation)
    def test_12_unsynchronized_receiver_handling(self):
        obs = [
            {"receiver_id": "RX-1", "lat": 28.45, "lon": 77.02, "timestamp": self.base_time.isoformat(), "clock_sync_status": "SYNCED"},
            {"receiver_id": "RX-2", "lat": 28.46, "lon": 77.02, "timestamp": (self.base_time + timedelta(microseconds=1)).isoformat(), "clock_sync_status": "UNSYNCED"},
        ]
        res = self.engine.evaluate_tdoa(obs, configured_reference_id="RX-1")
        m = res.measurements[0]
        self.assertIn(REASON_UNSYNCED_CLOCK, m.reason_codes)
        self.assertEqual(m.validation_status, ValidationStatus.DEGRADED.value)
        self.assertLess(m.quality_score, 70.0)

    # 13. Degraded clock status handling
    def test_13_degraded_clock_status_handling(self):
        obs = [
            {"receiver_id": "RX-1", "lat": 28.45, "lon": 77.02, "timestamp": self.base_time.isoformat(), "clock_sync_status": "SYNCED"},
            {"receiver_id": "RX-2", "lat": 28.46, "lon": 77.02, "timestamp": (self.base_time + timedelta(microseconds=1)).isoformat(), "clock_sync_status": "DEGRADED"},
        ]
        res = self.engine.evaluate_tdoa(obs, configured_reference_id="RX-1")
        m = res.measurements[0]
        self.assertEqual(m.validation_status, ValidationStatus.DEGRADED.value)
        self.assertIn("RECEIVER_DEGRADED", m.reason_codes)

    # 14. Missing arrival timestamp rejection
    def test_14_missing_arrival_timestamp_rejection(self):
        obs = [
            {"receiver_id": "RX-1", "lat": 28.45, "lon": 77.02, "timestamp": self.base_time.isoformat()},
            {"receiver_id": "RX-2", "lat": 28.46, "lon": 77.02, "timestamp": None},
        ]
        res = self.engine.evaluate_tdoa(obs)
        self.assertEqual(res.status, "INSUFFICIENT_RECEIVERS")
        self.assertEqual(len(res.measurements), 0)
        self.assertTrue(any(d.get("reason") == REASON_INVALID_TIMESTAMP for d in res.diagnostics))

    # 15. Unparseable timestamp string handling
    def test_15_unparseable_timestamp_handling(self):
        obs = [
            {"receiver_id": "RX-1", "lat": 28.45, "lon": 77.02, "timestamp": self.base_time.isoformat()},
            {"receiver_id": "RX-2", "lat": 28.46, "lon": 77.02, "timestamp": "INVALID_DATE_TIME_STRING_XYZ"},
        ]
        res = self.engine.evaluate_tdoa(obs)
        self.assertEqual(res.status, "INSUFFICIENT_RECEIVERS")
        self.assertTrue(any(d.get("reason") == REASON_INVALID_TIMESTAMP for d in res.diagnostics))

    # 16. Out-of-order / non-monotonic arrival timestamp handling
    def test_16_out_of_order_timestamps(self):
        # Pass observations in reverse chronological order
        obs = [
            {"receiver_id": "RX-3", "lat": 28.47, "lon": 77.02, "timestamp": (self.base_time + timedelta(microseconds=4)).isoformat()},
            {"receiver_id": "RX-1", "lat": 28.45, "lon": 77.02, "timestamp": self.base_time.isoformat()},
            {"receiver_id": "RX-2", "lat": 28.46, "lon": 77.02, "timestamp": (self.base_time + timedelta(microseconds=2)).isoformat()},
        ]
        res = self.engine.evaluate_tdoa(obs)
        # Earliest should be picked deterministically as reference
        self.assertEqual(res.reference_receiver_id, "RX-1")
        self.assertEqual(len(res.measurements), 2)

    # 17. Physical bound satisfied (|Delta t| <= d/c + tol)
    def test_17_physical_bound_satisfied(self):
        # Baseline ~1110 meters. Travel time d/c ~ 3.7 microseconds.
        # Delta t = 2.0 microseconds is well within bound.
        obs = [
            {"receiver_id": "RX-1", "lat": 28.4500, "lon": 77.0200, "alt": 10.0, "timestamp": self.base_time.isoformat()},
            {"receiver_id": "RX-2", "lat": 28.4600, "lon": 77.0200, "alt": 10.0, "timestamp": (self.base_time + timedelta(microseconds=2)).isoformat()},
        ]
        res = self.engine.evaluate_tdoa(obs, configured_reference_id="RX-1")
        m = res.measurements[0]
        self.assertFalse(m.physical_bound_exceeded)
        self.assertEqual(m.validation_status, ValidationStatus.VALID.value)

    # 18. Physical bound violated (|Delta t| > d/c + tol)
    def test_18_physical_bound_violated(self):
        # Baseline ~1110 meters. Travel time d/c ~ 3.7 microseconds.
        # Delta t = 100 microseconds is physically impossible.
        obs = [
            {"receiver_id": "RX-1", "lat": 28.4500, "lon": 77.0200, "alt": 10.0, "timestamp": self.base_time.isoformat()},
            {"receiver_id": "RX-2", "lat": 28.4600, "lon": 77.0200, "alt": 10.0, "timestamp": (self.base_time + timedelta(microseconds=100)).isoformat()},
        ]
        res = self.engine.evaluate_tdoa(obs, configured_reference_id="RX-1")
        m = res.measurements[0]
        self.assertTrue(m.physical_bound_exceeded)
        self.assertIn(REASON_PHYSICAL_BOUND_EXCEEDED, m.reason_codes)
        self.assertEqual(m.validation_status, ValidationStatus.INVALID.value)
        self.assertEqual(m.quality_class, TDOAQualityClass.INVALID.value)

    # 19. Physical bound tolerance edge cases
    def test_19_physical_bound_tolerance_edge_case(self):
        # If difference exceeds d/c by less than physical_tolerance_sec (1.0 us), it is accepted
        obs = [
            {"receiver_id": "RX-1", "lat": 28.4500, "lon": 77.0200, "alt": 10.0, "timestamp": self.base_time.isoformat()},
            {"receiver_id": "RX-2", "lat": 28.4600, "lon": 77.0200, "alt": 10.0, "timestamp": (self.base_time + timedelta(microseconds=4)).isoformat()},
        ]
        # ~3.7 us + 1.0 us tol = 4.7 us max allowed. 4.0 us should pass without bound violation.
        res = self.engine.evaluate_tdoa(obs, configured_reference_id="RX-1")
        self.assertFalse(res.measurements[0].physical_bound_exceeded)

    # 20. NaN / Infinity input sanitization
    def test_20_nan_infinity_sanitization(self):
        obs = [
            {"receiver_id": "RX-1", "lat": float("nan"), "lon": 77.0200, "timestamp": self.base_time.isoformat()},
            {"receiver_id": "RX-2", "lat": 28.4600, "lon": float("inf"), "timestamp": (self.base_time + timedelta(microseconds=1)).isoformat()},
        ]
        res = self.engine.evaluate_tdoa(obs)
        # NaN coordinates should not crash the engine; baseline calculation degrades gracefully
        self.assertIsNotNone(res)
        self.assertIn(res.status, ("VALID", "PARTIAL", "INVALID"))

    # 21. Timestamp precision resolution penalty (COARSE_TIMESTAMP_PRECISION)
    def test_21_coarse_precision_penalty(self):
        obs = [
            {"receiver_id": "RX-1", "lat": 28.45, "lon": 77.02, "timestamp": self.base_time.isoformat(), "timestamp_resolution": "MILLISECOND"},
            {"receiver_id": "RX-2", "lat": 28.46, "lon": 77.02, "timestamp": (self.base_time + timedelta(microseconds=2)).isoformat(), "timestamp_resolution": "MILLISECOND"},
        ]
        res = self.engine.evaluate_tdoa(obs, configured_reference_id="RX-1")
        m = res.measurements[0]
        self.assertIn(REASON_COARSE_TIMESTAMP_PRECISION, m.reason_codes)
        self.assertEqual(m.validation_status, ValidationStatus.DEGRADED.value)

    # 22. Uncertainty propagation calculation
    def test_22_uncertainty_propagation(self):
        obs = [
            {"receiver_id": "RX-1", "lat": 28.45, "lon": 77.02, "timestamp": self.base_time.isoformat(), "clock_uncertainty": 2.0e-6, "timestamp_resolution": "MICROSECOND"},
            {"receiver_id": "RX-2", "lat": 28.46, "lon": 77.02, "timestamp": (self.base_time + timedelta(microseconds=1)).isoformat(), "clock_uncertainty": 3.0e-6, "timestamp_resolution": "MICROSECOND"},
        ]
        res = self.engine.evaluate_tdoa(obs, configured_reference_id="RX-1")
        m = res.measurements[0]
        expected_clock_uncert = math.sqrt((2.0e-6)**2 + (3.0e-6)**2)
        self.assertAlmostEqual(m.clock_uncertainty_seconds, expected_clock_uncert, places=9)
        expected_total = math.sqrt(expected_clock_uncert**2 + (1.0e-6)**2 + (1.0e-6)**2)
        self.assertAlmostEqual(m.measurement_uncertainty_seconds, expected_total, places=9)

    # 23. Multi-receiver triangle closure consistency test
    def test_23_triangle_closure_consistency(self):
        # 3 receivers: RX-1 at t=0, RX-2 at t=1us, RX-3 at t=2.5us
        obs = [
            {"receiver_id": "RX-1", "lat": 28.45, "lon": 77.02, "timestamp": self.base_time.isoformat()},
            {"receiver_id": "RX-2", "lat": 28.46, "lon": 77.02, "timestamp": (self.base_time + timedelta(microseconds=1)).isoformat()},
            {"receiver_id": "RX-3", "lat": 28.45, "lon": 77.03, "timestamp": (self.base_time + timedelta(microseconds=2.5)).isoformat()},
        ]
        res = self.engine.evaluate_tdoa(obs, configured_reference_id="RX-1")
        self.assertEqual(len(res.consistency_checks), 1)
        check = res.consistency_checks[0]
        self.assertTrue(check["is_consistent"])
        self.assertAlmostEqual(check["closure_residual_sec"], 0.0, places=9)

    # 24. Database persistence and idempotency test
    def test_24_persistence_and_idempotency(self):
        async def run_persistence_test():
            obs = [
                {"receiver_id": "TEST-RX-1", "lat": 28.45, "lon": 77.02, "timestamp": self.base_time.isoformat()},
                {"receiver_id": "TEST-RX-2", "lat": 28.46, "lon": 77.02, "timestamp": (self.base_time + timedelta(microseconds=1)).isoformat()},
            ]
            evt_id = f"EVT-TEST-{uuid.uuid4().hex[:6].upper()}"
            res = self.engine.evaluate_tdoa(obs, target_event_id=evt_id, configured_reference_id="TEST-RX-1")

            from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
            from app.config import settings

            local_engine = create_async_engine(settings.DATABASE_URL)
            LocalSession = async_sessionmaker(local_engine, class_=AsyncSession, expire_on_commit=False)

            async with LocalSession() as db_session:
                # First persist -> 1 record added
                count_1 = await persist_tdoa_measurements(db_session, res)
                self.assertEqual(count_1, 1)

                # Second persist with same event -> 0 new records (updated in place)
                count_2 = await persist_tdoa_measurements(db_session, res)
                self.assertEqual(count_2, 0)

            await local_engine.dispose()

        asyncio.run(run_persistence_test())


class TestTDOAConvenienceFunction(unittest.TestCase):
    """Tests calculate_tdoa function behavior."""

    def test_calculate_tdoa_wrapper(self):
        base_time = datetime.now(timezone.utc)
        obs = [
            {"receiver_id": "R1", "lat": 28.45, "lon": 77.02, "timestamp": base_time.isoformat()},
            {"receiver_id": "R2", "lat": 28.46, "lon": 77.02, "timestamp": (base_time + timedelta(microseconds=1)).isoformat()},
        ]
        res = calculate_tdoa(obs, configured_reference_id="R1")
        self.assertEqual(res.status, "VALID")
        self.assertEqual(res.reference_receiver_id, "R1")
        self.assertEqual(len(res.measurements), 1)


class TestTDOARestEndpoints(unittest.TestCase):
    """Integration tests for Step 12 TDOA REST API endpoints."""

    @classmethod
    def setUpClass(cls):
        from fastapi.testclient import TestClient
        from app.routers.df_intelligence_router import df_read_perm, df_write_perm
        app.dependency_overrides[df_read_perm] = lambda: {"role": "OPERATOR"}
        app.dependency_overrides[df_write_perm] = lambda: {"role": "ADMIN", "sub": "admin"}
        cls.client = TestClient(app)

    @classmethod
    def tearDownClass(cls):
        app.dependency_overrides.clear()

    @unittest.mock.patch("app.routers.df_intelligence_router.list_raw_measurements")
    @unittest.mock.patch("app.routers.df_intelligence_router.list_sensors")
    def test_get_tdoa_endpoint(self, mock_sensors, mock_raw):
        """GET /df-intelligence/tdoa returns valid TDOAResponse structure."""
        mock_sensors.return_value = []
        mock_raw.return_value = []
        resp = self.client.get("/df-intelligence/tdoa")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertIn("status", data)
        self.assertIn("status_reason", data)
        self.assertIn("tdoa", data)
        self.assertIn("timing", data)
        self.assertIn("consistency_checks", data)
        self.assertIn("diagnostics", data)
        self.assertEqual(data["algorithm_version"], "TDOA-v1")

    @unittest.mock.patch("app.routers.df_intelligence_router.list_raw_measurements")
    @unittest.mock.patch("app.routers.df_intelligence_router.list_sensors")
    def test_get_event_tdoa_endpoint(self, mock_sensors, mock_raw):
        """GET /df-intelligence/events/{event_id}/tdoa returns valid response structure."""
        mock_sensors.return_value = []
        mock_raw.return_value = []
        evt_id = "EVT-TEST-STEP12"
        resp = self.client.get(f"/df-intelligence/events/{evt_id}/tdoa")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertIn("status", data)
        self.assertIn("tdoa", data)
        self.assertIn("timing", data)
        self.assertEqual(data["algorithm_version"], "TDOA-v1")

    def test_get_tdoa_history_endpoint(self):
        """GET /df-intelligence/tdoa/history returns persisted records list."""
        from app.database import get_db

        async def mock_get_db():
            class MockSession:
                async def execute(self, stmt):
                    class MockResult:
                        def scalars(self):
                            class MockScalars:
                                def all(self):
                                    return []
                            return MockScalars()
                    return MockResult()
            yield MockSession()

        app.dependency_overrides[get_db] = mock_get_db
        try:
            resp = self.client.get("/df-intelligence/tdoa/history")
            self.assertEqual(resp.status_code, 200)
            data = resp.json()
            self.assertIsInstance(data, list)
        finally:
            app.dependency_overrides.pop(get_db, None)



if __name__ == "__main__":
    unittest.main()


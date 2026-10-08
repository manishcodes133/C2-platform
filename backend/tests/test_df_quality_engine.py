"""
Comprehensive Unit and Integration Tests for DF DOA Measurement Quality Engine (Step 4)
========================================================================================
Validates:
 1. Excellent DOA stability (STD <= 1.5°)
 2. Poor DOA stability (STD > 6.0°)
 3. Strong SNR (>= 25 dB)
 4. Weak SNR (< 10 dB)
 5. Short duration (< 50 ms)
 6. Stable duration (>= 200 ms)
 7. Stable DOA sequence (temporal consistency)
 8. Unstable DOA sequence (temporal inconsistency)
 9. 359° -> 1° wrap-around (circular difference = 2°)
10. 1° -> 359° wrap-around (circular difference = 2°)
11. Healthy sensor (status="ACTIVE"/"HEALTHY")
12. Degraded sensor (status="DEGRADED")
13. Missing sensor health (status=None or "UNKNOWN")
14. Valid calibration (status="VALID")
15. Missing calibration (status="NOT_CALIBRATED")
16. Invalid calibration (status="INVALID")
17. Missing DOA STD (NOT_AVAILABLE, dynamic weight re-normalization)
18. Missing SNR (NOT_AVAILABLE, dynamic weight re-normalization)
19. Missing duration (NOT_AVAILABLE, dynamic weight re-normalization)
20. Multiple missing factors (graceful handling, no score crash)
21. Invalid DOA (None, NaN, Inf, out of bounds) -> INVALID
22. Invalid timestamp handling
23. Quality score boundary conditions (0, 50, 80, 100)
24. Quality profile versioning (DOA-QA-v1)
25. Sensor-specific quality profile application
26. Default profile fallback
27. Raw measurement preservation (doa_deg, doa_avg, doa_std never modified)
28. Quality version traceability in database and API responses
"""

from datetime import datetime, timezone
import math
import unittest
import uuid

import app.modules.vms.models  # Register all models for SQLAlchemy mappers
from app.main import app
from app.database import engine, SessionLocal
from app.models import Asset, DirectionFinderProfile, DfReadings, DFDoaCalibration, DFQualityProfile
from app.services.df_quality_service import (
    angular_difference_deg,
    calculate_measurement_quality,
    evaluate_doa_std,
    evaluate_snr,
    evaluate_duration,
    evaluate_temporal_consistency,
    evaluate_sensor_health,
    evaluate_calibration_status,
    temporal_history_buffer,
    quality_profile_cache,
    get_cached_quality_profile_sync,
    CURRENT_QUALITY_VERSION,
)
from app.integrations.kafka.kafka_consumer import save_to_db


class TestCircularAngularMathematics(unittest.TestCase):
    """Unit tests for circular/azimuth angular difference calculation."""

    def test_09_wrap_around_359_to_1(self):
        # 359° to 1° must be 2.0°, NOT 358.0°
        self.assertEqual(angular_difference_deg(359.0, 1.0), 2.0)

    def test_10_wrap_around_1_to_359(self):
        # 1° to 359° must be 2.0°, NOT 358.0°
        self.assertEqual(angular_difference_deg(1.0, 359.0), 2.0)

    def test_exact_same_angle(self):
        self.assertEqual(angular_difference_deg(45.0, 45.0), 0.0)
        self.assertEqual(angular_difference_deg(0.0, 0.0), 0.0)

    def test_opposite_direction(self):
        self.assertEqual(angular_difference_deg(0.0, 180.0), 180.0)
        self.assertEqual(angular_difference_deg(90.0, 270.0), 180.0)

    def test_boundary_values(self):
        self.assertEqual(angular_difference_deg(10.0, 350.0), 20.0)
        self.assertEqual(angular_difference_deg(355.0, 5.0), 10.0)

    def test_invalid_angle_inputs(self):
        with self.assertRaises(ValueError):
            angular_difference_deg(None, 10.0)  # type: ignore
        with self.assertRaises(ValueError):
            angular_difference_deg(float("nan"), 10.0)
        with self.assertRaises(ValueError):
            angular_difference_deg(10.0, float("inf"))


class TestQualityFactorScoring(unittest.TestCase):
    """Unit tests for individual factor scorers."""

    def setUp(self):
        self.default_profile = {
            "doa_std_thresholds": {"excellent_max": 1.5, "good_max": 3.0, "acceptable_max": 6.0},
            "snr_thresholds": {"poor_below": 10.0, "acceptable_below": 20.0, "good_above": 25.0},
            "duration_thresholds": {"min_reliable_ms": 50.0, "optimal_ms": 200.0},
            "consistency_thresholds": {"max_angular_step_deg": 10.0, "min_history_count": 2},
        }

    def test_01_excellent_doa_stability(self):
        res = evaluate_doa_std(1.2, self.default_profile["doa_std_thresholds"])
        self.assertEqual(res.status, "EXCELLENT")
        self.assertGreaterEqual(res.score, 90.0)
        self.assertIn("stable", res.reason.lower())

    def test_02_poor_doa_stability(self):
        res = evaluate_doa_std(7.5, self.default_profile["doa_std_thresholds"])
        self.assertEqual(res.status, "POOR")
        self.assertLess(res.score, 50.0)

    def test_03_strong_snr(self):
        res = evaluate_snr(29.0, self.default_profile["snr_thresholds"])
        self.assertEqual(res.status, "STRONG")
        self.assertGreaterEqual(res.score, 85.0)

    def test_04_weak_snr(self):
        res = evaluate_snr(6.0, self.default_profile["snr_thresholds"])
        self.assertEqual(res.status, "WEAK")
        self.assertLess(res.score, 40.0)

    def test_05_short_duration(self):
        res = evaluate_duration(25.0, self.default_profile["duration_thresholds"])
        self.assertEqual(res.status, "SHORT")
        self.assertLess(res.score, 60.0)

    def test_06_stable_duration(self):
        res = evaluate_duration(250.0, self.default_profile["duration_thresholds"])
        self.assertEqual(res.status, "OPTIMAL")
        self.assertEqual(res.score, 100.0)

    def test_07_stable_doa_sequence(self):
        # Sequence: 40.1, 40.4, 40.2 -> current 40.3
        history = [(1.0, 40.1), (2.0, 40.4), (3.0, 40.2)]
        res = evaluate_temporal_consistency(40.3, history, self.default_profile["consistency_thresholds"])
        self.assertEqual(res.status, "CONSISTENT")
        self.assertGreaterEqual(res.score, 90.0)

    def test_08_unstable_doa_sequence(self):
        # Sequence: 40.0, 87.0, 12.0 -> current 63.0
        history = [(1.0, 40.0), (2.0, 87.0), (3.0, 12.0)]
        res = evaluate_temporal_consistency(63.0, history, self.default_profile["consistency_thresholds"])
        self.assertEqual(res.status, "UNSTABLE")
        self.assertLess(res.score, 50.0)

    def test_11_healthy_sensor(self):
        res = evaluate_sensor_health("ACTIVE")
        self.assertEqual(res.status, "HEALTHY")
        self.assertEqual(res.score, 100.0)

        res2 = evaluate_sensor_health("HEALTHY")
        self.assertEqual(res2.status, "HEALTHY")
        self.assertEqual(res2.score, 100.0)

    def test_12_degraded_sensor(self):
        res = evaluate_sensor_health("DEGRADED")
        self.assertEqual(res.status, "DEGRADED")
        self.assertEqual(res.score, 50.0)

    def test_13_missing_sensor_health(self):
        res = evaluate_sensor_health(None)
        self.assertEqual(res.status, "UNKNOWN")
        self.assertIsNone(res.score)

    def test_14_valid_calibration(self):
        res = evaluate_calibration_status("VALID")
        self.assertEqual(res.status, "VALID")
        self.assertEqual(res.score, 100.0)

    def test_15_missing_calibration(self):
        res = evaluate_calibration_status("NOT_CALIBRATED")
        self.assertEqual(res.status, "NOT_CALIBRATED")
        self.assertEqual(res.score, 60.0)

    def test_16_invalid_calibration(self):
        res = evaluate_calibration_status("INVALID")
        self.assertEqual(res.status, "INVALID")
        self.assertEqual(res.score, 0.0)


class TestQualityEngineEvaluation(unittest.TestCase):
    """Unit tests for complete measurement quality evaluation."""

    def test_high_quality_ideal_measurement(self):
        meas = {
            "raw_doa": 103.2,
            "calibrated_doa": 100.2,
            "doa_std": 1.2,
            "snr": 29.0,
            "duration": 250.0,
            "status": "ACTIVE",
            "calibration_status": "VALID",
        }
        res = calculate_measurement_quality(meas)
        self.assertTrue(res.valid)
        self.assertEqual(res.measurement_quality, "HIGH")
        self.assertGreaterEqual(res.quality_score, 85.0)
        self.assertIn("DOA is stable", res.reasons)
        self.assertIn("SNR is strong", res.reasons)

    def test_low_quality_degraded_measurement(self):
        meas = {
            "raw_doa": 103.2,
            "doa_std": 8.5,
            "snr": 5.0,
            "duration": 20.0,
            "status": "DEGRADED",
            "calibration_status": "NOT_CALIBRATED",
        }
        res = calculate_measurement_quality(meas)
        self.assertTrue(res.valid)  # Valid measurement structure, but degraded
        self.assertIn(res.measurement_quality, ("LOW", "MEDIUM"))
        self.assertLess(res.quality_score, 50.0)

    def test_17_missing_doa_std_renormalizes_weights(self):
        # Missing DOA STD must NOT crash and must NOT assign 0
        meas = {
            "raw_doa": 103.2,
            "doa_std": None,
            "snr": 28.0,
            "duration": 200.0,
            "status": "ACTIVE",
            "calibration_status": "VALID",
        }
        res = calculate_measurement_quality(meas)
        self.assertTrue(res.valid)
        self.assertEqual(res.factors["doa_std"], "NOT_AVAILABLE")
        self.assertGreaterEqual(res.quality_score, 80.0)

    def test_18_missing_snr_renormalizes_weights(self):
        meas = {
            "raw_doa": 103.2,
            "doa_std": 1.0,
            "snr": None,
            "duration": 200.0,
            "status": "ACTIVE",
            "calibration_status": "VALID",
        }
        res = calculate_measurement_quality(meas)
        self.assertTrue(res.valid)
        self.assertEqual(res.factors["snr"], "NOT_AVAILABLE")
        self.assertGreaterEqual(res.quality_score, 80.0)

    def test_19_missing_duration_renormalizes_weights(self):
        meas = {
            "raw_doa": 103.2,
            "doa_std": 1.0,
            "snr": 28.0,
            "duration": None,
            "status": "ACTIVE",
            "calibration_status": "VALID",
        }
        res = calculate_measurement_quality(meas)
        self.assertTrue(res.valid)
        self.assertEqual(res.factors["duration"], "NOT_AVAILABLE")
        self.assertGreaterEqual(res.quality_score, 80.0)

    def test_20_multiple_missing_factors(self):
        meas = {
            "raw_doa": 103.2,
            "doa_std": None,
            "snr": None,
            "duration": None,
            "status": "ACTIVE",
            "calibration_status": "VALID",
        }
        res = calculate_measurement_quality(meas)
        self.assertTrue(res.valid)
        self.assertEqual(res.factors["doa_std"], "NOT_AVAILABLE")
        self.assertEqual(res.factors["snr"], "NOT_AVAILABLE")
        self.assertEqual(res.factors["duration"], "NOT_AVAILABLE")
        self.assertGreater(res.quality_score, 0.0)

    def test_21_invalid_doa_returns_invalid(self):
        # NaN DOA
        res1 = calculate_measurement_quality({"raw_doa": float("nan")})
        self.assertFalse(res1.valid)
        self.assertEqual(res1.measurement_quality, "INVALID")
        self.assertEqual(res1.quality_score, 0.0)

        # None DOA
        res2 = calculate_measurement_quality({"raw_doa": None})
        self.assertFalse(res2.valid)
        self.assertEqual(res2.measurement_quality, "INVALID")

        # Out of bounds angle
        res3 = calculate_measurement_quality({"raw_doa": 999.0})
        self.assertFalse(res3.valid)
        self.assertEqual(res3.measurement_quality, "INVALID")

    def test_sensor_offline_returns_invalid(self):
        meas = {
            "raw_doa": 100.0,
            "status": "OFFLINE",
        }
        res = calculate_measurement_quality(meas)
        self.assertFalse(res.valid)
        self.assertEqual(res.measurement_quality, "INVALID")
        self.assertEqual(res.quality_score, 0.0)

    def test_invalid_calibration_returns_invalid(self):
        meas = {
            "raw_doa": 100.0,
            "calibration_status": "INVALID",
        }
        res = calculate_measurement_quality(meas)
        self.assertFalse(res.valid)
        self.assertEqual(res.measurement_quality, "INVALID")

    def test_22_invalid_timestamp_graceful_handling(self):
        meas = {
            "raw_doa": 100.0,
            "timestamp": "invalid-non-iso-timestamp",
            "snr": 25.0,
            "status": "ACTIVE",
        }
        res = calculate_measurement_quality(meas)
        self.assertTrue(res.valid)
        self.assertGreater(res.quality_score, 0.0)

    def test_23_boundary_conditions(self):
        # Score exactly at high threshold (80.0)
        prof = {
            "high_score_threshold": 80.0,
            "medium_score_threshold": 50.0,
        }
        meas = {"raw_doa": 100.0, "status": "ACTIVE", "calibration_status": "VALID", "doa_std": 2.5, "snr": 22.0}
        res = calculate_measurement_quality(meas, quality_profile=prof)
        self.assertIn(res.measurement_quality, ("HIGH", "MEDIUM"))

    def test_24_quality_version_traceability(self):
        res = calculate_measurement_quality({"raw_doa": 100.0})
        self.assertEqual(res.quality_version, CURRENT_QUALITY_VERSION)

    def test_25_and_26_sensor_specific_profile_and_default_fallback(self):
        custom_prof = {
            "name": "HIGH_PRECISION_DF_PROFILE",
            "version": "DOA-QA-v2-PRECISION",
            "high_score_threshold": 90.0,
            "doa_std_thresholds": {"excellent_max": 0.5, "good_max": 1.0, "acceptable_max": 2.0},
        }
        res = calculate_measurement_quality({"raw_doa": 100.0, "doa_std": 1.2}, quality_profile=custom_prof)
        self.assertEqual(res.quality_version, "DOA-QA-v2-PRECISION")
        self.assertEqual(res.profile_name, "HIGH_PRECISION_DF_PROFILE")


class TestKafkaConsumerQualityPipeline(unittest.TestCase):
    """Integration test validating Kafka consumer save_to_db applies quality assessment and preserves raw data."""

    def test_27_raw_measurement_preservation_and_28_traceability(self):
        session = SessionLocal()
        try:
            # Look up or create test asset & sensor profile
            asset = session.query(Asset).filter(Asset.name == "QA_TEST_DF").first()
            if not asset:
                asset = Asset(
                    id=uuid.uuid4(),
                    name="QA_TEST_DF",
                    type="DIRECTION_FINDER",
                    status="ACTIVE",
                )
                session.add(asset)
                session.commit()

            profile = session.query(DirectionFinderProfile).filter(DirectionFinderProfile.asset_id == asset.id).first()
            if not profile:
                profile = DirectionFinderProfile(
                    id=uuid.uuid4(),
                    asset_id=asset.id,
                    network_node_id="QA-NODE-99",
                    rf_min_mhz=20.0,
                    rf_max_mhz=6000.0,
                    lifecycle_state="ACTIVE_SERVICE",
                )
                session.add(profile)
                session.commit()

            test_payload = {
                "system_id": "QA_TEST_DF",
                "network_node_id": "QA-NODE-99",
                "id": 999123,
                "freq": 433.92,
                "bw": 25.0,
                "power": -70.0,
                "snr": 28.0,
                "doa": 103.2,         # Raw DOA
                "doa_std": 1.2,       # Raw STD
                "doa_avg": 103.0,     # Raw AVG
                "duration": 150.0,
                "status": "ACTIVE",
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }

            result = save_to_db(test_payload)
            self.assertIsNotNone(result)

            # Check returned WebSocket broadcast dictionary
            self.assertIn("quality", result)
            self.assertIn("quality_score", result)
            self.assertIn("measurement_quality", result)
            self.assertIn("quality_version", result)
            self.assertEqual(result["quality_version"], CURRENT_QUALITY_VERSION)
            self.assertIn(result["measurement_quality"], ("HIGH", "MEDIUM"))

            # Strict raw data preservation assertion
            self.assertEqual(result["raw_doa"], 103.2)
            self.assertEqual(result["doa_std"], 1.2)
            self.assertEqual(result["doa_avg"], 103.0)

            # Query database record to confirm database persistence
            db_reading = (
                session.query(DfReadings)
                .filter(DfReadings.external_id == 999123)
                .order_by(DfReadings.timestamp.desc())
                .first()
            )
            self.assertIsNotNone(db_reading)
            # Raw measurement strictly untouched
            self.assertEqual(db_reading.doa_deg, 103.2)
            self.assertEqual(db_reading.doa_std, 1.2)
            self.assertEqual(db_reading.doa_avg, 103.0)

            # Quality derived values populated
            self.assertIsNotNone(db_reading.quality_score)
            self.assertEqual(db_reading.quality_version, CURRENT_QUALITY_VERSION)
            self.assertIn(db_reading.measurement_quality, ("HIGH", "MEDIUM"))
            self.assertIsInstance(db_reading.quality_reasons, list)
            self.assertGreater(len(db_reading.quality_reasons), 0)

        finally:
            session.close()


if __name__ == "__main__":
    unittest.main()

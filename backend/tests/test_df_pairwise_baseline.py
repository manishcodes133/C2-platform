"""
Comprehensive Unit and Integration Tests for DF Pair-wise Baseline Diagnostic Localization (Step 5)
===================================================================================================
Covers all 22 required test scenarios:
 1. Two valid sensors -> one intersection
 2. Three sensors -> three unique pairs
 3. Four sensors -> six unique pairs
 4. No duplicate A-B / B-A (canonical pair ordering)
 5. Valid forward bearing intersection (geographic accuracy)
 6. Parallel bearings (0° or 180° separation) -> NEAR_PARALLEL_BEARINGS
 7. Nearly parallel bearings (< 5° separation) -> NEAR_PARALLEL_BEARINGS
 8. Invalid DOA (None, NaN, Inf, out of bounds) -> INVALID_DOA
 9. Invalid sensor position (missing/out of bounds lat/lon) -> INVALID_SENSOR_POSITION
10. Missing calibration handling (uses raw DOA, reports NOT_CALIBRATED)
11. Invalid measurement quality (Step 4 INVALID -> EXCLUDED with reason)
12. Stale measurement (delta timestamp > time_window) -> STALE_MEASUREMENT
13. Different frequencies beyond tolerance -> FREQUENCY_MISMATCH
14. Same event correlation
15. Backward intersection (behind sensor) -> BEHIND_SENSOR
16. Azimuth angle wrap-around (359° <-> 1°)
17. Quality-aware diagnostic status (GOOD vs DEGRADED)
18. Pairwise consistency metric calculation (GOOD, MODERATE, POOR, spread_m)
19. Outlier identification (deviating pair marked is_outlier=True)
20. Calculation version tag (PAIRWISE-BASELINE-v1)
21. Raw DOA preservation (raw DOA never overwritten)
22. Baseline intersections REST API integration endpoint
"""

from datetime import datetime, timezone, timedelta
import math
import unittest
import uuid

import app.modules.vms.models  # Register all models for SQLAlchemy mappers
from app.main import app
from app.database import SessionLocal
from app.models import Asset, DirectionFinderProfile, DfReadings, DFPairwiseIntersection
from app.services.df_baseline_service import (
    haversine_distance_m,
    to_local_enu,
    from_local_enu,
    generate_canonical_pair_key,
    generate_sensor_pairs,
    compute_pairwise_intersection,
    evaluate_pairwise_consistency,
    calculate_pairwise_baseline,
    BASELINE_ALGORITHM_VERSION,
    REASON_NEAR_PARALLEL_BEARINGS,
    REASON_BEHIND_SENSOR,
    REASON_INVALID_DOA,
    REASON_INVALID_SENSOR_POSITION,
    REASON_INVALID_MEASUREMENT,
    REASON_STALE_MEASUREMENT,
    REASON_FREQUENCY_MISMATCH,
    REASON_OUT_OF_OPERATIONAL_AREA,
)
from app.services.triangulation_service import update_station, triangulate


class TestPairGenerationAndCanonicalOrdering(unittest.TestCase):
    """Test pair generation and canonical key ordering."""

    def test_01_two_sensors_one_pair(self):
        sensors = [
            {"system_id": "SensorA", "lat": 28.4595, "lon": 77.0266, "doa": 45.0},
            {"system_id": "SensorB", "lat": 28.5355, "lon": 77.3910, "doa": 315.0},
        ]
        pairs = generate_sensor_pairs(sensors)
        self.assertEqual(len(pairs), 1)
        self.assertEqual(pairs[0][0]["system_id"], "SensorA")
        self.assertEqual(pairs[0][1]["system_id"], "SensorB")

    def test_02_three_sensors_three_pairs(self):
        sensors = [
            {"system_id": "SensorA", "lat": 28.4595, "lon": 77.0266, "doa": 45.0},
            {"system_id": "SensorB", "lat": 28.5355, "lon": 77.3910, "doa": 315.0},
            {"system_id": "SensorC", "lat": 28.7041, "lon": 77.1025, "doa": 180.0},
        ]
        pairs = generate_sensor_pairs(sensors)
        # N * (N - 1) / 2 = 3 * 2 / 2 = 3
        self.assertEqual(len(pairs), 3)

        keys = [generate_canonical_pair_key(p[0]["system_id"], p[1]["system_id"])[0] for p in pairs]
        self.assertIn("SensorA:SensorB", keys)
        self.assertIn("SensorA:SensorC", keys)
        self.assertIn("SensorB:SensorC", keys)

    def test_03_four_sensors_six_pairs(self):
        sensors = [
            {"system_id": "A", "lat": 28.0, "lon": 77.0, "doa": 10.0},
            {"system_id": "B", "lat": 28.1, "lon": 77.1, "doa": 20.0},
            {"system_id": "C", "lat": 28.2, "lon": 77.2, "doa": 30.0},
            {"system_id": "D", "lat": 28.3, "lon": 77.3, "doa": 40.0},
        ]
        pairs = generate_sensor_pairs(sensors)
        # 4 * 3 / 2 = 6
        self.assertEqual(len(pairs), 6)

    def test_04_no_duplicates_canonical_order(self):
        # A-B and B-A must generate the exact same canonical pair key
        key1, s1, s2 = generate_canonical_pair_key("Noida", "Gurugram")
        key2, s3, s4 = generate_canonical_pair_key("Gurugram", "Noida")

        self.assertEqual(key1, "Gurugram:Noida")
        self.assertEqual(key2, "Gurugram:Noida")
        self.assertEqual(key1, key2)


class TestPairwiseForwardIntersectionMath(unittest.TestCase):
    """Test geometric forward bearing intersection logic in local ENU frame."""

    def setUp(self):
        # Test baseline geometry:
        # Sensor A at (0.0, 0.0), pointing East-North (45°)
        # Sensor B at (0.0, 0.0898) ~10 km East, pointing West-North (315°)
        # Forward intersection should be approx 5 km East, 5 km North
        self.sensor_a = {
            "system_id": "Gurugram",
            "lat": 28.4000,
            "lon": 77.0000,
            "doa": 45.0,
            "raw_doa": 46.0,
            "calibrated_doa": 45.0,
            "calibration_applied": True,
            "calibration_version": "CAL-GUR-001",
            "measurement_quality": "HIGH",
            "freq": 433.0,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        self.sensor_b = {
            "system_id": "Noida",
            "lat": 28.4000,
            "lon": 77.1022,  # ~10 km East along latitude 28.4°
            "doa": 315.0,
            "raw_doa": 314.0,
            "calibrated_doa": 315.0,
            "calibration_applied": True,
            "calibration_version": "CAL-NOI-001",
            "measurement_quality": "HIGH",
            "freq": 433.0,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

    def test_05_valid_bearing_intersection(self):
        result = compute_pairwise_intersection(self.sensor_a, self.sensor_b)
        self.assertTrue(result.valid)
        self.assertEqual(result.status, "VALID")
        self.assertEqual(result.pair_quality, "GOOD")
        self.assertIsNotNone(result.intersection_lat)
        self.assertIsNotNone(result.intersection_lon)
        # Intersection must be north of the sensor baseline
        self.assertGreater(result.intersection_lat, 28.4000)
        # Intersection must be between sensors in longitude
        self.assertGreater(result.intersection_lon, 77.0000)
        self.assertLess(result.intersection_lon, 77.1022)
        # Forward distances must be positive
        self.assertGreater(result.distance_a_m, 0.0)
        self.assertGreater(result.distance_b_m, 0.0)
        # Check calculation version
        self.assertEqual(result.calculation_version, BASELINE_ALGORITHM_VERSION)

    def test_06_parallel_bearings(self):
        s_a = dict(self.sensor_a, doa=45.0, calibrated_doa=45.0)
        s_b = dict(self.sensor_b, doa=45.0, calibrated_doa=45.0)  # Parallel
        result = compute_pairwise_intersection(s_a, s_b)
        self.assertFalse(result.valid)
        self.assertEqual(result.status, "NEAR_PARALLEL")
        self.assertIn(REASON_NEAR_PARALLEL_BEARINGS, result.reason)

    def test_07_nearly_parallel_bearings(self):
        # 3° angular difference < 5° threshold
        s_a = dict(self.sensor_a, doa=45.0, calibrated_doa=45.0)
        s_b = dict(self.sensor_b, doa=47.0, calibrated_doa=47.0)
        result = compute_pairwise_intersection(s_a, s_b, min_cross_angle_deg=5.0)
        self.assertFalse(result.valid)
        self.assertEqual(result.status, "NEAR_PARALLEL")
        self.assertIn(REASON_NEAR_PARALLEL_BEARINGS, result.reason)

    def test_08_invalid_doa(self):
        s_a = dict(self.sensor_a, doa=float("nan"), calibrated_doa=float("nan"), raw_doa=None)
        result = compute_pairwise_intersection(s_a, self.sensor_b)
        self.assertFalse(result.valid)
        self.assertEqual(result.status, "INVALID_DOA")
        self.assertIn(REASON_INVALID_DOA, result.reason)

    def test_09_invalid_sensor_position(self):
        s_a = dict(self.sensor_a, lat=999.0, lon=77.0)  # Invalid latitude
        result = compute_pairwise_intersection(s_a, self.sensor_b)
        self.assertFalse(result.valid)
        self.assertEqual(result.status, "INVALID_SENSOR_POSITION")
        self.assertIn(REASON_INVALID_SENSOR_POSITION, result.reason)

    def test_10_missing_calibration_fallback_to_raw(self):
        # Calibration not applied -> uses raw_doa
        s_a = dict(
            self.sensor_a,
            calibrated_doa=None,
            calibration_applied=False,
            calibration_version=None,
            raw_doa=45.0,
            doa=45.0,
        )
        result = compute_pairwise_intersection(s_a, self.sensor_b)
        self.assertTrue(result.valid)
        self.assertEqual(result.bearing_a, 45.0)
        self.assertIsNone(result.calibration_version_a)

    def test_11_invalid_measurement_quality_excluded(self):
        # Step 4 quality engine gave INVALID -> must not silently drop, mark EXCLUDED
        s_a = dict(self.sensor_a, measurement_quality="INVALID")
        result = compute_pairwise_intersection(s_a, self.sensor_b)
        self.assertFalse(result.valid)
        self.assertEqual(result.status, "EXCLUDED")
        self.assertEqual(result.pair_quality, "EXCLUDED")
        self.assertIn(REASON_INVALID_MEASUREMENT, result.reason)

    def test_12_stale_measurement(self):
        # Timestamp difference = 45 seconds > 10.0 second window
        now = datetime.now(timezone.utc)
        s_a = dict(self.sensor_a, timestamp=now.isoformat())
        s_b = dict(self.sensor_b, timestamp=(now - timedelta(seconds=45)).isoformat())
        result = compute_pairwise_intersection(s_a, s_b, time_window_sec=10.0)
        self.assertFalse(result.valid)
        self.assertEqual(result.status, "STALE_MEASUREMENT")
        self.assertIn(REASON_STALE_MEASUREMENT, result.reason)

    def test_13_frequency_mismatch(self):
        # 433.0 MHz vs 490.0 MHz
        s_a = dict(self.sensor_a, freq=433.0)
        s_b = dict(self.sensor_b, freq=490.0)
        result = compute_pairwise_intersection(s_a, s_b, freq_tolerance_mhz=0.050)
        self.assertFalse(result.valid)
        self.assertEqual(result.status, "FREQUENCY_MISMATCH")
        self.assertIn(REASON_FREQUENCY_MISMATCH, result.reason)

    def test_14_same_event_correlation(self):
        s_a = dict(self.sensor_a, event_id="EVT-TACTICAL-999")
        s_b = dict(self.sensor_b, event_id="EVT-TACTICAL-999")
        result = compute_pairwise_intersection(s_a, s_b)
        self.assertTrue(result.valid)
        self.assertEqual(result.event_id, "EVT-TACTICAL-999")

    def test_15_backward_intersection_behind_sensor(self):
        # Both sensors point South (180° and 200°), but rays diverge away from target
        # Or sensor A points away from intersection
        s_a = dict(self.sensor_a, doa=225.0, calibrated_doa=225.0)  # Pointing South-West (away from B)
        s_b = dict(self.sensor_b, doa=315.0, calibrated_doa=315.0)
        result = compute_pairwise_intersection(s_a, s_b)
        self.assertFalse(result.valid)
        self.assertEqual(result.status, "BEHIND_SENSOR")
        self.assertIn(REASON_BEHIND_SENSOR, result.reason)

    def test_16_azimuth_wrap_around_359_to_1(self):
        # Bearings near North: 359° and 1°
        # Crossing angle should be 2.0° (< 5° threshold) -> NEAR_PARALLEL
        s_a = dict(self.sensor_a, doa=359.0, calibrated_doa=359.0)
        s_b = dict(self.sensor_b, doa=1.0, calibrated_doa=1.0)
        result = compute_pairwise_intersection(s_a, s_b, min_cross_angle_deg=5.0)
        self.assertFalse(result.valid)
        self.assertEqual(result.status, "NEAR_PARALLEL")

    def test_17_quality_aware_diagnostic_status(self):
        # Sensor A HIGH, Sensor B LOW -> pair quality DEGRADED, status DEGRADED
        s_b_low = dict(self.sensor_b, measurement_quality="LOW")
        result = compute_pairwise_intersection(self.sensor_a, s_b_low)
        self.assertTrue(result.valid)
        self.assertEqual(result.status, "DEGRADED")
        self.assertEqual(result.pair_quality, "DEGRADED")
        self.assertIsNotNone(result.reason)


class TestPairwiseConsistencyAndOutliers(unittest.TestCase):
    """Test consistency spread metric and spatial outlier detection."""

    def test_18_pairwise_consistency_good_spread(self):
        # 3 sensors producing intersections tightly clustered (< 500m spread)
        measurements = [
            {"system_id": "A", "lat": 28.4000, "lon": 77.0000, "doa": 45.0, "freq": 433.0, "measurement_quality": "HIGH"},
            {"system_id": "B", "lat": 28.4000, "lon": 77.1022, "doa": 315.0, "freq": 433.0, "measurement_quality": "HIGH"},
            {"system_id": "C", "lat": 28.3200, "lon": 77.0511, "doa": 0.0, "freq": 433.0, "measurement_quality": "HIGH"},
        ]
        evaluated_pairs, consistency = calculate_pairwise_baseline(measurements)
        valid_pairs = [p for p in evaluated_pairs if p.valid]
        self.assertGreaterEqual(len(valid_pairs), 2)
        self.assertIn(consistency.status, ["GOOD", "MODERATE"])
        self.assertIsNotNone(consistency.spread_m)
        self.assertIsNotNone(consistency.centroid_lat)
        self.assertIsNotNone(consistency.centroid_lon)

    def test_19_outlier_identification(self):
        # Create an artificial set where one pair deviates strongly from consensus
        # Valid pairs P1 and P2 are at (28.45, 77.05), P3 is 8 km away
        p1 = compute_pairwise_intersection(
            {"system_id": "A", "lat": 28.4000, "lon": 77.0000, "doa": 45.0, "measurement_quality": "HIGH"},
            {"system_id": "B", "lat": 28.4000, "lon": 77.1022, "doa": 315.0, "measurement_quality": "HIGH"},
        )
        p2 = compute_pairwise_intersection(
            {"system_id": "A", "lat": 28.4000, "lon": 77.0000, "doa": 45.0, "measurement_quality": "HIGH"},
            {"system_id": "C", "lat": 28.3200, "lon": 77.0511, "doa": 0.0, "measurement_quality": "HIGH"},
        )
        # Synthetic deviating pair
        from app.services.df_baseline_service import PairwiseIntersectionResult
        p3_outlier = PairwiseIntersectionResult(
            pair_id="B:C",
            sensor_a="B",
            sensor_b="C",
            bearing_a=315.0,
            bearing_b=0.0,
            raw_bearing_a=315.0,
            raw_bearing_b=0.0,
            intersection_lat=28.5500,  # ~11 km away from P1/P2
            intersection_lon=77.1500,
            valid=True,
            status="VALID",
            reason=None,
            quality_a="HIGH",
            quality_b="HIGH",
            pair_quality="GOOD",
            calibration_version_a=None,
            calibration_version_b=None,
            distance_a_m=12000.0,
            distance_b_m=12000.0,
        )

        consistency, evaluated = evaluate_pairwise_consistency([p1, p2, p3_outlier])
        outliers = [p for p in evaluated if p.is_outlier]
        self.assertEqual(len(outliers), 1)
        self.assertEqual(outliers[0].pair_id, "B:C")
        self.assertEqual(outliers[0].status, "OUTLIER")
        self.assertEqual(outliers[0].outlier_reason, "PAIRWISE_POSITION_DEVIATION")
        # Diagnostic preservation: outlier is NOT deleted
        self.assertEqual(len(evaluated), 3)

    def test_20_calculation_version_traceability(self):
        self.assertEqual(BASELINE_ALGORITHM_VERSION, "PAIRWISE-BASELINE-v1")

    def test_21_raw_doa_preservation(self):
        s_a = {
            "system_id": "A",
            "lat": 28.4000,
            "lon": 77.0000,
            "raw_doa": 42.123456,
            "calibrated_doa": 45.0,
            "calibration_applied": True,
            "measurement_quality": "HIGH",
        }
        s_b = {
            "system_id": "B",
            "lat": 28.4000,
            "lon": 77.1022,
            "raw_doa": 310.654321,
            "calibrated_doa": 315.0,
            "calibration_applied": True,
            "measurement_quality": "HIGH",
        }
        result = compute_pairwise_intersection(s_a, s_b)
        # Raw DOAs remain completely intact
        self.assertEqual(result.raw_bearing_a, 42.12)
        self.assertEqual(result.raw_bearing_b, 310.65)
        # Calibrated DOAs were used for computation
        self.assertEqual(result.bearing_a, 45.0)
        self.assertEqual(result.bearing_b, 315.0)


class TestTriangulationServiceIntegration(unittest.TestCase):
    """Test triangulation_service update_station and triangulate with Step 5 baseline."""

    def setUp(self):
        from app.services.triangulation_service import latest_bearings
        latest_bearings.clear()

    def test_22_triangulate_backward_compatibility_and_rich_baseline(self):
        now = datetime.now(timezone.utc).isoformat()
        update_station({
            "system_id": "DF-STATION-1",
            "lat": 28.4000,
            "lon": 77.0000,
            "DOA": 45.0,
            "raw_doa": 46.0,
            "calibrated_doa": 45.0,
            "calibration_applied": True,
            "calibration_version": "CAL-v1",
            "measurement_quality": "HIGH",
            "quality_score": 88.0,
            "freq": 433.0,
            "timestamp": now,
        })
        update_station({
            "system_id": "DF-STATION-2",
            "lat": 28.4000,
            "lon": 77.1022,
            "DOA": 315.0,
            "raw_doa": 314.0,
            "calibrated_doa": 315.0,
            "calibration_applied": True,
            "calibration_version": "CAL-v2",
            "measurement_quality": "HIGH",
            "quality_score": 85.0,
            "freq": 433.0,
            "timestamp": now,
        })

        result = triangulate()
        self.assertIsNotNone(result)
        # Step 5 Baseline fields preserved, upgraded to WEIGHTED_AOA in Step 6
        self.assertIn(result["method"], ("PAIRWISE_BASELINE", "WEIGHTED_AOA"))
        self.assertIn(result["algorithm_version"], ("PAIRWISE-BASELINE-v1", "AOA-WLS-v1"))
        self.assertIn("pairs", result)
        self.assertEqual(len(result["pairs"]), 1)
        self.assertIn("consistency", result)
        # Backward-compatible fields
        self.assertIn("centroid", result)
        self.assertIn("intersections", result)
        self.assertIn("ellipse", result)
class TestDFBaselineApiEndpoint(unittest.IsolatedAsyncioTestCase):
    """API endpoint integration test using httpx.AsyncClient."""

    async def asyncSetUp(self):
        import httpx
        from app.database import engine
        await engine.dispose()
        from app.routers.df_intelligence_router import df_read_perm, df_write_perm

        app.dependency_overrides[df_read_perm] = lambda: {"role": "OPERATOR"}
        app.dependency_overrides[df_write_perm] = lambda: {"role": "ADMIN", "sub": "admin"}
        self.transport = httpx.ASGITransport(app=app)
        self.client = httpx.AsyncClient(transport=self.transport, base_url="http://test")

    async def asyncTearDown(self):
        await self.client.aclose()
        app.dependency_overrides.clear()
        from app.database import engine
        await engine.dispose()

    async def test_23_get_baseline_intersections_api(self):
        response = await self.client.get("/df-intelligence/intersections?time_window_sec=60.0")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["method"], "PAIRWISE_BASELINE")
        self.assertEqual(data["algorithm_version"], "PAIRWISE-BASELINE-v1")
        self.assertIn("pairs", data)
        self.assertIn("consistency", data)
        self.assertIn("status", data["consistency"])


if __name__ == "__main__":
    unittest.main()

"""
DF Intelligence — Step 11: Geometry Quality Engine Unit & Integration Tests
===========================================================================
Comprehensive, rigorous test suite verifying the 14 mandatory test cases:
1. Well distributed sensors (GOOD/EXCELLENT)
2. Nearly collinear sensors (WEAK/DEGRADED)
3. Only 1 valid sensor (INSUFFICIENT)
4. Only 2 sensors with insufficient independent geometry (INSUFFICIENT/WEAK)
5. Duplicate sensor coordinates (DUPLICATE_SENSOR_POSITION)
6. Invalid coordinates (excluded with diagnostic)
7. Rejected measurement by Step 9 (excluded from geometry)
8. Down-weighted measurement (auditable participation)
9. Good geometry + poor measurements (Geometry GOOD, Meas LOW, Pos LOW)
10. Poor geometry + excellent measurements (Geometry WEAK, Pos reflects geometry)
11. Same input repeated (Deterministic identical output)
12. NaN/Infinity inputs (Controlled INVALID result, zero crash)
13. Very small sensor separation (Numerically stable)
14. Target position changes relative to sensor network (Event geometry changes)
"""

import math
import unittest

from app.services.df_geometry_service import (
    GeometryAnalyzer,
    GeometryConfig,
    GeometryResult,
    REASON_DUPLICATE_SENSOR_POSITION,
    REASON_GOOD_ANGULAR_DIVERSITY,
    REASON_GOOD_SENSOR_DISTRIBUTION,
    REASON_INSUFFICIENT_OBSERVABILITY,
    REASON_INSUFFICIENT_SENSOR_COUNT,
    REASON_INVALID_SENSOR_COORDINATES,
    REASON_LOW_ANGULAR_DIVERSITY,
    REASON_LOW_SPATIAL_DIVERSITY,
    REASON_NEAR_COLLINEAR_GEOMETRY,
    REASON_POOR_CONDITIONING,
    REASON_SINGULAR_GEOMETRY_MATRIX,
    REASON_VERY_SMALL_SENSOR_SEPARATION,
    REASON_WELL_CONDITIONED_GEOMETRY,
    analyze_df_geometry,
)
from app.services.df_aoa_service import (
    SensorInput,
    solve_robust_weighted_aoa,
)
from app.services.df_uncertainty_service import (
    PositionUncertainty,
    classify_position_quality,
)


class TestDFGeometryEngine(unittest.TestCase):
    """Test suite for Step 11 Geometry Quality Engine."""

    def setUp(self):
        self.config = GeometryConfig()
        self.analyzer = GeometryAnalyzer(config=self.config)

    # ── Test Case 1: Well Distributed Sensors ─────────────────────────────────
    def test_01_well_distributed_sensors(self):
        """
        4 sensors arranged uniformly around a central target location
        (East, North, West, South, ~2 km radius).
        Expected: GOOD or EXCELLENT geometry, well-conditioned (kappa < 10), high angular diversity.
        """
        sensors = [
            {"sensor_id": "DF-N", "lat": 12.988, "lon": 12.970, "calibrated_doa_deg": 180.0},
            {"sensor_id": "DF-E", "lat": 12.970, "lon": 12.988, "calibrated_doa_deg": 270.0},
            {"sensor_id": "DF-S", "lat": 12.952, "lon": 12.970, "calibrated_doa_deg": 0.0},
            {"sensor_id": "DF-W", "lat": 12.970, "lon": 12.952, "calibrated_doa_deg": 90.0},
        ]
        # Target at center (0, 0 in ENU)
        res = self.analyzer.analyze(sensors, target_east_m=0.0, target_north_m=0.0)

        self.assertIn(res.quality, ["GOOD", "EXCELLENT"])
        self.assertGreaterEqual(res.score, 70.0)
        self.assertEqual(res.sensor_count, 4)
        self.assertEqual(res.usable_sensor_count, 4)
        self.assertLess(res.condition_number, 10.0)
        self.assertGreater(res.angular_diversity, 0.8)
        self.assertGreater(res.spatial_diversity, 0.8)
        self.assertIn(REASON_GOOD_ANGULAR_DIVERSITY, res.diagnostics)
        self.assertIn(REASON_WELL_CONDITIONED_GEOMETRY, res.diagnostics)

    # ── Test Case 2: Nearly Collinear Sensors ─────────────────────────────────
    def test_02_nearly_collinear_sensors(self):
        """
        4 sensors along a single North-South line (East = 0).
        Expected: WEAK or DEGRADED geometry with NEAR_COLLINEAR_SENSOR_GEOMETRY diagnostic.
        """
        sensors = [
            {"sensor_id": "DF-1", "lat": 12.90, "lon": 77.50, "calibrated_doa_deg": 0.0},
            {"sensor_id": "DF-2", "lat": 12.92, "lon": 77.50, "calibrated_doa_deg": 0.0},
            {"sensor_id": "DF-3", "lat": 12.94, "lon": 77.50, "calibrated_doa_deg": 0.0},
            {"sensor_id": "DF-4", "lat": 12.96, "lon": 77.50, "calibrated_doa_deg": 0.0},
        ]
        # Target slightly off-axis
        res = self.analyzer.analyze(sensors, target_east_m=500.0, target_north_m=10000.0)

        self.assertIn(res.quality, ["WEAK", "DEGRADED"])
        self.assertLessEqual(res.score, 35.0)
        self.assertTrue(res.network_geometry.is_collinear)
        self.assertIn(REASON_NEAR_COLLINEAR_GEOMETRY, res.diagnostics)

    # ── Test Case 3: Only 1 Valid Sensor ──────────────────────────────────────
    def test_03_only_one_sensor(self):
        """
        Single sensor available.
        Expected: INSUFFICIENT geometry, score 0.0, reason INSUFFICIENT_SENSOR_COUNT.
        """
        sensors = [
            {"sensor_id": "DF-1", "lat": 12.97, "lon": 77.59, "calibrated_doa_deg": 45.0},
        ]
        res = self.analyzer.analyze(sensors)

        self.assertEqual(res.quality, "INSUFFICIENT")
        self.assertEqual(res.score, 0.0)
        self.assertEqual(res.sensor_count, 1)
        self.assertIn(REASON_INSUFFICIENT_SENSOR_COUNT, res.diagnostics)

    # ── Test Case 4: 2 Sensors with Insufficient Independent Geometry ─────────
    def test_04_two_sensors_poor_geometry(self):
        """
        2 sensors observing target with almost parallel bearings (e.g. 5° difference).
        Expected: WEAK or INSUFFICIENT geometry with POOR_CONDITIONING.
        """
        # Both sensors South of target, close together
        sensors = [
            {"sensor_id": "DF-A", "lat": 12.900, "lon": 77.500, "calibrated_doa_deg": 0.0},
            {"sensor_id": "DF-B", "lat": 12.905, "lon": 77.502, "calibrated_doa_deg": 2.0},
        ]
        # Target far North
        res = self.analyzer.analyze(sensors, target_east_m=100.0, target_north_m=10000.0)

        self.assertIn(res.quality, ["WEAK", "DEGRADED", "INSUFFICIENT"])
        self.assertLessEqual(res.score, 35.0)
        self.assertIn(REASON_LOW_ANGULAR_DIVERSITY, res.diagnostics)

    # ── Test Case 5: Duplicate Sensor Coordinates ─────────────────────────────
    def test_05_duplicate_sensor_coordinates(self):
        """
        Multiple sensor telemetry records with identical lat/lon.
        Expected: DUPLICATE_SENSOR_POSITION flagged, unique_sensor_count reflects physical count.
        """
        sensors = [
            {"sensor_id": "DF-1", "lat": 12.9716, "lon": 77.5946, "calibrated_doa_deg": 45.0},
            {"sensor_id": "DF-2", "lat": 12.9716, "lon": 77.5946, "calibrated_doa_deg": 50.0},  # Duplicate position
            {"sensor_id": "DF-3", "lat": 12.9800, "lon": 77.6000, "calibrated_doa_deg": 135.0},
        ]
        res = self.analyzer.analyze(sensors)

        self.assertEqual(res.sensor_count, 3)
        self.assertEqual(res.network_geometry.unique_sensor_count, 2)
        self.assertTrue(any(REASON_DUPLICATE_SENSOR_POSITION in d for d in res.diagnostics))

    # ── Test Case 6: Invalid Coordinates Excluded ─────────────────────────────
    def test_06_invalid_coordinates(self):
        """
        One sensor with NaN or out-of-range coordinates.
        Expected: Invalid sensor excluded, diagnostic returned, valid sensors still processed.
        """
        sensors = [
            {"sensor_id": "DF-VALID-1", "lat": 12.970, "lon": 77.590, "calibrated_doa_deg": 45.0},
            {"sensor_id": "DF-VALID-2", "lat": 12.980, "lon": 77.600, "calibrated_doa_deg": 135.0},
            {"sensor_id": "DF-INVALID", "lat": float("nan"), "lon": 77.600, "calibrated_doa_deg": 90.0},
        ]
        res = self.analyzer.analyze(sensors)

        self.assertEqual(res.sensor_count, 3)
        self.assertEqual(res.usable_sensor_count, 2)
        self.assertTrue(any(REASON_INVALID_SENSOR_COORDINATES in d for d in res.diagnostics))

    # ── Test Case 7: Rejected Measurement Excluded from Geometry ──────────────
    def test_07_rejected_measurement_excluded(self):
        """
        Sensor measurement marked REJECTED by Step 9.
        Expected: Must NOT participate in active geometry calculation.
        """
        sensors = [
            {"sensor_id": "DF-1", "lat": 12.970, "lon": 77.590, "decision": "USED", "used": True},
            {"sensor_id": "DF-2", "lat": 12.980, "lon": 77.600, "decision": "USED", "used": True},
            {"sensor_id": "DF-3", "lat": 12.960, "lon": 77.610, "decision": "REJECTED", "used": False},
        ]
        res = self.analyzer.analyze(sensors)

        self.assertEqual(res.sensor_count, 3)
        self.assertEqual(res.usable_sensor_count, 2)

    # ── Test Case 8: Down-weighted Measurement Participation ──────────────────
    def test_08_downweighted_measurement_audit(self):
        """
        Sensor measurement marked DOWN_WEIGHTED by Step 9.
        Expected: Participates in geometry, diagnostic indicates downweighted presence.
        """
        sensors = [
            {"sensor_id": "DF-1", "lat": 12.970, "lon": 77.590, "decision": "USED", "used": True},
            {"sensor_id": "DF-2", "lat": 12.980, "lon": 77.600, "decision": "USED", "used": True},
            {"sensor_id": "DF-3", "lat": 12.960, "lon": 77.610, "decision": "DOWN_WEIGHTED", "used": True},
        ]
        res = self.analyzer.analyze(sensors)

        self.assertEqual(res.usable_sensor_count, 3)
        self.assertIn("DOWN_WEIGHTED_MEASUREMENTS_PRESENT", res.diagnostics)

    # ── Test Case 9: Good Geometry + Poor Measurements ────────────────────────
    def test_09_good_geometry_poor_measurements(self):
        """
        Sensor layout is GOOD, but individual measurements have LOW quality.
        Expected: Geometry remains GOOD, Position Quality is downgraded/capped (not HIGH).
        """
        sensors = [
            {"sensor_id": "DF-N", "lat": 12.988, "lon": 12.970},
            {"sensor_id": "DF-E", "lat": 12.970, "lon": 12.988},
            {"sensor_id": "DF-S", "lat": 12.952, "lon": 12.970},
            {"sensor_id": "DF-W", "lat": 12.970, "lon": 12.952},
        ]
        geom_res = self.analyzer.analyze(sensors, target_east_m=0.0, target_north_m=0.0)
        self.assertIn(geom_res.quality, ["GOOD", "EXCELLENT"])

        # Test Position Quality integration
        uncertainty = PositionUncertainty(
            status="AVAILABLE",
            major_m=150.0,
            minor_m=120.0,
            condition_number=3.5,
        )
        pos_quality = classify_position_quality(
            uncertainty=uncertainty,
            residual_rms_deg=1.0,
            sensor_count=4,
            sensor_qualities=["LOW", "LOW", "LOW", "LOW"],  # Poor measurements!
            geometry=geom_res,
        )

        # Position quality must NOT be EXCELLENT/GOOD
        self.assertIn(pos_quality.label, ["FAIR", "POOR"])
        self.assertLessEqual(pos_quality.score, 60.0)
        self.assertTrue(any("DEGRADED_MEASUREMENTS" in r for r in pos_quality.reasons))

    # ── Test Case 10: Poor Geometry + Excellent Measurements ──────────────────
    def test_10_poor_geometry_excellent_measurements(self):
        """
        Sensors are collinear (WEAK geometry), but measurements are HIGH quality.
        Expected: Geometry is WEAK, Position Quality reflects geometry limitation (cannot be EXCELLENT).
        """
        sensors = [
            {"sensor_id": "DF-1", "lat": 12.90, "lon": 77.50},
            {"sensor_id": "DF-2", "lat": 12.92, "lon": 77.50},
            {"sensor_id": "DF-3", "lat": 12.94, "lon": 77.50},
        ]
        geom_res = self.analyzer.analyze(sensors, target_east_m=100.0, target_north_m=5000.0)
        self.assertIn(geom_res.quality, ["WEAK", "DEGRADED"])

        uncertainty = PositionUncertainty(
            status="AVAILABLE",
            major_m=200.0,
            minor_m=50.0,
            condition_number=180.0,
        )
        pos_quality = classify_position_quality(
            uncertainty=uncertainty,
            residual_rms_deg=0.5,
            sensor_count=3,
            sensor_qualities=["HIGH", "HIGH", "HIGH"],  # Excellent measurements
            geometry=geom_res,
        )

        self.assertIn(pos_quality.label, ["FAIR", "POOR"])
        self.assertLessEqual(pos_quality.score, 60.0)
        self.assertTrue(any("WEAK_SENSOR_GEOMETRY" in r for r in pos_quality.reasons))

    # ── Test Case 11: Determinism ─────────────────────────────────────────────
    def test_11_determinism(self):
        """
        Same inputs evaluated repeatedly.
        Expected: Exact identical scores, condition numbers, and diagnostics.
        """
        sensors = [
            {"sensor_id": "DF-1", "lat": 12.970, "lon": 77.590, "calibrated_doa_deg": 30.0},
            {"sensor_id": "DF-2", "lat": 12.980, "lon": 77.600, "calibrated_doa_deg": 120.0},
            {"sensor_id": "DF-3", "lat": 12.960, "lon": 77.610, "calibrated_doa_deg": 240.0},
        ]
        res1 = self.analyzer.analyze(sensors, target_east_m=1000.0, target_north_m=1000.0)
        res2 = self.analyzer.analyze(sensors, target_east_m=1000.0, target_north_m=1000.0)

        self.assertEqual(res1.score, res2.score)
        self.assertEqual(res1.quality, res2.quality)
        self.assertEqual(res1.condition_number, res2.condition_number)
        self.assertEqual(res1.diagnostics, res2.diagnostics)

    # ── Test Case 12: NaN / Infinity Inputs ────────────────────────────────────
    def test_12_nan_infinity_inputs(self):
        """
        Extreme or invalid floating point inputs.
        Expected: Handled safely, returns controlled INVALID result without crashing.
        """
        sensors = [
            {"sensor_id": "DF-1", "lat": float("nan"), "lon": float("inf")},
        ]
        res = self.analyzer.analyze(sensors)

        self.assertIn(res.quality, ["INVALID", "INSUFFICIENT"])
        self.assertEqual(res.score, 0.0)
        self.assertFalse(math.isnan(res.score))

    # ── Test Case 13: Very Small Sensor Separation ────────────────────────────
    def test_13_very_small_sensor_separation(self):
        """
        Sensors separated by only 2 meters.
        Expected: Flagged with VERY_SMALL_SENSOR_SEPARATION / DUPLICATE, stable result.
        """
        sensors = [
            {"sensor_id": "DF-A", "lat": 12.970000, "lon": 77.590000},
            {"sensor_id": "DF-B", "lat": 12.970018, "lon": 77.590000},  # ~2 meters North
        ]
        res = self.analyzer.analyze(sensors)

        self.assertIn(res.quality, ["WEAK", "DEGRADED", "INSUFFICIENT"])
        self.assertTrue(
            any(REASON_VERY_SMALL_SENSOR_SEPARATION in d or REASON_DUPLICATE_SENSOR_POSITION in d for d in res.diagnostics)
        )

    # ── Test Case 14: Target Position Changes Relative to Network ─────────────
    def test_14_target_position_variation(self):
        """
        Target moves from inside the sensor network (good conditioning)
        to far away along a sensor baseline (poor conditioning).
        Expected: Localization geometry condition number increases and score degrades.
        """
        sensors = [
            {"sensor_id": "DF-1", "lat": 12.970, "lon": 77.580},
            {"sensor_id": "DF-2", "lat": 12.970, "lon": 77.600},
            {"sensor_id": "DF-3", "lat": 12.990, "lon": 77.590},
        ]
        # Target inside network
        res_inside = self.analyzer.analyze(sensors, target_east_m=0.0, target_north_m=500.0)

        # Target 50 km away on East baseline extension
        res_distant = self.analyzer.analyze(sensors, target_east_m=50000.0, target_north_m=0.0)

        self.assertLess(res_inside.condition_number, res_distant.condition_number)
        self.assertGreater(res_inside.score, res_distant.score)


if __name__ == "__main__":
    unittest.main()

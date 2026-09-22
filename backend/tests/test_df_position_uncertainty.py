"""
Step 10: Position Uncertainty Calculation & Quality Estimation Test Suite
==========================================================================
Validates mathematical rigor, numerical stability, True North azimuth convention,
confidence scaling monotonicity, and composite quality classification across 12 scenarios.
"""

import math
import unittest

from app.services.df_uncertainty_service import (
    DEFAULT_CONFIDENCE_LEVEL,
    PositionQuality,
    PositionUncertainty,
    calculate_position_uncertainty,
    classify_position_quality,
    compute_confidence_multiplier,
    generate_wgs84_ellipse_polygon,
)
from app.services.df_aoa_service import (
    SensorInput,
    solve_robust_weighted_aoa,
    solve_weighted_aoa,
)
from app.services.df_coordinate_service import create_reference_origin, enu_to_wgs84


class TestDFPositionUncertainty(unittest.TestCase):

    def setUp(self):
        self.center_lat = 12.9716
        self.center_lon = 77.5946
        self.origin = create_reference_origin(self.center_lat, self.center_lon, 0.0)

    # 1. Perfect Symmetric Geometry
    def test_perfect_geometry(self):
        """
        4 sensors placed symmetrically (North, South, East, West) at 5 km distance.
        Covariance matrix must be positive-definite, condition number close to 1.0,
        and major/minor axes nearly equal (isotropic uncertainty).
        """
        r = 5000.0  # meters
        sensors = [
            {"sensor_east_m": 0.0, "sensor_north_m": r, "doa_std_deg": 1.0, "effective_weight": 1.0 / math.radians(1.0)**2},
            {"sensor_east_m": 0.0, "sensor_north_m": -r, "doa_std_deg": 1.0, "effective_weight": 1.0 / math.radians(1.0)**2},
            {"sensor_east_m": r, "sensor_north_m": 0.0, "doa_std_deg": 1.0, "effective_weight": 1.0 / math.radians(1.0)**2},
            {"sensor_east_m": -r, "sensor_north_m": 0.0, "doa_std_deg": 1.0, "effective_weight": 1.0 / math.radians(1.0)**2},
        ]
        res = calculate_position_uncertainty(sensors, est_east_m=0.0, est_north_m=0.0)

        self.assertEqual(res.status, "AVAILABLE")
        self.assertGreater(res.major_m, 0.0)
        self.assertGreater(res.minor_m, 0.0)
        self.assertGreaterEqual(res.major_m, res.minor_m)
        # Symmetrical geometry -> kappa very close to 1.0
        self.assertAlmostEqual(res.condition_number, 1.0, delta=0.1)
        self.assertAlmostEqual(res.major_m, res.minor_m, delta=5.0)

    # 2. Noise Scaling
    def test_noise_scaling(self):
        """
        Doubling DOA standard deviation (from 1.0° to 2.0°) should quadruple covariance
        and double the semi-major / semi-minor axis lengths.
        """
        sensors_base = [
            {"sensor_east_m": -3000.0, "sensor_north_m": -3000.0, "doa_std_deg": 1.0},
            {"sensor_east_m": 3000.0, "sensor_north_m": -3000.0, "doa_std_deg": 1.0},
            {"sensor_east_m": 0.0, "sensor_north_m": 4000.0, "doa_std_deg": 1.0},
        ]
        sensors_double = [
            {"sensor_east_m": -3000.0, "sensor_north_m": -3000.0, "doa_std_deg": 2.0},
            {"sensor_east_m": 3000.0, "sensor_north_m": -3000.0, "doa_std_deg": 2.0},
            {"sensor_east_m": 0.0, "sensor_north_m": 4000.0, "doa_std_deg": 2.0},
        ]
        res_base = calculate_position_uncertainty(sensors_base, est_east_m=0.0, est_north_m=0.0)
        res_double = calculate_position_uncertainty(sensors_double, est_east_m=0.0, est_north_m=0.0)

        self.assertAlmostEqual(res_double.major_m / res_base.major_m, 2.0, delta=0.05)
        self.assertAlmostEqual(res_double.minor_m / res_base.minor_m, 2.0, delta=0.05)

    # 3. Weight Effect
    def test_weight_effect(self):
        """
        A high-precision sensor (0.5°) contributes significantly higher information
        and reduces uncertainty compared to when that sensor is degraded (5.0°).
        """
        sensors_sharp = [
            {"sensor_east_m": -2000.0, "sensor_north_m": 0.0, "doa_std_deg": 0.5},
            {"sensor_east_m": 2000.0, "sensor_north_m": 0.0, "doa_std_deg": 1.5},
            {"sensor_east_m": 0.0, "sensor_north_m": 3000.0, "doa_std_deg": 1.5},
        ]
        sensors_blunt = [
            {"sensor_east_m": -2000.0, "sensor_north_m": 0.0, "doa_std_deg": 5.0},
            {"sensor_east_m": 2000.0, "sensor_north_m": 0.0, "doa_std_deg": 1.5},
            {"sensor_east_m": 0.0, "sensor_north_m": 3000.0, "doa_std_deg": 1.5},
        ]
        res_sharp = calculate_position_uncertainty(sensors_sharp, est_east_m=0.0, est_north_m=1000.0)
        res_blunt = calculate_position_uncertainty(sensors_blunt, est_east_m=0.0, est_north_m=1000.0)

        self.assertLess(res_sharp.major_m, res_blunt.major_m)
        self.assertLess(res_sharp.cep50_m, res_blunt.cep50_m)

    # 4. Collinear Geometry
    def test_collinear_geometry(self):
        """
        Collinear sensor deployment along North-South axis with target at (1500, 6000).
        Results in degraded condition number kappa > 50, elongated error ellipse,
        and POOR or FAIR quality classification.
        """
        sensors = [
            {"sensor_east_m": 0.0, "sensor_north_m": -3000.0, "doa_std_deg": 1.5},
            {"sensor_east_m": 0.0, "sensor_north_m": 0.0, "doa_std_deg": 1.5},
            {"sensor_east_m": 0.0, "sensor_north_m": 3000.0, "doa_std_deg": 1.5},
        ]
        res = calculate_position_uncertainty(sensors, est_east_m=1500.0, est_north_m=6000.0)
        quality = classify_position_quality(res, residual_rms_deg=0.5, sensor_count=3)

        self.assertGreater(res.condition_number, 50.0)
        self.assertIn(quality.label, ("POOR", "FAIR"))
        self.assertTrue(any("GEOMETRY" in r for r in quality.reasons))

    # 5. Cluster Rotation Invariance
    def test_cluster_rotation_invariance(self):
        """
        Rotating the sensor array and target by 90° clockwise should rotate
        the major axis orientation azimuth by 90° (mod 180°).
        """
        # Baseline: East-West baseline with target to North
        s1 = {"sensor_east_m": -3000.0, "sensor_north_m": 0.0, "doa_std_deg": 1.0}
        s2 = {"sensor_east_m": 3000.0, "sensor_north_m": 0.0, "doa_std_deg": 1.0}
        s3 = {"sensor_east_m": 0.0, "sensor_north_m": -1000.0, "doa_std_deg": 1.0}
        res1 = calculate_position_uncertainty([s1, s2, s3], est_east_m=0.0, est_north_m=5000.0)

        # Rotated 90°: North-South baseline with target to East
        # (x, y) -> (y, -x) or clockwise 90: E_new = N_old, N_new = -E_old
        s1_rot = {"sensor_east_m": 0.0, "sensor_north_m": 3000.0, "doa_std_deg": 1.0}
        s2_rot = {"sensor_east_m": 0.0, "sensor_north_m": -3000.0, "doa_std_deg": 1.0}
        s3_rot = {"sensor_east_m": -1000.0, "sensor_north_m": 0.0, "doa_std_deg": 1.0}
        res2 = calculate_position_uncertainty([s1_rot, s2_rot, s3_rot], est_east_m=5000.0, est_north_m=0.0)

        # Axis lengths should be identical under rigid rotation
        self.assertAlmostEqual(res1.major_m, res2.major_m, delta=20.0)
        self.assertAlmostEqual(res1.minor_m, res2.minor_m, delta=20.0)

        # Orientation difference should be 90° (mod 180°)
        angle_diff = abs(res1.orientation_deg - res2.orientation_deg) % 180.0
        self.assertTrue(abs(angle_diff - 90.0) < 5.0 or abs(angle_diff - 90.0) > 175.0)

    # 6. Wrap-around Handling (359° <-> 1°)
    def test_wrap_around(self):
        """
        Sensors taking bearings near 0° / 360° boundary are solved continuously
        without discontinuous jumps in the uncertainty or residual metrics.
        """
        sensors = [
            {"sensor_east_m": -2000.0, "sensor_north_m": 0.0, "doa_std_deg": 1.0},
            {"sensor_east_m": 2000.0, "sensor_north_m": 0.0, "doa_std_deg": 1.0},
        ]
        # Target directly North (predicted azimuth 0° / 360°)
        res_north = calculate_position_uncertainty(sensors, est_east_m=0.0, est_north_m=4000.0)
        self.assertEqual(res_north.status, "AVAILABLE")
        self.assertFalse(math.isnan(res_north.major_m))
        self.assertFalse(math.isnan(res_north.minor_m))

    # 7. Outlier Robustness
    def test_outlier_robustness(self):
        """
        An outlier flagged as 'REJECTED' or 'EXCLUDED' is ignored by calculate_position_uncertainty.
        Downweighted sensor has appropriately reduced influence on Fisher Information.
        """
        sensors = [
            {"sensor_east_m": -2000.0, "sensor_north_m": 0.0, "effective_weight": 100.0, "decision": "USED"},
            {"sensor_east_m": 2000.0, "sensor_north_m": 0.0, "effective_weight": 100.0, "decision": "USED"},
            {"sensor_east_m": 0.0, "sensor_north_m": 3000.0, "effective_weight": 100.0, "decision": "REJECTED", "used": False},
        ]
        res = calculate_position_uncertainty(sensors, est_east_m=0.0, est_north_m=1000.0)
        # Should only evaluate the 2 USED sensors
        self.assertEqual(res.status, "AVAILABLE")

    # 8. Singular Matrix / Degenerate Aperture
    def test_singular_matrix(self):
        """
        Sensors with identical positions or lacking 2D angular observability must
        return status = 'UNAVAILABLE' with explicit reason. NEVER return fake zero uncertainty.
        """
        # Single sensor or identical positions
        sensors = [
            {"sensor_east_m": 100.0, "sensor_north_m": 200.0, "doa_std_deg": 1.0},
        ]
        res = calculate_position_uncertainty(sensors, est_east_m=500.0, est_north_m=500.0)
        self.assertEqual(res.status, "UNAVAILABLE")
        self.assertIn("Insufficient usable sensors", res.status_reason)

        # 2 coincident sensors
        sensors_coincident = [
            {"sensor_east_m": 100.0, "sensor_north_m": 200.0, "doa_std_deg": 1.0},
            {"sensor_east_m": 100.0, "sensor_north_m": 200.0, "doa_std_deg": 1.0},
        ]
        res_coincident = calculate_position_uncertainty(sensors_coincident, est_east_m=500.0, est_north_m=500.0)
        self.assertEqual(res_coincident.status, "UNAVAILABLE")

    # 9. Invalid DOA STD Guards
    def test_invalid_doa_std_guards(self):
        """
        Gracefully handles doa_std <= 0, None, or NaN by applying default fallback (1.5°).
        Does not crash with ZeroDivisionError.
        """
        sensors = [
            {"sensor_east_m": -2000.0, "sensor_north_m": 0.0, "doa_std_deg": 0.0},  # invalid
            {"sensor_east_m": 2000.0, "sensor_north_m": 0.0, "doa_std_deg": None}, # missing
            {"sensor_east_m": 0.0, "sensor_north_m": 3000.0, "doa_std_deg": float("nan")}, # NaN
        ]
        res = calculate_position_uncertainty(sensors, est_east_m=0.0, est_north_m=1000.0)
        self.assertEqual(res.status, "AVAILABLE")
        self.assertGreater(res.major_m, 0.0)

    # 10. Confidence Level Scaling Monotonicity
    def test_confidence_level_scaling_monotonicity(self):
        """
        Error ellipse scaling factor k_p must scale strictly monotonically with confidence level p:
          p = 0.68 (1.5096) < p = 0.90 (2.1460) < p = 0.95 (2.4477) < p = 0.99 (3.0349)
        """
        p_levels = [0.68, 0.90, 0.95, 0.99]
        multipliers = [compute_confidence_multiplier(p) for p in p_levels]

        # Verify mathematical closed-form values
        self.assertAlmostEqual(multipliers[0], 1.5096, delta=0.01)
        self.assertAlmostEqual(multipliers[1], 2.1460, delta=0.01)
        self.assertAlmostEqual(multipliers[2], 2.4477, delta=0.01)
        self.assertAlmostEqual(multipliers[3], 3.0349, delta=0.01)

        # Monotonicity test on uncertainty results
        sensors = [
            {"sensor_east_m": -3000.0, "sensor_north_m": -3000.0, "doa_std_deg": 1.0},
            {"sensor_east_m": 3000.0, "sensor_north_m": -3000.0, "doa_std_deg": 1.0},
            {"sensor_east_m": 0.0, "sensor_north_m": 4000.0, "doa_std_deg": 1.0},
        ]
        prev_major = 0.0
        for p in p_levels:
            res = calculate_position_uncertainty(sensors, est_east_m=0.0, est_north_m=0.0, confidence_level=p)
            self.assertGreater(res.major_m, prev_major)
            prev_major = res.major_m

    # 11. WGS84 Polygon Round-Trip & Closure
    def test_wgs84_polygon_round_trip(self):
        """
        generate_wgs84_ellipse_polygon generates a closed sequence of coordinates
        centered around (lat, lon) with vertices closing on the first point.
        """
        poly = generate_wgs84_ellipse_polygon(
            center_lat=self.center_lat,
            center_lon=self.center_lon,
            major_m=500.0,
            minor_m=200.0,
            orientation_deg=45.0,
            origin=self.origin,
            num_points=32,
        )
        # Closed polygon has num_points + 1 points
        self.assertEqual(len(poly), 33)
        # First point equals last point
        self.assertEqual(poly[0], poly[-1])

        # All points should be within ~600m of center
        for lat, lon in poly:
            d_lat = abs(lat - self.center_lat)
            d_lon = abs(lon - self.center_lon)
            self.assertLess(d_lat, 0.01)
            self.assertLess(d_lon, 0.01)

    # 12. Cardinal Orientation True North Convention
    def test_cardinal_orientation_true_north(self):
        """
        Orientation angle must follow True North azimuth convention [0, 180) clockwise from North:
          0°  = North-South
          90° = East-West
          45° = North-East
        """
        # East-West baseline observing target far to North -> target position uncertain in North direction (0°)
        # sensors at (-2000, 0) and (+2000, 0) looking at target at (0, 10000)
        s_ew = [
            {"sensor_east_m": -2000.0, "sensor_north_m": 0.0, "doa_std_deg": 1.0},
            {"sensor_east_m": 2000.0, "sensor_north_m": 0.0, "doa_std_deg": 1.0},
        ]
        res_ns = calculate_position_uncertainty(s_ew, est_east_m=0.0, est_north_m=10000.0)
        # Major uncertainty axis should be aligned North-South (azimuth near 0° or 180° -> 0°)
        self.assertTrue(res_ns.orientation_deg < 15.0 or res_ns.orientation_deg > 165.0)

        # North-South baseline observing target far to East -> target position uncertain in East direction (90°)
        s_ns = [
            {"sensor_east_m": 0.0, "sensor_north_m": -2000.0, "doa_std_deg": 1.0},
            {"sensor_east_m": 0.0, "sensor_north_m": 2000.0, "doa_std_deg": 1.0},
        ]
        res_ew = calculate_position_uncertainty(s_ns, est_east_m=10000.0, est_north_m=0.0)
        # Major uncertainty axis should be aligned East-West (azimuth near 90°)
        self.assertAlmostEqual(res_ew.orientation_deg, 90.0, delta=15.0)


if __name__ == "__main__":
    unittest.main()

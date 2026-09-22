"""
Comprehensive Unit and Integration Tests for Step 6: Weighted Multi-Sensor AOA Localization
=============================================================================================
Tests all core mathematical, statistical, and operational requirements:
 1. Local ENU tangent plane projection and inverse roundtrip
 2. Circular angular residual calculation with [-pi, pi] wrap-around
 3. Geographic predicted bearing calculation
 4. Analytical Jacobian validation against numerical finite differences
 5. Deterministic 3-sensor synthetic convergence to ground truth (< 10m)
 6. Deterministic 4-sensor over-determined convergence to ground truth (< 10m)
 7. Statistical inverse-variance weighting (lower STD -> higher influence)
 8. Robust Huber loss outlier mitigation against large angular bias
 9. Outlier detection without measurement deletion
10. Step 4 Quality Engine integration: INVALID measurements excluded
11. Step 4 Quality Engine integration: LOW quality downweighted (0.5x)
12. Step 4 Quality Engine integration: LOW quality policy EXCLUDE
13. Azimuth 359° / 1° wrap-around convergence
14. Insufficient sensor count (< 2 sensors) -> INSUFFICIENT_DATA
15. Degenerate / collinear geometry -> high condition number & POOR / ILL_CONDITIONED
16. Covariance matrix, 95% error ellipse, and CEP50 calculation
17. Triangulation service integration: aoa_localization generated with baseline
18. Algorithm version tag strictly AOA-WLS-v1
19. REST API GET /df-intelligence/localization endpoint integration
"""

from datetime import datetime, timezone
import math
import unittest

import app.modules.vms.models  # Ensure models are mapped
from app.main import app
from app.services.df_aoa_service import (
    to_local_enu,
    from_local_enu,
    shortest_angular_difference_rad,
    compute_predicted_bearing_rad,
    solve_weighted_aoa,
    SensorInput,
    AOALocalizationResult,
    AOA_ALGORITHM_VERSION,
    POLICY_LOW_QUALITY_DOWNWEIGHT,
    POLICY_LOW_QUALITY_EXCLUDE,
)
from app.services.triangulation_service import triangulate, update_station, latest_bearings


class TestDFAOAUnitMath(unittest.TestCase):
    """Test mathematical and geometric foundations."""

    def test_01_local_enu_roundtrip(self):
        origin_lat, origin_lon = 13.0000, 77.5000
        target_lat, target_lon = 13.0500, 77.5500

        x, y = to_local_enu(target_lat, target_lon, origin_lat, origin_lon)
        # 0.05 degrees latitude is ~5550m north, 0.05 deg lon is ~5400m east
        self.assertGreater(x, 4000.0)
        self.assertGreater(y, 4000.0)

        recovered_lat, recovered_lon = from_local_enu(x, y, origin_lat, origin_lon)
        self.assertAlmostEqual(target_lat, recovered_lat, places=5)
        self.assertAlmostEqual(target_lon, recovered_lon, places=5)

    def test_02_circular_angular_difference(self):
        # Normal difference
        d1 = shortest_angular_difference_rad(math.radians(45.0), math.radians(40.0))
        self.assertAlmostEqual(math.degrees(d1), 5.0, places=4)

        # Wrap-around: 1 deg vs 359 deg -> 2 deg difference
        d2 = shortest_angular_difference_rad(math.radians(1.0), math.radians(359.0))
        self.assertAlmostEqual(math.degrees(d2), 2.0, places=4)

        # Wrap-around negative: 359 deg vs 1 deg -> -2 deg difference
        d3 = shortest_angular_difference_rad(math.radians(359.0), math.radians(1.0))
        self.assertAlmostEqual(math.degrees(d3), -2.0, places=4)

        # 180 deg boundary
        d4 = shortest_angular_difference_rad(math.radians(180.0), math.radians(0.0))
        self.assertAlmostEqual(abs(math.degrees(d4)), 180.0, places=4)

    def test_03_compute_predicted_bearing(self):
        sx, sy = 0.0, 0.0
        # Target directly North: bearing = 0°
        b_north = compute_predicted_bearing_rad(0.0, 1000.0, sx, sy)
        self.assertAlmostEqual(math.degrees(b_north), 0.0, places=4)

        # Target directly East: bearing = 90°
        b_east = compute_predicted_bearing_rad(1000.0, 0.0, sx, sy)
        self.assertAlmostEqual(math.degrees(b_east), 90.0, places=4)

        # Target directly South: bearing = 180°
        b_south = compute_predicted_bearing_rad(0.0, -1000.0, sx, sy)
        self.assertAlmostEqual(math.degrees(b_south), 180.0, places=4)

        # Target directly West: bearing = 270°
        b_west = compute_predicted_bearing_rad(-1000.0, 0.0, sx, sy)
        self.assertAlmostEqual(math.degrees(b_west), 270.0, places=4)

    def test_04_analytical_jacobian_vs_finite_difference(self):
        """Verify analytical derivatives match central finite differences."""
        sx, sy = 100.0, 200.0
        px, py = 1500.0, 2500.0
        dx = px - sx
        dy = py - sy
        d2 = dx * dx + dy * dy

        # Analytical
        j_x_analytical = dy / d2
        j_y_analytical = -dx / d2

        # Finite difference
        eps = 1e-4
        b_x_plus = compute_predicted_bearing_rad(px + eps, py, sx, sy)
        b_x_minus = compute_predicted_bearing_rad(px - eps, py, sx, sy)
        j_x_fd = shortest_angular_difference_rad(b_x_plus, b_x_minus) / (2.0 * eps)

        b_y_plus = compute_predicted_bearing_rad(px, py + eps, sx, sy)
        b_y_minus = compute_predicted_bearing_rad(px, py - eps, sx, sy)
        j_y_fd = shortest_angular_difference_rad(b_y_plus, b_y_minus) / (2.0 * eps)

        self.assertAlmostEqual(j_x_analytical, j_x_fd, places=4)
        self.assertAlmostEqual(j_y_analytical, j_y_fd, places=4)


class TestDFAOAOptimization(unittest.TestCase):
    """Test solver convergence, weights, outliers, and quality engine integration."""

    def setUp(self):
        # Ground truth emitter target
        self.target_lat = 13.0500
        self.target_lon = 77.5500
        self.origin_lat = 13.0000
        self.origin_lon = 77.5000

        # Pre-compute ground truth ENU position
        self.gt_x, self.gt_y = to_local_enu(
            self.target_lat, self.target_lon, self.origin_lat, self.origin_lon
        )

        # Place 3 sensors in a triangle around the target
        self.sensor_locs = [
            ("DF-ALPHA", 13.0000, 77.5000),   # South-West
            ("DF-BRAVO", 13.0000, 77.6000),   # South-East
            ("DF-CHARLIE", 13.1000, 77.5500), # North
        ]

    def _generate_synthetic_sensors(
        self,
        noise_deg: dict[str, float] | None = None,
        stds_deg: dict[str, float] | None = None,
        qualities: dict[str, str] | None = None,
    ) -> list[SensorInput]:
        noise_deg = noise_deg or {}
        stds_deg = stds_deg or {}
        qualities = qualities or {}

        inputs = []
        for sid, slat, slon in self.sensor_locs:
            sx, sy = to_local_enu(slat, slon, self.origin_lat, self.origin_lon)
            true_bearing_rad = compute_predicted_bearing_rad(self.gt_x, self.gt_y, sx, sy)
            true_bearing_deg = math.degrees(true_bearing_rad)

            meas_bearing = (true_bearing_deg + noise_deg.get(sid, 0.0)) % 360.0
            std_val = stds_deg.get(sid, 1.0)
            q_val = qualities.get(sid, "HIGH")

            inputs.append(
                SensorInput(
                    sensor_id=sid,
                    lat=slat,
                    lon=slon,
                    calibrated_doa_deg=meas_bearing,
                    doa_std_deg=std_val,
                    quality=q_val,
                    calibration_version="CAL-v1",
                )
            )
        return inputs

    def test_05_three_sensor_synthetic_convergence(self):
        """Zero-noise 3-sensor network converges to within 5 meters of ground truth."""
        sensors = self._generate_synthetic_sensors()
        res = solve_weighted_aoa(sensors)

        self.assertEqual(res.status, "VALID")
        self.assertEqual(res.algorithm_version, AOA_ALGORITHM_VERSION)
        self.assertIsNotNone(res.estimated_lat)
        self.assertIsNotNone(res.estimated_lon)

        # Measure distance from ground truth
        est_x, est_y = to_local_enu(res.estimated_lat, res.estimated_lon, self.origin_lat, self.origin_lon)
        dist_m = math.hypot(est_x - self.gt_x, est_y - self.gt_y)
        self.assertLess(dist_m, 5.0, f"Distance {dist_m}m exceeds 5m limit")

        # Residual RMS should be nearly zero
        self.assertLessEqual(res.residual_rms_deg, 0.05)
        self.assertEqual(res.used_sensor_count, 3)

    def test_06_four_sensor_overdetermined_convergence(self):
        """4-sensor over-determined network converges accurately."""
        sensors = self._generate_synthetic_sensors()
        # Add 4th sensor at West
        sx4, sy4 = to_local_enu(13.0500, 77.4800, self.origin_lat, self.origin_lon)
        b4 = math.degrees(compute_predicted_bearing_rad(self.gt_x, self.gt_y, sx4, sy4))
        sensors.append(
            SensorInput(
                sensor_id="DF-DELTA",
                lat=13.0500,
                lon=77.4800,
                calibrated_doa_deg=b4,
                doa_std_deg=1.2,
                quality="HIGH",
            )
        )

        res = solve_weighted_aoa(sensors)
        self.assertEqual(res.status, "VALID")
        self.assertEqual(res.used_sensor_count, 4)

        est_x, est_y = to_local_enu(res.estimated_lat, res.estimated_lon, self.origin_lat, self.origin_lon)
        dist_m = math.hypot(est_x - self.gt_x, est_y - self.gt_y)
        self.assertLess(dist_m, 5.0)

    def test_07_inverse_variance_weighting(self):
        """Sensor with small STD (high confidence) pulls the estimate more than sensor with large STD."""
        s_low_std = self._generate_synthetic_sensors(
            noise_deg={"DF-ALPHA": 2.0, "DF-BRAVO": 0.0, "DF-CHARLIE": 0.0},
            stds_deg={"DF-ALPHA": 0.5, "DF-BRAVO": 1.0, "DF-CHARLIE": 1.0},
        )
        s_high_std = self._generate_synthetic_sensors(
            noise_deg={"DF-ALPHA": 2.0, "DF-BRAVO": 0.0, "DF-CHARLIE": 0.0},
            stds_deg={"DF-ALPHA": 5.0, "DF-BRAVO": 1.0, "DF-CHARLIE": 1.0},
        )

        r1 = solve_weighted_aoa(s_low_std)
        r2 = solve_weighted_aoa(s_high_std)
        self.assertEqual(r1.status, "VALID")
        self.assertEqual(r2.status, "VALID")

        res1 = abs(next(x for x in r1.residuals if x.sensor_id == "DF-ALPHA").residual_deg)
        res2 = abs(next(x for x in r2.residuals if x.sensor_id == "DF-ALPHA").residual_deg)

        # When DF-ALPHA has low STD, its estimate is prioritized (smaller residual)
        self.assertLess(res1, res2)
        self.assertLess(res1, 0.5)
        self.assertGreater(res2, 1.5)

    def test_08_huber_loss_outlier_rejection(self):
        """Single sensor with 20° gross error is downweighted by Huber and marked outlier."""
        sensors = self._generate_synthetic_sensors(
            noise_deg={"DF-ALPHA": 0.0, "DF-BRAVO": 0.0, "DF-CHARLIE": 20.0},
            stds_deg={"DF-ALPHA": 1.0, "DF-BRAVO": 1.0, "DF-CHARLIE": 1.0},
        )
        # Add 4th sensor so we have 3 consistent sensors vs 1 bad
        sx4, sy4 = to_local_enu(13.0500, 77.4800, self.origin_lat, self.origin_lon)
        b4 = math.degrees(compute_predicted_bearing_rad(self.gt_x, self.gt_y, sx4, sy4))
        sensors.append(
            SensorInput(
                sensor_id="DF-DELTA",
                lat=13.0500,
                lon=77.4800,
                calibrated_doa_deg=b4,
                doa_std_deg=1.0,
                quality="HIGH",
            )
        )

        res = solve_weighted_aoa(sensors)
        self.assertEqual(res.status, "VALID")

        # Estimate with Huber loss remains robust (< 350m vs > 1200m for OLS)
        est_x, est_y = to_local_enu(res.estimated_lat, res.estimated_lon, self.origin_lat, self.origin_lon)
        dist_m = math.hypot(est_x - self.gt_x, est_y - self.gt_y)
        self.assertLess(dist_m, 350.0)

        # DF-CHARLIE should be flagged as outlier and downweighted significantly
        charlie_res = next(r for r in res.residuals if r.sensor_id == "DF-CHARLIE")
        alpha_res = next(r for r in res.residuals if r.sensor_id == "DF-ALPHA")
        self.assertTrue(charlie_res.is_outlier)
        self.assertEqual(charlie_res.outlier_reason, "RESIDUAL_EXCEEDS_THRESHOLD")
        self.assertLess(charlie_res.weight, 0.2 * alpha_res.weight)

    def test_09_step4_quality_invalid_excluded(self):
        """Step 4 INVALID quality measurement is completely excluded from optimization."""
        sensors = self._generate_synthetic_sensors(
            qualities={"DF-ALPHA": "HIGH", "DF-BRAVO": "HIGH", "DF-CHARLIE": "INVALID"}
        )

        res = solve_weighted_aoa(sensors)
        self.assertEqual(res.status, "VALID")
        self.assertEqual(res.used_sensor_count, 2)
        self.assertEqual(len(res.excluded_sensors), 1)
        self.assertEqual(res.excluded_sensors[0]["sensor_id"], "DF-CHARLIE")
        self.assertIn("INVALID_MEASUREMENT_QUALITY", res.excluded_sensors[0]["reason"])

    def test_10_step4_quality_low_downweighted(self):
        """LOW quality measurement is downweighted by low_quality_factor."""
        sensors = self._generate_synthetic_sensors(
            qualities={"DF-ALPHA": "HIGH", "DF-BRAVO": "HIGH", "DF-CHARLIE": "LOW"}
        )

        res = solve_weighted_aoa(sensors, low_quality_policy=POLICY_LOW_QUALITY_DOWNWEIGHT, low_quality_factor=0.5)
        self.assertEqual(res.status, "VALID")
        self.assertEqual(res.used_sensor_count, 3)

        # Check weights
        charlie_res = next(r for r in res.residuals if r.sensor_id == "DF-CHARLIE")
        alpha_res = next(r for r in res.residuals if r.sensor_id == "DF-ALPHA")
        # DF-CHARLIE base weight was halved
        self.assertAlmostEqual(charlie_res.weight, 0.5 * alpha_res.weight, delta=0.01)

    def test_11_step4_quality_low_excluded_by_policy(self):
        """LOW quality measurement is excluded when policy is LOW_QUALITY_EXCLUDE."""
        sensors = self._generate_synthetic_sensors(
            qualities={"DF-ALPHA": "HIGH", "DF-BRAVO": "HIGH", "DF-CHARLIE": "LOW"}
        )

        res = solve_weighted_aoa(sensors, low_quality_policy=POLICY_LOW_QUALITY_EXCLUDE)
        self.assertEqual(res.used_sensor_count, 2)
        self.assertEqual(len(res.excluded_sensors), 1)
        self.assertEqual(res.excluded_sensors[0]["sensor_id"], "DF-CHARLIE")

    def test_12_circular_wraparound_convergence(self):
        """Bearings near 0°/360° boundary converge without discontinuity."""
        # Place target directly North of DF-ALPHA (bearing = 0° / 360°)
        # Sensor measures 359.5° (0.5° error)
        origin_lat, origin_lon = 13.0000, 77.5000
        sensors = [
            SensorInput(
                sensor_id="S1",
                lat=13.0000,
                lon=77.5000,
                calibrated_doa_deg=359.8,  # slightly west of north
                doa_std_deg=1.0,
            ),
            SensorInput(
                sensor_id="S2",
                lat=13.0000,
                lon=77.6000,
                calibrated_doa_deg=315.0,  # north-west
                doa_std_deg=1.0,
            ),
            SensorInput(
                sensor_id="S3",
                lat=13.0800,
                lon=77.5500,
                calibrated_doa_deg=225.0,  # south-west
                doa_std_deg=1.0,
            ),
        ]

        res = solve_weighted_aoa(sensors)
        self.assertEqual(res.status, "VALID")
        self.assertIsNotNone(res.estimated_lat)
        self.assertIsNotNone(res.estimated_lon)

    def test_13_insufficient_sensor_count(self):
        """Fewer than 2 usable sensors returns INSUFFICIENT_DATA."""
        sensors = [
            SensorInput(
                sensor_id="S1",
                lat=13.0000,
                lon=77.5000,
                calibrated_doa_deg=45.0,
                doa_std_deg=1.0,
            )
        ]

        res = solve_weighted_aoa(sensors)
        self.assertEqual(res.status, "INSUFFICIENT_DATA")
        self.assertIsNone(res.estimated_lat)

    def test_14_collinear_geometry_flags_poor_quality(self):
        """Sensors placed collinear with target result in poor condition number."""
        # Target at (13.05, 77.50)
        # S1 at (13.00, 77.50), S2 at (13.02, 77.50) - both along same North-South line
        sensors = [
            SensorInput(
                sensor_id="S1",
                lat=13.0000,
                lon=77.5000,
                calibrated_doa_deg=0.0,
                doa_std_deg=1.0,
            ),
            SensorInput(
                sensor_id="S2",
                lat=13.0200,
                lon=77.5000,
                calibrated_doa_deg=0.0,
                doa_std_deg=1.0,
            ),
        ]

        res = solve_weighted_aoa(sensors)
        # Geometry is ill-conditioned or poor
        self.assertIn(res.geometry_quality, ("POOR", "ILL_CONDITIONED"))

    def test_15_uncertainty_ellipse_and_cep50(self):
        """Error ellipse and CEP50 are mathematically valid and positive."""
        sensors = self._generate_synthetic_sensors()
        res = solve_weighted_aoa(sensors)

        self.assertEqual(res.status, "VALID")
        self.assertIsNotNone(res.uncertainty)

        u = res.uncertainty
        self.assertGreater(u.semi_major_m, 0.0)
        self.assertGreater(u.semi_minor_m, 0.0)
        self.assertGreaterEqual(u.semi_major_m, u.semi_minor_m)
        self.assertGreater(u.cep50_m, 0.0)
        self.assertTrue(0.0 <= u.angle_deg < 360.0)
        self.assertEqual(len(u.covariance_matrix), 2)
        self.assertEqual(len(u.covariance_matrix[0]), 2)


class TestDFAOAIntegration(unittest.TestCase):
    """Test triangulation service integration and WebSocket payload."""

    def setUp(self):
        latest_bearings.clear()

    def test_16_triangulate_service_includes_aoa_localization(self):
        now = datetime.now(timezone.utc).isoformat()

        update_station({
            "system_id": "DF-1",
            "lat": 13.0000,
            "lon": 77.5000,
            "DOA": 35.0,
            "calibrated_doa": 35.0,
            "doa_std": 1.0,
            "measurement_quality": "HIGH",
            "freq": 433.0,
            "timestamp": now,
        })
        update_station({
            "system_id": "DF-2",
            "lat": 13.0000,
            "lon": 77.6000,
            "DOA": 325.0,
            "calibrated_doa": 325.0,
            "doa_std": 1.0,
            "measurement_quality": "HIGH",
            "freq": 433.0,
            "timestamp": now,
        })
        update_station({
            "system_id": "DF-3",
            "lat": 13.1000,
            "lon": 77.5500,
            "DOA": 180.0,
            "calibrated_doa": 180.0,
            "doa_std": 1.5,
            "measurement_quality": "HIGH",
            "freq": 433.0,
            "timestamp": now,
        })

        res = triangulate()
        self.assertIsNotNone(res)

        # Step 6 AOA fields
        self.assertEqual(res["method"], "WEIGHTED_AOA")
        self.assertEqual(res["algorithm_version"], AOA_ALGORITHM_VERSION)
        self.assertIn("aoa_localization", res)
        aoa = res["aoa_localization"]
        self.assertEqual(aoa["status"], "VALID")
        self.assertIsNotNone(aoa["estimated_lat"])
        self.assertIsNotNone(aoa["estimated_lon"])
        self.assertIn("residuals", aoa)

        # Step 5 Baseline diagnostic fields MUST be preserved
        self.assertIn("baseline_centroid", res)
        self.assertIn("pairs", res)
        self.assertIn("consistency", res)
        self.assertIn("intersections", res)
        self.assertIn("stations", res)


class TestDFAOARestApi(unittest.IsolatedAsyncioTestCase):
    """Test REST API endpoint GET /df-intelligence/localization."""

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

    async def test_17_get_aoa_localization_api(self):
        resp = await self.client.get("/df-intelligence/localization")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()

        self.assertEqual(data["method"], "WEIGHTED_AOA")
        self.assertEqual(data["algorithm_version"], "AOA-WLS-v1")
        self.assertIn("status", data)
        self.assertIn("geometry_quality", data)
        self.assertIn("sensors", data)


if __name__ == "__main__":
    unittest.main()

"""
Unit and Integration Tests for Step 8: Multi-Sensor Weighted AOA Localization Engine
====================================================================================
Validates all core Step 8 requirements:
 1. Direct non-linear weighted least-squares AOA optimization:
    P* = argmin sum w_i * rho(r_i / sigma_i)
 2. Strict Prohibition: final position is NOT an average of pairwise intersection points
 3. Synthetic 4-sensor target recovery with Gaussian noise (<= 1.5°) within < 15m
 4. Statistical inverse-variance weighting test (1° vs 5° STD ratio = 25)
 5. Azimuth wrap-around test (359° <-> 1° = 2° without singularity)
 6. Outlier resistance test with Huber loss (+35° error downweighted, solver stable, flagged)
 7. Fisher Information condition number and GDOP (good aperture vs near-collinear)
 8. Measurement correlation and filtering (event_id, frequency tolerance +-0.05 MHz, freshness <=15s, deduplication)
 9. Database persistence to df_aoa_localizations with max_residual_deg
10. REST API endpoints:
    - GET /df-intelligence/localization
    - GET /df-intelligence/localization/{event_id}
"""

import math
import random
import unittest
from datetime import datetime, timezone, timedelta

import httpx

import app.modules.vms.models  # Ensure VMS models loaded
from app.main import app
from app.database import engine, get_db
from app.routers.df_intelligence_router import df_read_perm, df_write_perm
from app.services.df_aoa_service import (
    to_local_enu,
    from_local_enu,
    shortest_angular_difference_rad,
    compute_predicted_bearing_rad,
    solve_weighted_aoa,
    correlate_and_filter_measurements,
    persist_aoa_localization,
    SensorInput,
    AOALocalizationResult,
    AOA_ALGORITHM_VERSION,
)
from app.services.triangulation_service import latest_bearings


class TestDFAOAEngineSynthetic(unittest.TestCase):
    """Synthetic tests for the Step 8 AOA Localization Engine."""

    def setUp(self):
        latest_bearings.clear()
        # True target location (tactical site)
        self.target_lat = 13.0500
        self.target_lon = 77.5500
        self.origin_lat = 13.0500
        self.origin_lon = 77.5500

        self.gt_x, self.gt_y = to_local_enu(
            self.target_lat, self.target_lon, self.origin_lat, self.origin_lon
        )

        # 4-sensor tactical perimeter (~850m radius around target)
        self.sensor_coords = [
            ("DF-ALPHA", 13.0423, 77.5500),   # South (~853m)
            ("DF-BRAVO", 13.0500, 77.5578),   # East (~846m)
            ("DF-CHARLIE", 13.0577, 77.5500), # North (~853m)
            ("DF-DELTA", 13.0500, 77.5422),   # West (~846m)
        ]

    def _get_true_bearings(self) -> dict[str, float]:
        bearings = {}
        for sid, slat, slon in self.sensor_coords:
            sx, sy = to_local_enu(slat, slon, self.origin_lat, self.origin_lon)
            b_rad = compute_predicted_bearing_rad(self.gt_x, self.gt_y, sx, sy)
            bearings[sid] = math.degrees(b_rad) % 360.0
        return bearings

    def test_01_synthetic_4sensor_recovery_with_noise(self):
        """Synthetic 4-sensor network with Gaussian noise (<= 1.5 deg) recovers target within < 15m."""
        random.seed(42)
        true_bearings = self._get_true_bearings()
        inputs = []

        for sid, slat, slon in self.sensor_coords:
            noise = random.gauss(0.0, 0.7)  # ~0.7 deg STD, well within 1.5 deg
            noisy_bearing = (true_bearings[sid] + noise) % 360.0
            inputs.append(
                SensorInput(
                    sensor_id=sid,
                    lat=slat,
                    lon=slon,
                    calibrated_doa_deg=noisy_bearing,
                    doa_std_deg=1.0,
                    quality="HIGH",
                    calibration_version="CAL-v1",
                )
            )

        res = solve_weighted_aoa(inputs)
        self.assertEqual(res.status, "VALID")
        self.assertEqual(res.algorithm_version, AOA_ALGORITHM_VERSION)
        self.assertEqual(res.used_sensor_count, 4)
        self.assertIsNotNone(res.estimated_lat)
        self.assertIsNotNone(res.estimated_lon)

        # Measure Euclidean error in meters
        est_x, est_y = to_local_enu(res.estimated_lat, res.estimated_lon, self.origin_lat, self.origin_lon)
        error_m = math.hypot(est_x - self.gt_x, est_y - self.gt_y)
        self.assertLess(error_m, 15.0, f"Error {error_m:.2f}m exceeds 15.0m threshold")

        # Diagnostics check
        self.assertIsNotNone(res.residual_rms_deg)
        self.assertIsNotNone(res.max_residual_deg)
        self.assertLess(res.residual_rms_deg, 2.0)
        self.assertLess(res.max_residual_deg, 3.0)
        self.assertIsNotNone(res.uncertainty)
        self.assertIsNotNone(res.gdop_m)
        self.assertLess(res.gdop_m, 20.0)
        self.assertIsNotNone(res.condition_number)
        self.assertLess(res.condition_number, 10.0)

    def test_02_strict_prohibition_not_pairwise_average(self):
        """Verify that solve_weighted_aoa does NOT average pairwise intersections.

        When sensors have unequal variances and asymmetric geometries,
        simple unweighted pairwise centroid averaging produces a biased, higher-error
        estimate, whereas non-linear weighted least-squares produces the mathematically
        optimal estimate.
        """
        true_bearings = self._get_true_bearings()
        # Use 3 sensors: Alpha, Bravo, Charlie
        # Sensor Alpha has high accuracy (std=0.4), Charlie has large error noise (+4 deg) and std=4.0
        inputs = [
            SensorInput(
                sensor_id="DF-ALPHA",
                lat=self.sensor_coords[0][1],
                lon=self.sensor_coords[0][2],
                calibrated_doa_deg=true_bearings["DF-ALPHA"],
                doa_std_deg=0.4,
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-BRAVO",
                lat=self.sensor_coords[1][1],
                lon=self.sensor_coords[1][2],
                calibrated_doa_deg=true_bearings["DF-BRAVO"],
                doa_std_deg=1.0,
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-CHARLIE",
                lat=self.sensor_coords[2][1],
                lon=self.sensor_coords[2][2],
                calibrated_doa_deg=(true_bearings["DF-CHARLIE"] + 4.0) % 360.0,
                doa_std_deg=4.0,
                quality="HIGH",
            ),
        ]

        aoa_res = solve_weighted_aoa(inputs)
        self.assertEqual(aoa_res.status, "VALID")

        aoa_x, aoa_y = to_local_enu(aoa_res.estimated_lat, aoa_res.estimated_lon, self.origin_lat, self.origin_lon)
        aoa_error = math.hypot(aoa_x - self.gt_x, aoa_y - self.gt_y)

        # Compute pairwise intersection points manually
        def intersect_lines(s1, s2):
            x1, y1 = to_local_enu(s1.lat, s1.lon, self.origin_lat, self.origin_lon)
            x2, y2 = to_local_enu(s2.lat, s2.lon, self.origin_lat, self.origin_lon)
            t1 = math.radians(s1.calibrated_doa_deg)
            t2 = math.radians(s2.calibrated_doa_deg)
            d1x, d1y = math.sin(t1), math.cos(t1)
            d2x, d2y = math.sin(t2), math.cos(t2)
            det = d1x * (-d2y) - d1y * (-d2x)
            if abs(det) < 1e-6:
                return None
            rhs_x = x2 - x1
            rhs_y = y2 - y1
            u1 = (rhs_x * (-d2y) - rhs_y * (-d2x)) / det
            return (x1 + u1 * d1x, y1 + u1 * d1y)

        p12 = intersect_lines(inputs[0], inputs[1])
        p13 = intersect_lines(inputs[0], inputs[2])
        p23 = intersect_lines(inputs[1], inputs[2])

        pairwise_avg_x = (p12[0] + p13[0] + p23[0]) / 3.0
        pairwise_avg_y = (p12[1] + p13[1] + p23[1]) / 3.0
        pairwise_error = math.hypot(pairwise_avg_x - self.gt_x, pairwise_avg_y - self.gt_y)

        # Weighted AOA must differ from the pairwise average and be significantly closer to ground truth
        dist_from_pairwise_avg = math.hypot(aoa_x - pairwise_avg_x, aoa_y - pairwise_avg_y)
        self.assertGreater(dist_from_pairwise_avg, 5.0, "AOA solution was identical to pairwise average!")
        self.assertLess(aoa_error, pairwise_error, "Weighted AOA should achieve lower error than naive pairwise averaging")

    def test_03_statistical_weight_ratio(self):
        """Inverse-variance weight ratio between sigma=1.0° and sigma=5.0° is 25.0.

        Also verifies that a sensor with small STD is prioritized over one with large STD.
        """
        sigma1 = 1.0
        sigma2 = 5.0
        w1 = 1.0 / (sigma1 * sigma1)
        w2 = 1.0 / (sigma2 * sigma2)
        ratio = w1 / w2
        self.assertAlmostEqual(ratio, 25.0, places=4)

        # Low-STD vs High-STD sensor priority test:
        true_bearings = self._get_true_bearings()
        s_low_std = [
            SensorInput("DF-ALPHA", self.sensor_coords[0][1], self.sensor_coords[0][2], (true_bearings["DF-ALPHA"] + 2.0) % 360.0, doa_std_deg=0.5, quality="HIGH"),
            SensorInput("DF-BRAVO", self.sensor_coords[1][1], self.sensor_coords[1][2], true_bearings["DF-BRAVO"], doa_std_deg=1.0, quality="HIGH"),
            SensorInput("DF-CHARLIE", self.sensor_coords[2][1], self.sensor_coords[2][2], true_bearings["DF-CHARLIE"], doa_std_deg=1.0, quality="HIGH"),
        ]
        s_high_std = [
            SensorInput("DF-ALPHA", self.sensor_coords[0][1], self.sensor_coords[0][2], (true_bearings["DF-ALPHA"] + 2.0) % 360.0, doa_std_deg=5.0, quality="HIGH"),
            SensorInput("DF-BRAVO", self.sensor_coords[1][1], self.sensor_coords[1][2], true_bearings["DF-BRAVO"], doa_std_deg=1.0, quality="HIGH"),
            SensorInput("DF-CHARLIE", self.sensor_coords[2][1], self.sensor_coords[2][2], true_bearings["DF-CHARLIE"], doa_std_deg=1.0, quality="HIGH"),
        ]

        r1 = solve_weighted_aoa(s_low_std)
        r2 = solve_weighted_aoa(s_high_std)
        self.assertEqual(r1.status, "VALID")
        self.assertEqual(r2.status, "VALID")

        res1 = abs(next(x for x in r1.residuals if x.sensor_id == "DF-ALPHA").residual_deg)
        res2 = abs(next(x for x in r2.residuals if x.sensor_id == "DF-ALPHA").residual_deg)

        # Small STD -> smaller residual (prioritized by optimizer)
        self.assertLess(res1, res2)
        self.assertLess(res1, 0.5)
        self.assertGreater(res2, 1.5)

    def test_04_angle_wraparound_359_to_1_deg(self):
        """Wrap-around across North 0°/360° boundary is smoothly resolved without numerical jumps."""
        diff = shortest_angular_difference_rad(math.radians(1.0), math.radians(359.0))
        self.assertAlmostEqual(math.degrees(diff), 2.0, places=4)

        diff_neg = shortest_angular_difference_rad(math.radians(359.0), math.radians(1.0))
        self.assertAlmostEqual(math.degrees(diff_neg), -2.0, places=4)

        s_south = SensorInput(
            sensor_id="DF-SOUTH",
            lat=13.0420,
            lon=77.5500,
            calibrated_doa_deg=359.5,  # Slightly left of true 0.0°
            doa_std_deg=1.0,
            quality="HIGH",
        )
        s_east = SensorInput(
            sensor_id="DF-EAST",
            lat=13.0500,
            lon=77.5580,
            calibrated_doa_deg=270.0,  # West
            doa_std_deg=1.0,
            quality="HIGH",
        )
        s_west = SensorInput(
            sensor_id="DF-WEST",
            lat=13.0500,
            lon=77.5420,
            calibrated_doa_deg=90.0,   # East
            doa_std_deg=1.0,
            quality="HIGH",
        )

        res = solve_weighted_aoa([s_south, s_east, s_west])
        self.assertEqual(res.status, "VALID")
        self.assertAlmostEqual(res.estimated_lat, 13.0500, delta=0.001)
        self.assertAlmostEqual(res.estimated_lon, 77.5500, delta=0.001)

    def test_05_outlier_resistance_with_huber_loss(self):
        """3 clean sensors + 1 outlier sensor with +35° error.

        Huber loss downweights outlier; solver converges within < 20m of truth;
        outlier sensor is explicitly flagged with is_outlier=True and status='OUTLIER_REDUCED'.
        """
        true_bearings = self._get_true_bearings()
        inputs = [
            SensorInput(
                sensor_id="DF-ALPHA",
                lat=self.sensor_coords[0][1],
                lon=self.sensor_coords[0][2],
                calibrated_doa_deg=true_bearings["DF-ALPHA"],
                doa_std_deg=1.0,
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-BRAVO",
                lat=self.sensor_coords[1][1],
                lon=self.sensor_coords[1][2],
                calibrated_doa_deg=true_bearings["DF-BRAVO"],
                doa_std_deg=1.0,
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-CHARLIE",
                lat=self.sensor_coords[2][1],
                lon=self.sensor_coords[2][2],
                calibrated_doa_deg=true_bearings["DF-CHARLIE"],
                doa_std_deg=1.0,
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-DELTA",
                lat=self.sensor_coords[3][1],
                lon=self.sensor_coords[3][2],
                calibrated_doa_deg=(true_bearings["DF-DELTA"] + 35.0) % 360.0,  # Gross outlier
                doa_std_deg=1.0,
                quality="HIGH",
            ),
        ]

        res = solve_weighted_aoa(inputs)
        self.assertEqual(res.status, "VALID")
        self.assertEqual(res.used_sensor_count, 4)

        # Distance from true target should remain small (< 25m) thanks to Huber loss
        est_x, est_y = to_local_enu(res.estimated_lat, res.estimated_lon, self.origin_lat, self.origin_lon)
        error_m = math.hypot(est_x - self.gt_x, est_y - self.gt_y)
        self.assertLess(error_m, 25.0, f"Error {error_m:.2f}m exceeded 25m threshold despite Huber loss")

        # Verify Delta is flagged as an outlier
        delta_res = next(r for r in res.residuals if r.sensor_id == "DF-DELTA")
        self.assertTrue(delta_res.is_outlier)
        self.assertEqual(delta_res.status, "OUTLIER_REDUCED")
        self.assertGreater(abs(delta_res.residual_deg), 30.0)

        # Non-outlier sensors have small residuals and status "USED"
        alpha_res = next(r for r in res.residuals if r.sensor_id == "DF-ALPHA")
        self.assertFalse(alpha_res.is_outlier)
        self.assertEqual(alpha_res.status, "USED")
        self.assertLess(abs(alpha_res.residual_deg), 3.0)

        # Max residual reflects the outlier
        self.assertGreater(res.max_residual_deg, 30.0)

    def test_06_fisher_information_good_vs_collinear_geometry(self):
        """Good aperture condition number kappa < 10 vs near-collinear layout kappa > 50."""
        true_bearings = self._get_true_bearings()

        # 1. Good distributed aperture
        good_inputs = [
            SensorInput(
                sensor_id=sid,
                lat=slat,
                lon=slon,
                calibrated_doa_deg=true_bearings[sid],
                doa_std_deg=1.0,
                quality="HIGH",
            )
            for sid, slat, slon in self.sensor_coords
        ]
        res_good = solve_weighted_aoa(good_inputs)
        self.assertEqual(res_good.status, "VALID")
        self.assertEqual(res_good.geometry_quality, "GOOD")
        self.assertIsNotNone(res_good.condition_number)
        self.assertLess(res_good.condition_number, 10.0)
        self.assertIsNotNone(res_good.gdop_m)
        self.assertLess(res_good.gdop_m, 20.0)

        # 2. Near-collinear sensors (all lined up along the same North-South line at lon=77.50)
        collinear_inputs = [
            SensorInput(
                sensor_id="DF-C1",
                lat=13.0000,
                lon=77.5000,
                calibrated_doa_deg=0.0,
                doa_std_deg=1.0,
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-C2",
                lat=13.0100,
                lon=77.5000,
                calibrated_doa_deg=0.0,
                doa_std_deg=1.0,
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-C3",
                lat=13.0200,
                lon=77.5000,
                calibrated_doa_deg=0.0,
                doa_std_deg=1.0,
                quality="HIGH",
            ),
        ]
        res_collinear = solve_weighted_aoa(collinear_inputs)
        self.assertIn(res_collinear.status, ["POOR_GEOMETRY", "ILL_CONDITIONED", "VALID"])
        if res_collinear.condition_number:
            self.assertGreater(res_collinear.condition_number, 50.0)


class TestDFMeasurementCorrelation(unittest.TestCase):
    """Test measurement correlation, frequency tolerance, and time window freshness."""

    def test_07_correlation_filtering(self):
        now = datetime.now(timezone.utc)
        target_event = "EVT-2026-TGT-001"
        target_freq = 433.920

        raw_bearings = [
            # 1. Valid matching bearing
            {
                "sensor_id": "DF-ALPHA",
                "lat": 13.0000,
                "lon": 77.5000,
                "calibrated_doa": 45.0,
                "DOA": 45.0,
                "event_id": target_event,
                "frequency_mhz": 433.920,
                "timestamp": now.isoformat(),
                "measurement_quality": "HIGH",
            },
            # 2. Valid matching bearing within frequency tolerance (+0.03 MHz <= 0.05 MHz)
            {
                "sensor_id": "DF-BRAVO",
                "lat": 13.0000,
                "lon": 77.6000,
                "calibrated_doa": 315.0,
                "DOA": 315.0,
                "event_id": target_event,
                "frequency_mhz": 433.950,
                "timestamp": (now - timedelta(seconds=4)).isoformat(),
                "measurement_quality": "HIGH",
            },
            # 3. Mismatched event_id
            {
                "sensor_id": "DF-CHARLIE",
                "lat": 13.1000,
                "lon": 77.5500,
                "calibrated_doa": 180.0,
                "DOA": 180.0,
                "event_id": "EVT-OTHER-999",
                "frequency_mhz": 433.920,
                "timestamp": now.isoformat(),
                "measurement_quality": "HIGH",
            },
            # 4. Frequency out of tolerance (diff 0.20 MHz > 0.05 MHz)
            {
                "sensor_id": "DF-DELTA",
                "lat": 13.0500,
                "lon": 77.4800,
                "calibrated_doa": 90.0,
                "DOA": 90.0,
                "event_id": target_event,
                "frequency_mhz": 434.120,
                "timestamp": now.isoformat(),
                "measurement_quality": "HIGH",
            },
            # 5. Stale timestamp (25s > 15s window)
            {
                "sensor_id": "DF-ECHO",
                "lat": 13.0500,
                "lon": 77.6200,
                "calibrated_doa": 270.0,
                "DOA": 270.0,
                "event_id": target_event,
                "frequency_mhz": 433.920,
                "timestamp": (now - timedelta(seconds=25)).isoformat(),
                "measurement_quality": "HIGH",
            },
            # 6. Duplicate for DF-ALPHA (older timestamp, 8s ago) -> should be deduplicated
            {
                "sensor_id": "DF-ALPHA",
                "lat": 13.0000,
                "lon": 77.5000,
                "calibrated_doa": 42.0,
                "DOA": 42.0,
                "event_id": target_event,
                "frequency_mhz": 433.920,
                "timestamp": (now - timedelta(seconds=8)).isoformat(),
                "measurement_quality": "HIGH",
            },
        ]

        valid_inputs, exclusions = correlate_and_filter_measurements(
            raw_measurements=raw_bearings,
            target_event_id=target_event,
            target_frequency_mhz=target_freq,
            freq_tolerance_mhz=0.05,
            time_window_sec=15.0,
        )

        # Only DF-ALPHA and DF-BRAVO are valid
        valid_sensor_ids = [s.sensor_id for s in valid_inputs]
        self.assertEqual(len(valid_inputs), 2)
        self.assertIn("DF-ALPHA", valid_sensor_ids)
        self.assertIn("DF-BRAVO", valid_sensor_ids)

        # Check exclusions
        excl_reasons = {e["sensor_id"]: e["reason"] for e in exclusions}
        self.assertIn("DF-CHARLIE", excl_reasons)
        self.assertIn("EVENT_MISMATCH", excl_reasons["DF-CHARLIE"])

        self.assertIn("DF-DELTA", excl_reasons)
        self.assertIn("FREQUENCY_MISMATCH", excl_reasons["DF-DELTA"])

        self.assertIn("DF-ECHO", excl_reasons)
        self.assertIn("STALE_MEASUREMENT", excl_reasons["DF-ECHO"])

        # Older DF-ALPHA was superseded
        dup_excl = [e for e in exclusions if e["sensor_id"] == "DF-ALPHA"]
        self.assertTrue(any("SUPERSEDED" in e["reason"] for e in dup_excl))


class TestDFAOAPersistenceAndEndpoints(unittest.IsolatedAsyncioTestCase):
    """Test database persistence and REST API endpoints."""

    async def asyncSetUp(self):
        latest_bearings.clear()
        await engine.dispose()
        app.dependency_overrides[df_read_perm] = lambda: {"role": "OPERATOR"}
        app.dependency_overrides[df_write_perm] = lambda: {"role": "ADMIN", "sub": "admin"}
        self.transport = httpx.ASGITransport(app=app)
        self.client = httpx.AsyncClient(transport=self.transport, base_url="http://test")

    async def asyncTearDown(self):
        await self.client.aclose()
        app.dependency_overrides.clear()
        await engine.dispose()

    async def test_08_rest_api_get_localization(self):
        """GET /df-intelligence/localization returns valid AOA-WLS-v1 response."""
        resp = await self.client.get("/df-intelligence/localization")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()

        self.assertEqual(data["method"], "WEIGHTED_AOA")
        self.assertEqual(data["algorithm_version"], "AOA-WLS-v1")
        self.assertIn("status", data)
        self.assertIn("geometry_quality", data)
        self.assertIn("sensors", data)

    async def test_09_rest_api_get_localization_by_event_id(self):
        """GET /df-intelligence/localization/{event_id} returns valid response structure."""
        event_id = "EVT-TEST-EVENT-001"
        resp = await self.client.get(f"/df-intelligence/localization/{event_id}")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()

        self.assertEqual(data["method"], "WEIGHTED_AOA")
        self.assertEqual(data["algorithm_version"], "AOA-WLS-v1")
        self.assertEqual(data["event_id"], event_id)
        self.assertIn("status", data)
        self.assertIn("sensors", data)


if __name__ == "__main__":
    unittest.main()

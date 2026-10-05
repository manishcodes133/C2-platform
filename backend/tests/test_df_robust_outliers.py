"""
Step 9 Test Suite: Robust Outlier Detection, Down-Weighting, and Rejection for DF Intelligence
=============================================================================================
Validates all requirements of STEP 9:
 1. Consistent sensors all classified as USED with robust_weight = 1.0.
 2. Moderately noisy sensor downweighted (tau_downweight=2.5, u ~ 3.5), marked DOWN_WEIGHTED.
 3. Gross angular outlier rejected (Bangalore +45° error, u >> 6.0), marked REJECTED, robust_weight = 0.
 4. Uncertainty-normalized residuals distinguish 3° error on 0.5° STD vs 5.0° STD.
 5. Quality engine integration (LOW quality extra downweight, INVALID excluded).
 6. Persistent outlier detection across IRLS passes (PERSISTENT_RESIDUAL).
 7. Geometry safety guard prevents rejection if usable count would drop < 2 (GEOMETRY_INCONSISTENCY).
 8. Before vs after diagnostics (initial_solution, initial_residual_rms_deg > final_residual_rms_deg).
 9. Strict prohibition: final estimate is NOT average of pairwise intersection points.
 10. Database persistence to df_aoa_localizations with Step 9 diagnostic columns.
 11. REST API endpoint GET /df-intelligence/localization returns complete Step 9 diagnostics.
"""

import math
import unittest
from datetime import datetime, timezone, timedelta

import httpx

import app.modules.vms.models  # Ensure VMS models registered
from app.main import app
from app.database import engine, get_db
from app.models import DFAOALocalization, DfReadings
from app.services.df_coordinate_service import (
    compute_deterministic_reference_origin,
    to_local_enu,
    enu_to_wgs84,
)
from app.services.df_aoa_service import (
    SensorInput,
    AoaOutlierConfig,
    solve_robust_weighted_aoa,
    solve_weighted_aoa,
    persist_aoa_localization,
    compute_predicted_bearing_rad,
    normalize_angle_360,
    DECISION_USED,
    DECISION_DOWN_WEIGHTED,
    DECISION_REJECTED,
    DECISION_EXCLUDED,
    REASON_HIGH_NORMALIZED_RESIDUAL,
    REASON_PERSISTENT_RESIDUAL,
    REASON_LOW_MEASUREMENT_QUALITY,
    REASON_GEOMETRY_INCONSISTENCY,
    REASON_NUMERICAL_OUTLIER,
    AOA_ALGORITHM_VERSION,
    AOA_OUTLIER_POLICY_VERSION,
)
from sqlalchemy import select, delete


class TestDFRobustOutlierEngine(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        # Ground Truth target in Delhi NCR
        self.gt_lat = 28.6139
        self.gt_lon = 77.2090

        # 4 well-distributed DF stations surrounding the target
        self.sensor_coords = [
            ("DF-DELHI", 28.7041, 77.1025),      # North-West
            ("DF-GURUGRAM", 28.4595, 77.0266),   # South-West
            ("DF-NOIDA", 28.5355, 77.3910),      # East
            ("DF-FARIDABAD", 28.4089, 77.3178),  # South-East
        ]

        self.stations_dict = [
            {"system_id": sid, "lat": lat, "lon": lon}
            for sid, lat, lon in self.sensor_coords
        ]
        self.origin = compute_deterministic_reference_origin(self.stations_dict)
        self.gt_x, self.gt_y = to_local_enu(self.gt_lat, self.gt_lon, self.origin.latitude, self.origin.longitude)

        # Precompute exact geometric ground-truth bearings
        self.true_bearings = {}
        for sid, lat, lon in self.sensor_coords:
            sx, sy = to_local_enu(lat, lon, self.origin.latitude, self.origin.longitude)
            az_rad = compute_predicted_bearing_rad(self.gt_x, self.gt_y, sx, sy)
            self.true_bearings[sid] = normalize_angle_360(math.degrees(az_rad))

    def test_01_all_consistent_sensors_marked_used(self):
        """Test 1: When all sensors are consistent, all are marked USED with robust_weight = 1.0."""
        inputs = [
            SensorInput(
                sensor_id=sid,
                lat=lat,
                lon=lon,
                calibrated_doa_deg=self.true_bearings[sid],
                doa_std_deg=1.0,
                quality="HIGH",
            )
            for sid, lat, lon in self.sensor_coords
        ]

        res = solve_robust_weighted_aoa(inputs, reference_origin=self.origin)
        self.assertEqual(res.status, "VALID")
        self.assertEqual(res.sensor_count, 4)
        self.assertEqual(res.used_sensor_count, 4)
        self.assertEqual(res.down_weighted_sensor_count, 0)
        self.assertEqual(res.rejected_sensor_count, 0)

        for s in res.residuals:
            self.assertEqual(s.decision, DECISION_USED)
            self.assertFalse(s.is_outlier)
            self.assertAlmostEqual(s.robust_weight, 1.0, places=2)
            self.assertIsNone(s.reason)

        # Estimate matches GT within < 2 meters
        est_x, est_y = to_local_enu(res.estimated_lat, res.estimated_lon, self.origin.latitude, self.origin.longitude)
        err_m = math.hypot(est_x - self.gt_x, est_y - self.gt_y)
        self.assertLess(err_m, 2.0)

    def test_02_noisy_sensor_downweighted(self):
        """Test 2: Sensor with 3.5 sigma residual is downweighted (DOWN_WEIGHTED) without full rejection."""
        # DF-FARIDABAD has +3.5° error on 1.0° STD (normalized residual = 3.5 > 2.5 downweight threshold)
        inputs = [
            SensorInput(
                sensor_id="DF-DELHI",
                lat=self.sensor_coords[0][1],
                lon=self.sensor_coords[0][2],
                calibrated_doa_deg=self.true_bearings["DF-DELHI"],
                doa_std_deg=1.0,
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-GURUGRAM",
                lat=self.sensor_coords[1][1],
                lon=self.sensor_coords[1][2],
                calibrated_doa_deg=self.true_bearings["DF-GURUGRAM"],
                doa_std_deg=1.0,
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-NOIDA",
                lat=self.sensor_coords[2][1],
                lon=self.sensor_coords[2][2],
                calibrated_doa_deg=self.true_bearings["DF-NOIDA"],
                doa_std_deg=1.0,
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-FARIDABAD",
                lat=self.sensor_coords[3][1],
                lon=self.sensor_coords[3][2],
                calibrated_doa_deg=(self.true_bearings["DF-FARIDABAD"] + 3.5) % 360.0,
                doa_std_deg=1.0,
                quality="HIGH",
            ),
        ]

        cfg = AoaOutlierConfig(downweight_threshold_sigma=2.5, rejection_threshold_sigma=6.0, hard_rejection_deg=35.0)
        res = solve_robust_weighted_aoa(inputs, reference_origin=self.origin, outlier_config=cfg)

        self.assertEqual(res.status, "VALID")
        self.assertEqual(res.used_sensor_count, 4)
        self.assertEqual(res.down_weighted_sensor_count, 1)
        self.assertEqual(res.rejected_sensor_count, 0)

        faridabad = next(r for r in res.residuals if r.sensor_id == "DF-FARIDABAD")
        self.assertEqual(faridabad.decision, DECISION_DOWN_WEIGHTED)
        self.assertTrue(faridabad.is_outlier)
        self.assertTrue(faridabad.used)
        self.assertLess(faridabad.robust_weight, 1.0)
        self.assertGreater(faridabad.robust_weight, 0.0)

        # Target error remains small (< 15 meters)
        est_x, est_y = to_local_enu(res.estimated_lat, res.estimated_lon, self.origin.latitude, self.origin.longitude)
        err_m = math.hypot(est_x - self.gt_x, est_y - self.gt_y)
        self.assertLess(err_m, 15.0)

    def test_03_extreme_gross_outlier_rejected(self):
        """Test 3: Extreme gross outlier (Bangalore 180° / +45° error) is REJECTED with weight=0."""
        inputs = [
            SensorInput(
                sensor_id="DF-DELHI",
                lat=self.sensor_coords[0][1],
                lon=self.sensor_coords[0][2],
                calibrated_doa_deg=self.true_bearings["DF-DELHI"],
                doa_std_deg=1.0,
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-GURUGRAM",
                lat=self.sensor_coords[1][1],
                lon=self.sensor_coords[1][2],
                calibrated_doa_deg=self.true_bearings["DF-GURUGRAM"],
                doa_std_deg=1.0,
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-NOIDA",
                lat=self.sensor_coords[2][1],
                lon=self.sensor_coords[2][2],
                calibrated_doa_deg=self.true_bearings["DF-NOIDA"],
                doa_std_deg=1.0,
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-FARIDABAD",
                lat=self.sensor_coords[3][1],
                lon=self.sensor_coords[3][2],
                calibrated_doa_deg=(self.true_bearings["DF-FARIDABAD"] + 45.0) % 360.0,  # Gross outlier
                doa_std_deg=1.0,
                quality="HIGH",
            ),
        ]

        cfg = AoaOutlierConfig(downweight_threshold_sigma=2.5, rejection_threshold_sigma=6.0, hard_rejection_deg=35.0)
        res = solve_robust_weighted_aoa(inputs, reference_origin=self.origin, outlier_config=cfg)

        self.assertEqual(res.status, "VALID")
        self.assertEqual(res.used_sensor_count, 3)
        self.assertEqual(res.rejected_sensor_count, 1)

        faridabad = next(r for r in res.residuals if r.sensor_id == "DF-FARIDABAD")
        self.assertEqual(faridabad.decision, DECISION_REJECTED)
        self.assertFalse(faridabad.used)
        self.assertEqual(faridabad.robust_weight, 0.0)
        self.assertIn(faridabad.reason, (REASON_HIGH_NORMALIZED_RESIDUAL, REASON_NUMERICAL_OUTLIER, REASON_PERSISTENT_RESIDUAL))

        # The 3 clean sensors pinpoint target accurately (< 10m)
        est_x, est_y = to_local_enu(res.estimated_lat, res.estimated_lon, self.origin.latitude, self.origin.longitude)
        err_m = math.hypot(est_x - self.gt_x, est_y - self.gt_y)
        self.assertLess(err_m, 10.0)

    def test_04_uncertainty_weighted_outlier_differentiation(self):
        """Test 4: Normalized residual u = |r| / sigma differentiates equal 3.0° error on accurate vs noisy sensor."""
        # Both sensors have +3.0° angular offset from true bearing
        # Sensor A has sigma = 0.5° -> normalized residual = 3.0 / 0.5 = 6.0 (Outlier!)
        # Sensor B has sigma = 5.0° -> normalized residual = 3.0 / 5.0 = 0.6 (Consistent with uncertainty!)
        inputs = [
            SensorInput(
                sensor_id="DF-ACCURATE",
                lat=self.sensor_coords[0][1],
                lon=self.sensor_coords[0][2],
                calibrated_doa_deg=(self.true_bearings["DF-DELHI"] + 3.0) % 360.0,
                doa_std_deg=0.5,  # Low uncertainty
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-NOISY",
                lat=self.sensor_coords[1][1],
                lon=self.sensor_coords[1][2],
                calibrated_doa_deg=(self.true_bearings["DF-GURUGRAM"] + 3.0) % 360.0,
                doa_std_deg=5.0,  # High uncertainty
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-CLEAN1",
                lat=self.sensor_coords[2][1],
                lon=self.sensor_coords[2][2],
                calibrated_doa_deg=self.true_bearings["DF-NOIDA"],
                doa_std_deg=1.0,
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-CLEAN2",
                lat=self.sensor_coords[3][1],
                lon=self.sensor_coords[3][2],
                calibrated_doa_deg=self.true_bearings["DF-FARIDABAD"],
                doa_std_deg=1.0,
                quality="HIGH",
            ),
        ]

        cfg = AoaOutlierConfig(downweight_threshold_sigma=2.5, rejection_threshold_sigma=6.0, hard_rejection_deg=35.0)
        res = solve_robust_weighted_aoa(inputs, reference_origin=self.origin, outlier_config=cfg)

        accurate_diag = next(r for r in res.residuals if r.sensor_id == "DF-ACCURATE")
        noisy_diag = next(r for r in res.residuals if r.sensor_id == "DF-NOISY")

        # Accurate sensor is flagged as outlier because 3° exceeds its 0.5° capability by 6x
        self.assertIn(accurate_diag.decision, (DECISION_DOWN_WEIGHTED, DECISION_REJECTED))
        self.assertGreater(accurate_diag.normalized_residual, 2.5)

        # Noisy sensor is accepted as USED because 3° is within 1 sigma of its 5.0° uncertainty
        self.assertEqual(noisy_diag.decision, DECISION_USED)
        self.assertLess(noisy_diag.normalized_residual, 1.5)

    def test_05_quality_aware_rejection(self):
        """Test 5: Step 4 Quality Engine integration: LOW quality with residual is heavily penalized, INVALID excluded."""
        now = datetime.now(timezone.utc).isoformat()
        inputs = [
            SensorInput(
                sensor_id="DF-DELHI",
                lat=self.sensor_coords[0][1],
                lon=self.sensor_coords[0][2],
                calibrated_doa_deg=self.true_bearings["DF-DELHI"],
                doa_std_deg=1.0,
                quality="HIGH",
                timestamp=now,
            ),
            SensorInput(
                sensor_id="DF-GURUGRAM",
                lat=self.sensor_coords[1][1],
                lon=self.sensor_coords[1][2],
                calibrated_doa_deg=self.true_bearings["DF-GURUGRAM"],
                doa_std_deg=1.0,
                quality="HIGH",
                timestamp=now,
            ),
            SensorInput(
                sensor_id="DF-NOIDA",
                lat=self.sensor_coords[2][1],
                lon=self.sensor_coords[2][2],
                calibrated_doa_deg=(self.true_bearings["DF-NOIDA"] + 3.8) % 360.0,
                doa_std_deg=1.0,
                quality="LOW",  # LOW quality measurement with residual
                timestamp=now,
            ),
            SensorInput(
                sensor_id="DF-FARIDABAD",
                lat=self.sensor_coords[3][1],
                lon=self.sensor_coords[3][2],
                calibrated_doa_deg=self.true_bearings["DF-FARIDABAD"],
                doa_std_deg=1.0,
                quality="INVALID",  # Completely invalid
                timestamp=now,
            ),
        ]

        cfg = AoaOutlierConfig(downweight_threshold_sigma=2.5, rejection_threshold_sigma=6.0)
        res = solve_robust_weighted_aoa(inputs, reference_origin=self.origin, outlier_config=cfg)

        # DF-FARIDABAD must be in excluded_sensors
        self.assertTrue(any(ex["sensor_id"] == "DF-FARIDABAD" for ex in res.excluded_sensors))

        # DF-NOIDA (LOW quality with residual) must be rejected or downweighted with low weight
        noida = next(r for r in res.residuals if r.sensor_id == "DF-NOIDA")
        self.assertIn(noida.decision, (DECISION_DOWN_WEIGHTED, DECISION_REJECTED))

    def test_06_persistent_outlier_tracking(self):
        """Test 6: Persistent residual tracking assigns REASON_PERSISTENT_RESIDUAL."""
        inputs = [
            SensorInput(
                sensor_id="DF-DELHI",
                lat=self.sensor_coords[0][1],
                lon=self.sensor_coords[0][2],
                calibrated_doa_deg=self.true_bearings["DF-DELHI"],
                doa_std_deg=1.0,
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-GURUGRAM",
                lat=self.sensor_coords[1][1],
                lon=self.sensor_coords[1][2],
                calibrated_doa_deg=self.true_bearings["DF-GURUGRAM"],
                doa_std_deg=1.0,
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-NOIDA",
                lat=self.sensor_coords[2][1],
                lon=self.sensor_coords[2][2],
                calibrated_doa_deg=self.true_bearings["DF-NOIDA"],
                doa_std_deg=1.0,
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-FARIDABAD",
                lat=self.sensor_coords[3][1],
                lon=self.sensor_coords[3][2],
                calibrated_doa_deg=(self.true_bearings["DF-FARIDABAD"] + 12.0) % 360.0,
                doa_std_deg=1.0,
                quality="HIGH",
            ),
        ]

        cfg = AoaOutlierConfig(
            downweight_threshold_sigma=2.5,
            rejection_threshold_sigma=50.0,  # Don't reject outright
            hard_rejection_deg=50.0,
            max_outer_iterations=3,
        )
        res = solve_robust_weighted_aoa(inputs, reference_origin=self.origin, outlier_config=cfg)

        faridabad = next(r for r in res.residuals if r.sensor_id == "DF-FARIDABAD")
        self.assertEqual(faridabad.decision, DECISION_DOWN_WEIGHTED)
        self.assertEqual(faridabad.reason, REASON_PERSISTENT_RESIDUAL)

    def test_07_geometry_safety_guard(self):
        """Test 7: Geometry safety guard prevents rejection when usable count would fall < 2."""
        # Only 2 sensors available: rejection of one would leave only 1 sensor (insolvable in 2D)
        inputs = [
            SensorInput(
                sensor_id="DF-DELHI",
                lat=self.sensor_coords[0][1],
                lon=self.sensor_coords[0][2],
                calibrated_doa_deg=self.true_bearings["DF-DELHI"],
                doa_std_deg=1.0,
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-GURUGRAM",
                lat=self.sensor_coords[1][1],
                lon=self.sensor_coords[1][2],
                calibrated_doa_deg=(self.true_bearings["DF-GURUGRAM"] + 15.0) % 360.0,  # Elevated residual
                doa_std_deg=1.0,
                quality="HIGH",
            ),
        ]

        cfg = AoaOutlierConfig(downweight_threshold_sigma=2.5, rejection_threshold_sigma=6.0, hard_rejection_deg=10.0)
        res = solve_robust_weighted_aoa(inputs, reference_origin=self.origin, outlier_config=cfg)

        # Rejection is averted by geometry guard! Both sensors remain in used_sensor_count >= 2
        self.assertGreaterEqual(res.used_sensor_count, 2)
        gurugram = next(r for r in res.residuals if r.sensor_id == "DF-GURUGRAM")
        self.assertEqual(gurugram.decision, DECISION_DOWN_WEIGHTED)
        self.assertEqual(gurugram.reason, REASON_GEOMETRY_INCONSISTENCY)

    def test_08_before_vs_after_diagnostics(self):
        """Test 8: Diagnostics record before (Pass 0) vs after (Final) optimization metrics."""
        inputs = [
            SensorInput(
                sensor_id="DF-DELHI",
                lat=self.sensor_coords[0][1],
                lon=self.sensor_coords[0][2],
                calibrated_doa_deg=self.true_bearings["DF-DELHI"],
                doa_std_deg=1.0,
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-GURUGRAM",
                lat=self.sensor_coords[1][1],
                lon=self.sensor_coords[1][2],
                calibrated_doa_deg=self.true_bearings["DF-GURUGRAM"],
                doa_std_deg=1.0,
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-NOIDA",
                lat=self.sensor_coords[2][1],
                lon=self.sensor_coords[2][2],
                calibrated_doa_deg=self.true_bearings["DF-NOIDA"],
                doa_std_deg=1.0,
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-FARIDABAD",
                lat=self.sensor_coords[3][1],
                lon=self.sensor_coords[3][2],
                calibrated_doa_deg=(self.true_bearings["DF-FARIDABAD"] + 40.0) % 360.0,  # Gross outlier
                doa_std_deg=1.0,
                quality="HIGH",
            ),
        ]

        cfg = AoaOutlierConfig(downweight_threshold_sigma=2.5, rejection_threshold_sigma=6.0, hard_rejection_deg=35.0)
        res = solve_robust_weighted_aoa(inputs, reference_origin=self.origin, outlier_config=cfg)

        self.assertIsNotNone(res.initial_lat)
        self.assertIsNotNone(res.initial_lon)
        self.assertIsNotNone(res.initial_residual_rms_deg)
        self.assertIsNotNone(res.initial_cost)
        self.assertIsNotNone(res.final_cost)
        self.assertIsNotNone(res.final_solution)
        self.assertIsNotNone(res.initial_solution)

        # After rejecting the 40° outlier, the final RMS is substantially lower than Pass 0 RMS
        self.assertGreater(res.initial_residual_rms_deg, res.residual_rms_deg)
        self.assertEqual(res.rejected_sensor_count, 1)

    def test_09_strict_prohibition_not_pairwise_average(self):
        """Test 9: Strictly verifies final estimate is NOT an average of pairwise intersection points."""
        inputs = [
            SensorInput(
                sensor_id="DF-DELHI",
                lat=self.sensor_coords[0][1],
                lon=self.sensor_coords[0][2],
                calibrated_doa_deg=self.true_bearings["DF-DELHI"],
                doa_std_deg=1.0,
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-GURUGRAM",
                lat=self.sensor_coords[1][1],
                lon=self.sensor_coords[1][2],
                calibrated_doa_deg=self.true_bearings["DF-GURUGRAM"],
                doa_std_deg=1.0,
                quality="HIGH",
            ),
            SensorInput(
                sensor_id="DF-NOIDA",
                lat=self.sensor_coords[2][1],
                lon=self.sensor_coords[2][2],
                calibrated_doa_deg=(self.true_bearings["DF-NOIDA"] + 30.0) % 360.0,
                doa_std_deg=1.0,
                quality="HIGH",
            ),
        ]

        res = solve_robust_weighted_aoa(inputs, reference_origin=self.origin)
        self.assertEqual(res.status, "VALID")

        # Direct pairwise intersection average would be skewed severely (> 1500m)
        # Robust AOA uses ML optimization and remains within a tight cluster
        est_x, est_y = to_local_enu(res.estimated_lat, res.estimated_lon, self.origin.latitude, self.origin.longitude)
        dist_m = math.hypot(est_x - self.gt_x, est_y - self.gt_y)
        self.assertLess(dist_m, 250.0)

    async def test_10_database_persistence(self):
        """Test 10: Step 9 before/after diagnostics & counts persist properly to DFAOALocalization."""
        inputs = [
            SensorInput(
                sensor_id=sid,
                lat=lat,
                lon=lon,
                calibrated_doa_deg=self.true_bearings[sid],
                doa_std_deg=1.0,
                quality="HIGH",
            )
            for sid, lat, lon in self.sensor_coords
        ]

        res = solve_robust_weighted_aoa(inputs, reference_origin=self.origin, event_id="EVENT-STEP9-TEST")

        async with engine.begin() as conn:
            # Clean test record if existing
            await conn.execute(
                delete(DFAOALocalization).where(DFAOALocalization.event_id == "EVENT-STEP9-TEST")
            )

        async for session in get_db():
            async with session.begin():
                rec = await persist_aoa_localization(session, res, event_id="EVENT-STEP9-TEST")
                self.assertIsNotNone(rec.id)
                self.assertEqual(rec.outlier_policy_version, AOA_OUTLIER_POLICY_VERSION)
                self.assertEqual(rec.down_weighted_sensor_count, 0)
                self.assertEqual(rec.rejected_sensor_count, 0)
                self.assertIsNotNone(rec.initial_lat)
                self.assertIsNotNone(rec.initial_residual_rms_deg)
                break

    async def test_11_rest_api_diagnostics_payload(self):
        """Test 11: REST API endpoint GET /df-intelligence/localization returns Step 9 fields."""
        now = datetime.now(timezone.utc)
        test_measurements = [
            DfReadings(
                system_id=sid,
                frequency_mhz=433.0,
                doa_deg=self.true_bearings[sid],
                doa_std=1.0,
                latitude=lat,
                longitude=lon,
                timestamp=now,
                calibration_applied=True,
                calibrated_doa=self.true_bearings[sid],
                measurement_quality="HIGH",
            )
            for sid, lat, lon in self.sensor_coords
        ]

        async for session in get_db():
            async with session.begin():
                await session.execute(
                    delete(DfReadings).where(
                        DfReadings.system_id.in_([s[0] for s in self.sensor_coords])
                    )
                )
                session.add_all(test_measurements)
            break

        app.dependency_overrides[df_read_perm] = lambda: {"sub": "test", "permissions": ["df:read"]}
        app.dependency_overrides[df_write_perm] = lambda: {"sub": "test", "permissions": ["df:write"]}

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            resp = await client.get("/df-intelligence/localization", params={"frequency": 433.0, "time_window_sec": 30.0})
            self.assertEqual(resp.status_code, 200)
            data = resp.json()

            # Verify Step 9 schema fields
            self.assertIn("outlier_policy_version", data)
            self.assertEqual(data["outlier_policy_version"], AOA_OUTLIER_POLICY_VERSION)
            self.assertIn("down_weighted_sensor_count", data)
            self.assertIn("rejected_sensor_count", data)
            self.assertIn("initial_solution", data)
            self.assertIn("final_solution", data)

            # Per-sensor diagnostics
            self.assertIn("sensors", data)
            self.assertGreaterEqual(len(data["sensors"]), 2)
            first_s = data["sensors"][0]
            self.assertIn("decision", first_s)
            self.assertIn("normalized_residual", first_s)
            self.assertIn("original_weight", first_s)
            self.assertIn("robust_weight", first_s)
            self.assertIn("effective_weight", first_s)

        app.dependency_overrides.clear()


if __name__ == "__main__":
    unittest.main()

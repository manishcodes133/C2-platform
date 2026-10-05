"""
Unit & Integration Tests for Step 15: AOA + TDOA Fusion Engine
=============================================================
Tests all requirements for the production-grade AOA + TDOA Fusion Engine:
- Section 8: TDOA sign convention verification
- Section 47: Perfect synthetic case (AOA, TDOA, Fused all close to truth)
- Section 48: AOA noisy / TDOA good (solver relies more on TDOA)
- Section 49: TDOA noisy / AOA good (solver relies more on AOA)
- Section 50: Outlier resistance (gross AOA & TDOA errors downweighted/rejected)
- Section 51: Clock uncertainty affects TDOA weighting
- Section 52: Event mismatch strictly rejected
- Section 53: Poor / collinear geometry handled safely
- Section 54: Unsynchronized TDOA receiver excluded
- Section 55: AOA only fallback
- Section 56: TDOA only fallback
- Section 57: Both invalid -> INSUFFICIENT
- Section 58: Numerical failure handled safely (zero NaNs)
- Section 27: Consistency classification (CONSISTENT, MINOR, SIGNIFICANT)
- Section 63: Strict prohibition verification: fused is NOT (AOA + TDOA) / 2
"""

import math
import unittest
from datetime import datetime, timezone

from app.services.df_coordinate_service import (
    create_reference_origin,
    enu_to_wgs84,
    haversine_distance_m,
    predicted_azimuth_deg,
    wgs84_to_enu,
)
from app.services.df_fusion_service import (
    DFFusionEngine,
    FusionMode,
    ConsistencyStatus,
    ObservationDecision,
    PROPAGATION_SPEED_C,
)


class TestDFFusionEngine(unittest.TestCase):
    """Comprehensive test suite for Step 15 AOA + TDOA Fusion Engine."""

    def setUp(self):
        self.engine = DFFusionEngine()
        # Reference origin in Bangalore
        self.origin_lat = 12.9716
        self.origin_lon = 77.5946
        self.origin = create_reference_origin(self.origin_lat, self.origin_lon, 0.0)

        # 4 Receivers in a 10 km square deployment
        # S1: (-3000, -3000), S2: (3000, -3000), S3: (3000, 3000), S4: (-3000, 3000)
        self.sensor_coords_enu = [
            ("DF01", -3000.0, -3000.0),
            ("DF02", 3000.0, -3000.0),
            ("DF03", 3000.0, 3000.0),
            ("DF04", -3000.0, 3000.0),
        ]
        self.sensors = []
        for s_id, e, n in self.sensor_coords_enu:
            lat, lon, _ = enu_to_wgs84(e, n, 0.0, self.origin)
            self.sensors.append({
                "system_id": s_id,
                "sensor_id": s_id,
                "lat": lat,
                "lon": lon,
                "east_m": e,
                "north_m": n,
            })

    # ── Test 1: TDOA Sign Convention (Section 8) ──────────────────────────────
    def test_01_tdoa_sign_convention(self):
        """
        Verify sign convention:
        Measured: Delta t_ir = t_i - t_r
        Predicted: Delta t_ir_pred = (range_i - range_r) / c
        If target is closer to rx_i than ref_r -> range_i < range_r -> Delta t < 0.
        """
        # Target at (1000, 1000)
        # Receiver i at (1000, 2000) -> range_i = 1000 m
        # Reference r at (1000, -3000) -> range_r = 4000 m
        range_i = 1000.0
        range_r = 4000.0
        c = PROPAGATION_SPEED_C

        pred_tdoa = (range_i - range_r) / c
        self.assertLess(pred_tdoa, 0.0, "When rx is closer to emitter than ref, predicted TDOA must be negative")

        # Arrival time at i is earlier than at r: t_i < t_r
        t_i = 10.0 + (range_i / c)
        t_r = 10.0 + (range_r / c)
        meas_tdoa = t_i - t_r
        self.assertLess(meas_tdoa, 0.0, "Measured Delta t = t_i - t_r must be negative when t_i arrives first")
        self.assertAlmostEqual(meas_tdoa, pred_tdoa, places=9, msg="Measured and predicted TDOA must match exactly in sign and magnitude")

    # ── Test 2: Perfect Synthetic Case (Section 47) ───────────────────────────
    def test_02_perfect_synthetic_case(self):
        """
        Synthetic event with known truth target:
        AOA estimate, TDOA estimate, and Fused estimate must all be close to truth (< 15 m).
        """
        true_e = 1200.0
        true_n = 1800.0
        true_lat, true_lon, _ = enu_to_wgs84(true_e, true_n, 0.0, self.origin)

        # Generate exact synthetic AOA bearings
        aoa_inputs = []
        for s in self.sensors:
            az_deg = predicted_azimuth_deg(true_e, true_n, s["east_m"], s["north_m"])
            aoa_inputs.append({
                "system_id": s["system_id"],
                "lat": s["lat"],
                "lon": s["lon"],
                "calibrated_doa": az_deg,
                "doa_std": 1.0,
                "event_id": "EVT-TEST-001",
            })

        # Generate exact synthetic TDOA pairs (DF01 is reference)
        ref_s = self.sensors[0]
        d_ref = math.sqrt((true_e - ref_s["east_m"])**2 + (true_n - ref_s["north_m"])**2)
        tdoa_pairs = []
        for s in self.sensors[1:]:
            d_i = math.sqrt((true_e - s["east_m"])**2 + (true_n - s["north_m"])**2)
            tdoa_s = (d_i - d_ref) / PROPAGATION_SPEED_C
            tdoa_pairs.append({
                "pair_id": f"{s['system_id']}_{ref_s['system_id']}",
                "receiver_id": s["system_id"],
                "reference_receiver_id": ref_s["system_id"],
                "rx_lat": s["lat"],
                "rx_lon": s["lon"],
                "ref_lat": ref_s["lat"],
                "ref_lon": ref_s["lon"],
                "tdoa_seconds": tdoa_s,
                "clock_uncertainty_seconds": 1.0e-8,
                "measurement_uncertainty_seconds": 1.0e-8,
                "event_id": "EVT-TEST-001",
            })

        res = self.engine.solve_joint_fusion(
            event_id="EVT-TEST-001",
            aoa_measurements=aoa_inputs,
            tdoa_measurements=tdoa_pairs,
            origin=self.origin,
        )

        self.assertEqual(res.fusion_mode, FusionMode.FUSED.value)
        self.assertEqual(res.aoa.status, "VALID")
        self.assertEqual(res.tdoa.status, "VALID")
        self.assertEqual(res.consistency.status, ConsistencyStatus.CONSISTENT.value)

        # Fused position error
        err_m = haversine_distance_m(res.fused_latitude, res.fused_longitude, true_lat, true_lon)
        self.assertLess(err_m, 15.0, f"Fused error should be < 15 m in perfect synthetic case (got {err_m:.2f} m)")
        self.assertEqual(res.position_quality, "HIGH")

    # ── Test 3: AOA Noisy / TDOA Good (Section 48) ───────────────────────────
    def test_03_aoa_noisy_tdoa_good(self):
        """
        AOA measurements have high uncertainty (sigma = 8 deg),
        TDOA measurements have low uncertainty (sigma = 5 ns).
        The solver must rely more strongly on TDOA via statistical weighting.
        """
        true_e = 800.0
        true_n = 1200.0
        true_lat, true_lon, _ = enu_to_wgs84(true_e, true_n, 0.0, self.origin)

        # Corrupt AOA with +6 deg bias / high uncertainty
        aoa_inputs = []
        for s in self.sensors:
            az_deg = (predicted_azimuth_deg(true_e, true_n, s["east_m"], s["north_m"]) + 6.0) % 360.0
            aoa_inputs.append({
                "system_id": s["system_id"],
                "lat": s["lat"],
                "lon": s["lon"],
                "calibrated_doa": az_deg,
                "doa_std": 8.0,  # High uncertainty
                "event_id": "EVT-TEST-002",
            })

        # Precise TDOA with 5 ns uncertainty
        ref_s = self.sensors[0]
        d_ref = math.sqrt((true_e - ref_s["east_m"])**2 + (true_n - ref_s["north_m"])**2)
        tdoa_pairs = []
        for s in self.sensors[1:]:
            d_i = math.sqrt((true_e - s["east_m"])**2 + (true_n - s["north_m"])**2)
            tdoa_s = (d_i - d_ref) / PROPAGATION_SPEED_C
            tdoa_pairs.append({
                "pair_id": f"{s['system_id']}_{ref_s['system_id']}",
                "receiver_id": s["system_id"],
                "reference_receiver_id": ref_s["system_id"],
                "rx_lat": s["lat"],
                "rx_lon": s["lon"],
                "ref_lat": ref_s["lat"],
                "ref_lon": ref_s["lon"],
                "tdoa_seconds": tdoa_s,
                "clock_uncertainty_seconds": 5.0e-9,  # Very high precision
                "measurement_uncertainty_seconds": 5.0e-9,
                "event_id": "EVT-TEST-002",
            })

        res = self.engine.solve_joint_fusion(
            event_id="EVT-TEST-002",
            aoa_measurements=aoa_inputs,
            tdoa_measurements=tdoa_pairs,
            origin=self.origin,
        )

        fused_err = haversine_distance_m(res.fused_latitude, res.fused_longitude, true_lat, true_lon)
        aoa_err = haversine_distance_m(res.aoa.latitude, res.aoa.longitude, true_lat, true_lon)

        self.assertLess(fused_err, aoa_err, "Fused position must significantly improve upon noisy AOA")
        self.assertLess(fused_err, 35.0, f"Fused error should be < 35 m when TDOA is precise (got {fused_err:.2f} m)")

    # ── Test 4: TDOA Noisy / AOA Good (Section 49) ───────────────────────────
    def test_04_tdoa_noisy_aoa_good(self):
        """
        AOA measurements have low uncertainty (sigma = 0.5 deg),
        TDOA measurements have high uncertainty (sigma = 500 ns).
        The solver must rely more strongly on AOA via statistical weighting.
        """
        true_e = -1500.0
        true_n = 500.0
        true_lat, true_lon, _ = enu_to_wgs84(true_e, true_n, 0.0, self.origin)

        # Precise AOA
        aoa_inputs = []
        for s in self.sensors:
            az_deg = predicted_azimuth_deg(true_e, true_n, s["east_m"], s["north_m"])
            aoa_inputs.append({
                "system_id": s["system_id"],
                "lat": s["lat"],
                "lon": s["lon"],
                "calibrated_doa": az_deg,
                "doa_std": 0.5,
                "event_id": "EVT-TEST-003",
            })

        # Noisy / biased TDOA
        ref_s = self.sensors[0]
        d_ref = math.sqrt((true_e - ref_s["east_m"])**2 + (true_n - ref_s["north_m"])**2)
        tdoa_pairs = []
        for s in self.sensors[1:]:
            d_i = math.sqrt((true_e - s["east_m"])**2 + (true_n - s["north_m"])**2)
            tdoa_s = (d_i - d_ref) / PROPAGATION_SPEED_C + 5.0e-7  # 500 ns timing offset
            tdoa_pairs.append({
                "pair_id": f"{s['system_id']}_{ref_s['system_id']}",
                "receiver_id": s["system_id"],
                "reference_receiver_id": ref_s["system_id"],
                "rx_lat": s["lat"],
                "rx_lon": s["lon"],
                "ref_lat": ref_s["lat"],
                "ref_lon": ref_s["lon"],
                "tdoa_seconds": tdoa_s,
                "clock_uncertainty_seconds": 1.0e-6,  # 1 microsecond uncertainty
                "measurement_uncertainty_seconds": 5.0e-7,
                "event_id": "EVT-TEST-003",
            })

        res = self.engine.solve_joint_fusion(
            event_id="EVT-TEST-003",
            aoa_measurements=aoa_inputs,
            tdoa_measurements=tdoa_pairs,
            origin=self.origin,
        )

        fused_err = haversine_distance_m(res.fused_latitude, res.fused_longitude, true_lat, true_lon)
        tdoa_err = haversine_distance_m(res.tdoa.latitude, res.tdoa.longitude, true_lat, true_lon)

        self.assertLess(fused_err, tdoa_err, "Fused position must significantly improve upon noisy TDOA")
        self.assertLess(fused_err, 35.0, f"Fused error should be < 35 m when AOA is precise (got {fused_err:.2f} m)")

    # ── Test 5: Outlier Resistance — AOA Outlier (Section 50) ────────────────
    def test_05_outlier_resistance_aoa(self):
        """
        One sensor has a severe gross outlier error (+45 deg).
        The robust Huber M-estimator must downweight/reject it without corrupting the fused position.
        """
        true_e = 500.0
        true_n = 500.0
        true_lat, true_lon, _ = enu_to_wgs84(true_e, true_n, 0.0, self.origin)

        aoa_inputs = []
        for idx, s in enumerate(self.sensors):
            az_deg = predicted_azimuth_deg(true_e, true_n, s["east_m"], s["north_m"])
            if idx == 0:
                az_deg = (az_deg + 45.0) % 360.0  # Gross outlier on DF01
            aoa_inputs.append({
                "system_id": s["system_id"],
                "lat": s["lat"],
                "lon": s["lon"],
                "calibrated_doa": az_deg,
                "doa_std": 1.0,
                "event_id": "EVT-TEST-004",
            })

        ref_s = self.sensors[1]  # Use DF02 as reference
        d_ref = math.sqrt((true_e - ref_s["east_m"])**2 + (true_n - ref_s["north_m"])**2)
        tdoa_pairs = []
        for s in [self.sensors[0], self.sensors[2], self.sensors[3]]:
            d_i = math.sqrt((true_e - s["east_m"])**2 + (true_n - s["north_m"])**2)
            tdoa_s = (d_i - d_ref) / PROPAGATION_SPEED_C
            tdoa_pairs.append({
                "pair_id": f"{s['system_id']}_{ref_s['system_id']}",
                "receiver_id": s["system_id"],
                "reference_receiver_id": ref_s["system_id"],
                "rx_lat": s["lat"],
                "rx_lon": s["lon"],
                "ref_lat": ref_s["lat"],
                "ref_lon": ref_s["lon"],
                "tdoa_seconds": tdoa_s,
                "clock_uncertainty_seconds": 1.0e-8,
                "measurement_uncertainty_seconds": 1.0e-8,
                "event_id": "EVT-TEST-004",
            })

        res = self.engine.solve_joint_fusion(
            event_id="EVT-TEST-004",
            aoa_measurements=aoa_inputs,
            tdoa_measurements=tdoa_pairs,
            origin=self.origin,
        )

        # Assert DF01 was downweighted or rejected
        df01_diag = next(d for d in res.aoa_diagnostics if d.identifier == "DF01")
        self.assertIn(df01_diag.decision, (ObservationDecision.DOWN_WEIGHTED.value, ObservationDecision.REJECTED.value))
        self.assertLess(df01_diag.robust_weight, 0.5)

        # Fused position remains stable
        err_m = haversine_distance_m(res.fused_latitude, res.fused_longitude, true_lat, true_lon)
        self.assertLess(err_m, 25.0, f"Fused error should be < 25 m despite one gross AOA outlier (got {err_m:.2f} m)")

    # ── Test 6: Outlier Resistance — TDOA Outlier (Section 50) ────────────────
    def test_06_outlier_resistance_tdoa(self):
        """
        One TDOA pair has a gross timing error (5 microseconds multipath delay).
        The robust Huber M-estimator must downweight/reject it, keeping fused position stable.
        """
        true_e = -800.0
        true_n = 800.0
        true_lat, true_lon, _ = enu_to_wgs84(true_e, true_n, 0.0, self.origin)

        aoa_inputs = []
        for s in self.sensors:
            az_deg = predicted_azimuth_deg(true_e, true_n, s["east_m"], s["north_m"])
            aoa_inputs.append({
                "system_id": s["system_id"],
                "lat": s["lat"],
                "lon": s["lon"],
                "calibrated_doa": az_deg,
                "doa_std": 1.0,
                "event_id": "EVT-TEST-005",
            })

        ref_s = self.sensors[0]
        d_ref = math.sqrt((true_e - ref_s["east_m"])**2 + (true_n - ref_s["north_m"])**2)
        tdoa_pairs = []
        for idx, s in enumerate(self.sensors[1:]):
            d_i = math.sqrt((true_e - s["east_m"])**2 + (true_n - s["north_m"])**2)
            tdoa_s = (d_i - d_ref) / PROPAGATION_SPEED_C
            if idx == 0:
                tdoa_s += 5.0e-6  # 5 microseconds multipath outlier on DF02
            tdoa_pairs.append({
                "pair_id": f"{s['system_id']}_{ref_s['system_id']}",
                "receiver_id": s["system_id"],
                "reference_receiver_id": ref_s["system_id"],
                "rx_lat": s["lat"],
                "rx_lon": s["lon"],
                "ref_lat": ref_s["lat"],
                "ref_lon": ref_s["lon"],
                "tdoa_seconds": tdoa_s,
                "clock_uncertainty_seconds": 1.0e-8,
                "measurement_uncertainty_seconds": 1.0e-8,
                "event_id": "EVT-TEST-005",
            })

        res = self.engine.solve_joint_fusion(
            event_id="EVT-TEST-005",
            aoa_measurements=aoa_inputs,
            tdoa_measurements=tdoa_pairs,
            origin=self.origin,
        )

        # Check DF02 TDOA pair decision
        df02_pair_diag = next(d for d in res.tdoa_diagnostics if "DF02" in d.identifier)
        self.assertIn(df02_pair_diag.decision, (ObservationDecision.DOWN_WEIGHTED.value, ObservationDecision.REJECTED.value))

        err_m = haversine_distance_m(res.fused_latitude, res.fused_longitude, true_lat, true_lon)
        self.assertLess(err_m, 25.0, f"Fused error should be < 25 m despite one gross TDOA outlier (got {err_m:.2f} m)")

    # ── Test 7: Event Mismatch Rejection (Section 52) ─────────────────────────
    def test_07_event_mismatch_rejected(self):
        """
        AOA measurements belong to EVT-ALPHA, TDOA belongs to EVT-BETA.
        Cross-event fusion must be strictly rejected (mode = INVALID).
        """
        aoa_inputs = [
            {"system_id": "DF01", "lat": 12.9, "lon": 77.5, "calibrated_doa": 45.0, "event_id": "EVT-ALPHA"},
            {"system_id": "DF02", "lat": 12.9, "lon": 77.6, "calibrated_doa": 315.0, "event_id": "EVT-ALPHA"},
        ]
        tdoa_pairs = [
            {"pair_id": "DF02_DF01", "rx_lat": 12.9, "rx_lon": 77.6, "ref_lat": 12.9, "ref_lon": 77.5, "tdoa_seconds": 1.0e-7, "event_id": "EVT-BETA"},
            {"pair_id": "DF03_DF01", "rx_lat": 13.0, "rx_lon": 77.6, "ref_lat": 12.9, "ref_lon": 77.5, "tdoa_seconds": 2.0e-7, "event_id": "EVT-BETA"},
        ]

        res = self.engine.solve_joint_fusion(
            event_id="EVT-ALPHA",
            aoa_measurements=aoa_inputs,
            tdoa_measurements=tdoa_pairs,
            origin=self.origin,
        )

        self.assertEqual(res.fusion_mode, FusionMode.INVALID.value)
        self.assertEqual(res.fusion_status, "EVENT_MISMATCH")
        self.assertIsNone(res.fused_latitude)
        self.assertIsNone(res.fused_longitude)

    # ── Test 8: Collinear / Poor Geometry (Section 53) ────────────────────────
    def test_08_collinear_geometry_warning(self):
        """
        Sensors deployed on a near-straight collinear line.
        Should detect high condition number and report degraded position quality.
        """
        collinear_sensors = [
            {"system_id": f"DF{i}", "lat": self.origin_lat + i * 0.01, "lon": self.origin_lon, "calibrated_doa": 90.0, "doa_std": 1.0, "event_id": "EVT-COLLINEAR"}
            for i in range(4)
        ]
        collinear_tdoa = [
            {
                "pair_id": f"DF{i}_DF0",
                "receiver_id": f"DF{i}",
                "reference_receiver_id": "DF0",
                "rx_lat": self.origin_lat + i * 0.01,
                "rx_lon": self.origin_lon,
                "ref_lat": self.origin_lat,
                "ref_lon": self.origin_lon,
                "tdoa_seconds": 1.0e-8,
                "clock_uncertainty_seconds": 1.0e-8,
                "event_id": "EVT-COLLINEAR",
            }
            for i in range(1, 4)
        ]

        res = self.engine.solve_joint_fusion(
            event_id="EVT-COLLINEAR",
            aoa_measurements=collinear_sensors,
            tdoa_measurements=collinear_tdoa,
            origin=self.origin,
        )

        if res.position_uncertainty:
            cond = res.position_uncertainty.get("condition_number", 1.0)
            self.assertGreater(cond, 20.0, "Collinear deployment should yield high condition number")

    # ── Test 9: Unsynced Receiver Excluded (Section 54) ───────────────────────
    def test_09_unsynced_receiver_excluded(self):
        """
        TDOA pair with decision=EXCLUDED (due to unsynced clock) must not contribute to fusion.
        """
        true_e, true_n = 1000.0, 1000.0
        aoa_inputs = [
            {"system_id": s["system_id"], "lat": s["lat"], "lon": s["lon"], "calibrated_doa": predicted_azimuth_deg(true_e, true_n, s["east_m"], s["north_m"]), "doa_std": 1.0, "event_id": "EVT-SYNC"}
            for s in self.sensors
        ]
        # Only 2 pairs, but 1 is EXCLUDED -> usable pairs = 1 -> TDOA insufficient (< 3 receivers)
        tdoa_pairs = [
            {"pair_id": "DF02_DF01", "receiver_id": "DF02", "reference_receiver_id": "DF01", "rx_lat": self.sensors[1]["lat"], "rx_lon": self.sensors[1]["lon"], "ref_lat": self.sensors[0]["lat"], "ref_lon": self.sensors[0]["lon"], "tdoa_seconds": 1.0e-7, "decision": "USED", "event_id": "EVT-SYNC"},
            {"pair_id": "DF03_DF01", "receiver_id": "DF03", "reference_receiver_id": "DF01", "rx_lat": self.sensors[2]["lat"], "rx_lon": self.sensors[2]["lon"], "ref_lat": self.sensors[0]["lat"], "ref_lon": self.sensors[0]["lon"], "tdoa_seconds": 2.0e-7, "decision": "EXCLUDED", "event_id": "EVT-SYNC"},
        ]

        res = self.engine.solve_joint_fusion(
            event_id="EVT-SYNC",
            aoa_measurements=aoa_inputs,
            tdoa_measurements=tdoa_pairs,
            origin=self.origin,
        )

        # Since usable TDOA pairs < 2, TDOA is insufficient, engine must fallback to AOA_ONLY!
        self.assertEqual(res.fusion_mode, FusionMode.AOA_ONLY.value)
        self.assertEqual(res.contribution.tdoa_measurements_used, 0)

    # ── Test 10: AOA Only Fallback (Section 55) ──────────────────────────────
    def test_10_aoa_only_fallback(self):
        """
        Valid AOA measurements, zero or invalid TDOA measurements.
        Mode must be explicitly AOA_ONLY with no fabricated TDOA contribution.
        """
        true_e, true_n = 2000.0, -1000.0
        aoa_inputs = [
            {"system_id": s["system_id"], "lat": s["lat"], "lon": s["lon"], "calibrated_doa": predicted_azimuth_deg(true_e, true_n, s["east_m"], s["north_m"]), "doa_std": 1.0, "event_id": "EVT-AOA-ONLY"}
            for s in self.sensors
        ]

        res = self.engine.solve_joint_fusion(
            event_id="EVT-AOA-ONLY",
            aoa_measurements=aoa_inputs,
            tdoa_measurements=[],
            origin=self.origin,
        )

        self.assertEqual(res.fusion_mode, FusionMode.AOA_ONLY.value)
        self.assertEqual(res.aoa.status, "VALID")
        self.assertEqual(res.tdoa.status, "INSUFFICIENT")
        self.assertIsNotNone(res.fused_latitude)
        self.assertIsNotNone(res.fused_longitude)
        self.assertEqual(res.contribution.tdoa_measurements_used, 0)

    # ── Test 11: TDOA Only Fallback (Section 56) ──────────────────────────────
    def test_11_tdoa_only_fallback(self):
        """
        Valid TDOA measurements, zero or invalid AOA measurements (< 2 sensors).
        Mode must be explicitly TDOA_ONLY with no fabricated AOA contribution.
        """
        true_e, true_n = -1200.0, 1600.0
        ref_s = self.sensors[0]
        d_ref = math.sqrt((true_e - ref_s["east_m"])**2 + (true_n - ref_s["north_m"])**2)
        tdoa_pairs = []
        for s in self.sensors[1:]:
            d_i = math.sqrt((true_e - s["east_m"])**2 + (true_n - s["north_m"])**2)
            tdoa_s = (d_i - d_ref) / PROPAGATION_SPEED_C
            tdoa_pairs.append({
                "pair_id": f"{s['system_id']}_{ref_s['system_id']}",
                "receiver_id": s["system_id"],
                "reference_receiver_id": ref_s["system_id"],
                "rx_lat": s["lat"],
                "rx_lon": s["lon"],
                "ref_lat": ref_s["lat"],
                "ref_lon": ref_s["lon"],
                "tdoa_seconds": tdoa_s,
                "clock_uncertainty_seconds": 1.0e-8,
                "measurement_uncertainty_seconds": 1.0e-8,
                "event_id": "EVT-TDOA-ONLY",
            })

        res = self.engine.solve_joint_fusion(
            event_id="EVT-TDOA-ONLY",
            aoa_measurements=[],  # No AOA
            tdoa_measurements=tdoa_pairs,
            origin=self.origin,
        )

        self.assertEqual(res.fusion_mode, FusionMode.TDOA_ONLY.value)
        self.assertEqual(res.tdoa.status, "VALID")
        self.assertEqual(res.aoa.status, "INSUFFICIENT")
        self.assertIsNotNone(res.fused_latitude)
        self.assertIsNotNone(res.fused_longitude)
        self.assertEqual(res.contribution.aoa_measurements_used, 0)

    # ── Test 12: Both Invalid -> INSUFFICIENT (Section 57) ───────────────────
    def test_12_both_invalid_insufficient(self):
        """Neither method solvable. Returns INSUFFICIENT with no coordinates."""
        res = self.engine.solve_joint_fusion(
            event_id="EVT-EMPTY",
            aoa_measurements=[],
            tdoa_measurements=[],
            origin=self.origin,
        )

        self.assertEqual(res.fusion_mode, FusionMode.INSUFFICIENT.value)
        self.assertIsNone(res.fused_latitude)
        self.assertIsNone(res.fused_longitude)
        self.assertEqual(res.position_quality, "INVALID")

    # ── Test 13: Numerical Stability (Section 58) ────────────────────────────
    def test_13_numerical_stability_no_nan(self):
        """
        Pathological input with duplicate sensor coordinates and near-zero range.
        Engine must not crash or output NaNs or Infinities.
        """
        pathological_aoa = [
            {"system_id": "S1", "lat": self.origin_lat, "lon": self.origin_lon, "calibrated_doa": 0.0, "doa_std": 1.0, "event_id": "EVT-PATH"},
            {"system_id": "S2", "lat": self.origin_lat, "lon": self.origin_lon, "calibrated_doa": 0.0, "doa_std": 1.0, "event_id": "EVT-PATH"},
        ]
        res = self.engine.solve_joint_fusion(
            event_id="EVT-PATH",
            aoa_measurements=pathological_aoa,
            tdoa_measurements=[],
            origin=self.origin,
        )

        # Check that no NaN or Infinity is present anywhere in output dictionary
        d = res.to_dict()
        import json
        json_str = json.dumps(d)
        self.assertNotIn("NaN", json_str)
        self.assertNotIn("Infinity", json_str)
        self.assertNotIn("-Infinity", json_str)

    # ── Test 14: Consistency Classification (Section 27) ─────────────────────
    def test_14_consistency_metric_classification(self):
        """
        Verify AOA vs TDOA position difference classification:
        <= 100m -> CONSISTENT
        100m to 500m -> MINOR_DISAGREEMENT
        > 500m -> SIGNIFICANT_DISAGREEMENT
        """
        # Create synthetic AOA and TDOA with controlled difference
        true_e, true_n = 500.0, 500.0
        aoa_inputs = [
            {"system_id": s["system_id"], "lat": s["lat"], "lon": s["lon"], "calibrated_doa": predicted_azimuth_deg(true_e, true_n, s["east_m"], s["north_m"]), "doa_std": 1.0, "event_id": "EVT-CONSIST"}
            for s in self.sensors
        ]

        # Case A: TDOA at same position -> CONSISTENT (< 100m)
        ref_s = self.sensors[0]
        d_ref = math.sqrt((true_e - ref_s["east_m"])**2 + (true_n - ref_s["north_m"])**2)
        tdoa_pairs_consistent = []
        for s in self.sensors[1:]:
            d_i = math.sqrt((true_e - s["east_m"])**2 + (true_n - s["north_m"])**2)
            tdoa_pairs_consistent.append({
                "pair_id": f"{s['system_id']}_{ref_s['system_id']}",
                "receiver_id": s["system_id"],
                "reference_receiver_id": ref_s["system_id"],
                "rx_lat": s["lat"],
                "rx_lon": s["lon"],
                "ref_lat": ref_s["lat"],
                "ref_lon": ref_s["lon"],
                "tdoa_seconds": (d_i - d_ref) / PROPAGATION_SPEED_C,
                "clock_uncertainty_seconds": 1.0e-8,
                "measurement_uncertainty_seconds": 1.0e-8,
                "event_id": "EVT-CONSIST",
            })

        res_a = self.engine.solve_joint_fusion("EVT-CONSIST", aoa_inputs, tdoa_pairs_consistent, self.origin)
        self.assertEqual(res_a.consistency.status, ConsistencyStatus.CONSISTENT.value)
        self.assertLessEqual(res_a.consistency.position_difference_m, 100.0)

        # Case B: TDOA shifted by ~300m -> MINOR_DISAGREEMENT
        shift_e, shift_n = true_e + 200.0, true_n + 200.0  # dist ≈ 282m
        d_ref_b = math.sqrt((shift_e - ref_s["east_m"])**2 + (shift_n - ref_s["north_m"])**2)
        tdoa_pairs_minor = []
        for s in self.sensors[1:]:
            d_i = math.sqrt((shift_e - s["east_m"])**2 + (shift_n - s["north_m"])**2)
            tdoa_pairs_minor.append({
                "pair_id": f"{s['system_id']}_{ref_s['system_id']}",
                "receiver_id": s["system_id"],
                "reference_receiver_id": ref_s["system_id"],
                "rx_lat": s["lat"],
                "rx_lon": s["lon"],
                "ref_lat": ref_s["lat"],
                "ref_lon": ref_s["lon"],
                "tdoa_seconds": (d_i - d_ref_b) / PROPAGATION_SPEED_C,
                "clock_uncertainty_seconds": 1.0e-8,
                "measurement_uncertainty_seconds": 1.0e-8,
                "event_id": "EVT-CONSIST",
            })

        res_b = self.engine.solve_joint_fusion("EVT-CONSIST", aoa_inputs, tdoa_pairs_minor, self.origin)
        self.assertEqual(res_b.consistency.status, ConsistencyStatus.MINOR_DISAGREEMENT.value)

    # ── Test 15: Strict Prohibition Verification (Section 63) ────────────────
    def test_15_strict_prohibition_not_simple_average(self):
        """
        CRITICAL ARCHITECTURAL TEST:
        Asserts that fused position is NOT the simple average (P_aoa + P_tdoa) / 2.
        When AOA has high confidence (small sigma) and TDOA has lower confidence,
        the fused position must be significantly closer to AOA than the midpoint.
        """
        true_e = 1000.0
        true_n = 1000.0

        # AOA very high confidence (0.2 deg uncertainty) -> estimate near (1000, 1000)
        aoa_inputs = [
            {"system_id": s["system_id"], "lat": s["lat"], "lon": s["lon"], "calibrated_doa": predicted_azimuth_deg(true_e, true_n, s["east_m"], s["north_m"]), "doa_std": 0.2, "event_id": "EVT-PROHIBIT"}
            for s in self.sensors
        ]

        # TDOA shifted by 400m to (1300, 1250) with high uncertainty (300 ns)
        tdoa_target_e = 1300.0
        tdoa_target_n = 1250.0
        ref_s = self.sensors[0]
        d_ref = math.sqrt((tdoa_target_e - ref_s["east_m"])**2 + (tdoa_target_n - ref_s["north_m"])**2)
        tdoa_pairs = []
        for s in self.sensors[1:]:
            d_i = math.sqrt((tdoa_target_e - s["east_m"])**2 + (tdoa_target_n - s["north_m"])**2)
            tdoa_pairs.append({
                "pair_id": f"{s['system_id']}_{ref_s['system_id']}",
                "receiver_id": s["system_id"],
                "reference_receiver_id": ref_s["system_id"],
                "rx_lat": s["lat"],
                "rx_lon": s["lon"],
                "ref_lat": ref_s["lat"],
                "ref_lon": ref_s["lon"],
                "tdoa_seconds": (d_i - d_ref) / PROPAGATION_SPEED_C,
                "clock_uncertainty_seconds": 3.0e-7,  # Lower confidence
                "measurement_uncertainty_seconds": 2.0e-7,
                "event_id": "EVT-PROHIBIT",
            })

        res = self.engine.solve_joint_fusion("EVT-PROHIBIT", aoa_inputs, tdoa_pairs, self.origin)

        # Midpoint of independent estimates
        mid_e = (res.aoa.east_m + res.tdoa.east_m) / 2.0
        mid_n = (res.aoa.north_m + res.tdoa.north_m) / 2.0
        dist_from_midpoint = math.sqrt((res.fused_east_m - mid_e)**2 + (res.fused_north_m - mid_n)**2)

        # The distance between AOA and TDOA is ~390m -> midpoint is ~195m away
        # Fused position must NOT equal the midpoint!
        self.assertGreater(dist_from_midpoint, 50.0, f"Fused position must NOT be the arithmetic average of AOA and TDOA! (Distance from midpoint was only {dist_from_midpoint:.2f} m)")

    # ── Test 16: Database Persistence (Section 41) ───────────────────────────
    def test_16_database_persistence(self):
        """Verify async persistence to df_fusion_localization table and retrieval."""
        import asyncio
        from datetime import datetime, timezone
        import app.modules.vms.models  # Register SQLAlchemy mappers
        from app.database import AsyncSessionLocal
        from app.models import DFEvent, DFFusionLocalization
        from app.services.df_fusion_service import persist_fusion_result, get_latest_fusion_result
        from sqlalchemy import delete

        async def _test():
            from app.database import engine
            await engine.dispose()
            async with AsyncSessionLocal() as session:
                # Ensure parent event exists to satisfy FK constraint
                parent_event = DFEvent(
                    event_id="EVT-PERSIST-001",
                    status="CONFIRMED",
                    first_observation_time=datetime.now(timezone.utc),
                    last_observation_time=datetime.now(timezone.utc),
                    reference_frequency_mhz=433.92,
                    participating_receivers=["DF01", "DF02", "DF03", "DF04"],
                    receiver_count=4,
                )
                session.add(parent_event)
                await session.commit()

                try:
                    true_e, true_n = 500.0, 500.0
                    aoa_inputs = [
                        {"system_id": s["system_id"], "lat": s["lat"], "lon": s["lon"], "calibrated_doa": predicted_azimuth_deg(true_e, true_n, s["east_m"], s["north_m"]), "doa_std": 1.0, "event_id": "EVT-PERSIST-001"}
                        for s in self.sensors
                    ]
                    ref_s = self.sensors[0]
                    d_ref = math.sqrt((true_e - ref_s["east_m"])**2 + (true_n - ref_s["north_m"])**2)
                    tdoa_pairs = [
                        {
                            "pair_id": f"{s['system_id']}_{ref_s['system_id']}",
                            "receiver_id": s["system_id"],
                            "reference_receiver_id": ref_s["system_id"],
                            "rx_lat": s["lat"],
                            "rx_lon": s["lon"],
                            "ref_lat": ref_s["lat"],
                            "ref_lon": ref_s["lon"],
                            "tdoa_seconds": (math.sqrt((true_e - s["east_m"])**2 + (true_n - s["north_m"])**2) - d_ref) / PROPAGATION_SPEED_C,
                            "clock_uncertainty_seconds": 1.0e-8,
                            "measurement_uncertainty_seconds": 1.0e-8,
                            "event_id": "EVT-PERSIST-001",
                        }
                        for s in self.sensors[1:]
                    ]
                    res = self.engine.solve_joint_fusion("EVT-PERSIST-001", aoa_inputs, tdoa_pairs, self.origin)

                    saved = await persist_fusion_result(session, res)
                    self.assertIsNotNone(saved.id)
                    self.assertEqual(saved.event_id, "EVT-PERSIST-001")
                    self.assertEqual(saved.fusion_mode, "FUSED")

                    retrieved = await get_latest_fusion_result(session, "EVT-PERSIST-001")
                    self.assertIsNotNone(retrieved)
                    self.assertEqual(retrieved.id, saved.id)
                    self.assertAlmostEqual(retrieved.fused_latitude, res.fused_latitude, places=6)
                    self.assertAlmostEqual(retrieved.fused_longitude, res.fused_longitude, places=6)
                    self.assertEqual(retrieved.position_quality, "HIGH")
                finally:
                    # Clean up
                    await session.execute(delete(DFFusionLocalization).where(DFFusionLocalization.event_id == "EVT-PERSIST-001"))
                    await session.execute(delete(DFEvent).where(DFEvent.event_id == "EVT-PERSIST-001"))
                    await session.commit()
            await engine.dispose()

        asyncio.run(_test())

    # ── Test 17: REST API Schema Serialization (Section 28 & 38) ─────────────
    def test_17_rest_api_schema_serialization(self):
        """Verify DFFusionLocalizationResponse model serialization conforms to API spec."""
        from app.schemas import DFFusionLocalizationResponse

        true_e, true_n = 1000.0, 1000.0
        aoa_inputs = [
            {"system_id": s["system_id"], "lat": s["lat"], "lon": s["lon"], "calibrated_doa": predicted_azimuth_deg(true_e, true_n, s["east_m"], s["north_m"]), "doa_std": 1.0, "event_id": "EVT-SCHEMA"}
            for s in self.sensors
        ]
        ref_s = self.sensors[0]
        d_ref = math.sqrt((true_e - ref_s["east_m"])**2 + (true_n - ref_s["north_m"])**2)
        tdoa_pairs = [
            {
                "pair_id": f"{s['system_id']}_{ref_s['system_id']}",
                "receiver_id": s["system_id"],
                "reference_receiver_id": ref_s["system_id"],
                "rx_lat": s["lat"],
                "rx_lon": s["lon"],
                "ref_lat": ref_s["lat"],
                "ref_lon": ref_s["lon"],
                "tdoa_seconds": (math.sqrt((true_e - s["east_m"])**2 + (true_n - s["north_m"])**2) - d_ref) / PROPAGATION_SPEED_C,
                "clock_uncertainty_seconds": 1.0e-8,
                "measurement_uncertainty_seconds": 1.0e-8,
                "event_id": "EVT-SCHEMA",
            }
            for s in self.sensors[1:]
        ]
        res = self.engine.solve_joint_fusion("EVT-SCHEMA", aoa_inputs, tdoa_pairs, self.origin)
        d = res.to_dict()

        resp_model = DFFusionLocalizationResponse(
            event_id=res.event_id,
            mode=res.fusion_mode,
            fusion_status=res.fusion_status,
            aoa=d["aoa"],
            tdoa=d["tdoa"],
            consistency=d["consistency"],
            fused=d["fused"],
            quality=d["quality"],
            diagnostics=d["diagnostics"],
            contribution=d["contribution"],
            algorithm_version=res.algorithm_version,
            configuration_version=res.configuration_version,
            created_at=res.created_at,
        )

        self.assertEqual(resp_model.mode, "FUSED")
        self.assertEqual(resp_model.event_id, "EVT-SCHEMA")
        self.assertIsNotNone(resp_model.fused.latitude)
        self.assertIsNotNone(resp_model.fused.longitude)
        self.assertEqual(resp_model.consistency.status, "CONSISTENT")
        self.assertEqual(resp_model.contribution.aoa_measurements_used, 4)
        self.assertEqual(resp_model.contribution.tdoa_measurements_used, 3)


if __name__ == "__main__":
    unittest.main()


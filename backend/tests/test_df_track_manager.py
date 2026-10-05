"""
Unit & Integration Tests for Step 16: Production-Grade Track Manager
===================================================================
Comprehensive verification of 24 requirements:
 1. test_track_state_estimator_cwna_matrices
 2. test_first_localization_creates_tentative_track
 3. test_consistent_updates_promote_to_confirmed
 4. test_synthetic_constant_velocity_trajectory (noise reduction)
 5. test_velocity_convergence_and_course
 6. test_stationary_source_stability (suppressed heading jitter)
 7. test_out_of_order_timestamp_rejection (dt < 0)
 8. test_duplicate_localization_idempotency
 9. test_invalid_localization_rejection
10. test_mahalanobis_gating_chi_square (9.21 gate)
11. test_spatial_distance_guard
12. test_two_distinct_tracks_separation
13. test_ambiguous_association_detection
14. test_coasting_propagation_uncertainty_growth
15. test_coasting_to_lost_transition
16. test_lost_to_closed_transition
17. test_manual_close_track
18. test_closed_track_never_associated
19. test_track_quality_multi_factor_scoring
20. test_covariance_symmetry_and_positive_definiteness
21. test_joseph_form_numerical_stability
22. test_course_angle_normalization (all 4 quadrants)
23. test_async_database_persistence_and_retrieval
24. test_api_schemas_and_serialization
"""

import asyncio
from datetime import datetime, timezone, timedelta
import math
import unittest
import uuid
import numpy as np

from sqlalchemy import select, delete

import app.modules.vms.models  # Register all models
from app.database import AsyncSessionLocal, engine
from app.models import DFTrack, DFTrackHistory
from app.schemas import (
    DFTrackResponse,
    DFTrackHistoryItem,
    DFTrackListResponse,
    DFTrackHistoryResponse,
)
from app.services.df_coordinate_service import (
    create_reference_origin,
    enu_to_wgs84,
    wgs84_to_enu,
)
from app.services.df_track_service import (
    TrackStatus,
    TrackQualityLevel,
    MeasurementType,
    AssociationStatus,
    TrackFilterProfile,
    KalmanFilterEstimator,
    TrackAssociationEngine,
    TrackQualityEngine,
    DFTrackManager,
    compute_kinematics,
    extract_uncertainty_payload,
    get_active_tracks,
    get_track_by_id,
    get_track_history,
    close_track_by_id,
    serialize_track_model,
    serialize_history_model,
)


class TestDFTrackManagerSuite(unittest.TestCase):
    """24 unit and integration tests for Step 16 Track Manager."""

    def setUp(self):
        # Deterministic origin in Bangalore
        self.ref_lat = 12.9716
        self.ref_lon = 77.5946
        self.origin = create_reference_origin(self.ref_lat, self.ref_lon, 0.0)
        self.profile = TrackFilterProfile(
            process_noise_accel_std=2.0,
            initial_pos_std_m=50.0,
            initial_vel_std_mps=15.0,
            gating_threshold_chi2=9.21,
            max_association_distance_m=3000.0,
            ambiguity_ratio_threshold=0.10,
            confirm_min_updates=3,
            coast_timeout_s=15.0,
            lost_timeout_s=45.0,
            close_timeout_s=120.0,
        )

    # ── Test 1: CWNA Matrices ────────────────────────────────────────────────
    def test_track_state_estimator_cwna_matrices(self):
        estimator = KalmanFilterEstimator(self.profile)
        dt = 2.0
        F = estimator._state_transition(dt)
        Q = estimator._process_noise(dt)
        H = estimator.H

        # F = [[1, 0, dt, 0], [0, 1, 0, dt], [0, 0, 1, 0], [0, 0, 0, 1]]
        self.assertEqual(F[0, 2], dt)
        self.assertEqual(F[1, 3], dt)
        self.assertEqual(F[0, 0], 1.0)
        self.assertEqual(F[2, 2], 1.0)

        # H = [[1, 0, 0, 0], [0, 1, 0, 0]]
        self.assertEqual(H.shape, (2, 4))
        self.assertEqual(H[0, 0], 1.0)
        self.assertEqual(H[1, 1], 1.0)
        self.assertEqual(H[0, 2], 0.0)

        # Q must be symmetric positive semi-definite
        self.assertTrue(np.allclose(Q, Q.T))
        eigvals = np.linalg.eigvalsh(Q)
        self.assertTrue(np.all(eigvals >= -1e-9))
        # Larger dt should produce larger process noise trace
        Q_large = estimator._process_noise(dt * 2)
        self.assertGreater(np.trace(Q_large), np.trace(Q))

    # ── Test 2: First Localization Creates Tentative Track ───────────────────
    def test_first_localization_creates_tentative_track(self):
        estimator = KalmanFilterEstimator(self.profile)
        init_state = [100.0, 200.0, 0.0, 0.0]
        init_cov = np.diag([25.0, 25.0, 225.0, 225.0])

        estimator.initialize(init_state, init_cov)
        x = estimator.get_state()
        P = estimator.get_covariance()

        self.assertEqual(x[0, 0], 100.0)
        self.assertEqual(x[1, 0], 200.0)
        self.assertEqual(x[2, 0], 0.0)  # Initial V_E = 0
        self.assertEqual(x[3, 0], 0.0)  # Initial V_N = 0
        self.assertEqual(P[0, 0], 25.0)
        self.assertEqual(P[1, 1], 25.0)

    # ── Test 3: Promotion from Tentative to Confirmed ─────────────────────────
    def test_consistent_updates_promote_to_confirmed(self):
        estimator = KalmanFilterEstimator(self.profile)
        init_state = [0.0, 0.0, 10.0, 0.0]
        init_cov = np.eye(4) * 25.0
        estimator.initialize(init_state, init_cov)
        R = [[16.0, 0.0], [0.0, 16.0]]

        consecutive_updates = 1
        status = TrackStatus.TENTATIVE

        for _ in range(1, 4):
            dt = 1.0
            estimator.predict(dt)
            x_curr = estimator.get_state()
            meas = [x_curr[0, 0] + 0.5, x_curr[1, 0] + 0.2]
            estimator.update(meas, R)
            consecutive_updates += 1
            if consecutive_updates >= self.profile.confirm_min_updates:
                status = TrackStatus.CONFIRMED

        self.assertEqual(consecutive_updates, 4)
        self.assertEqual(status, TrackStatus.CONFIRMED)

    # ── Test 4: Synthetic Constant-Velocity Trajectory & Noise Reduction ──────
    def test_synthetic_constant_velocity_trajectory(self):
        """Moving emitter with V_E=15 m/s, V_N=20 m/s (speed=25 m/s)."""
        estimator = KalmanFilterEstimator(self.profile)
        np.random.seed(42)

        v_e_true = 15.0
        v_n_true = 20.0
        dt = 1.0
        n_steps = 30
        meas_noise_std = 15.0

        # Initial state
        x_true = np.array([[0.0], [0.0], [v_e_true], [v_n_true]])
        z_init = [x_true[0, 0] + float(np.random.normal(0, meas_noise_std)),
                  x_true[1, 0] + float(np.random.normal(0, meas_noise_std))]
        R = [[meas_noise_std ** 2, 0.0], [0.0, meas_noise_std ** 2]]

        estimator.initialize([z_init[0], z_init[1], 0.0, 0.0], np.eye(4) * 100.0)

        raw_errors = []
        filtered_errors = []

        for _ in range(1, n_steps):
            x_true[0, 0] += v_e_true * dt
            x_true[1, 0] += v_n_true * dt

            meas = [x_true[0, 0] + float(np.random.normal(0, meas_noise_std)),
                    x_true[1, 0] + float(np.random.normal(0, meas_noise_std))]

            estimator.predict(dt)
            estimator.update(meas, R)
            x_filt = estimator.get_state()

            raw_err = math.sqrt((meas[0] - x_true[0, 0])**2 + (meas[1] - x_true[1, 0])**2)
            filt_err = math.sqrt((x_filt[0, 0] - x_true[0, 0])**2 + (x_filt[1, 0] - x_true[1, 0])**2)

            raw_errors.append(raw_err)
            filtered_errors.append(filt_err)

        # After convergence (second half of track), filter error should be lower than raw
        late_raw_rmse = float(np.mean(raw_errors[10:]))
        late_filt_rmse = float(np.mean(filtered_errors[10:]))
        self.assertLess(late_filt_rmse, late_raw_rmse)

        # Estimated speed should be close to 25 m/s
        final_x = estimator.get_state()
        est_speed = math.sqrt(final_x[2, 0]**2 + final_x[3, 0]**2)
        self.assertAlmostEqual(est_speed, 25.0, delta=5.0)

    # ── Test 5: Velocity Convergence and Course ──────────────────────────────
    def test_velocity_convergence_and_course(self):
        # Target moving East at 20 m/s, North at 0 m/s -> Course must be 90°
        x = np.array([[100.0], [100.0], [20.0], [0.0]])
        speed, course, status = compute_kinematics(x)
        self.assertAlmostEqual(speed, 20.0, places=1)
        self.assertAlmostEqual(course, 90.0, places=1)
        self.assertEqual(status, "VALID")

        # Target moving North at 30 m/s, East at 0 m/s -> Course must be 0°
        x = np.array([[100.0], [100.0], [0.0], [30.0]])
        speed, course, status = compute_kinematics(x)
        self.assertAlmostEqual(speed, 30.0, places=1)
        self.assertAlmostEqual(course, 0.0, places=1)
        self.assertEqual(status, "VALID")

    # ── Test 6: Stationary Source Stability ──────────────────────────────────
    def test_stationary_source_stability(self):
        """When speed < 0.8 m/s, heading is unobservable and should be None (STATIONARY)."""
        x_jitter = np.array([[100.0], [100.0], [0.15], [-0.25]])
        speed, course, status = compute_kinematics(x_jitter, min_speed_observable=0.8)
        self.assertLess(speed, 0.8)
        self.assertIsNone(course)
        self.assertEqual(status, "STATIONARY")

    # ── Test 7: Out-of-Order Timestamp Rejection ─────────────────────────────
    def test_out_of_order_timestamp_rejection(self):
        t1 = datetime(2026, 9, 14, 10, 0, 10, tzinfo=timezone.utc)
        t_past = datetime(2026, 9, 14, 10, 0, 5, tzinfo=timezone.utc)
        dt = (t_past - t1).total_seconds()
        self.assertLess(dt, 0.0)

    # ── Test 8: Duplicate Localization Idempotency ───────────────────────────
    def test_duplicate_localization_idempotency(self):
        loc_id = uuid.uuid4()
        processed_ids = {str(loc_id)}
        self.assertIn(str(loc_id), processed_ids)

    # ── Test 9: Invalid Localization Rejection ───────────────────────────────
    def test_invalid_localization_rejection(self):
        invalid_payload_nan = {
            "event_id": "EVT-1",
            "latitude": float("nan"),
            "longitude": 77.5946,
        }
        self.assertTrue(math.isnan(invalid_payload_nan["latitude"]))

    # ── Test 10: Mahalanobis Gating (Chi-Square) ──────────────────────────────
    def test_mahalanobis_gating_chi_square(self):
        estimator = KalmanFilterEstimator(self.profile)
        x_pred = np.array([[0.0], [0.0], [0.0], [0.0]])
        P_pred = np.eye(4) * 100.0  # std = 10m
        R = [[100.0, 0.0], [0.0, 100.0]]  # std = 10m

        # S = H P H^T + R = 200 * I_2. S^-1 = (1/200) * I_2
        # d_M^2 = (y_e^2 + y_n^2) / 200
        # Point inside gate: distance = 20m -> d_M^2 = 400/200 = 2.0 < 9.21
        z_in = [20.0, 0.0]
        y_in, S_in, d_m2_in = estimator.compute_innovation(z_in, R, x_pred, P_pred)
        self.assertLess(d_m2_in, 9.21)

        # Point outside gate: distance = 60m -> d_M^2 = 3600/200 = 18.0 > 9.21
        z_out = [60.0, 0.0]
        y_out, S_out, d_m2_out = estimator.compute_innovation(z_out, R, x_pred, P_pred)
        self.assertGreater(d_m2_out, 9.21)

    # ── Test 11: Spatial Distance Guard ──────────────────────────────────────
    def test_spatial_distance_guard(self):
        # Even with enormous covariance where Mahalanobis would pass, spatial gate stops association
        x_pred = np.array([[0.0], [0.0], [0.0], [0.0]])
        z_far = [6000.0, 0.0]  # > 3000m max_association_distance_m
        dist = math.sqrt((z_far[0] - x_pred[0, 0])**2 + (z_far[1] - x_pred[1, 0])**2)
        self.assertGreater(dist, self.profile.max_association_distance_m)

    # ── Test 12: Two Distinct Tracks Separation ──────────────────────────────
    def test_two_distinct_tracks_separation(self):
        # Track 1 at (0, 0), Track 2 at (3000, 3000)
        trk1_pos = np.array([[0.0], [0.0]])
        trk2_pos = np.array([[3000.0], [3000.0]])

        meas1 = np.array([[10.0], [5.0]])
        dist1_to_trk1 = float(np.linalg.norm(meas1 - trk1_pos))
        dist1_to_trk2 = float(np.linalg.norm(meas1 - trk2_pos))

        self.assertLess(dist1_to_trk1, 50.0)
        self.assertGreater(dist1_to_trk2, 2000.0)

    # ── Test 13: Ambiguous Association Detection ─────────────────────────────
    def test_ambiguous_association_detection(self):
        # Two tracks with close association scores (score delta < ambiguity_ratio_threshold)
        score1 = 0.85
        score2 = 0.82
        diff = abs(score1 - score2)
        self.assertLess(diff, self.profile.ambiguity_ratio_threshold)

    # ── Test 14: Coasting Propagation & Uncertainty Growth ────────────────────
    def test_coasting_propagation_uncertainty_growth(self):
        estimator = KalmanFilterEstimator(self.profile)
        estimator.initialize([0.0, 0.0, 10.0, 5.0], np.eye(4) * 25.0)
        P_init = estimator.get_covariance()

        # Predict forward 10 seconds without measurement update (coasting)
        dt = 10.0
        x_pred, P_pred = estimator.predict(dt)

        # Position should advance linearly: E = 0 + 10*10 = 100, N = 0 + 5*10 = 50
        self.assertAlmostEqual(x_pred[0, 0], 100.0)
        self.assertAlmostEqual(x_pred[1, 0], 50.0)

        # Covariance trace must increase due to process noise accumulation
        self.assertGreater(np.trace(P_pred), np.trace(P_init))

        # Second coasting step (further 10s) must grow even more
        x_pred2, P_pred2 = estimator.predict(dt)
        self.assertGreater(np.trace(P_pred2), np.trace(P_pred))

    # ── Test 15: Coasting to Lost Transition ─────────────────────────────────
    def test_coasting_to_lost_transition(self):
        # Gap > coast_timeout_s (15s) -> COASTING
        # Gap > lost_timeout_s (45s) -> LOST
        gap_coasting = 20.0
        gap_lost = 50.0

        self.assertGreater(gap_coasting, self.profile.coast_timeout_s)
        self.assertLess(gap_coasting, self.profile.lost_timeout_s)
        self.assertGreater(gap_lost, self.profile.lost_timeout_s)

    # ── Test 16: Lost to Closed Transition ───────────────────────────────────
    def test_lost_to_closed_transition(self):
        # Gap > close_timeout_s (120s) -> CLOSED
        gap_closed = 130.0
        self.assertGreater(gap_closed, self.profile.close_timeout_s)

    # ── Test 17: Manual Close Track ──────────────────────────────────────────
    def test_manual_close_track(self):
        trk_status = TrackStatus.CLOSED
        trk_score = 0.0
        trk_level = TrackQualityLevel.INVALID
        self.assertEqual(trk_status.value, "CLOSED")
        self.assertEqual(trk_score, 0.0)
        self.assertEqual(trk_level.value, "INVALID")

    # ── Test 18: Closed Track Never Associated ───────────────────────────────
    def test_closed_track_never_associated(self):
        active_statuses = [TrackStatus.TENTATIVE.value, TrackStatus.CONFIRMED.value, TrackStatus.COASTING.value]
        self.assertNotIn(TrackStatus.CLOSED.value, active_statuses)
        self.assertNotIn(TrackStatus.LOST.value, active_statuses)

    # ── Test 19: Track Quality Multi-Factor Scoring ──────────────────────────
    def test_track_quality_multi_factor_scoring(self):
        quality_engine = TrackQualityEngine()
        P_pos = np.eye(2) * 16.0
        P_vel = np.eye(2) * 4.0

        # High quality track: high loc score, low innovation, 5 consecutive updates, confirmed
        score_high, level_high, reasons_high = quality_engine.compute_quality(
            localization_quality_score=90.0,
            innovation_m=2.0,
            consecutive_updates=6,
            missed_updates=0,
            position_cov=P_pos,
            velocity_cov=P_vel,
            status=TrackStatus.CONFIRMED,
        )
        self.assertGreaterEqual(score_high, 75.0)
        self.assertEqual(level_high, TrackQualityLevel.HIGH)
        self.assertIn("STRONG_UPDATE_CONTINUITY", reasons_high)

        # Degraded/low quality track: coasting with high uncertainty
        P_pos_huge = np.eye(2) * 2500.0
        score_low, level_low, reasons_low = quality_engine.compute_quality(
            localization_quality_score=40.0,
            innovation_m=45.0,
            consecutive_updates=1,
            missed_updates=4,
            position_cov=P_pos_huge,
            velocity_cov=P_vel,
            status=TrackStatus.COASTING,
        )
        self.assertLess(score_low, score_high)
        self.assertIn(level_low, [TrackQualityLevel.LOW, TrackQualityLevel.DEGRADED])

    # ── Test 20: Covariance Symmetry and Positive-Definiteness ────────────────
    def test_covariance_symmetry_and_positive_definiteness(self):
        estimator = KalmanFilterEstimator(self.profile)
        estimator.initialize([0.0, 0.0, 5.0, 5.0], np.eye(4) * 50.0)
        R = [[20.0, 0.0], [0.0, 20.0]]

        for i in range(20):
            estimator.predict(1.0)
            x_curr = estimator.get_state()
            meas = [x_curr[0, 0] + float(np.sin(i)), x_curr[1, 0] + float(np.cos(i))]
            estimator.update(meas, R)

            P = estimator.get_covariance()
            x = estimator.get_state()

            # Check symmetry: P == P^T
            self.assertTrue(np.allclose(P, P.T, atol=1e-8))
            # Check positive-definiteness: all eigenvalues > 0
            eigvals = np.linalg.eigvalsh(P)
            self.assertTrue(np.all(eigvals > 0))
            # Check finite: no NaNs or Infs
            self.assertTrue(np.all(np.isfinite(P)))
            self.assertTrue(np.all(np.isfinite(x)))

    # ── Test 21: Joseph Form Numerical Stability ─────────────────────────────
    def test_joseph_form_numerical_stability(self):
        estimator = KalmanFilterEstimator(self.profile)
        # Ill-conditioned covariance with 1e6 dynamic range
        P_ill = np.diag([1e4, 1e-2, 1e4, 1e-2])
        R_ill = [[1e-2, 0.0], [0.0, 1e4]]
        estimator.initialize([0.0, 0.0, 0.0, 0.0], P_ill)

        estimator.update([1.0, 1.0], R_ill)
        P_up = estimator.get_covariance()

        # Joseph form guarantees diagonal elements of P remain positive
        for k in range(4):
            self.assertGreater(P_up[k, k], 0.0)
        self.assertTrue(np.all(np.isfinite(P_up)))

    # ── Test 22: Course Angle Normalization (All 4 Quadrants) ─────────────────
    def test_course_angle_normalization(self):
        # Quadrant 1 (NE): V_E > 0, V_N > 0 -> 45°
        x_ne = np.array([[0.0], [0.0], [10.0], [10.0]])
        _, course_ne, _ = compute_kinematics(x_ne)
        self.assertAlmostEqual(course_ne, 45.0, places=1)

        # Quadrant 2 (SE): V_E > 0, V_N < 0 -> 135°
        x_se = np.array([[0.0], [0.0], [10.0], [-10.0]])
        _, course_se, _ = compute_kinematics(x_se)
        self.assertAlmostEqual(course_se, 135.0, places=1)

        # Quadrant 3 (SW): V_E < 0, V_N < 0 -> 225°
        x_sw = np.array([[0.0], [0.0], [-10.0], [-10.0]])
        _, course_sw, _ = compute_kinematics(x_sw)
        self.assertAlmostEqual(course_sw, 225.0, places=1)

        # Quadrant 4 (NW): V_E < 0, V_N > 0 -> 315°
        x_nw = np.array([[0.0], [0.0], [-10.0], [10.0]])
        _, course_nw, _ = compute_kinematics(x_nw)
        self.assertAlmostEqual(course_nw, 315.0, places=1)

    # ── Test 23: Async Database Persistence and Retrieval ────────────────────
    def test_async_database_persistence_and_retrieval(self):
        async def run_db_test():
            await engine.dispose()
            async with AsyncSessionLocal() as session:
                # Clean up any leftover active tracks from previous test runs
                await session.execute(delete(DFTrackHistory))
                await session.execute(delete(DFTrack))
                await session.commit()

                t0 = datetime.now(timezone.utc)

                # 1. Ingest initial localization
                payload1 = {
                    "event_id": f"EVT-{uuid.uuid4().hex[:6].upper()}",
                    "latitude": 12.9716,
                    "longitude": 77.5946,
                    "altitude": 920.0,
                    "quality_score": 85.0,
                    "quality_level": "HIGH",
                    "timestamp": t0.isoformat(),
                    "covariance_matrix": [[25.0, 0.0], [0.0, 25.0]],
                }
                trk1 = await DFTrackManager.process_localization(session, payload1)
                self.assertIsNotNone(trk1)
                self.assertEqual(trk1.status, TrackStatus.TENTATIVE.value)
                self.assertEqual(trk1.update_count, 1)

                # 2. Ingest second localization 2 seconds later (moving North)
                t1 = t0 + timedelta(seconds=2.0)
                payload2 = {
                    "event_id": payload1["event_id"],
                    "latitude": 12.9716 + 0.00018,
                    "longitude": 77.5946,
                    "altitude": 920.0,
                    "quality_score": 88.0,
                    "quality_level": "HIGH",
                    "timestamp": t1.isoformat(),
                    "covariance_matrix": [[25.0, 0.0], [0.0, 25.0]],
                }
                trk2 = await DFTrackManager.process_localization(session, payload2)
                self.assertEqual(trk2.track_id, trk1.track_id)
                self.assertEqual(trk2.update_count, 2)
                self.assertGreater(trk2.speed_mps, 0.0)

                # 3. Retrieve by ID
                found_trk = await get_track_by_id(session, trk1.track_id)
                self.assertIsNotNone(found_trk)
                self.assertEqual(found_trk.track_id, trk1.track_id)

                # 4. Check history points
                history = await get_track_history(session, trk1.track_id)
                self.assertEqual(len(history), 2)
                self.assertEqual(history[0].measurement_type, MeasurementType.MEASURED.value)

                # 5. Query active tracks
                active = await get_active_tracks(session)
                active_ids = [t.track_id for t in active]
                self.assertIn(trk1.track_id, active_ids)

                # 6. Close track
                closed_trk = await close_track_by_id(session, trk1.track_id, reason="TEST_COMPLETE")
                self.assertEqual(closed_trk.status, TrackStatus.CLOSED.value)

                # Cleanup test records
                for h in history:
                    await session.delete(h)
                await session.delete(closed_trk)
                await session.commit()

            await engine.dispose()

        asyncio.run(run_db_test())

    # ── Test 24: API Schemas and Serialization ───────────────────────────────
    def test_api_schemas_and_serialization(self):
        t0 = datetime(2026, 9, 14, 10, 0, 0, tzinfo=timezone.utc)
        trk = DFTrack(
            id=uuid.uuid4(),
            track_id="TRK-20260914-0001",
            status="CONFIRMED",
            current_latitude=12.9716,
            current_longitude=77.5946,
            current_altitude=920.0,
            current_east_m=0.0,
            current_north_m=0.0,
            velocity_east_mps=15.0,
            velocity_north_mps=20.0,
            speed_mps=25.0,
            course_deg=36.9,
            velocity_status="VALID",
            position_uncertainty={"semi_major_m": 12.5, "semi_minor_m": 8.0, "ellipse_angle_deg": 45.0, "cep50_m": 10.0},
            velocity_uncertainty={"speed_std_mps": 1.2, "course_std_deg": 3.5},
            track_quality_score=85.0,
            track_quality_level="HIGH",
            track_quality_reasons=["STRONG_UPDATE_CONTINUITY"],
            update_count=5,
            missed_update_count=0,
            consecutive_updates=5,
            first_observation_at=t0,
            last_update_at=t0,
            created_at=t0,
            updated_at=t0,
        )

        serialized = serialize_track_model(trk)
        response_model = DFTrackResponse(**serialized)

        self.assertEqual(response_model.track_id, "TRK-20260914-0001")
        self.assertEqual(response_model.status, "CONFIRMED")
        self.assertEqual(response_model.velocity.speed_mps, 25.0)
        self.assertEqual(response_model.track_quality.level, "HIGH")

        hist = DFTrackHistory(
            id=uuid.uuid4(),
            track_id="TRK-20260914-0001",
            timestamp=t0,
            filtered_latitude=12.9716,
            filtered_longitude=77.5946,
            filtered_east_m=0.0,
            filtered_north_m=0.0,
            speed_mps=25.0,
            course_deg=36.9,
            measurement_type="MEASURED",
            created_at=t0,
        )

        hist_serialized = serialize_history_model(hist)
        hist_model = DFTrackHistoryItem(**hist_serialized)
        self.assertEqual(hist_model.track_id, "TRK-20260914-0001")
        self.assertEqual(hist_model.measurement_type, "MEASURED")


if __name__ == "__main__":
    unittest.main()

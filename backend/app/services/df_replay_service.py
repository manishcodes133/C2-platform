"""
DF Replay Engine & Ground Truth Validation Service
==================================================
Implements Sections 30, 31, and 32 of DF Intelligence Subsystem.

Responsibilities:
  1. Ingest historical or synthetic RF event datasets.
  2. Execute the exact authoritative production pipeline:
     - MeasurementNormalizer (unit, range, timestamp, DOA normalization)
     - DOA Calibration
     - Measurement Quality Engine
     - Weighted & Robust AOA Localization Engine
     - TDOA & Clock Synchronization (when timing present)
     - Joint Huber Loss Fusion Engine
     - Kalman Track Manager (association, filtering, lifecycle)
  3. Compare estimated positions with ground-truth positions using
     authoritative WGS84/ENU geodesic metric calculations (meters).
     Strictly prohibits subtracting raw lat/lon degrees.
  4. Compute exhaustive statistical metrics:
     - Event counts, success/failure counts
     - Position error distribution: min, mean, median (p50), p90, p95, max
     - Sensor rejection rate
     - Uncertainty calibration (% ground truth inside confidence ellipse)
     - Track continuity, fragmentation, creation counts
     - Processing latency (per event and aggregate throughput)
"""

import math
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Optional, Sequence
from sqlalchemy.orm import Session

from app.services.df_normalizer_service import MeasurementNormalizer, NormalizedMeasurement
from app.services.df_calibration_service import apply_calibration, CalibrationResult
from app.services.df_quality_service import calculate_measurement_quality, QualityResult
from app.services.df_aoa_service import (
    SensorInput,
    solve_robust_weighted_aoa,
    AOALocalizationResult,
)
from app.services.df_fusion_service import (
    DFFusionEngine,
    DFFusionResult,
)
from app.services.df_coordinate_service import (
    to_local_enu,
    compute_deterministic_reference_origin,
    create_reference_origin,
    wgs84_to_enu,
    enu_to_wgs84,
)
from app.services.df_track_service import (
    KalmanFilterEstimator,
    TrackFilterProfile,
    DEFAULT_TRACK_PROFILE,
)


@dataclass
class GroundTruthTarget:
    """True target state for a given event timestamp."""
    latitude: float
    longitude: float
    altitude: float = 0.0
    velocity_east: float = 0.0
    velocity_north: float = 0.0
    speed_mps: float = 0.0
    course_deg: float = 0.0
    target_id: Optional[str] = None


@dataclass
class ReplayRFEvent:
    """An RF event containing multiple sensor observations and optional ground truth."""
    event_id: str
    timestamp: datetime
    frequency_mhz: float
    raw_measurements: list[dict[str, Any]]
    ground_truth: Optional[GroundTruthTarget] = None
    tdoa_pairs: list[dict[str, Any]] = field(default_factory=list)


@dataclass
class ReplayEventResult:
    """Per-event execution trace and metric record."""
    event_id: str
    timestamp: datetime
    status: str
    method: str
    sensor_count: int
    sensors_used: int
    sensors_rejected: int
    estimated_lat: Optional[float] = None
    estimated_lon: Optional[float] = None
    position_error_m: Optional[float] = None
    is_inside_uncertainty_ellipse: Optional[bool] = None
    track_id: Optional[str] = None
    track_status: Optional[str] = None
    latency_ms: float = 0.0
    error_reason: Optional[str] = None


@dataclass
class ReplaySummaryMetrics:
    """
    Exhaustive metrics report for an executed replay dataset (Section 32).
    Every reported value is computed directly from actual measurements.
    """
    # Event Counts
    total_events: int = 0
    successful_localizations: int = 0
    failed_localizations: int = 0
    success_rate_pct: float = 0.0

    # Localization Error Metrics (meters, geodesic/local metric)
    min_error_m: Optional[float] = None
    mean_error_m: Optional[float] = None
    median_error_m: Optional[float] = None  # 50th percentile
    p90_error_m: Optional[float] = None     # 90th percentile
    p95_error_m: Optional[float] = None     # 95th percentile
    max_error_m: Optional[float] = None

    # Uncertainty Calibration
    evaluated_truth_count: int = 0
    inside_uncertainty_count: int = 0
    uncertainty_calibration_pct: Optional[float] = None

    # Sensor Statistics
    total_sensor_measurements: int = 0
    total_sensors_used: int = 0
    total_sensors_rejected: int = 0
    sensor_rejection_rate_pct: float = 0.0

    # Tracking Metrics
    tracks_created: int = 0
    tracks_updated: int = 0
    track_fragmentation_count: int = 0
    track_continuity_score: float = 0.0

    # Performance & Latency
    total_processing_time_ms: float = 0.0
    mean_latency_ms: float = 0.0
    throughput_events_per_sec: float = 0.0
    numerical_failures: int = 0

    # Detailed Event Trace
    event_results: list[ReplayEventResult] = field(default_factory=list)


def geodesic_distance_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """
    Compute metric distance between two WGS84 points using local ENU projection.
    Strictly adheres to Section 7: never subtracts raw lat/lon degrees.
    """
    mid_lat = (lat1 + lat2) / 2.0
    mid_lon = (lon1 + lon2) / 2.0
    origin = create_reference_origin(mid_lat, mid_lon, 0.0)
    x1, y1, _ = wgs84_to_enu(lat1, lon1, 0.0, origin)
    x2, y2, _ = wgs84_to_enu(lat2, lon2, 0.0, origin)
    return math.hypot(x2 - x1, y2 - y1)


def is_point_inside_ellipse(
    target_x: float,
    target_y: float,
    center_x: float,
    center_y: float,
    semi_major_m: float,
    semi_minor_m: float,
    orientation_deg: float,
) -> bool:
    """
    Test if (target_x, target_y) lies inside a 2D uncertainty ellipse.
    Orientation is clockwise from True North (degrees).
    """
    if semi_major_m <= 0.0 or semi_minor_m <= 0.0:
        return False

    dx = target_x - center_x
    dy = target_y - center_y

    # Angle in radians clockwise from North
    theta = math.radians(orientation_deg)
    cos_t = math.cos(theta)
    sin_t = math.sin(theta)

    # Rotate into ellipse principal coordinate frame
    # North axis (major when orientation is along azimuth)
    major_proj = dy * cos_t + dx * sin_t
    minor_proj = -dy * sin_t + dx * cos_t

    norm_dist_sq = (major_proj / semi_major_m) ** 2 + (minor_proj / semi_minor_m) ** 2
    return norm_dist_sq <= 1.0


class InMemoryTrack:
    """Lightweight in-memory track state for replay execution."""
    def __init__(self, track_id: str, lat: float, lon: float, timestamp: datetime):
        self.track_id = track_id
        self.origin = create_reference_origin(lat, lon, 0.0)
        self.estimator = KalmanFilterEstimator()
        # [East, North, V_East, V_North] in track's own reference origin (0, 0)
        init_state = [0.0, 0.0, 0.0, 0.0]
        init_cov = [[2500.0, 0.0, 0.0, 0.0],
                    [0.0, 2500.0, 0.0, 0.0],
                    [0.0, 0.0, 225.0, 0.0],
                    [0.0, 0.0, 0.0, 225.0]]
        self.estimator.initialize(init_state, init_cov)
        self.last_lat = lat
        self.last_lon = lon
        self.last_timestamp = timestamp
        self.update_count = 1
        self.status = "CONFIRMED"


class DFReplayEngine:
    """
    Deterministic replay executor and performance evaluation harness.
    Feeds events sequentially through the exact production services.
    """

    def __init__(
        self,
        fusion_engine: Optional[DFFusionEngine] = None,
    ):
        self.fusion_engine = fusion_engine or DFFusionEngine()
        self.normalizer = MeasurementNormalizer()
        self.in_memory_tracks: list[InMemoryTrack] = []

    def run_replay(
        self,
        events: Sequence[ReplayRFEvent],
        session: Optional[Session] = None,
    ) -> ReplaySummaryMetrics:
        """
        Execute replay on an ordered timeline of RF events.
        Produces full metrics according to Section 32.
        """
        metrics = ReplaySummaryMetrics()
        errors_m: list[float] = []
        start_replay_time = time.perf_counter()

        for event in events:
            event_start = time.perf_counter()
            metrics.total_events += 1

            # 1. Measurement Normalization (Section 5)
            normalized_list: list[NormalizedMeasurement] = []
            for raw_m in event.raw_measurements:
                metrics.total_sensor_measurements += 1
                try:
                    norm = self.normalizer.normalize(
                        raw_m, session=session, default_event_id=event.event_id
                    )
                    normalized_list.append(norm)
                except Exception as e:
                    metrics.total_sensors_rejected += 1
                    continue

            if len(normalized_list) < 2:
                latency_ms = (time.perf_counter() - event_start) * 1000.0
                metrics.failed_localizations += 1
                metrics.event_results.append(
                    ReplayEventResult(
                        event_id=event.event_id,
                        timestamp=event.timestamp,
                        status="INSUFFICIENT_DATA",
                        method="NONE",
                        sensor_count=len(normalized_list),
                        sensors_used=0,
                        sensors_rejected=len(normalized_list),
                        latency_ms=round(latency_ms, 2),
                        error_reason="Fewer than 2 valid normalized sensor measurements.",
                    )
                )
                continue

            # 2. Calibration & Quality Evaluation (Sections 8, 9)
            sensor_inputs: list[SensorInput] = []
            for norm in normalized_list:
                # In replay, if already calibrated, preserve
                calib_res = apply_calibration(norm.raw_doa_deg, calibration_config=None)
                calib_doa = calib_res.calibrated_doa if calib_res.calibrated_doa is not None else norm.raw_doa_deg

                q_res = calculate_measurement_quality(
                    measurement={
                        "raw_doa": norm.raw_doa_deg,
                        "calibrated_doa": calib_doa,
                        "doa_std": norm.doa_std_deg,
                        "snr": norm.snr_db,
                        "timestamp": norm.timestamp,
                    }
                )

                sensor_inputs.append(
                    SensorInput(
                        sensor_id=norm.system_id,
                        lat=norm.latitude,
                        lon=norm.longitude,
                        alt=norm.altitude,
                        raw_doa_deg=norm.raw_doa_deg,
                        calibrated_doa_deg=calib_doa,
                        doa_std_deg=norm.doa_std_deg or 1.0,
                        quality=q_res.measurement_quality,
                        quality_score=q_res.quality_score,
                        event_id=event.event_id,
                    )
                )

            # 3. Reference Origin
            stations = [{"lat": s.lat, "lon": s.lon} for s in sensor_inputs]
            ref_origin = compute_deterministic_reference_origin(stations)

            # 4. Multi-Sensor Localization (Sections 11, 12, 17)
            # If TDOA pairs are present, execute Joint Fusion
            aoa_res: Optional[AOALocalizationResult] = None
            fusion_res: Optional[DFFusionResult] = None
            loc_lat: Optional[float] = None
            loc_lon: Optional[float] = None
            method_used = "AOA_WEIGHTED"
            sensors_used = 0
            sensors_rejected = 0
            semi_major = 0.0
            semi_minor = 0.0
            ellipse_orient = 0.0

            try:
                aoa_res = solve_robust_weighted_aoa(
                    sensor_inputs,
                    event_id=event.event_id,
                    target_frequency_mhz=event.frequency_mhz,
                    reference_origin=ref_origin,
                )

                if event.tdoa_pairs:
                    aoa_meas = [
                        {
                            "system_id": s.sensor_id,
                            "lat": s.lat,
                            "lon": s.lon,
                            "doa": s.calibrated_doa_deg,
                            "calibrated_doa": s.calibrated_doa_deg,
                            "doa_std": s.doa_std_deg or 1.0,
                            "measurement_quality": s.quality,
                        }
                        for s in sensor_inputs
                    ]
                    tdoa_meas = [
                        {
                            "pair_id": f"{p['sensor_i']}_{p['sensor_j']}",
                            "rx_lat": p["sensor_i_lat"],
                            "rx_lon": p["sensor_i_lon"],
                            "ref_lat": p["sensor_j_lat"],
                            "ref_lon": p["sensor_j_lon"],
                            "tdoa_seconds": p["delta_t"],
                            "measurement_uncertainty_seconds": p.get("tdoa_std", 5e-8),
                            "clock_uncertainty_seconds": 1e-8,
                        }
                        for p in event.tdoa_pairs
                    ]
                    fusion_res = self.fusion_engine.solve_joint_fusion(
                        event_id=event.event_id,
                        aoa_measurements=aoa_meas,
                        tdoa_measurements=tdoa_meas,
                        origin=ref_origin,
                    )

                if fusion_res and fusion_res.fusion_mode in ("FUSED", "AOA_TDOA_FUSION"):
                    loc_lat = fusion_res.fused_latitude
                    loc_lon = fusion_res.fused_longitude
                    method_used = "AOA_TDOA_FUSION"
                    sensors_used = fusion_res.contribution.aoa_measurements_used + fusion_res.contribution.tdoa_measurements_used
                    sensors_rejected = fusion_res.contribution.aoa_rejected + fusion_res.contribution.tdoa_rejected
                    if fusion_res.position_uncertainty:
                        semi_major = float(fusion_res.position_uncertainty.get("major_m", 0.0) or 0.0)
                        semi_minor = float(fusion_res.position_uncertainty.get("minor_m", 0.0) or 0.0)
                        ellipse_orient = float(fusion_res.position_uncertainty.get("orientation_deg", 0.0) or 0.0)
                elif aoa_res and aoa_res.status == "VALID":
                    loc_lat = aoa_res.estimated_lat
                    loc_lon = aoa_res.estimated_lon
                    method_used = "AOA_ROBUST"
                    sensors_used = aoa_res.used_sensor_count
                    sensors_rejected = aoa_res.rejected_sensor_count
                    if aoa_res.uncertainty:
                        semi_major = aoa_res.uncertainty.semi_major_m
                        semi_minor = aoa_res.uncertainty.semi_minor_m
                        ellipse_orient = aoa_res.uncertainty.orientation_deg
                else:
                    metrics.failed_localizations += 1
                    status_reason = (
                        (fusion_res.status_reason if fusion_res else None)
                        or (aoa_res.status_reason if aoa_res else "Localization failed")
                    )
                    latency_ms = (time.perf_counter() - event_start) * 1000.0
                    metrics.event_results.append(
                        ReplayEventResult(
                            event_id=event.event_id,
                            timestamp=event.timestamp,
                            status="LOCALIZATION_FAILED",
                            method=method_used,
                            sensor_count=len(normalized_list),
                            sensors_used=0,
                            sensors_rejected=len(normalized_list),
                            latency_ms=round(latency_ms, 2),
                            error_reason=status_reason,
                        )
                    )
                    continue

            except Exception as e:
                metrics.numerical_failures += 1
                metrics.failed_localizations += 1
                latency_ms = (time.perf_counter() - event_start) * 1000.0
                metrics.event_results.append(
                    ReplayEventResult(
                        event_id=event.event_id,
                        timestamp=event.timestamp,
                        status="NUMERICAL_ERROR",
                        method=method_used,
                        sensor_count=len(normalized_list),
                        sensors_used=0,
                        sensors_rejected=len(normalized_list),
                        latency_ms=round(latency_ms, 2),
                        error_reason=f"Numerical exception: {e}",
                    )
                )
                continue

            # 5. Ground Truth Error Evaluation (Section 31)
            metrics.successful_localizations += 1
            metrics.total_sensors_used += sensors_used
            metrics.total_sensors_rejected += sensors_rejected

            err_m: Optional[float] = None
            inside_ellipse: Optional[bool] = None

            if event.ground_truth is not None and loc_lat is not None and loc_lon is not None:
                err_m = geodesic_distance_m(
                    loc_lat, loc_lon, event.ground_truth.latitude, event.ground_truth.longitude
                )
                errors_m.append(err_m)
                metrics.evaluated_truth_count += 1

                # Check if ground truth lies inside estimated uncertainty ellipse
                gt_x, gt_y, _ = wgs84_to_enu(
                    event.ground_truth.latitude,
                    event.ground_truth.longitude,
                    0.0,
                    ref_origin,
                )
                est_x, est_y, _ = wgs84_to_enu(loc_lat, loc_lon, 0.0, ref_origin)

                inside_ellipse = is_point_inside_ellipse(
                    target_x=gt_x,
                    target_y=gt_y,
                    center_x=est_x,
                    center_y=est_y,
                    semi_major_m=semi_major,
                    semi_minor_m=semi_minor,
                    orientation_deg=ellipse_orient,
                )
                if inside_ellipse:
                    metrics.inside_uncertainty_count += 1

            # 6. Kalman Track Update (Sections 19, 20, 21)
            track_id = None
            track_status = None
            if loc_lat is not None and loc_lon is not None:
                # Find matching track using geodesic distance gating
                matched_track = None
                min_dist = float("inf")
                for trk in self.in_memory_tracks:
                    dt = max((event.timestamp - trk.last_timestamp).total_seconds(), 0.1)
                    pred_x, _ = trk.estimator.predict(dt)
                    pred_lat, pred_lon, _ = enu_to_wgs84(float(pred_x[0, 0]), float(pred_x[1, 0]), 0.0, trk.origin)
                    dist = geodesic_distance_m(loc_lat, loc_lon, pred_lat, pred_lon)
                    if dist < 3000.0 and dist < min_dist:
                        min_dist = dist
                        matched_track = trk

                sigma_m = max(semi_major, 15.0)
                R = [[sigma_m**2, 0.0], [0.0, sigma_m**2]]

                if matched_track is not None:
                    # Update track state in track's local origin
                    meas_e, meas_n, _ = wgs84_to_enu(loc_lat, loc_lon, 0.0, matched_track.origin)
                    matched_track.estimator.update([meas_e, meas_n], R)
                    matched_track.last_lat = loc_lat
                    matched_track.last_lon = loc_lon
                    matched_track.last_timestamp = event.timestamp
                    matched_track.update_count += 1
                    track_id = matched_track.track_id
                    track_status = matched_track.status
                    metrics.tracks_updated += 1
                else:
                    new_id = f"TRK-{len(self.in_memory_tracks) + 1:03d}"
                    new_trk = InMemoryTrack(new_id, loc_lat, loc_lon, event.timestamp)
                    self.in_memory_tracks.append(new_trk)
                    track_id = new_trk.track_id
                    track_status = new_trk.status
                    metrics.tracks_created += 1

            latency_ms = (time.perf_counter() - event_start) * 1000.0
            metrics.event_results.append(
                ReplayEventResult(
                    event_id=event.event_id,
                    timestamp=event.timestamp,
                    status="SUCCESS",
                    method=method_used,
                    sensor_count=len(normalized_list),
                    sensors_used=sensors_used,
                    sensors_rejected=sensors_rejected,
                    estimated_lat=round(loc_lat, 7) if loc_lat else None,
                    estimated_lon=round(loc_lon, 7) if loc_lon else None,
                    position_error_m=round(err_m, 2) if err_m is not None else None,
                    is_inside_uncertainty_ellipse=inside_ellipse,
                    track_id=track_id,
                    track_status=track_status,
                    latency_ms=round(latency_ms, 2),
                )
            )

        # 7. Aggregate Metrics Computation (Section 32)
        total_time_s = time.perf_counter() - start_replay_time
        metrics.total_processing_time_ms = round(total_time_s * 1000.0, 2)
        metrics.mean_latency_ms = round(
            metrics.total_processing_time_ms / max(metrics.total_events, 1), 2
        )
        metrics.throughput_events_per_sec = round(
            metrics.total_events / max(total_time_s, 1e-4), 1
        )

        if metrics.total_events > 0:
            metrics.success_rate_pct = round(
                (metrics.successful_localizations / metrics.total_events) * 100.0, 1
            )

        total_sensors = metrics.total_sensors_used + metrics.total_sensors_rejected
        if total_sensors > 0:
            metrics.sensor_rejection_rate_pct = round(
                (metrics.total_sensors_rejected / total_sensors) * 100.0, 2
            )

        if metrics.evaluated_truth_count > 0:
            metrics.uncertainty_calibration_pct = round(
                (metrics.inside_uncertainty_count / metrics.evaluated_truth_count) * 100.0, 1
            )

        if errors_m:
            sorted_errs = sorted(errors_m)
            n = len(sorted_errs)
            metrics.min_error_m = round(sorted_errs[0], 2)
            metrics.mean_error_m = round(sum(sorted_errs) / n, 2)
            metrics.median_error_m = round(sorted_errs[n // 2], 2)
            metrics.p90_error_m = round(sorted_errs[min(int(n * 0.90), n - 1)], 2)
            metrics.p95_error_m = round(sorted_errs[min(int(n * 0.95), n - 1)], 2)
            metrics.max_error_m = round(sorted_errs[-1], 2)

        # Track continuity & fragmentation
        # If all events correspond to a single moving target, track fragmentation is excess tracks created > 1
        if metrics.tracks_created > 1:
            metrics.track_fragmentation_count = metrics.tracks_created - 1
        metrics.track_continuity_score = round(
            metrics.tracks_updated / max(metrics.tracks_updated + metrics.tracks_created, 1), 2
        )

        return metrics

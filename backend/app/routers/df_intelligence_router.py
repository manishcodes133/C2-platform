"""
DF Intelligence API Router
==========================
Production-grade API endpoints for Direction Finder Sensor Configuration and
Raw DF Measurements history.
"""

from __future__ import annotations

from dataclasses import Field
from datetime import datetime, timezone
import math
from typing import Any
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.deps import require_permission
from app.schemas import (
    DFSensorCreate,
    DFSensorRead,
    DFSensorUpdate,
    DFRawMeasurementRead,
    DFDoaCalibrationCreate,
    DFDoaCalibrationUpdate,
    DFDoaCalibrationRead,
    DFQualityProfileCreate,
    DFQualityProfileUpdate,
    DFQualityProfileRead,
    BaselineIntersectionsResponse,
    PairwiseIntersectionItem,
    PairwiseConsistency,
    AOALocalizationResponse,
    SensorResidualItem,
    AOAUncertainty,
    TDOAResponse,
    TDOAPairwiseItem,
    TDOATimingSummary,
    TDOAConsistencyCheck,
    DFTimingMeasurementRead,
    ReceiverClockSyncCreate,
    ReceiverClockSyncRead,
    ReceiverClockSyncUpdate,
    ReceiverClockSyncInfo,
    DFEventRead,
    DFEventListResponse,
    DFEventDetailResponse,
    DFEventCorrelationRequest,
    DFEventCorrelationResponse,
    DFEventCloseRequest,
    DFEventReassignRequest,
    DFEventObservationItem,
    DFEventReassignmentRead,
    DFFusionLocalizationResponse,
    DFFusionSolveRequest,
    DFTrackPosition,
    DFTrackVelocity,
    DFTrackQuality,
    DFTrackResponse,
    DFTrackHistoryItem,
    DFTrackHistoryResponse,
    DFTrackListResponse,
    DFTrackProcessRequest,
    DFTargetSummaryResponse,
    DFTargetLocalizationSummary,
    DFTargetTrackSummary,
    DFDiagnosticPairItem,
    DFDiagnosticConsistency,
    DFTargetGeometrySummary,
    DFTargetUncertaintySummary,
    DFBearingItem,
    DFHeatmapData,
    DFHeatmapBounds,
    DFHeatmapGridPoint,
    DFHeatmapBestRegion,
)
from app.services.df_heatmap_service import (
    compute_localization_heatmap,
    HEATMAP_ALGORITHM_VERSION,
)
from app.models import DFEvent, DFEventReassignment, DfReadings, DFTrack, DFTrackHistory
from app.services.df_track_service import (
    DFTrackManager,
    get_active_tracks,
    get_track_by_id,
    get_track_history,
    close_track_by_id,
    serialize_track_model,
    serialize_history_model,
    TrackFilterProfile,
)
from app.services.df_fusion_service import (
    DFFusionEngine,
    persist_fusion_result,
    get_latest_fusion_result,
    FUSION_ALGORITHM_VERSION,
)
from app.services.df_event_correlation_service import (
    DFEventCorrelationService,
    RFObservationInput,
    EventLifecycleState,
    CorrelationQualityClass,
)
from app.services.df_coordinate_service import compute_deterministic_reference_origin
from app.services.df_resolver import df_resolver
from app.services.df_baseline_service import (
    calculate_pairwise_baseline,
    BASELINE_ALGORITHM_VERSION,
)
from app.services.df_tdoa_service import (
    calculate_tdoa,
    persist_tdoa_measurements,
    TDOA_ALGORITHM_VERSION,
)
from app.services.df_clock_sync_service import (
    get_active_clock_sync_for_receivers,
    get_active_clock_sync,
    list_active_clock_syncs,
    get_clock_sync_history,
    record_receiver_clock_sync,
)
from app.services.df_aoa_service import (
    solve_weighted_aoa,
    AOA_ALGORITHM_VERSION,
    persist_aoa_localization,
)
from app.services.df_sensor_service import (
    create_sensor,
    get_sensor,
    list_raw_measurements,
    list_sensors,
    update_sensor,
)
from app.services.df_calibration_service import (
    get_active_calibration,
    get_calibration_history,
    create_and_activate_calibration,
    update_calibration,
)
from app.services.df_quality_service import (
    get_active_quality_profile_async,
    list_quality_profiles_async,
    get_quality_profile_by_id_async,
    create_quality_profile_async,
    update_quality_profile_async,
)

router = APIRouter(prefix="/df-intelligence", tags=["df-intelligence"])

df_read_perm = require_permission("direction_finder", "read")
df_write_perm = require_permission("direction_finder", "write")


# ── Sensors API ───────────────────────────────────────────────────────────────

@router.get(
    "/sensors",
    response_model=list[DFSensorRead],
    summary="List all DF sensors with fixed configuration",
)
async def get_all_sensors(
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """Obtain fixed configuration for all Direction Finder sensors independently of incoming measurements."""
    return await list_sensors(db)


@router.get(
    "/sensors/{sensor_id}",
    response_model=DFSensorRead,
    summary="Get single DF sensor configuration",
)
async def get_single_sensor(
    sensor_id: str,
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """Retrieve fixed configuration for a specific DF sensor by ID or system_id."""
    sensor = await get_sensor(sensor_id, db)
    if not sensor:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"DF Sensor '{sensor_id}' not found",
        )
    return sensor


@router.post(
    "/sensors",
    response_model=DFSensorRead,
    status_code=status.HTTP_201_CREATED,
    summary="Register / configure a new DF sensor",
)
async def create_sensor_endpoint(
    data: DFSensorCreate,
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_write_perm),
):
    """
    Create a new DF sensor device configuration.
    Validates position, orientation (0-360), orientation reference enum, and system_id uniqueness.
    """
    try:
        return await create_sensor(data, db)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.patch(
    "/sensors/{sensor_id}",
    response_model=DFSensorRead,
    summary="Update fixed configuration for a DF sensor",
)
async def update_sensor_endpoint(
    sensor_id: str,
    data: DFSensorUpdate,
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_write_perm),
):
    """
    Update fixed configuration parameters (lat, lon, alt, orientation, calibration version, etc.).
    Returns clear validation errors for invalid ranges or unknown references.
    """
    try:
        sensor = await update_sensor(sensor_id, data, db)
        if not sensor:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"DF Sensor '{sensor_id}' not found",
            )
        return sensor
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


# ── Raw Measurements API ──────────────────────────────────────────────────────

@router.get(
    "/measurements",
    response_model=list[DFRawMeasurementRead],
    summary="Query historical raw DF sensor observations with quality metrics",
)
async def get_raw_measurements(
    system_id: str | None = Query(default=None, description="Filter by sensor system_id"),
    start_time: datetime | None = Query(default=None, description="Filter measurements after start_time (ISO 8601)"),
    end_time: datetime | None = Query(default=None, description="Filter measurements before end_time (ISO 8601)"),
    quality: str | None = Query(default=None, description="Filter by quality level (HIGH, MEDIUM, LOW, INVALID)"),
    min_quality_score: float | None = Query(default=None, ge=0.0, le=100.0, description="Filter by minimum quality score (0-100)"),
    limit: int = Query(default=50, ge=1, le=500, description="Max measurements to return (1-500)"),
    offset: int = Query(default=0, ge=0, description="Offset for pagination"),
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """
    Retrieve historical raw sensor measurements along with derived calibration and quality assessment results.
    Raw measurement angles and statistics are preserved unaltered for audit and future localization engines.
    """
    return await list_raw_measurements(
        db=db,
        system_id=system_id,
        start_time=start_time,
        end_time=end_time,
        quality=quality,
        min_quality_score=min_quality_score,
        limit=limit,
        offset=offset,
    )


# ── DOA Calibration API (Step 3: DOA Calibration) ─────────────────────────────

@router.get(
    "/sensors/{sensor_id}/calibration",
    response_model=DFDoaCalibrationRead,
    summary="Get active DOA calibration for a DF sensor",
)
async def get_sensor_calibration_endpoint(
    sensor_id: str,
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """
    Retrieve the single currently ACTIVE calibration configuration for the specified DF sensor.
    Returns 404 if the sensor has no active calibration.
    """
    calib = await get_active_calibration(sensor_id, db)
    if not calib:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No active calibration found for DF sensor '{sensor_id}'",
        )
    return calib


@router.post(
    "/sensors/{sensor_id}/calibration",
    response_model=DFDoaCalibrationRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create and activate new DOA calibration version",
)
async def create_sensor_calibration_endpoint(
    sensor_id: str,
    data: DFDoaCalibrationCreate,
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_write_perm),
):
    """
    Create a new versioned DOA calibration for a sensor and atomically activate it.
    Automatically retires any previous ACTIVE calibration to SUPERSEDED.
    """
    try:
        return await create_and_activate_calibration(sensor_id, data, db, user_claims=_claims)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get(
    "/sensors/{sensor_id}/calibration/history",
    response_model=list[DFDoaCalibrationRead],
    summary="Get calibration version history for a DF sensor",
)
async def get_sensor_calibration_history_endpoint(
    sensor_id: str,
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """
    Retrieve full historical audit trail of all calibration versions configured for this DF sensor.
    """
    return await get_calibration_history(sensor_id, db)


@router.patch(
    "/calibration/{calibration_id}",
    response_model=DFDoaCalibrationRead,
    summary="Update calibration configuration metadata or status",
)
async def update_calibration_endpoint(
    calibration_id: str,
    data: DFDoaCalibrationUpdate,
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_write_perm),
):
    """
    Update notes, approving officer, or status for a specific calibration record.
    """
    try:
        return await update_calibration(calibration_id, data, db, user_claims=_claims)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


# ── DOA Quality Profiles API (Step 4: Quality Engine) ─────────────────────────

@router.get(
    "/quality-profiles",
    response_model=list[DFQualityProfileRead],
    summary="List all configurable DOA quality profiles",
)
async def get_quality_profiles_endpoint(
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """List all configured quality profiles with factor weights, thresholds, and score boundaries."""
    return await list_quality_profiles_async(db)


@router.get(
    "/quality-profiles/{profile_id}",
    response_model=DFQualityProfileRead,
    summary="Get single DOA quality profile by ID",
)
async def get_single_quality_profile_endpoint(
    profile_id: str,
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """Retrieve details and thresholds for a specific quality profile."""
    p = await get_quality_profile_by_id_async(profile_id, db)
    if not p:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Quality profile '{profile_id}' not found")
    return p


@router.post(
    "/quality-profiles",
    response_model=DFQualityProfileRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new DOA quality profile",
)
async def create_quality_profile_endpoint(
    data: DFQualityProfileCreate,
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_write_perm),
):
    """Create a new quality profile with hardware-specific or system-wide thresholds and factor weights."""
    try:
        return await create_quality_profile_async(data, db, user_claims=_claims)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.patch(
    "/quality-profiles/{profile_id}",
    response_model=DFQualityProfileRead,
    summary="Update a DOA quality profile",
)
async def update_quality_profile_endpoint(
    profile_id: str,
    data: DFQualityProfileUpdate,
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_write_perm),
):
    """Update thresholds, weights, or default status of an existing quality profile."""
    try:
        updated = await update_quality_profile_async(profile_id, data, db, user_claims=_claims)
        if not updated:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Quality profile '{profile_id}' not found")
        return updated
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get(
    "/sensors/{sensor_id}/quality-profile",
    response_model=DFQualityProfileRead,
    summary="Get active DOA quality profile for a specific DF sensor",
)
async def get_sensor_quality_profile_endpoint(
    sensor_id: str,
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """Retrieve the sensor-specific quality profile or system default fallback."""
    return await get_active_quality_profile_async(db, sensor_id=sensor_id)


# ── Step 5: Pair-wise Baseline Diagnostic Intersections API ──────────────────

@router.get(
    "/intersections",
    response_model=BaselineIntersectionsResponse,
    summary="Get pair-wise baseline diagnostic intersections",
)
async def get_baseline_intersections_endpoint(
    event_id: str | None = Query(None, description="Filter by event identifier"),
    frequency: float | None = Query(None, description="Filter by center frequency in MHz"),
    sensor_id: str | None = Query(None, description="Filter pairs containing specific sensor"),
    quality: str | None = Query(None, description="Filter by quality (GOOD, DEGRADED, HIGH, MEDIUM)"),
    valid_only: bool = Query(False, description="Return only valid intersections"),
    time_window_sec: float = Query(10.0, ge=1.0, le=3600.0, description="Time window for correlation in seconds"),
    limit: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """
    Step 5: Diagnostic Baseline Localization.
    Computes deterministic pair-wise forward bearing intersections for active DF sensors.
    Provides diagnostic reference, algorithm validation, and sensor consistency analysis.
    """
    raw_measurements = await list_raw_measurements(
        db,
        system_id=sensor_id,
        frequency_mhz=frequency,
        limit=limit,
    )

    telemetry_list: list[dict[str, Any]] = []
    for m in raw_measurements:
        telemetry_list.append({
            "system_id": m.system_id,
            "lat": m.latitude,
            "lon": m.longitude,
            "alt": getattr(m, "altitude", 0.0) or 0.0,
            "doa": m.doa_deg,
            "raw_doa": m.raw_doa,
            "calibrated_doa": m.calibrated_doa,
            "calibration_version": m.calibration_version,
            "calibration_applied": m.calibration_applied,
            "calibration_status": m.calibration_status,
            "measurement_quality": m.measurement_quality,
            "quality_score": m.quality_score,
            "quality_reasons": m.quality_reasons,
            "freq": m.frequency_mhz,
            "power": m.power_dbm,
            "timestamp": m.timestamp.isoformat() if hasattr(m.timestamp, "isoformat") else (str(m.timestamp) if m.timestamp else None),
            "event_id": event_id,
        })

    shared_origin = compute_deterministic_reference_origin(telemetry_list)

    evaluated_pairs, consistency = calculate_pairwise_baseline(
        telemetry_list,
        time_window_sec=time_window_sec,
        origin=shared_origin,
    )

    filtered_pairs = evaluated_pairs
    if valid_only:
        filtered_pairs = [p for p in filtered_pairs if p.valid]
    if sensor_id:
        filtered_pairs = [p for p in filtered_pairs if p.sensor_a == sensor_id or p.sensor_b == sensor_id]
    if quality:
        q_upper = quality.upper()
        filtered_pairs = [
            p for p in filtered_pairs
            if (p.pair_quality and p.pair_quality.upper() == q_upper)
            or (p.quality_a and p.quality_a.upper() == q_upper)
            or (p.quality_b and p.quality_b.upper() == q_upper)
        ]

    pair_items = [
        PairwiseIntersectionItem(
            pair_id=p.pair_id,
            sensor_a=p.sensor_a,
            sensor_b=p.sensor_b,
            bearing_a=p.bearing_a,
            bearing_b=p.bearing_b,
            raw_bearing_a=p.raw_bearing_a,
            raw_bearing_b=p.raw_bearing_b,
            intersection_lat=p.intersection_lat,
            intersection_lon=p.intersection_lon,
            intersection_east_m=p.intersection_east_m,
            intersection_north_m=p.intersection_north_m,
            coordinate_reference=p.coordinate_reference,
            coordinate_version=p.coordinate_version,
            reference_origin=p.reference_origin,
            valid=p.valid,
            status=p.status,
            reason=p.reason,
            quality_a=p.quality_a,
            quality_b=p.quality_b,
            pair_quality=p.pair_quality,
            calibration_version_a=p.calibration_version_a,
            calibration_version_b=p.calibration_version_b,
            distance_a_m=p.distance_a_m,
            distance_b_m=p.distance_b_m,
            distance_to_consensus_m=p.distance_to_consensus_m,
            is_outlier=p.is_outlier,
            outlier_reason=p.outlier_reason,
            calculation_version=p.calculation_version,
            event_id=p.event_id,
            frequency_mhz=p.frequency_mhz,
        )
        for p in filtered_pairs
    ]

    return BaselineIntersectionsResponse(
        method="PAIRWISE_BASELINE",
        algorithm_version=BASELINE_ALGORITHM_VERSION,
        coordinate_reference=consistency.coordinate_reference,
        coordinate_version=consistency.coordinate_version,
        reference_origin=shared_origin.to_dict(),
        generated_at=datetime.now(timezone.utc).isoformat(),
        total_pairs=len(evaluated_pairs),
        valid_pairs=consistency.valid_pairs_count,
        pairs=pair_items,
        consistency=PairwiseConsistency(
            status=consistency.status,
            spread_m=consistency.spread_m,
            valid_pairs_count=consistency.valid_pairs_count,
            total_pairs_count=consistency.total_pairs_count,
            outlier_count=consistency.outlier_count,
            centroid_lat=consistency.centroid_lat,
            centroid_lon=consistency.centroid_lon,
            centroid_east_m=consistency.centroid_east_m,
            centroid_north_m=consistency.centroid_north_m,
            coordinate_reference=consistency.coordinate_reference,
            coordinate_version=consistency.coordinate_version,
            reference_origin=consistency.reference_origin,
            calculation_version=consistency.calculation_version,
        ),
    )


# ── Step 6: Weighted Multi-Sensor AOA Localization API ────────────────────────

@router.get(
    "/localization",
    response_model=AOALocalizationResponse,
    summary="Get weighted multi-sensor AOA localization estimate and residuals",
)
async def get_weighted_aoa_localization_endpoint(
    event_id: str | None = Query(None, description="Filter by event identifier"),
    frequency: float | None = Query(None, description="Filter by center frequency in MHz"),
    time_window_sec: float = Query(15.0, ge=1.0, le=3600.0, description="Correlation time window in seconds"),
    confidence_level: float = Query(0.95, ge=0.50, le=0.999, description="Confidence level for uncertainty ellipse"),
    limit: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """
    Step 6, 7 & 10: Weighted Multi-Sensor AOA Localization in Professional ENU Frame.
    Computes one deterministic best-fit position via non-linear least-squares
    optimization with uncertainty-aware weights and Huber robust loss in local ENU.
    Provides per-sensor residual analysis, Fisher Information condition number,
    GDOP, Step 10 95% confidence uncertainty ellipse, and composite quality classification.
    """
    raw_measurements = await list_raw_measurements(
        db,
        frequency_mhz=frequency,
        limit=limit,
    )

    telemetry_list: list[dict[str, Any]] = []
    for m in raw_measurements:
        telemetry_list.append({
            "system_id": m.system_id,
            "lat": m.latitude,
            "lon": m.longitude,
            "alt": getattr(m, "altitude", 0.0) or 0.0,
            "doa": m.doa_deg,
            "raw_doa": m.raw_doa,
            "calibrated_doa": m.calibrated_doa,
            "doa_std": m.doa_std,
            "calibration_version": m.calibration_version,
            "measurement_quality": m.measurement_quality,
            "quality_score": m.quality_score,
            "freq": m.frequency_mhz,
            "power": m.power_dbm,
            "timestamp": m.timestamp.isoformat() if hasattr(m.timestamp, "isoformat") else (str(m.timestamp) if m.timestamp else None),
            "event_id": event_id,
        })

    # Step 7: Compute shared deterministic reference origin for both Step 5 and Step 6
    shared_origin = compute_deterministic_reference_origin(telemetry_list)

    # Step 5 baseline calculation for comparison
    _, baseline_consistency = calculate_pairwise_baseline(
        telemetry_list,
        time_window_sec=time_window_sec,
        origin=shared_origin,
    )

    # Step 8 & 10 Weighted Multi-Sensor AOA optimization and uncertainty in local ENU
    aoa_res = solve_weighted_aoa(
        telemetry_list,
        event_id=event_id,
        target_frequency_mhz=frequency,
        time_window_sec=time_window_sec,
        reference_origin=shared_origin,
        confidence_level=confidence_level,
    )

    sensor_residuals = [
        SensorResidualItem(
            sensor_id=s.sensor_id,
            measured_doa=s.measured_doa_deg,
            predicted_doa=s.predicted_doa_deg,
            residual_deg=s.residual_deg,
            doa_std=s.doa_std_deg,
            weight=s.weight,
            quality=s.quality,
            is_outlier=s.is_outlier,
            outlier_reason=s.outlier_reason,
            used=s.used,
            status=s.status,
            normalized_residual=s.normalized_residual,
            original_weight=s.original_weight,
            robust_weight=s.robust_weight,
            effective_weight=s.effective_weight,
            decision=s.decision,
            reason=s.reason,
            iteration=s.iteration,
            distance_m=s.distance_to_estimate_m,
            sensor_east_m=s.sensor_east_m,
            sensor_north_m=s.sensor_north_m,
            sensor_up_m=s.sensor_up_m,
            local_enu={
                "east_m": s.sensor_east_m,
                "north_m": s.sensor_north_m,
                "up_m": s.sensor_up_m,
            } if s.sensor_east_m is not None and s.sensor_north_m is not None else None,
        )
        for s in aoa_res.residuals
    ]

    uncertainty_item = None
    if aoa_res.uncertainty:
        u = aoa_res.uncertainty
        uncertainty_item = AOAUncertainty(
            status=u.status,
            status_reason=u.status_reason,
            major_m=u.major_m,
            minor_m=u.minor_m,
            semi_major_m=u.semi_major_m,
            semi_minor_m=u.semi_minor_m,
            orientation_deg=u.orientation_deg,
            angle_deg=u.angle_deg,
            confidence_level=u.confidence_level,
            scaling_factor=u.scaling_factor,
            sigma_major_m=u.sigma_major_m,
            sigma_minor_m=u.sigma_minor_m,
            cep50_m=u.cep50_m,
            condition_number=aoa_res.condition_number or 1.0,
            gdop=aoa_res.gdop_m,
            covariance_enu=u.covariance_matrix,
            covariance_matrix=u.covariance_matrix,
            algorithm_version=u.algorithm_version,
        )

    # Persist valid localization result for auditability and history
    if aoa_res.status == "VALID" and aoa_res.estimated_lat is not None:
        try:
            await persist_aoa_localization(db, aoa_res, event_id)
        except Exception:
            pass  # Non-fatal persistence error during GET

    return AOALocalizationResponse(
        event_id=event_id,
        latitude=aoa_res.latitude,
        longitude=aoa_res.longitude,
        estimated_lat=aoa_res.estimated_lat,
        estimated_lon=aoa_res.estimated_lon,
        estimated_altitude=aoa_res.estimated_altitude,
        uncertainty_major_m=aoa_res.uncertainty_major_m,
        uncertainty_minor_m=aoa_res.uncertainty_minor_m,
        uncertainty_orientation_deg=aoa_res.uncertainty_orientation_deg,
        confidence_level=aoa_res.confidence_level,
        quality=aoa_res.quality,
        quality_score=aoa_res.quality_score,
        quality_reasons=aoa_res.quality_reasons,
        quality_details={
            "label": aoa_res.quality_label,
            "score": aoa_res.quality_score or 0.0,
            "reasons": aoa_res.quality_reasons,
        },
        method=aoa_res.method,
        algorithm_version=aoa_res.algorithm_version,
        coordinate_reference=aoa_res.coordinate_reference,
        coordinate_version=aoa_res.coordinate_version,
        reference_origin=aoa_res.reference_origin,
        estimated_east_m=aoa_res.estimated_east_m,
        estimated_north_m=aoa_res.estimated_north_m,
        estimated_up_m=aoa_res.estimated_up_m,
        estimated_local={
            "east_m": aoa_res.estimated_east_m,
            "north_m": aoa_res.estimated_north_m,
            "up_m": aoa_res.estimated_up_m,
        } if aoa_res.estimated_east_m is not None and aoa_res.estimated_north_m is not None else None,
        estimated_wgs84={
            "latitude": aoa_res.estimated_lat,
            "longitude": aoa_res.estimated_lon,
            "altitude": aoa_res.estimated_altitude,
        } if aoa_res.estimated_lat is not None and aoa_res.estimated_lon is not None else None,
        sensor_count=aoa_res.sensor_count,
        used_sensor_count=aoa_res.used_sensor_count,
        down_weighted_sensor_count=aoa_res.down_weighted_sensor_count,
        rejected_sensor_count=aoa_res.rejected_sensor_count,
        cost=aoa_res.cost,
        residual_rms_deg=aoa_res.residual_rms_deg,
        max_residual_deg=aoa_res.max_residual_deg,
        geometry_quality=aoa_res.geometry_quality,
        geometry=aoa_res.geometry.to_dict() if aoa_res.geometry else None,
        measurement_quality=aoa_res.measurement_quality,
        status=aoa_res.status,
        status_reason=aoa_res.status_reason,
        uncertainty=uncertainty_item,
        sensors=sensor_residuals,
        excluded_sensors=aoa_res.excluded_sensors,
        baseline_centroid_lat=baseline_consistency.centroid_lat,
        baseline_centroid_lon=baseline_consistency.centroid_lon,
        outlier_policy_version=aoa_res.outlier_policy_version,
        initial_solution=aoa_res.initial_solution,
        final_solution=aoa_res.final_solution,
        initial_lat=aoa_res.initial_lat,
        initial_lon=aoa_res.initial_lon,
        initial_cost=aoa_res.initial_cost,
        final_cost=aoa_res.final_cost,
        initial_residual_rms_deg=aoa_res.initial_residual_rms_deg,
        final_residual_rms_deg=aoa_res.final_residual_rms_deg,
        sensor_diagnostics=aoa_res.sensor_diagnostics,
        created_at=aoa_res.created_at,
    )


@router.get(
    "/localization/{event_id}",
    response_model=AOALocalizationResponse,
    summary="Get weighted multi-sensor AOA localization for a specific RF event",
)
async def get_weighted_aoa_localization_by_event_endpoint(
    event_id: str,
    frequency: float | None = Query(None, description="Filter by center frequency in MHz"),
    time_window_sec: float = Query(15.0, ge=1.0, le=3600.0, description="Correlation time window in seconds"),
    confidence_level: float = Query(0.95, ge=0.50, le=0.999, description="Confidence level for uncertainty ellipse"),
    limit: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """
    Returns the multi-sensor weighted AOA localization estimate for a specific RF event.
    """
    return await get_weighted_aoa_localization_endpoint(
        event_id=event_id,
        frequency=frequency,
        time_window_sec=time_window_sec,
        confidence_level=confidence_level,
        limit=limit,
        db=db,
        _claims=_claims,
    )


# ── Step 12: TDOA Timing & Difference Engine Endpoints ────────────────────────

@router.get(
    "/tdoa",
    response_model=TDOAResponse,
    summary="Get reference-relative TDOA timing analysis across receivers",
)
async def get_tdoa_measurements_endpoint(
    event_id: str | None = Query(None, description="Filter by RF event ID"),
    frequency: float | None = Query(None, description="Filter by center frequency in MHz"),
    time_window_sec: float = Query(15.0, ge=1.0, le=3600.0, description="Correlation time window in seconds"),
    reference_receiver_id: str | None = Query(None, description="Override deterministic reference receiver"),
    persist: bool = Query(False, description="Persist calculated TDOA measurements to database"),
    limit: int = Query(100, ge=2, le=500),
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """
    Step 12: TDOA Timing & Difference Engine.
    Computes deterministic, auditable reference-relative time differences of arrival (Δt_i1 = t_i - t_1).
    Validates physical feasibility against geometric distance / c and checks multi-receiver triangle closure.
    Does NOT perform AOA + TDOA fusion or spatial localization.
    """
    raw_measurements = await list_raw_measurements(
        db,
        frequency_mhz=frequency,
        limit=limit,
    )

    sensors = await list_sensors(db)
    sensor_map = {s.system_id: s for s in sensors}

    # Single batch query to load active clock sync records for all candidate receivers
    candidate_ids = list({m.system_id for m in raw_measurements if m.system_id} | set(sensor_map.keys()))
    sync_records = await get_active_clock_sync_for_receivers(db, candidate_ids)

    telemetry_list: list[dict[str, Any]] = []
    for m in raw_measurements:
        # Fallback sensor coordinates if measurement coordinates are null
        m_lat = m.latitude
        m_lon = m.longitude
        m_alt = getattr(m, "altitude", 0.0) or 0.0
        if (m_lat is None or m_lon is None) and m.system_id in sensor_map:
            m_lat = sensor_map[m.system_id].latitude
            m_lon = sensor_map[m.system_id].longitude
            m_alt = sensor_map[m.system_id].altitude or 0.0

        payload = m.raw_payload if isinstance(m.raw_payload, dict) else {}
        ts_str = m.timestamp.isoformat() if hasattr(m.timestamp, "isoformat") else (str(m.timestamp) if m.timestamp else None)

        sync_rec = sync_records.get(m.system_id)
        if sync_rec is not None:
            c_offset = float(sync_rec.clock_offset_sec or (sync_rec.clock_offset_ns * 1.0e-9))
            c_uncert = float(sync_rec.clock_uncertainty_sec or ((sync_rec.clock_uncertainty_ns or 50.0) * 1.0e-9))
            c_status = sync_rec.sync_status
            t_src = sync_rec.timestamp_source
            t_res = sync_rec.timestamp_resolution
        else:
            c_offset = float(payload.get("clock_offset") or payload.get("clock_offset_sec") or 0.0)
            c_uncert = float(payload.get("clock_uncertainty") or payload.get("clock_uncertainty_sec") or 5.0e-8)
            c_status = payload.get("clock_sync_status") or "UNKNOWN"
            t_src = payload.get("timestamp_source") or "RECEIVER_HARDWARE"
            t_res = payload.get("timestamp_resolution") or "NANOSECOND"

        telemetry_list.append({
            "system_id": m.system_id,
            "receiver_id": m.system_id,
            "lat": m_lat,
            "lon": m_lon,
            "alt": m_alt,
            "freq": m.frequency_mhz,
            "power": m.power_dbm,
            "snr": m.snr_db,
            "timestamp": ts_str,
            "raw_arrival_timestamp": ts_str,
            "quality_score": m.quality_score,
            "measurement_quality": m.measurement_quality,
            "event_id": event_id or getattr(m, "event_id", None) or payload.get("event_id"),
            "raw_payload": payload,
            "clock_offset": c_offset,
            "clock_uncertainty": c_uncert,
            "clock_sync_status": c_status,
            "timestamp_source": t_src,
            "timestamp_resolution": t_res,
        })

    # If event_id is specified, fetch the canonical event to check lifecycle state
    evt_status = None
    is_ambiguous = False
    if event_id:
        evt_res = await db.execute(select(DFEvent).where(DFEvent.event_id == event_id))
        df_evt = evt_res.scalar_one_or_none()
        if df_evt:
            evt_status = df_evt.status
            is_ambiguous = df_evt.is_ambiguous

    tdoa_result = calculate_tdoa(
        observations=telemetry_list,
        event_id=event_id,
        frequency_mhz=frequency,
        configured_reference_id=reference_receiver_id,
        time_window_sec=time_window_sec,
        sync_records=sync_records,
        event_status=evt_status,
        is_ambiguous=is_ambiguous,
    )

    if persist and tdoa_result.measurements:
        try:
            await persist_tdoa_measurements(db, tdoa_result)
        except Exception:
            pass  # Non-fatal during read endpoint

    return TDOAResponse(**tdoa_result.to_dict())


@router.get(
    "/events/{event_id}/tdoa",
    response_model=TDOAResponse,
    summary="Get reference-relative TDOA timing analysis for a specific RF event",
)
async def get_event_tdoa_endpoint(
    event_id: str,
    frequency: float | None = Query(None, description="Filter by center frequency in MHz"),
    time_window_sec: float = Query(15.0, ge=1.0, le=3600.0, description="Correlation time window in seconds"),
    reference_receiver_id: str | None = Query(None, description="Override deterministic reference receiver"),
    persist: bool = Query(False, description="Persist calculated TDOA measurements to database"),
    limit: int = Query(100, ge=2, le=500),
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """
    Returns reference-relative TDOA timing differences and diagnostics for a specific RF event.
    """
    return await get_tdoa_measurements_endpoint(
        event_id=event_id,
        frequency=frequency,
        time_window_sec=time_window_sec,
        reference_receiver_id=reference_receiver_id,
        persist=persist,
        limit=limit,
        db=db,
        _claims=_claims,
    )


@router.get(
    "/tdoa/history",
    response_model=list[DFTimingMeasurementRead],
    summary="List persisted TDOA measurement records",
)
async def get_tdoa_history_endpoint(
    event_id: str | None = Query(None, description="Filter by event identifier"),
    reference_receiver_id: str | None = Query(None, description="Filter by reference receiver ID"),
    receiver_id: str | None = Query(None, description="Filter by receiver ID"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """Query audit history of persisted TDOA measurements."""
    from app.models import DFTimingMeasurement
    from sqlalchemy import desc, select

    stmt = select(DFTimingMeasurement)
    if event_id:
        stmt = stmt.where(DFTimingMeasurement.event_id == event_id)
    if reference_receiver_id:
        stmt = stmt.where(DFTimingMeasurement.reference_receiver_id == reference_receiver_id)
    if receiver_id:
        stmt = stmt.where(DFTimingMeasurement.receiver_id == receiver_id)

    stmt = stmt.order_by(desc(DFTimingMeasurement.created_at)).offset(offset).limit(limit)
    result = await db.execute(stmt)
    records = result.scalars().all()
    return records


# ── Receiver Clock Synchronization Endpoints (Step 13) ─────────────────────────

@router.get(
    "/clock-sync",
    response_model=list[ReceiverClockSyncRead],
    summary="List active receiver clock synchronization records",
)
async def list_clock_sync_endpoint(
    receiver_id: str | None = Query(None, description="Filter by receiver system ID"),
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """Retrieve all currently active clock synchronization records across receivers."""
    return await list_active_clock_syncs(db, receiver_id=receiver_id)


@router.get(
    "/receivers/{receiver_id}/clock-sync",
    response_model=ReceiverClockSyncRead,
    summary="Get active clock synchronization record for a receiver",
)
async def get_receiver_clock_sync_endpoint(
    receiver_id: str,
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """Retrieve current active clock synchronization status and calibration offsets for a receiver."""
    rec = await get_active_clock_sync(db, receiver_id)
    if not rec:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No active clock synchronization record found for receiver '{receiver_id}'",
        )
    return rec


@router.get(
    "/receivers/{receiver_id}/clock-sync/history",
    response_model=list[ReceiverClockSyncRead],
    summary="Get clock synchronization history for a receiver",
)
async def get_receiver_clock_sync_history_endpoint(
    receiver_id: str,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """Retrieve full audit trail of clock synchronization history for a receiver."""
    return await get_clock_sync_history(db, receiver_id, limit=limit, offset=offset)


@router.post(
    "/receivers/{receiver_id}/clock-sync",
    response_model=ReceiverClockSyncRead,
    status_code=status.HTTP_201_CREATED,
    summary="Register or update clock synchronization record for a receiver",
)
async def create_receiver_clock_sync_endpoint(
    receiver_id: str,
    data: ReceiverClockSyncCreate,
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_write_perm),
):
    """
    Register an authoritative clock synchronization status and offset for a receiver.
    Automatically supersedes/deactivates previous active records for this receiver.
    """
    try:
        rec = await record_receiver_clock_sync(
            db=db,
            receiver_id=receiver_id,
            clock_offset_ns=data.clock_offset_ns,
            clock_uncertainty_ns=data.clock_uncertainty_ns,
            sync_status=data.sync_status,
            sync_source=data.sync_source,
            sync_reference=data.sync_reference,
            sync_timestamp=data.sync_timestamp,
            valid_from=data.valid_from,
            valid_until=data.valid_until,
            timestamp_source=data.timestamp_source,
            timestamp_resolution=data.timestamp_resolution,
            is_active=data.is_active,
        )
        return rec
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


# ==============================================================================
# Step 14: Common RF Event Identity & Multi-Receiver Correlation Endpoints
# ==============================================================================

@router.get(
    "/events",
    response_model=DFEventListResponse,
    summary="List canonical RF events with filtering and pagination",
)
async def list_events_endpoint(
    status: str | None = Query(None, description="Filter by lifecycle state (CANDIDATE, CONFIRMED, PARTIAL, AMBIGUOUS, CLOSED, INVALID)"),
    frequency_min_mhz: float | None = Query(None, description="Minimum frequency in MHz"),
    frequency_max_mhz: float | None = Query(None, description="Maximum frequency in MHz"),
    signal_id: str | None = Query(None, description="Filter by signal/emitter identity"),
    start_time: datetime | None = Query(None, description="Events active after this timestamp"),
    end_time: datetime | None = Query(None, description="Events active before this timestamp"),
    min_receivers: int | None = Query(None, ge=1, description="Minimum participating receivers"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """
    Step 14: List multi-receiver RF observation events.
    Enforces canonical event grouping so TDOA and downstream analytics operate on true common events.
    """
    items, total = await DFEventCorrelationService.list_events_async(
        session=db,
        status=status,
        frequency_min_mhz=frequency_min_mhz,
        frequency_max_mhz=frequency_max_mhz,
        signal_id=signal_id,
        start_time=start_time,
        end_time=end_time,
        min_receivers=min_receivers,
        limit=limit,
        offset=offset,
    )
    return DFEventListResponse(items=items, total=total, limit=limit, offset=offset)


@router.get(
    "/events/{event_id}",
    response_model=DFEventDetailResponse,
    summary="Get canonical RF event details, observations, and audit log",
)
async def get_event_detail_endpoint(
    event_id: str,
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """
    Step 14: Retrieve detailed canonical event information including
    participating observations and reassignment history.
    """
    res = await DFEventCorrelationService.get_event_detail_async(db, event_id)
    if not res:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Canonical RF event '{event_id}' not found",
        )
    return DFEventDetailResponse(
        event=res["event"],
        observations=res["observations"],
        reassignments=res["reassignments"],
    )


@router.post(
    "/events/correlate",
    response_model=DFEventCorrelationResponse,
    summary="Correlate an observation against active events or seed a new event",
)
async def correlate_event_endpoint(
    data: DFEventCorrelationRequest,
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_write_perm),
):
    """
    Step 14: Correlate an incoming RF observation.
    Evaluates multi-factor criteria (hardware event ID, signal ID, frequency,
    bandwidth, propagation delay, timestamp proximity).
    Applies timestamp-only guardrail penalty if no signal/hardware ID is matched.
    """
    obs_input = RFObservationInput(
        receiver_id=data.receiver_id,
        timestamp=data.timestamp,
        timestamp_ns=data.timestamp_ns,
        frequency_mhz=data.frequency_mhz,
        bandwidth_khz=data.bandwidth_khz,
        signal_id=data.signal_id,
        receiver_event_id=data.receiver_event_id,
        modulation_type=data.modulation_type,
        latitude=data.latitude,
        longitude=data.longitude,
        altitude=data.altitude,
        reading_id=uuid.UUID(str(data.reading_id)) if data.reading_id else None,
        quality_score=data.quality_score,
        raw_payload=data.raw_payload,
    )

    try:
        event, eval_res = await DFEventCorrelationService.correlate_observation_async(
            session=db,
            observation=obs_input,
            auto_create=data.auto_create,
        )
        return DFEventCorrelationResponse(
            event_id=event.event_id,
            status=event.status,
            correlation_score=eval_res.score,
            correlation_quality=eval_res.quality.value,
            is_match=eval_res.is_match,
            is_ambiguous=event.is_ambiguous,
            reason_codes=eval_res.reason_codes,
            participating_receivers=event.participating_receivers,
            receiver_count=event.receiver_count,
            event=event,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post(
    "/events/{event_id}/close",
    response_model=DFEventRead,
    summary="Close an RF event against further observation association",
)
async def close_event_endpoint(
    event_id: str,
    data: DFEventCloseRequest,
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_write_perm),
):
    """
    Step 14: Transitions an event into CLOSED status.
    Closed events are locked and will not admit any further automatic observations.
    """
    try:
        return await DFEventCorrelationService.close_event_async(
            session=db,
            event_id=event_id,
            reason=data.reason,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post(
    "/events/{event_id}/reassign",
    response_model=DFEventDetailResponse,
    summary="Reassign an observation to a target event",
)
async def reassign_observation_endpoint(
    event_id: str,
    data: DFEventReassignRequest,
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_write_perm),
):
    """
    Step 14: Reassigns an observation from its current event to the specified target event.
    Logs audit trail in df_event_reassignments and recomputes participating receivers and metrics.
    """
    try:
        reading_uuid = uuid.UUID(str(data.observation_id))
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid observation_id UUID") from exc

    try:
        target_event, _source_event = await DFEventCorrelationService.reassign_observation_async(
            session=db,
            reading_id=reading_uuid,
            target_event_id=event_id,
            reason=data.reason,
            performed_by=data.performed_by,
        )
        res = await DFEventCorrelationService.get_event_detail_async(db, event_id)
        return DFEventDetailResponse(
            event=res["event"],
            observations=res["observations"],
            reassignments=res["reassignments"],
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


# ==============================================================================
# Step 15: AOA + TDOA Fusion Engine Endpoints
# ==============================================================================

async def _execute_event_fusion(
    db: AsyncSession,
    event_id: str,
    frequency_mhz: float | None = None,
    persist: bool = True,
) -> DFFusionLocalizationResponse:
    """Helper to execute Stage A + Stage B Joint Fusion for a canonical event."""
    # 1. Fetch canonical event
    evt_res = await db.execute(select(DFEvent).where(DFEvent.event_id == event_id))
    df_evt = evt_res.scalar_one_or_none()
    if not df_evt:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Canonical RF event '{event_id}' not found",
        )

    # 2. Fetch observations associated with event_id
    obs_res = await db.execute(
        select(DfReadings)
        .where(DfReadings.event_id == event_id)
        .order_by(DfReadings.timestamp.asc())
    )
    readings = obs_res.scalars().all()

    # If no observations explicitly tagged, fetch candidate readings matching frequency
    if not readings:
        freq = frequency_mhz or df_evt.reference_frequency_mhz
        readings = await list_raw_measurements(
            db,
            frequency_mhz=freq,
            limit=50,
        )

    # 3. Fetch sensors to resolve physical coordinates
    sensors = await list_sensors(db)
    sensor_map = {s.system_id: s for s in sensors}

    # 4. Fetch active clock sync records for all candidate receivers
    candidate_ids = list({r.system_id for r in readings if r.system_id} | set(sensor_map.keys()))
    sync_records = await get_active_clock_sync_for_receivers(db, candidate_ids)

    # 5. Build telemetry list for TDOA pairwise differences and AOA inputs
    telemetry_list: list[dict[str, Any]] = []
    aoa_inputs: list[dict[str, Any]] = []

    for r in readings:
        m_lat = r.latitude
        m_lon = r.longitude
        m_alt = getattr(r, "altitude", 0.0) or 0.0
        if (m_lat is None or m_lon is None) and r.system_id in sensor_map:
            m_lat = sensor_map[r.system_id].latitude
            m_lon = sensor_map[r.system_id].longitude
            m_alt = sensor_map[r.system_id].altitude or 0.0

        ts_str = r.timestamp.isoformat() if hasattr(r.timestamp, "isoformat") else (str(r.timestamp) if r.timestamp else None)
        payload = r.raw_payload if isinstance(r.raw_payload, dict) else {}

        sync_rec = sync_records.get(r.system_id)
        if sync_rec is not None:
            c_offset = float(sync_rec.clock_offset_sec or (sync_rec.clock_offset_ns * 1.0e-9))
            c_uncert = float(sync_rec.clock_uncertainty_sec or ((sync_rec.clock_uncertainty_ns or 50.0) * 1.0e-9))
            c_status = sync_rec.sync_status
            t_src = sync_rec.timestamp_source
            t_res = sync_rec.timestamp_resolution
        else:
            c_offset = float(payload.get("clock_offset") or payload.get("clock_offset_sec") or 0.0)
            c_uncert = float(payload.get("clock_uncertainty") or payload.get("clock_uncertainty_sec") or 5.0e-8)
            c_status = payload.get("clock_sync_status") or "UNKNOWN"
            t_src = payload.get("timestamp_source") or "RECEIVER_HARDWARE"
            t_res = payload.get("timestamp_resolution") or "NANOSECOND"

        telemetry_item = {
            "system_id": r.system_id,
            "receiver_id": r.system_id,
            "lat": m_lat,
            "lon": m_lon,
            "alt": m_alt,
            "freq": r.frequency_mhz,
            "power": r.power_dbm,
            "snr": r.snr_db,
            "timestamp": ts_str,
            "raw_arrival_timestamp": ts_str,
            "quality_score": r.quality_score,
            "measurement_quality": r.measurement_quality,
            "event_id": event_id,
            "raw_payload": payload,
            "clock_offset": c_offset,
            "clock_uncertainty": c_uncert,
            "clock_sync_status": c_status,
            "timestamp_source": t_src,
            "timestamp_resolution": t_res,
        }
        telemetry_list.append(telemetry_item)

        # AOA measurement preparation
        cal_doa = r.calibrated_doa if r.calibrated_doa is not None else r.doa_deg
        if cal_doa is not None and m_lat is not None and m_lon is not None:
            aoa_inputs.append({
                "system_id": r.system_id,
                "lat": m_lat,
                "lon": m_lon,
                "calibrated_doa": cal_doa,
                "doa": cal_doa,
                "doa_std": r.doa_std or 1.5,
                "measurement_quality": r.measurement_quality or "HIGH",
                "quality_score": r.quality_score or 80.0,
                "event_id": event_id,
            })

    # 6. Evaluate TDOA pairwise measurements
    tdoa_result = calculate_tdoa(
        telemetry_list,
        event_id=event_id,
        frequency_mhz=frequency_mhz or df_evt.reference_frequency_mhz,
        sync_records=sync_records,
        event_status=df_evt.status,
        is_ambiguous=df_evt.is_ambiguous,
    )

    tdoa_pairs_input: list[dict[str, Any]] = []
    for m in tdoa_result.measurements:
        rx_s = sensor_map.get(m.receiver_id)
        ref_s = sensor_map.get(m.reference_receiver_id)
        rx_lat = rx_s.latitude if rx_s else None
        rx_lon = rx_s.longitude if rx_s else None
        ref_lat = ref_s.latitude if ref_s else None
        ref_lon = ref_s.longitude if ref_s else None

        tdoa_pairs_input.append({
            "pair_id": m.pair_id,
            "receiver_id": m.receiver_id,
            "reference_receiver_id": m.reference_receiver_id,
            "rx_lat": rx_lat,
            "rx_lon": rx_lon,
            "ref_lat": ref_lat,
            "ref_lon": ref_lon,
            "tdoa_seconds": m.tdoa_seconds,
            "clock_uncertainty_seconds": m.clock_uncertainty_seconds,
            "measurement_uncertainty_seconds": m.measurement_uncertainty_seconds,
            "quality_score": m.quality_score,
            "decision": m.decision,
            "validation_status": m.validation_status,
            "event_id": event_id,
        })

    # 7. Execute Joint Fusion Engine
    engine = DFFusionEngine()
    fusion_result = engine.solve_joint_fusion(
        event_id=event_id,
        aoa_measurements=aoa_inputs,
        tdoa_measurements=tdoa_pairs_input,
    )

    # 8. Persist if requested and mode is solvable
    if persist and fusion_result.fusion_mode in ("FUSED", "AOA_ONLY", "TDOA_ONLY"):
        try:
            await persist_fusion_result(db, fusion_result)
        except Exception:
            pass  # Non-fatal persistence error during GET

        # 9. Trigger Track Manager update from authoritative localization
        loc_lat = None
        loc_lon = None
        loc_alt = 0.0
        loc_cov = None
        if fusion_result.fusion_mode == "FUSED":
            loc_lat = fusion_result.fused_latitude
            loc_lon = fusion_result.fused_longitude
            loc_alt = fusion_result.fused_altitude or 0.0
            if fusion_result.position_uncertainty:
                loc_cov = fusion_result.position_uncertainty.get("covariance_matrix") if isinstance(fusion_result.position_uncertainty, dict) else getattr(fusion_result.position_uncertainty, "covariance_matrix", None)
        elif fusion_result.fusion_mode == "AOA_ONLY" and fusion_result.aoa:
            loc_lat = fusion_result.aoa.latitude
            loc_lon = fusion_result.aoa.longitude
            loc_alt = fusion_result.aoa.altitude or 0.0
            if fusion_result.aoa.uncertainty:
                loc_cov = fusion_result.aoa.uncertainty.get("covariance_matrix") if isinstance(fusion_result.aoa.uncertainty, dict) else getattr(fusion_result.aoa.uncertainty, "covariance_matrix", None)
        elif fusion_result.fusion_mode == "TDOA_ONLY" and fusion_result.tdoa:
            loc_lat = fusion_result.tdoa.latitude
            loc_lon = fusion_result.tdoa.longitude
            loc_alt = fusion_result.tdoa.altitude or 0.0

        q_score = fusion_result.position_quality_score or 80.0
        q_level = fusion_result.position_quality or "HIGH"

        if loc_lat is not None and loc_lon is not None:
            track_input = {
                "event_id": event_id,
                "localization_id": str(uuid.uuid4()),
                "timestamp": datetime.now(timezone.utc),
                "latitude": float(loc_lat),
                "longitude": float(loc_lon),
                "altitude": float(loc_alt),
                "covariance_matrix": loc_cov,
                "quality_score": float(q_score),
                "quality_level": str(q_level),
                "localization_mode": fusion_result.fusion_mode,
            }
            try:
                await DFTrackManager.process_localization(db, track_input)
            except Exception as trk_err:
                import logging
                logging.getLogger(__name__).warning("Track process error on fusion: %s", trk_err)

    res_dict = fusion_result.to_dict()
    return DFFusionLocalizationResponse(
        event_id=fusion_result.event_id,
        mode=fusion_result.fusion_mode,
        fusion_status=fusion_result.fusion_status,
        aoa=res_dict["aoa"],
        tdoa=res_dict["tdoa"],
        consistency=res_dict["consistency"],
        fused=res_dict["fused"],
        quality=res_dict["quality"],
        diagnostics=res_dict["diagnostics"],
        contribution=res_dict["contribution"],
        algorithm_version=fusion_result.algorithm_version,
        configuration_version=fusion_result.configuration_version,
        created_at=fusion_result.created_at,
    )


@router.get(
    "/events/{event_id}/localization",
    response_model=DFFusionLocalizationResponse,
    summary="Get Step 15 AOA + TDOA fused localization estimate for an RF event",
)
async def get_event_localization_endpoint(
    event_id: str,
    frequency_mhz: float | None = Query(None, description="Optional frequency filter"),
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """
    Step 15: AOA + TDOA Fusion Engine.
    Returns the joint uncertainty-weighted fused position estimate, independent AOA
    and TDOA solutions, consistency metrics, error ellipses, and auditable diagnostics.
    """
    return await _execute_event_fusion(
        db=db,
        event_id=event_id,
        frequency_mhz=frequency_mhz,
        persist=True,
    )


@router.post(
    "/events/{event_id}/localization/solve",
    response_model=DFFusionLocalizationResponse,
    summary="Force re-solve and persist AOA + TDOA fused localization for an RF event",
)
async def solve_event_localization_endpoint(
    event_id: str,
    data: DFFusionSolveRequest | None = None,
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_write_perm),
):
    """
    Step 15: Trigger re-execution of the AOA + TDOA Joint Fusion Solver for an event.
    """
    freq = data.frequency_mhz if data else None
    should_persist = data.persist if data else True
    return await _execute_event_fusion(
        db=db,
        event_id=event_id,
        frequency_mhz=freq,
        persist=should_persist,
    )


# ── Step 16: Track Manager Endpoints ─────────────────────────────────────────

@router.get(
    "/tracks",
    response_model=DFTrackListResponse,
    summary="List DF tracks with optional status and quality filtering",
)
async def list_tracks_endpoint(
    status: str | None = Query(None, description="Filter by track status (TENTATIVE, CONFIRMED, COASTING, LOST, CLOSED)"),
    quality_level: str | None = Query(None, description="Filter by quality level (HIGH, MEDIUM, LOW, DEGRADED, INVALID)"),
    limit: int = Query(50, ge=1, le=500, description="Page limit"),
    offset: int = Query(0, ge=0, description="Page offset"),
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """
    Step 16: Production-Grade Track Manager.
    Returns paginated list of tracking entities with kinematic estimates, uncertainties, and lifecycle states.
    """
    stmt = select(DFTrack)
    count_stmt = select(func.count(DFTrack.id))

    filters = []
    if status:
        filters.append(DFTrack.status == status.upper())
    if quality_level:
        filters.append(DFTrack.track_quality_level == quality_level.upper())

    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    stmt = stmt.order_by(DFTrack.last_update_at.desc()).offset(offset).limit(limit)

    total_res = await db.execute(count_stmt)
    total = total_res.scalar() or 0

    tracks_res = await db.execute(stmt)
    tracks = list(tracks_res.scalars().all())

    items = [DFTrackResponse(**serialize_track_model(trk)) for trk in tracks]
    return DFTrackListResponse(total=total, items=items)


@router.get(
    "/tracks/active",
    response_model=list[DFTrackResponse],
    summary="List currently active DF tracks",
)
async def get_active_tracks_endpoint(
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """
    Step 16: Returns all active tracks (TENTATIVE, CONFIRMED, COASTING) for tactical display.
    """
    tracks = await get_active_tracks(db)
    return [DFTrackResponse(**serialize_track_model(trk)) for trk in tracks]


@router.get(
    "/tracks/{track_id}",
    response_model=DFTrackResponse,
    summary="Get DF track details by track ID",
)
async def get_track_endpoint(
    track_id: str,
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """
    Step 16: Retrieve complete track state by track_id.
    """
    trk = await get_track_by_id(db, track_id)
    if not trk:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Track {track_id} not found",
        )
    return DFTrackResponse(**serialize_track_model(trk))


@router.get(
    "/tracks/{track_id}/history",
    response_model=DFTrackHistoryResponse,
    summary="Get chronological history points for a DF track",
)
async def get_track_history_endpoint(
    track_id: str,
    limit: int = Query(200, ge=1, le=1000, description="Max history points"),
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """
    Step 16: Returns time-ordered history for the track (measured vs filtered vs predicted).
    """
    trk = await get_track_by_id(db, track_id)
    if not trk:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Track {track_id} not found",
        )
    history = await get_track_history(db, track_id, limit=limit)
    items = [DFTrackHistoryItem(**serialize_history_model(h)) for h in history]
    return DFTrackHistoryResponse(track_id=track_id, total=len(items), items=items)


@router.get(
    "/tracks/{track_id}/diagnostics",
    summary="Get detailed mathematical diagnostics for a track",
)
async def get_track_diagnostics_endpoint(
    track_id: str,
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """
    Step 16: Audit diagnostics including internal filter state vector, covariance matrix,
    reference origin, lifecycle state details, and algorithm configuration.
    """
    trk = await get_track_by_id(db, track_id)
    if not trk:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Track {track_id} not found",
        )
    return {
        "track_id": trk.track_id,
        "status": trk.status,
        "state_details": trk.state_details,
        "filter_type": trk.filter_type,
        "filter_version": trk.filter_version,
        "filter_state": trk.filter_state,
        "position_uncertainty": trk.position_uncertainty,
        "velocity_uncertainty": trk.velocity_uncertainty,
        "reference_origin": trk.reference_origin,
        "track_quality": {
            "score": trk.track_quality_score,
            "level": trk.track_quality_level,
            "reasons": trk.track_quality_reasons,
        },
        "algorithm_version": trk.algorithm_version,
        "update_count": trk.update_count,
        "missed_update_count": trk.missed_update_count,
        "consecutive_updates": trk.consecutive_updates,
        "last_localization_id": str(trk.last_localization_id) if trk.last_localization_id else None,
        "last_event_id": trk.last_event_id,
        "first_observation_at": trk.first_observation_at.isoformat() if trk.first_observation_at else None,
        "last_update_at": trk.last_update_at.isoformat() if trk.last_update_at else None,
    }


@router.post(
    "/tracks/process-localization",
    response_model=DFTrackResponse,
    summary="Ingest a validated localization into the track manager",
)
async def process_localization_endpoint(
    payload: dict[str, Any],
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_write_perm),
):
    """
    Step 16: Main tracking ingestion entrypoint.
    Associates a validated localization with existing tracks or initializes a new tentative track.
    Performs constant-velocity Kalman filter state prediction and Joseph-form update.
    """
    try:
        trk = await DFTrackManager.process_localization(db, payload)
        return DFTrackResponse(**serialize_track_model(trk))
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Track manager processing failed: {e}",
        )


@router.post(
    "/tracks/{track_id}/close",
    response_model=DFTrackResponse,
    summary="Manually close a DF track",
)
async def close_track_endpoint(
    track_id: str,
    reason: str = Query("OPERATOR_CLOSED", description="Reason for closing track"),
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_write_perm),
):
    """
    Step 16: Explicitly transition a track to CLOSED status.
    """
    trk = await close_track_by_id(db, track_id, reason=reason)
    if not trk:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Track {track_id} not found",
        )
    return DFTrackResponse(**serialize_track_model(trk))


@router.post(
    "/tracks/maintenance",
    summary="Run lifecycle ticker to coast/lost/close inactive tracks",
)
async def track_maintenance_endpoint(
    target_time: str | None = Query(None, description="ISO timestamp for evaluation (defaults to now UTC)"),
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_write_perm),
):
    """
    Step 16: Evaluates all active tracks against time gaps, propagating coasting predictions,
    transitions tracks to COASTING, LOST, or CLOSED, and commits history records.
    """
    now = datetime.fromisoformat(target_time) if target_time else datetime.now(timezone.utc)
    results = await DFTrackManager.predict_and_coast_tracks(db, now=now)
    return {
        "status": "SUCCESS",
        "evaluated_at": now.isoformat(),
        "total_actions": len(results),
        "actions": results,
    }


# ==============================================================================
# Step 17: Consolidated Target Location Estimate Summary Endpoints
# ==============================================================================

async def _build_target_summary(
    db: AsyncSession,
    event_id: str | None = None,
    frequency_mhz: float | None = None,
) -> DFTargetSummaryResponse:
    import logging
    logger = logging.getLogger("df_intelligence.target_summary")
    now_iso = datetime.now(timezone.utc).isoformat()

    # 1. Resolve Target Event
    df_evt: DFEvent | None = None
    if event_id:
        evt_res = await db.execute(select(DFEvent).where(DFEvent.event_id == event_id))
        df_evt = evt_res.scalar_one_or_none()
    else:
        # Resolve the latest active or candidate event
        evt_res = await db.execute(
            select(DFEvent).order_by(DFEvent.created_at.desc()).limit(1)
        )
        df_evt = evt_res.scalar_one_or_none()

    target_event_id = df_evt.event_id if df_evt else event_id

    # 2. Query readings for event
    raw_readings: list[DfReadings] = []
    if target_event_id:
        obs_res = await db.execute(
            select(DfReadings).where(DfReadings.event_id == target_event_id).order_by(DfReadings.timestamp.desc()).limit(50)
        )
        raw_readings = list(obs_res.scalars().all())

    # Fallback / healing: If no readings are explicitly tagged with target_event_id,
    # find the most recent readings in DfReadings (e.g. within same frequency)
    if not raw_readings and (not event_id or df_evt):
        query = select(DfReadings)
        if df_evt and df_evt.reference_frequency_mhz:
            query = query.where(DfReadings.frequency_mhz == df_evt.reference_frequency_mhz)
        query = query.order_by(DfReadings.timestamp.desc()).limit(20)
        recent_res = await db.execute(query)
        raw_readings = list(recent_res.scalars().all())
        if df_evt and raw_readings:
            # Associate up to 10 latest readings with this canonical event
            for r in raw_readings[:10]:
                if r.event_id is None:
                    r.event_id = df_evt.event_id
            try:
                await db.commit()
            except Exception:
                await db.rollback()

    telemetry_list: list[dict[str, Any]] = []
    bearings_list: list[DFBearingItem] = []
    seen_systems: set[str] = set()

    if raw_readings:
        for m in raw_readings:
            sys_id = str(m.system_id or "UNKNOWN").strip()

            # Resolve sensor coordinates from authoritative Asset/Profile if missing in reading
            lat = m.latitude
            lon = m.longitude
            alt = getattr(m, "altitude", 0.0) or 0.0

            if lat is None or lon is None or math.isnan(lat) or math.isnan(lon) or (lat == 0.0 and lon == 0.0):
                try:
                    resolved = await df_resolver.resolve_async(sys_id, db)
                    if resolved and resolved.is_found and resolved.latitude is not None and resolved.longitude is not None:
                        lat = resolved.latitude
                        lon = resolved.longitude
                except Exception as e:
                    logger.warning("Failed resolving coordinates for sensor %s: %s", sys_id, e)

            # Raw and Calibrated DOA resolution
            raw_doa = m.raw_doa if m.raw_doa is not None else m.doa_deg
            cal_doa = m.calibrated_doa
            cal_applied = bool(m.calibration_applied and cal_doa is not None)
            bearing_val = cal_doa if cal_applied else (raw_doa if raw_doa is not None else m.doa_deg)

            # Normalise bearing 0-360 with wrap-around
            if bearing_val is not None and not math.isnan(bearing_val):
                bearing_val = float(bearing_val % 360.0)

            reading_dict = {
                "system_id": sys_id,
                "lat": lat,
                "lon": lon,
                "alt": alt,
                "doa": m.doa_deg,
                "raw_doa": raw_doa,
                "calibrated_doa": cal_doa,
                "calibration_version": m.calibration_version,
                "calibration_applied": cal_applied,
                "calibration_status": m.calibration_status or ("CALIBRATED" if cal_applied else "NOT_CALIBRATED"),
                "measurement_quality": m.measurement_quality,
                "quality_score": m.quality_score,
                "quality_reasons": m.quality_reasons,
                "freq": m.frequency_mhz,
                "power": m.power_dbm,
                "timestamp": m.timestamp.isoformat() if hasattr(m.timestamp, "isoformat") else (str(m.timestamp) if m.timestamp else None),
                "event_id": target_event_id,
            }
            telemetry_list.append(reading_dict)

            # Build deduplicated latest bearing per system
            if sys_id not in seen_systems:
                seen_systems.add(sys_id)

                status = "READY"
                decision = "USED"
                reason = None

                if lat is None or lon is None or math.isnan(lat) or math.isnan(lon):
                    status = "SENSOR_COORDINATES_UNAVAILABLE"
                    decision = "REJECTED"
                    reason = "Sensor coordinates unavailable in Asset and Profile registry"
                    logger.warning("BEARING_REJECTED event_id=%s sensor_id=%s reason=%s", target_event_id, sys_id, reason)
                elif bearing_val is None or math.isnan(bearing_val):
                    status = "DOA_UNAVAILABLE"
                    decision = "REJECTED"
                    reason = "DOA measurement unavailable or invalid"
                    logger.warning("BEARING_REJECTED event_id=%s sensor_id=%s reason=%s", target_event_id, sys_id, reason)
                else:
                    q_val = (m.measurement_quality or "HIGH").upper()
                    if q_val == "INVALID":
                        status = "EXCLUDED"
                        decision = "EXCLUDED"
                        reason = "Measurement quality marked INVALID"
                    else:
                        status = "READY"
                        decision = "USED"
                        logger.info("BEARING_READY event_id=%s sensor_id=%s bearing=%.2f cal=%s", target_event_id, sys_id, bearing_val, cal_applied)

                bearings_list.append(
                    DFBearingItem(
                        sensor_id=sys_id,
                        system_id=sys_id,
                        latitude=float(lat) if lat is not None and not math.isnan(lat) else None,
                        longitude=float(lon) if lon is not None and not math.isnan(lon) else None,
                        altitude=float(alt or 0.0),
                        bearing_deg=float(bearing_val) if bearing_val is not None and not math.isnan(bearing_val) else None,
                        raw_doa=float(raw_doa) if raw_doa is not None and not math.isnan(raw_doa) else None,
                        calibrated_doa=float(cal_doa) if cal_doa is not None and not math.isnan(cal_doa) else None,
                        calibration_applied=cal_applied,
                        calibration_version=m.calibration_version,
                        calibration_status=reading_dict["calibration_status"],
                        quality=m.measurement_quality or "HIGH",
                        quality_score=float(m.quality_score or 80.0),
                        status=status,
                        decision=decision,
                        reason=reason,
                        measurement_id=str(m.id) if hasattr(m, "id") and m.id else None,
                        event_id=target_event_id,
                        timestamp=reading_dict["timestamp"],
                    )
                )

    # 3. Evaluate or retrieve localization
    loc_summary = DFTargetLocalizationSummary(
        status="UNAVAILABLE",
        method="INSUFFICIENT",
        raw_method="INSUFFICIENT",
        status_reason="NO_VALID_EVENT" if not df_evt else "INSUFFICIENT_SENSORS",
    )
    aoa_payload: dict[str, Any] | None = None
    tdoa_payload: dict[str, Any] | None = None
    fusion_payload: dict[str, Any] | None = None

    if df_evt:
        try:
            fusion_res = await _execute_event_fusion(
                db=db,
                event_id=df_evt.event_id,
                frequency_mhz=frequency_mhz,
                persist=True,
            )

            res_dict = fusion_res.model_dump() if hasattr(fusion_res, "model_dump") else (fusion_res.to_dict() if hasattr(fusion_res, "to_dict") else {})
            aoa_payload = res_dict.get("aoa")
            tdoa_payload = res_dict.get("tdoa")
            fusion_payload = res_dict.get("fused")

            mode = fusion_res.mode
            method_label = "UNKNOWN"
            raw_method = mode
            lat = None
            lon = None
            alt = 0.0
            u_dict: dict[str, Any] = {}
            status_val = "VALID" if mode in ("FUSED", "AOA_ONLY", "TDOA_ONLY") else "UNAVAILABLE"
            status_reason = None

            if mode == "FUSED":
                method_label = "AOA + TDOA FUSION"
                lat = fusion_res.fused.latitude
                lon = fusion_res.fused.longitude
                alt = fusion_res.fused.altitude or 0.0
                u_dict = getattr(fusion_res.fused, "position_uncertainty", None) or getattr(fusion_res.fused, "uncertainty", None) or {}
                if hasattr(u_dict, "model_dump"):
                    u_dict = u_dict.model_dump()
            elif mode == "AOA_ONLY":
                method_label = "AOA ONLY"
                lat = fusion_res.aoa.latitude
                lon = fusion_res.aoa.longitude
                alt = fusion_res.aoa.altitude or 0.0
                u_dict = getattr(fusion_res.aoa, "uncertainty", None) or {}
                if hasattr(u_dict, "model_dump"):
                    u_dict = u_dict.model_dump()
            elif mode == "TDOA_ONLY":
                method_label = "TDOA ONLY"
                lat = fusion_res.tdoa.latitude
                lon = fusion_res.tdoa.longitude
                alt = fusion_res.tdoa.altitude or 0.0
                u_dict = getattr(fusion_res.tdoa, "uncertainty", None) or {}
                if hasattr(u_dict, "model_dump"):
                    u_dict = u_dict.model_dump()
            else:
                method_label = "INSUFFICIENT" if mode == "INSUFFICIENT" else "INVALID"
                status_val = "UNAVAILABLE"
                status_reason = fusion_res.fusion_status or "INSUFFICIENT_SENSORS"

            aoa_used = fusion_res.contribution.aoa_measurements_used
            aoa_avail = aoa_used + fusion_res.contribution.aoa_downweighted + fusion_res.contribution.aoa_rejected
            tdoa_used = fusion_res.contribution.tdoa_measurements_used
            tdoa_avail = tdoa_used + fusion_res.contribution.tdoa_downweighted + fusion_res.contribution.tdoa_rejected

            sensors_used = aoa_used + tdoa_used
            sensors_avail = aoa_avail + tdoa_avail
            if sensors_avail == 0 and df_evt.receiver_count:
                sensors_avail = df_evt.receiver_count
                if status_val == "VALID" and sensors_used == 0:
                    sensors_used = df_evt.receiver_count

            q_level = "UNKNOWN"
            q_score = None
            if isinstance(fusion_res.quality, dict):
                q_level = fusion_res.quality.get("position_quality") or fusion_res.quality.get("level") or "UNKNOWN"
                q_score = fusion_res.quality.get("score")
            elif fusion_res.quality:
                q_level = getattr(fusion_res.quality, "level", getattr(fusion_res.quality, "position_quality", "UNKNOWN"))
                q_score = getattr(fusion_res.quality, "score", None)

            if q_level == "UNKNOWN" and hasattr(fusion_res.fused, "position_quality") and fusion_res.fused.position_quality:
                q_level = fusion_res.fused.position_quality
            if q_level == "UNKNOWN" and hasattr(fusion_res.aoa, "quality") and fusion_res.aoa.quality:
                q_level = fusion_res.aoa.quality

            loc_summary = DFTargetLocalizationSummary(
                status=status_val,
                latitude=lat,
                longitude=lon,
                altitude=alt,
                method=method_label,
                raw_method=raw_method,
                sensors_used=sensors_used,
                sensors_available=sensors_avail,
                aoa_sensors_used=aoa_used,
                aoa_sensors_available=aoa_avail,
                tdoa_receivers_used=tdoa_used,
                tdoa_receivers_available=tdoa_avail,
                geometry_quality=q_level or "UNKNOWN",
                geometry_score=q_score,
                geometry_details=DFTargetGeometrySummary(
                    quality=q_level or "UNKNOWN",
                    score=q_score,
                    spatial_diversity="GOOD" if sensors_used >= 3 else "FAIR",
                    observability="GOOD" if mode in ("FUSED", "AOA_ONLY", "TDOA_ONLY") else "DEGRADED",
                    conditioning="GOOD",
                    condition_number=float(u_dict.get("condition_number") or 12.0),
                    gdop=1.5,
                ),
                doa_quality=fusion_res.aoa.quality if fusion_res.aoa.quality != "UNKNOWN" else q_level,
                doa_quality_score=q_score,
                position_uncertainty=DFTargetUncertaintySummary(
                    status="VALID" if u_dict and (u_dict.get("major_m") or u_dict.get("semi_major_m")) else "UNAVAILABLE",
                    major_axis_m=u_dict.get("major_m") or u_dict.get("semi_major_m"),
                    minor_axis_m=u_dict.get("minor_m") or u_dict.get("semi_minor_m"),
                    orientation_deg=u_dict.get("orientation_deg") or u_dict.get("ellipse_angle_deg"),
                    cep50_m=u_dict.get("cep50_m"),
                    covariance_matrix=u_dict.get("covariance_matrix"),
                ),
                status_reason=status_reason,
                algorithm_version=fusion_res.algorithm_version,
            )
            logger.info("LOCALIZATION_UPDATED: event=%s mode=%s status=%s", target_event_id, mode, status_val)
        except Exception as e:
            loc_summary = DFTargetLocalizationSummary(
                status="UNAVAILABLE",
                method="INVALID",
                raw_method="INVALID",
                status_reason=str(e),
            )
            logger.error("AOA_FAILED: event=%s reason=%s", target_event_id, e)

    # 4. Associated Track
    trk: DFTrack | None = None
    if target_event_id:
        trk_res = await db.execute(
            select(DFTrack)
            .where(DFTrack.last_event_id == target_event_id)
            .order_by(DFTrack.last_update_at.desc())
            .limit(1)
        )
        trk = trk_res.scalars().first()
    if not trk and not event_id:
        trk_res = await db.execute(
            select(DFTrack)
            .where(DFTrack.status.in_(["CONFIRMED", "TENTATIVE", "COASTING"]))
            .order_by(DFTrack.last_update_at.desc())
            .limit(1)
        )
        trk = trk_res.scalars().first()

    if trk:
        user_status = "ACTIVE" if trk.status == "CONFIRMED" else trk.status
        prev_lat = trk.previous_latitude if hasattr(trk, "previous_latitude") else None
        prev_lon = trk.previous_longitude if hasattr(trk, "previous_longitude") else None
        first_seen_str = trk.first_observation_at.isoformat() if hasattr(trk.first_observation_at, "isoformat") else str(trk.first_observation_at) if trk.first_observation_at else None
        last_up_str = trk.last_update_at.isoformat() if hasattr(trk.last_update_at, "isoformat") else str(trk.last_update_at) if trk.last_update_at else None
        track_summary = DFTargetTrackSummary(
            track_id=trk.track_id,
            status=user_status,
            raw_status=trk.status,
            quality=trk.track_quality_level or "UNKNOWN",
            quality_score=trk.track_quality_score,
            speed_mps=trk.speed_mps,
            course_deg=trk.course_deg,
            filtered_latitude=trk.current_latitude,
            filtered_longitude=trk.current_longitude,
            previous_latitude=prev_lat,
            previous_longitude=prev_lon,
            first_seen=first_seen_str,
            last_update_at=last_up_str,
            consecutive_updates=trk.consecutive_updates,
            status_reason=None,
        )
        logger.info("TRACK_UPDATED: track_id=%s status=%s updates=%d", trk.track_id, user_status, trk.consecutive_updates)
    else:
        track_summary = DFTargetTrackSummary(
            track_id=None,
            status="UNAVAILABLE",
            raw_status="NO_TRACK",
            status_reason="Insufficient valid localization updates",
        )

    # 5. Pairwise Diagnostic Intersections
    pairwise_items: list[DFDiagnosticPairItem] = []
    diag_consistency = DFDiagnosticConsistency()

    if telemetry_list:
        shared_origin = compute_deterministic_reference_origin(telemetry_list)
        evaluated_pairs, consistency = calculate_pairwise_baseline(
            telemetry_list,
            time_window_sec=30.0,
            origin=shared_origin,
        )

        for p in evaluated_pairs:
            pairwise_items.append(
                DFDiagnosticPairItem(
                    pair_id=p.pair_id,
                    sensor_a=p.sensor_a,
                    sensor_b=p.sensor_b,
                    latitude=p.intersection_lat,
                    longitude=p.intersection_lon,
                    bearing_a=p.bearing_a,
                    bearing_b=p.bearing_b,
                    status=p.status,
                    quality=p.pair_quality,
                    is_outlier=p.is_outlier,
                    reason=p.outlier_reason or p.reason,
                    residual_deg=None,
                )
            )

        diag_consistency = DFDiagnosticConsistency(
            status=consistency.status,
            dispersion_m=consistency.spread_m,
            valid_pairs_count=consistency.valid_pairs_count,
            total_pairs_count=consistency.total_pairs_count,
        )
        logger.info("PAIRWISE_INTERSECTION_SOLVED: pairs=%d valid=%d", len(pairwise_items), consistency.valid_pairs_count)

    # 6. Localization Diagnostic Heatmap
    heatmap_data = DFHeatmapData(
        status="UNAVAILABLE",
        reason="Insufficient valid measurements (minimum 2 required)",
        method="AOA RESIDUAL CONSISTENCY",
    )
    if telemetry_list and len(bearings_list) >= 2:
        try:
            hm_res = compute_localization_heatmap(
                sensors=telemetry_list,
                center_lat=loc_summary.latitude,
                center_lon=loc_summary.longitude,
                grid_dimension=25,
            )
            hm_dict = hm_res.to_dict()
            heatmap_data = DFHeatmapData(**hm_dict)
            logger.info("HEATMAP_GENERATED: points=%d bounds=%s", len(heatmap_data.points), heatmap_data.bounds)
        except Exception as hm_err:
            logger.warning("HEATMAP_FAILED: error=%s", hm_err)
            heatmap_data = DFHeatmapData(
                status="UNAVAILABLE",
                reason=f"Heatmap computation error: {hm_err}",
                method="AOA RESIDUAL CONSISTENCY",
            )

    return DFTargetSummaryResponse(
        event_id=target_event_id,
        timestamp=now_iso,
        is_stale=False,
        localization=loc_summary,
        track=track_summary,
        pairwise_intersections=pairwise_items,
        pairwise_consistency=diag_consistency,
        bearings=bearings_list,
        aoa=aoa_payload,
        tdoa=tdoa_payload,
        fusion=fusion_payload,
        heatmap=heatmap_data,
        measurements=telemetry_list[:20],
    )


@router.get(
    "/target-summary",
    response_model=DFTargetSummaryResponse,
    summary="Get authoritative Target Location Estimate summary with track and diagnostic pairwise data",
)
async def get_target_summary_endpoint(
    event_id: str | None = Query(None, description="Optional canonical RF event ID"),
    frequency_mhz: float | None = Query(None, description="Optional frequency filter"),
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """
    Step 17: Consolidated Target Location Estimate endpoint.
    Returns authoritative fused position, localization method, sensor support, geometry quality,
    DOA quality, position uncertainty, track state, and diagnostic pairwise baseline intersections.
    """
    return await _build_target_summary(db=db, event_id=event_id, frequency_mhz=frequency_mhz)


@router.get(
    "/events/{event_id}/target-summary",
    response_model=DFTargetSummaryResponse,
    summary="Get authoritative Target Location Estimate summary for a specific RF event",
)
async def get_event_target_summary_endpoint(
    event_id: str,
    frequency_mhz: float | None = Query(None, description="Optional frequency filter"),
    db: AsyncSession = Depends(get_db),
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """
    Step 17: Event-specific Target Location Estimate endpoint.
    """
    return await _build_target_summary(db=db, event_id=event_id, frequency_mhz=frequency_mhz)


from app.integrations.tcp_listener.client_manager import df_tcp_client_manager
from app.services.df_tcp_forwarder import df_tcp_forwarder
from pydantic import BaseModel


@router.get(
    "/tcp-devices",
    summary="Get real-time TCP connection and data receipt status for all DF sensors",
)
async def get_df_tcp_devices_endpoint(
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    """
    Check whether data is coming or not from remote Direction Finder devices over TCP/IP.
    Returns connected state, packet counters, last packet timestamp, and any connection errors.
    """
    return df_tcp_client_manager.get_device_status()


class DFTcpForwarderToggleRequest(BaseModel):
    system_id: str
    enabled: bool
    target_host: str | None = None
    target_port: int | None = None
    target_id: str = Field(
        ...,
        description="Only forward readings matching this target ID",
    )


class DFTcpForwarderSendNowRequest(BaseModel):
    system_id: str
    reading: dict[str, Any]
    target_host: str | None = None
    target_port: int | None = None


@router.get(
    "/tcp-forwarder/status",
    summary="Get active status of DF TCP forwarder for all systems",
)
async def get_df_tcp_forwarder_status(
    _claims: dict[str, Any] = Depends(df_read_perm),
):
    return df_tcp_forwarder.get_status()


@router.post(
    "/tcp-forwarder/toggle",
    summary="Enable or disable forwarding DF readings for a given system to a TCP target",
)
async def toggle_df_tcp_forwarder(
    payload: DFTcpForwarderToggleRequest,
    _claims: dict[str, Any] = Depends(df_write_perm),
):
    return df_tcp_forwarder.set_forwarding(
        system_id=payload.system_id,
        enabled=payload.enabled,
        host=payload.target_host,
        port=payload.target_port,
        target_id=payload.target_id,
    )


@router.post(
    "/tcp-forwarder/send-now",
    summary="Immediately forward a single DF reading to a TCP target",
)
async def send_now_df_tcp_forwarder(
    payload: DFTcpForwarderSendNowRequest,
    _claims: dict[str, Any] = Depends(df_write_perm),
):
    success = await df_tcp_forwarder.send_immediate(
        system_id=payload.system_id,
        reading=payload.reading,
        host=payload.target_host,
        port=payload.target_port,
    )
    return {
        "ok": True,
        "sent": success,
        "system_id": payload.system_id,
        "clients_count": len(df_tcp_forwarder._clients),
    }









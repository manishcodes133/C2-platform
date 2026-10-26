"""
DF Sensor & Raw Measurement Service
===================================
Production-grade service managing fixed DF sensor configurations and raw measurements.
Reuses the authoritative Asset + DirectionFinderProfile models and DfReadings table.
"""

from __future__ import annotations

import datetime
from typing import Any
import uuid

from geoalchemy2.elements import WKTElement
from geoalchemy2.shape import to_shape
from sqlalchemy import select, or_, desc
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import Asset, DirectionFinderProfile, DfReadings
from app.schemas import (
    DFSensorCreate,
    DFSensorUpdate,
    DFSensorRead,
    DFRawMeasurementRead,
    DFOrientationReference,
    DFSensorStatus,
)
from app.services.df_resolver import df_resolver, _extract_coords_from_obj
from app.integrations.tcp_listener.client_manager import df_tcp_client_manager


import re
import struct
from geoalchemy2 import Geometry
from sqlalchemy import func


def _extract_asset_coordinates(asset: Asset) -> tuple[float, float]:
    """Extract (lat, lon) from an Asset model, supporting PostGIS WKB binary, WKT, and GeoAlchemy2 elements."""
    lat, lon = _extract_coords_from_obj(asset)
    if (lat is None or lon is None) and hasattr(asset, "location") and asset.location is not None:
        loc = asset.location
        data = getattr(loc, "data", loc)
        if isinstance(data, (bytes, bytearray, memoryview)):
            try:
                b = bytes(data)
                if len(b) >= 21:
                    endian = "<" if b[0] == 1 else ">"
                    geom_type = struct.unpack(f"{endian}I", b[1:5])[0]
                    offset = 9 if (geom_type & 0x20000000) else 5
                    lon_val, lat_val = struct.unpack(f"{endian}dd", b[offset : offset + 16])
                    lat, lon = lat_val, lon_val
            except Exception:
                pass
        else:
            loc_str = str(data)
            m = re.search(r"POINT\s*\(\s*([-\d\.]+)\s+([-\d\.]+)\s*\)", loc_str, re.IGNORECASE)
            if m:
                lon = float(m.group(1))
                lat = float(m.group(2))
    return (float(lat) if lat is not None else 0.0, float(lon) if lon is not None else 0.0)


def _to_sensor_read(
    asset: Asset,
    profile: DirectionFinderProfile,
    sql_lat: float | None = None,
    sql_lon: float | None = None,
) -> DFSensorRead:
    """Map Asset + DirectionFinderProfile to the unified DFSensorRead schema."""
    if sql_lat is not None and sql_lon is not None:
        lat, lon = sql_lat, sql_lon
    else:
        lat, lon = _extract_asset_coordinates(asset)

    alt = asset.height_m if asset.height_m is not None else (profile.mount_height_agl_m or 0.0)
    orientation = asset.bearing_deg if asset.bearing_deg is not None else (profile.heading_alignment_offset_deg or 0.0)
    orientation_ref = profile.bearing_output_reference or "TRUE_NORTH"
    status_str = asset.status or profile.lifecycle_state or "ACTIVE"
    calib = profile.calibration_profile_id or "v1"
    sys_id = profile.network_node_id or asset.name or str(asset.id)

    return DFSensorRead(
        id=str(profile.id),
        system_id=str(sys_id),
        name=asset.name or str(sys_id),
        latitude=float(lat),
        longitude=float(lon),
        altitude=float(alt),
        orientation=float(orientation),
        orientation_reference=str(orientation_ref),
        status=str(status_str),
        calibration_version=str(calib),
        created_at=profile.created_at or asset.created_at,
        updated_at=profile.updated_at,
    )


async def list_sensors(db: AsyncSession) -> list[DFSensorRead]:
    """List all configured Direction Finder sensors with fixed configuration."""
    stmt = (
        select(
            Asset,
            DirectionFinderProfile,
            func.ST_Y(Asset.location.cast(Geometry)).label("lat"),
            func.ST_X(Asset.location.cast(Geometry)).label("lon"),
        )
        .join(DirectionFinderProfile, DirectionFinderProfile.asset_id == Asset.id)
        .where(Asset.type == "DIRECTION_FINDER")
        .order_by(Asset.name.asc())
    )
    result = await db.execute(stmt)
    rows = result.all()

    sensors: list[DFSensorRead] = []
    seen_ids: set[str] = set()

    for asset, profile, lat, lon in rows:
        sensor = _to_sensor_read(asset, profile, sql_lat=lat, sql_lon=lon)
        if sensor.id not in seen_ids:
            seen_ids.add(sensor.id)
            sensors.append(sensor)

    return sensors


async def get_sensor(identifier: str, db: AsyncSession) -> DFSensorRead | None:
    """Find a DF sensor by profile UUID, asset UUID, or system_id (network_node_id)."""
    parsed_uuid: uuid.UUID | None = None
    try:
        parsed_uuid = uuid.UUID(identifier)
    except (ValueError, TypeError):
        parsed_uuid = None

    base_select = select(
        Asset,
        DirectionFinderProfile,
        func.ST_Y(Asset.location.cast(Geometry)).label("lat"),
        func.ST_X(Asset.location.cast(Geometry)).label("lon"),
    ).join(DirectionFinderProfile, DirectionFinderProfile.asset_id == Asset.id)

    # Try UUID match first
    if parsed_uuid:
        stmt = base_select.where(
            or_(
                DirectionFinderProfile.id == parsed_uuid,
                Asset.id == parsed_uuid,
            )
        )
        res = await db.execute(stmt)
        row = res.first()
        if row:
            return _to_sensor_read(row[0], row[1], sql_lat=row[2], sql_lon=row[3])

    # Try system_id / network_node_id or Asset.name match
    stmt = base_select.where(
        or_(
            DirectionFinderProfile.network_node_id == str(identifier),
            Asset.name == str(identifier),
            Asset.signal_source == str(identifier),
        )
    )
    res = await db.execute(stmt)
    row = res.first()
    if row:
        return _to_sensor_read(row[0], row[1], sql_lat=row[2], sql_lon=row[3])

    return None


async def create_sensor(data: DFSensorCreate, db: AsyncSession) -> DFSensorRead:
    """Create a new DF sensor as an Asset + DirectionFinderProfile transactionally."""
    # Check if a DF sensor with the same system_id already exists
    existing = await get_sensor(data.system_id, db)
    if existing:
        raise ValueError(f"DF Sensor with system_id '{data.system_id}' already exists")

    # Check if an asset with this name already exists
    stmt = select(Asset).where(Asset.name == data.name, Asset.type == "DIRECTION_FINDER")
    existing_asset = (await db.execute(stmt)).scalars().first()
    if existing_asset:
        raise ValueError(f"DF Sensor asset with name '{data.name}' already exists")

    status_val = data.status.value if isinstance(data.status, DFSensorStatus) else str(data.status)
    orient_ref = (
        data.orientation_reference.value
        if isinstance(data.orientation_reference, DFOrientationReference)
        else str(data.orientation_reference)
    )

    asset = Asset(
        name=data.name,
        type="DIRECTION_FINDER",
        status=status_val,
        location=WKTElement(f"POINT({data.longitude} {data.latitude})", srid=4326),
        height_m=data.altitude,
        bearing_deg=data.orientation,
        fov_deg=360.0,
        range_m=50000.0,
    )
    db.add(asset)
    await db.flush()

    profile = DirectionFinderProfile(
        asset_id=asset.id,
        network_node_id=data.system_id,
        bearing_output_reference=orient_ref,
        calibration_profile_id=data.calibration_version,
        mount_height_agl_m=data.altitude,
        sensor_boresight_offset_deg=0.0,
        heading_alignment_offset_deg=data.orientation,
        rf_min_mhz=20.0,
        rf_max_mhz=6000.0,
        lifecycle_state=status_val,
    )
    db.add(profile)

    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise ValueError("Database constraint violation when creating DF sensor") from exc

    await db.refresh(asset)
    await db.refresh(profile)

    # Invalidate resolver cache so incoming messages immediately resolve to this sensor
    df_resolver.invalidate_asset(asset_id=asset.id, network_node_id=data.system_id)
    df_tcp_client_manager.sync_from_database_background()

    return _to_sensor_read(asset, profile)


async def update_sensor(identifier: str, data: DFSensorUpdate, db: AsyncSession) -> DFSensorRead | None:
    """Update fixed configuration for a DF sensor."""
    parsed_uuid: uuid.UUID | None = None
    try:
        parsed_uuid = uuid.UUID(identifier)
    except (ValueError, TypeError):
        parsed_uuid = None

    stmt = select(Asset, DirectionFinderProfile).join(
        DirectionFinderProfile, DirectionFinderProfile.asset_id == Asset.id
    )

    if parsed_uuid:
        stmt = stmt.where(
            or_(
                DirectionFinderProfile.id == parsed_uuid,
                Asset.id == parsed_uuid,
            )
        )
    else:
        stmt = stmt.where(
            or_(
                DirectionFinderProfile.network_node_id == str(identifier),
                Asset.name == str(identifier),
            )
        )

    res = await db.execute(stmt)
    row = res.first()
    if not row:
        return None

    asset, profile = row[0], row[1]
    old_network_node_id = profile.network_node_id

    # Apply updates
    if data.name is not None:
        asset.name = data.name

    current_lat, current_lon = _extract_asset_coordinates(asset)
    new_lat = data.latitude if data.latitude is not None else current_lat
    new_lon = data.longitude if data.longitude is not None else current_lon

    if data.latitude is not None or data.longitude is not None:
        asset.location = WKTElement(f"POINT({new_lon} {new_lat})", srid=4326)

    if data.altitude is not None:
        asset.height_m = data.altitude
        profile.mount_height_agl_m = data.altitude

    if data.orientation is not None:
        asset.bearing_deg = data.orientation
        profile.heading_alignment_offset_deg = data.orientation

    if data.orientation_reference is not None:
        val = (
            data.orientation_reference.value
            if isinstance(data.orientation_reference, DFOrientationReference)
            else str(data.orientation_reference)
        )
        profile.bearing_output_reference = val

    if data.status is not None:
        status_val = data.status.value if isinstance(data.status, DFSensorStatus) else str(data.status)
        asset.status = status_val
        profile.lifecycle_state = status_val

    if data.calibration_version is not None:
        profile.calibration_profile_id = data.calibration_version

    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise ValueError("Database constraint violation when updating DF sensor") from exc

    await db.refresh(asset)
    await db.refresh(profile)

    # Invalidate cache for both old and current identifiers
    df_resolver.invalidate_asset(asset_id=asset.id, network_node_id=old_network_node_id)
    df_resolver.invalidate_asset(asset_id=asset.id, network_node_id=profile.network_node_id)
    df_tcp_client_manager.sync_from_database_background()

    return _to_sensor_read(asset, profile)


async def list_raw_measurements(
    db: AsyncSession,
    system_id: str | None = None,
    frequency_mhz: float | None = None,
    start_time: datetime.datetime | None = None,
    end_time: datetime.datetime | None = None,
    quality: str | None = None,
    min_quality_score: float | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[DFRawMeasurementRead]:
    """
    Retrieve historical raw DF sensor measurements from DfReadings.
    Provides clean separation between raw measurements and derived calculations (calibration, quality).
    """
    stmt = select(DfReadings)

    if system_id:
        stmt = stmt.where(DfReadings.system_id == str(system_id))

    if frequency_mhz is not None:
        stmt = stmt.where(DfReadings.frequency_mhz.between(frequency_mhz - 0.050, frequency_mhz + 0.050))

    if start_time:
        stmt = stmt.where(DfReadings.timestamp >= start_time)

    if end_time:
        stmt = stmt.where(DfReadings.timestamp <= end_time)

    if quality and str(quality).strip().upper() != "ALL":
        stmt = stmt.where(DfReadings.measurement_quality == str(quality).strip().upper())

    if min_quality_score is not None:
        stmt = stmt.where(DfReadings.quality_score >= float(min_quality_score))

    stmt = stmt.order_by(desc(DfReadings.timestamp)).offset(offset).limit(limit)

    result = await db.execute(stmt)
    rows = result.scalars().all()

    measurements: list[DFRawMeasurementRead] = []
    for r in rows:
        ts_str = r.timestamp.isoformat() if hasattr(r.timestamp, "isoformat") else str(r.timestamp)
        payload = r.raw_payload if isinstance(r.raw_payload, dict) else {}

        quality_dict = None
        if r.quality_score is not None or r.measurement_quality:
            quality_dict = {
                "score": r.quality_score,
                "level": r.measurement_quality,
                "version": r.quality_version,
                "valid": r.measurement_quality != "INVALID",
                "reasons": r.quality_reasons or [],
                "factors": r.quality_factors or {},
            }

        calc_at_str = (
            r.quality_calculated_at.isoformat()
            if hasattr(r.quality_calculated_at, "isoformat") and r.quality_calculated_at
            else (str(r.quality_calculated_at) if r.quality_calculated_at else None)
        )

        measurements.append(
            DFRawMeasurementRead(
                id=str(r.id),
                system_id=str(r.system_id or ""),
                network_node_id=str(r.system_id or ""),
                timestamp=ts_str,
                frequency=r.frequency_mhz,
                frequency_mhz=r.frequency_mhz,
                bandwidth=r.bandwidth_khz,
                bandwidth_khz=r.bandwidth_khz,
                power=r.power_dbm,
                power_dbm=r.power_dbm,
                snr=r.snr_db,
                snr_db=r.snr_db,
                doa=r.doa_deg,
                doa_deg=r.doa_deg,
                doa_avg=r.doa_avg,
                doa_std=r.doa_std,
                latitude=r.latitude,
                longitude=r.longitude,
                altitude=getattr(r, "altitude", None),
                status=r.status,
                raw_payload=payload,
                raw_doa=r.doa_deg,
                calibrated_doa=r.calibrated_doa,
                calibration_version=r.calibration_version,
                calibration_applied=bool(r.calibration_applied),
                calibration_status=r.calibration_status or "NOT_CALIBRATED",
                # Step 4: Quality Assessment
                quality_score=r.quality_score,
                measurement_quality=r.measurement_quality,
                quality_version=r.quality_version,
                quality_reasons=r.quality_reasons or [],
                quality_factors=r.quality_factors or {},
                quality_calculated_at=calc_at_str,
                quality=quality_dict,
            )
        )

    return measurements

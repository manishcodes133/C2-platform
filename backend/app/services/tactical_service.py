"""
tactical_service.py
Point 8: PostgreSQL + PostGIS spatial query logic
- Device history tracking
- Geofence management
- Proximity queries (ST_DWithin)
- Zone check queries (ST_Within)
"""

import uuid
from datetime import datetime, timezone, timedelta

from fastapi import HTTPException
from geoalchemy2.elements import WKTElement
from geoalchemy2 import Geometry
from sqlalchemy import select, func, text, delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import DeviceHistory, Geofence, GeofenceViolation, Asset


# ─────────────────────────────────────────────
# DEVICE HISTORY
# ─────────────────────────────────────────────

async def record_device_position(
    db: AsyncSession,
    asset_id: uuid.UUID,
    latitude: float,
    longitude: float,
    altitude_m: float | None = None,
    speed_mps: float | None = None,
    heading_deg: float | None = None,
    status: str | None = None,
) -> DeviceHistory:
    """Asset ki current position record karo device_history mein."""

    # Asset exists check
    asset = await db.get(Asset, asset_id)
    if asset is None:
        raise HTTPException(status_code=404, detail="Asset not found")

    entry = DeviceHistory(
        asset_id=asset_id,
        location=WKTElement(f"POINT({longitude} {latitude})", srid=4326),
        altitude_m=altitude_m,
        speed_mps=speed_mps,
        heading_deg=heading_deg,
        status=status,
        recorded_at=datetime.now(timezone.utc),
    )
    db.add(entry)
    await db.commit()
    await db.refresh(entry)
    return entry


async def get_asset_history(
    db: AsyncSession,
    asset_id: uuid.UUID,
    hours: int = 24,
    limit: int = 500,
) -> list[dict]:
    """Asset ki last N hours ki movement history fetch karo."""

    since = datetime.now(timezone.utc) - timedelta(hours=hours)

    result = await db.execute(
        select(
            DeviceHistory.id,
            DeviceHistory.asset_id,
            func.ST_Y(DeviceHistory.location.cast(Geometry)).label("latitude"),
            func.ST_X(DeviceHistory.location.cast(Geometry)).label("longitude"),
            DeviceHistory.altitude_m,
            DeviceHistory.speed_mps,
            DeviceHistory.heading_deg,
            DeviceHistory.status,
            DeviceHistory.recorded_at,
        )
        .where(
            DeviceHistory.asset_id == asset_id,
            DeviceHistory.recorded_at >= since,
        )
        .order_by(DeviceHistory.recorded_at.asc())
        .limit(limit)
    )

    rows = result.all()
    return [
        {
            "id": str(row.id),
            "asset_id": str(row.asset_id),
            "latitude": row.latitude,
            "longitude": row.longitude,
            "altitude_m": row.altitude_m,
            "speed_mps": row.speed_mps,
            "heading_deg": row.heading_deg,
            "status": row.status,
            "recorded_at": row.recorded_at.isoformat() if row.recorded_at else None,
        }
        for row in rows
    ]


async def get_latest_positions(db: AsyncSession) -> list[dict]:
    """Har asset ki sabse latest position fetch karo — DISTINCT ON."""

    result = await db.execute(
        text("""
            SELECT DISTINCT ON (asset_id)
                asset_id,
                ST_Y(location::geometry) AS latitude,
                ST_X(location::geometry) AS longitude,
                altitude_m,
                speed_mps,
                heading_deg,
                status,
                recorded_at
            FROM device_history
            ORDER BY asset_id, recorded_at DESC
        """)
    )

    rows = result.all()
    return [
        {
            "asset_id": str(row.asset_id),
            "latitude": row.latitude,
            "longitude": row.longitude,
            "altitude_m": row.altitude_m,
            "speed_mps": row.speed_mps,
            "heading_deg": row.heading_deg,
            "status": row.status,
            "recorded_at": row.recorded_at.isoformat() if row.recorded_at else None,
        }
        for row in rows
    ]


async def get_assets_near_point(
    db: AsyncSession,
    latitude: float,
    longitude: float,
    radius_meters: float = 5000,
) -> list[dict]:
    """
    ST_DWithin — given point ke radius_meters ke andar
    ke assets fetch karo (latest positions se).
    """

    result = await db.execute(
        text("""
            SELECT DISTINCT ON (dh.asset_id)
                dh.asset_id,
                a.name,
                a.type,
                a.status,
                ST_Y(dh.location::geometry) AS latitude,
                ST_X(dh.location::geometry) AS longitude,
                ST_Distance(
                    dh.location,
                    ST_MakePoint(:lon, :lat)::geography
                ) AS distance_m,
                dh.recorded_at
            FROM device_history dh
            JOIN assets a ON a.id = dh.asset_id
            WHERE ST_DWithin(
                dh.location,
                ST_MakePoint(:lon, :lat)::geography,
                :radius
            )
            ORDER BY dh.asset_id, dh.recorded_at DESC
        """),
        {"lat": latitude, "lon": longitude, "radius": radius_meters},
    )

    rows = result.all()
    return [
        {
            "asset_id": str(row.asset_id),
            "name": row.name,
            "type": row.type,
            "status": row.status,
            "latitude": row.latitude,
            "longitude": row.longitude,
            "distance_m": round(row.distance_m, 1),
            "recorded_at": row.recorded_at.isoformat() if row.recorded_at else None,
        }
        for row in rows
    ]


# ─────────────────────────────────────────────
# GEOFENCES
# ─────────────────────────────────────────────

async def create_geofence(
    db: AsyncSession,
    name: str,
    description: str | None,
    zone_type: str,
    coordinates: list[list[float]],  # [[lon, lat], [lon, lat], ...]
    alert_on_entry: bool = True,
    alert_on_exit: bool = False,
    severity: str = "HIGH",
    created_by: uuid.UUID | None = None,
) -> dict:
    """Naya geofence polygon create karo."""

    # WKT polygon string banana
    if coordinates[0] != coordinates[-1]:
        coordinates = coordinates + [coordinates[0]]  # close the ring

    coord_str = ", ".join(f"{lon} {lat}" for lon, lat in coordinates)
    wkt = f"POLYGON(({coord_str}))"

    geofence = Geofence(
        name=name,
        description=description,
        zone_type=zone_type.upper(),
        boundary=WKTElement(wkt, srid=4326),
        alert_on_entry=alert_on_entry,
        alert_on_exit=alert_on_exit,
        severity=severity.upper(),
        is_active=True,
        created_by=created_by,
    )
    db.add(geofence)
    await db.commit()
    await db.refresh(geofence)

    return {
        "id": str(geofence.id),
        "name": geofence.name,
        "zone_type": geofence.zone_type,
        "severity": geofence.severity,
        "is_active": geofence.is_active,
        "created_at": geofence.created_at.isoformat() if geofence.created_at else None,
    }


async def list_geofences(
    db: AsyncSession,
    active_only: bool = True,
) -> list[dict]:
    """Saare geofences list karo with boundary as GeoJSON."""

    query = select(
        Geofence.id,
        Geofence.name,
        Geofence.description,
        Geofence.zone_type,
        Geofence.alert_on_entry,
        Geofence.alert_on_exit,
        Geofence.severity,
        Geofence.is_active,
        Geofence.created_at,
        func.ST_AsGeoJSON(Geofence.boundary.cast(Geometry)).label("boundary_geojson"),
    )

    if active_only:
        query = query.where(Geofence.is_active == True)

    result = await db.execute(query.order_by(Geofence.created_at.desc()))
    rows = result.all()

    return [
        {
            "id": str(row.id),
            "name": row.name,
            "description": row.description,
            "zone_type": row.zone_type,
            "alert_on_entry": row.alert_on_entry,
            "alert_on_exit": row.alert_on_exit,
            "severity": row.severity,
            "is_active": row.is_active,
            "created_at": row.created_at.isoformat() if row.created_at else None,
            "boundary_geojson": row.boundary_geojson,
        }
        for row in rows
    ]


async def delete_geofence(
    db: AsyncSession,
    geofence_id: uuid.UUID,
) -> bool:
    """Geofence delete karo."""

    row = await db.get(Geofence, geofence_id)
    if row is None:
        return False

    await db.delete(row)
    await db.commit()
    return True


# async def check_point_in_geofences(
async def geofence_check(
    db: AsyncSession,
    latitude: float,
    longitude: float,
) -> list[dict]:
    """
    ST_Within — given point kaunse active geofences ke andar hai?
    Frontend se asset click pe call hoga.
    """

    result = await db.execute(
        text("""
            SELECT
                g.id,
                g.name,
                g.zone_type,
                g.severity,
                g.alert_on_entry,
                g.alert_on_exit
            FROM geofences g
            WHERE g.is_active = TRUE
            AND ST_Within(
                ST_MakePoint(:lon, :lat)::geometry,
                g.boundary::geometry
            )
        """),
        {"lat": latitude, "lon": longitude},
    )

    rows = result.all()
    return [
        {
            "id": str(row.id),
            "name": row.name,
            "zone_type": row.zone_type,
            "severity": row.severity,
            "alert_on_entry": row.alert_on_entry,
            "alert_on_exit": row.alert_on_exit,
        }
        for row in rows
    ]


async def record_geofence_violation(
    db: AsyncSession,
    geofence_id: uuid.UUID,
    asset_id: uuid.UUID,
    violation_type: str,
    latitude: float,
    longitude: float,
) -> dict:
    """Geofence violation record karo — ENTRY ya EXIT."""

    violation = GeofenceViolation(
        geofence_id=geofence_id,
        asset_id=asset_id,
        violation_type=violation_type.upper(),
        location=WKTElement(f"POINT({longitude} {latitude})", srid=4326),
        detected_at=datetime.now(timezone.utc),
    )
    db.add(violation)
    await db.commit()

    return {
        "geofence_id": str(geofence_id),
        "asset_id": str(asset_id),
        "violation_type": violation_type,
        "detected_at": violation.detected_at.isoformat(),
    }


async def get_geofence_violations(
    db: AsyncSession,
    geofence_id: uuid.UUID | None = None,
    asset_id: uuid.UUID | None = None,
    limit: int = 100,
) -> list[dict]:
    """Geofence violations fetch karo."""

    query = select(
        GeofenceViolation.id,
        GeofenceViolation.geofence_id,
        GeofenceViolation.asset_id,
        GeofenceViolation.violation_type,
        GeofenceViolation.detected_at,
        func.ST_Y(GeofenceViolation.location.cast(Geometry)).label("latitude"),
        func.ST_X(GeofenceViolation.location.cast(Geometry)).label("longitude"),
        Geofence.name.label("geofence_name"),
        Asset.name.label("asset_name"),
    ).join(
        Geofence, Geofence.id == GeofenceViolation.geofence_id
    ).join(
        Asset, Asset.id == GeofenceViolation.asset_id
    ).order_by(
        GeofenceViolation.detected_at.desc()
    ).limit(limit)

    if geofence_id:
        query = query.where(GeofenceViolation.geofence_id == geofence_id)
    if asset_id:
        query = query.where(GeofenceViolation.asset_id == asset_id)

    result = await db.execute(query)
    rows = result.all()

    return [
        {
            "id": str(row.id),
            "geofence_id": str(row.geofence_id),
            "geofence_name": row.geofence_name,
            "asset_id": str(row.asset_id),
            "asset_name": row.asset_name,
            "violation_type": row.violation_type,
            "latitude": row.latitude,
            "longitude": row.longitude,
            "detected_at": row.detected_at.isoformat() if row.detected_at else None,
        }
        for row in rows
    ]
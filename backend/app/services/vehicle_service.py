"""
vehicle_service.py
==================
Single service for all vehicle operations.
vehicle_profiles is a linked table (like direction_finder_profiles) — not a separate API.

Provides:
  - list_vehicles()         → joined asset + profile + live telemetry
  - get_vehicle()           → single vehicle with profile
  - create_vehicle()        → creates asset + vehicle_profile in one transaction
  - update_vehicle()        → updates asset + vehicle_profile
  - delete_vehicle()        → deletes asset (cascade deletes profile)
  - get_live_vehicles()     → live telemetry for map
  - get_vehicle_history()   → position trail
"""

import uuid as _uuid
from fastapi import HTTPException, status
from sqlalchemy import select, text, delete
from sqlalchemy.ext.asyncio import AsyncSession
from geoalchemy2.elements import WKTElement

from app.models import Asset, VehicleProfile


def _make_point(lat: float, lon: float) -> WKTElement:
    return WKTElement(f"POINT({lon} {lat})", srid=4326)


VEHICLE_TYPES = [
    "VEHICLE_ARMORED",
    "VEHICLE_PATROL",
    "VEHICLE_TRUCK",
    "VEHICLE_MEDICAL",
    "VEHICLE_CONVOY",
]

OFFLINE_THRESHOLD_SECONDS = 30


# ─── List all vehicles (joined with profile + live telemetry) ─────────────────

async def list_vehicles(db: AsyncSession) -> list[dict]:
    sql = text("""
        SELECT
            a.id          AS asset_id,
            a.name,
            a.type,
            a.status,
            a.device_code,
            ST_Y(COALESCE(s.location, a.location)::geometry) AS latitude,
            ST_X(COALESCE(s.location, a.location)::geometry) AS longitude,
            s.speed_kmh,
            s.heading_deg,
            s.battery_pct,
            s.ignition,
            s.online,
            s.last_seen,
            s.updated_at,
            -- profile
            vp.id             AS profile_id,
            vp.vehicle_number,
            vp.vehicle_type   AS vehicle_sub_type,
            vp.manufacturer,
            vp.model,
            vp.fuel_type,
            vp.crew_capacity,
            vp.max_speed,
            vp.imei_number,
            vp.sim_number,
            vp.status         AS profile_status
        FROM assets a
        LEFT JOIN asset_live_status s  ON s.asset_id = a.id
        LEFT JOIN vehicle_profiles  vp ON vp.asset_id = a.id
        WHERE a.type LIKE 'VEHICLE_%'
        ORDER BY a.name
    """)
    result = await db.execute(sql)
    return [dict(r) for r in result.mappings().all()]


# ─── Get single vehicle ───────────────────────────────────────────────────────

async def get_vehicle(asset_id: _uuid.UUID, db: AsyncSession) -> dict:
    sql = text("""
        SELECT
            a.id          AS asset_id,
            a.name,
            a.type,
            a.status,
            a.device_code,
            ST_Y(COALESCE(s.location, a.location)::geometry) AS latitude,
            ST_X(COALESCE(s.location, a.location)::geometry) AS longitude,
            s.speed_kmh,
            s.heading_deg,
            s.battery_pct,
            s.ignition,
            s.online,
            s.last_seen,
            s.updated_at,
            vp.id             AS profile_id,
            vp.vehicle_number,
            vp.vehicle_type   AS vehicle_sub_type,
            vp.manufacturer,
            vp.model,
            vp.fuel_type,
            vp.crew_capacity,
            vp.max_speed,
            vp.imei_number,
            vp.sim_number,
            vp.status         AS profile_status
        FROM assets a
        LEFT JOIN asset_live_status s  ON s.asset_id = a.id
        LEFT JOIN vehicle_profiles  vp ON vp.asset_id = a.id
        WHERE a.id = :asset_id AND a.type LIKE 'VEHICLE_%'
    """)
    result = await db.execute(sql, {"asset_id": str(asset_id)})
    row = result.mappings().first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found")
    return dict(row)


# ─── Create vehicle (asset + profile in one transaction) ──────────────────────

async def create_vehicle(data: dict, db: AsyncSession) -> dict:
    """
    data keys:
      name, type (VEHICLE_*), latitude, longitude,
      vehicle_number, vehicle_sub_type, manufacturer, model,
      fuel_type, crew_capacity, max_speed, imei_number, sim_number
    """
    # Normalize type
    vtype = (data.get("type") or "VEHICLE_PATROL").strip().upper()
    if not vtype.startswith("VEHICLE_"):
        vtype = "VEHICLE_PATROL"

    # Create asset
    asset = Asset(
        name=data["name"],
        type=vtype,
        status="ACTIVE",
        device_code=data.get("device_code") or data.get("vehicle_number"),
        location=_make_point(
            data.get("latitude", 28.614),
            data.get("longitude", 77.209),
        ) if data.get("latitude") and data.get("longitude") else None,
    )
    db.add(asset)
    await db.flush()  # get asset.id without committing

    # Create vehicle_profile
    profile = VehicleProfile(
        id=_uuid.uuid4(),
        asset_id=asset.id,
        vehicle_number=data.get("vehicle_number", ""),
        vehicle_type=data.get("vehicle_sub_type") or vtype,
        manufacturer=data.get("manufacturer"),
        model=data.get("model"),
        fuel_type=data.get("fuel_type"),
        crew_capacity=data.get("crew_capacity"),
        max_speed=data.get("max_speed"),
        imei_number=data.get("imei_number"),
        sim_number=data.get("sim_number"),
        status="ACTIVE",
    )
    db.add(profile)
    await db.commit()

    return await get_vehicle(asset.id, db)


# ─── Update vehicle ──────────────────────────────────────────────────────────

async def update_vehicle(asset_id: _uuid.UUID, data: dict, db: AsyncSession) -> dict:
    asset = (await db.execute(select(Asset).where(Asset.id == asset_id))).scalar_one_or_none()
    if asset is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found")

    # Update asset fields
    if "name" in data:
        asset.name = data["name"]
    if "type" in data:
        asset.type = data["type"]
    if data.get("latitude") and data.get("longitude"):
        asset.location = _make_point(data["latitude"], data["longitude"])

    # Update or create profile
    profile = (
        await db.execute(select(VehicleProfile).where(VehicleProfile.asset_id == asset_id))
    ).scalar_one_or_none()

    profile_fields = [
        "vehicle_number", "vehicle_type", "manufacturer", "model",
        "fuel_type", "crew_capacity", "max_speed", "imei_number", "sim_number",
    ]

    if profile is None:
        profile = VehicleProfile(id=_uuid.uuid4(), asset_id=asset_id)
        db.add(profile)

    for field in profile_fields:
        if field in data and data[field] is not None:
            # vehicle_type in profile maps to vehicle_sub_type from request
            setattr(profile, field, data[field])

    await db.commit()
    return await get_vehicle(asset_id, db)


# ─── Delete vehicle ──────────────────────────────────────────────────────────

async def delete_vehicle(asset_id: _uuid.UUID, db: AsyncSession) -> None:
    asset = (await db.execute(select(Asset).where(Asset.id == asset_id))).scalar_one_or_none()
    if asset is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vehicle not found")
    # CASCADE will delete vehicle_profiles, asset_live_status, asset_positions
    await db.delete(asset)
    await db.commit()


# ─── Live telemetry (for map + WebSocket) ─────────────────────────────────────

async def get_live_vehicles(db: AsyncSession):
    await db.execute(text("""
        UPDATE asset_live_status
        SET online = FALSE
        WHERE online = TRUE
          AND last_seen < NOW() - INTERVAL '30 seconds'
    """))
    await db.commit()

    sql = text("""
        SELECT
            a.id          AS asset_id,
            a.name,
            a.type,
            ST_Y(s.location::geometry) AS lat,
            ST_X(s.location::geometry) AS lon,
            s.speed_kmh,
            s.heading_deg,
            s.battery_pct,
            s.ignition,
            s.online,
            s.last_seen,
            s.updated_at
        FROM assets a
        JOIN asset_live_status s ON a.id = s.asset_id
        WHERE a.type LIKE 'VEHICLE_%'
        ORDER BY a.name
    """)
    result = await db.execute(sql)
    return result.mappings().all()


# ─── History trail ────────────────────────────────────────────────────────────

async def get_vehicle_history(asset_id, db: AsyncSession):
    sql = text("""
        SELECT
            id, asset_id, speed_kmh, heading_deg, battery_pct, ignition,
            detected_at,
            ST_Y(location::geometry) AS latitude,
            ST_X(location::geometry) AS longitude
        FROM asset_positions
        WHERE asset_id = :asset_id
          AND detected_at >= NOW() - INTERVAL '30 minutes'
        ORDER BY detected_at ASC
        LIMIT 300
    """)
    result = await db.execute(sql, {"asset_id": str(asset_id)})
    return result.mappings().all()


# ─── Events ──────────────────────────────────────────────────────────────────

async def get_vehicle_events(asset_id, db: AsyncSession):
    sql = text("""
        SELECT * FROM asset_events
        WHERE asset_id = :asset_id
        ORDER BY created_at DESC LIMIT 100
    """)
    result = await db.execute(sql, {"asset_id": str(asset_id)})
    return result.mappings().all()

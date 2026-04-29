# """
# tactical_router.py
# Point 8: PostgreSQL + PostGIS endpoints
# - Device history tracking
# - Geofence CRUD
# - Proximity queries
# - Zone violation checks
# """

# import uuid
# from fastapi import APIRouter, Depends, Query
# from pydantic import BaseModel
# from sqlalchemy.ext.asyncio import AsyncSession

# from app.database import get_db
# from app.deps import require_permission
# from app.services.tactical_service import (
#     check_point_in_geofences,
#     create_geofence,
#     delete_geofence,
#     get_asset_history,
#     get_assets_near_point,
#     get_geofence_violations,
#     get_latest_positions,
#     list_geofences,
#     record_device_position,
#     record_geofence_violation,
# )

# router = APIRouter(prefix="/tactical", tags=["tactical"])


# # ─────────────────────────────────────────────
# # REQUEST SCHEMAS
# # ─────────────────────────────────────────────

# class RecordPositionRequest(BaseModel):
#     asset_id:    uuid.UUID
#     latitude:    float
#     longitude:   float
#     altitude_m:  float | None = None
#     speed_mps:   float | None = None
#     heading_deg: float | None = None
#     status:      str   | None = None


# class CreateGeofenceRequest(BaseModel):
#     name:           str
#     description:    str | None = None
#     zone_type:      str = "EXCLUSION"
#     coordinates:    list[list[float]]  # [[lon, lat], ...]
#     alert_on_entry: bool = True
#     alert_on_exit:  bool = False
#     severity:       str = "HIGH"


# class RecordViolationRequest(BaseModel):
#     geofence_id:    uuid.UUID
#     asset_id:       uuid.UUID
#     violation_type: str = "ENTRY"
#     latitude:       float
#     longitude:      float


# # ─────────────────────────────────────────────
# # DEVICE HISTORY ENDPOINTS
# # ─────────────────────────────────────────────

# @router.post("/device-history", status_code=201)
# async def post_device_position(
#     payload: RecordPositionRequest,
#     db: AsyncSession = Depends(get_db),
#     _: dict = Depends(require_permission("assets", "write")),
# ):
#     """Asset ki current position record karo."""
#     entry = await record_device_position(
#         db,
#         asset_id=payload.asset_id,
#         latitude=payload.latitude,
#         longitude=payload.longitude,
#         altitude_m=payload.altitude_m,
#         speed_mps=payload.speed_mps,
#         heading_deg=payload.heading_deg,
#         status=payload.status,
#     )
#     return {"id": str(entry.id), "recorded_at": entry.recorded_at.isoformat()}


# @router.get("/device-history/{asset_id}")
# async def get_history(
#     asset_id: uuid.UUID,
#     hours: int = Query(default=24, ge=1, le=168),
#     limit: int = Query(default=500, ge=1, le=2000),
#     db: AsyncSession = Depends(get_db),
#     _: dict = Depends(require_permission("assets", "read")),
# ):
#     """Asset ki movement history fetch karo (last N hours)."""
#     return await get_asset_history(db, asset_id, hours=hours, limit=limit)


# @router.get("/device-history/latest/all")
# async def get_all_latest(
#     db: AsyncSession = Depends(get_db),
#     _: dict = Depends(require_permission("assets", "read")),
# ):
#     """Har asset ki latest recorded position fetch karo."""
#     return await get_latest_positions(db)


# @router.get("/proximity")
# async def proximity_search(
#     latitude:      float = Query(...),
#     longitude:     float = Query(...),
#     radius_meters: float = Query(default=5000, ge=100, le=100000),
#     db: AsyncSession = Depends(get_db),
#     _: dict = Depends(require_permission("assets", "read")),
# ):
#     """
#     ST_DWithin — given point ke radius ke andar ke assets.
#     Frontend map pe click karke nearby assets dhundhne ke liye.
#     """
#     return await get_assets_near_point(db, latitude, longitude, radius_meters)


# # ─────────────────────────────────────────────
# # GEOFENCE ENDPOINTS
# # ─────────────────────────────────────────────

# @router.post("/geofences", status_code=201)
# async def post_geofence(
#     payload: CreateGeofenceRequest,
#     db: AsyncSession = Depends(get_db),
#     claims: dict = Depends(require_permission("assets", "write")),
# ):
#     """Naya geofence polygon create karo."""
#     created_by = uuid.UUID(claims["sub"]) if claims.get("sub") else None
#     return await create_geofence(
#         db,
#         name=payload.name,
#         description=payload.description,
#         zone_type=payload.zone_type,
#         coordinates=payload.coordinates,
#         alert_on_entry=payload.alert_on_entry,
#         alert_on_exit=payload.alert_on_exit,
#         severity=payload.severity,
#         created_by=created_by,
#     )


# @router.get("/geofences")
# async def get_geofences(
#     active_only: bool = Query(default=True),
#     db: AsyncSession = Depends(get_db),
#     _: dict = Depends(require_permission("assets", "read")),
# ):
#     """Saare geofences list karo with GeoJSON boundary."""
#     return await list_geofences(db, active_only=active_only)


# @router.delete("/geofences/{geofence_id}")
# async def remove_geofence(
#     geofence_id: uuid.UUID,
#     db: AsyncSession = Depends(get_db),
#     _: dict = Depends(require_permission("assets", "write")),
# ):
#     """Geofence delete karo."""
#     deleted = await delete_geofence(db, geofence_id)
#     if not deleted:
#         from fastapi import HTTPException
#         raise HTTPException(status_code=404, detail="Geofence not found")
#     return {"deleted": True}


# @router.get("/geofences/check")
# async def check_geofences(
#     latitude:  float = Query(...),
#     longitude: float = Query(...),
#     db: AsyncSession = Depends(get_db),
#     _: dict = Depends(require_permission("assets", "read")),
# ):
#     """
#     ST_Within — given point kaunse active geofences ke andar hai?
#     Asset click pe call karo.
#     """
#     return await check_point_in_geofences(db, latitude, longitude)


# # ─────────────────────────────────────────────
# # GEOFENCE VIOLATIONS ENDPOINTS
# # ─────────────────────────────────────────────

# @router.post("/geofences/violations", status_code=201)
# async def post_violation(
#     payload: RecordViolationRequest,
#     db: AsyncSession = Depends(get_db),
#     _: dict = Depends(require_permission("assets", "write")),
# ):
#     """Geofence violation record karo (ENTRY ya EXIT)."""
#     return await record_geofence_violation(
#         db,
#         geofence_id=payload.geofence_id,
#         asset_id=payload.asset_id,
#         violation_type=payload.violation_type,
#         latitude=payload.latitude,
#         longitude=payload.longitude,
#     )


# @router.get("/geofences/violations")
# async def get_violations(
#     geofence_id: uuid.UUID | None = Query(default=None),
#     asset_id:    uuid.UUID | None = Query(default=None),
#     limit:       int              = Query(default=100, ge=1, le=500),
#     db: AsyncSession = Depends(get_db),
#     _: dict = Depends(require_permission("assets", "read")),
# ):
#     """Geofence violations fetch karo — filter by geofence ya asset."""
#     return await get_geofence_violations(db, geofence_id=geofence_id, asset_id=asset_id, limit=limit)

"""
tactical_router.py
Point 8: PostgreSQL + PostGIS endpoints
"""

import uuid
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.deps import require_permission
from app.services.tactical_service import (
    # check_point_in_geofences,
    geofence_check,
    create_geofence,
    delete_geofence,
    get_asset_history,
    get_assets_near_point,
    get_geofence_violations,
    get_latest_positions,
    list_geofences,
    record_device_position,
    record_geofence_violation,
)

router = APIRouter(prefix="/tactical", tags=["tactical"])


# ── Request Schemas ──────────────────────────────────────────────────────────

class RecordPositionRequest(BaseModel):
    asset_id:    uuid.UUID
    latitude:    float
    longitude:   float
    altitude_m:  float | None = None
    speed_mps:   float | None = None
    heading_deg: float | None = None
    status:      str   | None = None


class CreateGeofenceRequest(BaseModel):
    name:           str
    description:    str | None = None
    zone_type:      str = "EXCLUSION"
    coordinates:    list[list[float]]
    alert_on_entry: bool = True
    alert_on_exit:  bool = False
    severity:       str = "HIGH"


class RecordViolationRequest(BaseModel):
    geofence_id:    uuid.UUID
    asset_id:       uuid.UUID
    violation_type: str = "ENTRY"
    latitude:       float
    longitude:      float


# ── Device History ───────────────────────────────────────────────────────────

@router.post("/device-history", status_code=201)
async def post_device_position(
    payload: RecordPositionRequest,
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("assets", "write")),
):
    entry = await record_device_position(
        db,
        asset_id=payload.asset_id,
        latitude=payload.latitude,
        longitude=payload.longitude,
        altitude_m=payload.altitude_m,
        speed_mps=payload.speed_mps,
        heading_deg=payload.heading_deg,
        status=payload.status,
    )
    return {"id": str(entry.id), "recorded_at": entry.recorded_at.isoformat()}


@router.get("/device-history/latest/all")
async def get_all_latest(
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("assets", "read")),
):
    """Har asset ki latest recorded position."""
    return await get_latest_positions(db)


@router.get("/device-history/{asset_id}")
async def get_history(
    asset_id: uuid.UUID,
    hours: int = Query(default=24, ge=1, le=168),
    limit: int = Query(default=500, ge=1, le=2000),
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("assets", "read")),
):
    """Asset ki movement history (last N hours)."""
    return await get_asset_history(db, asset_id, hours=hours, limit=limit)


# ── Proximity ────────────────────────────────────────────────────────────────

@router.get("/proximity")
async def proximity_search(
    latitude:      float = Query(...),
    longitude:     float = Query(...),
    radius_meters: float = Query(default=5000, ge=100, le=100000),
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("assets", "read")),
):
    """ST_DWithin — given point ke radius ke andar ke assets."""
    return await get_assets_near_point(db, latitude, longitude, radius_meters)


# ── Geofences ────────────────────────────────────────────────────────────────

@router.post("/geofences", status_code=201)
async def post_geofence(
    payload: CreateGeofenceRequest,
    db: AsyncSession = Depends(get_db),
    claims: dict = Depends(require_permission("assets", "write")),
):
    """Naya geofence polygon create karo."""
    created_by = uuid.UUID(claims["sub"]) if claims.get("sub") else None
    return await create_geofence(
        db,
        name=payload.name,
        description=payload.description,
        zone_type=payload.zone_type,
        coordinates=payload.coordinates,
        alert_on_entry=payload.alert_on_entry,
        alert_on_exit=payload.alert_on_exit,
        severity=payload.severity,
        created_by=created_by,
    )


@router.get("/geofences")
async def get_geofences(
    active_only: bool = Query(default=True),
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("assets", "read")),
):
    """Saare geofences list karo with GeoJSON boundary."""
    return await list_geofences(db, active_only=active_only)


# IMPORTANT: /geofences/check aur /geofences/violations
# /geofences/{geofence_id} SE PEHLE define hone chahiye
# warna FastAPI "check" aur "violations" ko UUID samajh lega

@router.get("/geofences/check")
async def check_geofences(
    latitude:  float = Query(...),
    longitude: float = Query(...),
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("assets", "read")),
):
    """ST_Within — given point kaunse active geofences ke andar hai?"""
    # return await check_point_in_geofences(db, latitude, longitude)
    return await geofence_check(db, latitude, longitude)


@router.get("/geofences/violations")
async def get_violations(
    geofence_id: uuid.UUID | None = Query(default=None),
    asset_id:    uuid.UUID | None = Query(default=None),
    limit:       int              = Query(default=100, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("assets", "read")),
):
    """Geofence violations fetch karo."""
    return await get_geofence_violations(
        db,
        geofence_id=geofence_id,
        asset_id=asset_id,
        limit=limit,
    )


@router.post("/geofences/violations", status_code=201)
async def post_violation(
    payload: RecordViolationRequest,
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("assets", "write")),
):
    """Geofence violation record karo (ENTRY ya EXIT)."""
    return await record_geofence_violation(
        db,
        geofence_id=payload.geofence_id,
        asset_id=payload.asset_id,
        violation_type=payload.violation_type,
        latitude=payload.latitude,
        longitude=payload.longitude,
    )


@router.delete("/geofences/{geofence_id}")
async def remove_geofence(
    geofence_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("assets", "write")),
):
    """Geofence delete karo."""
    deleted = await delete_geofence(db, geofence_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Geofence not found")
    return {"deleted": True}
"""
vehicle_router.py
=================
Single /vehicles API module.
vehicle_profiles is an internal DB table (like direction_finder_profiles).
All business logic lives here — no separate vehicle-profile endpoints.

Endpoints:
  POST   /vehicles/           → create vehicle (asset + profile)
  GET    /vehicles/           → list all vehicles (joined)
  GET    /vehicles/live       → live telemetry for map
  GET    /vehicles/{id}       → single vehicle detail
  PUT    /vehicles/{id}       → update vehicle
  DELETE /vehicles/{id}       → delete vehicle
  GET    /vehicles/{id}/history → position trail
"""

import uuid
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from pydantic import BaseModel, Field

from app.database import get_db
from app.deps import require_permission
from app.schemas import VehicleLiveRead, VehicleHistoryRead, VehicleEventRead
from app.services.vehicle_service import (
    list_vehicles,
    get_vehicle,
    create_vehicle,
    update_vehicle,
    delete_vehicle,
    get_live_vehicles,
    get_vehicle_history,
    get_vehicle_events,
)

router = APIRouter(prefix="/vehicles", tags=["vehicles"])


# ─── Request schemas (specific to this router) ────────────────────────────────

class VehicleCreateRequest(BaseModel):
    name: str
    type: str = "VEHICLE_PATROL"
    latitude: float | None = None
    longitude: float | None = None
    device_code: str | None = None
    # Profile fields
    vehicle_number: str = ""
    vehicle_sub_type: str | None = None
    manufacturer: str | None = None
    model: str | None = None
    fuel_type: str | None = None
    crew_capacity: int | None = None
    max_speed: float | None = None
    imei_number: str | None = None
    sim_number: str | None = None


class VehicleUpdateRequest(BaseModel):
    name: str | None = None
    type: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    vehicle_number: str | None = None
    vehicle_type: str | None = None
    manufacturer: str | None = None
    model: str | None = None
    fuel_type: str | None = None
    crew_capacity: int | None = None
    max_speed: float | None = None
    imei_number: str | None = None
    sim_number: str | None = None


# ─── Endpoints ────────────────────────────────────────────────────────────────

@router.post("/")
@router.post("", include_in_schema=False)
async def create(
    data: VehicleCreateRequest,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("assets", "write")),
):
    return await create_vehicle(data.model_dump(), db)


@router.get("/")
@router.get("", include_in_schema=False)
async def list_all(
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("assets", "read")),
):
    return await list_vehicles(db)


@router.get("/live", response_model=list[VehicleLiveRead])
async def live(
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("assets", "read")),
):
    return await get_live_vehicles(db)


@router.get("/{asset_id}")
async def one(
    asset_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("assets", "read")),
):
    return await get_vehicle(asset_id, db)


@router.put("/{asset_id}")
async def update(
    asset_id: uuid.UUID,
    data: VehicleUpdateRequest,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("assets", "write")),
):
    return await update_vehicle(asset_id, data.model_dump(exclude_unset=True), db)


@router.delete("/{asset_id}", status_code=204)
async def remove(
    asset_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("assets", "write")),
):
    await delete_vehicle(asset_id, db)


@router.get("/{asset_id}/history", response_model=list[VehicleHistoryRead])
async def history(
    asset_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("assets", "read")),
):
    return await get_vehicle_history(asset_id, db)


@router.get("/{asset_id}/events", response_model=list[VehicleEventRead])
async def events(
    asset_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("assets", "read")),
):
    return await get_vehicle_events(asset_id, db)

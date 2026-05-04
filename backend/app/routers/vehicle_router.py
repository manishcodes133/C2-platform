
import uuid
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.deps import require_permission
from app.schemas import (
    VehicleRead,
    VehicleLiveRead,
    VehicleHistoryRead,
    VehicleEventRead,
)
from app.services.vehicle_service import (
    list_vehicles,
    get_vehicle,
    get_live_vehicles,
    get_vehicle_history,
    get_vehicle_events,
)

router = APIRouter(prefix="/vehicles", tags=["vehicles"])


def _to_vehicle_read(row):
    return VehicleRead(
        id=row.id,
        name=row.name,
        type=row.type,
        status=row.status,
        latitude=row.latitude,
        longitude=row.longitude,
        created_at=row.created_at,
    )


@router.get("", response_model=list[VehicleRead], include_in_schema=False)
@router.get("/", response_model=list[VehicleRead])
async def list_all(
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("assets", "read")),
):
    rows = await list_vehicles(db)
    return [_to_vehicle_read(row) for row in rows]


@router.get("/live", response_model=list[VehicleLiveRead])
async def live(
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("assets", "read")),
):
    return await get_live_vehicles(db)


@router.get("/{asset_id}", response_model=VehicleRead)
async def one(
    asset_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("assets", "read")),
):
    row = await get_vehicle(asset_id, db)
    return _to_vehicle_read(row)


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


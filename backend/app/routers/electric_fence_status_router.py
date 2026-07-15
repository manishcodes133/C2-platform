import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_db
from app.deps import require_permission
from app.schemas import ElectricFenceStatusRead
from app.services.electric_fence_status_service import (
    list_electric_fence_statuses,
    get_electric_fence_status,
)

router = APIRouter(prefix="/electric-fences/status", tags=["electric-fences"])


@router.get("/", response_model=list[ElectricFenceStatusRead])
async def list_all(db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_permission("electric_fence", "read"))):
    return await list_electric_fence_statuses(db)


@router.get("/{asset_id}", response_model=ElectricFenceStatusRead)
async def get_one(asset_id: uuid.UUID, db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_permission("electric_fence", "read"))):
    row = await get_electric_fence_status(asset_id, db)
    if row is None:
        raise HTTPException(status_code=404, detail="Status not found")
    return row
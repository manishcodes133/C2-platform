import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_db
from app.deps import require_permission
from app.schemas import ElectricFenceProfileCreate, ElectricFenceProfileRead, ElectricFenceProfileUpdate
from app.services.electric_fence_service import (
    create_electric_fence_profile,
    delete_electric_fence_profile,
    get_electric_fence_profile,
    list_electric_fence_profiles,
    update_electric_fence_profile,
)

router = APIRouter(prefix="/electric-fences", tags=["electric-fences"])


@router.post("", response_model=ElectricFenceProfileRead, include_in_schema=False)
@router.post("/", response_model=ElectricFenceProfileRead)
async def create(data: ElectricFenceProfileCreate, db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_permission("electric_fence", "write"))):
    try:
        return await create_electric_fence_profile(data, db)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("", response_model=list[ElectricFenceProfileRead], include_in_schema=False)
@router.get("/", response_model=list[ElectricFenceProfileRead])
async def list_all(db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_permission("electric_fence", "read"))):
    return await list_electric_fence_profiles(db)


@router.get("/{profile_id}", response_model=ElectricFenceProfileRead)
async def get_one(profile_id: uuid.UUID, db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_permission("electric_fence", "read"))):
    row = await get_electric_fence_profile(profile_id, db)
    if row is None:
        raise HTTPException(status_code=404, detail="Electric fence profile not found")
    return row


@router.patch("/{profile_id}", response_model=ElectricFenceProfileRead)
async def update(profile_id: uuid.UUID, data: ElectricFenceProfileUpdate, db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_permission("electric_fence", "write"))):
    row = await update_electric_fence_profile(profile_id, data, db)
    if row is None:
        raise HTTPException(status_code=404, detail="Electric fence profile not found")
    return row


@router.delete("/{profile_id}")
async def delete(profile_id: uuid.UUID, db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_permission("electric_fence", "write"))):
    deleted = await delete_electric_fence_profile(profile_id, db)
    if not deleted:
        raise HTTPException(status_code=404, detail="Electric fence profile not found")
    return {"deleted": True}
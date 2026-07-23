import uuid
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_db
from app.deps import require_permission
from app.schemas import (
    ElectricFenceFencePathRead,
    ElectricFenceFencePathSyncResult,
    ElectricFencePathPointCreate,
)
from app.services.electric_fence_path_service import (
    add_point_to_fence_path,
    delete_fence_path_point,
    get_fence_path,
    list_fence_paths,
    sync_fence_paths_from_file,
    update_fence_path_point,
)

router = APIRouter(prefix="/electric-fences/paths", tags=["electric-fences"])


@router.post("/upload", response_model=ElectricFenceFencePathSyncResult)
async def upload_fence_paths(
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("electric_fence_path", "write")),
):
    try:
        contents = await file.read()
        return await sync_fence_paths_from_file(contents, file.filename or "", db)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/", response_model=list[ElectricFenceFencePathRead])
async def list_all(
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("electric_fence", "read")),
):
    return await list_fence_paths(db)


@router.get("/{asset_id}", response_model=ElectricFenceFencePathRead)
async def get_one(
    asset_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("electric_fence", "read")),
):
    row = await get_fence_path(asset_id, db)
    if row is None:
        raise HTTPException(status_code=404, detail="No fence path configured for this asset")
    return row


@router.post("/{asset_id}/points", response_model=ElectricFenceFencePathRead)
async def add_point(
    asset_id: uuid.UUID,
    payload: ElectricFencePathPointCreate,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("electric_fence_path", "write")),
):
    try:
        return await add_point_to_fence_path(asset_id, payload.lat, payload.lon, db)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.patch("/{asset_id}/points/{point_id}", response_model=ElectricFenceFencePathRead)
async def update_point(
    asset_id: uuid.UUID,
    point_id: str,
    payload: ElectricFencePathPointCreate,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("electric_fence_path", "write")),
):
    try:
        return await update_fence_path_point(asset_id, point_id, payload.lat, payload.lon, db)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/{asset_id}/points/{point_id}", response_model=ElectricFenceFencePathRead)
async def delete_point(
    asset_id: uuid.UUID,
    point_id: str,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("electric_fence_path", "write")),
):
    try:
        return await delete_fence_path_point(asset_id, point_id, db)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
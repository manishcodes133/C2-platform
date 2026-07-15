import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_db
from app.deps import require_permission
from app.services.electric_fence_command_service import send_fence_command

router = APIRouter(prefix="/electric-fences", tags=["electric-fences"])


@router.post("/{asset_id}/command/{action}")
async def send_command(
    asset_id: uuid.UUID,
    action: str,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("electric_fence", "write")),
):
    if action not in {"fence", "ack", "gd1", "gd2"}:
        raise HTTPException(status_code=400, detail="Invalid action")
    try:
        return await send_fence_command(asset_id, action, db)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
from fastapi import APIRouter, Depends
print("[OK] SOP ROUTER FILE LOADED")
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import AsyncSessionLocal
from app.schemas import SopLaunchRequest, SopStepCompleteRequest, SopStepNoteRequest
from app.services.sop_service import (
    launch_sop,
    get_sop_by_alert,
    complete_sop_step,
    add_sop_step_note,
)

router = APIRouter(prefix="/sop", tags=["sop"])


async def get_db():
    async with AsyncSessionLocal() as session:
        yield session


@router.get("/alert/{alert_id}")
async def get_sop_for_alert(alert_id: str, db: AsyncSession = Depends(get_db)):
    return await get_sop_by_alert(db, alert_id)


@router.post("/alert/{alert_id}/launch")
async def launch_sop_for_alert(
    alert_id: str,
    payload: SopLaunchRequest,
    db: AsyncSession = Depends(get_db),
):
    return await launch_sop(db, alert_id, payload.user_id)


@router.post("/steps/{step_id}/complete")
async def complete_step(
    step_id: str,
    payload: SopStepCompleteRequest,
    db: AsyncSession = Depends(get_db),
):
    return await complete_sop_step(db, step_id, payload.note)


@router.post("/steps/{step_id}/note")
async def add_step_note(
    step_id: str,
    payload: SopStepNoteRequest,
    db: AsyncSession = Depends(get_db),
):
    return await add_sop_step_note(db, step_id, payload.note)
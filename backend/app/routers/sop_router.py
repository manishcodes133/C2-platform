import logging

from fastapi import APIRouter, Depends
print("[OK] SOP ROUTER FILE LOADED")
from sqlalchemy.ext.asyncio import AsyncSession

from app import audit
from app.database import AsyncSessionLocal
from app.deps import get_current_user_claims, session_user_id
from app.schemas import SopLaunchRequest, SopStepCompleteRequest, SopStepNoteRequest
from app.services.sop_service import (
    launch_sop,
    get_sop_by_alert,
    complete_sop_step,
    add_sop_step_note,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/sop", tags=["sop"])


async def get_db():
    async with AsyncSessionLocal() as session:
        yield session


@router.get("/alert/{alert_id}")
async def get_sop_for_alert(alert_id: str, db: AsyncSession = Depends(get_db), _auth_claims: dict = Depends(get_current_user_claims)):
    return await get_sop_by_alert(db, alert_id)


@router.post("/alert/{alert_id}/launch")
async def launch_sop_for_alert(
    alert_id: str,
    payload: SopLaunchRequest | None = None,
    db: AsyncSession = Depends(get_db),
    claims: dict = Depends(get_current_user_claims),
):
    # The launching user is the authenticated session's user. A body user_id
    # is still accepted for older clients but ignored; a mismatch is logged
    # as a possible spoofing attempt.
    user_id = session_user_id(claims)
    if payload is not None and payload.user_id is not None and payload.user_id != user_id:
        logger.warning(
            "sop.launch body user_id ignored alert=%s session_user=%s body_user=%s",
            alert_id, user_id, payload.user_id,
        )
    result = await launch_sop(db, alert_id, user_id)
    audit.log("sop.launch", "alert", alert_id, {"alert_id": alert_id})
    return result


# SopStepInstance has no completed_by / noted_by column (assigned_to is the
# assignment and must not be repurposed), so step actors are logged, not stored.
@router.post("/steps/{step_id}/complete")
async def complete_step(
    step_id: str,
    payload: SopStepCompleteRequest,
    db: AsyncSession = Depends(get_db),
    claims: dict = Depends(get_current_user_claims),
):
    logger.info("sop.step.complete step=%s user=%s", step_id, session_user_id(claims))
    result = await complete_sop_step(db, step_id, payload.note)
    audit.log("sop.step_complete", "sop_step", step_id, {"step_id": step_id, "has_note": bool(payload.note)})
    return result


@router.post("/steps/{step_id}/note")
async def add_step_note(
    step_id: str,
    payload: SopStepNoteRequest,
    db: AsyncSession = Depends(get_db),
    claims: dict = Depends(get_current_user_claims),
):
    logger.info("sop.step.note step=%s user=%s", step_id, session_user_id(claims))
    result = await add_sop_step_note(db, step_id, payload.note)
    audit.log("sop.step_note", "sop_step", step_id, {"step_id": step_id})
    return result

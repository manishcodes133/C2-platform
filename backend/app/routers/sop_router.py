import logging
import uuid

from app.repositories.sop_attachment_repository import SopAttachmentRepository
from app.services.sop_attachment_service import SopAttachmentService
from fastapi import APIRouter, Depends
print("[OK] SOP ROUTER FILE LOADED")
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text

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


# @router.post("/alert/{alert_id}/launch")
# async def launch_sop_for_alert(
#     alert_id: str,
#     payload: SopLaunchRequest | None = None,
#     db: AsyncSession = Depends(get_db),
#     claims: dict = Depends(get_current_user_claims),
# ):
#     # The launching user is the authenticated session's user. A body user_id
#     # is still accepted for older clients but ignored; a mismatch is logged
#     # as a possible spoofing attempt.
#     user_id = session_user_id(claims)
#     if payload is not None and payload.user_id is not None and payload.user_id != user_id:
#         logger.warning(
#             "sop.launch body user_id ignored alert=%s session_user=%s body_user=%s",
#             alert_id, user_id, payload.user_id,
#         )
#     result = await launch_sop(db, alert_id, user_id)
#     audit.log("sop.launch", "alert", alert_id, {"alert_id": alert_id})
#     return result


@router.post("/alert/{alert_id}/launch")
async def launch_sop_for_alert(
    alert_id: str,
    payload: SopLaunchRequest,
    db: AsyncSession = Depends(get_db),
):
    user_id = payload.user_id

    if not user_id:
        raise HTTPException(
            status_code=400,
            detail="User ID is required to launch SOP"
        )

    # Verify that the user is assigned to this alert
    assignment_result = await db.execute(
        text("""
            SELECT user_id
            FROM public.alert_assignments
            WHERE alert_id = CAST(:alert_id AS UUID)
              AND user_id = CAST(:user_id AS UUID)
            LIMIT 1
        """),
        {
            "alert_id": alert_id,
            "user_id": user_id
        }
    )

    assigned_user = assignment_result.scalar_one_or_none()

    if assigned_user is None:
        raise HTTPException(
            status_code=403,
            detail="You are not assigned to this alert and cannot launch its SOP"
        )

    # User is assigned, allow SOP launch
    result = await launch_sop(db, alert_id, user_id)

    audit.log(
        "sop.launch",
        "alert",
        alert_id,
        {
            "alert_id": alert_id,
            "user_id": user_id
        }
    )

    return result


# SopStepInstance has no completed_by / noted_by column (assigned_to is the
# assignment and must not be repurposed), so step actors are logged, not stored.
# @router.post("/steps/{step_id}/complete")
# async def complete_step(
#     step_id: str,
#     payload: SopStepCompleteRequest,
#     db: AsyncSession = Depends(get_db),
#     # claims: dict = Depends(get_current_user_claims),
# ):
    
    
#     logger.info("sop.step.complete step=%s user=%s", step_id, session_user_id(claims))
#     result = await complete_sop_step(db, step_id, payload.note)
#     audit.log("sop.step_complete", "sop_step", step_id, {"step_id": step_id, "has_note": bool(payload.note)})
#     return result

@router.post("/steps/{step_id}/complete")
async def complete_step(
    step_id: str,
    payload: SopStepCompleteRequest,
    db: AsyncSession = Depends(get_db),
):
    user_id = payload.user_id

    if not user_id:
        raise HTTPException(
            status_code=400,
            detail="User ID is required"
        )

    logger.info(
        "sop.step.complete step=%s user=%s",
        step_id,
        user_id
    )

    result = await complete_sop_step(
        db=db,
        step_id=step_id,
        user_id=user_id,
        note=payload.note
    )

    audit.log(
        "sop.step_complete",
        "sop_step",
        step_id,
        {
            "step_id": step_id,
            "user_id": str(user_id),
            "has_note": bool(payload.note)
        }
    )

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


from app.models import SopAttachment, User
from app.schemas import SopAttachmentRead
from fastapi import Depends, File, HTTPException, UploadFile
from app.deps import get_current_user_claims

def get_attachment_service(
    db: AsyncSession = Depends(get_db),
) -> SopAttachmentService:
    repository = SopAttachmentRepository(db)
    return SopAttachmentService(db, repository)




# @router.post(
#     "/steps/{step_id}/attachments",
#     response_model=list[SopAttachmentRead],
# )
# async def upload_step_attachments(
#     step_id: uuid.UUID,
#     files: list[UploadFile] = File(...),
#     claims: dict = Depends(get_current_user_claims),
#     service: SopAttachmentService = Depends(get_attachment_service),
#     db: AsyncSession = Depends(get_db),
# ):
#     # IMPORTANT:
#     # Verify that current_user is allowed to access this SOP step.
#     # Reuse your existing SOP authorization/business logic here.

#     if not files:
#         raise HTTPException(
#             status_code=400,
#             detail="At least one file is required",
#         )

#     if len(files) > 10:
#         raise HTTPException(
#             status_code=400,
#             detail="Maximum 10 files per request",
#         )

#     uploaded = []

#     try:
#         for file in files:
#             attachment = await service.upload(
#                 step_id=step_id,
#                 user_id=claims.get("user_id"),
#                 file=file,
#             )
#             uploaded.append(attachment)

#         return uploaded

#     except Exception:
#         # Each service.upload() commits individually, so earlier files
#         # may already be saved if a later upload fails.
#         raise




@router.post(
    "/steps/{step_id}/attachments",
    response_model=list[SopAttachmentRead],
)
async def upload_step_attachments(
    step_id: uuid.UUID,
    files: list[UploadFile] = File(...),
    claims: dict = Depends(get_current_user_claims),
    service: SopAttachmentService = Depends(get_attachment_service),
):
    if not files:
        raise HTTPException(
            status_code=400,
            detail="At least one file is required",
        )

    if len(files) > 10:
        raise HTTPException(
            status_code=400,
            detail="Maximum 10 files per request",
        )

    # Extract the authenticated user's ID from JWT claims.
    try:
        user_id = uuid.UUID(str(claims["sub"]))
    except (KeyError, ValueError, TypeError):
        raise HTTPException(
            status_code=401,
            detail="Invalid authentication token: missing or invalid user ID",
        )

    uploaded = []

    for file in files:
        attachment = await service.upload(
            step_id=step_id,
            user_id=user_id,
            file=file,
        )
        uploaded.append(attachment)

    return uploaded

import uuid

from app.repositories.sop_attachment_repository import SopAttachmentRepository
from app.services.sop_attachment_service import SopAttachmentService
from fastapi import APIRouter, Depends
print("[OK] SOP ROUTER FILE LOADED")
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import AsyncSessionLocal
from app.schemas import SopAttachmentRead, SopLaunchRequest, SopStepCompleteRequest, SopStepNoteRequest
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
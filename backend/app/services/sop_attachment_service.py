import uuid
from pathlib import Path

from fastapi import HTTPException, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import SopAttachment
from app.repositories.sop_attachment_repository import (
    SopAttachmentRepository,
)

# UPLOAD_DIR = Path("uploads/sop_attachments").resolve()
UPLOAD_DIR = Path("F:/SOP_attachments").resolve()
MAX_FILE_SIZE = 100 * 1024 * 1024  # 100 MB per file

ALLOWED_TYPES = {
    "image/jpeg": ("image", ".jpg"),
    "image/png": ("image", ".png"),
    "image/webp": ("image", ".webp"),
    "video/mp4": ("video", ".mp4"),
    "video/webm": ("video", ".webm"),
    "video/quicktime": ("video", ".mov"),
    "audio/webm": ("audio", ".webm"),
    "audio/wav": ("audio", ".wav"),
    "audio/mpeg": ("audio", ".mp3"),
    "audio/mp4": ("audio", ".m4a"),
    "audio/ogg": ("audio", ".ogg"),
}


class SopAttachmentService:
    def __init__(
        self,
        db: AsyncSession,
        repository: SopAttachmentRepository,
    ):
        self.db = db
        self.repository = repository

    async def upload(
        self,
        step_id: uuid.UUID,
        user_id: uuid.UUID,
        file: UploadFile,
    ) -> SopAttachment:
        content_type = (file.content_type or "").lower()

        if content_type not in ALLOWED_TYPES:
            raise HTTPException(
                status_code=415,
                detail="Unsupported attachment file type",
            )

        media_type, extension = ALLOWED_TYPES[content_type]

        # Stream to disk rather than loading the entire file into memory.
        UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

        stored_filename = f"{uuid.uuid4().hex}{extension}"
        destination = UPLOAD_DIR / stored_filename
        size = 0

        try:
            with destination.open("xb") as output:
                while True:
                    chunk = await file.read(1024 * 1024)
                    if not chunk:
                        break

                    size += len(chunk)

                    if size > MAX_FILE_SIZE:
                        raise HTTPException(
                            status_code=413,
                            detail="File exceeds the 100 MB limit",
                        )

                    output.write(chunk)

            if size == 0:
                raise HTTPException(
                    status_code=400,
                    detail="Empty files are not allowed",
                )

            attachment = SopAttachment(
                step_id=step_id,
                uploaded_by=user_id,
                original_filename=(
                    Path(file.filename or "attachment")
                    .name[:255]
                ),
                stored_filename=stored_filename,
                storage_path=str(destination),
                media_type=media_type,
                content_type=content_type,
                size_bytes=size,
            )

            await self.repository.create(attachment)
            await self.db.commit()
            await self.db.refresh(attachment)

            return attachment

        except Exception:
            await self.db.rollback()
            destination.unlink(missing_ok=True)
            raise

        finally:
            await file.close()

    async def list_for_step(
        self,
        step_id: uuid.UUID,
    ) -> list[SopAttachment]:
        return await self.repository.get_by_step(step_id)
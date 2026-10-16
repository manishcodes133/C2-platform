from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import SopAttachment


class SopAttachmentRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def create(
        self,
        attachment: SopAttachment,
    ) -> SopAttachment:
        self.db.add(attachment)
        await self.db.flush()
        return attachment

    async def get_by_step(
        self,
        step_id: UUID,
    ) -> list[SopAttachment]:
        result = await self.db.execute(
            select(SopAttachment)
            .where(SopAttachment.step_id == step_id)
            .order_by(SopAttachment.created_at.desc())
        )
        return list(result.scalars().all())

    async def get_by_id(
        self,
        attachment_id: UUID,
    ) -> SopAttachment | None:
        return await self.db.get(SopAttachment, attachment_id)

    async def delete(
        self,
        attachment: SopAttachment,
    ) -> None:
        await self.db.delete(attachment)
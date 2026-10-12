from uuid import UUID

from app.models import Alert
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession


class AlertRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_assigned_to_user(
        self,
        user_id: UUID,
    ) -> list[Alert]:
        query = (
            select(Alert)
            .where(Alert.assigned_to == user_id)
            .order_by(Alert.created_at.desc())
        )

        result = await self.db.execute(query)
        return list(result.scalars().all())
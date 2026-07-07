"""Zone service."""

from __future__ import annotations

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..models import PIDSZone
from ..schemas import ZoneRead, ZoneWrite


class ZoneService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_zones(self) -> list[ZoneRead]:
        rows = (
            await self.db.execute(
                select(PIDSZone).order_by(PIDSZone.position.asc(), PIDSZone.name.asc())
            )
        ).scalars().all()
        return [ZoneRead.model_validate(z) for z in rows]

    async def create_zone(self, data: ZoneWrite) -> ZoneRead:
        zone = PIDSZone(**data.model_dump())
        self.db.add(zone)
        await self.db.commit()
        await self.db.refresh(zone)
        return ZoneRead.model_validate(zone)

    async def update_zone(self, zone_id: UUID, data: ZoneWrite) -> ZoneRead | None:
        row = (
            await self.db.execute(select(PIDSZone).where(PIDSZone.id == zone_id))
        ).scalar_one_or_none()
        if row is None:
            return None
        for key, value in data.model_dump().items():
            setattr(row, key, value)
        await self.db.commit()
        await self.db.refresh(row)
        return ZoneRead.model_validate(row)

    async def delete_zone(self, zone_id: UUID) -> bool:
        row = (
            await self.db.execute(select(PIDSZone).where(PIDSZone.id == zone_id))
        ).scalar_one_or_none()
        if row is None:
            return False
        await self.db.delete(row)
        await self.db.commit()
        return True

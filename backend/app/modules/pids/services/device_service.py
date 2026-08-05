"""Read/write service for devices."""

from __future__ import annotations

from typing import Iterable
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..models import PIDSDevice
from ..schemas import DeviceDetail, DeviceListItem, DeviceUpdate, PageMeta
from ..schemas.device import DeviceListResponse


class DeviceService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_devices(
        self,
        *,
        limit: int = 100,
        offset: int = 0,
        search: str | None = None,
        status: str | None = None,
        model: str | None = None,
        family: str | None = None,
        zone_id: UUID | None = None,
        unit_ids: list[int] | None = None,
    ) -> DeviceListResponse:
        conditions = []
        if search:
            like = f"%{search}%"
            conditions.append(PIDSDevice.name.ilike(like))
        if status:
            conditions.append(PIDSDevice.status == status)
        if model:
            conditions.append(PIDSDevice.model == model)
        if family:
            conditions.append(PIDSDevice.family == family)
        if zone_id is not None:
            conditions.append(PIDSDevice.zone_id == zone_id)
        if unit_ids is not None:
            conditions.append(PIDSDevice.network_manager_id.in_(unit_ids))

        base = select(PIDSDevice)
        if conditions:
            base = base.where(*conditions)

        total = (
            await self.db.execute(
                select(func.count()).select_from(base.subquery())
            )
        ).scalar_one()

        rows = (
            await self.db.execute(
                base.order_by(PIDSDevice.address.asc()).limit(limit).offset(offset)
            )
        ).scalars().all()

        return DeviceListResponse(
            items=[DeviceListItem.model_validate(d) for d in rows],
            meta=PageMeta(total=int(total), limit=limit, offset=offset),
        )

    async def get_device(self, device_id: UUID) -> DeviceDetail | None:
        row = (
            await self.db.execute(select(PIDSDevice).where(PIDSDevice.id == device_id))
        ).scalar_one_or_none()
        return DeviceDetail.model_validate(row) if row else None

    async def update_device(
        self, device_id: UUID, patch: DeviceUpdate
    ) -> DeviceDetail | None:
        row = (
            await self.db.execute(select(PIDSDevice).where(PIDSDevice.id == device_id))
        ).scalar_one_or_none()
        if row is None:
            return None

        data = patch.model_dump(exclude_none=True)
        for key, value in data.items():
            setattr(row, key, value)

        await self.db.commit()
        await self.db.refresh(row)
        return DeviceDetail.model_validate(row)

    async def all_devices(self) -> Iterable[PIDSDevice]:
        rows = (await self.db.execute(select(PIDSDevice))).scalars().all()
        return rows

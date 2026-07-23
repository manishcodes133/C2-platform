"""Communication/event log read service (Event History page)."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from ..models import PIDSCommunicationLog, PIDSDevice
from ..schemas import EventListItem, EventListResponse, PageMeta


class EventLogService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_events(
        self,
        *,
        limit: int = 100,
        offset: int = 0,
        event_type: str | None = None,
        device_id: UUID | None = None,
        unit_ids: list[int] | None = None,
        since: datetime | None = None,
        until: datetime | None = None,
    ) -> EventListResponse:
        stmt = select(PIDSCommunicationLog).options(
            selectinload(PIDSCommunicationLog.device)
        )
        conditions = []
        if event_type:
            conditions.append(PIDSCommunicationLog.event_type == event_type)
        if device_id is not None:
            conditions.append(PIDSCommunicationLog.device_id == device_id)
            
        if unit_ids is not None:
            stmt = stmt.join(PIDSDevice, PIDSCommunicationLog.device_id == PIDSDevice.id)
            conditions.append(PIDSDevice.network_manager_id.in_(unit_ids))

        if since is not None:
            conditions.append(PIDSCommunicationLog.at >= since)
        if until is not None:
            conditions.append(PIDSCommunicationLog.at <= until)
        if conditions:
            stmt = stmt.where(*conditions)

        total = (
            await self.db.execute(
                select(func.count()).select_from(
                    stmt.with_only_columns(PIDSCommunicationLog.id).subquery()
                )
            )
        ).scalar_one()

        rows = (
            await self.db.execute(
                stmt.order_by(PIDSCommunicationLog.at.desc()).limit(limit).offset(offset)
            )
        ).scalars().all()

        items = [
            EventListItem(
                id=r.id,
                at=r.at,
                event_type=r.event_type,
                network_manager_id=r.network_manager_id,
                device_id=r.device_id,
                device_name=r.device.name if r.device else None,
                message=r.message,
                detail=r.detail or {},
            )
            for r in rows
        ]
        return EventListResponse(
            items=items,
            meta=PageMeta(total=int(total), limit=limit, offset=offset),
        )

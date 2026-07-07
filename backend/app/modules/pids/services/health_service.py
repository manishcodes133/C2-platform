"""Health service — module + per-device health snapshots."""

from __future__ import annotations

from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..models import PIDSAlarm, PIDSDevice, PIDSSensorHealth
from ..schemas import ConnectionHealth, DeviceHealthSample, ModuleHealth


class HealthService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def module_health(self, *, runtime_snapshot: dict, enabled: bool) -> ModuleHealth:
        rows = (
            await self.db.execute(
                select(PIDSDevice.status, func.count(PIDSDevice.id))
                .group_by(PIDSDevice.status)
            )
        ).all()
        by_status = {status: int(count) for status, count in rows}
        total = sum(by_status.values())
        healthy = by_status.get("healthy", 0) + by_status.get("warning", 0)
        offline = by_status.get("offline", 0)
        active = (
            await self.db.execute(
                select(func.count(PIDSAlarm.id)).where(PIDSAlarm.status == "ACTIVE")
            )
        ).scalar_one()
        return ModuleHealth(
            enabled=enabled,
            connection=ConnectionHealth(**runtime_snapshot),
            healthy_devices=healthy,
            offline_devices=offline,
            total_devices=total,
            active_alarms=int(active),
        )

    async def device_history(self, device_id: UUID, limit: int = 100) -> list[DeviceHealthSample]:
        rows = (
            await self.db.execute(
                select(PIDSSensorHealth)
                .where(PIDSSensorHealth.device_id == device_id)
                .order_by(PIDSSensorHealth.at.desc())
                .limit(limit)
            )
        ).scalars().all()
        return [DeviceHealthSample.model_validate(r) for r in rows]

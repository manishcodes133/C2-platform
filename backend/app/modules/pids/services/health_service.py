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

    async def module_health(self, *, runtime_snapshots: list[dict], unit_ids: list[int] | None = None) -> ModuleHealth:
        stmt = select(PIDSDevice.status, func.count(PIDSDevice.id)).group_by(PIDSDevice.status)
        alarm_stmt = select(func.count(PIDSAlarm.id)).where(PIDSAlarm.status == "ACTIVE")
        
        if unit_ids is not None:
            stmt = stmt.where(PIDSDevice.network_manager_id.in_(unit_ids))
            alarm_stmt = alarm_stmt.join(PIDSDevice, PIDSAlarm.device_id == PIDSDevice.id).where(PIDSDevice.network_manager_id.in_(unit_ids))

        rows = (await self.db.execute(stmt)).all()
        by_status = {status: int(count) for status, count in rows}
        total = sum(by_status.values())
        healthy = by_status.get("healthy", 0) + by_status.get("warning", 0)
        offline = by_status.get("offline", 0)
        active = (await self.db.execute(alarm_stmt)).scalar_one()

        snapshot = runtime_snapshots[0] if runtime_snapshots else {
            "state": "disconnected",
            "host": "offline",
            "port": 0,
            "unit_id": 0,
            "reconnect_attempts": 0,
            "frames_received": 0,
            "frames_sent": 0,
            "parse_errors": 0,
        }
        enabled = snapshot.get("enabled", False) if runtime_snapshots else False

        return ModuleHealth(
            enabled=enabled,
            connection=ConnectionHealth(**snapshot),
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

"""Dashboard aggregation service."""

from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..models import PIDSAlarm, PIDSDevice
from ..schemas import DashboardSummary, KPIStat
from .alarm_service import AlarmService


class DashboardService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def summary(self, *, runtime_snapshot: dict) -> DashboardSummary:
        # Device counts by status
        rows = (
            await self.db.execute(
                select(PIDSDevice.status, func.count(PIDSDevice.id))
                .group_by(PIDSDevice.status)
            )
        ).all()
        by_status = {status: int(count) for status, count in rows}
        total_devices = sum(by_status.values())
        healthy = by_status.get("healthy", 0) + by_status.get("warning", 0)
        offline = by_status.get("offline", 0)

        # Devices by family
        rows = (
            await self.db.execute(
                select(PIDSDevice.family, func.count(PIDSDevice.id))
                .group_by(PIDSDevice.family)
            )
        ).all()
        by_family = {family: int(count) for family, count in rows}

        # Active alarms & severity split
        active_count = (
            await self.db.execute(
                select(func.count(PIDSAlarm.id)).where(PIDSAlarm.status == "ACTIVE")
            )
        ).scalar_one()

        severity_breakdown = await AlarmService(self.db).severity_breakdown()
        critical = severity_breakdown.get("CRITICAL", 0)

        connection_state = runtime_snapshot.get("state", "disconnected")
        network_health = "healthy"
        if not runtime_snapshot.get("enabled", False):
            network_health = "offline"
        elif connection_state != "connected":
            network_health = "warning"
        elif offline > 0 or critical > 0:
            network_health = "warning"
        if critical > 0 and connection_state == "connected":
            network_health = "critical" if critical >= 3 else "warning"

        last_sync = runtime_snapshot.get("last_frame_at")

        kpis = [
            KPIStat(label="Healthy Sensors", value=healthy, tone="healthy"),
            KPIStat(label="Offline Sensors", value=offline, tone="warning" if offline else "neutral"),
            KPIStat(label="Active Alarms", value=int(active_count),
                    tone="critical" if critical else ("warning" if active_count else "neutral")),
            KPIStat(label="Critical Alarms", value=critical,
                    tone="critical" if critical else "neutral"),
            KPIStat(label="Devices", value=total_devices, tone="neutral"),
            KPIStat(label="Network Health", value=network_health.title(),
                    tone={"healthy": "healthy", "warning": "warning",
                          "critical": "critical", "offline": "warning"}[network_health]),
            KPIStat(label="Communication",
                    value=connection_state.title(),
                    tone="healthy" if connection_state == "connected" else "warning"),
            KPIStat(label="Last Sync",
                    value=last_sync.isoformat() if last_sync else "—",
                    tone="neutral"),
        ]

        return DashboardSummary(
            kpis=kpis,
            healthy_sensors=healthy,
            offline_sensors=offline,
            active_alarms=int(active_count),
            critical_alarms=critical,
            total_devices=total_devices,
            network_health=network_health,
            communication_status=connection_state,
            last_sync_at=last_sync,
            active_alarms_by_severity=severity_breakdown,
            devices_by_family=by_family,
            devices_by_status=by_status,
        )

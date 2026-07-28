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

    async def summary(self, *, runtime_snapshots: list[dict], unit_ids: list[int] | None = None) -> DashboardSummary:
        # Device counts by status
        status_stmt = select(PIDSDevice.status, func.count(PIDSDevice.id)).group_by(PIDSDevice.status)
        family_stmt = select(PIDSDevice.family, func.count(PIDSDevice.id)).group_by(PIDSDevice.family)
        alarm_stmt = select(func.count(PIDSAlarm.id)).where(PIDSAlarm.status == "ACTIVE")
        
        if unit_ids is not None:
            status_stmt = status_stmt.where(PIDSDevice.network_manager_id.in_(unit_ids))
            family_stmt = family_stmt.where(PIDSDevice.network_manager_id.in_(unit_ids))
            alarm_stmt = alarm_stmt.join(PIDSDevice, PIDSAlarm.device_id == PIDSDevice.id).where(PIDSDevice.network_manager_id.in_(unit_ids))

        rows = (await self.db.execute(status_stmt)).all()
        by_status = {status: int(count) for status, count in rows}
        total_devices = sum(by_status.values())
        offline = by_status.get("offline", 0) + by_status.get("maintenance", 0)
        
        # Calculate healthy correctly: total - offline - devices with alarms
        alarm_dev_stmt = select(func.count(func.distinct(PIDSAlarm.device_id))).where(PIDSAlarm.status == "ACTIVE")
        if unit_ids is not None:
            alarm_dev_stmt = alarm_dev_stmt.join(PIDSDevice, PIDSAlarm.device_id == PIDSDevice.id).where(PIDSDevice.network_manager_id.in_(unit_ids))
        devices_with_active_alarms = (await self.db.execute(alarm_dev_stmt)).scalar_one()
        healthy = max(0, total_devices - offline - devices_with_active_alarms)

        # Devices by family
        rows = (await self.db.execute(family_stmt)).all()
        by_family = {family: int(count) for family, count in rows}

        # Active alarms & severity split
        active_count = (await self.db.execute(alarm_stmt)).scalar_one()

        severity_breakdown = await AlarmService(self.db).severity_breakdown(unit_ids=unit_ids)
        critical = severity_breakdown.get("CRITICAL", 0)

        # Merge runtime states
        connected_count = sum(1 for rs in runtime_snapshots if rs.get("state") == "connected")
        total_runtimes = len(runtime_snapshots) if runtime_snapshots else 1
        connection_state = "connected" if connected_count > 0 else "disconnected"
        
        if total_runtimes == 0:
            network_health = "offline"
        elif connected_count == 0:
            network_health = "warning"
        elif connected_count < total_runtimes:
            network_health = "warning"
        elif offline > 0 or critical > 0:
            network_health = "warning"
        else:
            network_health = "healthy"
            
        if critical > 0 and connected_count > 0:
            network_health = "critical" if critical >= 3 else "warning"

        # Use the most recent frame
        last_sync = None
        for rs in runtime_snapshots:
            if rs.get("last_frame_at"):
                if last_sync is None or rs["last_frame_at"] > last_sync:
                    last_sync = rs["last_frame_at"]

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

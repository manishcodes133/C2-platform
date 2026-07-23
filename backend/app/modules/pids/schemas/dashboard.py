"""Dashboard KPI schemas."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel


class KPIStat(BaseModel):
    label: str
    value: int | str
    trend: str | None = None      # "up" | "down" | "flat" | None
    delta: int | None = None
    tone: str = "neutral"         # "healthy" | "warning" | "critical" | "neutral"
    tooltip: str | None = None


class DashboardSummary(BaseModel):
    kpis: list[KPIStat]
    healthy_sensors: int
    offline_sensors: int
    active_alarms: int
    critical_alarms: int
    total_devices: int
    network_health: str           # "healthy" | "warning" | "critical" | "offline"
    communication_status: str     # "connected" | "reconnecting" | "disconnected"
    last_sync_at: datetime | None
    active_alarms_by_severity: dict[str, int]
    devices_by_family: dict[str, int]
    devices_by_status: dict[str, int]

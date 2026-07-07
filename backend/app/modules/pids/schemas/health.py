"""Health & sensor-health schemas."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ConnectionHealth(BaseModel):
    state: str                    # "connected" | "reconnecting" | "disconnected" | "disabled"
    host: str
    port: int
    unit_id: int
    connected_since: datetime | None = None
    last_frame_at: datetime | None = None
    last_heartbeat_ack_at: datetime | None = None
    reconnect_attempts: int
    frames_received: int
    frames_sent: int
    parse_errors: int
    last_error: str | None = None
    nm_version: str | None = None


class ModuleHealth(BaseModel):
    module: str = "pids"
    enabled: bool
    connection: ConnectionHealth
    healthy_devices: int
    offline_devices: int
    total_devices: int
    active_alarms: int


class DeviceHealthSample(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    device_id: UUID
    at: datetime
    is_connected: bool
    side_a_fault: bool
    side_b_fault: bool
    active_diag_count: int
    active_sensor_count: int
    status: str
    detail: dict[str, Any] = Field(default_factory=dict)

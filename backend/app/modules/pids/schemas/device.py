"""Device schemas — list rows, detail view, editable metadata."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from .common import HealthStatus, PageMeta


class DeviceListItem(BaseModel):
    """Row shape for the Devices data table."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    address: int
    network_manager_id: int
    asset_id: UUID | None = None
    device_type_code: int
    model: str
    family: str
    status: HealthStatus
    is_connected: bool
    side_a_fault: bool
    side_b_fault: bool
    zone_id: UUID | None = None
    latitude: float | None = None
    longitude: float | None = None
    last_communication_at: datetime | None = None
    last_alarm_at: datetime | None = None
    db_version: int | None = None
    diag_alarm_count: int
    sensor_alarm_count: int
    control_point_count: int


class DeviceDetail(DeviceListItem):
    """Extended shape for the Device Details drawer."""

    extra_data: dict[str, Any] = Field(default_factory=dict)
    first_seen_at: datetime
    last_seen_at: datetime
    created_at: datetime
    updated_at: datetime


class DeviceUpdate(BaseModel):
    """Editable device metadata (Configuration page)."""

    name: str | None = Field(default=None, min_length=1, max_length=255)
    latitude: float | None = None
    longitude: float | None = None
    zone_id: UUID | None = None
    extra_data: dict[str, Any] | None = None


class DeviceListResponse(BaseModel):
    items: list[DeviceListItem]
    meta: PageMeta

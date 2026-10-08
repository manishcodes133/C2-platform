"""Alarm schemas."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from .common import PageMeta


class AlarmListItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    device_id: UUID
    device_name: str
    device_family: str | None = None
    device_model: str
    network_manager_id: int | None = None
    asset_id: UUID | None = None
    zone_id: UUID | None = None
    zone_name: str | None = None
    point: int
    category: str
    severity: str
    status: str
    alarm_type: str
    is_tamper: bool
    sdk_message_type: str | None = None
    location_distance_m: int | None = None
    location_side: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    altitude: float | None = None
    acknowledged_by: UUID | None = None
    acknowledged_at: datetime | None = None
    raised_at: datetime
    cleared_at: datetime | None = None


class AlarmDetail(AlarmListItem):
    description: str | None = None
    comment: str | None = None
    payload: dict[str, Any] = Field(default_factory=dict)
    updated_at: datetime


class AlarmAcknowledge(BaseModel):
    comment: str | None = Field(default=None, max_length=1024)


class AlarmEventRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    alarm_id: UUID
    event_type: str
    actor_id: UUID | None = None
    at: datetime
    detail: dict[str, Any] = Field(default_factory=dict)


class AlarmListResponse(BaseModel):
    items: list[AlarmListItem]
    meta: PageMeta

class GlobalAlarmEventRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    alarm_id: UUID
    event_type: str
    at: datetime
    device_id: UUID
    device_name: str
    device_model: str | None = None
    device_family: str | None = None
    network_manager_id: int | None = None
    asset_id: UUID | None = None
    point: int
    category: str
    alarm_type: str
    severity: str
    detail: dict[str, Any] = Field(default_factory=dict)


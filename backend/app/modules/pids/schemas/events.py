"""Event history (communication log) schemas."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from .common import PageMeta


class EventListItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    at: datetime
    event_type: str
    network_manager_id: str
    device_id: UUID | None = None
    device_name: str | None = None
    message: str | None = None
    detail: dict[str, Any] = Field(default_factory=dict)


class EventListResponse(BaseModel):
    items: list[EventListItem]
    meta: PageMeta

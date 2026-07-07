"""Zone schemas."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ZoneRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    description: str | None = None
    geometry: dict[str, Any] | None = None
    position: int
    created_at: datetime
    updated_at: datetime


class ZoneWrite(BaseModel):
    name: str = Field(..., min_length=1, max_length=128)
    description: str | None = Field(default=None, max_length=512)
    geometry: dict[str, Any] | None = None
    position: int = 0

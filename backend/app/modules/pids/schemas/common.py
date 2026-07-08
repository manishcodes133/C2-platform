"""Common Pydantic building blocks for the PIDS API."""

from __future__ import annotations

from enum import Enum

from pydantic import BaseModel, Field


class PageMeta(BaseModel):
    """Standard pagination metadata."""

    total: int = Field(..., ge=0)
    limit: int = Field(..., ge=1, le=500)
    offset: int = Field(..., ge=0)


class HealthStatus(str, Enum):
    HEALTHY = "healthy"
    WARNING = "warning"
    ALARM = "alarm"
    OFFLINE = "offline"
    MAINTENANCE = "maintenance"

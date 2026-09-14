"""Zone schemas — shaped for the page's ``ZoneDetail`` interface."""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import Field

from .common import CamelModel, SnakeModel

ZoneStatus = Literal["SECURE", "WARNING", "ALARM"]


class ZoneRead(CamelModel):
    """Matches the page's ``ZoneDetail``."""

    id: str = Field(description="Zone code, e.g. 'z-2'")
    name: str
    doors_count: int
    status: ZoneStatus = Field(description="Rolled up from this zone's doors")
    color: str

    # Extras the page's zone panel renders but does not type.
    online_count: int = 0
    alarm_count: int = 0
    display_name: Optional[str] = None


class ZoneCreate(SnakeModel):
    code: str
    name: str
    display_name: Optional[str] = None
    description: Optional[str] = None
    color: str = "#10b981"
    required_access_level: int = 1
    position: int = 0


class ZoneUpdate(SnakeModel):
    name: Optional[str] = None
    display_name: Optional[str] = None
    description: Optional[str] = None
    color: Optional[str] = None
    required_access_level: Optional[int] = None
    position: Optional[int] = None


class ZoneCommandRequest(SnakeModel):
    """Lock or unlock every door in a zone."""

    lock: bool = Field(description="True to lock the zone, False to unlock")
    reason: Optional[str] = Field(
        default=None, max_length=512, description="Recorded in the audit log"
    )

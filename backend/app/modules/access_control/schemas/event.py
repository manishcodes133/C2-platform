"""Access event schemas — shaped for the page's ``AccessEvent`` interface."""

from __future__ import annotations

from typing import List, Literal, Optional

from pydantic import Field

from .common import CamelModel

AccessResult = Literal["GRANTED", "DENIED", "FORCED", "TAILGATE", "UNREGISTERED", "REJECTED"]


class EventRead(CamelModel):
    """Matches the page's ``AccessEvent``."""

    id: str
    time: str = Field(description="HH:MM:SS in server-local time")
    result: str
    door: str
    zone: str
    user: str
    user_id: str
    method: str

    # Extras for the detail view / CSV export.
    occurred_at: Optional[str] = Field(default=None, description="ISO-8601 timestamp")
    device_name: Optional[str] = None
    building_name: Optional[str] = None
    attendance_type: Optional[str] = None
    source: Optional[str] = None
    office_name: Optional[str] = None
    department_name: Optional[str] = None
    shift_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    profile_picture_url: Optional[str] = None
    image_b64: Optional[str] = None

    # Dual pictures (Enrolled from DB/FaceChk vs Captured by hardware device)
    enrolled_picture: Optional[str] = None
    enrolled_picture_base64: Optional[str] = None
    device_picture: Optional[str] = None
    device_picture_base64: Optional[str] = None
    enrolled_picture_url: Optional[str] = None
    device_picture_url: Optional[str] = None


class EventPage(CamelModel):
    """Paged event feed used by the log table's pagination footer."""

    items: List[EventRead] = Field(default_factory=list)
    total: int = 0
    page: int = 1
    page_size: int = 50

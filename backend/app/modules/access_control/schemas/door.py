"""Door schemas — shaped for the page's ``AccessDoor`` interface."""

from __future__ import annotations

from typing import List, Literal, Optional

from pydantic import Field

from .common import CamelModel, SnakeModel

DoorStatus = Literal["LOCKED", "UNLOCKED", "OPEN", "ALARM", "OFFLINE"]
AuthMethod = Literal["CARD", "FACE", "PIN", "BIOMETRIC", "REMOTE"]
LockState = Literal["LOCKED", "UNLOCKED"]
SensorState = Literal["OPEN", "CLOSED"]


class DoorRead(CamelModel):
    """Matches the page's ``AccessDoor`` field-for-field.

    ``id``, ``zoneId`` and ``buildingId`` carry the stable *codes*
    (``ac-001`` / ``z-1`` / ``bld-A``) rather than UUIDs, because the page uses
    them as React keys and in ``FLOOR_DOOR_POSITIONS`` lookups.
    """

    id: str
    name: str
    zone: str = Field(description="Long zone label, e.g. 'Zone 1 - Main Entrance'")
    zone_id: str
    building_id: str
    status: DoorStatus
    last_access: str = Field(description="HH:MM:SS, or '-' when never seen")
    last_user: str
    auth_method: AuthMethod
    online: bool
    battery_pct: int
    door_sensor: SensorState
    lock_state: LockState
    tamper: bool
    camera: bool
    ip_address: Optional[str] = None
    firmware: Optional[str] = None
    hardware_id: Optional[str] = None
    auto_lock_sec: int
    hold_open_sec: int
    access_level: int

    # Extras beyond the page's interface — additive, so existing code is
    # unaffected, but available for the detail drawer.
    floor_id: Optional[str] = None
    facechk_device_name: Optional[str] = None
    building_name: Optional[str] = None
    device_name: Optional[str] = None
    display_label: Optional[str] = None
    last_access_iso: Optional[str] = None
    last_user_id: Optional[str] = None
    model: Optional[str] = None


class DoorPosition(CamelModel):
    """A door's dot position on the floor-plan preview, in percent."""

    x: float
    y: float


class DoorCommandRequest(SnakeModel):
    """LOCK / UNLOCK a single door."""

    lock: bool
    reason: Optional[str] = Field(default=None, max_length=512)


class DoorGrantRequest(SnakeModel):
    """Momentary unlock, auto-relocking after ``hold_open_sec``."""

    hold_open_sec: Optional[int] = Field(
        default=None,
        ge=1,
        description="Defaults to the door's configured hold-open; capped by "
                    "ACCESS_MAX_HOLD_OPEN_SECONDS",
    )
    reason: Optional[str] = Field(default=None, max_length=512)


class DoorCommandResult(CamelModel):
    """Returned by every command endpoint so the UI can reconcile immediately."""

    accepted: bool
    message: str
    affected_count: int = 1
    doors: List[DoorRead] = Field(default_factory=list)


class DoorCreate(SnakeModel):
    code: str
    name: str
    building_code: Optional[str] = None
    floor_code: Optional[str] = None
    zone_code: Optional[str] = None
    facechk_device_name: Optional[str] = None
    floor_x: Optional[float] = None
    floor_y: Optional[float] = None
    camera: bool = False
    ip_address: Optional[str] = None
    firmware: Optional[str] = None
    hardware_id: Optional[str] = None
    model: Optional[str] = None
    auto_lock_sec: int = 5
    hold_open_sec: int = 10
    access_level: int = 1
    battery_pct: int = 100


class DoorUpdate(SnakeModel):
    name: Optional[str] = None
    building_code: Optional[str] = None
    floor_code: Optional[str] = None
    zone_code: Optional[str] = None
    facechk_device_name: Optional[str] = None
    floor_x: Optional[float] = None
    floor_y: Optional[float] = None
    camera: Optional[bool] = None
    ip_address: Optional[str] = None
    firmware: Optional[str] = None
    hardware_id: Optional[str] = None
    model: Optional[str] = None
    auto_lock_sec: Optional[int] = None
    hold_open_sec: Optional[int] = None
    access_level: Optional[int] = None
    battery_pct: Optional[int] = None
    tamper: Optional[bool] = None
    online: Optional[bool] = None

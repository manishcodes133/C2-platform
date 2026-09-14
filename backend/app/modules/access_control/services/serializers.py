"""ORM -> Pydantic conversion, in one place.

Every service returns schema objects rather than ORM rows, so the exact shape
the operator page depends on is defined here once and cannot drift between
the overview endpoint and the granular ones.
"""

from __future__ import annotations

from datetime import datetime
from typing import Iterable, Optional, Sequence

from ..models import (
    AccessBuilding,
    AccessDoor,
    AccessEmployee,
    AccessEvent,
    AccessFloor,
    AccessZone,
    STATUS_ALARM,
    STATUS_OPEN,
    STATUS_UNLOCKED,
)
from ..schemas import (
    BuildingRead,
    DoorRead,
    EmployeeRead,
    EventRead,
    FloorRead,
    ZoneRead,
)

NO_VALUE = "—"

# Punches are ingested as device-local time (see sync_service._parse_punch_moment)
# then stored as UTC, which is correct — but formatting that UTC value straight
# to "HH:MM:SS" prints the UTC clock digits, not the real local time the punch
# happened at. Convert back to the server's local zone before display.
_LOCAL_TZ = datetime.now().astimezone().tzinfo


def _hhmmss(moment: Optional[datetime]) -> str:
    if moment is None:
        return NO_VALUE
    local = moment.astimezone(_LOCAL_TZ) if moment.tzinfo else moment
    return local.strftime("%H:%M:%S")


def _iso(moment: Optional[datetime]) -> Optional[str]:
    return moment.isoformat() if moment else None


def zone_label(zone: Optional[AccessZone]) -> str:
    """The long label the door list shows, e.g. 'Zone 2 - Server Room'."""
    if zone is None:
        return "Unassigned"
    return zone.display_name or zone.name


# ── Doors ────────────────────────────────────────────────────────────────────
def door_to_read(door: AccessDoor) -> DoorRead:
    bld_name = door.building.name if door.building else door.name
    dev_name = door.facechk_device_name or door.name
    label = f"{bld_name} — {dev_name}" if dev_name and dev_name != bld_name else bld_name

    return DoorRead(
        id=door.code,
        name=door.name,
        building_name=bld_name,
        device_name=dev_name,
        display_label=label,
        zone=zone_label(door.zone),
        zone_id=door.zone.code if door.zone else "",
        building_id=door.building.code if door.building else "",
        status=door.status,
        last_access=_hhmmss(door.last_access_at),
        last_user=door.last_user_name or NO_VALUE,
        auth_method=door.last_auth_method or "CARD",
        online=bool(door.online),
        battery_pct=int(door.battery_pct or 0),
        door_sensor=door.door_sensor or "CLOSED",
        lock_state=door.lock_state or "LOCKED",
        tamper=bool(door.tamper),
        camera=bool(door.camera),
        ip_address=door.ip_address,
        firmware=door.firmware,
        hardware_id=door.hardware_id,
        auto_lock_sec=int(door.auto_lock_sec or 5),
        hold_open_sec=int(door.hold_open_sec or 10),
        access_level=int(door.access_level or 1),
        floor_id=door.floor.code if door.floor else None,
        facechk_device_name=door.facechk_device_name,
        last_access_iso=_iso(door.last_access_at),
        last_user_id=door.last_user_id,
        model=door.model,
    )


def doors_to_read(doors: Iterable[AccessDoor]) -> list[DoorRead]:
    return [door_to_read(door) for door in doors]


# ── Status rollups ───────────────────────────────────────────────────────────
def rollup_status(doors: Sequence[AccessDoor]) -> str:
    """SECURE / WARNING / ALARM for a zone or building.

    ALARM wins over everything. A door merely unlocked or standing open is a
    WARNING, not an alarm — that distinction is what makes the map colour
    meaningful to an operator scanning it.
    """
    if any(door.status == STATUS_ALARM for door in doors):
        return "ALARM"
    if any(door.status in (STATUS_UNLOCKED, STATUS_OPEN) for door in doors):
        return "WARNING"
    return "SECURE"


# ── Zones ────────────────────────────────────────────────────────────────────
def zone_to_read(zone: AccessZone, doors: Sequence[AccessDoor]) -> ZoneRead:
    return ZoneRead(
        id=zone.code,
        name=zone.name,
        doors_count=len(doors),
        status=rollup_status(doors),
        color=zone.color or "#10b981",
        online_count=sum(1 for door in doors if door.online),
        alarm_count=sum(1 for door in doors if door.status == STATUS_ALARM),
        display_name=zone.display_name,
    )


# ── Buildings ────────────────────────────────────────────────────────────────
def floor_to_read(floor: AccessFloor, doors: Sequence[AccessDoor]) -> FloorRead:
    return FloorRead(
        id=floor.code,
        label=floor.label,
        doors=[door.code for door in doors],
        floor_plan_url=floor.floor_plan_url,
    )


def building_to_read(
    building: AccessBuilding,
    doors_by_floor: dict[str, list[AccessDoor]],
    building_doors: Sequence[AccessDoor],
) -> BuildingRead:
    return BuildingRead(
        id=building.code,
        name=building.name,
        code=building.site_code or building.code,
        lat=float(building.latitude),
        lng=float(building.longitude),
        status=rollup_status(building_doors),
        floors=[
            floor_to_read(floor, doors_by_floor.get(str(floor.id), []))
            for floor in sorted(building.floors, key=lambda f: f.position)
        ],
        facechk_office_name=building.facechk_office_name,
        linked_facechk_device=building.facechk_office_name,
    )



# ── Events ───────────────────────────────────────────────────────────────────
def event_to_read(event: AccessEvent, *, include_images: bool = True) -> EventRead:
    """Serialize one event.

    ``include_images=False`` skips the enrolled/device photo fields entirely
    (left ``None``) instead of just omitting them from a dict afterward — a
    device-captured photo is tens of KB of base64, and each event duplicates
    it across five separate fields below (profile_picture_url, image_b64,
    device_picture, device_picture_base64, device_picture_url) for backward
    compatibility with older frontend field names. Multiplied across a list of
    events, that turns a lightweight log fetch into a multi-megabyte payload
    for images the log table never renders. Use ``True`` only for a
    single-event detail fetch, which is what actually displays them.
    """
    door_label = event.door_name or event.device_name or NO_VALUE
    if event.door_name and event.device_name and event.door_name != event.device_name:
        door_label = f"{event.door_name} — {event.device_name}"

    raw = event.raw if isinstance(event.raw, dict) else {}

    enrolled_raw = device_raw = enrolled_url = device_url = None
    if include_images:
        # Enrolled image (from employee profile / database)
        enrolled_raw = (
            getattr(event, "enrolled_picture_base64", None)
            or raw.get("enrolled_picture")
            or raw.get("enrolled_picture_base64")
            or raw.get("employee_image")
        )
        enrolled_url = (
            f"data:image/jpeg;base64,{enrolled_raw}"
            if enrolled_raw and len(str(enrolled_raw)) > 50 and not str(enrolled_raw).startswith("http") and not str(enrolled_raw).startswith("data:")
            else (str(enrolled_raw) if enrolled_raw and (str(enrolled_raw).startswith("http") or str(enrolled_raw).startswith("data:")) else None)
        )

        # Device captured image (from physical access terminal)
        device_raw = (
            getattr(event, "device_picture_base64", None)
            or getattr(event, "device_picture", None)
            or getattr(event, "device_picture_url", None)
            or raw.get("device_picture")
            or raw.get("device_picture_base64")
            or raw.get("capture_image")
            or raw.get("device_image")
            or raw.get("device_picture_url")
            or raw.get("captured_image")
            or raw.get("photo")
            or raw.get("image")
        )
        device_url = (
            f"data:image/jpeg;base64,{device_raw}"
            if device_raw and len(str(device_raw)) > 50 and not str(device_raw).startswith("http") and not str(device_raw).startswith("data:")
            else (str(device_raw) if device_raw and (str(device_raw).startswith("http") or str(device_raw).startswith("data:")) else None)
        )

    is_unregistered = event.result == "UNREGISTERED" or (not event.employee_name and not event.employee_code)
    user_name = "UNREGISTERED" if is_unregistered else (event.employee_name or "UNREGISTERED")
    user_id = "—" if is_unregistered else (event.employee_code or "—")

    return EventRead(
        id=str(event.id),
        time=_hhmmss(event.occurred_at),
        result=event.result or ("UNREGISTERED" if is_unregistered else "GRANTED"),
        door=door_label,
        zone=event.zone_name or NO_VALUE,
        user=user_name,
        user_id=user_id,
        method=event.method or "CARD",
        occurred_at=_iso(event.occurred_at),
        device_name=event.device_name,
        building_name=event.door_name,
        office_name=event.office_name or raw.get("office_name"),
        department_name=event.department_name or raw.get("department_name"),
        shift_name=event.shift_name or raw.get("shift_name"),
        email=raw.get("employee_email") or raw.get("email"),
        phone=raw.get("employee_contact_number") or raw.get("contact_number") or raw.get("phone"),
        profile_picture_url=enrolled_url or device_url,
        image_b64=enrolled_raw or device_raw,
        enrolled_picture=enrolled_raw,
        enrolled_picture_base64=enrolled_raw,
        device_picture=device_raw,
        device_picture_base64=device_raw,
        enrolled_picture_url=enrolled_url,
        device_picture_url=device_url,
        attendance_type=event.attendance_type,
        source=event.source,
    )


def events_to_read(events: Iterable[AccessEvent], *, include_images: bool = True) -> list[EventRead]:
    return [event_to_read(event, include_images=include_images) for event in events]


# ── Employees ────────────────────────────────────────────────────────────────
def employee_to_read(employee: AccessEmployee) -> EmployeeRead:
    return EmployeeRead(
        id=employee.employee_code,
        name=employee.name,
        email=employee.email,
        designation=employee.designation,
        office=employee.office_name,
        department=employee.department_name,
        shift=employee.shift_name,
        contract_type=employee.contract_type,
        status=employee.status or "ACTIVE",
        enrolled=bool(employee.enrolled),
        access_level=int(employee.access_level or 1),
        synced_at=_iso(employee.synced_at),
    )

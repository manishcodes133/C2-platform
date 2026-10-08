"""Feeds access-control events into the platform-wide Alerts panel.

GRANTED punches are informational (LOW); everything else — DENIED, FORCED,
TAILGATE, an unrecognised face — is security-relevant (HIGH). This mirrors
how every other module (DF, jammer, CDR, RF, CRFS, ...) funnels into the
shared ``alerts`` table via ``create_module_alert``.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.services.alert_service import create_module_alert

from ..models import AccessDoor, AccessEvent, RESULT_GRANTED


async def _door_coordinates(db: AsyncSession, door_id) -> tuple[float | None, float | None]:
    """A door has no lat/lon of its own — only its parent building does."""
    if not door_id:
        return None, None

    result = await db.execute(
        select(AccessDoor)
        .options(selectinload(AccessDoor.building))
        .where(AccessDoor.id == door_id)
    )
    door = result.scalar_one_or_none()
    if door and door.building:
        return door.building.latitude, door.building.longitude
    return None, None


async def push_access_event_alert(db: AsyncSession, event: AccessEvent):
    severity = "LOW" if event.result == RESULT_GRANTED else "HIGH"
    action = event.result.replace("_", " ").title()
    who = event.employee_name or event.employee_code or "Unknown"
    where = event.door_name or event.device_name or "Unknown door"
    latitude, longitude = await _door_coordinates(db, event.door_id)

    # The device punch photo is what the operator needs to see in the alert
    # evidence panel — never fall back to the enrolled/reference photo here,
    # it must be the live capture from the machine.
    device_picture = (
        event.device_picture_base64 or event.device_picture or event.device_picture_url
    )

    other = {
        "access_event_id": str(event.id),
        "result": event.result,
        "door_id": str(event.door_id) if event.door_id else None,
        "employee_name": event.employee_name,
        "employee_code": event.employee_code,
        "door_name": event.door_name,
        "zone_name": event.zone_name,
        "device_name": event.device_name,
        "method": event.method,
        "attendance_type": event.attendance_type,
        "occurred_at": event.occurred_at.isoformat() if event.occurred_at else None,
        "office_name": event.office_name,
        "department_name": event.department_name,
        "shift_name": event.shift_name,
        "temperature": event.temperature,
    }

    if device_picture:
        other["device_punch_photo"] = device_picture
    if event.enrolled_picture_base64:
        other["enrolled_photo"] = event.enrolled_picture_base64

    return await create_module_alert(
        db=db,
        alert_name="Access Control Alert",
        alert_type=event.result or "ACCESS_CONTROL",
        severity=severity,
        description=(
            f"Access {action} | user={who} | door={where} | "
            f"method={event.method} | source={event.source}"
        ),
        latitude=latitude,
        longitude=longitude,
        other=other,
        module_id="ACCESS_CONTROL",
    )

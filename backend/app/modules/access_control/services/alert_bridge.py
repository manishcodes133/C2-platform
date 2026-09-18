"""Feeds access-control events into the platform-wide Alerts panel.

GRANTED punches are informational (LOW); everything else — DENIED, FORCED,
TAILGATE, an unrecognised face — is security-relevant (HIGH). This mirrors
how every other module (DF, jammer, CDR, RF, CRFS, ...) funnels into the
shared ``alerts`` table via ``create_module_alert``.
"""

from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession

from app.services.alert_service import create_module_alert

from ..models import AccessEvent, RESULT_GRANTED


async def push_access_event_alert(db: AsyncSession, event: AccessEvent):
    severity = "LOW" if event.result == RESULT_GRANTED else "HIGH"
    action = event.result.replace("_", " ").title()
    who = event.employee_name or event.employee_code or "Unknown"
    where = event.door_name or event.device_name or "Unknown door"

    return await create_module_alert(
        db=db,
        alert_name="Access Control Alert",
        alert_type="ACCESS_CONTROL",
        severity=severity,
        description=(
            f"Access {action} | user={who} | door={where} | "
            f"method={event.method} | source={event.source}"
        ),
        other={
            "access_event_id": str(event.id),
            "result": event.result,
            "door_id": str(event.door_id) if event.door_id else None,
        },
    )

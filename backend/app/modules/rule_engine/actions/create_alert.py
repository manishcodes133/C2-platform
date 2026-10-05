"""create_alert action — goes through the platform's shared alert pipeline.

Must never duplicate ``app.services.alert_service.create_module_alert``: every
module's alerts flow through that single function so the WebSocket broadcast
and the ``Alert`` row shape stay consistent (see CLAUDE.md section 6).
"""

from __future__ import annotations

from typing import Any

from app import audit
from app.services.alert_service import create_module_alert

from .registry import action


@action("create_alert")
async def create_alert(params: dict[str, Any], context: dict[str, Any], db: Any) -> dict[str, Any]:
    building = context.get("building") or {}
    floor = context.get("floor") or {}
    device = context.get("device") or {}
    event = context.get("event") or {}

    alert_data = await create_module_alert(
        db=db,
        alert_name=params.get("title") or f"Rule alert: {event.get('type', 'unknown')}",
        alert_type=event.get("type") or "RULE_ENGINE",
        severity=params.get("severity") or "LOW",
        description=params.get("message") or params.get("title") or "",
        latitude=building.get("latitude"),
        longitude=building.get("longitude"),
        other={
            "source": "rule_engine",
            "origin_rule_id": context.get("_rule_id"),
            "depth": event.get("depth", 0) + 1,
            "building_id": building.get("id"),
            "floor_id": floor.get("id"),
            "device": device or None,
            "event": event,
        },
    )

    # Let a later 'notify' action in the same walk reference the real,
    # persisted alert instead of describing a disconnected duplicate — see
    # CLAUDE.md Phase 3 step 1 (one frontend-visible message per alert).
    if alert_data:
        context["_last_alert"] = alert_data
        # No person is behind this alert: record it as a system action.
        audit.log_system(
            "alert.create",
            "alert",
            alert_data.get("id"),
            {
                "alert_id": alert_data.get("id"),
                "rule_id": context.get("_rule_id"),
                "rule_version": context.get("_rule_version"),
                "severity": params.get("severity"),
            },
        )

    return {"status": "created", "alert_id": alert_data["id"] if alert_data else None}

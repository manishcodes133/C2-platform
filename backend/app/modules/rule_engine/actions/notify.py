"""notify action — a lightweight WebSocket push, independent of create_alert.

Broadcasts the stable ``rule_alert`` envelope documented in
``schemas.notify`` (mirrored for the frontend in
frontend/src/types/ruleEngine.ts). Persists nothing on its own — but when a
``create_alert`` action already ran earlier in the same walk (see
``context["_last_alert"]``, set by ``actions.create_alert``), this reuses
that real, persisted alert's id/severity instead of describing a
disconnected duplicate. Two actions in one rule still means two WS
messages on the wire; this just keeps them describing the same alert.
"""

from __future__ import annotations

from typing import Any

from app.core.websocket_manager import manager

from ..schemas.notify import RuleAlertLocation, RuleAlertNotifyMessage
from .registry import action


@action("notify")
async def notify(params: dict[str, Any], context: dict[str, Any], db: Any) -> dict[str, Any]:
    building = context.get("building") or {}
    floor = context.get("floor") or {}
    event = context.get("event") or {}
    last_alert = context.get("_last_alert") or {}

    message = RuleAlertNotifyMessage(
        alert={
            "id": last_alert.get("id"),
            "title": params.get("title") or params.get("message") or f"Rule alert: {event.get('type', 'unknown')}",
            "message": params.get("message"),
            "severity": params.get("severity") or last_alert.get("severity") or "LOW",
            "event_type": event.get("type"),
        },
        location=RuleAlertLocation(
            building_id=building.get("id"),
            floor_id=floor.get("id"),
            lat=building.get("latitude"),
            lon=building.get("longitude"),
            name=building.get("name"),
        ),
        cameras=[],  # delivered separately by the map pop-up, not in this message
        requires_ack=bool(params.get("requires_ack", True)),
    )

    await manager.broadcast(message.model_dump(mode="json"))
    return {"status": "sent"}

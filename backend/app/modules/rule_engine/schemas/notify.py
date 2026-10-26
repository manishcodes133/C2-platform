"""Stable WebSocket message shape pushed by the 'notify' action.

Mirrored for the frontend at frontend/src/types/ruleEngine.ts — keep both
in sync when this shape changes. Broadcast on the platform's single shared
WebSocket connection (``app.core.websocket_manager.manager``); there is no
per-channel scoping in this codebase, so consumers must discriminate on
``type: "rule_alert"``.
"""

from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field


class RuleAlertLocation(BaseModel):
    building_id: Optional[str] = None
    floor_id: Optional[str] = None
    lat: Optional[float] = None
    lon: Optional[float] = None
    name: Optional[str] = None


class RuleAlertNotifyMessage(BaseModel):
    type: Literal["rule_alert"] = "rule_alert"
    # alert.id is populated when a create_alert action ran earlier in the
    # same walk (see actions.create_alert's context["_last_alert"]) — null
    # when this notify fired standalone, with nothing persisted.
    alert: dict[str, Any]
    location: RuleAlertLocation
    # Always empty here: cameras near the alert are delivered separately by the
    # map pop-up, not in this message.
    cameras: list[Any] = Field(default_factory=list)
    requires_ack: bool = True

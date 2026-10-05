"""Normalized event model — the shape every ingestion source (MQTT, FaceChk,
device-status changes, alert creation) produces via ``engine.normalizers``, and
the shape the walker evaluates against, including in ``POST /api/rules/{id}/test``.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Optional
from uuid import UUID

from pydantic import BaseModel, Field


class Event(BaseModel):
    id: str = Field(default="test-event")
    type: str
    source: str = "test"
    timestamp: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    building_id: Optional[UUID] = None
    floor_id: Optional[UUID] = None
    device_id: Optional[UUID] = None
    payload: dict[str, Any] = Field(default_factory=dict)

    # Loop protection (CLAUDE.md section 6): the dispatcher drops events whose
    # depth exceeds RULE_ENGINE_MAX_DEPTH. origin_rule_id / depth tag an event
    # that originates from a rule's own action.
    origin_rule_id: Optional[UUID] = None
    depth: int = 0

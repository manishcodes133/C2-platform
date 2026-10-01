"""Normalized event model — the shape every source (MQTT, FaceChk, Kafka,
device-status changes) will produce once Phase 3 wires live ingestion, and
the shape the walker evaluates against today via ``POST /rules/{id}/test``.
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

    # Loop protection (CLAUDE.md section 6) — unused until an action can
    # re-emit an event (Phase 6); reserved now so the shape is stable.
    origin_rule_id: Optional[UUID] = None
    depth: int = 0

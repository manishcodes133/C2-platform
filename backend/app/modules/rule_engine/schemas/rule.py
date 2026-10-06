"""Request/response schemas for ``/api/rules``."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from .graph import RuleGraph


class RuleCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    description: Optional[str] = None
    graph: RuleGraph
    priority: int = 100
    cooldown_seconds: int = 0
    enabled: bool = False


class RuleUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=255)
    description: Optional[str] = None
    graph: Optional[RuleGraph] = None
    priority: Optional[int] = None
    cooldown_seconds: Optional[int] = None


class RuleEnabledUpdate(BaseModel):
    enabled: bool


class RuleRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    description: Optional[str] = None
    enabled: bool
    trigger_event: str
    graph: dict[str, Any]
    priority: int
    cooldown_seconds: int
    version: int
    created_by: Optional[UUID] = None
    updated_by: Optional[UUID] = None
    created_at: datetime
    updated_at: Optional[datetime] = None


class RuleListItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    enabled: bool
    trigger_event: str
    priority: int
    cooldown_seconds: int
    version: int
    updated_at: Optional[datetime] = None


class RuleVersionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    rule_id: UUID
    version: int
    graph: dict[str, Any]
    changed_by: Optional[UUID] = None
    changed_at: datetime


class RuleExecutionLogRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    rule_id: UUID
    rule_version: int
    event_type: str
    event_ref: Optional[str] = None
    matched: bool
    path_taken: list[Any]
    actions_run: list[Any]
    error: Optional[str] = None
    duration_ms: Optional[int] = None
    executed_at: datetime


class RuleExecutionLogPage(BaseModel):
    """Paginated GET /api/rules/{id}/logs response."""

    items: list[RuleExecutionLogRead]
    total: int
    limit: int
    offset: int


class FieldSchemaEntry(BaseModel):
    path: str
    label: str
    type: str = Field(description="Expected value type: string|number|boolean|datetime")


class ActionSchemaEntry(BaseModel):
    type: str
    label: str
    params: list[str] = Field(default_factory=list)
    description: Optional[str] = Field(default=None, description="Help text for the builder UI")


class EventTypeSchemaEntry(BaseModel):
    type: str
    live: bool = Field(description="False when no verified ingestion hook fires this event yet")
    description: Optional[str] = Field(
        default=None, description="Human-readable note for the builder UI, e.g. which alert types alert.created excludes"
    )


class BuildingOption(BaseModel):
    id: str
    name: str


class DeviceOption(BaseModel):
    id: str
    name: str


class SopOption(BaseModel):
    code: str
    name: str


class RuleSchemaResponse(BaseModel):
    event_types: list[EventTypeSchemaEntry]
    fields: list[FieldSchemaEntry]
    operators: list[str]
    actions: list[ActionSchemaEntry]
    # Value pickers — id/name only, capped small. See
    # RuleService.get_schema for the cap and the "one real SOP" reality.
    buildings: list[BuildingOption] = Field(default_factory=list)
    devices: list[DeviceOption] = Field(default_factory=list)
    sops: list[SopOption] = Field(default_factory=list)

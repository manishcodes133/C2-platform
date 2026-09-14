"""
FloodLightGroup Pydantic schemas.
"""

from __future__ import annotations

from datetime import datetime
from typing import List, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


# ── Group CRUD ───────────────────────────────────────────────────────────────

class GroupCreate(BaseModel):
    """Request body for creating a new light group."""
    gateway_id: UUID
    group_id: str = Field(..., min_length=1, max_length=64)
    name: str = Field("", max_length=255)
    members: List[str] = Field(
        ...,
        description="List of light_id strings (e.g. ['L1', 'L2'])",
        min_length=1,
    )


class GroupUpdate(BaseModel):
    """Request body for updating a group (triggers MQTT re-provisioning)."""
    name: Optional[str] = Field(None, max_length=255)
    members: Optional[List[str]] = Field(
        None,
        description="Updated member list — triggers MQTT re-provisioning",
    )


# ── Group command ────────────────────────────────────────────────────────────

class GroupCommandRequest(BaseModel):
    """
    Request body for a group command.
    Mirrors the individual light command — applies to all members.
    """
    power: Optional[bool] = Field(None, description="True=ON, False=OFF")
    brightness_pct: Optional[int] = Field(
        None,
        description="Brightness percentage 0–100",
        ge=0,
        le=100,
    )
    auto_resume: Optional[bool] = Field(
        None,
        description="Auto-resume to previous state after group trigger",
    )
    auto_off_enable: Optional[bool] = Field(
        None,
        description="Enable auto-off for all group members",
    )
    auto_off_hold_time_s: Optional[int] = Field(None, ge=0)
    auto_off_fade_time_s: Optional[int] = Field(None, ge=0)


# ── Group read schemas ───────────────────────────────────────────────────────

class GroupRead(BaseModel):
    """Group response schema."""
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    gateway_id: UUID
    group_id: str
    name: str
    members: List[str]
    provisioning_status: str
    active_member_count: Optional[int] = None
    members_requested: Optional[int] = None
    members_done: Optional[int] = None
    members_failed: Optional[int] = None
    pending: Optional[int] = None
    progress_pct: Optional[int] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class GroupListResponse(BaseModel):
    """Paginated list of groups."""
    total: int
    items: list[GroupRead]


# ── Fence-zone mapping ───────────────────────────────────────────────────────

class FenceMappingCreate(BaseModel):
    """Create a fence-zone → light-group mapping."""
    fence_asset_id: Optional[UUID] = None
    fence_zone_label: Optional[str] = Field(None, max_length=128)
    light_group_id: UUID
    enabled: bool = True
    auto_off_on_clear: bool = False


class FenceMappingRead(BaseModel):
    """Fence-zone mapping response."""
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    fence_asset_id: Optional[UUID] = None
    fence_zone_label: Optional[str] = None
    light_group_id: UUID
    enabled: bool
    auto_off_on_clear: bool
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

"""
FloodLight (individual light) Pydantic schemas.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


# ── Auto-Off configuration ───────────────────────────────────────────────────

class AutoOffConfig(BaseModel):
    """Auto-Off sub-configuration for a light command."""
    enable: bool = Field(..., description="Enable auto-off")
    hold_time_s: Optional[int] = Field(
        None,
        description="Hold time in seconds before dimming starts",
        ge=0,
    )
    fade_time_s: Optional[int] = Field(
        None,
        description="Fade/fall time in seconds",
        ge=0,
    )


# ── Fencing configuration ────────────────────────────────────────────────────

class FencingConfig(BaseModel):
    """Fencing sub-configuration for a light command."""
    enable: Optional[bool] = None
    sensitivity: Optional[int] = Field(
        None,
        description="Motion sensitivity level",
        ge=0,
    )
    hold_time_s: Optional[int] = Field(
        None,
        description="Hold time in seconds after motion clears",
        ge=0,
    )
    fall_time_s: Optional[int] = Field(
        None,
        description="Fall (fade-out) time in seconds",
        ge=0,
    )
    auto_resume: Optional[bool] = Field(
        None,
        description="Auto-resume to previous state after fencing trigger",
    )


# ── Light command request ────────────────────────────────────────────────────

class LightCommandRequest(BaseModel):
    """
    Request body for a light command.
    All fields are optional — only set the fields you want to change.

    The backend will generate the request_id automatically.
    """
    power: Optional[bool] = Field(None, description="True=ON, False=OFF")
    brightness_pct: Optional[int] = Field(
        None,
        description="Brightness percentage 0–100",
        ge=0,
        le=100,
    )
    auto_off: Optional[AutoOffConfig] = None
    fencing: Optional[FencingConfig] = None


# ── Light read schemas ───────────────────────────────────────────────────────
class FloodLightCreate(BaseModel):
    """Request body for manually registering a new light under a gateway."""
    gateway_id: UUID
    light_id: str = Field(..., min_length=1, max_length=64)
    name: str = Field("", max_length=255)
    asset_id: Optional[UUID] = None


# class FloodLightRead(BaseModel):
#     """Individual light state response."""
#     model_config = ConfigDict(from_attributes=True)

#     id: UUID
#     asset_id: Optional[UUID] = None
#     gateway_id: UUID
#     light_id: str
#     name: str

    
class FloodLightRead(BaseModel):
    """Individual light state response."""
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    asset_id: Optional[UUID] = None
    gateway_id: UUID
    light_id: str
    name: str

    # Telemetry
    power: Optional[bool] = None
    brightness_pct: Optional[int] = None
    mode: Optional[int] = None
    fencing_enabled: Optional[bool] = None
    fencing_triggered: Optional[bool] = None
    fencing_trigger_duration_s: Optional[int] = None
    motion_detected: Optional[bool] = None
    occupancy: Optional[bool] = None
    motion_age_s: Optional[int] = None
    fault: bool = False
    last_telemetry_at: Optional[datetime] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class FloodLightListResponse(BaseModel):
    """Paginated list of lights."""
    total: int
    items: list[FloodLightRead]


class FloodLightUpdate(BaseModel):
    """Update light metadata (name only — telemetry is MQTT-driven)."""
    name: Optional[str] = Field(None, max_length=255)

"""
Gateway Pydantic schemas for the Flood Light module.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


# ── Reporting configuration ──────────────────────────────────────────────────

class ReportingConfig(BaseModel):
    """
    Gateway reporting configuration.
    Mirrors the MQTT spec reporting payload fields exactly.
    """
    fmt: Optional[int] = Field(
        None,
        description="Telemetry format: 0=compact, 1=full",
        ge=0,
        le=1,
    )
    co: Optional[int] = Field(
        None,
        description="Change-only reporting: 0=off, 1=on",
    )
    lp_ms: Optional[int] = Field(
        None,
        description="Light periodic report interval (ms); 0=disabled",
        ge=0,
    )
    chg_pct: Optional[int] = Field(
        None,
        description="Brightness change threshold for change-based reporting (%)",
        ge=0,
        le=100,
    )
    gw_ms: Optional[int] = Field(
        None,
        description="Gateway status periodic report interval (ms); 0=disabled",
        ge=0,
    )
    grp_ms: Optional[int] = Field(
        None,
        description="Group state periodic report interval (ms); 0=disabled",
        ge=0,
    )


# ── Gateway schemas ──────────────────────────────────────────────────────────

# class GatewayCreate(BaseModel):
#     """Request body for manually registering a new gateway."""
#     site_id: str = Field(..., min_length=1, max_length=128)
#     gateway_id: str = Field(..., min_length=1, max_length=128)
#     name: str = Field("", max_length=255)
#     reporting_config: ReportingConfig = Field(default_factory=ReportingConfig)

class GatewayCreate(BaseModel):
    """Request body for manually registering a new gateway."""
    site_id: str = Field(..., min_length=1, max_length=128)
    gateway_id: str = Field(..., min_length=1, max_length=128)
    name: str = Field("", max_length=255)
    asset_id: Optional[UUID] = None
    channel_count: Optional[int] = Field(None, ge=1)
    reporting_config: ReportingConfig = Field(default_factory=ReportingConfig)


# class GatewayUpdate(BaseModel):
#     """Request body for updating gateway metadata."""
#     name: Optional[str] = Field(None, max_length=255)
#     reporting_config: Optional[ReportingConfig] = None

class GatewayUpdate(BaseModel):
    """Request body for updating gateway metadata."""
    name: Optional[str] = Field(None, max_length=255)
    site_id: Optional[str] = Field(None, min_length=1, max_length=128)
    gateway_id: Optional[str] = Field(None, min_length=1, max_length=128)
    channel_count: Optional[int] = Field(None, ge=1)
    reporting_config: Optional[ReportingConfig] = None


# class GatewayRead(BaseModel):
#     """Gateway response schema."""
#     model_config = ConfigDict(from_attributes=True)

#     id: UUID
#     site_id: str
#     gateway_id: str
#     name: str

class GatewayRead(BaseModel):
    """Gateway response schema."""
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    asset_id: Optional[UUID] = None
    site_id: str
    gateway_id: str
    name: str
    status: str
    uptime_s: Optional[int] = None
    num_lights: Optional[int] = None
    num_groups: Optional[int] = None
    telemetry_format: Optional[int] = None
    reporting_config: Dict[str, Any] = {}
    auto_registered: bool
    channel_count: Optional[int] = None
    last_seen_at: Optional[datetime] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class GatewayListResponse(BaseModel):
    """Paginated list of gateways."""
    total: int
    items: list[GatewayRead]


class GatewayStatusRead(BaseModel):
    """Live gateway status snapshot."""
    id: UUID
    site_id: str
    gateway_id: str
    status: str
    uptime_s: Optional[int] = None
    num_lights: Optional[int] = None
    num_groups: Optional[int] = None
    channel_count: Optional[int] = None
    last_seen_at: Optional[datetime] = None


class ReportingConfigUpdate(BaseModel):
    """Request body for updating gateway reporting configuration via MQTT."""
    config: ReportingConfig

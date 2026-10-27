"""Response/request shapes for the Map Pop-up API."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, Field


class NearestCamera(BaseModel):
    camera_id: str
    name: str
    status: str
    distance_m: Optional[float] = None
    match: str  # floor | building | distance
    lat: Optional[float] = None
    lon: Optional[float] = None
    # Set only on the restore list: false once the live-stream cap is used up.
    live_allowed: Optional[bool] = None


class PopupLocation(BaseModel):
    lat: Optional[float] = None
    lon: Optional[float] = None
    building_id: Optional[str] = None
    floor_id: Optional[str] = None
    source: Optional[str] = None


class NearestCamerasResponse(BaseModel):
    location: Optional[PopupLocation] = None
    location_unknown: bool
    cameras: list[NearestCamera]


class StreamTokenRequest(BaseModel):
    camera_id: str
    alert_id: str
    alert_source: str = Field(default="alert", pattern="^(alert|tracking_alert)$")


class StreamTokenResponse(BaseModel):
    camera_id: str
    alert_id: str
    token: str
    expires_at: datetime
    expires_in: int
    whep_url: str
    hls_url: str


class StreamAuthRequest(BaseModel):
    """Subset of MediaMTX's HTTP-auth callback body."""

    user: Optional[str] = None
    password: Optional[str] = None
    token: Optional[str] = None
    query: Optional[str] = None
    path: Optional[str] = None
    action: Optional[str] = None
    ip: Optional[str] = None
    protocol: Optional[str] = None


class RestoreAlert(BaseModel):
    source: str  # alert | tracking_alert
    alert_id: str
    alert_name: Optional[str] = None
    alert_type: Optional[str] = None
    severity: Optional[str] = None
    description: Optional[str] = None
    created_at: Optional[str] = None
    location: Optional[PopupLocation] = None
    location_unknown: bool
    cameras: list[NearestCamera]


class RestoreResponse(BaseModel):
    alerts: list[RestoreAlert]
    # All qualifying alerts; ``alerts`` itself is capped at limits.max_popups.
    total: int = 0
    limits: dict[str, Any]


class AcknowledgeAllResponse(BaseModel):
    acknowledged: int
    failed: int

"""Pydantic schemas for Tracking Intelligence."""
import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


# ── Ingest ────────────────────────────────────────────────────────────────────

class TrackingUpdate(BaseModel):
    """Single location update pushed by a device or simulator."""
    id:        str
    type:      Literal["asset", "vehicle", "person"]
    lat:       float = Field(ge=-90, le=90)
    lon:       float = Field(ge=-180, le=180)
    speed:     float = Field(default=0.0, ge=0)
    heading:   float = Field(default=0.0, ge=0, lt=360)
    altitude:  float = Field(default=0.0)
    status:    str   = "active"
    battery:   float | None = None
    fuel:      float | None = None
    sos:       bool  = False
    timestamp: datetime | None = None
    extra:     dict[str, Any] = Field(default_factory=dict)


# ── Entity ────────────────────────────────────────────────────────────────────

class EntityRead(BaseModel):
    id:         uuid.UUID
    entity_id:  str
    category:   str
    name:       str
    sub_type:   str | None = None
    status:     str
    lat:        float | None = None
    lon:        float | None = None
    speed:      float = 0.0
    heading:    float = 0.0
    altitude:   float = 0.0
    battery:    float | None = None
    fuel:       float | None = None
    sos_active: bool = False
    extra:      dict[str, Any] = Field(default_factory=dict)
    last_seen:  datetime | None = None
    created_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


# ── History ───────────────────────────────────────────────────────────────────

class HistoryPoint(BaseModel):
    lat:         float
    lon:         float
    speed:       float
    heading:     float
    status:      str | None = None
    recorded_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ── Geo-fence ─────────────────────────────────────────────────────────────────

class GeoFenceCreate(BaseModel):
    name:       str
    fence_type: Literal["restricted", "safe", "alert"] = "restricted"
    lat:        float = Field(ge=-90, le=90)
    lon:        float = Field(ge=-180, le=180)
    radius_km:  float = Field(gt=0)


class GeoFenceRead(GeoFenceCreate):
    id:         uuid.UUID
    active:     bool
    created_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


# ── Alerts ────────────────────────────────────────────────────────────────────

class AlertRead(BaseModel):
    id:         uuid.UUID
    entity_id:  str
    category:   str
    alert_type: str
    severity:   str
    message:    str
    resolved:   bool
    created_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


# ── Analytics ─────────────────────────────────────────────────────────────────

class AnalyticsSummary(BaseModel):
    total_entities:   int
    by_category:      dict[str, int]
    by_status:        dict[str, int]
    active_count:     int
    sos_count:        int
    alert_count:      int
    critical_alerts:  int
    avg_speed_kmh:    float
    overspeed_count:  int

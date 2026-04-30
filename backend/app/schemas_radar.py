"""
Radar API Schemas — Pydantic v2
Strict validation for all /api/v1/radar endpoints.
"""
from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


# ── Track ─────────────────────────────────────────────────────────────────────

class TrackPosition(BaseModel):
    lat: float = Field(..., ge=-90.0,  le=90.0)
    lon: float = Field(..., ge=-180.0, le=180.0)
    timestamp: str   # ISO-8601


class TrackRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    track_id:     str
    lat:          float
    lon:          float
    altitude:     float
    speed_kmh:    float
    heading:      float
    signal_dbm:   float | None = None
    drone_type:   str
    status:       str
    confidence:   float | None = None
    threat_level: str | None   = None
    threat_score: float | None = None
    sources:      list[str]    = []
    distance_m:   float | None = None
    is_approaching: bool       = False
    in_restricted_zone: bool   = False
    anomalies:    list[str]    = []
    path:         list[list[float]] = []
    first_seen:   str
    last_updated: str
    update_count: int          = 0


class TrackListResponse(BaseModel):
    total:  int
    tracks: list[TrackRead]


# ── Events ────────────────────────────────────────────────────────────────────

class RadarEventRead(BaseModel):
    event_id:    str
    event:       str   # NEW_TRACK | LOST_TRACK | ANOMALY | CRITICAL | THREAT_CHANGE
    track_id:    str
    severity:    Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]
    description: str
    detail:      str | None = None
    lat:         float | None = None
    lon:         float | None = None
    altitude:    float | None = None
    speed_kmh:   float | None = None
    heading:     float | None = None
    drone_type:  str | None   = None
    threat_level: str | None  = None
    distance_m:  float | None = None
    timestamp:   str


class EventListResponse(BaseModel):
    total:  int
    page:   int
    limit:  int
    events: list[RadarEventRead]


# ── History ───────────────────────────────────────────────────────────────────

class TrackHistoryPoint(BaseModel):
    lat:       float
    lon:       float
    altitude:  float | None = None
    speed_kmh: float | None = None
    heading:   float | None = None
    timestamp: str


class TrackHistoryResponse(BaseModel):
    track_id: str
    count:    int
    points:   list[TrackHistoryPoint]


# ── Threat summary ────────────────────────────────────────────────────────────

class ThreatSummary(BaseModel):
    level:            str
    score:            float
    active_tracks:    int
    confirmed_drones: int
    jammed:           int
    critical_count:   int
    high_count:       int
    timestamp:        str


# ── System health ─────────────────────────────────────────────────────────────

class RadarSystemHealth(BaseModel):
    status:           str
    tcp_server:       dict[str, Any]
    processor:        dict[str, Any]
    fusion:           dict[str, Any]
    ws_gateway:       dict[str, Any]
    redis:            dict[str, Any]
    timestamp:        str

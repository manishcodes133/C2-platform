"""PIDS map configuration schemas."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict


class PIDSMapPointRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    point_number: int
    latitude: float
    longitude: float
    altitude: float


class PIDSMapPathRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    path_name: str
    sequence_no: int
    is_enabled: bool
    path_length_m: float
    cumulative_start_m: float
    cumulative_end_m: float
    start_point: PIDSMapPointRead
    end_point: PIDSMapPointRead


class PIDSMapZoneRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    zone_number: int
    name: str
    asset_id: UUID | None = None
    min_latitude: float | None
    max_latitude: float | None
    min_longitude: float | None
    max_longitude: float | None
    center_latitude: float | None
    center_longitude: float | None
    total_points: int
    total_paths: int
    total_length_m: float
    paths: list[PIDSMapPathRead]


class PIDSZoneUploadMetaRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    uploaded_at: datetime
    total_zones: int
    total_paths: int
    total_points: int
    filename: str | None
    status: str
    is_active: bool
    parse_logs: list[str] | list[dict] | None = None

class PIDSZoneUploadMetaListRead(BaseModel):
    id: UUID
    uploaded_at: datetime
    total_zones: int
    total_paths: int
    total_points: int
    filename: str | None
    status: str
    is_active: bool
    parse_logs: list[str] | list[dict] | None = None

class MapConfigSummary(BaseModel):
    meta: PIDSZoneUploadMetaRead | None
    zones: list[PIDSMapZoneRead]



class PIDSZonePointCreate(BaseModel):
    lat: float
    lon: float


class PIDSZoneDirectCreate(BaseModel):
    zone_number: int
    start_lat: float
    start_lon: float
    end_lat: float
    end_lon: float
    mid_points: list[tuple[float, float]] = []


class PIDSPendingZoneRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    device_name: str
    zone_number: int
    start_lat: float
    start_lon: float
    end_lat: float
    end_lon: float
    mid_points: list[list[float]] = []
    created_at: datetime


class PIDSZoneSyncResult(BaseModel):
    matched: list[str]
    unmatched: list[str]
"""
Camera Schemas
==============
Pydantic models for camera CRUD operations.
"""

from datetime import datetime
from typing import Optional, Any
from uuid import UUID
from pydantic import BaseModel, Field


class CameraGroupCreate(BaseModel):
    """Schema for creating a camera group."""
    name: str = Field(..., max_length=255)
    description: Optional[str] = None
    location: Optional[str] = None
    parent_group_id: Optional[UUID] = None


class CameraGroupResponse(BaseModel):
    """Schema for camera group response."""
    id: UUID
    name: str
    description: Optional[str] = None
    location: Optional[str] = None
    parent_group_id: Optional[UUID] = None
    created_at: datetime
    
    class Config:
        from_attributes = True


class CameraCreate(BaseModel):
    """Schema for creating a camera (from provider sync)."""
    provider: str = Field(..., max_length=50)
    provider_camera_id: str = Field(..., max_length=255)
    vms_config_id: Optional[UUID] = None
    name: str = Field(..., max_length=255)
    group_id: Optional[UUID] = None
    location: Optional[str] = None
    is_ptz: bool = False
    is_recording: bool = False
    has_audio: bool = False
    status: str = "unknown"
    stream_url: Optional[str] = None
    stream_url_secondary: Optional[str] = None
    resolution: Optional[str] = None
    codec: Optional[str] = None
    fps: Optional[int] = None
    lat: Optional[float] = None
    lon: Optional[float] = None
    metadata: dict[str, Any] = Field(default_factory=dict)


class CameraUpdate(BaseModel):
    """Schema for updating a camera."""
    vms_config_id: Optional[UUID] = None
    name: Optional[str] = None
    group_id: Optional[UUID] = None
    location: Optional[str] = None
    is_ptz: Optional[bool] = None
    is_recording: Optional[bool] = None
    has_audio: Optional[bool] = None
    status: Optional[str] = None
    stream_url: Optional[str] = None
    stream_url_secondary: Optional[str] = None
    resolution: Optional[str] = None
    codec: Optional[str] = None
    fps: Optional[int] = None
    lat: Optional[float] = None
    lon: Optional[float] = None
    metadata: Optional[dict[str, Any]] = None


class CameraResponse(BaseModel):
    """Schema for camera response."""
    id: UUID
    provider: str
    provider_camera_id: str
    vms_config_id: Optional[UUID] = None
    name: str
    group_id: Optional[UUID] = None
    location: Optional[str] = None
    is_ptz: bool = False
    is_recording: bool = False
    has_audio: bool = False
    status: str = "unknown"
    stream_url: Optional[str] = None
    stream_url_secondary: Optional[str] = None
    resolution: Optional[str] = None
    codec: Optional[str] = None
    fps: Optional[int] = None
    lat: Optional[float] = None
    lon: Optional[float] = None
    extra_data: dict[str, Any] = Field(default_factory=dict)
    is_connected: Optional[bool] = None
    is_selected: bool = False
    created_at: datetime
    updated_at: datetime
    last_seen: Optional[datetime] = None
    
    class Config:
        from_attributes = True


class CameraWithGroup(CameraResponse):
    """Camera response including group details."""
    group_name: Optional[str] = None


class CatalogCameraItem(BaseModel):
    """Provider camera from Redis catalog (no DB metadata)."""
    id: Optional[str] = None
    name: str
    provider_camera_id: str
    vms_config_id: Optional[UUID] = None
    status: str = "unknown"
    location: Optional[str] = None
    is_ptz: Optional[bool] = False
    is_recording: Optional[bool] = False
    stream_url: Optional[str] = None
    resolution: Optional[str] = None
    codec: Optional[str] = None
    lat: Optional[float] = None
    lon: Optional[float] = None
    is_connected: Optional[bool] = None
    
    class Config:
        extra = "allow"  # Allow extra fields from provider


class CameraCatalogResponse(BaseModel):
    """Paginated provider camera catalog from Redis."""
    items: list[CatalogCameraItem]
    total: int
    page: int
    page_size: int
    is_synchronized: bool = True


class CameraSelectionBulkRequest(BaseModel):
    """Full desired managed-camera set."""
    camera_ids: list[UUID] = Field(default_factory=list)


class CameraSelectFromCatalogRequest(BaseModel):
    """Request to select and manage a camera from the provider catalog."""
    config_id: UUID = Field(..., description="VMS Configuration ID")
    provider_camera_id: str = Field(..., max_length=255, description="Camera ID from provider")
    camera_data: Optional[dict[str, Any]] = Field(None, description="Optional cached camera data from catalog")


class CameraCatalogCountsResponse(BaseModel):
    """Aggregate camera counts used by the Cameras admin page."""
    provider_cameras: int
    managed_cameras: int


class CameraStatus(BaseModel):
    """Real-time camera status from provider."""
    camera_id: str  # Can be UUID or provider_camera_id
    status: str  # online, offline, error
    is_recording: bool = False
    is_connected: bool = False
    last_seen: Optional[datetime] = None
    fps: Optional[float] = None
    bitrate_kbps: Optional[int] = None
    
    class Config:
        from_attributes = True


# ─── Legacy compatibility schemas ─────────────────────────────────────────────
# These match the historical provider output format for backward compatibility

class CameraLegacyResponse(BaseModel):
    """
    Legacy camera format for backward compatibility with existing frontend.
    Generic shape returned by every provider adapter.
    """
    id: str
    name: str
    group_id: Optional[str] = None
    group_name: Optional[str] = None
    location: Optional[str] = None
    status: str = "unknown"
    recording: bool = False
    stream_url: Optional[str] = None
    resolution: Optional[str] = None
    codec: Optional[str] = None
    ptz_capable: bool = False
    is_selected: bool = False
    lat: Optional[float] = None
    lon: Optional[float] = None
    
    @classmethod
    def from_camera_response(cls, camera: CameraResponse, group_name: Optional[str] = None) -> "CameraLegacyResponse":
        """Convert from new CameraResponse to legacy format."""
        return cls(
            id=str(camera.id),
            name=camera.name,
            group_id=str(camera.group_id) if camera.group_id else None,
            group_name=group_name,
            location=camera.location,
            status=camera.status,
            recording=camera.is_recording,
            stream_url=camera.stream_url,
            resolution=camera.resolution,
            codec=camera.codec,
            ptz_capable=camera.is_ptz,
            is_selected=camera.is_selected,
            lat=camera.lat,
            lon=camera.lon,
        )



class CameraLocationUpdate(BaseModel):
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
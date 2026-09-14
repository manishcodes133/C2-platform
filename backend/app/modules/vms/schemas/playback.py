"""
Playback & Recording Schemas
============================
Pydantic models for playback and export operations.
"""

from datetime import datetime
from typing import Optional, Any
from uuid import UUID
from pydantic import BaseModel, Field


class RecordingSegment(BaseModel):
    """A continuous recording segment."""
    id: str
    camera_id: str
    start: datetime
    end: datetime
    duration_seconds: Optional[int] = None
    size_mb: Optional[int] = None
    has_motion: bool = False
    has_audio: bool = False
    
    class Config:
        from_attributes = True


class PlaybackRequest(BaseModel):
    """Request for playback URL."""
    camera_id: UUID
    start: datetime
    end: datetime
    speed: float = Field(default=1.0, ge=0.25, le=16.0)


class PlaybackResponse(BaseModel):
    """Playback URL / WebRTC session response."""
    camera_id: str
    playback_url: Optional[str] = ""
    start: datetime
    end: datetime
    protocol: str = "HLS"  # HLS, RTSP, WebRTC
    expires_at: Optional[datetime] = None
    session_id: Optional[str] = None
    offer_sdp: Optional[str] = None
    ice_servers: Optional[list[dict]] = None


class ExportRequest(BaseModel):
    """Request for recording export."""
    camera_id: UUID
    start: datetime
    end: datetime
    format: str = Field(default="mp4", pattern="^(mp4|avi|mkv)$")
    include_audio: bool = True
    quality: str = Field(default="high", pattern="^(high|medium|low)$")
    watermark: bool = False
    options: dict[str, Any] = Field(default_factory=dict)


class ExportResponse(BaseModel):
    """Recording export job response."""
    id: UUID
    camera_id: UUID
    start_time: datetime
    end_time: datetime
    format: str
    status: str  # pending, processing, completed, failed, cancelled
    progress_percent: str = "0"
    export_url: Optional[str] = None
    file_size_bytes: Optional[int] = None
    error_message: Optional[str] = None
    created_at: datetime
    completed_at: Optional[datetime] = None
    expires_at: Optional[datetime] = None
    
    class Config:
        from_attributes = True


# ─── Legacy compatibility ─────────────────────────────────────────────────────

class RecordingSegmentLegacy(BaseModel):
    """Legacy recording segment format."""
    id: str
    camera_id: str
    start: str  # ISO string
    end: str    # ISO string
    size_mb: Optional[int] = None
    has_motion: bool = False
    
    @classmethod
    def from_segment(cls, segment: RecordingSegment) -> "RecordingSegmentLegacy":
        return cls(
            id=segment.id,
            camera_id=segment.camera_id,
            start=segment.start.isoformat() if isinstance(segment.start, datetime) else segment.start,
            end=segment.end.isoformat() if isinstance(segment.end, datetime) else segment.end,
            size_mb=segment.size_mb,
            has_motion=segment.has_motion,
        )

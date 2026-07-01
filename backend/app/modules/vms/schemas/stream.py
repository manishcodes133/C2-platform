"""
Stream Schemas
==============
Pydantic models for live streaming operations.
"""

from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field


class StreamUrlRequest(BaseModel):
    """Request for live stream URL."""
    protocol: str = Field(default="webrtc", pattern="^(rtsp|hls|webrtc)$")
    quality: str = Field(default="high", pattern="^(high|medium|low|auto)$")


class StreamUrlResponse(BaseModel):
    """Live stream URL response."""
    camera_id: str
    stream_url: str
    protocol: str  # rtsp, hls, webrtc
    token: Optional[str] = None
    expires_in: int = 3600  # seconds
    expires_at: Optional[datetime] = None
    
    # WebRTC specific
    ice_servers: Optional[list[dict]] = None
    
    # HLS specific
    playlist_url: Optional[str] = None


class SnapshotResponse(BaseModel):
    """Snapshot capture response."""
    camera_id: str
    snapshot_url: str
    thumbnail_url: Optional[str] = None
    captured_at: datetime
    size_bytes: Optional[int] = None
    format: str = "jpeg"  # jpeg, png
    
    # Base64 encoded image (optional, for direct embedding)
    base64: Optional[str] = None


class StreamHealth(BaseModel):
    """Stream health status."""
    camera_id: str
    is_streaming: bool = False
    fps: Optional[float] = None
    bitrate_kbps: Optional[int] = None
    resolution: Optional[str] = None
    codec: Optional[str] = None
    latency_ms: Optional[int] = None
    packet_loss_percent: Optional[float] = None
    last_frame_at: Optional[datetime] = None

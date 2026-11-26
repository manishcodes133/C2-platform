"""
Native Camera Schemas
=====================
Request/response models for C2-native ONVIF and RTSP cameras.

Passwords are accepted on input only. No response model has a password field;
responses expose ``has_password`` and credential-free RTSP URLs instead.
"""

from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

ConnectionType = Literal["onvif", "rtsp"]
CAMERA_ID_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$"


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class OnvifConnection(_Strict):
    ip_address: str = Field(..., min_length=2, max_length=64)
    onvif_port: int = Field(default=80, ge=1, le=65535)
    username: Optional[str] = Field(default=None, max_length=128)
    password: Optional[str] = Field(default=None, max_length=256)


class OnvifDiscoverRequest(_Strict):
    ip_address: str = Field(..., min_length=2, max_length=64)


class RtspTestRequest(_Strict):
    ip_address: str = Field(..., min_length=2, max_length=64)
    rtsp_port: int = Field(default=554, ge=1, le=65535)
    rtsp_url: Optional[str] = Field(default=None, max_length=2048)
    rtsp_path: Optional[str] = Field(default=None, max_length=1024)
    username: Optional[str] = Field(default=None, max_length=128)
    password: Optional[str] = Field(default=None, max_length=256)


class _CameraMetadata(_Strict):
    manufacturer: Optional[str] = Field(default=None, max_length=128)
    model: Optional[str] = Field(default=None, max_length=128)
    serial_number: Optional[str] = Field(default=None, max_length=128)
    firmware_version: Optional[str] = Field(default=None, max_length=128)
    description: Optional[str] = Field(default=None, max_length=1000)
    location: Optional[str] = Field(default=None, max_length=255)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)


class NativeCameraCreate(_CameraMetadata):
    connection_type: ConnectionType
    camera_id: str = Field(..., pattern=CAMERA_ID_PATTERN)
    name: str = Field(..., min_length=1, max_length=255)
    ip_address: str = Field(..., min_length=2, max_length=64)
    camera_port: Optional[int] = Field(default=None, ge=1, le=65535)
    onvif_port: Optional[int] = Field(default=None, ge=1, le=65535)
    rtsp_port: int = Field(default=554, ge=1, le=65535)
    username: Optional[str] = Field(default=None, max_length=128)
    password: Optional[str] = Field(default=None, max_length=256)
    # Manual RTSP: either a complete URL or a path (with ip_address / rtsp_port).
    rtsp_url: Optional[str] = Field(default=None, max_length=2048)
    rtsp_path: Optional[str] = Field(default=None, max_length=1024)
    sub_stream_url: Optional[str] = Field(default=None, max_length=2048)
    sub_stream_path: Optional[str] = Field(default=None, max_length=1024)
    # ONVIF: profile tokens chosen from /onvif/inspect. Stream URIs are resolved
    # again on the server; client-supplied URIs are never trusted.
    onvif_profile_token: Optional[str] = Field(default=None, max_length=128)
    onvif_sub_profile_token: Optional[str] = Field(default=None, max_length=128)

    @field_validator("camera_id")
    @classmethod
    def _camera_id(cls, value: str) -> str:
        return value.strip()


class NativeCameraUpdate(_CameraMetadata):
    name: Optional[str] = Field(default=None, min_length=1, max_length=255)
    ip_address: Optional[str] = Field(default=None, min_length=2, max_length=64)
    camera_port: Optional[int] = Field(default=None, ge=1, le=65535)
    onvif_port: Optional[int] = Field(default=None, ge=1, le=65535)
    rtsp_port: Optional[int] = Field(default=None, ge=1, le=65535)
    username: Optional[str] = Field(default=None, max_length=128)
    # None keeps the stored password; an empty string clears it.
    password: Optional[str] = Field(default=None, max_length=256)
    rtsp_url: Optional[str] = Field(default=None, max_length=2048)
    rtsp_path: Optional[str] = Field(default=None, max_length=1024)
    sub_stream_url: Optional[str] = Field(default=None, max_length=2048)
    sub_stream_path: Optional[str] = Field(default=None, max_length=1024)
    onvif_profile_token: Optional[str] = Field(default=None, max_length=128)
    onvif_sub_profile_token: Optional[str] = Field(default=None, max_length=128)


class NativeCameraResponse(BaseModel):
    """Admin view of a native camera. Never contains a password."""

    id: UUID
    asset_id: Optional[UUID] = None
    camera_id: str
    name: str
    provider: str
    connection_type: ConnectionType
    ip_address: Optional[str] = None
    camera_port: Optional[int] = None
    onvif_port: Optional[int] = None
    rtsp_port: Optional[int] = None
    rtsp_path: Optional[str] = None
    sub_stream_path: Optional[str] = None
    stream_url: Optional[str] = None            # credential-free
    stream_url_secondary: Optional[str] = None  # credential-free
    username: Optional[str] = None
    has_password: bool = False
    onvif_profile_token: Optional[str] = None
    onvif_profile_name: Optional[str] = None
    onvif_sub_profile_token: Optional[str] = None
    manufacturer: Optional[str] = None
    model: Optional[str] = None
    serial_number: Optional[str] = None
    firmware_version: Optional[str] = None
    description: Optional[str] = None
    location: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    status: str = "unknown"
    connection_state: str = "registered"
    is_connected: bool = False
    is_selected: bool = True
    video_codec: Optional[str] = None
    last_check_at: Optional[str] = None
    last_error_code: Optional[str] = None
    event_count: int = 0
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class NativeCameraTestResponse(BaseModel):
    camera_id: Optional[UUID] = None
    ok: bool
    code: str
    message: str
    connection_state: Optional[str] = None
    has_video: bool = False
    has_audio: bool = False
    video_codec: Optional[str] = None
    mediamtx_path_registered: Optional[bool] = None
    mediamtx_path_ready: Optional[bool] = None

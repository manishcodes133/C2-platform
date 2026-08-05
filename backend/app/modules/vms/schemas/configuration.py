"""
VMS Configuration Schemas
=========================
Pydantic schemas for VMS configuration CRUD operations.
Passwords are NEVER returned in responses.
"""

from datetime import datetime
from typing import Optional, Literal
from uuid import UUID
from pydantic import BaseModel, Field, ConfigDict


# ─── Provider Types ───────────────────────────────────────────────────────────

VMSProviderType = Literal["i2v", "milestone", "genetec", "hikvision", "custom"]
AuthenticationType = Literal["basic", "token", "oauth", "custom"]
ProtocolType = Literal["http", "https"]


# ─── Base Schema ──────────────────────────────────────────────────────────────

class VMSConfigurationBase(BaseModel):
    """Base configuration fields."""
    
    # General
    name: str = Field(..., min_length=1, max_length=255, description="Configuration name")
    description: Optional[str] = Field(None, max_length=1000, description="Optional description")
    
    # Provider
    provider: VMSProviderType = Field(..., description="VMS provider type")
    
    # Connection
    protocol: ProtocolType = Field(default="https", description="HTTP or HTTPS")
    host: str = Field(..., min_length=1, max_length=255, description="Host/IP address")
    api_port: int = Field(..., ge=1, le=65535, description="API port")
    stream_port: Optional[int] = Field(None, ge=1, le=65535, description="RTSP streaming port")
    streaming_port: Optional[int] = Field(None, ge=1, le=65535, description="HTTP/HLS streaming port")
    websocket_port: Optional[int] = Field(None, ge=1, le=65535, description="WebSocket/event channel port")
    onvif_port: Optional[int] = Field(None, ge=1, le=65535, description="ONVIF discovery port")
    base_path: Optional[str] = Field(default="/", max_length=255, description="API base path")
    api_version: Optional[str] = Field(None, max_length=20, description="API version")
    
    # Authentication
    username: Optional[str] = Field(None, max_length=255, description="Username")
    authentication_type: AuthenticationType = Field(default="basic", description="Authentication method")
    client_id: Optional[str] = Field(
        None,
        max_length=255,
        description=(
            "OAuth2 / IDP client registration identifier. "
            "For Milestone XProtect the default is 'GrantValidatorClient'. "
            "Leave blank for providers that do not use this field."
        ),
    )
    
    # Timeouts
    connection_timeout: int = Field(default=30, ge=1, le=300, description="Connection timeout in seconds")
    read_timeout: int = Field(default=60, ge=1, le=600, description="Read timeout in seconds")
    retry_count: int = Field(default=3, ge=0, le=10, description="Number of retries")
    retry_delay: int = Field(default=1, ge=0, le=60, description="Delay between retries in seconds")
    
    # SSL
    ssl_verify: bool = Field(default=True, description="Verify SSL certificates")
    
    # Status
    is_enabled: bool = Field(default=True, description="Whether configuration is enabled")


# ─── Create Schema ────────────────────────────────────────────────────────────

class VMSConfigurationCreate(VMSConfigurationBase):
    """Schema for creating a new configuration."""
    
    password: Optional[str] = Field(None, min_length=1, max_length=255, description="Password (will be encrypted)")
    is_default: bool = Field(default=False, description="Set as default configuration")


# ─── Update Schema ────────────────────────────────────────────────────────────

class VMSConfigurationUpdate(BaseModel):
    """Schema for updating a configuration. All fields optional."""
    
    model_config = ConfigDict(extra="forbid")
    
    # General
    name: Optional[str] = Field(None, min_length=1, max_length=255)
    description: Optional[str] = Field(None, max_length=1000)
    
    # Provider
    provider: Optional[VMSProviderType] = None
    
    # Connection
    protocol: Optional[ProtocolType] = None
    host: Optional[str] = Field(None, min_length=1, max_length=255)
    api_port: Optional[int] = Field(None, ge=1, le=65535)
    stream_port: Optional[int] = Field(None, ge=1, le=65535)
    streaming_port: Optional[int] = Field(None, ge=1, le=65535)
    websocket_port: Optional[int] = Field(None, ge=1, le=65535)
    onvif_port: Optional[int] = Field(None, ge=1, le=65535)
    base_path: Optional[str] = Field(None, max_length=255)
    api_version: Optional[str] = Field(None, max_length=20)
    
    # Authentication
    username: Optional[str] = Field(None, max_length=255)
    password: Optional[str] = Field(None, min_length=1, max_length=255)
    authentication_type: Optional[AuthenticationType] = None
    client_id: Optional[str] = Field(None, max_length=255)
    
    # Timeouts
    connection_timeout: Optional[int] = Field(None, ge=1, le=300)
    read_timeout: Optional[int] = Field(None, ge=1, le=600)
    retry_count: Optional[int] = Field(None, ge=0, le=10)
    retry_delay: Optional[int] = Field(None, ge=0, le=60)
    
    # SSL
    ssl_verify: Optional[bool] = None
    
    # Status
    is_enabled: Optional[bool] = None


# ─── Response Schema ──────────────────────────────────────────────────────────

class VMSConfigurationResponse(BaseModel):
    """Response schema - NEVER includes password."""
    
    model_config = ConfigDict(from_attributes=True)
    
    id: UUID
    
    # General
    name: str
    description: Optional[str] = None
    
    # Provider
    provider: str
    
    # Connection
    protocol: str
    host: str
    api_port: int
    stream_port: Optional[int] = None
    streaming_port: Optional[int] = None
    websocket_port: Optional[int] = None
    onvif_port: Optional[int] = None
    base_path: Optional[str] = None
    api_version: Optional[str] = None
    
    # Authentication (NO password field!)
    username: Optional[str] = None
    has_password: bool = Field(default=False, description="Whether password is set")
    authentication_type: str
    client_id: Optional[str] = Field(
        None,
        description=(
            "OAuth2 client registration identifier "
            "(Milestone: 'GrantValidatorClient')."
        ),
    )
    
    # Timeouts
    connection_timeout: int
    read_timeout: int
    retry_count: int
    retry_delay: int
    
    # SSL
    ssl_verify: bool
    
    # Status
    is_enabled: bool
    is_default: bool
    
    # Timestamps
    created_at: datetime
    updated_at: datetime
    
    # Connection status
    last_connected_at: Optional[datetime] = None
    last_successful_sync_at: Optional[datetime] = None
    last_health_check_at: Optional[datetime] = None
    last_connection_error: Optional[str] = None

    # Cached provider metadata
    camera_count: Optional[int] = None
    server_version: Optional[str] = None


# ─── List Response ────────────────────────────────────────────────────────────

class VMSConfigurationListResponse(BaseModel):
    """Response for listing configurations."""
    
    configurations: list[VMSConfigurationResponse]
    total: int
    default_id: Optional[UUID] = None


# ─── Test Connection ──────────────────────────────────────────────────────────

class VMSConnectionTestResult(BaseModel):
    """
    Rich result returned by POST /configurations/{id}/test.

    Surfaces enough detail to fully populate the diagnostics UI in
    Admin → Assets → VMS without exposing credentials.
    """

    success: bool = Field(..., description="Whether the connection test passed end-to-end")
    connection_status: Literal["ok", "failed", "timeout"] = Field(
        default="failed",
        description="Status of the underlying transport (TCP/HTTP)",
    )
    authentication_status: Literal["ok", "failed", "not_required", "unknown"] = Field(
        default="unknown",
        description="Status of credential validation",
    )
    provider: str = Field(..., description="Provider identifier (e.g. 'i2v', 'milestone')")
    server_version: Optional[str] = Field(None, description="Reported VMS server version")
    api_version: Optional[str] = Field(None, description="API version reported / configured")
    camera_count: Optional[int] = Field(None, description="Cameras visible to the configured account")
    response_time_ms: Optional[int] = Field(None, description="Round-trip time for the probe call")
    tested_at: datetime = Field(..., description="UTC timestamp when the test ran")
    message: str = Field(..., description="Human-readable summary")
    error: Optional[str] = Field(None, description="Error detail when success is false")
    details: Optional[dict] = Field(None, description="Provider-specific extras (non-sensitive)")


# ─── Provider Info ────────────────────────────────────────────────────────────

class VMSProviderInfo(BaseModel):
    """Information about a supported VMS provider."""
    
    id: str
    name: str
    description: str
    default_api_port: int
    default_stream_port: Optional[int] = None
    default_streaming_port: Optional[int] = None
    default_websocket_port: Optional[int] = None
    default_onvif_port: Optional[int] = None
    default_base_path: str
    supports_ptz: bool = True
    supports_playback: bool = True
    supports_events: bool = True


# ─── Supported Providers ──────────────────────────────────────────────────────

SUPPORTED_PROVIDERS: list[VMSProviderInfo] = [
    VMSProviderInfo(
        id="i2v",
        name="i2V VMS",
        description="i2V Video Management System",
        default_api_port=8800,
        default_stream_port=8801,
        default_streaming_port=8080,
        default_websocket_port=9091,
        default_onvif_port=80,
        default_base_path="/RestService/server",
        supports_ptz=True,
        supports_playback=True,
        supports_events=True,
    ),
    VMSProviderInfo(
        id="milestone",
        name="Milestone XProtect",
        description="Milestone XProtect VMS",
        default_api_port=443,
        default_stream_port=554,
        default_streaming_port=80,
        default_websocket_port=443,
        default_onvif_port=80,
        default_base_path="/api",
        supports_ptz=True,
        supports_playback=True,
        supports_events=True,
    ),
    VMSProviderInfo(
        id="genetec",
        name="Genetec Security Center",
        description="Genetec Security Center VMS",
        default_api_port=443,
        default_stream_port=554,
        default_streaming_port=80,
        default_websocket_port=443,
        default_onvif_port=80,
        default_base_path="/api",
        supports_ptz=True,
        supports_playback=True,
        supports_events=True,
    ),
    VMSProviderInfo(
        id="hikvision",
        name="Hikvision",
        description="Hikvision NVR/DVR",
        default_api_port=80,
        default_stream_port=554,
        default_streaming_port=80,
        default_websocket_port=7681,
        default_onvif_port=80,
        default_base_path="/ISAPI",
        supports_ptz=True,
        supports_playback=True,
        supports_events=True,
    ),
    VMSProviderInfo(
        id="custom",
        name="Custom",
        description="Custom VMS integration",
        default_api_port=80,
        default_stream_port=554,
        default_streaming_port=None,
        default_websocket_port=None,
        default_onvif_port=None,
        default_base_path="/",
        supports_ptz=False,
        supports_playback=False,
        supports_events=False,
    ),
]

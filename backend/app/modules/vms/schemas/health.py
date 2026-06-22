"""
Health & Dashboard Schemas
==========================
Pydantic models for system health and dashboard data.
"""

from datetime import datetime
from typing import Optional, Any
from pydantic import BaseModel, Field


class StorageInfo(BaseModel):
    """Storage utilization info."""
    total_tb: float
    used_tb: float
    percent: float
    status: str = "healthy"  # healthy, warning, critical


class RecordingServerInfo(BaseModel):
    """Recording server status."""
    status: str  # online, offline, degraded
    count: int
    active_streams: Optional[int] = None


class HealthResponse(BaseModel):
    """VMS system health response."""
    status: str  # healthy, degraded, critical
    total_cameras: int
    cameras_online: int
    cameras_offline: int
    cameras_error: int = 0
    recording_active: int
    recording_servers: RecordingServerInfo
    storage: StorageInfo
    incidents_active: int
    events_unacked: int
    last_event_at: Optional[datetime] = None
    uptime_seconds: Optional[int] = None
    version: Optional[str] = None


class DashboardResponse(BaseModel):
    """Dashboard aggregated data response."""
    # Health metrics
    status: str
    total_cameras: int
    cameras_online: int
    cameras_offline: int
    recording_active: int
    
    # Storage
    storage: StorageInfo
    recording_servers: RecordingServerInfo
    
    # Counts
    incidents_active: int
    events_unacked: int
    
    # Recent activity
    recent_events: list[dict[str, Any]] = Field(default_factory=list)
    recent_incidents: list[dict[str, Any]] = Field(default_factory=list)
    
    # Alerts summary by severity
    alerts_by_severity: dict[str, int] = Field(default_factory=dict)
    
    # Camera status breakdown
    camera_status_breakdown: dict[str, int] = Field(default_factory=dict)


class SystemMetrics(BaseModel):
    """Detailed system metrics."""
    cpu_percent: Optional[float] = None
    memory_percent: Optional[float] = None
    disk_read_mbps: Optional[float] = None
    disk_write_mbps: Optional[float] = None
    network_in_mbps: Optional[float] = None
    network_out_mbps: Optional[float] = None
    active_streams: int = 0
    total_bitrate_mbps: Optional[float] = None
    recording_queue_size: int = 0
    event_queue_size: int = 0

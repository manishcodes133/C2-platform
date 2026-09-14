"""
VMSProvider — Abstract interface for Video Management System providers.

This is the core abstraction that enables provider-agnostic VMS integration.
Implement this interface for each VMS backend:
  - I2VProvider (i2V VMS)
  - MilestoneProvider (Milestone XProtect)
  - ONVIFProvider (generic ONVIF cameras)

The frontend and service layer never interact with provider-specific code.
Configuration is database-driven (``vms_configurations`` table) and the
factory builds the right adapter from the active row.
"""

from abc import ABC, abstractmethod
from datetime import datetime
from typing import Any, Optional


class VMSProvider(ABC):
    """
    Abstract VMS provider interface.
    
    All VMS providers must implement these methods. The methods return
    dictionaries for flexibility - schemas are enforced at the API layer.

    Provider Implementations:
    - I2VProvider: i2V VMS REST API integration
    - MilestoneProvider: Milestone XProtect integration (placeholder)
    - ONVIFProvider: Generic ONVIF camera support (future)
    """
    
    # Provider identifier (override in subclasses)
    provider_name: str = "base"
    
    # ─── Camera Management ────────────────────────────────────────────────────
    
    @abstractmethod
    async def get_cameras(self) -> list[dict]:
        """
        Get all cameras from the VMS.
        
        Returns list of camera dictionaries with fields:
        - id: str - Provider's camera ID
        - name: str - Camera display name
        - group_id: str - Group/sector ID
        - group_name: str - Group/sector name
        - location: str - Physical location
        - status: str - online/offline/error
        - recording: bool - Is recording active
        - stream_url: str - RTSP/stream URL
        - resolution: str - e.g., "1080p", "4K"
        - codec: str - e.g., "H.264", "H.265"
        - ptz_capable: bool - Has PTZ support
        - lat: float - Latitude
        - lon: float - Longitude
        """
        ...

    @abstractmethod
    async def get_cameras_with_details(self) -> list[dict]:
        """
        Get cameras enriched with provider-specific stream/credential metadata.

        Returns the same fields as :meth:`get_cameras` plus any extras the
        provider exposes (stream URLs, codec, secondary stream, etc.). This is
        a pure provider call — no database access, no service-layer state.

        Implementations should use a fallback chain of discovery endpoints.
        """
        ...

    @abstractmethod
    async def get_camera(self, camera_id: str) -> dict | None:
        """
        Get single camera details by ID.
        
        Args:
            camera_id: Provider's camera identifier
            
        Returns:
            Camera dictionary or None if not found
        """
        ...
    
    @abstractmethod
    async def get_camera_status(self, camera_id: str) -> dict:
        """
        Get real-time status of a camera.
        
        Returns:
        - camera_id: str
        - status: str - online/offline/error
        - is_recording: bool
        - is_connected: bool
        - last_seen: datetime
        - fps: float - Current frame rate
        - bitrate_kbps: int - Current bitrate
        """
        ...
    
    async def get_all_status(self) -> list[dict]:
        """
        Get status of all cameras (batch operation).
        
        Default implementation calls get_camera_status for each camera.
        Override for providers with efficient batch status APIs.
        """
        cameras = await self.get_cameras()
        statuses = []
        for cam in cameras:
            try:
                status = await self.get_camera_status(cam["id"])
                statuses.append(status)
            except Exception:
                statuses.append({
                    "camera_id": cam["id"],
                    "status": "unknown",
                    "is_recording": False,
                })
        return statuses
    
    # ─── Live Streaming ───────────────────────────────────────────────────────

    @abstractmethod
    async def get_live_stream(self, camera_id: str) -> dict:
        """
        Get live stream URL for a camera.
        
        Returns:
        - camera_id: str
        - stream_url: str - Direct RTSP or transcoded URL
        - protocol: str - RTSP/HLS/WebRTC
        - token: str - Authentication token (optional)
        - expires_in: int - Token validity in seconds
        """
        ...
    
    async def get_snapshot(self, camera_id: str) -> bytes:
        """
        Capture current frame as JPEG bytes.
        
        Default implementation raises NotImplementedError.
        Override for providers that support snapshots.
        """
        raise NotImplementedError("Snapshots not supported by this provider")
    
    async def get_snapshot_base64(self, camera_id: str) -> str:
        """
        Capture current frame as base64-encoded string.
        
        Default implementation calls get_snapshot and encodes.
        """
        import base64
        image_bytes = await self.get_snapshot(camera_id)
        return base64.b64encode(image_bytes).decode("utf-8")

    # ─── Playback & Recordings ────────────────────────────────────────────────

    @abstractmethod
    async def get_recordings(
        self, 
        camera_id: str, 
        start: datetime, 
        end: datetime
    ) -> list[dict]:
        """
        Get recording segments for a time range.
        
        Args:
            camera_id: Camera identifier
            start: Start of time range
            end: End of time range
            
        Returns list of recording segments:
        - id: str - Segment ID
        - camera_id: str
        - start: str - ISO 8601 timestamp
        - end: str - ISO 8601 timestamp
        - size_mb: int - Approximate size
        - has_motion: bool - Contains motion events
        """
        ...
    
    async def get_playback_url(
        self,
        camera_id: str,
        start: datetime,
        end: datetime,
    ) -> Any:
        """
        Get playback stream URL for a time range.
        
        Returns URL to playback stream (RTSP/HLS).
        May return a str (URL) or a dict with playback_url and metadata.
        Default implementation raises NotImplementedError.
        """
        raise NotImplementedError("Playback URLs not supported by this provider")
    
    async def export_recording(
        self,
        camera_id: str,
        start: datetime,
        end: datetime,
        format: str = "mp4",
    ) -> dict:
        """
        Start a recording export job.
        
        Returns export job info:
        - id: str - Export job ID
        - status: str - pending/processing/completed/failed
        - export_url: str - Download URL (when completed)
        """
        raise NotImplementedError("Recording export not supported by this provider")

    # ─── PTZ Control ──────────────────────────────────────────────────────────

    @abstractmethod
    async def ptz(self, camera_id: str, action: str, **kwargs) -> dict:
        """
        Execute PTZ command.
        
        Args:
            camera_id: Camera identifier
            action: PTZ action (move/stop/absolute/home/preset)
            **kwargs: Action-specific parameters
                - pan: float (-1.0 to 1.0) for move action
                - tilt: float (-1.0 to 1.0) for move action
                - zoom: float (-1.0 to 1.0) for move action
                - preset_id: str for preset action
                - preset_name: str for saving preset
                
        Returns:
        - camera_id: str
        - action: str
        - status: str - ok/error
        """
        ...
    
    async def ptz_get_presets(self, camera_id: str) -> list[dict]:
        """
        Get PTZ presets for a camera.
        
        Returns list of presets:
        - id: str - Preset ID
        - name: str - Preset name
        - is_home: bool - Is home position
        """
        return []
    
    async def ptz_save_preset(self, camera_id: str, preset_name: str) -> dict:
        """
        Save current PTZ position as a preset.
        
        Returns created preset info.
        """
        raise NotImplementedError("PTZ preset saving not supported by this provider")

    # ─── Events ───────────────────────────────────────────────────────────────

    @abstractmethod
    async def get_events(self, limit: int = 50) -> list[dict]:
        """
        Get recent VMS events.
        
        Args:
            limit: Maximum number of events to return
            
        Returns list of events:
        - id: str - Event ID
        - type: str - Event type (motion_detected, camera_offline, etc.)
        - title: str - Human-readable title
        - severity: str - CRITICAL/HIGH/MEDIUM/LOW/INFO
        - camera_id: str - Related camera ID
        - camera_name: str - Camera display name
        - location: str - Camera location
        - timestamp: str - ISO 8601 timestamp
        - acknowledged: bool - Has been acknowledged
        """
        ...

    @abstractmethod
    async def acknowledge_event(self, event_id: str, user_id: str) -> dict:
        """
        Acknowledge an event.
        
        Args:
            event_id: Event identifier
            user_id: User performing acknowledgment
            
        Returns:
        - id: str - Event ID
        - acknowledged: bool
        - by: str - User ID
        """
        ...
    
    async def generate_event(
        self,
        camera_id: str,
        event_type: str,
        severity: str,
        title: str,
        message: Optional[str] = None,
    ) -> dict:
        """
        Generate a custom event (for testing or manual alerts).
        
        Not all providers support this.
        """
        raise NotImplementedError("Event generation not supported by this provider")

    # ─── Health & Diagnostics ─────────────────────────────────────────────────

    @abstractmethod
    async def health_check(self) -> dict:
        """
        Get VMS system health status.
        
        Returns:
        - status: str - healthy/degraded/critical
        - total_cameras: int
        - cameras_online: int
        - cameras_offline: int
        - recording_active: int
        - recording_servers: dict - {status, count}
        - storage: dict - {total_tb, used_tb, percent}
        - incidents_active: int
        - events_unacked: int
        """
        ...
    
    async def get_storage_info(self) -> dict:
        """
        Get detailed storage information.
        
        Returns:
        - total_tb: float
        - used_tb: float
        - percent: float
        - volumes: list - Individual storage volumes
        """
        health = await self.health_check()
        return health.get("storage", {})

    async def get_server_info(self) -> dict:
        """
        Get reported server / API version information.

        Returns a dict with optional keys (provider-dependent):
        - server_version: str
        - api_version: str
        - product_name: str

        Default implementation returns the static ``provider_name`` only.
        Providers should override to expose actual remote version data.
        """
        return {"product_name": self.provider_name}

    # ─── Bookmarks ────────────────────────────────────────────────────────────

    async def search_bookmarks(
        self,
        hours: int = 24,
        camera_id: Optional[str] = None,
    ) -> list[dict]:
        """
        Search or list bookmarks within the given timeframe.
        Default implementation returns empty list.
        """
        return []

    async def create_bookmark(
        self,
        camera_id: str,
        header: str,
        description: str,
        time_begin: datetime,
        time_end: datetime,
        time_triggered: datetime,
        user: Optional[str] = None,
    ) -> dict:
        """Create a bookmark."""
        raise NotImplementedError("Bookmarks not supported by this provider")

    async def update_bookmark(
        self,
        bookmark_id: str,
        camera_id: str,
        header: str,
        description: str,
        time_begin: datetime,
        time_end: datetime,
        time_triggered: datetime,
    ) -> dict:
        """Update an existing bookmark."""
        raise NotImplementedError("Bookmarks not supported by this provider")

    async def delete_bookmark(self, bookmark_id: str) -> None:
        """Delete a bookmark."""
        raise NotImplementedError("Bookmarks not supported by this provider")


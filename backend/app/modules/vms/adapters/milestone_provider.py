"""
MilestoneProvider — Milestone XProtect VMS Integration (Placeholder).

This is a placeholder implementation for future Milestone XProtect integration.
Implements the VMSProvider interface with NotImplementedError for all methods.

When Milestone integration is needed:
1. Install Milestone SDK or use REST API
2. Implement each method according to Milestone API
3. Test with Milestone XProtect Corporate/Expert/Professional+

Configuration (future):
- MILESTONE_HOST: Milestone server hostname
- MILESTONE_USERNAME: API username
- MILESTONE_PASSWORD: API password
- MILESTONE_SECURE: Use HTTPS (default: true)
"""

import logging
from datetime import datetime
from typing import Optional

from .provider import VMSProvider

logger = logging.getLogger(__name__)


class MilestoneProvider(VMSProvider):
    """
    Milestone XProtect VMS integration provider.
    
    PLACEHOLDER - Not yet implemented.
    
    When implemented, will support:
    - XProtect Corporate
    - XProtect Expert
    - XProtect Professional+
    - XProtect Essential+
    
    Milestone APIs to integrate:
    - MIP SDK (Management Server)
    - SOAP/REST APIs for camera management
    - RTSP for live streaming
    - Playback API for recordings
    - Event Server API for events
    """
    
    provider_name = "milestone"
    
    def __init__(
        self,
        host: str,
        username: str,
        password: str,
        secure: bool = True,
        port: int = 443,
    ):
        """
        Initialize Milestone provider.
        
        Args:
            host: Milestone server hostname
            username: API username
            password: API password
            secure: Use HTTPS
            port: Server port
        """
        self.host = host
        self.username = username
        self.password = password
        self.secure = secure
        self.port = port
        self._connected = False
        
        logger.warning(
            "MilestoneProvider is a placeholder. "
            "Milestone integration not yet implemented."
        )
    
    async def connect(self) -> bool:
        """Connect to Milestone server."""
        raise NotImplementedError(
            "Milestone integration not yet implemented. "
            "Use I2VProvider for i2V VMS."
        )
    
    async def get_cameras(self) -> list[dict]:
        """Get all cameras from Milestone."""
        raise NotImplementedError("Milestone: get_cameras not implemented")

    async def get_cameras_with_details(self) -> list[dict]:
        """Get cameras with stream details from Milestone."""
        raise NotImplementedError("Milestone: get_cameras_with_details not implemented")
    
    async def get_camera(self, camera_id: str) -> dict | None:
        """Get single camera from Milestone."""
        raise NotImplementedError("Milestone: get_camera not implemented")
    
    async def get_camera_status(self, camera_id: str) -> dict:
        """Get camera status from Milestone."""
        raise NotImplementedError("Milestone: get_camera_status not implemented")
    
    async def get_live_stream(self, camera_id: str) -> dict:
        """Get live stream URL from Milestone."""
        raise NotImplementedError("Milestone: get_live_stream not implemented")
    
    async def get_recordings(
        self,
        camera_id: str,
        start: datetime,
        end: datetime,
    ) -> list[dict]:
        """Get recording segments from Milestone."""
        raise NotImplementedError("Milestone: get_recordings not implemented")
    
    async def ptz(self, camera_id: str, action: str, **kwargs) -> dict:
        """Execute PTZ command on Milestone."""
        raise NotImplementedError("Milestone: ptz not implemented")
    
    async def get_events(self, limit: int = 50) -> list[dict]:
        """Get events from Milestone."""
        raise NotImplementedError("Milestone: get_events not implemented")
    
    async def acknowledge_event(self, event_id: str, user_id: str) -> dict:
        """Acknowledge event on Milestone."""
        raise NotImplementedError("Milestone: acknowledge_event not implemented")
    
    async def health_check(self) -> dict:
        """Get Milestone system health."""
        raise NotImplementedError("Milestone: health_check not implemented")

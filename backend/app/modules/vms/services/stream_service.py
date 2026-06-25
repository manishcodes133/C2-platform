"""
Stream Service
==============
Orchestrates video streaming between i2V, MediaMTX, and frontend clients.

Responsibilities:
- Camera stream registration with MediaMTX
- WebRTC session management
- Stream health monitoring
- Auto-reconnection on failures

Flow:
1. Camera discovered from i2V → register RTSP with MediaMTX
2. Frontend requests stream → return WebRTC URL
3. Monitor stream health → reconnect if needed
"""

import logging
from datetime import datetime, timezone
from typing import Optional
from uuid import uuid4

from .mediamtx_manager import MediaMTXManager, get_mediamtx_manager
from ..adapters import get_vms_provider
from ..config import get_mediamtx_config

logger = logging.getLogger(__name__)


class StreamSession:
    """Active WebRTC streaming session."""
    
    def __init__(
        self,
        session_id: str,
        camera_id: str,
        path: str,
        webrtc_url: str,
    ):
        self.session_id = session_id
        self.camera_id = camera_id
        self.path = path
        self.webrtc_url = webrtc_url
        self.created_at = datetime.now(timezone.utc)
        self.last_active = self.created_at


class StreamService:
    """
    Video streaming orchestration service.
    
    Manages the pipeline:
    i2V RTSP → MediaMTX → WebRTC → Browser
    
    Usage:
        service = StreamService()
        
        # Register camera stream
        await service.register_camera("81", "rtsp://203.190.139.10:8801/81")
        
        # Get stream URL for frontend
        stream_info = await service.get_stream("81")
        # Returns: {"webrtc_url": "http://localhost:8889/camera_81", ...}
    """
    
    def __init__(self, mediamtx: Optional[MediaMTXManager] = None):
        """
        Initialize stream service.
        
        Args:
            mediamtx: Optional MediaMTXManager instance
        """
        self.mediamtx = mediamtx or get_mediamtx_manager()
        self.config = get_mediamtx_config()
        self._sessions: dict[str, StreamSession] = {}
        self._registered_cameras: set[str] = set()
    
    # ─── Camera Registration ──────────────────────────────────────────────────
    
    async def register_camera(
        self,
        camera_id: str,
        rtsp_url: str,
    ) -> bool:
        """
        Register a camera's RTSP stream with MediaMTX.
        
        Args:
            camera_id: Camera identifier
            rtsp_url: RTSP stream URL from i2V
            
        Returns:
            True if registration successful
        """
        if not self.config.enabled:
            logger.debug("MediaMTX disabled, skipping registration")
            return False
        
        path_name = self._camera_path(camera_id)
        
        success = await self.mediamtx.add_path(path_name, rtsp_url)
        
        if success:
            self._registered_cameras.add(camera_id)
            logger.info(f"Camera {camera_id} registered with MediaMTX: {path_name}")
        
        return success
    
    async def unregister_camera(self, camera_id: str) -> bool:
        """
        Unregister a camera from MediaMTX.
        
        Args:
            camera_id: Camera identifier
            
        Returns:
            True if unregistration successful
        """
        path_name = self._camera_path(camera_id)
        
        success = await self.mediamtx.remove_path(path_name)
        
        if success:
            self._registered_cameras.discard(camera_id)
            # Close any active sessions
            sessions_to_close = [
                sid for sid, s in self._sessions.items()
                if s.camera_id == camera_id
            ]
            for sid in sessions_to_close:
                del self._sessions[sid]
        
        return success
    
    async def sync_cameras(self) -> dict:
        """
        Sync all cameras from provider to MediaMTX.
        
        Fetches cameras from configured VMS provider and
        registers their streams with MediaMTX.
        
        Returns:
            Sync statistics
        """
        provider = get_vms_provider()
        
        try:
            cameras = await provider.get_cameras()
        except Exception as e:
            logger.error(f"Failed to get cameras for sync: {e}")
            return {"error": str(e)}
        
        stats = await self.mediamtx.register_cameras(cameras)
        
        # Update local tracking
        for camera in cameras:
            if camera.get("stream_url"):
                self._registered_cameras.add(camera["id"])
        
        return stats
    
    # ─── Stream Access ────────────────────────────────────────────────────────
    
    async def get_stream(self, camera_id: str) -> dict:
        """
        Get streaming URLs for a camera.
        
        If camera is not registered with MediaMTX, attempts to
        register it first.
        
        Args:
            camera_id: Camera identifier
            
        Returns:
            Dict with stream URLs and info
        """
        path_name = self._camera_path(camera_id)
        
        # Check if registered
        if camera_id not in self._registered_cameras:
            # Try to register
            await self._auto_register_camera(camera_id)
        
        # Build response
        return {
            "camera_id": camera_id,
            "path": path_name,
            "webrtc_url": self.mediamtx.get_webrtc_url(path_name),
            "whep_url": self.mediamtx.get_whep_url(path_name),
            "hls_url": self.mediamtx.get_hls_url(path_name),
            "protocol": "webrtc",
        }
    
    async def create_webrtc_session(self, camera_id: str) -> dict:
        """
        Create a new WebRTC viewing session.
        
        Args:
            camera_id: Camera identifier
            
        Returns:
            Session info including WHEP URL for negotiation
        """
        path_name = self._camera_path(camera_id)
        session_id = str(uuid4())
        
        # Ensure camera is registered
        if camera_id not in self._registered_cameras:
            print("AUTO REGISTERING", camera_id)
            await self._auto_register_camera(camera_id)

        print("REGISTERED =", self._registered_cameras)

        session = StreamSession(
            session_id=session_id,
            camera_id=camera_id,
            path=path_name,
            webrtc_url=self.mediamtx.get_webrtc_url(path_name),
        )
        
        self._sessions[session_id] = session

        print("@@@@@@@@@@@", path_name)
        
        return {
            "session_id": session_id,
            "camera_id": camera_id,
            "whep_url": self.mediamtx.get_whep_url(path_name),
            "webrtc_url": session.webrtc_url,
            "ice_servers": self._get_ice_servers(),
        }
    
    async def close_session(self, session_id: str) -> bool:
        """
        Close a WebRTC session.
        
        Args:
            session_id: Session identifier
            
        Returns:
            True if session was closed
        """
        if session_id in self._sessions:
            del self._sessions[session_id]
            return True
        return False
    
    # ─── Health Monitoring ────────────────────────────────────────────────────
    
    async def get_stream_health(self, camera_id: str) -> dict:
        """
        Get health status of a camera's stream.
        
        Args:
            camera_id: Camera identifier
            
        Returns:
            Health info including ready state, viewers, etc.
        """
        path_name = self._camera_path(camera_id)
        
        path_info = await self.mediamtx.get_path(path_name)
        
        if not path_info:
            return {
                "camera_id": camera_id,
                "status": "not_registered",
                "ready": False,
            }
        
        return {
            "camera_id": camera_id,
            "status": "ready" if path_info.ready else "connecting",
            "ready": path_info.ready,
            "viewers": path_info.readers,
            "bytes_received": path_info.bytes_received,
            "source": path_info.source,
        }
    
    async def get_all_stream_health(self) -> dict:
        """
        Get health status of all registered streams.
        
        Returns:
            Aggregated health info
        """
        mediamtx_health = await self.mediamtx.health_check()
        
        return {
            "mediamtx": mediamtx_health,
            "registered_cameras": len(self._registered_cameras),
            "active_sessions": len(self._sessions),
        }
    
    # ─── Private Methods ──────────────────────────────────────────────────────
    
    def _camera_path(self, camera_id: str) -> str:
        """Generate MediaMTX path name for a camera."""
        # Sanitize camera_id for path name
        safe_id = str(camera_id).replace("/", "_").replace("\\", "_")
        return f"camera_{safe_id}"
    
    async def _auto_register_camera(self, camera_id: str) -> bool:
        """
        Automatically register a camera that isn't in MediaMTX.
        
        Fetches camera info from provider and registers stream.
        """
        provider = get_vms_provider()
        
        try:
            cameras = await provider.get_cameras_with_details()

            if cameras:
                print(cameras[0])

            camera = next(
                (c for c in cameras if str(c.get("id")) == str(camera_id)),
                None
            )
            if not camera:
                logger.warning(f"Camera {camera_id} not found in provider")
                return False
            
            # stream_url = camera.get("stream_url")
            stream_url = camera.get("server_stream_1")
            # if not stream_url:
            #     # Try to get live stream URL
            #     stream_info = await provider.get_live_stream(camera_id)
            #     stream_url = stream_info.get("server_stream_1")

                # stream_url = camera.get("server_stream_1")
            
            if not stream_url:
                logger.warning(f"No stream URL for camera {camera_id}")
                return False
            
            return await self.register_camera(camera_id, stream_url)
            
        except Exception as e:
            logger.error(f"Failed to auto-register camera {camera_id}: {e}")
            return False
    
    def _get_ice_servers(self) -> list[dict]:
        """Get ICE servers configuration for WebRTC."""
        # Default STUN servers
        return [
            {"urls": "stun:stun.l.google.com:19302"},
            {"urls": "stun:stun1.l.google.com:19302"},
        ]


# Singleton instance
_stream_service: Optional[StreamService] = None


def get_stream_service() -> StreamService:
    """Get or create singleton StreamService instance."""
    global _stream_service
    if _stream_service is None:
        _stream_service = StreamService()
    return _stream_service

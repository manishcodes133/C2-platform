"""
MediaMTX Manager
================
Service for managing MediaMTX streaming server.
Handles RTSP to WebRTC transcoding for browser-based video playback.

MediaMTX is used to:
1. Accept RTSP streams from i2V cameras
2. Transcode to WebRTC for browser playback
3. Provide HLS fallback for older browsers

Architecture:
    i2V RTSP → MediaMTX → WebRTC → React Frontend

MediaMTX API:
    - GET /v3/paths/list - List all paths
    - GET /v3/paths/get/{name} - Get path details
    - POST /v3/config/paths/add/{name} - Add path
    - DELETE /v3/config/paths/delete/{name} - Remove path
"""

import logging
import os
from typing import Any, Optional
from dataclasses import dataclass

import httpx

from ..config import MediaMTXConfig, get_mediamtx_config

logger = logging.getLogger(__name__)


@dataclass
class StreamPath:
    """MediaMTX stream path info."""
    name: str
    source: str
    ready: bool = False
    readers: int = 0
    bytes_received: int = 0


class MediaMTXError(Exception):
    """MediaMTX operation error."""
    pass


class MediaMTXManager:
    """
    MediaMTX streaming server manager.
    
    Provides:
    - Path registration (RTSP sources)
    - Path removal
    - Stream health monitoring
    - WebRTC URL generation
    
    Usage:
        manager = MediaMTXManager()
        await manager.add_path("camera_81", "rtsp://203.190.139.10:8801/81")
        url = manager.get_webrtc_url("camera_81")
    """
    
    def __init__(self, config: Optional[MediaMTXConfig] = None):
        """
        Initialize MediaMTX manager.
        
        Args:
            config: Optional MediaMTXConfig. Uses global config if not provided.
        """
        self.config = config or get_mediamtx_config()
        self._client: Optional[httpx.AsyncClient] = None
    
    @property
    def enabled(self) -> bool:
        """Check if MediaMTX is enabled."""
        return self.config.enabled
    
    async def _get_client(self) -> httpx.AsyncClient:
        """Get or create HTTP client."""
        if self._client is None or self._client.is_closed:
            self._client = httpx.AsyncClient(
                base_url=self.config.api_url,
                auth=("c2-api", os.environ.get("MEDIAMTX_API_SECRET", "")),
                timeout=10.0,
            )
        return self._client
    
    async def close(self) -> None:
        """Close HTTP client."""
        if self._client and not self._client.is_closed:
            await self._client.aclose()
            self._client = None
    
    # ─── Path Management ──────────────────────────────────────────────────────
    # i=0
    async def add_path(
        self,
        name: str,
        source: str,
        source_on_demand: bool = True,
    ) -> bool:
        """
        Add a new stream path to MediaMTX.
        
        Args:
            name: Path name (e.g., "camera_81")
            source: RTSP source URL
            source_on_demand: Start source only when readers connect
            
        Returns:
            True if path was added successfully
        """
        if not self.enabled:
            logger.warning("MediaMTX is disabled, skipping path add")
            return False
        
        # i=0
        
        try:
            client = await self._get_client()

            source = source.replace("rtsptcp://", "rtsp://")
            source = source.replace("rtspstcp://", "rtsp://")
            
            path_config = {
                "source": source,
                "sourceProtocol": "tcp",
                # "sourceOnDemand": source_on_demand,
                "sourceOnDemand": True,
            }
            
            # Add authentication if configured
            if self.config.read_user:
                path_config["readUser"] = self.config.read_user
                path_config["readPass"] = self.config.read_pass

            logger.info("Registering MediaMTX path: name=%s", name)

            response = await client.post(
                f"/v3/config/paths/add/{name}",
                json=path_config,
            )
            
            
            if response.status_code in (200, 201):
                logger.info("MediaMTX path added: %s", name)
                return True
            elif response.status_code == 400 and "already exists" in response.text.lower():
                # Path already exists, try to update
                logger.debug(f"MediaMTX path already exists: {name}")
                return await self.update_path(name, source)
            else:
                logger.error(f"Failed to add MediaMTX path: {response.status_code} - {response.text}")
                return False
                
        except httpx.ConnectError as e:
            logger.error(f"MediaMTX connection error: {e}")
            return False
        except Exception as e:
            logger.error(f"MediaMTX add_path error: {e}")
            return False
    
    async def update_path(self, name: str, source: str) -> bool:
        """
        Update an existing stream path.
        
        Args:
            name: Path name
            source: New RTSP source URL
            
        Returns:
            True if updated successfully
        """
        if not self.enabled:
            return False
        
        try:
            client = await self._get_client()
            
            path_config = {
                "source": source,
            }
            
            response = await client.patch(
                f"/v3/config/paths/patch/{name}",
                json=path_config,
            )
            
            if response.status_code == 200:
                logger.info(f"MediaMTX path updated: {name}")
                return True
            else:
                logger.error(f"Failed to update MediaMTX path: {response.status_code}")
                return False
                
        except Exception as e:
            logger.error(f"MediaMTX update_path error: {e}")
            return False
    
    async def remove_path(self, name: str) -> bool:
        """
        Remove a stream path from MediaMTX.
        
        Args:
            name: Path name to remove
            
        Returns:
            True if removed successfully
        """
        if not self.enabled:
            return False
        
        try:
            client = await self._get_client()
            
            # MediaMTX v1.19+ uses POST for delete
            response = await client.post(f"/v3/config/paths/delete/{name}")
            
            if response.status_code in (200, 404):
                logger.info(f"MediaMTX path removed: {name}")
                return True
            else:
                logger.error(f"Failed to remove MediaMTX path: {response.status_code}")
                return False
                
        except Exception as e:
            logger.error(f"MediaMTX remove_path error: {e}")
            return False
    
    async def list_paths(self) -> list[StreamPath]:
        """
        List all configured stream paths.
        
        Returns:
            List of StreamPath objects
        """
        if not self.enabled:
            return []
        
        try:
            client = await self._get_client()
            
            response = await client.get("/v3/paths/list")

        #     logger.info(
        #     f"REGISTERING PATH={name} SOURCE={source}"
        # )
            
            if response.status_code != 200:
                logger.error(f"Failed to list MediaMTX paths: {response.status_code}")
                return []
            
            data = response.json()
            paths = []
            
            for item in data.get("items", []):
                paths.append(StreamPath(
                    name=item.get("name", ""),
                    source=item.get("source", ""),
                    ready=item.get("ready", False),
                    readers=item.get("readers", 0),
                    bytes_received=item.get("bytesReceived", 0),
                ))
            
            return paths
            
        except Exception as e:
            logger.error(f"MediaMTX list_paths error: {e}")
            return []
    
    async def get_path(self, name: str) -> Optional[StreamPath]:
        """
        Get details of a specific path.
        
        Args:
            name: Path name
            
        Returns:
            StreamPath or None if not found
        """
        if not self.enabled:
            return None
        
        try:
            client = await self._get_client()
            
            response = await client.get(f"/v3/paths/get/{name}")
            
            if response.status_code == 404:
                return None
            
            if response.status_code != 200:
                logger.error(f"Failed to get MediaMTX path: {response.status_code}")
                return None
            
            item = response.json()
            return StreamPath(
                name=item.get("name", name),
                source=item.get("source", ""),
                ready=item.get("ready", False),
                readers=item.get("readers", 0),
                bytes_received=item.get("bytesReceived", 0),
            )
            
        except Exception as e:
            logger.error(f"MediaMTX get_path error: {e}")
            return None
    
    # ─── Stream URLs ──────────────────────────────────────────────────────────
    
    def get_webrtc_url(self, path: str) -> str:
        """
        Get WebRTC stream URL for a path.
        
        Args:
            path: MediaMTX path name
            
        Returns:
            WebRTC stream URL
        """
        return f"{self.config.webrtc_url}/{path}"
    
    def get_hls_url(self, path: str) -> str:
        """
        Get HLS stream URL for a path (fallback).
        
        Args:
            path: MediaMTX path name
            
        Returns:
            HLS playlist URL
        """
        return f"{self.config.hls_url}/{path}/index.m3u8"
    
    def get_whep_url(self, path: str) -> str:
        """
        Get WHEP (WebRTC) endpoint URL for a path.
        
        Args:
            path: MediaMTX path name
            
        Returns:
            WHEP endpoint URL for WebRTC negotiation
        """
        return f"{self.config.webrtc_url}/{path}/whep"
    
    # ─── Health ───────────────────────────────────────────────────────────────
    
    async def health_check(self) -> dict:
        """
        Check MediaMTX server health.
        
        Returns:
            Health status dict
        """
        if not self.enabled:
            return {
                "status": "disabled",
                "enabled": False,
            }
        
        try:
            client = await self._get_client()
            
            response = await client.get("/v3/paths/list")
            
            if response.status_code == 200:
                data = response.json()
                paths = data.get("items", [])
                
                return {
                    "status": "healthy",
                    "enabled": True,
                    "api_url": self.config.api_url,
                    "webrtc_url": self.config.webrtc_url,
                    "total_paths": len(paths),
                    "ready_paths": sum(1 for p in paths if p.get("ready")),
                    "total_readers": sum(p.get("readers", 0) for p in paths),
                }
            else:
                return {
                    "status": "error",
                    "enabled": True,
                    "error": f"API returned {response.status_code}",
                }
                
        except httpx.ConnectError:
            return {
                "status": "unreachable",
                "enabled": True,
                "error": "Cannot connect to MediaMTX",
            }
        except Exception as e:
            return {
                "status": "error",
                "enabled": True,
                "error": str(e),
            }
    
    # ─── Batch Operations ─────────────────────────────────────────────────────
    
    async def register_cameras(self, cameras: list[dict]) -> dict:
        """
        Register multiple cameras with MediaMTX.

        For each camera, creates a path `camera_{id}` with the RTSP source.
        Credentials are injected from camera metadata if available.

        Args:
            cameras: List of camera dicts from provider or database.

        Returns:
            Registration stats {registered, failed, skipped}
        """
        stats = {"registered": 0, "failed": 0, "skipped": 0}

        if not self.enabled or not self.config.auto_register:
            stats["skipped"] = len(cameras)
            return stats

        for camera in cameras:
            camera_id = camera.get("id") or camera.get("provider_camera_id")
            if not camera_id:
                stats["skipped"] += 1
                continue

            # Select best stream URL (priority order)
            stream_url = (
                camera.get("server_stream_1")
                or camera.get("ServerStream1")
                or camera.get("recording_stream_1")
                or camera.get("RecordingStream1")
                or camera.get("stream_url")
                or camera.get("camera_stream_1")
                or camera.get("CameraStream1")
            )

            if not stream_url:
                logger.warning("No stream URL for camera %s, skipping", camera_id)
                stats["skipped"] += 1
                continue

            # Normalize protocol prefix
            stream_url = stream_url.replace("rtsptcp://", "rtsp://")
            stream_url = stream_url.replace("rtspstcp://", "rtsp://")

            # Inject RTSP credentials: the i2V RTSP proxy at port 554 requires
            # admin:admin for all cameras (confirmed by user via VLC testing).
            # if "://" in stream_url and "@" not in stream_url:
            #     stream_url = stream_url.replace("://", "://admin:admin@", 1)

            path_name = f"camera_{camera_id}"

            print(
                f"Registering MediaMTX path: path={path_name} ,,, stream_url={stream_url}"
                # stream_url.split("@")[-1] if "@" in stream_url else stream_url,
            )

            success = await self.add_path(path_name, stream_url)

            if success:
                stats["registered"] += 1
            else:
                stats["failed"] += 1

        logger.info(
            "MediaMTX registration complete: registered=%d failed=%d skipped=%d",
            stats["registered"], stats["failed"], stats["skipped"],
        )
        return stats

    async def unregister_cameras(self, camera_ids: list[str]) -> int:
        """
        Unregister cameras from MediaMTX.
        
        Args:
            camera_ids: List of camera IDs to remove
            
        Returns:
            Number of paths removed
        """
        removed = 0
        
        for camera_id in camera_ids:
            path_name = f"camera_{camera_id}"
            if await self.remove_path(path_name):
                removed += 1
        
        return removed


# Singleton instance
_mediamtx_manager: Optional[MediaMTXManager] = None


def get_mediamtx_manager() -> MediaMTXManager:
    """Get or create singleton MediaMTX manager instance."""
    global _mediamtx_manager
    if _mediamtx_manager is None:
        _mediamtx_manager = MediaMTXManager()
    return _mediamtx_manager


async def close_mediamtx_manager() -> None:
    """Close the singleton MediaMTX manager."""
    global _mediamtx_manager
    if _mediamtx_manager:
        await _mediamtx_manager.close()
        _mediamtx_manager = None

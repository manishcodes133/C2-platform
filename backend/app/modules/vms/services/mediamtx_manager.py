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


def sanitize_stream_url(url: Optional[str]) -> str:
    """Mask credentials in RTSP/HTTP URL for safe logging."""
    if not url:
        return ""
    import re
    if ":" in url and "@" in url:
        return re.sub(r":([^:@/]+)@", r":***@", url)
    elif "@" in url:
        return re.sub(r"://([^@/]+)@", r"://***@", url)
    return url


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
        from app.modules.vms.media_credentials import media_api_secret
        if self._client is None or self._client.is_closed:
            # Same source as the credential sent below (supports MEDIAMTX_API_SECRET_FILE).
            secret = media_api_secret()
            if len(secret) < 32:
                # media-authorize rejects short secrets, so every API call would return 401.
                logger.error(
                    "MEDIAMTX_API_SECRET is missing or shorter than 32 characters; "
                    "MediaMTX API calls will be rejected"
                )
            self._client = httpx.AsyncClient(
                base_url=self.config.api_url,
                auth=("c2-api", secret),
                timeout=10.0,
            )
        return self._client

    def _log_auth_failure(self, operation: str, response: httpx.Response) -> bool:
        """Log a MediaMTX API 401 with a safe hint. Returns True if it was an auth failure."""
        if response.status_code != 401:
            return False
        logger.error(
            "MediaMTX API rejected credentials during %s (401). MediaMTX delegates API auth to "
            "its authHTTPAddress (/api/vms/media-authorize): check that MediaMTX can reach the "
            "backend and that MEDIAMTX_API_SECRET is set for the backend process",
            operation,
        )
        return True
    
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
            
            logger.info("MediaMTX add_path response: name=%s status_code=%s", name, response.status_code)
            if response.status_code in (200, 201):
                logger.info("MediaMTX path added: %s", name)
                return True
            elif response.status_code == 400 and "already exists" in response.text.lower():
                # Path already exists, try to update
                logger.debug("MediaMTX path already exists, updating: %s", name)
                return await self.update_path(name, source)
            else:
                self._log_auth_failure(f"add_path {name}", response)
                logger.error("Failed to add MediaMTX path: %s - %s", response.status_code, sanitize_stream_url(response.text))
                return False
                
        except httpx.ConnectError as e:
            logger.error("MediaMTX connection error: %s", e)
            return False
        except Exception as e:
            logger.exception("MediaMTX add_path error for path %s: %s", name, e)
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
            
            logger.info("Updating MediaMTX path: name=%s source=%s", name, sanitize_stream_url(source))
            response = await client.patch(
                f"/v3/config/paths/patch/{name}",
                json=path_config,
            )
            
            logger.info("MediaMTX update_path response: name=%s status_code=%s", name, response.status_code)
            if response.status_code == 200:
                logger.info("MediaMTX path updated successfully: %s", name)
                return True
            else:
                self._log_auth_failure(f"update_path {name}", response)
                logger.error("Failed to update MediaMTX path: %s - %s", response.status_code, response.text)
                return False
                
        except Exception as e:
            logger.exception("MediaMTX update_path error for path %s: %s", name, e)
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
                self._log_auth_failure(f"remove_path {name}", response)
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
                self._log_auth_failure("list_paths", response)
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
    
    # ─── Path configuration (non-destructive helpers) ─────────────────────────
    # Used by native-camera registration and restore. Unlike add_path, these
    # never patch an existing path, so a working source is never overwritten.

    async def add_path_if_absent(self, name: str, source: str) -> str:
        """
        Add a path only if it does not exist yet.

        Returns "added", "exists" (left untouched - no patch) or "failed".
        """
        if not self.enabled:
            return "failed"
        path_config = {
            "source": source,
            "sourceProtocol": "tcp",
            "sourceOnDemand": True,
        }
        if self.config.read_user:
            path_config["readUser"] = self.config.read_user
            path_config["readPass"] = self.config.read_pass
        try:
            client = await self._get_client()
            response = await client.post(f"/v3/config/paths/add/{name}", json=path_config)
        except Exception as exc:  # noqa: BLE001 - reported as "failed"
            logger.error("MediaMTX add_path_if_absent error for path %s: %s", name, type(exc).__name__)
            return "failed"
        if response.status_code in (200, 201):
            logger.info("MediaMTX path added: %s", name)
            return "added"
        if response.status_code == 400 and "already exists" in response.text.lower():
            return "exists"
        self._log_auth_failure(f"add_path_if_absent {name}", response)
        logger.error("Failed to add MediaMTX path %s: status=%s", name, response.status_code)
        return "failed"

    async def get_path_config(self, name: str) -> Optional[dict]:
        """
        Configured path (GET /v3/config/paths/get). None if absent.

        Raises MediaMTXError when MediaMTX cannot answer, so callers can tell
        "absent" from "unknown" and avoid acting on an unknown state.
        """
        if not self.enabled:
            raise MediaMTXError("MediaMTX is disabled")
        try:
            client = await self._get_client()
            response = await client.get(f"/v3/config/paths/get/{name}")
        except Exception as exc:  # noqa: BLE001
            raise MediaMTXError(f"MediaMTX unreachable: {type(exc).__name__}") from None
        if response.status_code == 404:
            return None
        if response.status_code != 200:
            self._log_auth_failure(f"get_path_config {name}", response)
            raise MediaMTXError(f"MediaMTX returned {response.status_code}")
        return response.json()

    async def list_path_configs(self) -> dict[str, Optional[str]]:
        """
        Configured paths as {name: source} (GET /v3/config/paths/list, all pages).

        Sources may contain credentials: callers must never log them. Raises
        MediaMTXError when the list cannot be read (never returns a partial or
        empty result on failure).
        """
        if not self.enabled:
            raise MediaMTXError("MediaMTX is disabled")
        configs: dict[str, Optional[str]] = {}
        page = 0
        try:
            client = await self._get_client()
            while True:
                response = await client.get(
                    "/v3/config/paths/list", params={"page": page, "itemsPerPage": 100}
                )
                if response.status_code != 200:
                    self._log_auth_failure("list_path_configs", response)
                    raise MediaMTXError(f"MediaMTX returned {response.status_code}")
                body = response.json()
                for item in body.get("items", []):
                    name = item.get("name")
                    if name:
                        source = item.get("source")
                        configs[name] = source if isinstance(source, str) else None
                page += 1
                if page >= int(body.get("pageCount", 1) or 1):
                    break
        except MediaMTXError:
            raise
        except Exception as exc:  # noqa: BLE001
            raise MediaMTXError(f"MediaMTX unreachable: {type(exc).__name__}") from None
        return configs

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

            # Determine provider scope (i2V proxy vs Milestone / other providers)
            provider = (camera.get("provider") or camera.get("vms_provider") or "").lower()
            is_i2v = (provider == "i2v") if provider else True

            if is_i2v:
                # i2V RTSP proxy requires admin:admin for all cameras.
                if "://" in stream_url:
                    if "@" in stream_url:
                        import re
                        stream_url = re.sub(r"://[^@]+@", "://admin:admin@", stream_url, count=1)
                    else:
                        stream_url = stream_url.replace("://", "://admin:admin@", 1)
            else:
                # For non-i2V providers (e.g. Milestone), preserve existing credentials or inject config credentials if absent
                if "://" in stream_url and "@" not in stream_url:
                    user = camera.get("resource_username") or camera.get("username")
                    pwd = camera.get("resource_password") or camera.get("password")
                    if user and pwd:
                        auth_str = f"{user}:{pwd}"
                        stream_url = stream_url.replace("://", f"://{auth_str}@", 1)
                    elif user:
                        auth_str = f"{user}"
                        stream_url = stream_url.replace("://", f"://{auth_str}@", 1)

            path_name = f"camera_{camera_id}"
            print(f"Registering MediaMTX path: path={path_name} ,,, stream_url={sanitize_stream_url(stream_url)}")

            logger.info(
                "MediaMTX registration attempt: camera_id=%s path=%s source=%s (provider=%s)",
                camera_id, path_name, sanitize_stream_url(stream_url), provider or "i2v",
            )

            try:
                success = await self.add_path(path_name, stream_url)
            except Exception as exc:
                logger.exception("MediaMTX registration exception for camera_id=%s path=%s: %s", camera_id, path_name, exc)
                success = False

            if success:
                stats["registered"] += 1
                logger.info("MediaMTX registration result: camera_id=%s path=%s success=True", camera_id, path_name)
            else:
                stats["failed"] += 1
                logger.warning("MediaMTX registration result: camera_id=%s path=%s success=False", camera_id, path_name)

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

    async def reconcile_paths(self, active_path_names: set[str]) -> dict:
        """
        Remove any existing MediaMTX camera paths that are not in the active set.
        
        Args:
            active_path_names: Set of path names that should exist (e.g., {"camera_<id1>", ...})
            
        Returns:
            Dict of { "existing": int, "kept": int, "removed": int }
        """
        if not self.enabled:
            return {"existing": 0, "kept": 0, "removed": 0}

        existing_paths = await self.list_paths()
        existing_camera_paths = [
            p.name for p in existing_paths
            if p.name.startswith("camera_")
        ]

        removed = 0
        kept = 0
        for path_name in existing_camera_paths:
            if path_name not in active_path_names:
                if await self.remove_path(path_name):
                    removed += 1
            else:
                kept += 1

        return {
            "existing": len(existing_camera_paths),
            "kept": kept,
            "removed": removed,
        }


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

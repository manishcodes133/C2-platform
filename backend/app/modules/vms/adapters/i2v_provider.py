"""
I2VProvider — i2V VMS Integration Provider.

Full implementation of the VMSProvider interface for i2V VMS REST API.

i2V Server Configuration:
- HTTP API Port: 8800
- HTTPS API Port: 9090
- RTSP Port: 8801

API Base Path: /RestService/server/

Supported APIs:
- Camera Discovery: GetAllCameras, GetAllCameraBasicInfo
- Camera Grouping: GetAllCamerasManagementServerWise, GetAllCamerasRecordingServerWise
- Status: GetStatusofAllDevices, IsDeviceConnected
- Snapshots: GetSnapshot, GetSnapshotbase64format, GetRecordingSnapshotByTime
- PTZ: PtzUp/Down/Left/Right, PtzUpLeft/UpRight/DownLeft/DownRight, PtzStop
- PTZ: PtzZoomIn/ZoomOut/ZoomStop, FetchPreset, GoToPreset, GetPtzStatus
- Streaming: LiveUrl (types 0-7)
- Playback: EventPlaybackUrl
- Export: GetExportVideoUrl, GetExportVideoStatus, CancelVideoExport
- Events: GenerateEvent
"""

import base64
import logging
from datetime import datetime, timezone
from typing import Any, Optional

from .provider import VMSProvider
from .i2v_client import I2VClient, I2VClientError
from ..config import I2VProviderConfig

logger = logging.getLogger(__name__)


def _fix_recording_port(url: str) -> str:
    """Return the i2V recording server URL as-is.

    The i2V recording server runs directly on port 8732.
    """
    return url


class I2VProvider(VMSProvider):
    """
    i2V VMS integration provider.
    
    Implements full i2V REST API integration for:
    - Camera discovery and management
    - Live streaming (RTSP URLs)
    - PTZ control (all 12 movements + presets)
    - Playback and recording
    - Snapshots
    - Event generation
    
    The provider maps i2V data structures to the generic VMS format
    used by the rest of the application.
    """
    
    provider_name = "i2v"
    
    # i2V API endpoints
    API_BASE = "/RestService/server"
    
    # LiveUrl type constants
    LIVE_RTSP_TCP = 0
    LIVE_RTSP = 1
    LIVE_DIRECT_CAMERA = 2
    RECORDING_RTSP_TCP = 3
    RECORDING_RTSP = 4
    RECORDING_DIRECT_CAMERA = 5
    RECORDING_HTTP = 6
    LIVE_HTTP = 7

    def __init__(self, config: I2VProviderConfig):
        """Initialize I2V provider with an explicit configuration."""
        if config is None:
            raise ValueError("I2VProvider requires an I2VProviderConfig")
        self.config = config
        self._client: Optional[I2VClient] = None
        logger.info("I2VProvider initialized: %s", self.config.base_url)
    
    @property
    def client(self) -> I2VClient:
        """Get i2V HTTP client."""
        if self._client is None:
            self._client = I2VClient(self.config)
        return self._client
    
    async def close(self) -> None:
        """Close HTTP client."""
        if self._client:
            await self._client.close()
            self._client = None
    
    # ─── Camera Management ────────────────────────────────────────────────────
    
    async def get_cameras(self) -> list[dict]:
        """
        Get all cameras from i2V.
        
        Calls: GET /RestService/server/GetAllCameras
        
        Returns list of cameras mapped to generic format.
        """
        try:
            data = await self.client.get(f"{self.API_BASE}/GetAllCameras")
            
            if not isinstance(data, list):
                logger.warning(f"Unexpected response type from GetAllCameras: {type(data)}")
                return []
            
            cameras = []
            for item in data:
                cameras.append(self._map_camera(item))
            
            logger.info(f"Retrieved {len(cameras)} cameras from i2V")
            return cameras
            
        except I2VClientError as e:
            logger.error(f"Failed to get cameras from i2V: {e}")
            return []
        

    async def get_cameras_with_details(self) -> list[dict]:
        """
        Discover cameras from i2V with detailed stream info.

        Uses fallback chain:
            1. GetAllCameraBasicInfo (preferred — includes stream URLs)
            2. GetAllCameras (fallback)
            3. GetAllCamerasRecordingServerWise (last resort)

        Returns cameras with stream configuration. This is a pure provider
        call — no database access. The service layer is responsible for
        persistence.
        """
        # ── Primary: GetAllCameraBasicInfo ────────────────────────────────────
        try:
            coords_map = {}
            try:
                cameras_list = await self.client.get(f"{self.API_BASE}/GetAllCameras")
                if isinstance(cameras_list, list):
                    for c in cameras_list:
                        r_id = c.get("ResourceId") or c.get("Id")
                        if r_id is not None:
                            coords_map[str(r_id)] = {
                                "latitude": c.get("latitude") if c.get("latitude") is not None else c.get("Latitude"),
                                "longitude": c.get("longitude") if c.get("longitude") is not None else c.get("Longitude"),
                            }
            except Exception as e:
                logger.warning("Failed to fetch coordinates from GetAllCameras during detailed sync: %s", e)

            data = await self.client.get(f"{self.API_BASE}/GetAllCameraBasicInfo")
            if isinstance(data, list) and len(data) > 0:
                logger.info(
                    "Camera discovery via GetAllCameraBasicInfo: %d cameras",
                    len(data),
                )
                mapped_cameras = []
                for item in data:
                    r_id = str(item.get("ResourceId") or item.get("Id") or "")
                    if r_id in coords_map:
                        item["latitude"] = coords_map[r_id]["latitude"]
                        item["longitude"] = coords_map[r_id]["longitude"]
                    mapped_cameras.append(self._map_camera_detailed(item))
                return mapped_cameras
        except I2VClientError as exc:
            logger.warning("GetAllCameraBasicInfo failed, trying fallback: %s", exc)

        # ── Fallback 1: GetAllCameras ─────────────────────────────────────────
        try:
            data = await self.client.get(f"{self.API_BASE}/GetAllCameras")
            if isinstance(data, list) and len(data) > 0:
                logger.info(
                    "Camera discovery via GetAllCameras: %d cameras", len(data)
                )
                return [self._map_camera(item) for item in data]
        except I2VClientError as exc:
            logger.warning("GetAllCameras failed, trying last fallback: %s", exc)

        # ── Fallback 2: GetAllCamerasRecordingServerWise ──────────────────────
        try:
            data = await self.client.get(
                f"{self.API_BASE}/GetAllCamerasRecordingServerWise"
            )
            if isinstance(data, list):
                cameras: list[dict] = []
                for server in data:
                    for cam in server.get("Cameras", []):
                        cameras.append(self._map_camera(cam))
                if cameras:
                    logger.info(
                        "Camera discovery via RecordingServerWise: %d cameras",
                        len(cameras),
                    )
                    return cameras
        except I2VClientError as exc:
            logger.error("All camera discovery endpoints failed: %s", exc)

        return []

    
    async def get_camera(self, camera_id: str) -> Optional[dict]:
        """Get single camera by ResourceId."""
        cameras = await self.get_cameras()
        return next((c for c in cameras if c["id"] == camera_id), None)
    
    async def get_camera_status(self, camera_id: str) -> dict:
        """
        Get real-time status of a camera.
        
        Calls: GET /RestService/server/IsDeviceConnected
        """
        try:
            params = {"ResourceId": camera_id}
            data = await self.client.get(
                f"{self.API_BASE}/IsDeviceConnected",
                params=params,
            )
            
            # Parse response - i2V returns boolean or status object
            is_connected = data if isinstance(data, bool) else data.get("IsConnected", False)
            
            return {
                "camera_id": camera_id,
                "status": "online" if is_connected else "offline",
                "is_recording": True,  # Assume recording if connected
                "is_connected": is_connected,
                "last_seen": datetime.now(timezone.utc).isoformat() if is_connected else None,
            }
            
        except I2VClientError as e:
            logger.error(f"Failed to get status for camera {camera_id}: {e}")
            return {
                "camera_id": camera_id,
                "status": "unknown",
                "is_recording": False,
                "is_connected": False,
            }
    
    async def get_all_status(self) -> list[dict]:
        """
        Get status of all cameras.
        
        Calls: GET /RestService/server/GetStatusofAllDevices
        """
        try:
            data = await self.client.get(f"{self.API_BASE}/GetStatusofAllDevices")
            
            if not isinstance(data, list):
                return []
            
            statuses = []
            for item in data:
                statuses.append({
                    "camera_id": str(item.get("ResourceId", item.get("DeviceId"))),
                    "status": "online" if item.get("IsConnected", item.get("Status") == "Online") else "offline",
                    "is_recording": item.get("IsRecording", True),
                    "is_connected": item.get("IsConnected", False),
                })
            
            return statuses
            
        except I2VClientError as e:
            logger.error(f"Failed to get all camera statuses: {e}")
            return []
    
    # ─── Camera Hierarchy ─────────────────────────────────────────────────────
    
    async def get_cameras_by_management_server(self) -> dict:
        """
        Get cameras grouped by management server.
        
        Calls: GET /RestService/server/GetAllCamerasManagementServerWise
        
        Returns hierarchical structure:
        {
            "server_id": {
                "name": "...",
                "cameras": [...]
            }
        }
        """
        try:
            data = await self.client.get(f"{self.API_BASE}/GetAllCamerasManagementServerWise")
            return self._parse_hierarchy(data, "management")
        except I2VClientError as e:
            logger.error(f"Failed to get cameras by management server: {e}")
            return {}
    
    async def get_cameras_by_recording_server(self) -> dict:
        """
        Get cameras grouped by recording server.
        
        Calls: GET /RestService/server/GetAllCamerasRecordingServerWise
        """
        try:
            data = await self.client.get(f"{self.API_BASE}/GetAllCamerasRecordingServerWise")
            return self._parse_hierarchy(data, "recording")
        except I2VClientError as e:
            logger.error(f"Failed to get cameras by recording server: {e}")
            return {}
    
    # ─── Live Streaming ───────────────────────────────────────────────────────
    
    async def get_live_stream(self, camera_id: str, stream_type: int = 1) -> dict:
        """
        Get live stream URL for a camera.
        
        Calls: GET /RestService/server/LiveUrl
        
        Args:
            camera_id: i2V ResourceId
            stream_type: URL type (0=Live RTSP TCP, 1=Live RTSP, etc.)
            
        Returns:
            Stream info including RTSP URL
        """
        try:
            params = {
                "ResourceId": camera_id,
                "Type": stream_type,
            }
            data = await self.client.get(f"{self.API_BASE}/LiveUrl", params=params)
            
            # Response may be string URL or object
            stream_url = data if isinstance(data, str) else data.get("Url", data.get("LiveUrl"))

            if stream_url:
                stream_url = stream_url.replace("rtsptcp://", "rtsp://")

            logger.debug("i2V live URL resolved: camera=%s stream_type=%s", camera_id, stream_type)
            
            return {
                "camera_id": camera_id,
                "stream_url": stream_url,
                "protocol": "RTSP",
                "stream_type": stream_type,
                "expires_in": 3600,
            }
            
        except I2VClientError as e:
            logger.error(f"Failed to get live stream for camera {camera_id}: {e}")
            # Fallback to constructed RTSP URL
            return {
                "camera_id": camera_id,
                "stream_url": self.client.build_rtsp_url(camera_id),
                "protocol": "RTSP",
                "stream_type": stream_type,
                "error": str(e),
            }
    
    async def get_snapshot(self, camera_id: str) -> bytes:
        """
        Capture current frame as JPEG bytes.

        Calls: GET /RestService/server/GetSnapshotbase64format?cameraId={id}
        Fallback: GET /RestService/server/GetSnapshot?cameraId={id}
        """
        try:
            params = {"cameraId": camera_id}
            b64_str = ""
            try:
                data = await self.client.get(f"{self.API_BASE}/GetSnapshotbase64format", params=params)
                if isinstance(data, str):
                    b64_str = data
                elif isinstance(data, dict):
                    b64_str = data.get("Base64") or data.get("Image") or data.get("snapshot") or data.get("data") or ""
            except Exception as e:
                logger.warning("GetSnapshotbase64format failed for camera %s, attempting fallback: %s", camera_id, e)

            if b64_str:
                if "," in b64_str:
                    b64_str = b64_str.split(",", 1)[1]
                return base64.b64decode(b64_str.strip())

            # Fallback to GetSnapshot if available
            try:
                snap_res = await self.client.get(f"{self.API_BASE}/GetSnapshot", params=params)
                if isinstance(snap_res, str) and snap_res.startswith("http"):
                    return await self.client.get_raw(snap_res)
                elif isinstance(snap_res, dict) and snap_res.get("Url"):
                    return await self.client.get_raw(snap_res["Url"])
            except Exception as e:
                logger.warning("GetSnapshot fallback failed for camera %s: %s", camera_id, e)

            raise I2VClientError("Empty snapshot response from i2V")

        except I2VClientError:
            raise
        except Exception as e:
            logger.error("Failed to get snapshot for camera %s: %s", camera_id, e)
            raise I2VClientError(f"Snapshot failed: {e}") from e

    async def get_snapshot_base64(self, camera_id: str) -> str:
        """
        Capture current frame as base64-encoded string.

        Calls: GET /RestService/server/GetSnapshotbase64format?cameraId={id}
        """
        try:
            params = {"cameraId": camera_id}
            data = await self.client.get(f"{self.API_BASE}/GetSnapshotbase64format", params=params)

            b64_str = ""
            if isinstance(data, str):
                b64_str = data
            elif isinstance(data, dict):
                b64_str = data.get("Base64") or data.get("Image") or data.get("snapshot") or data.get("data") or ""

            if b64_str:
                if "," in b64_str:
                    b64_str = b64_str.split(",", 1)[1]
                return b64_str.strip()

            raw_bytes = await self.get_snapshot(camera_id)
            return base64.b64encode(raw_bytes).decode("ascii")

        except I2VClientError as e:
            logger.error("Failed to get base64 snapshot for camera %s: %s", camera_id, e)
            raise
    
    async def get_recording_snapshot(
        self,
        camera_id: str,
        timestamp: datetime,
    ) -> bytes:
        """
        Get snapshot from recording at specific time.
        
        Calls: GET /RestService/server/GetRecordingSnapshotByTime
        """
        try:
            params = {
                "ResourceId": camera_id,
                "Time": timestamp.isoformat(),
            }
            return await self.client.get_raw(
                f"{self.API_BASE}/GetRecordingSnapshotByTime",
                params=params,
            )
        except I2VClientError as e:
            logger.error(f"Failed to get recording snapshot: {e}")
            raise
    
    # ─── Playback & Recordings ────────────────────────────────────────────────
    
    async def get_recordings(
        self,
        camera_id: str,
        start: datetime,
        end: datetime,
    ) -> list[dict]:
        """
        Get recording segments for a time range.
        
        Note: i2V may not have a direct "list recordings" API.
        This implementation returns a single segment for the requested range.
        """
        # i2V typically provides playback URL directly, not segment list
        # Return synthetic segment for the requested range
        return [{
            "id": f"{camera_id}_{start.timestamp()}_{end.timestamp()}",
            "camera_id": camera_id,
            "start": start.isoformat(),
            "end": end.isoformat(),
            "has_motion": True,
        }]
    
    async def get_playback_url(
        self,
        camera_id: str,
        start: datetime,
        end: datetime,
    ) -> dict:
        """
        Get playback stream URL for a time range.

        Calls: GET /RestService/server/EventPlaybackUrl

        i2V expects:
            ?cameraId=73&eventDateTime=07/13/2026, 09:30:00 PM

        i2V returns:
            {
                "Duration_in_Minutes": 23.16,
                "GetEventPlaybackUrlResult": "http://.../.ts",
                "Seek_Time_InSeconds": 525,
                "SessionId": 79675
            }
        """
        try:
            # i2V EventPlaybackUrl expects: cameraId + eventDateTime
            # DateTime format: MM/DD/YYYY, HH:MM:SS AM/PM
            event_dt_str = start.strftime("%m/%d/%Y, %I:%M:%S %p")

            params = {
                "cameraId": camera_id,
                "eventDateTime": event_dt_str,
            }

            logger.info(
                "[PLAYBACK] Outgoing request: GET %s/EventPlaybackUrl | params=%s",
                self.API_BASE, params,
            )

            data = await self.client.get(
                f"{self.API_BASE}/EventPlaybackUrl", params=params
            )

            logger.info(
                "[PLAYBACK] Provider response JSON: %r", data
            )

            # ── Extract the playback URL from the i2V response ────────────────
            playback_url = ""

            if isinstance(data, str) and data.strip():
                playback_url = data.strip()
                logger.info("[PLAYBACK] Extracted URL (raw string): %s", playback_url)
            elif isinstance(data, dict):
                playback_url = (
                    data.get("GetEventPlaybackUrlResult")
                    or data.get("Url")
                    or data.get("PlaybackUrl")
                    or ""
                )
                logger.info(
                    "[PLAYBACK] Extracted GetEventPlaybackUrlResult: %s",
                    playback_url,
                )

            if not playback_url:
                logger.warning(
                    "[PLAYBACK] No playback URL in response. "
                    "Camera: %s, Start: %s, End: %s, Full response: %r",
                    camera_id, start.isoformat(), end.isoformat(), data,
                )
                return {"playback_url": ""}

            # Fix port: i2V returns 8732, actual recording server is 8734
            playback_url = _fix_recording_port(playback_url)

            # Build enriched result preserving session metadata
            result = {
                "playback_url": playback_url,
                "session_id": data.get("SessionId") if isinstance(data, dict) else None,
                "seek_time_seconds": data.get("Seek_Time_InSeconds") if isinstance(data, dict) else None,
                "duration_minutes": data.get("Duration_in_Minutes") if isinstance(data, dict) else None,
            }

            logger.info("[PLAYBACK] Returning from I2VProvider: %r", result)
            return result

        except I2VClientError as e:
            logger.error(
                "[PLAYBACK] I2VClientError for camera %s: %s", camera_id, e
            )
            return {"playback_url": ""}
        except Exception as e:
            logger.error(
                "[PLAYBACK] Unexpected error for camera %s: %s (%s)",
                camera_id, e, type(e).__name__, exc_info=True,
            )
            return {"playback_url": ""}
    
    async def export_recording(
        self,
        camera_id: str,
        start: datetime,
        end: datetime,
        format: str = "mp4",
    ) -> dict:
        """
        Start a recording export job.

        Calls: GET /RestService/server/GetExportVideoUrl

        Reuses the same camera_id (provider ResourceId) resolved by the
        service layer — identical to what playback uses.

        i2V expects Unix timestamps in SECONDS for startTime/EndTime.
        """
        start_epoch = int(start.timestamp())
        end_epoch = int(end.timestamp())

        params = {
            "cameraId": camera_id,
            "startTime": start_epoch,
            "EndTime": end_epoch,
            "fileFormat": format,
        }

        logger.info(
            "[EXPORT] Outgoing request: GET %s/GetExportVideoUrl | params=%s",
            self.API_BASE, params,
        )

        try:
            data = await self.client.get(
                f"{self.API_BASE}/GetExportVideoUrl", params=params
            )

            logger.info("[EXPORT] Provider response: %r", data)

            if not isinstance(data, dict):
                logger.error("[EXPORT] Unexpected response type: %s", type(data))
                return {
                    "id": f"export_{camera_id}_{start_epoch}",
                    "camera_id": camera_id,
                    "status": "failed",
                    "error": "Unexpected provider response format",
                }

            export_id = data.get("ExportId", data.get("JobId", f"export_{camera_id}_{start_epoch}"))
            export_url = data.get("ExportedVideoUrl") or data.get("Url") or ""
            if export_url:
                from urllib.parse import urlparse, urlunparse
                parsed = urlparse(export_url)
                if parsed.hostname in ("127.0.0.1", "localhost", "0.0.0.0") and self.config.host:
                    port_str = f":{parsed.port}" if parsed.port else ":8732"
                    export_url = urlunparse(parsed._replace(netloc=f"{self.config.host}{port_str}"))
                export_url = _fix_recording_port(export_url)

            is_success = data.get("IsSuccess", False)
            error_msg = data.get("ErrorMessage") or ""

            if not is_success or error_msg:
                logger.warning("[EXPORT] i2V rejected export: %s", error_msg)
                return {
                    "id": str(export_id),
                    "camera_id": camera_id,
                    "start": start.isoformat(),
                    "end": end.isoformat(),
                    "format": format,
                    "status": "failed",
                    "error": error_msg or "Export failed on i2V server",
                }

            result = {
                "id": str(export_id),
                "camera_id": camera_id,
                "start": start.isoformat(),
                "end": end.isoformat(),
                "format": format,
                "status": "completed" if (is_success and export_url) else "processing",
                "export_url": export_url or None,
                "progress_percent": "100" if is_success else "0",
            }

            if is_success and export_url:
                logger.info("[EXPORT] Export completed successfully: %s", export_url)
            else:
                logger.info("[EXPORT] Export queued/processing: IsSuccess=%s", is_success)

            return result

        except I2VClientError as e:
            logger.error("[EXPORT] I2VClientError for camera %s: %s", camera_id, e)
            return {
                "id": f"export_{camera_id}_{start_epoch}",
                "camera_id": camera_id,
                "status": "failed",
                "error": f"Provider export failed: {e}",
            }
        except Exception as e:
            logger.error(
                "[EXPORT] Unexpected error for camera %s: %s (%s)",
                camera_id, e, type(e).__name__, exc_info=True,
            )
            return {
                "id": f"export_{camera_id}_{start_epoch}",
                "camera_id": camera_id,
                "status": "failed",
                "error": "Export failed unexpectedly",
            }
    
    async def get_export_status(self, export_id: str) -> dict:
        """
        Get status of an export job.
        
        Calls: GET /RestService/server/GetExportVideoStatus
        """
        try:
            params = {"ExportId": export_id}
            data = await self.client.get(f"{self.API_BASE}/GetExportVideoStatus", params=params)
            
            return {
                "id": export_id,
                "status": data.get("Status", "unknown"),
                "progress_percent": data.get("Progress", 0),
                "export_url": data.get("Url"),
                "error": data.get("Error"),
            }
            
        except I2VClientError as e:
            logger.error(f"Failed to get export status: {e}")
            return {"id": export_id, "status": "unknown", "error": str(e)}
    
    async def cancel_export(self, export_id: str) -> bool:
        """
        Cancel an export job.
        
        Calls: POST /RestService/server/CancelVideoExport
        """
        try:
            await self.client.post(
                f"{self.API_BASE}/CancelVideoExport",
                params={"ExportId": export_id},
            )
            return True
        except I2VClientError as e:
            logger.error(f"Failed to cancel export: {e}")
            return False
    
    # ─── PTZ Control ──────────────────────────────────────────────────────────
    
    async def ptz(self, camera_id: str, action: str, **kwargs) -> dict:
        """
        Execute PTZ command.
        
        Supported actions:
        - up, down, left, right
        - up-left, up-right, down-left, down-right
        - stop
        - zoom-in, zoom-out, zoom-stop
        - home
        - preset (requires preset_id)
        """
        # Map action to i2V endpoint
        action_map = {
            "up": "PtzUp",
            "down": "PtzDown",
            "left": "PtzLeft",
            "right": "PtzRight",
            "up-left": "PtzUpLeft",
            "up-right": "PtzUpRight",
            "down-left": "PtzDownLeft",
            "down-right": "PtzDownRight",
            "stop": "PtzStop",
            "zoom-in": "PtzZoomIn",
            "zoom-out": "PtzZoomOut",
            "zoom-stop": "PtzZoomStop",
            "home": "GoToPreset",  # Home is typically preset 1
        }
        
        if action == "preset":
            return await self._ptz_goto_preset(camera_id, kwargs.get("preset_id", "1"))
        
        endpoint = action_map.get(action)
        if not endpoint:
            return {"error": f"Unknown PTZ action: {action}"}
        
        # Special case for home - go to preset 1
        if action == "home":
            return await self._ptz_goto_preset(camera_id, "1")
        
      
        
        return await self._ptz_command(camera_id, endpoint)
    
    # async def _ptz_command(self, camera_id: str, endpoint: str) -> dict:
    #     """Execute simple PTZ command."""
    #     try:
    #         params = {"cameraId": camera_id}
    #         await self.client.get(f"{self.API_BASE}/{endpoint}", params=params)
    #         print("&&&&&&&",f"{self.API_BASE}/{endpoint}")
    #         print("&&&&&&&111",params)
            
    #         return {
    #             "camera_id": camera_id,
    #             "action": endpoint,
    #             "status": "ok",
    #         }
            
    #     except I2VClientError as e:
    #         logger.error(f"PTZ command failed: {e}")
    #         return {
    #             "camera_id": camera_id,
    #             "action": endpoint,
    #             "status": "error",
    #             "error": str(e),
    #         }

    async def _ptz_command(self, camera_id: str, endpoint: str) -> dict:
        try:
            params = {"cameraId": camera_id}

            client = await self.client._get_client()   # if this returns AsyncClient

            request = client.build_request(
                "GET",
                f"{self.API_BASE}/{endpoint}",
                params=params,
            )

            # print("PTZ Request URL:", request.url)
            # print("Method:", request.method)

            response = await client.send(request)

            return {
                "camera_id": camera_id,
                "action": endpoint,
                "status": "ok",
            }

        except I2VClientError as e:
            logger.error(f"PTZ command failed: {e}")
            return {
                "camera_id": camera_id,
                "action": endpoint,
                "status": "error",
                "error": str(e),
            }

    
    async def _ptz_goto_preset(self, camera_id: str, preset_id: str) -> dict:
        """Go to PTZ preset.

        The preset_id is the full presetNameToken from FetchPreset
        (e.g. "1,Preset 1"). For home, we use "1,Preset 1" as default.
        """
        try:
            params = {
                "cameraId": camera_id,
                "presetNameToken": preset_id,
            }
            await self.client.get(f"{self.API_BASE}/GoToPreset", params=params)

            return {
                "camera_id": camera_id,
                "action": "preset",
                "preset_id": preset_id,
                "status": "ok",
            }

        except I2VClientError as e:
            logger.error("PTZ preset command failed for camera %s: %s", camera_id, e)
            return {"error": str(e)}
    
    async def ptz_get_presets(self, camera_id: str) -> list[dict]:
        """
        Get PTZ presets for a camera.

        Calls: GET /RestService/server/FetchPreset?cameraId={id}

        i2V returns a JSON array of strings in format "id,name":
            ["1,Preset 1", "2,Preset_1", "33,Auto-flip", ...]
        """
        try:
            params = {"cameraId": camera_id}
            data = await self.client.get(f"{self.API_BASE}/FetchPreset", params=params)

            if not isinstance(data, list):
                return []

            presets = []
            for item in data:
                if isinstance(item, str) and "," in item:
                    # Format: "id,name" e.g. "1,Preset 1"
                    parts = item.split(",", 1)
                    preset_id = parts[0].strip()
                    preset_name = parts[1].strip() if len(parts) > 1 else f"Preset {preset_id}"
                    presets.append({
                        "id": item,  # Full token needed for GoToPreset
                        "name": preset_name,
                        "is_home": preset_id == "1",
                    })
                elif isinstance(item, dict):
                    presets.append({
                        "id": str(item.get("PresetId", item.get("Id", ""))),
                        "name": item.get("PresetName", item.get("Name", "")),
                        "is_home": item.get("IsHome", False),
                    })

            return presets

        except I2VClientError as e:
            logger.error("Failed to get PTZ presets for camera %s: %s", camera_id, e)
            return []
    
    async def ptz_get_status(self, camera_id: str) -> dict:
        """
        Get current PTZ status/position.
        
        Calls: GET /RestService/server/GetPtzStatus?cameraId={id}
        """
        try:
            params = {"cameraId": camera_id}
            data = await self.client.get(f"{self.API_BASE}/GetPtzStatus", params=params)
            
            if isinstance(data, dict):
                return {
                    "camera_id": camera_id,
                    "pan": data.get("Pan"),
                    "tilt": data.get("Tilt"),
                    "zoom": data.get("Zoom"),
                    "is_moving": data.get("IsMoving", False),
                }
            
            # i2V may return a non-dict response for unsupported cameras
            return {
                "camera_id": camera_id,
                "pan": None,
                "tilt": None,
                "zoom": None,
                "is_moving": False,
            }
            
        except I2VClientError as e:
            logger.error("Failed to get PTZ status for camera %s: %s", camera_id, e)
            return {"camera_id": camera_id, "error": str(e)}
    
    async def ptz_save_preset(self, camera_id: str, preset_name: str) -> dict:
        """Save current PTZ position as a preset (if supported)."""
        # i2V may not support saving presets via API
        logger.warning("PTZ preset saving may not be supported by i2V API")
        return {"error": "PTZ preset saving not supported"}
    
    # ─── Events ───────────────────────────────────────────────────────────────
    
    async def get_events(self, limit: int = 50) -> list[dict]:
        """
        Get recent events.
        
        Note: i2V event retrieval may require polling or subscription.
        This implementation returns empty list - events should be
        fetched via separate event service.
        """
        # i2V doesn't have a simple "get events" API
        # Events are typically received via callback/subscription
        logger.debug("i2V get_events called - events should be fetched via event subscription")
        return []
    
    async def acknowledge_event(self, event_id: str, user_id: str) -> dict:
        """Acknowledge an event."""
        # Store acknowledgment locally - i2V may not have event ack API
        return {
            "id": event_id,
            "acknowledged": True,
            "by": user_id,
        }
    
    async def generate_event(
        self,
        camera_id: str,
        event_type: str,
        severity: str,
        title: str,
        message: Optional[str] = None,
    ) -> dict:
        """
        Generate a custom event.
        
        Calls: POST /RestService/server/GenerateEvent
        """
        try:
            data = {
                "EventName": event_type,
                "DeviceId": camera_id,
                "Snapshot": False,
                "UnixTime": int(datetime.now(timezone.utc).timestamp()),
            }
            
            if message:
                data["Properties"] = {"Message": message, "Title": title}
            
            result = await self.client.post(f"{self.API_BASE}/GenerateEvent", data=data)
            
            return {
                "id": result.get("EventId", f"event_{camera_id}_{datetime.now().timestamp()}"),
                "type": event_type,
                "title": title,
                "severity": severity,
                "camera_id": camera_id,
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "acknowledged": False,
            }
            
        except I2VClientError as e:
            logger.error(f"Failed to generate event: {e}")
            return {"error": str(e)}
    
    # ─── Health & Diagnostics ─────────────────────────────────────────────────

    async def get_server_info(self) -> dict:
        """
        Probe i2V for version metadata.

        i2V's REST API does not expose a stable version endpoint. We fall back
        to reporting the configured API base path so the UI can still surface
        actionable identification info.
        """
        return {
            "product_name": "i2V VMS",
            "api_version": (self.config.rest_base or "").lstrip("/") or None,
            "server_version": None,
        }

    async def health_check(self) -> dict:
        """Get i2V system health status."""
        try:
            # Get cameras and status to build health info
            cameras = await self.get_cameras()
            statuses = await self.get_all_status()
            
            status_map = {s["camera_id"]: s for s in statuses}
            
            online = sum(1 for c in cameras if status_map.get(c["id"], {}).get("is_connected", False))
            recording = sum(1 for c in cameras if status_map.get(c["id"], {}).get("is_recording", False))
            
            return {
                "status": "healthy" if online > 0 else "degraded",
                "provider": "i2v",
                "server_url": self.config.base_url,
                "total_cameras": len(cameras),
                "cameras_online": online,
                "cameras_offline": len(cameras) - online,
                "recording_active": recording,
                "recording_servers": {
                    "status": "online",
                    "count": 1,  # i2V typically has one recording server
                },
                "storage": {
                    "total_tb": 0,  # Not available from i2V API
                    "used_tb": 0,
                    "percent": 0,
                },
                "incidents_active": 0,
                "events_unacked": 0,
            }
            
        except I2VClientError as e:
            logger.error(f"i2V health check failed: {e}")
            return {
                "status": "error",
                "provider": "i2v",
                "error": str(e),
            }
    
    # ─── Mapping Helpers ──────────────────────────────────────────────────────
    
    def _map_camera(self, data: dict) -> dict:
        """
        Map i2V camera response to generic format.
        
        i2V fields:
        - ResourceId: Camera ID
        - ResourceName: Display name
        - IsPtz: PTZ capability
        - LiveViewUrl: RTSP URL
        """
        resource_id = str(data.get("ResourceId", data.get("Id", "")))
        
        # Parse RTSP URL if available
        live_url = data.get("LiveViewUrl", "")
        
        return {
            "id": resource_id,
            "name": data.get("ResourceName", data.get("Name", f"Camera {resource_id}")),
            "group_id": data.get("GroupId"),
            "group_name": data.get("GroupName"),
            "location": data.get("Location", ""),
            "status": "online" if data.get("IsConnected", True) else "offline",
            "recording": data.get("IsRecording", True),
            "stream_url": live_url or self.client.build_rtsp_url(resource_id),
            "resolution": data.get("Resolution"),
            "codec": data.get("Codec", "H.264"),
            "ptz_capable": data.get("IsPtz", False),
            "has_audio": data.get("HasAudio", False),
            "lat": data.get("latitude") if data.get("latitude") is not None else data.get("Latitude"),
            "lon": data.get("longitude") if data.get("longitude") is not None else data.get("Longitude"),
            "is_connected": data.get("IsConnected"),
            # Preserve original i2V data
            "i2v_data": data,
        }

    def _map_camera_detailed(self, data: dict) -> dict:
        """Map i2V GetAllCameraBasicInfo response to generic format with streams.

        Stream URL priority (stored during sync):
            1. ServerStream1 (proxied through i2V — most reliable)
            2. RecordingStream1 (recording server stream)
            3. CameraStream1 (direct camera stream — may be unreachable)
        """
        camera = self._map_camera(data)

        # Select the best stream URL
        stream_url = (
            data.get("ServerStream1")
            or data.get("RecordingStream1")
            or data.get("CameraStream1")
            or camera.get("stream_url", "")
        )
        camera["stream_url"] = stream_url

        # Attach detailed stream metadata for persistence
        camera.update({
            "camera_stream_1": data.get("CameraStream1"),
            "camera_stream_2": data.get("CameraStream2"),
            "server_stream_1": data.get("ServerStream1"),
            "server_stream_2": data.get("ServerStream2"),
            "recording_stream_1": data.get("RecordingStream1"),
            "resource_username": data.get("ResourceUsername"),
            "resource_password": data.get("ResourcePassword"),
            "camera_category_type": data.get("CameraCategoryType"),
        })
        return camera
    
    def _parse_hierarchy(self, data: Any, server_type: str) -> dict:
        """Parse hierarchical camera grouping from i2V."""
        if not data:
            return {}
        
        # Handle various response formats
        if isinstance(data, list):
            result = {}
            for item in data:
                server_id = str(item.get("ServerId", item.get("Id", "")))
                result[server_id] = {
                    "name": item.get("ServerName", item.get("Name", f"Server {server_id}")),
                    "type": server_type,
                    "cameras": [
                        self._map_camera(c)
                        for c in item.get("Cameras", [])
                    ],
                }
            return result
        
        return {}

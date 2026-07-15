"""
VMS API Router
==============
All VMS endpoints under ``/api/vms``.

Provider-agnostic by construction. Every endpoint follows the same flow:

    Router → VMSService (or VMSConfigurationService) → AdapterFactory → Provider

The router does no provider resolution, no DB access, no env reading, no
caching. It validates the request, delegates to a service, and returns the
response. To support a new VMS vendor, add a new adapter class and register
it with the factory; no router change is required.
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Optional
from uuid import UUID

# from backend.app.integrations.sms import service
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    Response,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.responses import StreamingResponse
import httpx
from sqlalchemy.ext.asyncio import AsyncSession
from datetime import datetime, timezone
from app.database import get_db

from ..adapters import VMSProviderError
from ..schemas import (
    IncidentCreate,
    IncidentUpdate,
    PTZCommand,
)
from ..schemas.configuration import (
    SUPPORTED_PROVIDERS,
    VMSConfigurationCreate,
    VMSConfigurationListResponse,
    VMSConfigurationResponse,
    VMSConfigurationUpdate,
    VMSConnectionTestResult,
    VMSProviderInfo,
)
from ..services import (
    CameraService,
    EventService,
    IncidentService,
    VMSConfigurationService,
    VMSService,
    get_mediamtx_manager,
    get_stream_service,
)
from ..services.event_service import event_broadcaster

from app.modules.vms.adapters import get_vms_provider

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/vms", tags=["vms"])




# ═════════════════════════════════════════════════════════════════════════════
# Dependency injection — the ONLY way to obtain a provider is via VMSService.
# ═════════════════════════════════════════════════════════════════════════════

def get_camera_service(db: AsyncSession = Depends(get_db)) -> CameraService:
    return CameraService(db)

def get_vms_service_dep(db: AsyncSession = Depends(get_db)) -> VMSService:
    return VMSService(db)


def get_config_service_dep(db: AsyncSession = Depends(get_db)) -> VMSConfigurationService:
    return VMSConfigurationService(db)


def get_camera_service_dep(db: AsyncSession = Depends(get_db)) -> CameraService:
    return CameraService(db)


def get_event_service_dep(db: AsyncSession = Depends(get_db)) -> EventService:
    return EventService(db)


def get_incident_service_dep(db: AsyncSession = Depends(get_db)) -> IncidentService:
    return IncidentService(db)


def _raise_provider_unavailable(exc: VMSProviderError) -> None:
    """Translate a provider error to a uniform 503 response."""
    raise HTTPException(
        status_code=503,
        detail={
            "error": "VMS provider not available",
            "message": str(exc),
            "hint": "Configure a VMS provider in Admin → Assets → VMS",
        },
    )


# ═════════════════════════════════════════════════════════════════════════════
# Cameras
# ═════════════════════════════════════════════════════════════════════════════


# @router.get("/cameras")
# async def list_cameras(
#     status: Optional[str] = Query(default=None),
#     service: VMSService = Depends(get_vms_service_dep),
# ):
#     """List cameras from the active VMS configuration."""
#     try:
#         cameras = await service.list_cameras_with_details()
#     except VMSProviderError as exc:
#         _raise_provider_unavailable(exc)
#     if status:
#         cameras = [c for c in cameras if c.get("is_connected") is True]
#     return cameras

import time
CAMERA_CACHE = []
CAMERA_CACHE_TIME = 0
CACHE_TTL = 30  # seconds

@router.get("/cameras")
async def list_cameras(
    status: Optional[str] = Query(default=None),
    db: AsyncSession = Depends(get_db),
):
    global CAMERA_CACHE, CAMERA_CACHE_TIME

    now = time.time()

    # Return cached data
    if CAMERA_CACHE and (now - CAMERA_CACHE_TIME) < CACHE_TTL:
        cameras = CAMERA_CACHE
    else:
        provider = get_vms_provider()

        cameras = await provider.get_cameras_with_details(db)

        CAMERA_CACHE = cameras
        CAMERA_CACHE_TIME = now

    if status:
        cameras = [
            c for c in cameras
            if c.get("is_connected") is True
        ]

    return cameras


@router.get("/cameras/{camera_id}")
async def get_camera(
    camera_id: str,
    service: VMSService = Depends(get_vms_service_dep),
):
    """Get a single camera by ID."""
    try:
        camera = await service.get_camera(camera_id)
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)
    if not camera:
        raise HTTPException(status_code=404, detail="Camera not found")
    return camera


@router.get("/cameras/{camera_id}/status")
async def get_camera_status(
    camera_id: str,
    service: VMSService = Depends(get_vms_service_dep),
):
    """Get real-time status of a camera."""
    try:
        return await service.get_camera_status(camera_id)
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)


# ═════════════════════════════════════════════════════════════════════════════
# Streaming
# ═════════════════════════════════════════════════════════════════════════════


@router.post("/cameras/{camera_id}/live")
async def get_live_stream(
    camera_id: str,
    service: VMSService = Depends(get_vms_service_dep),
):
    """Return a live stream descriptor for the camera."""
    try:
        return await service.get_live_stream(camera_id)
    except VMSProviderError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.get("/cameras/{camera_id}/stream")
async def get_stream_urls(camera_id: str):
    """All MediaMTX streaming URLs (WebRTC + HLS) for a camera."""
    stream_service = get_stream_service()
    return await stream_service.get_stream(camera_id)


@router.post("/cameras/{camera_id}/stream/webrtc")
async def create_webrtc_session(camera_id: str):
    """Create a WebRTC streaming session."""
    stream_service = get_stream_service()
    return await stream_service.create_webrtc_session(camera_id)


@router.get("/cameras/{camera_id}/stream/health")
async def get_stream_health(camera_id: str):
    """Per-camera MediaMTX stream health."""
    stream_service = get_stream_service()
    return await stream_service.get_stream_health(camera_id)


@router.get("/streams/health")
async def streams_health():
    """Aggregate MediaMTX streaming health."""
    stream_service = get_stream_service()
    return await stream_service.get_all_stream_health()


# ═════════════════════════════════════════════════════════════════════════════
# Snapshots
# ═════════════════════════════════════════════════════════════════════════════


@router.get("/cameras/{camera_id}/snapshot")
async def get_snapshot(
    camera_id: str,
    format: str = Query(default="url", pattern="^(url|base64|raw)$"),
    service: VMSService = Depends(get_vms_service_dep),
):
    """Capture a snapshot from the camera."""
    try:
        camera = await service.get_camera(camera_id)
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)
    if not camera:
        raise HTTPException(status_code=404, detail="Camera not found")

    now = datetime.now(timezone.utc)

    if format == "base64":
        try:
            base64_data = await service.get_snapshot_base64(camera_id)
        except Exception as exc:  # noqa: BLE001 - surfaced as 500
            logger.error("Snapshot base64 failed: %s", exc)
            raise HTTPException(status_code=500, detail=str(exc))
        return {
            "camera_id": camera_id,
            "captured_at": now.isoformat(),
            "format": "jpeg",
            "base64": base64_data,
        }

    if format == "raw":
        try:
            image_bytes = await service.get_snapshot(camera_id)
        except Exception as exc:  # noqa: BLE001
            logger.error("Snapshot raw failed: %s", exc)
            raise HTTPException(status_code=500, detail=str(exc))
        filename = f"snapshot_{camera_id}_{now.strftime('%Y%m%d%H%M%S')}.jpg"
        return Response(
            content=image_bytes,
            media_type="image/jpeg",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    return {
        "camera_id": camera_id,
        "snapshot_url": f"/api/vms/cameras/{camera_id}/snapshot?format=raw",
        "captured_at": now.isoformat(),
        "format": "jpeg",
    }


# ═════════════════════════════════════════════════════════════════════════════
# Recordings, playback, exports
# ═════════════════════════════════════════════════════════════════════════════


@router.get("/cameras/{camera_id}/recordings")
async def get_recordings(
    camera_id: str,
    start: Optional[str] = Query(default=None, description="ISO 8601 start time"),
    end: Optional[str] = Query(default=None, description="ISO 8601 end time"),
    service: VMSService = Depends(get_vms_service_dep),
):
    """Recording segments for a camera in a time range (default: last 12h)."""
    now = datetime.now(timezone.utc)
    start_dt = datetime.fromisoformat(start) if start else now - timedelta(hours=12)
    end_dt = datetime.fromisoformat(end) if end else now
    try:
        return await service.get_recordings(camera_id, start_dt, end_dt)
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)


@router.post("/cameras/{camera_id}/playback")
async def get_playback_url(
    camera_id: str,
    start: str = Query(..., description="ISO 8601 start time"),
    end: str = Query(..., description="ISO 8601 end time"),
    service: VMSService = Depends(get_vms_service_dep),
):
    """Playback URL for a time range."""
    try:
        start_dt = datetime.fromisoformat(start)
        end_dt = datetime.fromisoformat(end)
        
        logger.info(
            "[PLAYBACK][Router] Incoming request: camera=%s, start=%s, end=%s",
            camera_id, start, end,
        )
        
        result = await service.get_playback_url(camera_id, start_dt, end_dt)
        
        logger.info("[PLAYBACK][Router] Service returned: %r", result)
        
        # result is a dict with playback_url and optional session metadata
        playback_url = ""
        session_id = None
        seek_time_seconds = None
        duration_minutes = None

        if isinstance(result, dict):
            playback_url = result.get("playback_url", "")
            session_id = result.get("session_id")
            seek_time_seconds = result.get("seek_time_seconds")
            duration_minutes = result.get("duration_minutes")
        elif isinstance(result, str):
            playback_url = result

        if not playback_url:
            logger.error(
                "[PLAYBACK][Router] No playback URL returned. camera=%s, "
                "start=%s, end=%s, raw_result=%r",
                camera_id, start, end, result,
            )
            raise HTTPException(
                status_code=404,
                detail="Playback URL not available. Check logs for details."
            )
        
        response_payload = {
            "camera_id": camera_id,
            "playback_url": playback_url,
            "start": start,
            "end": end,
            "session_id": session_id,
            "seek_time_seconds": seek_time_seconds,
            "duration_minutes": duration_minutes,
        }

        logger.info("[PLAYBACK][Router] Final API response: %r", response_payload)
        
        return response_payload

    except ValueError as e:
        logger.error(f"Invalid datetime format: {e}")
        raise HTTPException(status_code=400, detail=f"Invalid datetime format: {e}")
    except VMSProviderError as exc:
        logger.error(f"VMS provider error: {exc}")
        _raise_provider_unavailable(exc)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Unexpected error in playback endpoint: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Internal server error")


# @router.post("/exports")
# async def create_export(
#     camera_id: str = Query(...),
#     start: str = Query(..., description="ISO 8601 start time"),
#     end: str = Query(..., description="ISO 8601 end time"),
#     format: str = Query(default="mp4", pattern="^(mp4|avi|mkv)$"),
#     service: VMSService = Depends(get_vms_service_dep),
# ):
#     """Create a recording export job."""
#     start_dt = datetime.fromisoformat(start)
#     end_dt = datetime.fromisoformat(end)
#     try:
#         return await service.export_recording(camera_id, start_dt, end_dt, format)
#     except VMSProviderError as exc:
#         _raise_provider_unavailable(exc)

@router.post("/exports")
async def create_export(
    cameraId: str = Query(...),
    startTime: int = Query(..., description="Unix timestamp"),
    EndTime: int = Query(..., description="Unix timestamp"),
    fileFormat: str = Query(default="mp4", pattern="^(mp4|avi|mkv)$"),
    service: VMSService = Depends(get_vms_service_dep),
):
    start_dt = datetime.fromtimestamp(startTime, tz=timezone.utc)
    end_dt = datetime.fromtimestamp(EndTime, tz=timezone.utc)
 
    try:
        return await service.export_recording(
            cameraId,
            start_dt,
            end_dt,
            fileFormat,
        )
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)



# @router.get("/download")
# async def download_export(url: str):
#     try:
#         async with httpx.AsyncClient(timeout=300) as client:
#             response = await client.get(url)

#         if response.status_code != 200:
#             raise HTTPException(
#                 status_code=response.status_code,
#                 detail="Unable to fetch exported video",
#             )

#         filename = url.split("/")[-1]

#         return StreamingResponse(
#             iter([response.content]),
#             media_type="video/mp4",
#             headers={
#                 "Content-Disposition": f'attachment; filename="{filename}"'
#             },
#         )

#     except Exception as e:
#         raise HTTPException(status_code=500, detail=str(e))


# @router.get("/download")
# async def download_export(url: str):
#     async with httpx.AsyncClient(timeout=None) as client:
#         async with client.stream("GET", url) as response:

#             if response.status_code != 200:
#                 raise HTTPException(
#                     status_code=response.status_code,
#                     detail="Unable to fetch video"
#                 )

#             filename = url.split("/")[-1]

#             return StreamingResponse(
#                 response.aiter_bytes(),
#                 media_type="video/mp4",
#                 headers={
#                     "Content-Disposition": f'attachment; filename="{filename}"'
#                 },
#             )


import httpx
from fastapi import HTTPException
from fastapi.responses import Response

@router.get("/download")
async def download_export(url: str):
    try:
        async with httpx.AsyncClient(timeout=300) as client:
            r = await client.get(url)

        print("Status:", r.status_code)
        print("Length:", len(r.content))
        print("Headers:", r.headers)

        if r.status_code != 200:
            raise HTTPException(
                status_code=r.status_code,
                detail="Unable to fetch exported video",
            )

        filename = url.split("/")[-1]

        return Response(
            content=r.content,
            media_type="video/mp4",
            headers={
                "Content-Disposition": f'attachment; filename="{filename}"'
            },
        )

    except Exception as e:
        print("Download Error:", e)
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/exports/{export_id}")
async def get_export_status(
    export_id: str,
    service: VMSService = Depends(get_vms_service_dep),
):
    """Status of an export job."""
    try:
        return await service.get_export_status(export_id)
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)


@router.delete("/exports/{export_id}")
async def cancel_export(
    export_id: str,
    service: VMSService = Depends(get_vms_service_dep),
):
    """Cancel an export job."""
    try:
        cancelled = await service.cancel_export(export_id)
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)
    if not cancelled:
        raise HTTPException(status_code=501, detail="Export cancellation not supported")
    return {"id": export_id, "cancelled": True}


# ═════════════════════════════════════════════════════════════════════════════
# PTZ
# ═════════════════════════════════════════════════════════════════════════════


@router.post("/cameras/{camera_id}/ptz")
async def ptz_control(
    camera_id: str,
    command: PTZCommand,
    service: VMSService = Depends(get_vms_service_dep),
):
    """PTZ control with explicit action and parameters."""
    try:
        if not await service.ptz_supported(camera_id):
            raise HTTPException(status_code=400, detail="Camera does not support PTZ")
        return await service.ptz(
            camera_id,
            action=command.action,
            pan=command.pan,
            tilt=command.tilt,
            zoom=command.zoom,
            preset_id=command.preset_id,
            preset_name=command.preset_name,
        )
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)


def _ptz_endpoint(action: str):
    """Build a thin PTZ direction endpoint that delegates to the service."""

    async def handler(
        camera_id: str,
        service: VMSService = Depends(get_vms_service_dep),
    ):
        try:
            return await service.ptz(camera_id, action)
        except VMSProviderError as exc:
            _raise_provider_unavailable(exc)

    handler.__name__ = f"ptz_{action.replace('-', '_')}"

    
    return handler


# Register every direction endpoint via the same generator.
for _action in (
    "up",
    "down",
    "left",
    "right",
    "up-left",
    "up-right",
    "down-left",
    "down-right",
    "stop",
    "zoom-in",
    "zoom-out",
    "zoom-stop",
    "home",
):
    router.post(f"/cameras/{{camera_id}}/ptz/{_action}")(_ptz_endpoint(_action))


@router.get("/cameras/{camera_id}/ptz/presets")
async def get_ptz_presets(
    camera_id: str,
    service: VMSService = Depends(get_vms_service_dep),
):
    """Get PTZ presets for a camera."""
    try:
        return await service.ptz_get_presets(camera_id)
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)


@router.post("/cameras/{camera_id}/ptz/preset/{preset_id}")
async def goto_ptz_preset(
    camera_id: str,
    preset_id: str,
    service: VMSService = Depends(get_vms_service_dep),
):
    """Go to a PTZ preset."""
    try:
        return await service.ptz(camera_id, "preset", preset_id=preset_id)
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)


@router.get("/cameras/{camera_id}/ptz/status")
async def get_ptz_status(
    camera_id: str,
    service: VMSService = Depends(get_vms_service_dep),
):
    """Current PTZ status / position."""
    try:
        return await service.ptz_get_status(camera_id)
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)


# ═════════════════════════════════════════════════════════════════════════════
# Events
# ═════════════════════════════════════════════════════════════════════════════


@router.get("/events")
async def list_events(
    limit: int = Query(default=50, le=200),
    camera_id: Optional[str] = Query(default=None),
    event_type: Optional[str] = Query(default=None),
    severity: Optional[str] = Query(default=None),
    acknowledged: Optional[bool] = Query(default=None),
    service: VMSService = Depends(get_vms_service_dep),
):
    """Recent VMS events with optional filters."""
    try:
        events = await service.get_events(limit)
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)
    if camera_id:
        events = [e for e in events if e.get("camera_id") == camera_id]
    if event_type:
        events = [e for e in events if e.get("type") == event_type]
    if severity:
        events = [e for e in events if e.get("severity") == severity]
    if acknowledged is not None:
        events = [e for e in events if e.get("acknowledged") == acknowledged]
    return events


@router.post("/events/{event_id}/acknowledge")
async def acknowledge_event(
    event_id: str,
    user_id: str = Query(default="system"),
    service: VMSService = Depends(get_vms_service_dep),
):
    """Acknowledge an event."""
    try:
        result = await service.acknowledge_event(event_id, user_id)
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    return result


@router.post("/events")
async def generate_event(
    camera_id: str = Query(...),
    event_type: str = Query(...),
    severity: str = Query(default="INFO"),
    title: str = Query(...),
    message: Optional[str] = Query(default=None),
    service: VMSService = Depends(get_vms_service_dep),
):
    """Generate a custom event."""
    try:
        return await service.generate_event(
            camera_id=camera_id,
            event_type=event_type,
            severity=severity,
            title=title,
            message=message,
        )
    except VMSProviderError as exc:
        # 501 is the appropriate response if the provider can't generate events.
        raise HTTPException(status_code=501, detail=str(exc))


# ═════════════════════════════════════════════════════════════════════════════
# Incidents (DB-backed — IncidentService)
# ═════════════════════════════════════════════════════════════════════════════


@router.get("/incidents")
async def list_incidents(
    status: Optional[str] = Query(default=None),
    severity: Optional[str] = Query(default=None),
    limit: int = Query(default=50, le=200),
    service: IncidentService = Depends(get_incident_service_dep),
):
    """List incidents from the database."""
    return await service.get_incidents(status=status, severity=severity, limit=limit)


@router.post("/incidents")
async def create_incident(
    data: IncidentCreate,
    service: IncidentService = Depends(get_incident_service_dep),
):
    """Create a new incident."""
    return await service.create_incident(data)


@router.get("/incidents/{incident_id}")
async def get_incident(
    incident_id: UUID,
    service: IncidentService = Depends(get_incident_service_dep),
):
    """Get a single incident by ID."""
    incident = await service.get_incident(incident_id)
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found")
    return incident


@router.patch("/incidents/{incident_id}")
async def update_incident(
    incident_id: UUID,
    data: IncidentUpdate,
    service: IncidentService = Depends(get_incident_service_dep),
):
    """Update incident status, assignment, or details."""
    incident = await service.update_incident(incident_id, data)
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found")
    return incident


# ═════════════════════════════════════════════════════════════════════════════
# Groups & hierarchy
# ═════════════════════════════════════════════════════════════════════════════


@router.get("/groups")
async def list_groups(
    service: CameraService = Depends(get_camera_service_dep),
):
    """Camera groups stored locally."""
    return await service.get_groups()


@router.get("/hierarchy")
async def get_camera_hierarchy(
    service: VMSService = Depends(get_vms_service_dep),
    camera_service: CameraService = Depends(get_camera_service_dep),
):
    """Hierarchical camera structure. Falls back to flat list."""
    try:
        management = await service.get_management_servers()
        if management:
            return management
        cameras = await service.list_cameras()
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)
    groups = await camera_service.get_groups()
    return {"groups": [g.model_dump() for g in groups], "cameras": cameras}


@router.get("/hierarchy/management-servers")
async def get_management_servers(
    service: VMSService = Depends(get_vms_service_dep),
):
    """Cameras grouped by management server."""
    try:
        return await service.get_management_servers()
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)


@router.get("/hierarchy/recording-servers")
async def get_recording_servers(
    service: VMSService = Depends(get_vms_service_dep),
):
    """Cameras grouped by recording server."""
    try:
        return await service.get_recording_servers()
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)


# ═════════════════════════════════════════════════════════════════════════════
# Dashboard, health, provider info
# ═════════════════════════════════════════════════════════════════════════════


@router.get("/dashboard")
async def dashboard(
    service: VMSService = Depends(get_vms_service_dep),
):
    """Aggregated VMS dashboard data."""
    try:
        return await service.dashboard()
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)


@router.get("/health")
async def health(
    service: VMSService = Depends(get_vms_service_dep),
):
    """VMS health check from the active provider."""
    try:
        return await service.health_check()
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)


@router.get("/provider")
async def get_provider_info(
    service: VMSService = Depends(get_vms_service_dep),
):
    """Non-sensitive snapshot of the active provider."""
    return await service.provider_info()


@router.post("/provider/reset")
async def reset_provider_cache(
    service: VMSService = Depends(get_vms_service_dep),
):
    """Drop the cached provider so the next call rebuilds it."""
    service.invalidate_cache()
    return {"status": "reset"}


# ═════════════════════════════════════════════════════════════════════════════
# Sync
# ═════════════════════════════════════════════════════════════════════════════


# @router.post("/sync")
# async def sync_cameras(
#     cameras: CameraService = Depends(get_camera_service_dep),
#     service: VMSService = Depends(get_vms_service_dep),
# ):
#     """Sync cameras from the active VMS provider to the local database.

#     Also registers each camera with MediaMTX so live streams are publishable.
#     """
#     try:
#         provider_cameras = await service.list_cameras_with_details()
#     except VMSProviderError as exc:
#         _raise_provider_unavailable(exc)

#     config = await service.get_active_configuration()
#     provider_name = config.provider if config else "unknown"

#     db_stats = await cameras.sync_from_provider(
#         provider_name=provider_name,
#         provider_cameras=provider_cameras,
#     )

#     stream_service = get_stream_service()
#     stream_stats = await stream_service.mediamtx.register_cameras(provider_cameras)

#     await service.record_successful_sync(camera_count=len(provider_cameras))

#     return {
#         "status": "success",
#         "provider": provider_name,
#         "database": db_stats,
#         "streams": stream_stats,
#     }
async def perform_camera_sync(service: CameraService):
    print("Syncing cameras from provider...")

    provider = get_vms_provider()
    stream_service = get_stream_service()

    provider_cameras = await provider.get_cameras_with_details2()

    db_stats = await service.sync_from_provider(
        provider_name=getattr(provider, "provider_name", "mock"),
        provider_cameras=provider_cameras,
    )

    stream_stats = await stream_service.mediamtx.register_cameras(provider_cameras)

    return {
        "status": "success",
        "provider": getattr(provider, "provider_name", "mock"),
        "database": db_stats,
        "streams1": stream_stats,
    }

# @router.post("/sync")
# async def sync_cameras(
#     service: CameraService = Depends(get_camera_service),
#     # db: AsyncSession = Depends(get_db),
# ):
#     """
#     Sync cameras from provider to database and MediaMTX.
    
#     This endpoint triggers a sync operation that:
#     1. Fetches all cameras from the configured VMS provider
#     2. Creates/updates cameras in the local database
#     3. Creates camera groups as needed
#     4. Registers streams with MediaMTX
#     """
#     print("Syncing cameras from provider...")
#     provider = get_vms_provider()
#     stream_service = get_stream_service()

#     # print(",,,",stream_service)
    
#     # Get cameras from provider
#     # provider_cameras = await provider.get_cameras()

#     provider_cameras = await provider.get_cameras_with_details2()

#     print("***********",provider_cameras[:4])
    
#     # Sync to database
#     db_stats = await service.sync_from_provider(
#         provider_name=getattr(provider, 'provider_name', 'mock'),
#         provider_cameras=provider_cameras,
#     )
    
#     # Register with MediaMTX
#     stream_stats = await stream_service.mediamtx.register_cameras(provider_cameras)
    
#     return {
#         "status": "success",
#         "provider": getattr(provider, 'provider_name', 'mock'),
#         "database": db_stats,
#         "streams1": stream_stats,
#     }


@router.post("/sync")
async def sync_cameras(
    service: CameraService = Depends(get_camera_service),
):
    return await perform_camera_sync(service)

# ═════════════════════════════════════════════════════════════════════════════
# MediaMTX (streaming-server infrastructure)
# ═════════════════════════════════════════════════════════════════════════════


@router.get("/mediamtx/health")
async def mediamtx_health():
    """MediaMTX server health."""
    return await get_mediamtx_manager().health_check()


@router.get("/mediamtx/paths")
async def list_mediamtx_paths():
    """All registered MediaMTX paths."""
    mediamtx = get_mediamtx_manager()
    paths = await mediamtx.list_paths()
    return {
        "paths": [
            {
                "name": p.name,
                "source": p.source,
                "ready": p.ready,
                "readers": p.readers,
                "bytes_received": p.bytes_received,
                "webrtc_url": mediamtx.get_webrtc_url(p.name),
                "whep_url": mediamtx.get_whep_url(p.name),
                "hls_url": mediamtx.get_hls_url(p.name),
            }
            for p in paths
        ],
        "total": len(paths),
        "ready": sum(1 for p in paths if p.ready),
    }


@router.post("/mediamtx/paths")
async def add_mediamtx_path(
    name: str = Query(...),
    source: str = Query(...),
    on_demand: bool = Query(default=True),
):
    """Register a new stream path with MediaMTX."""
    mediamtx = get_mediamtx_manager()
    if not mediamtx.enabled:
        raise HTTPException(status_code=503, detail="MediaMTX is disabled")
    if not await mediamtx.add_path(name, source, source_on_demand=on_demand):
        raise HTTPException(status_code=500, detail="Failed to add path to MediaMTX")
    return {
        "status": "created",
        "path": name,
        "source": source,
        "webrtc_url": mediamtx.get_webrtc_url(name),
        "whep_url": mediamtx.get_whep_url(name),
        "hls_url": mediamtx.get_hls_url(name),
    }


@router.delete("/mediamtx/paths/{name}")
async def remove_mediamtx_path(name: str):
    """Remove a MediaMTX stream path."""
    mediamtx = get_mediamtx_manager()
    if not mediamtx.enabled:
        raise HTTPException(status_code=503, detail="MediaMTX is disabled")
    removed = await mediamtx.remove_path(name)
    return {"status": "removed" if removed else "not_found", "path": name}


@router.get("/mediamtx/paths/{name}")
async def get_mediamtx_path(name: str):
    """Single MediaMTX path details."""
    mediamtx = get_mediamtx_manager()
    if not mediamtx.enabled:
        raise HTTPException(status_code=503, detail="MediaMTX is disabled")
    path = await mediamtx.get_path(name)
    if not path:
        raise HTTPException(status_code=404, detail=f"Path '{name}' not found")
    return {
        "name": path.name,
        "source": path.source,
        "ready": path.ready,
        "readers": path.readers,
        "bytes_received": path.bytes_received,
        "webrtc_url": mediamtx.get_webrtc_url(path.name),
        "whep_url": mediamtx.get_whep_url(path.name),
        "hls_url": mediamtx.get_hls_url(path.name),
    }


@router.post("/mediamtx/paths/{name}/test")
async def test_mediamtx_path(name: str):
    """Probe a MediaMTX path."""
    mediamtx = get_mediamtx_manager()
    if not mediamtx.enabled:
        raise HTTPException(status_code=503, detail="MediaMTX is disabled")
    path = await mediamtx.get_path(name)
    if not path:
        raise HTTPException(status_code=404, detail=f"Path '{name}' not found")
    return {
        "name": path.name,
        "ready": path.ready,
        "readers": path.readers,
        "urls": {
            "whep": mediamtx.get_whep_url(path.name),
            "hls": mediamtx.get_hls_url(path.name),
            "webrtc": mediamtx.get_webrtc_url(path.name),
        },
    }


# ═════════════════════════════════════════════════════════════════════════════
# WebSocket — real-time VMS events
# ═════════════════════════════════════════════════════════════════════════════


@router.websocket("/ws/events")
async def vms_events_websocket(websocket: WebSocket):
    """Broadcast real-time VMS events (camera status, incidents, …)."""
    await event_broadcaster.connect(websocket)
    try:
        while True:
            data = await websocket.receive_text()
            logger.debug("VMS WS received: %s", data)
    except WebSocketDisconnect:
        event_broadcaster.disconnect(websocket)
    except Exception as exc:  # noqa: BLE001
        logger.error("VMS WS error: %s", exc)
        event_broadcaster.disconnect(websocket)


# ═════════════════════════════════════════════════════════════════════════════
# Configuration CRUD (Admin → Assets → VMS)
# ═════════════════════════════════════════════════════════════════════════════


# @router.get("/configurations", response_model=VMSConfigurationListResponse)
# async def list_configurations(
#     service: VMSConfigurationService = Depends(get_config_service_dep),
# ):
#     """
#     Sync cameras from provider to database and MediaMTX.
    
#     This endpoint triggers a sync operation that:
#     1. Fetches all cameras from the configured VMS provider
#     2. Creates/updates cameras in the local database
#     3. Creates camera groups as needed
#     4. Registers streams with MediaMTX
#     """
#     print("Syncing cameras from provider...")
#     provider = get_vms_provider()
#     stream_service = get_stream_service()

#     # print(",,,",stream_service)
    
#     # Get cameras from provider
#     # provider_cameras = await provider.get_cameras()

#     provider_cameras = await provider.get_cameras_with_details2()

#     print("***********",provider_cameras[:4])
    
#     # Sync to database
#     db_stats = await service.sync_from_provider(
#         provider_name=getattr(provider, 'provider_name', 'mock'),
#         provider_cameras=provider_cameras,
#     )
    
#     # Register with MediaMTX
#     stream_stats = await stream_service.mediamtx.register_cameras(provider_cameras)
    
#     return {
#         "status": "success",
#         "provider": getattr(provider, 'provider_name', 'mock'),
#         "database": db_stats,
#         "streams1": stream_stats,
#     }


@router.get("/configurations", response_model=VMSConfigurationListResponse)
async def list_configurations(
    service: VMSConfigurationService = Depends(get_config_service_dep),
):
    """List all VMS configurations (passwords never included)."""
    return await service.list_configurations()

@router.get("/test-connection")
async def test_provider_connection():
    """
    Test connection to the configured VMS provider.
    
    Returns detailed status of:
    - Provider configuration
    - Connection status
    - Authentication status
    - Camera count (if connected)
    """
    provider = get_vms_provider()
    
    result = {
        "provider": getattr(provider, 'provider_name', 'unknown'),
        "status": "unknown",
        "message": "",
        "details": {},
    }
    
    try:
        # Try to get cameras as a connection test
        cameras = await provider.get_cameras()
        
        result["status"] = "connected"
        result["message"] = f"Successfully connected to {result['provider']}"
        result["details"] = {
            "camera_count": len(cameras),
            "cameras": [{"id": c.get("id"), "name": c.get("name"), "status": c.get("status")} for c in cameras[:10]],  # First 10 cameras
        }
        
        # Get health info
        try:
            health = await provider.health_check()
            result["details"]["health"] = health
        except Exception as e:
            result["details"]["health_error"] = str(e)
        
    except Exception as e:
        result["status"] = "error"
        result["message"] = str(e)
        
        # Add provider config (without sensitive data)
        if hasattr(provider, 'config'):
            config = provider.config
            result["details"]["config"] = {
                "base_url": getattr(config, 'base_url', None) or getattr(config, 'https_url', None),
                "timeout": getattr(config, 'timeout', None),
            }
    
    return result
    """List all VMS configurations (passwords never included)."""
    return await service.list_configurations()


@router.get("/configurations/{config_id}", response_model=VMSConfigurationResponse)
async def get_configuration(
    config_id: UUID,
    service: VMSConfigurationService = Depends(get_config_service_dep),
):
    """Get a single configuration."""
    config = await service.get_configuration(config_id)
    if not config:
        raise HTTPException(status_code=404, detail="Configuration not found")
    return config


@router.post("/configurations", response_model=VMSConfigurationResponse, status_code=201)
async def create_configuration(
    data: VMSConfigurationCreate,
    service: VMSConfigurationService = Depends(get_config_service_dep),
    vms_service: VMSService = Depends(get_vms_service_dep),
):
    """Create a configuration."""
    try:
        created = await service.create_configuration(data)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    vms_service.invalidate_cache()
    return created


@router.put("/configurations/{config_id}", response_model=VMSConfigurationResponse)
async def update_configuration(
    config_id: UUID,
    data: VMSConfigurationUpdate,
    service: VMSConfigurationService = Depends(get_config_service_dep),
    vms_service: VMSService = Depends(get_vms_service_dep),
):
    """Update a configuration."""
    try:
        config = await service.update_configuration(config_id, data)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    if not config:
        raise HTTPException(status_code=404, detail="Configuration not found")
    vms_service.invalidate_cache(str(config_id))
    return config


@router.delete("/configurations/{config_id}")
async def delete_configuration(
    config_id: UUID,
    service: VMSConfigurationService = Depends(get_config_service_dep),
    vms_service: VMSService = Depends(get_vms_service_dep),
):
    """Delete a configuration. Default is auto-reassigned if applicable."""
    if not await service.delete_configuration(config_id):
        raise HTTPException(status_code=404, detail="Configuration not found")
    vms_service.invalidate_cache(str(config_id))
    return {"status": "deleted", "id": str(config_id)}


@router.post("/configurations/{config_id}/test", response_model=VMSConnectionTestResult)
async def test_configuration(
    config_id: UUID,
    service: VMSConfigurationService = Depends(get_config_service_dep),
):
    """Run a rich connection test against a configuration."""
    return await service.test_connection(config_id)


@router.post(
    "/configurations/{config_id}/set-default",
    response_model=VMSConfigurationResponse,
)
async def set_default_configuration(
    config_id: UUID,
    service: VMSConfigurationService = Depends(get_config_service_dep),
    vms_service: VMSService = Depends(get_vms_service_dep),
):
    """Set a configuration as the default."""
    config = await service.set_default(config_id)
    if not config:
        raise HTTPException(status_code=404, detail="Configuration not found")
    vms_service.invalidate_cache()
    return config


@router.get("/providers", response_model=list[VMSProviderInfo])
async def list_providers():
    """List every VMS provider type the backend can speak to."""
    return SUPPORTED_PROVIDERS

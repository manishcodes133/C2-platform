"""
VMS API Router
==============
All VMS endpoints under /api/vms/

Provider-agnostic API that works with any VMSProvider implementation:
- MockProvider (development/demo)
- I2VProvider (i2V VMS)
- MilestoneProvider (Milestone XProtect - future)

Architecture:
- Router handles HTTP request/response
- Services contain business logic
- Providers interface with external VMS systems
"""

import logging
from datetime import datetime, timedelta, timezone
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Query, Depends, HTTPException, WebSocket, WebSocketDisconnect, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from ..adapters import get_vms_provider, get_provider_status, reset_provider, VMSProviderError
from ..services import (
    CameraService, 
    EventService, 
    IncidentService,
    get_stream_service,
    get_mediamtx_manager,
)
from ..services.event_service import event_broadcaster
from ..config import get_vms_config, validate_i2v_config
from ..schemas import (
    CameraGroupResponse,
    CameraWithGroup,
    EventResponse,
    EventFilter,
    EventAcknowledge,
    IncidentCreate,
    IncidentUpdate,
    IncidentResponse,
    IncidentNoteCreate,
    IncidentNoteResponse,
    PTZCommand,
    DashboardResponse,
    HealthResponse,
    StorageInfo,
    RecordingServerInfo,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/vms", tags=["vms"])

# Log provider at import time
_startup_logged = False

def _log_provider_startup():
    """Log the active provider on first use."""
    global _startup_logged
    if not _startup_logged:
        provider = get_vms_provider()
        logger.info(f"═══════════════════════════════════════════")
        logger.info(f"  VMS Active Provider: {getattr(provider, 'provider_name', 'unknown')}")
        logger.info(f"═══════════════════════════════════════════")
        _startup_logged = True


# ─── Dependency Injection ─────────────────────────────────────────────────────

def get_camera_service(db: AsyncSession = Depends(get_db)) -> CameraService:
    return CameraService(db)

def get_event_service(db: AsyncSession = Depends(get_db)) -> EventService:
    return EventService(db)

def get_incident_service(db: AsyncSession = Depends(get_db)) -> IncidentService:
    return IncidentService(db)


# ─── Camera Endpoints ─────────────────────────────────────────────────────────

# @router.get("/cameras")
# async def list_cameras(
#     group_id: Optional[str] = Query(default=None),
#     status: Optional[str] = Query(default=None),
#     db: AsyncSession = Depends(get_db),
# ):
#     """
#     Get all cameras.
    
#     Returns cameras from the configured VMS provider.
#     """
#     _log_provider_startup()  # Log provider on first camera request
    
#     try:
#         provider = get_vms_provider()
#         logger.info(f"Fetching cameras from provider: {getattr(provider, 'provider_name', 'unknown')}")
        
#         # cameras = await provider.get_cameras()
#         cameras = await provider.get_cameras_with_details()
#         # logger.info(f"Retrieved {len(cameras)} cameras")
        
#         # # Apply filters if provided
#         # if group_id:
#         #     cameras = [c for c in cameras if c.get("group_id") == group_id]
#         # if status:
#         #     cameras = [c for c in cameras if c.get("status") == status]
        
#         # return cameras

#         # TEMP: only return these two cameras
#         # cameras = [
#         #     c for c in cameras
#         #     if str(c.get("id")) in ["1312", "1313"]
#         # ]

#         # if group_id:
#         #     cameras = [c for c in cameras if c.get("group_id") == group_id]

#         if status:
#             cameras = [c for c in cameras if c.get("is_connected") == True]
#             print("uuuuuuuuuuu", [c.get("is_connected") for c in cameras])

#         # print("cameras", cameras[:4])

#         return cameras[:4]
    
    # except VMSProviderError as e:
    #     logger.error(f"VMS Provider Error: {e}")
    #     raise HTTPException(
    #         status_code=503,
    #         detail={
    #             "error": "VMS provider initialization failed",
    #             "message": str(e),
    #             "provider": get_provider_status().get("configured_provider"),
    #         }
    #     )
    # except Exception as e:
    #     logger.error(f"Failed to fetch cameras: {e}")
    #     raise HTTPException(status_code=500, detail=f"Failed to fetch cameras: {str(e)}")


import time
from fastapi import Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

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

    return cameras[:4]


@router.get("/cameras/{camera_id}")
async def get_camera(camera_id: str):
    """Get a single camera by ID."""
    provider = get_vms_provider()
    camera = await provider.get_camera(camera_id)
    
    if not camera:
        raise HTTPException(status_code=404, detail="Camera not found")
    
    return camera


@router.get("/cameras/{camera_id}/status")
async def get_camera_status(camera_id: str):
    """Get real-time status of a camera."""
    provider = get_vms_provider()
    return await provider.get_camera_status(camera_id)


# ─── Streaming Endpoints ──────────────────────────────────────────────────────

# @router.post("/cameras/{camera_id}/live")
# async def get_live_stream(
#     camera_id: str,
#     stream_type: int = Query(default=0, ge=0, le=7, description="i2V stream type (0=RTSP TCP, 7=HTTP)"),
# ):
#     """
#     Get live stream URL for a camera.
    
#     Returns stream URL and authentication token.
#     For i2V, supports stream types 0-7:
#     - 0: Live RTSP TCP
#     - 1: Live RTSP
#     - 2: Live Direct Camera
#     - 3: Recording RTSP TCP
#     - 4: Recording RTSP
#     - 5: Recording Direct Camera
#     - 6: Recording HTTP
#     - 7: Live HTTP
#     """
#     provider = get_vms_provider()
    
#     # Try provider-specific live stream
#     if hasattr(provider, 'get_live_stream'):
#         result = await provider.get_live_stream(camera_id, stream_type)
#     else:
#         result = await provider.get_live_stream(camera_id)
    
#     if "error" in result:
#         raise HTTPException(status_code=404, detail=result["error"])
    
#     return result


@router.post("/cameras/{camera_id}/live")
async def get_live_stream(
    camera_id: str,
    db: AsyncSession = Depends(get_db),
):
    """
    Get live stream URL directly from DB.
    """

    result = await db.execute(
        text("""
            SELECT
                id,
                name,
                stream_url,
                server_stream_1,
                server_stream_2,
                resource_username,
                resource_password
            FROM vms_cameras
            WHERE id = :camera_id
        """),
        {"camera_id": camera_id},
    )

    camera = result.mappings().first()

    if not camera:
        raise HTTPException(
            status_code=404,
            detail=f"Camera {camera_id} not found"
        )


    print("CAMERA DATA:", camera)

    stream_url = (
        camera["server_stream_1"]
        or camera["stream_url"]
    )

    if not stream_url:
        raise HTTPException(
            status_code=404,
            detail="No stream URL available"
        )

    return {
        "camera_id": str(camera["id"]),
        "camera_name": camera["name"],
        "stream_url": stream_url,
        "protocol": "RTSP",
        "token": None,
        "expires_in": None,
    }

# @router.post("/cameras/{camera_id}/live")
# async def get_live_stream(camera_id: str):

#     provider = get_vms_provider()

#     try:
#         cameras = await provider.get_cameras_with_details()

#         camera = next(
#             (
#                 c for c in cameras
#                 if str(c.get("id")) == str(camera_id)
#             ),
#             None,
#         )

#         if not camera:
#             raise HTTPException(
#                 status_code=404,
#                 detail=f"Camera {camera_id} not found",
#             )

#         extra_data = camera.get("extra_data", {})

#         stream_url = (
#             camera.get("server_stream_1")
#             or extra_data.get("server_stream_1")
#             or camera.get("camera_stream_1")
#             or extra_data.get("camera_stream_1")
#             or camera.get("stream_url")
#         )

#         print("CAMERA =", camera_id)
#         print("STREAM URL =", stream_url)

#         if not stream_url:
#             raise HTTPException(
#                 status_code=404,
#                 detail=f"No stream URL available for camera {camera_id}",
#             )

#         stream_url = stream_url.replace("rtsptcp://", "rtsp://")

#         return {
#             "camera_id": camera_id,
#             "stream_url": stream_url,
#             "protocol": "RTSP",
#         }

#     except HTTPException:
#         raise

#     except Exception as e:
#         raise HTTPException(
#             status_code=500,
#             detail=str(e),
#         )

@router.get("/cameras/{camera_id}/stream")
async def get_stream_urls(camera_id: str):
    """
    Get all streaming URLs for a camera (WebRTC, HLS).
    
    Returns URLs for MediaMTX transcoded streams.
    """
    stream_service = get_stream_service()
    return await stream_service.get_stream(camera_id)


@router.post("/cameras/{camera_id}/stream/webrtc")
async def create_webrtc_session(camera_id: str):
    """
    Create a WebRTC streaming session.
    
    Returns WHEP URL and ICE servers for WebRTC negotiation.
    """
    stream_service = get_stream_service()
    return await stream_service.create_webrtc_session(camera_id)


@router.get("/cameras/{camera_id}/stream/health")
async def get_stream_health(camera_id: str):
    """Get health status of a camera's stream."""
    stream_service = get_stream_service()
    return await stream_service.get_stream_health(camera_id)


# ─── Snapshot Endpoints ───────────────────────────────────────────────────────

@router.get("/cameras/{camera_id}/snapshot")
async def get_snapshot(
    camera_id: str,
    format: str = Query(default="url", pattern="^(url|base64|raw)$"),
):
    """
    Capture a snapshot from the camera.
    
    Args:
        camera_id: Camera identifier
        format: Response format (url, base64, or raw)
    """
    provider = get_vms_provider()
    
    camera = await provider.get_camera(camera_id)
    if not camera:
        raise HTTPException(status_code=404, detail="Camera not found")
    
    now = datetime.now(timezone.utc)
    
    if format == "base64":
        try:
            base64_data = await provider.get_snapshot_base64(camera_id)
            return {
                "camera_id": camera_id,
                "captured_at": now.isoformat(),
                "format": "jpeg",
                "base64": base64_data,
            }
        except Exception as e:
            logger.error(f"Failed to get base64 snapshot: {e}")
            raise HTTPException(status_code=500, detail=str(e))
    
    elif format == "raw":
        try:
            image_bytes = await provider.get_snapshot(camera_id)
            return Response(
                content=image_bytes,
                media_type="image/jpeg",
                headers={"Content-Disposition": f'attachment; filename="snapshot_{camera_id}_{now.strftime("%Y%m%d%H%M%S")}.jpg"'},
            )
        except Exception as e:
            logger.error(f"Failed to get raw snapshot: {e}")
            raise HTTPException(status_code=500, detail=str(e))
    
    else:
        # URL format (default)
        return {
            "camera_id": camera_id,
            "snapshot_url": f"/api/vms/cameras/{camera_id}/snapshot?format=raw",
            "captured_at": now.isoformat(),
            "format": "jpeg",
        }


# ─── Recording & Playback Endpoints ───────────────────────────────────────────

@router.get("/cameras/{camera_id}/recordings")
async def get_recordings(
    camera_id: str,
    start: str = Query(default=None, description="ISO 8601 start time"),
    end: str = Query(default=None, description="ISO 8601 end time"),
):
    """
    Get recording segments for a camera within a time range.
    
    Defaults to last 12 hours if no range specified.
    """
    provider = get_vms_provider()
    now = datetime.now(timezone.utc)
    
    s = datetime.fromisoformat(start) if start else now - timedelta(hours=12)
    e = datetime.fromisoformat(end) if end else now
    
    return await provider.get_recordings(camera_id, s, e)


@router.post("/cameras/{camera_id}/playback")
async def get_playback_url(
    camera_id: str,
    start: str = Query(..., description="ISO 8601 start time"),
    end: str = Query(..., description="ISO 8601 end time"),
):
    """
    Get playback URL for a time range.
    
    Uses i2V EventPlaybackUrl API.
    """
    provider = get_vms_provider()
    
    s = datetime.fromisoformat(start)
    e = datetime.fromisoformat(end)
    
    url = await provider.get_playback_url(camera_id, s, e)
    
    if not url:
        raise HTTPException(status_code=404, detail="Playback URL not available")
    
    return {
        "camera_id": camera_id,
        "playback_url": url,
        "start": start,
        "end": end,
    }


# ─── Export Endpoints ─────────────────────────────────────────────────────────

@router.post("/exports")
async def create_export(
    camera_id: str = Query(...),
    start: str = Query(..., description="ISO 8601 start time"),
    end: str = Query(..., description="ISO 8601 end time"),
    format: str = Query(default="mp4", pattern="^(mp4|avi|mkv)$"),
):
    """Create a recording export job."""
    provider = get_vms_provider()
    
    s = datetime.fromisoformat(start)
    e = datetime.fromisoformat(end)
    
    return await provider.export_recording(camera_id, s, e, format)


@router.get("/exports/{export_id}")
async def get_export_status(export_id: str):
    """Get status of an export job."""
    provider = get_vms_provider()
    
    if hasattr(provider, 'get_export_status'):
        return await provider.get_export_status(export_id)
    
    return {"id": export_id, "status": "unknown"}


@router.delete("/exports/{export_id}")
async def cancel_export(export_id: str):
    """Cancel an export job."""
    provider = get_vms_provider()
    
    if hasattr(provider, 'cancel_export'):
        success = await provider.cancel_export(export_id)
        return {"id": export_id, "cancelled": success}
    
    raise HTTPException(status_code=501, detail="Export cancellation not supported")


# ─── PTZ Control Endpoints ────────────────────────────────────────────────────

@router.post("/cameras/{camera_id}/ptz")
async def ptz_control(
    camera_id: str,
    command: PTZCommand,
):
    """
    Control PTZ camera movement.
    
    Actions:
    - move: Continuous movement with pan/tilt/zoom speeds
    - stop: Stop all movement
    - absolute: Move to absolute position
    - home: Return to home position
    - preset: Go to or save preset
    """
    provider = get_vms_provider()
    
    # Check if camera supports PTZ
    camera = await provider.get_camera(camera_id)
    if not camera:
        raise HTTPException(status_code=404, detail="Camera not found")
    
    if not camera.get("ptz_capable"):
        raise HTTPException(status_code=400, detail="Camera does not support PTZ")
    
    # Execute PTZ command
    result = await provider.ptz(
        camera_id,
        action=command.action,
        pan=command.pan,
        tilt=command.tilt,
        zoom=command.zoom,
        preset_id=command.preset_id,
        preset_name=command.preset_name,
    )
    
    return result


# Individual PTZ direction endpoints for i2V compatibility

@router.post("/cameras/{camera_id}/ptz/up")
async def ptz_up(camera_id: str):
    """Move camera up."""
    provider = get_vms_provider()
    return await provider.ptz(camera_id, "up")


@router.post("/cameras/{camera_id}/ptz/down")
async def ptz_down(camera_id: str):
    """Move camera down."""
    provider = get_vms_provider()
    return await provider.ptz(camera_id, "down")


@router.post("/cameras/{camera_id}/ptz/left")
async def ptz_left(camera_id: str):
    """Move camera left."""
    provider = get_vms_provider()
    return await provider.ptz(camera_id, "left")


@router.post("/cameras/{camera_id}/ptz/right")
async def ptz_right(camera_id: str):
    """Move camera right."""
    provider = get_vms_provider()
    return await provider.ptz(camera_id, "right")


@router.post("/cameras/{camera_id}/ptz/up-left")
async def ptz_up_left(camera_id: str):
    """Move camera up-left."""
    provider = get_vms_provider()
    return await provider.ptz(camera_id, "up-left")


@router.post("/cameras/{camera_id}/ptz/up-right")
async def ptz_up_right(camera_id: str):
    """Move camera up-right."""
    provider = get_vms_provider()
    return await provider.ptz(camera_id, "up-right")


@router.post("/cameras/{camera_id}/ptz/down-left")
async def ptz_down_left(camera_id: str):
    """Move camera down-left."""
    provider = get_vms_provider()
    return await provider.ptz(camera_id, "down-left")


@router.post("/cameras/{camera_id}/ptz/down-right")
async def ptz_down_right(camera_id: str):
    """Move camera down-right."""
    provider = get_vms_provider()
    return await provider.ptz(camera_id, "down-right")


@router.post("/cameras/{camera_id}/ptz/stop")
async def ptz_stop(camera_id: str):
    """Stop camera movement."""
    provider = get_vms_provider()
    return await provider.ptz(camera_id, "stop")


@router.post("/cameras/{camera_id}/ptz/zoom-in")
async def ptz_zoom_in(camera_id: str):
    """Zoom camera in."""
    provider = get_vms_provider()
    return await provider.ptz(camera_id, "zoom-in")


@router.post("/cameras/{camera_id}/ptz/zoom-out")
async def ptz_zoom_out(camera_id: str):
    """Zoom camera out."""
    provider = get_vms_provider()
    return await provider.ptz(camera_id, "zoom-out")


@router.post("/cameras/{camera_id}/ptz/zoom-stop")
async def ptz_zoom_stop(camera_id: str):
    """Stop camera zoom."""
    provider = get_vms_provider()
    return await provider.ptz(camera_id, "zoom-stop")


@router.post("/cameras/{camera_id}/ptz/home")
async def ptz_home(camera_id: str):
    """Move camera to home position."""
    provider = get_vms_provider()
    return await provider.ptz(camera_id, "home")


@router.get("/cameras/{camera_id}/ptz/presets")
async def get_ptz_presets(camera_id: str):
    """Get PTZ presets for a camera."""
    provider = get_vms_provider()
    return await provider.ptz_get_presets(camera_id)


@router.post("/cameras/{camera_id}/ptz/preset/{preset_id}")
async def goto_ptz_preset(camera_id: str, preset_id: str):
    """Go to a PTZ preset."""
    provider = get_vms_provider()
    return await provider.ptz(camera_id, "preset", preset_id=preset_id)


@router.get("/cameras/{camera_id}/ptz/status")
async def get_ptz_status(camera_id: str):
    """Get current PTZ status/position."""
    provider = get_vms_provider()
    
    if hasattr(provider, 'ptz_get_status'):
        return await provider.ptz_get_status(camera_id)
    
    return {"camera_id": camera_id, "status": "unknown"}


# ─── Event Endpoints ──────────────────────────────────────────────────────────

@router.get("/events")
async def list_events(
    limit: int = Query(default=50, le=200),
    camera_id: Optional[str] = Query(default=None),
    event_type: Optional[str] = Query(default=None),
    severity: Optional[str] = Query(default=None),
    acknowledged: Optional[bool] = Query(default=None),
):
    """
    Get recent VMS events.
    
    Supports filtering by camera, type, severity, and acknowledgment status.
    """
    provider = get_vms_provider()
    events = await provider.get_events(limit)
    
    # Apply filters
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
):
    """Acknowledge an event."""
    provider = get_vms_provider()
    result = await provider.acknowledge_event(event_id, user_id)
    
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
):
    """
    Generate a custom event.
    
    Uses i2V GenerateEvent API.
    """
    provider = get_vms_provider()
    
    if hasattr(provider, 'generate_event'):
        return await provider.generate_event(
            camera_id=camera_id,
            event_type=event_type,
            severity=severity,
            title=title,
            message=message,
        )
    
    raise HTTPException(status_code=501, detail="Event generation not supported")


# ─── Incident Endpoints ───────────────────────────────────────────────────────

@router.get("/incidents")
async def list_incidents(
    status: Optional[str] = Query(default=None),
    severity: Optional[str] = Query(default=None),
    limit: int = Query(default=50, le=200),
):
    """
    Get incidents.
    
    Incidents are escalated events requiring investigation.
    """
    provider = get_vms_provider()
    
    # Get incidents from provider
    try:
        from ..adapters.mock_provider import _INCIDENTS
        incidents = _INCIDENTS
        
        # Apply filters
        if status:
            incidents = [i for i in incidents if i.get("status") == status]
        if severity:
            incidents = [i for i in incidents if i.get("severity") == severity]
        
        return incidents[:limit]
    except ImportError:
        return []


@router.post("/incidents")
async def create_incident(
    data: IncidentCreate,
    service: IncidentService = Depends(get_incident_service),
):
    """Create a new incident from an event or manual entry."""
    return await service.create_incident(data)


@router.get("/incidents/{incident_id}")
async def get_incident(incident_id: str):
    """Get a single incident by ID."""
    try:
        from ..adapters.mock_provider import _INCIDENTS
        incident = next((i for i in _INCIDENTS if i["id"] == incident_id), None)
        if not incident:
            raise HTTPException(status_code=404, detail="Incident not found")
        return incident
    except ImportError:
        raise HTTPException(status_code=404, detail="Incident not found")


@router.patch("/incidents/{incident_id}")
async def update_incident(
    incident_id: str,
    data: IncidentUpdate,
):
    """Update incident status, assignment, or details."""
    try:
        from ..adapters.mock_provider import _INCIDENTS
        incident = next((i for i in _INCIDENTS if i["id"] == incident_id), None)
        if not incident:
            raise HTTPException(status_code=404, detail="Incident not found")
        
        # Update fields
        update_data = data.model_dump(exclude_unset=True)
        for key, value in update_data.items():
            if key != "camera_ids":
                incident[key] = value
        
        return incident
    except ImportError:
        raise HTTPException(status_code=404, detail="Incident not found")


# ─── Group & Hierarchy Endpoints ──────────────────────────────────────────────

@router.get("/groups")
async def list_groups():
    """
    Get camera groups/sectors.
    
    Groups organize cameras by location or function.
    """
    provider = get_vms_provider()
    
    try:
        from ..adapters.mock_provider import GROUPS
        return GROUPS
    except ImportError:
        return []


@router.get("/hierarchy")
async def get_camera_hierarchy():
    """
    Get hierarchical camera structure.
    
    For i2V: Management Server → Recording Server → Camera
    """
    provider = get_vms_provider()
    
    if hasattr(provider, 'get_cameras_by_management_server'):
        return await provider.get_cameras_by_management_server()
    
    # Fallback: flat group structure
    groups = await list_groups()
    cameras = await provider.get_cameras()
    
    return {
        "groups": groups,
        "cameras": cameras,
    }


@router.get("/hierarchy/management-servers")
async def get_management_servers():
    """Get cameras grouped by management server."""
    provider = get_vms_provider()
    
    if hasattr(provider, 'get_cameras_by_management_server'):
        return await provider.get_cameras_by_management_server()
    
    return {}


@router.get("/hierarchy/recording-servers")
async def get_recording_servers():
    """Get cameras grouped by recording server."""
    provider = get_vms_provider()
    
    if hasattr(provider, 'get_cameras_by_recording_server'):
        return await provider.get_cameras_by_recording_server()
    
    return {}


# ─── Dashboard & Health ───────────────────────────────────────────────────────

@router.get("/dashboard")
async def dashboard():
    """
    Get aggregated dashboard data.
    
    Includes:
    - Health metrics
    - Recent events
    - Active incidents count
    - Storage status
    """
    provider = get_vms_provider()
    
    health = await provider.health_check()
    events = await provider.get_events(10)
    
    return {
        **health,
        "recent_events": events,
    }


@router.get("/health")
async def health():
    """
    Get VMS system health status.
    
    Returns camera counts, storage status, and service health.
    """
    provider = get_vms_provider()
    return await provider.health_check()


@router.get("/streams/health")
async def streams_health():
    """Get MediaMTX streaming health."""
    stream_service = get_stream_service()
    return await stream_service.get_all_stream_health()


# ─── Provider Status Endpoint ─────────────────────────────────────────────────

@router.get("/provider")
async def get_provider_info():
    """
    Get current VMS provider status.
    
    Returns detailed information about:
    - Configured provider (from VMS_PROVIDER env var)
    - Active provider instance
    - Connection status
    - Configuration details (non-sensitive)
    
    Use this endpoint to verify the correct provider is active.
    """
    status = get_provider_status()
    
    # Try to get connection status
    try:
        provider = get_vms_provider()
        cameras = await provider.get_cameras()
        status["connected"] = True
        status["camera_count"] = len(cameras)
        status["sample_cameras"] = [
            {"id": c.get("id"), "name": c.get("name")}
            for c in cameras[:5]
        ]
    except VMSProviderError as e:
        status["connected"] = False
        status["connection_error"] = str(e)
    except Exception as e:
        status["connected"] = False
        status["connection_error"] = f"Connection test failed: {str(e)}"
    
    return status


@router.post("/provider/reset")
async def reset_provider_endpoint():
    """
    Reset the VMS provider instance.
    
    This will:
    1. Clear the provider singleton
    2. Clear the config cache
    3. Force re-initialization on next request
    
    Use this after changing VMS configuration.
    """
    reset_provider()
    return {
        "status": "reset",
        "message": "Provider and config cache cleared. Next request will reinitialize.",
    }


@router.get("/provider/config")
async def get_provider_config():
    """
    Get current VMS configuration (non-sensitive).
    
    Shows what configuration values are being used.
    Useful for debugging .env loading issues.
    """
    config = get_vms_config()
    validation = validate_i2v_config()
    
    return {
        "provider": config.provider,
        "i2v": {
            "https_url": config.i2v.https_url,
            "http_url": config.i2v.http_url,
            "base_url": config.i2v.base_url,
            "rtsp_host": config.i2v.rtsp_host,
            "rtsp_port": config.i2v.rtsp_port,
            "username": config.i2v.username,
            "password_set": bool(config.i2v.password),
            "verify_ssl": config.i2v.verify_ssl,
            "timeout": config.i2v.timeout,
        },
        "mediamtx": {
            "api_url": config.mediamtx.api_url,
            "webrtc_url": config.mediamtx.webrtc_url,
            "hls_url": config.mediamtx.hls_url,
            "enabled": config.mediamtx.enabled,
            "auto_register": config.mediamtx.auto_register,
        },
        "sync": {
            "interval_seconds": config.sync_interval_seconds,
            "auto_sync_on_startup": config.auto_sync_on_startup,
        },
        "validation": validation,
    }


# ─── MediaMTX Management Endpoints ────────────────────────────────────────────

@router.get("/mediamtx/health")
async def mediamtx_health():
    """
    Get MediaMTX server health status.
    
    Returns:
    - Connection status
    - Number of registered paths
    - Number of active streams
    """
    mediamtx = get_mediamtx_manager()
    return await mediamtx.health_check()


@router.get("/mediamtx/paths")
async def list_mediamtx_paths():
    """
    List all registered MediaMTX paths.
    
    Returns list of paths with:
    - name: Path name
    - source: RTSP source URL
    - ready: Whether stream is active
    - readers: Number of connected viewers
    """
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
    name: str = Query(..., description="Path name (e.g., 'camera_101')"),
    source: str = Query(..., description="RTSP source URL"),
    on_demand: bool = Query(default=True, description="Start source on first reader"),
):
    """
    Add a new stream path to MediaMTX.
    
    This registers an RTSP source that MediaMTX will proxy.
    
    Example:
        POST /api/vms/mediamtx/paths?name=camera_101&source=rtsp://admin:pass@192.168.1.100/stream
    """
    mediamtx = get_mediamtx_manager()
    
    if not mediamtx.enabled:
        raise HTTPException(status_code=503, detail="MediaMTX is disabled")
    
    success = await mediamtx.add_path(name, source, source_on_demand=on_demand)
    
    if success:
        return {
            "status": "created",
            "path": name,
            "source": source,
            "webrtc_url": mediamtx.get_webrtc_url(name),
            "whep_url": mediamtx.get_whep_url(name),
            "hls_url": mediamtx.get_hls_url(name),
        }
    else:
        raise HTTPException(status_code=500, detail="Failed to add path to MediaMTX")


@router.delete("/mediamtx/paths/{name}")
async def remove_mediamtx_path(name: str):
    """
    Remove a stream path from MediaMTX.
    """
    mediamtx = get_mediamtx_manager()
    
    if not mediamtx.enabled:
        raise HTTPException(status_code=503, detail="MediaMTX is disabled")
    
    success = await mediamtx.remove_path(name)
    
    return {
        "status": "removed" if success else "not_found",
        "path": name,
    }


@router.get("/mediamtx/paths/{name}")
async def get_mediamtx_path(name: str):
    """
    Get details of a specific MediaMTX path.
    """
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
    """
    Test a MediaMTX path by checking if it's ready.
    
    Returns stream URLs and readiness status.
    """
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
        "test_urls": {
            "webrtc_player": f"http://localhost:8889/{path.name}",
            "whep_endpoint": mediamtx.get_whep_url(path.name),
            "hls_playlist": mediamtx.get_hls_url(path.name),
            "rtsp_stream": f"rtsp://localhost:8554/{path.name}",
        },
        "hint": "Open webrtc_player URL in browser to test playback",
    }


# ─── WebSocket ────────────────────────────────────────────────────────────────

@router.websocket("/ws/events")
async def vms_events_websocket(websocket: WebSocket):
    """
    WebSocket endpoint for real-time VMS events.
    
    Broadcasts:
    - New camera events
    - Camera status changes
    - Incident updates
    """
    await event_broadcaster.connect(websocket)
    try:
        while True:
            # Keep connection alive, handle client messages
            data = await websocket.receive_text()
            logger.debug(f"WS received: {data}")
    except WebSocketDisconnect:
        event_broadcaster.disconnect(websocket)
    except Exception as e:
        logger.error(f"WebSocket error: {e}")
        event_broadcaster.disconnect(websocket)


# ─── Camera Sync Endpoint ─────────────────────────────────────────────────────

@router.post("/sync")
async def sync_cameras(
    service: CameraService = Depends(get_camera_service),
    # db: AsyncSession = Depends(get_db),
):
    """
    Sync cameras from provider to database and MediaMTX.
    
    This endpoint triggers a sync operation that:
    1. Fetches all cameras from the configured VMS provider
    2. Creates/updates cameras in the local database
    3. Creates camera groups as needed
    4. Registers streams with MediaMTX
    """
    print("Syncing cameras from provider...")
    provider = get_vms_provider()
    stream_service = get_stream_service()

    # print(",,,",stream_service)
    
    # Get cameras from provider
    # provider_cameras = await provider.get_cameras()

    provider_cameras = await provider.get_cameras_with_details2()

    print("***********",provider_cameras[:4])
    
    # Sync to database
    db_stats = await service.sync_from_provider(
        provider_name=getattr(provider, 'provider_name', 'mock'),
        provider_cameras=provider_cameras,
    )
    
    # Register with MediaMTX
    stream_stats = await stream_service.mediamtx.register_cameras(provider_cameras)
    
    return {
        "status": "success",
        "provider": getattr(provider, 'provider_name', 'mock'),
        "database": db_stats,
        "streams1": stream_stats,
    }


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

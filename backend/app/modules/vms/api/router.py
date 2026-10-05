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

from app.deps import require_admin_role
import logging
from select import select
from sqlite3 import IntegrityError
import time
from datetime import datetime, timedelta, timezone
from typing import Optional
from uuid import UUID
from sqlalchemy import select as sa_select
from sqlalchemy import func

# from backend.app.integrations.sms import service
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    Request,
    Response,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from app.models import Asset, VMSCamera
import httpx
from app.modules.vms.schemas.camera import CameraLocationUpdate
from sqlalchemy.ext.asyncio import AsyncSession
from datetime import datetime, timezone
from app.database import get_db

from ..adapters import VMSProviderError
from app import audit
from app.deps import get_current_user_claims, session_user_id
from ..schemas import (
    BookmarkCreateRequest,
    BookmarkUpdateRequest,
    BookmarkResponse,
    CameraCatalogCountsResponse,
    CameraCatalogResponse,
    CameraSelectionBulkRequest,
    CameraSelectFromCatalogRequest,
    IncidentCreate,
    IncidentUpdate,
    IncidentResponse,
    IncidentDetailResponse,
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
    SyncService,
    VMSConfigurationService,
    VMSService,
    get_mediamtx_manager,
    get_stream_service,
)
from ..services.event_service import event_broadcaster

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


def _require_admin(claims: dict) -> None:
    role = str(claims.get("role", "")).upper()
    if role != "ADMIN":
        raise HTTPException(status_code=403, detail="Forbidden: admin role required")


def _parse_camera_uuid(camera_id: str) -> UUID:
    try:
        return UUID(camera_id)
    except (ValueError, TypeError):
        raise HTTPException(status_code=400, detail="camera_id must be a valid UUID")


# ═════════════════════════════════════════════════════════════════════════════
# Cameras
# ═════════════════════════════════════════════════════════════════════════════


@router.get("/cameras")
async def list_cameras(
    status: Optional[str] = Query(default=None),
    group_id: Optional[str] = Query(default=None),
    config_id: Optional[UUID] = Query(default=None, description="VMS Configuration ID"),
    provider: Optional[str] = Query(default=None, description="Provider name"),
    cameras_service: CameraService = Depends(get_camera_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    """List cameras from the local database.

    Runtime camera listing never contacts i2V. Data is populated via
    the POST /api/vms/sync endpoint.
    """
    group_uuid = UUID(group_id) if group_id else None
    cameras = await cameras_service.get_cameras(
        group_id=group_uuid,
        status=status,
        provider=provider,
        config_id=config_id,
        is_selected=True,
    )
    logger.info("Returned %d managed cameras from database", len(cameras))
    return cameras


@router.get("/cameras/catalog", response_model=CameraCatalogResponse)
async def list_camera_catalog(
    config_id: Optional[UUID] = Query(default=None, description="VMS Configuration ID"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=500),
    search: Optional[str] = Query(default=None),
    provider: Optional[str] = Query(default=None, description="Provider name (fallback if config_id not provided)"),
    status: Optional[str] = Query(default=None, description="Filter by camera status"),
    is_selected: Optional[bool] = Query(default=None, description="Filter by managed/unmanaged state"),
    cameras_service: CameraService = Depends(get_camera_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    """Get provider camera catalog from Redis with pagination and search."""
    return await cameras_service.get_catalog(
        config_id=config_id,
        page=page,
        page_size=page_size,
        search=search,
        provider=provider,
        status=status,
        is_selected=is_selected,
    )


@router.get("/cameras/catalog/counts", response_model=CameraCatalogCountsResponse)
async def get_camera_catalog_counts(
    provider: Optional[str] = Query(default=None),
    config_id: Optional[UUID] = Query(default=None),
    cameras_service: CameraService = Depends(get_camera_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    return await cameras_service.get_catalog_counts(provider=provider, config_id=config_id)


@router.post("/cameras/{camera_id}/select")
async def select_camera(
    camera_id: str,
    cameras_service: CameraService = Depends(get_camera_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    _require_admin(claims)
    camera_uuid = _parse_camera_uuid(camera_id)
    updated = await cameras_service.set_camera_selected(camera_uuid, True)
    if updated is None:
        raise HTTPException(status_code=404, detail="Camera not found")
    return updated


@router.delete("/cameras/{camera_id}/select")
async def deselect_camera(
    camera_id: str,
    cameras_service: CameraService = Depends(get_camera_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    _require_admin(claims)
    camera_uuid = _parse_camera_uuid(camera_id)
    updated = await cameras_service.set_camera_selected(camera_uuid, False)
    if updated is None:
        raise HTTPException(status_code=404, detail="Camera not found")
    return updated


@router.put("/cameras/selection")
async def replace_camera_selection(
    payload: CameraSelectionBulkRequest,
    cameras_service: CameraService = Depends(get_camera_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    _require_admin(claims)
    try:
        return await cameras_service.replace_selection(payload.camera_ids)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/cameras/select-from-catalog")
async def select_camera_from_catalog(
    payload: CameraSelectFromCatalogRequest,
    cameras_service: CameraService = Depends(get_camera_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    """Select a camera from provider catalog and create managed camera in DB."""
    _require_admin(claims)
    try:
        camera = await cameras_service.select_from_catalog(
            config_id=payload.config_id,
            provider_camera_id=payload.provider_camera_id,
            camera_data=payload.camera_data,
        )
        if camera is None:
            raise HTTPException(status_code=404, detail="Camera not found in catalog")
        return camera
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        logger.error("Failed to select camera from catalog: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to select camera")


# @router.post("/cameras/select-from-catalog")
# async def select_from_catalog(
#     self,
#     config_id,
#     provider_camera_id,
#     camera_data,
# ):
#     try:
#         provider_camera_id = str(provider_camera_id)

#         # ---------------------------------------------------------
#         # 1. Check whether the camera already exists
#         # ---------------------------------------------------------
#         result = await self.db.execute(
#             select(VMSCamera).where(
#                 VMSCamera.provider == "i2v",
#                 VMSCamera.provider_camera_id == provider_camera_id,
#             )
#         )

#         camera = result.scalar_one_or_none()

#         # ---------------------------------------------------------
#         # 2. Camera already exists
#         # ---------------------------------------------------------
#         if camera:
#             camera.is_selected = True

#             await self.db.commit()
#             await self.db.refresh(camera)

#             return camera

#         # ---------------------------------------------------------
#         # 3. Create Asset
#         # ---------------------------------------------------------
#         camera_name = (
#             camera_data.get("name")
#             or f"Camera {provider_camera_id}"
#         )

#         asset = Asset(
#             name=camera_name,
#             type="CAMERA",
#             status="ACTIVE",
#         )

#         self.db.add(asset)

#         # Flush so PostgreSQL generates asset.id
#         await self.db.flush()

#         # ---------------------------------------------------------
#         # 4. Create VMSCamera linked to Asset
#         # ---------------------------------------------------------
#         camera = VMSCamera(
#             asset_id=asset.id,
#             provider="i2v",
#             provider_camera_id=provider_camera_id,
#             name=camera_name,
#             is_selected=True,
#             status="unknown",
#         )

#         self.db.add(camera)

#         # ---------------------------------------------------------
#         # 5. Save both Asset + VMSCamera
#         # ---------------------------------------------------------
#         await self.db.commit()

#         # Load generated fields
#         await self.db.refresh(camera)

#         return camera

#     except IntegrityError:
#         await self.db.rollback()
#         raise

#     except Exception:
#         await self.db.rollback()
#         raise

    # return camera
    # except ValueError as exc:
    #     raise HTTPException(status_code=400, detail=str(exc))
    # except Exception as exc:
    #     logger.error("Failed to select camera from catalog: %s", exc)
    #     raise HTTPException(status_code=500, detail="Failed to select camera")


@router.get("/cameras/{camera_id}")
async def get_camera(
    camera_id: str,
    service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(get_current_user_claims),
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
    service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(get_current_user_claims),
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
    cameras_service: CameraService = Depends(get_camera_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    """Return a live stream descriptor for the camera."""
    camera_uuid = _parse_camera_uuid(camera_id)
    camera = await cameras_service.get_camera(camera_uuid)
    if not camera or not camera.is_selected:
        raise HTTPException(status_code=404, detail="Managed camera not found")
    try:
        return await service.get_live_stream(camera_id)
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)


@router.get("/cameras/{camera_id}/stream")
async def get_stream_urls(
    camera_id: str,
    cameras_service: CameraService = Depends(get_camera_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    """All MediaMTX streaming URLs (WebRTC + HLS) for a camera."""
    camera_uuid = _parse_camera_uuid(camera_id)
    camera = await cameras_service.get_camera(camera_uuid)
    if not camera or not camera.is_selected:
        raise HTTPException(status_code=404, detail="Managed camera not found")

    stream_service = get_stream_service()
    return await stream_service.get_stream(camera_id)


@router.post("/cameras/{camera_id}/stream/webrtc")
async def create_webrtc_session(
    camera_id: str,
    cameras_service: CameraService = Depends(get_camera_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    """Create a WebRTC streaming session."""
    camera_uuid = _parse_camera_uuid(camera_id)
    camera = await cameras_service.get_camera(camera_uuid)
    if not camera or not camera.is_selected:
        raise HTTPException(status_code=404, detail="Managed camera not found")

    stream_service = get_stream_service()
    return await stream_service.create_webrtc_session(camera_id)


@router.get("/cameras/{camera_id}/stream/health")
async def get_stream_health(
    camera_id: str,
    cameras_service: CameraService = Depends(get_camera_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    """Per-camera MediaMTX stream health."""
    camera_uuid = _parse_camera_uuid(camera_id)
    camera = await cameras_service.get_camera(camera_uuid)
    if not camera or not camera.is_selected:
        raise HTTPException(status_code=404, detail="Managed camera not found")

    stream_service = get_stream_service()
    return await stream_service.get_stream_health(camera_id)


@router.get("/streams/health")
async def streams_health(claims: dict = Depends(get_current_user_claims)):
    """Aggregate MediaMTX streaming health."""
    stream_service = get_stream_service()
    return await stream_service.get_all_stream_health()


# ═════════════════════════════════════════════════════════════════════════════
# Milestone WebRTC Signalling Proxy
# ─────────────────────────────────────────────────────────────────────────────
# The browser NEVER receives a Milestone token.  These three endpoints are
# thin signalling proxies; FastAPI only forwards SDP + ICE, never media.
#
# Browser ↓ POST  /cameras/{id}/live              → get_live_stream()
# Browser ↓ PATCH /cameras/{id}/webrtc/answer     → patch_webrtc_answer()
# Browser ↓ POST  /cameras/{id}/webrtc/ice        → post_ice_candidates()
# Browser ↓ GET   /cameras/{id}/webrtc/ice        → get_ice_candidates()
# ═════════════════════════════════════════════════════════════════════════════


@router.patch("/cameras/{camera_id}/webrtc/answer")
async def milestone_patch_webrtc_answer(
    camera_id: str,
    session_id: str = Query(..., description="WebRTC session ID from Milestone"),
    answer_sdp: str = Query(None, description="SDP answer from browser"),
    service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(get_current_user_claims),
):
    """
    Forward the browser's SDP answer to the Milestone API Gateway.

    It is a transparent proxy: FastAPI passes the answer SDP to
    Milestone and returns the response — media packets never pass
    through this server.
    """
    from ..adapters.milestone_provider import MilestoneProvider
    from ..adapters.milestone_client import MilestoneClientError

    try:
        provider, _, _ = await service.get_provider_and_camera(camera_id)
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)

    if not isinstance(provider, MilestoneProvider):
        raise HTTPException(
            status_code=400,
            detail="WebRTC answer endpoint is only valid for the Milestone provider.",
        )

    try:
        result = await provider.patch_webrtc_answer(session_id, answer_sdp or "")
        return result
    except MilestoneClientError as exc:
        raise HTTPException(status_code=502, detail=str(exc))


@router.post("/cameras/{camera_id}/webrtc/ice")
async def milestone_post_ice_candidates(
    camera_id: str,
    body: dict,
    service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(get_current_user_claims),
):
    """
    Forward ICE candidates from the browser to the Milestone API Gateway.

    Expected body::

        {
          "sessionId":     "...",
          "iceCandidates": [{"candidate": "...", ...}, ...]
        }

    Media packets never pass through this server.
    """
    from ..adapters.milestone_provider import MilestoneProvider
    from ..adapters.milestone_client import MilestoneClientError

    try:
        provider, _, _ = await service.get_provider_and_camera(camera_id)
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)

    if not isinstance(provider, MilestoneProvider):
        raise HTTPException(
            status_code=400,
            detail="WebRTC ICE endpoint is only valid for the Milestone provider.",
        )

    session_id = body.get("sessionId", "")
    candidates: list = body.get("iceCandidates", [])

    if not session_id:
        raise HTTPException(status_code=400, detail="sessionId is required.")

    try:
        result = await provider.post_ice_candidates(session_id, candidates)
        return result
    except MilestoneClientError as exc:
        raise HTTPException(status_code=502, detail=str(exc))


@router.get("/cameras/{camera_id}/webrtc/ice")
async def milestone_get_ice_candidates(
    camera_id: str,
    session_id: str = Query(..., description="WebRTC session ID from Milestone"),
    service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(get_current_user_claims),
):
    """
    Poll Milestone for ICE candidates it has gathered for the session.

    Media packets never pass through this server.
    """
    from ..adapters.milestone_provider import MilestoneProvider
    from ..adapters.milestone_client import MilestoneClientError

    try:
        provider, _, _ = await service.get_provider_and_camera(camera_id)
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)

    if not isinstance(provider, MilestoneProvider):
        raise HTTPException(
            status_code=400,
            detail="WebRTC ICE endpoint is only valid for the Milestone provider.",
        )

    try:
        candidates = await provider.get_ice_candidates(session_id)
        return {"sessionId": session_id, "iceCandidates": candidates}
    except MilestoneClientError as exc:
        raise HTTPException(status_code=502, detail=str(exc))


# ═════════════════════════════════════════════════════════════════════════════
# Snapshots
# ═════════════════════════════════════════════════════════════════════════════


@router.get("/cameras/{camera_id}/snapshot")
async def get_snapshot(
    camera_id: str,
    format: str = Query(default="url", pattern="^(url|base64|raw)$"),
    service: VMSService = Depends(get_vms_service_dep),
    cameras_service: CameraService = Depends(get_camera_service_dep), _auth_claims: dict = Depends(get_current_user_claims),
):
    """Capture a snapshot from the camera."""
    from uuid import UUID as _UUID
    # Verify camera exists in database
    try:
        cam_uuid = _UUID(camera_id)
        cam = await cameras_service.get_camera(cam_uuid)
    except (ValueError, TypeError):
        cam = None
    if not cam:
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
            headers={"Content-Disposition": f'inline; filename="{filename}"'},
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
    service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(get_current_user_claims),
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
    speed: Optional[float] = Query(1.0, description="Playback speed multiplier"),
    service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(get_current_user_claims),
):
    """Playback URL for a time range.

    The i2V provider returns recording URLs with embedded credentials
    (http://user:pass@host/...). Browsers reject fetch() requests to URLs
    containing credentials (per Fetch spec). This endpoint strips credentials
    and returns a backend proxy URL that authenticates on behalf of the browser.
    """
    try:
        # ISO8601 parsing helper for 'Z'
        start_clean = start.replace("Z", "+00:00") if start.endswith("Z") else start
        end_clean = end.replace("Z", "+00:00") if end.endswith("Z") else end
        start_dt = datetime.fromisoformat(start_clean)
        end_dt = datetime.fromisoformat(end_clean)
        
        logger.info(
            "[PLAYBACK][Router] Incoming request: camera=%s, start=%s, end=%s, speed=%s",
            camera_id, start, end, speed,
        )
        
        result = await service.get_playback_url(camera_id, start_dt, end_dt, speed=speed or 1.0)
        
        logger.info("[PLAYBACK][Router] Service returned result")
        
        # If the active provider returned a WebRTC session descriptor (Milestone),
        # return the signalling parameters directly to the frontend.
        if isinstance(result, dict) and (result.get("protocol") == "WebRTC" or result.get("offer_sdp")):
            logger.info("[PLAYBACK][Router] Returning WebRTC playback session descriptor")
            return {
                "camera_id": camera_id,
                "provider": result.get("provider", "milestone"),
                "session_id": result.get("session_id"),
                "offer_sdp": result.get("offer_sdp"),
                "ice_servers": result.get("ice_servers", []),
                "protocol": "WebRTC",
                "playback_url": "",
                "start": start,
                "end": end,
                "playback_time": result.get("playback_time") or start,
            }

        # result is a dict with playback_url and optional session metadata (i2V)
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
                "start=%s, end=%s",
                camera_id, start, end,
            )
            raise HTTPException(
                status_code=404,
                detail="Playback URL not available. Check logs for details."
            )

        # Convert the raw i2V URL to a backend proxy URL.
        # Browsers cannot fetch URLs with embedded credentials (http://user:pass@host).
        # The proxy endpoint authenticates with i2V on behalf of the browser.
        from urllib.parse import quote
        proxy_url = f"/api/vms/playback-stream?url={quote(playback_url, safe='')}"

        response_payload = {
            "camera_id": camera_id,
            "playback_url": proxy_url,
            "start": start,
            "end": end,
            "session_id": session_id,
            "seek_time_seconds": seek_time_seconds,
            "duration_minutes": duration_minutes,
        }

        logger.info("[PLAYBACK][Router] Playback URL generated successfully")
        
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


@router.get("/playback-stream")
async def playback_stream_proxy(
    request: Request,
    url: str = Query(..., description="Original i2V recording URL (may contain credentials)"),
):
    """Proxy for i2V recording playback streams.

    Browsers reject fetch() requests to URLs containing embedded credentials
    (http://user:pass@host/path) per the Fetch specification. This endpoint
    acts as a transparent streaming proxy: the backend authenticates with i2V
    and streams the .ts recording data back to the browser.

    Supports HTTP Range requests for seeking within recordings.
    """
    if not url:
        raise HTTPException(status_code=400, detail="Missing url parameter")

    logger.info("[PLAYBACK-PROXY] Streaming: %s", url.split("@")[-1] if "@" in url else url)

    try:
        req_headers = {}
        if "range" in request.headers:
            req_headers["Range"] = request.headers["range"]

        client = httpx.AsyncClient(timeout=httpx.Timeout(300.0, connect=10.0), follow_redirects=True)
        req = client.build_request("GET", url, headers=req_headers)
        response = await client.send(req, stream=True)

        if response.status_code not in (200, 206):
            await response.aclose()
            await client.aclose()
            raise HTTPException(
                status_code=response.status_code,
                detail=f"Recording server returned {response.status_code}",
            )

        # Determine content type from response or default to MPEG-TS
        content_type = response.headers.get("content-type", "video/mp2t")

        headers: dict[str, str] = {
            "Content-Type": content_type,
            "Accept-Ranges": "bytes",
            "Access-Control-Allow-Origin": "*",
        }

        # Forward content-length if available
        content_length = response.headers.get("content-length")
        if content_length:
            headers["Content-Length"] = content_length

        # Forward content-range for partial content responses
        content_range = response.headers.get("content-range")
        if content_range:
            headers["Content-Range"] = content_range

        async def stream_response():
            try:
                async for chunk in response.aiter_bytes(chunk_size=65536):
                    yield chunk
            finally:
                await response.aclose()
                await client.aclose()

        return StreamingResponse(
            stream_response(),
            status_code=response.status_code,
            headers=headers,
            media_type=content_type,
        )

    except httpx.ConnectError as e:
        logger.error("[PLAYBACK-PROXY] Connection failed: %s", e)
        raise HTTPException(status_code=502, detail="Cannot reach recording server")
    except httpx.TimeoutException:
        logger.error("[PLAYBACK-PROXY] Timeout")
        raise HTTPException(status_code=504, detail="Recording server timeout")
    except HTTPException:
        raise
    except Exception as e:
        logger.error("[PLAYBACK-PROXY] Unexpected error: %s", e)
        raise HTTPException(status_code=500, detail="Proxy error")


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
    cameraId: str = Query(..., description="Camera UUID or provider camera ID"),
    startTime: float = Query(..., description="Start timestamp (seconds or milliseconds since epoch)"),
    EndTime: float = Query(..., description="End timestamp (seconds or milliseconds since epoch)"),
    fileFormat: str = Query(default="mp4", pattern="^(mp4)$"),
    service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(get_current_user_claims),
):
    """Export a recording clip for a given camera and time range.

    Reuses the same camera resolution and provider flow as the playback
    endpoint. The provider's GetExportVideoUrl is called with Unix seconds.

    Accepts timestamps in either seconds or milliseconds (auto-detected).
    """
    # ── Normalize timestamps (accept both seconds and milliseconds) ────────
    def _normalize_ts(value: float) -> datetime:
        """Convert a numeric timestamp to a timezone-aware datetime.

        Heuristic: if the value is larger than 1e12 it's milliseconds.
        """
        if value > 1e12:
            value = value / 1000.0
        if value < 0 or value > 4102444800:  # year 2100 cap
            raise ValueError(f"Timestamp out of valid range: {value}")
        return datetime.fromtimestamp(value, tz=timezone.utc)

    try:
        start_dt = _normalize_ts(startTime)
        end_dt = _normalize_ts(EndTime)
    except (ValueError, OSError, OverflowError) as e:
        raise HTTPException(status_code=400, detail=f"Invalid timestamp: {e}")

    if end_dt <= start_dt:
        raise HTTPException(
            status_code=400,
            detail="End time must be after start time",
        )

    logger.info(
        "[EXPORT][Router] Export requested | Camera: %s | Start: %s | End: %s | Format: %s",
        cameraId, start_dt.isoformat(), end_dt.isoformat(), fileFormat,
    )

    try:
        result = await service.export_recording(cameraId, start_dt, end_dt, fileFormat)
        logger.info("[EXPORT][Router] Export completed | Result: %r", result)
        if isinstance(result, dict) and result.get("export_url"):
            raw_url = result["export_url"]
            from urllib.parse import quote
            result["export_url"] = f"/api/vms/download?url={quote(raw_url, safe='')}"
            result["raw_export_url"] = raw_url
        return result
    except VMSProviderError as exc:
        logger.error("[EXPORT][Router] Provider error: %s", exc)
        _raise_provider_unavailable(exc)
    except HTTPException:
        raise
    except Exception as e:
        logger.error("[EXPORT][Router] Unexpected error: %s", e, exc_info=True)
        raise HTTPException(
            status_code=500,
            detail="Export failed. Please try again or check server logs.",
        )




@router.get("/download")
async def download_export(url: str = Query(..., description="Export video URL from provider"), _auth_claims: dict = Depends(get_current_user_claims)):
    """Download an exported video file.

    Proxies the download from the provider's export URL to the browser as a
    streaming attachment. This handles cases where the provider server is only
    reachable from the backend network.

    Does NOT forward Content-Length from upstream to avoid mismatch errors
    when the provider uses chunked transfer encoding.
    """
    if not url:
        raise HTTPException(status_code=400, detail="Missing url parameter")

    logger.info("[EXPORT-DOWNLOAD] Streaming: %s", url.split("@")[-1] if "@" in url else url)

    try:
        # Use verify=False for self-signed certs common in enterprise VMS setups
        client = httpx.AsyncClient(
            timeout=httpx.Timeout(300.0, connect=15.0),
            follow_redirects=True,
            verify=False,
        )
        req = client.build_request("GET", url)
        response = await client.send(req, stream=True)

        if response.status_code not in (200, 206):
            body = await response.aread()
            await response.aclose()
            await client.aclose()
            logger.error(
                "[EXPORT-DOWNLOAD] Provider returned %d: %s",
                response.status_code, body[:500],
            )
            raise HTTPException(
                status_code=response.status_code,
                detail=f"Export server returned {response.status_code}",
            )

        # Extract filename from URL path
        from urllib.parse import urlparse
        path = urlparse(url).path
        filename = path.split("/")[-1] if path else "export.mp4"
        if not filename or "." not in filename:
            filename = "export.mp4"

        content_type = response.headers.get("content-type", "video/mp4")

        # Intentionally omit Content-Length — the upstream may use chunked
        # encoding or report an inaccurate length. The browser handles
        # streaming downloads without it.
        headers: dict[str, str] = {
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "no-cache",
        }

        async def stream_response():
            try:
                async for chunk in response.aiter_bytes(chunk_size=65536):
                    yield chunk
            finally:
                await response.aclose()
                await client.aclose()

        return StreamingResponse(
            stream_response(),
            status_code=200,
            headers=headers,
            media_type=content_type,
        )

    except httpx.ConnectError as e:
        logger.error("[EXPORT-DOWNLOAD] Connection failed: %s", e)
        raise HTTPException(status_code=502, detail="Cannot reach export server")
    except httpx.TimeoutException:
        logger.error("[EXPORT-DOWNLOAD] Timeout")
        raise HTTPException(status_code=504, detail="Export server timeout")
    except HTTPException:
        raise
    except Exception as e:
        logger.error("[EXPORT-DOWNLOAD] Unexpected error: %s", e, exc_info=True)
        raise HTTPException(status_code=500, detail="Download proxy error")

@router.get("/exports/{export_id}")
async def get_export_status(
    export_id: str,
    service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(get_current_user_claims),
):
    """Status of an export job."""
    try:
        return await service.get_export_status(export_id)
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)


@router.delete("/exports/{export_id}")
async def cancel_export(
    export_id: str,
    service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(get_current_user_claims),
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
# Bookmarks (Milestone XProtect)
# ═════════════════════════════════════════════════════════════════════════════


@router.get("/bookmarks", response_model=list[BookmarkResponse])
async def get_bookmarks(
    hours: int = Query(default=24, ge=1, le=8760, description="Hours to look back"),
    camera_id: Optional[str] = Query(default=None, description="Optional C2 camera UUID to filter by"),
    service: VMSService = Depends(get_vms_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    """List or search bookmarks within the specified time range."""
    try:
        return await service.get_bookmarks(hours=hours, camera_id=camera_id)
    except NotImplementedError:
        raise HTTPException(
            status_code=501,
            detail="Bookmarks are only supported on Milestone VMS.",
        )
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)


@router.post("/bookmarks", response_model=BookmarkResponse)
async def create_bookmark(
    payload: BookmarkCreateRequest,
    service: VMSService = Depends(get_vms_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    """Create a new bookmark in Milestone XProtect."""
    try:
        username = claims.get("username") or claims.get("sub")
        return await service.create_bookmark(
            camera_id=payload.camera_id,
            header=payload.header,
            description=payload.description,
            time_begin=payload.time_begin,
            time_end=payload.time_end,
            time_triggered=payload.time_triggered,
            user=username,
        )
    except NotImplementedError:
        raise HTTPException(
            status_code=501,
            detail="Bookmarks are only supported on Milestone VMS.",
        )
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)


@router.put("/bookmarks/{bookmark_id}", response_model=BookmarkResponse)
async def update_bookmark(
    bookmark_id: str,
    payload: BookmarkUpdateRequest,
    service: VMSService = Depends(get_vms_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    """Update an existing bookmark in Milestone XProtect."""
    try:
        return await service.update_bookmark(
            bookmark_id=bookmark_id,
            camera_id=payload.camera_id,
            header=payload.header,
            description=payload.description,
            time_begin=payload.time_begin,
            time_end=payload.time_end,
            time_triggered=payload.time_triggered,
        )
    except NotImplementedError:
        raise HTTPException(
            status_code=501,
            detail="Bookmarks are only supported on Milestone VMS.",
        )
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)


@router.delete("/bookmarks/{bookmark_id}")
async def delete_bookmark(
    bookmark_id: str,
    service: VMSService = Depends(get_vms_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    """Delete a bookmark from Milestone XProtect."""
    try:
        await service.delete_bookmark(bookmark_id=bookmark_id)
        return {"ok": True, "id": bookmark_id}
    except NotImplementedError:
        raise HTTPException(
            status_code=501,
            detail="Bookmarks are only supported on Milestone VMS.",
        )
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)



# ═════════════════════════════════════════════════════════════════════════════
# PTZ
# ═════════════════════════════════════════════════════════════════════════════


@router.post("/cameras/{camera_id}/ptz")
async def ptz_control(
    camera_id: str,
    command: PTZCommand,
    service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(get_current_user_claims),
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
        _auth_claims: dict = Depends(get_current_user_claims),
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
    service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(get_current_user_claims),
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
    service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(get_current_user_claims),
):
    """Go to a PTZ preset."""
    try:
        return await service.ptz(camera_id, "preset", preset_id=preset_id)
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)


@router.get("/cameras/{camera_id}/ptz/status")
async def get_ptz_status(
    camera_id: str,
    service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(get_current_user_claims),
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
    config_id: Optional[UUID] = Query(default=None, description="Filter by VMS Configuration ID"),
    service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(get_current_user_claims),
):
    """Recent VMS events with optional filters."""
    try:
        events = await service.get_events(limit, config_id=config_id)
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


@router.post("/events/sync")
async def sync_events(
    config_id: Optional[UUID] = Query(default=None, description="Optional VMS Configuration ID"),
    limit: int = Query(default=50, le=200),
    service: VMSService = Depends(get_vms_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    """Poll and ingest fresh events/alarms from external VMS providers into the unified alert store."""
    try:
        return await service.sync_events_from_provider(config_id=config_id, limit=limit)
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)


@router.post("/events/{event_id}/acknowledge")
async def acknowledge_event(
    event_id: str,
    user_id: Optional[str] = Query(default=None),
    service: VMSService = Depends(get_vms_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    """Acknowledge an event as the authenticated user.

    The ``user_id`` query parameter is accepted for backward compatibility
    but ignored; a mismatch (other than the legacy default "system") is logged.
    """
    session_user = str(session_user_id(claims))
    if user_id not in (None, "", "system", session_user):
        logger.warning(
            "vms.event.acknowledge query user_id ignored event=%s session_user=%s query_user=%s",
            event_id, session_user, user_id,
        )
    try:
        result = await service.acknowledge_event(event_id, session_user)
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)
    if "error" in result:
        raise HTTPException(status_code=404, detail=result["error"])
    audit.log("vms.event_acknowledge", "vms_event", event_id, {"event_id": event_id})
    return result


@router.post("/events")
async def generate_event(
    camera_id: str = Query(...),
    event_type: str = Query(...),
    severity: str = Query(default="INFO"),
    title: str = Query(...),
    message: Optional[str] = Query(default=None),
    service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(require_admin_role),
):
    """Generate or ingest a custom event into the unified alert system."""
    try:
        return await service.generate_event(
            camera_id=camera_id,
            event_type=event_type,
            severity=severity,
            title=title,
            message=message,
        )
    except VMSProviderError as exc:
        raise HTTPException(status_code=501, detail=str(exc))


# ═════════════════════════════════════════════════════════════════════════════
# Incidents (DB-backed — IncidentService)
# ═════════════════════════════════════════════════════════════════════════════


@router.get("/incidents", response_model=list[IncidentResponse])
async def list_incidents(
    status: Optional[str] = Query(default=None),
    severity: Optional[str] = Query(default=None),
    priority: Optional[str] = Query(default=None),
    camera_id: Optional[UUID] = Query(default=None),
    since: Optional[datetime] = Query(default=None),
    until: Optional[datetime] = Query(default=None),
    incident_number: Optional[str] = Query(default=None),
    assigned_to: Optional[UUID] = Query(default=None),
    sort_by: str = Query(default="created_at"),
    sort_dir: str = Query(default="desc"),
    limit: int = Query(default=50, le=200),
    offset: int = Query(default=0, ge=0),
    service: IncidentService = Depends(get_incident_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    """List incidents with filtering, sorting, and pagination."""
    return await service.get_incidents(
        status=status,
        severity=severity,
        priority=priority,
        camera_id=camera_id,
        since=since,
        until=until,
        incident_number=incident_number,
        assigned_to=assigned_to,
        sort_by=sort_by,
        sort_dir=sort_dir,
        limit=limit,
        offset=offset
    )


@router.post("/incidents", response_model=IncidentResponse)
async def create_incident(
    data: IncidentCreate,
    service: IncidentService = Depends(get_incident_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    """Create a new incident."""
    import uuid
    user_uuid = uuid.UUID(claims["sub"]) if claims.get("sub") else None
    return await service.create_incident(data, created_by=user_uuid)


@router.get("/incidents/{incident_id}", response_model=IncidentDetailResponse)
async def get_incident(
    incident_id: UUID,
    service: IncidentService = Depends(get_incident_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    """Get complete detailed view of a single incident."""
    incident_detail = await service.get_incident_detail(incident_id)
    if not incident_detail:
        raise HTTPException(status_code=404, detail="Incident not found")
    return incident_detail


@router.patch("/incidents/{incident_id}", response_model=IncidentResponse)
async def update_incident(
    incident_id: UUID,
    data: IncidentUpdate,
    service: IncidentService = Depends(get_incident_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    """Update incident status, details, priority, assignment, or add notes."""
    import uuid
    user_uuid = uuid.UUID(claims["sub"]) if claims.get("sub") else None
    incident = await service.update_incident(incident_id, data, user_id=user_uuid)
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found")
    return incident


@router.post("/incidents/{incident_id}/resolve", response_model=IncidentResponse)
async def resolve_incident(
    incident_id: UUID,
    service: IncidentService = Depends(get_incident_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    """Mark incident as resolved."""
    import uuid
    user_uuid = uuid.UUID(claims["sub"]) if claims.get("sub") else None
    incident = await service.resolve_incident(incident_id, user_id=user_uuid)
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found")
    return incident


@router.post("/incidents/{incident_id}/close", response_model=IncidentResponse)
async def close_incident(
    incident_id: UUID,
    service: IncidentService = Depends(get_incident_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    """Mark incident as closed."""
    import uuid
    user_uuid = uuid.UUID(claims["sub"]) if claims.get("sub") else None
    incident = await service.close_incident(incident_id, user_id=user_uuid)
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found")
    return incident


@router.post("/incidents/{incident_id}/reopen", response_model=IncidentResponse)
async def reopen_incident(
    incident_id: UUID,
    service: IncidentService = Depends(get_incident_service_dep),
    claims: dict = Depends(get_current_user_claims),
):
    """Reopen a resolved or closed incident."""
    import uuid
    user_uuid = uuid.UUID(claims["sub"]) if claims.get("sub") else None
    incident = await service.reopen_incident(incident_id, user_id=user_uuid)
    if not incident:
        raise HTTPException(status_code=404, detail="Incident not found")
    return incident


# ═════════════════════════════════════════════════════════════════════════════
# Groups & hierarchy
# ═════════════════════════════════════════════════════════════════════════════


@router.get("/groups")
async def list_groups(
    service: CameraService = Depends(get_camera_service_dep), _auth_claims: dict = Depends(get_current_user_claims),
):
    """Camera groups stored locally."""
    return await service.get_groups()


@router.get("/hierarchy")
async def get_camera_hierarchy(
    service: VMSService = Depends(get_vms_service_dep),
    camera_service: CameraService = Depends(get_camera_service_dep), _auth_claims: dict = Depends(get_current_user_claims),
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
    service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(get_current_user_claims),
):
    """Cameras grouped by management server."""
    try:
        return await service.get_management_servers()
    except VMSProviderError as exc:
        _raise_provider_unavailable(exc)


@router.get("/hierarchy/recording-servers")
async def get_recording_servers(
    service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(get_current_user_claims),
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
    service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(get_current_user_claims),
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
    service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(require_admin_role),
):
    """Non-sensitive snapshot of the active provider."""
    return await service.provider_info()


@router.post("/provider/reset")
async def reset_provider_cache(
    service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(require_admin_role),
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
@router.post("/sync")
async def sync_cameras(
    config_id: Optional[UUID] = Query(default=None, description="VMS Configuration ID to sync"),
    db: AsyncSession = Depends(get_db),
    claims: dict = Depends(get_current_user_claims),
):
    """Sync cameras from the specified (or all enabled) VMS configurations to the local database / Redis catalog.

    Flow:
        1. If config_id is provided, sync that configuration.
        2. If config_id is None, sync all enabled configurations (e.g. i2V and Milestone).
        3. Provider cameras are stored in Redis catalog.
        4. Existing selected cameras in DB are updated (unselected cameras are NOT auto-created in DB).
        5. Selected cameras are reconciled with MediaMTX.
        6. Sync timestamps are recorded.
    """
    # _require_admin(claims)
    started_at = time.perf_counter()
    user_id = claims.get("sub") if isinstance(claims, dict) else None
    logger.info("POST /api/vms/sync received: config_id_scope=%s user=%s", config_id, user_id)

    sync_service = SyncService(db)
    stats = await sync_service.sync_cameras(config_id=config_id)

    if stats.get("status") == "no_configuration":
        raise HTTPException(
            status_code=400 if config_id is None else 404,
            detail="No enabled VMS configuration found." if config_id is None else f"VMS configuration not found or disabled: {config_id}",
        )

    if "error" in stats and stats.get("configs_synced", 0) == 0:
        raise HTTPException(
            status_code=503,
            detail=f"VMS Sync failed: {stats['error']}",
        )

    duration_ms = int((time.perf_counter() - started_at) * 1000)
    catalog_info = stats.get("catalog", {})
    managed_info = stats.get("managed", {})
    stream_info = stats.get("streams", {})

    logger.info(
        "Sync complete: configs_synced=%d catalog_count=%d updated=%d inactive=%d managed=%d expected_paths=%d created_paths=%d removed_paths=%d failures=%d sync_duration_ms=%d",
        stats.get("configs_synced", 0),
        catalog_info.get("count", 0),
        managed_info.get("updated", 0),
        managed_info.get("inactive", 0),
        stream_info.get("managed_camera_count", 0),
        stream_info.get("media_mtx_paths_expected", 0),
        stream_info.get("media_mtx_paths_created", 0),
        stream_info.get("media_mtx_paths_removed", 0),
        stream_info.get("media_mtx_registration_failures", 0),
        duration_ms,
    )

    return {
        "status": "success" if not stats.get("error") else "partial_success",
        "configs_synced": stats.get("configs_synced", 0),
        "catalog_count": catalog_info.get("count", 0),
        "created": 0,
        "updated": managed_info.get("updated", 0),
        "inactive": managed_info.get("inactive", 0),
        "failed": 0,
        "managed_camera_count": stream_info.get("managed_camera_count", 0),
        "media_mtx_paths_expected": stream_info.get("media_mtx_paths_expected", 0),
        "media_mtx_paths_created": stream_info.get("media_mtx_paths_created", 0),
        "media_mtx_paths_removed": stream_info.get("media_mtx_paths_removed", 0),
        "media_mtx_registration_failures": stream_info.get("media_mtx_registration_failures", 0),
        "sync_duration_ms": duration_ms,
        "error": stats.get("error"),
    }

# ═════════════════════════════════════════════════════════════════════════════
# MediaMTX (streaming-server infrastructure)
# ═════════════════════════════════════════════════════════════════════════════


@router.get("/mediamtx/health")
async def mediamtx_health(_auth_claims: dict = Depends(require_admin_role)):
    """MediaMTX server health."""
    return await get_mediamtx_manager().health_check()


@router.get("/mediamtx/paths")
async def list_mediamtx_paths(_auth_claims: dict = Depends(require_admin_role)):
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
    on_demand: bool = Query(default=True), _auth_claims: dict = Depends(require_admin_role),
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
async def remove_mediamtx_path(name: str, _auth_claims: dict = Depends(require_admin_role)):
    """Remove a MediaMTX stream path."""
    mediamtx = get_mediamtx_manager()
    if not mediamtx.enabled:
        raise HTTPException(status_code=503, detail="MediaMTX is disabled")
    removed = await mediamtx.remove_path(name)
    return {"status": "removed" if removed else "not_found", "path": name}


@router.get("/mediamtx/paths/{name}")
async def get_mediamtx_path(name: str, _auth_claims: dict = Depends(require_admin_role)):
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
async def test_mediamtx_path(name: str, _auth_claims: dict = Depends(require_admin_role)):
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

#     provider_cameras = await provider.get_cameras_with_details()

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
    service: VMSConfigurationService = Depends(get_config_service_dep), _auth_claims: dict = Depends(require_admin_role),
):
    """List all VMS configurations (passwords never included)."""
    return await service.list_configurations()

@router.get("/test-connection")
async def test_provider_connection(
    service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(require_admin_role),
):
    """
    Test connection to the configured VMS provider.

    Verifies:
    - Host reachability
    - Authentication
    - REST API availability
    - Camera count

    Does NOT modify the database.
    """
    try:
        provider = await service.get_active_provider()
    except VMSProviderError as exc:
        return {
            "provider": "unknown",
            "status": "error",
            "message": str(exc),
            "details": {},
        }

    from ..services.vms_service import measure_provider_probe

    probe_result = await measure_provider_probe(provider)

    return {
        "provider": getattr(provider, "provider_name", "unknown"),
        "status": "connected" if probe_result["connection_status"] == "ok" else "error",
        "message": (
            f"Connected. {probe_result['camera_count']} cameras discovered."
            if probe_result["connection_status"] == "ok"
            else probe_result.get("error", "Connection failed")
        ),
        "details": probe_result,
    }


@router.get("/configurations/{config_id}", response_model=VMSConfigurationResponse)
async def get_configuration(
    config_id: UUID,
    service: VMSConfigurationService = Depends(get_config_service_dep), _auth_claims: dict = Depends(require_admin_role),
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
    vms_service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(require_admin_role),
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
    vms_service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(require_admin_role),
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
    vms_service: VMSService = Depends(get_vms_service_dep), _auth_claims: dict = Depends(require_admin_role),
):
    """Delete a configuration."""
    if not await service.delete_configuration(config_id):
        raise HTTPException(status_code=404, detail="Configuration not found")
    vms_service.invalidate_cache(str(config_id))
    return {"status": "deleted", "id": str(config_id)}


@router.post("/configurations/{config_id}/test", response_model=VMSConnectionTestResult)
async def test_configuration(
    config_id: UUID,
    service: VMSConfigurationService = Depends(get_config_service_dep), _auth_claims: dict = Depends(require_admin_role),
):
    """Run a rich connection test against a configuration."""
    return await service.test_connection(config_id)


@router.get("/providers", response_model=list[VMSProviderInfo])
async def list_providers(_auth_claims: dict = Depends(require_admin_role)):
    """List every VMS provider type the backend can speak to."""
    return SUPPORTED_PROVIDERS

# reload trigger



# class CameraLocationUpdate(BaseModel):
#     lat: float
#     lon: float


# @router.patch("/cameras/{camera_id}/location")
# async def update_camera_location(
#     camera_id: UUID,
#     payload: CameraLocationUpdate,
#     db: AsyncSession = Depends(get_db),
# ):
#     result = await db.execute(
#         select(VMSCamera).where(
#             VMSCamera.id == camera_id
#         )
#     )
#     print("ddb result", result)

#     camera = result.scalar_one_or_none()

#     if not camera:
#         raise HTTPException(
#             status_code=404,
#             detail="Camera not found",
#         )

#     if not -90 <= payload.lat <= 90:
#         raise HTTPException(
#             status_code=400,
#             detail="Invalid latitude",
#         )

#     if not -180 <= payload.lon <= 180:
#         raise HTTPException(
#             status_code=400,
#             detail="Invalid longitude",
#         )

#     camera.lat = payload.lat
#     camera.lon = payload.lon

#     await db.commit()
#     await db.refresh(camera)

#     return camera


# from sqlalchemy import select
from fastapi import HTTPException

# @router.patch("/cameras/{camera_id}/location")
# async def update_camera_location(
#     camera_id: UUID,
#     payload: CameraLocationUpdate,
#     db: AsyncSession = Depends(get_db),
#     # claims: dict = Depends(get_current_user_claims),
# ):
#     # _require_admin(claims)

#     try:
#         result = await db.execute(
#             sa_select(VMSCamera).where(
#                 VMSCamera.id == camera_id
#             )
#         )
#         print("ddb result", result)

#         camera = result.scalar_one_or_none()

#         if camera is None:
#             raise HTTPException(
#                 status_code=404,
#                 detail="Camera not found",
#             )

#         camera.lat = payload.latitude
#         camera.lon = payload.longitude

#         await db.commit()
#         await db.refresh(camera)

#         return camera

#     except HTTPException:
#         raise

#     except Exception as exc:
#         await db.rollback()
#         logger.exception(
#             "Failed to update camera location: %s",
#             exc,
#         )
#         raise HTTPException(
#             status_code=500,
#             detail="Failed to update camera location",
#         )





@router.patch("/cameras/{camera_id}/location")
async def update_camera_location(
    camera_id: UUID,
    payload: CameraLocationUpdate,
    db: AsyncSession = Depends(get_db), _auth_claims: dict = Depends(require_admin_role),
):
    try:
        # ---------------------------------------------------------
        # 1. Get camera
        # ---------------------------------------------------------
        result = await db.execute(
            sa_select(VMSCamera).where(
                VMSCamera.id == camera_id
            )
        )

        camera = result.scalar_one_or_none()

        if camera is None:
            raise HTTPException(
                status_code=404,
                detail="Camera not found",
            )

        # ---------------------------------------------------------
        # 2. Get the Asset linked to this camera
        # ---------------------------------------------------------
        asset_result = await db.execute(
            sa_select(Asset).where(
                Asset.id == camera.asset_id
            )
        )

        asset = asset_result.scalar_one_or_none()

        if asset is None:
            raise HTTPException(
                status_code=404,
                detail="Asset linked to camera not found",
            )

        # ---------------------------------------------------------
        # 3. Save lat/lon in VMSCamera as well
        # ---------------------------------------------------------
        camera.lat = payload.latitude
        camera.lon = payload.longitude

        # ---------------------------------------------------------
        # 4. Save location in Asset PostGIS POINT
        #
        # IMPORTANT:
        # POINT(longitude latitude)
        # ---------------------------------------------------------
        asset.location = func.ST_SetSRID(
            func.ST_MakePoint(
                payload.longitude,
                payload.latitude,
            ),
            4326,
        )

        # ---------------------------------------------------------
        # 5. Commit
        # ---------------------------------------------------------
        await db.commit()

        await db.refresh(camera)
        await db.refresh(asset)

        return {
            "message": "Camera location updated successfully",
            "camera_id": str(camera.id),
            "asset_id": str(asset.id),
            "latitude": camera.lat,
            "longitude": camera.lon,
        }

    except HTTPException:
        raise

    except Exception as exc:
        await db.rollback()

        logger.exception(
            "Failed to update camera location: %s",
            exc,
        )

        raise HTTPException(
            status_code=500,
            detail="Failed to update camera location",
        )
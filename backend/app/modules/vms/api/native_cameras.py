"""
Native Camera API
=================
Admin-only endpoints for C2-native ONVIF / RTSP cameras under
``/api/vms/native-cameras``.

Listing, deselect (unmanage), hard delete, live playback and delete-impact use
the existing ``/api/vms/cameras/...`` endpoints unchanged.

Responses never contain passwords or credential-bearing URLs; errors are
returned as ``{"code": ..., "message": ...}``.
"""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app import audit
from app.database import get_db
from app.deps import require_admin_role

from ..schemas.native_camera import (
    NativeCameraCreate, NativeCameraResponse, NativeCameraTestResponse, NativeCameraUpdate,
    OnvifConnection, OnvifDiscoverRequest, RtspTestRequest,
)
from ..services.mediamtx_manager import get_mediamtx_manager
from ..services.native_camera_service import NativeCameraError, NativeCameraService, native_schema_ready
from ..services.native_network_policy import is_configured

router = APIRouter(prefix="/api/vms/native-cameras", tags=["vms native cameras"])


def _service(db: AsyncSession = Depends(get_db)) -> NativeCameraService:
    return NativeCameraService(db)


def _http(exc: NativeCameraError) -> HTTPException:
    return HTTPException(status_code=exc.status_code, detail={"code": exc.code, "message": exc.message})


@router.get("/capabilities")
async def capabilities(service: NativeCameraService = Depends(_service), _claims=Depends(require_admin_role)):
    """What the Add Camera dialog needs to know before it is used."""
    return {
        "schema_ready": await native_schema_ready(service.db),
        "allowlist_configured": is_configured(),
        "mediamtx_enabled": get_mediamtx_manager().enabled,
    }


@router.post("/onvif/discover")
async def onvif_discover(payload: OnvifDiscoverRequest, service: NativeCameraService = Depends(_service),
                         _claims=Depends(require_admin_role)):
    """Unicast WS-Discovery probe to one permitted address (no network scanning)."""
    try:
        return await service.discover_onvif(payload.ip_address)
    except NativeCameraError as exc:
        raise _http(exc) from None


@router.post("/onvif/inspect")
async def onvif_inspect(payload: OnvifConnection, service: NativeCameraService = Depends(_service),
                        _claims=Depends(require_admin_role)):
    """Device information and media profiles (credential-free stream paths)."""
    try:
        return await service.inspect_onvif(payload.ip_address, payload.onvif_port, payload.username,
                                           payload.password)
    except NativeCameraError as exc:
        raise _http(exc) from None


@router.post("/rtsp/test")
async def rtsp_test(payload: RtspTestRequest, service: NativeCameraService = Depends(_service),
                    _claims=Depends(require_admin_role)):
    """Probe an RTSP source before saving (DESCRIBE + video track check)."""
    try:
        return await service.test_rtsp(payload.ip_address, payload.rtsp_port, payload.rtsp_url,
                                       payload.rtsp_path, payload.username, payload.password)
    except NativeCameraError as exc:
        raise _http(exc) from None


@router.get("", response_model=list[NativeCameraResponse])
async def list_native_cameras(service: NativeCameraService = Depends(_service), _claims=Depends(require_admin_role)):
    """All native cameras (managed and unmanaged). Before migration: an empty list."""
    if not await native_schema_ready(service.db):
        return []
    try:
        return await service.list()
    except NativeCameraError as exc:
        raise _http(exc) from None


@router.post("", response_model=NativeCameraResponse, status_code=201)
async def create_native_camera(payload: NativeCameraCreate, service: NativeCameraService = Depends(_service),
                               _claims=Depends(require_admin_role)):
    try:
        camera = await service.create(payload)
    except NativeCameraError as exc:
        audit.log("vms.native_camera_create", "camera", None,
                  {"camera_id": payload.camera_id, "code": exc.code}, success=False)
        raise _http(exc) from None
    audit.log("vms.native_camera_create", "camera", str(camera.id),
              {"camera_id": camera.camera_id, "provider": camera.provider, "name": camera.name})
    return camera


@router.get("/{camera_id}", response_model=NativeCameraResponse)
async def get_native_camera(camera_id: UUID, service: NativeCameraService = Depends(_service),
                            _claims=Depends(require_admin_role)):
    try:
        return await service.get(camera_id)
    except NativeCameraError as exc:
        raise _http(exc) from None


@router.put("/{camera_id}", response_model=NativeCameraResponse)
async def update_native_camera(camera_id: UUID, payload: NativeCameraUpdate,
                               service: NativeCameraService = Depends(_service),
                               _claims=Depends(require_admin_role)):
    try:
        camera = await service.update(camera_id, payload)
    except NativeCameraError as exc:
        audit.log("vms.native_camera_update", "camera", str(camera_id), {"code": exc.code}, success=False)
        raise _http(exc) from None
    audit.log("vms.native_camera_update", "camera", str(camera_id),
              {"fields": sorted(f for f in payload.model_fields_set if f != "password"),
               "password_changed": "password" in payload.model_fields_set})
    return camera


@router.post("/{camera_id}/test", response_model=NativeCameraTestResponse)
async def test_native_camera(camera_id: UUID, service: NativeCameraService = Depends(_service),
                             _claims=Depends(require_admin_role)):
    try:
        return await service.test_existing(camera_id)
    except NativeCameraError as exc:
        raise _http(exc) from None

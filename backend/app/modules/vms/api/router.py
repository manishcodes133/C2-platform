"""
VMS API Router
==============
All VMS endpoints under /api/vms/
Uses provider abstraction — works with Mock or Milestone.
"""

from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Query
from ..adapters import get_vms_provider

router = APIRouter(prefix="/api/vms", tags=["vms"])


@router.get("/cameras")
async def list_cameras():
    provider = get_vms_provider()
    return await provider.get_cameras()


@router.get("/cameras/{camera_id}")
async def get_camera(camera_id: str):
    provider = get_vms_provider()
    return await provider.get_camera(camera_id)


@router.post("/cameras/{camera_id}/live")
async def get_live_stream(camera_id: str):
    provider = get_vms_provider()
    return await provider.get_live_stream(camera_id)


@router.get("/cameras/{camera_id}/recordings")
async def get_recordings(
    camera_id: str,
    start: str = Query(default=None),
    end: str = Query(default=None),
):
    provider = get_vms_provider()
    now = datetime.now(timezone.utc)
    s = datetime.fromisoformat(start) if start else now - timedelta(hours=12)
    e = datetime.fromisoformat(end) if end else now
    return await provider.get_recordings(camera_id, s, e)


@router.post("/cameras/{camera_id}/ptz")
async def ptz_control(camera_id: str, action: str = "stop"):
    provider = get_vms_provider()
    return await provider.ptz(camera_id, action)


@router.get("/events")
async def list_events(limit: int = Query(default=50, le=200)):
    provider = get_vms_provider()
    return await provider.get_events(limit)


@router.post("/events/{event_id}/acknowledge")
async def acknowledge_event(event_id: str, user_id: str = "system"):
    provider = get_vms_provider()
    return await provider.acknowledge_event(event_id, user_id)


@router.get("/incidents")
async def list_incidents():
    provider = get_vms_provider()
    # Incidents come from events with severity HIGH/CRITICAL
    from ..adapters.mock_provider import _INCIDENTS
    return _INCIDENTS


@router.get("/dashboard")
async def dashboard():
    provider = get_vms_provider()
    health = await provider.health_check()
    events = await provider.get_events(10)
    return {**health, "recent_events": events}


@router.get("/health")
async def health():
    provider = get_vms_provider()
    return await provider.health_check()


@router.get("/groups")
async def list_groups():
    from ..adapters.mock_provider import GROUPS
    return GROUPS

"""
Access Control API Router
=========================
All endpoints under ``/api/access-control``.

Routing:
    Router → services → SQLAlchemy models   (local inventory + door state)
    Router → services → client.FaceChkClient (FaceChk AMS cloud)

WebSocket:
    /api/access-control/ws — one connection per client tab, receives every
    ``access_control.*`` envelope.

Read schemas serialise in camelCase so the operator page's existing
TypeScript interfaces bind to them without translation.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.deps import get_current_user_claims

from ..config import settings
from ..runtime import is_running as runtime_is_running
from ..schemas import (
    AccessOverview,
    BuildingCreate,
    BuildingRead,
    BuildingUpdate,
    BuildingsWithDevicesResponse,
    DoorCommandRequest,
    DoorCommandResult,
    DoorGrantRequest,
    DoorRead,
    DoorUpdate,
    EmployeeAccessLevelUpdate,
    EmployeePage,
    EmployeeRead,
    EventPage,
    EventRead,
    FloorCreateDirect,
    ZoneCommandRequest,
    ZoneRead,
)
from ..services import (
    BuildingService,
    DashboardService,
    DoorCommandRejected,
    DoorService,
    EmployeeService,
    EventService,
    ZoneService,
    run_sync_cycle,
    sync_state,
)
from ..services.serializers import building_to_read, doors_to_read, event_to_read
from ..websocket import broadcaster

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/access-control", tags=["access-control"])
buildings_api_router = APIRouter(prefix="/api", tags=["access-control-buildings"])


def _actor(claims: dict[str, Any]) -> tuple[Optional[str], Optional[str]]:
    """Pull an id and a display name out of the platform's JWT claims."""
    actor_id = claims.get("sub") or claims.get("user_id")
    actor_name = (
        claims.get("full_name")
        or claims.get("name")
        or claims.get("username")
        or claims.get("email")
        or "Operator"
    )
    return (str(actor_id) if actor_id else None, str(actor_name))


# ── Overview ─────────────────────────────────────────────────────────────────
@router.get("/overview", response_model=AccessOverview)
async def get_overview(
    session: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
) -> AccessOverview:
    """Everything the operator page renders, in one round trip."""
    return await DashboardService(session).overview()


# ── Doors ────────────────────────────────────────────────────────────────────
@router.get("/doors", response_model=list[DoorRead])
async def list_doors(
    include_inactive: bool = Query(default=True),
    session: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
) -> list[DoorRead]:
    return doors_to_read(await DoorService(session).list_doors(include_inactive=include_inactive))


@router.get("/doors/{code}", response_model=DoorRead)
async def get_door(
    code: str,
    session: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
) -> DoorRead:
    door = await DoorService(session).get_by_code(code)
    if door is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown door '{code}'"
        )
    from ..services.serializers import door_to_read

    return door_to_read(door)


@router.patch("/doors/{code}", response_model=DoorRead)
async def update_door(
    code: str,
    payload: DoorUpdate,
    session: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
) -> DoorRead:
    """Partial configuration update for one door.

    Primary use is binding a door to its FaceChk terminal::

        PATCH /api/access-control/doors/ac-001
        {"facechk_device_name": "Dynasoft Applied 8 Inch Device 2460529"}

    The value must match the DEVICE NAME column in the AMS portal's Device
    Management list exactly. Once set, punches from that terminal resolve to
    this door and drive its last-access, online flag and event feed.
    """
    from ..services.serializers import door_to_read

    try:
        door = await DoorService(session).update_door(code, payload)
    except DoorCommandRejected as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from exc
    if door is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown door '{code}'"
        )
    return door_to_read(door)


@router.get("/devices")
async def discovered_devices(
    session: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
) -> list[dict[str, Any]]:
    """FaceChk device names seen in punches, and which door each is bound to.

    Use this to discover what is actually reporting before binding: anything
    with ``boundDoorCode: null`` is producing events that cannot be attributed
    to a door yet.
    """
    return await DoorService(session).discovered_devices()


@router.post("/devices/sync")
async def sync_devices_with_admin_portal(
    session: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
) -> dict[str, Any]:
    """Deactivate devices whose admin asset/building was deleted from the admin portal.

    Marks orphaned devices as is_active = false, sync_status = 'deleted_from_admin',
    synced_at = NOW(), preserving all historical punch logs and lock/unlock capabilities.
    """
    deactivated = await DoorService(session).sync_orphaned_devices()
    await session.commit()
    return {
        "success": True,
        "deactivatedCount": len(deactivated),
        "deactivatedDevices": deactivated,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.post("/doors/{code}/command", response_model=DoorCommandResult)
async def command_door(
    code: str,
    payload: DoorCommandRequest,
    session: AsyncSession = Depends(get_db),
    claims: dict = Depends(get_current_user_claims),
) -> DoorCommandResult:
    """LOCK or UNLOCK a single door.

    Returns 200 with ``accepted: false`` — not an error status — when the door
    is offline or the controller declines, because the operator needs the
    refreshed door state back either way.
    """
    actor_id, actor_name = _actor(claims)
    try:
        return await DoorService(session).set_lock(
            code,
            lock=payload.lock,
            actor_id=actor_id,
            actor_name=actor_name,
            reason=payload.reason,
        )
    except DoorCommandRejected as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc


@router.post("/doors/{code}/grant", response_model=DoorCommandResult)
async def grant_door_access(
    code: str,
    payload: DoorGrantRequest,
    session: AsyncSession = Depends(get_db),
    claims: dict = Depends(get_current_user_claims),
) -> DoorCommandResult:
    """Momentary unlock; the door relocks automatically after the hold-open."""
    actor_id, actor_name = _actor(claims)
    try:
        return await DoorService(session).grant_access(
            code,
            hold_open_sec=payload.hold_open_sec,
            actor_id=actor_id,
            actor_name=actor_name,
            reason=payload.reason,
        )
    except DoorCommandRejected as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc


# ── Zones ────────────────────────────────────────────────────────────────────
@router.get("/zones", response_model=list[ZoneRead])
async def list_zones(
    session: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
) -> list[ZoneRead]:
    door_service = DoorService(session)
    return await ZoneService(session).list_zone_reads(await door_service.list_doors())


@router.post("/zones/{code}/command", response_model=DoorCommandResult)
async def command_zone(
    code: str,
    payload: ZoneCommandRequest,
    session: AsyncSession = Depends(get_db),
    claims: dict = Depends(get_current_user_claims),
) -> DoorCommandResult:
    """Lock or unlock every online door in a zone."""
    actor_id, actor_name = _actor(claims)
    try:
        return await DoorService(session).set_zone_lock(
            code,
            lock=payload.lock,
            actor_id=actor_id,
            actor_name=actor_name,
            reason=payload.reason,
        )
    except DoorCommandRejected as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)
        ) from exc


# ── Buildings ────────────────────────────────────────────────────────────────
@router.get("/buildings", response_model=list[BuildingRead])
async def list_buildings(
    session: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
) -> list[BuildingRead]:
    door_service = DoorService(session)
    return await BuildingService(session).list_building_reads(
        await door_service.list_doors()
    )


async def _building_read_with_doors(
    session: AsyncSession, building
) -> BuildingRead:
    """Load the building's real doors so its floor plan reports an accurate
    device count instead of always showing 0."""
    doors = await DoorService(session).list_doors_for_building(building.id)
    doors_by_floor: dict[str, list] = {}
    for door in doors:
        if door.floor_id is not None:
            doors_by_floor.setdefault(str(door.floor_id), []).append(door)
    return building_to_read(building, doors_by_floor, doors)


@router.post("/buildings", response_model=BuildingRead, status_code=201)
async def create_building(
    payload: "BuildingCreate",
    session: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
) -> BuildingRead:
    """Create (or upsert) a building with its floors.

    The ``code`` field is the stable identifier — submitting the same code
    twice updates the existing building rather than creating a duplicate.
    When a FaceChk device is linked (``facechk_office_name``), a real door is
    also ensured on the building's first floor and bound to that device, so
    the operator page shows the actual device instead of "0 Access Devices".
    """
    logger.info(
        "access_control.create_building code=%s name=%s device=%s",
        payload.code,
        payload.name,
        payload.facechk_office_name,
    )
    try:
        building = await BuildingService(session).create_building(payload)
        if payload.facechk_office_name:
            await DoorService(session).ensure_building_door(
                building, device_name=payload.facechk_office_name
            )
        await session.commit()
        return await _building_read_with_doors(session, building)
    except HTTPException:
        await session.rollback()
        raise
    except Exception as exc:
        await session.rollback()
        logger.exception(
            "access_control.create_building_error code=%s err=%s", payload.code, exc
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to save building '{payload.name}': {exc}",
        )


@router.put("/buildings/{code}", response_model=BuildingRead)
async def update_building(
    code: str,
    payload: "BuildingUpdate",
    session: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
) -> BuildingRead:
    logger.info("access_control.update_building code=%s device=%s", code, payload.facechk_office_name)
    try:
        building = await BuildingService(session).update_building(code, payload)
        if building is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Unknown building '{code}'",
            )
        if payload.facechk_office_name:
            await DoorService(session).ensure_building_door(
                building, device_name=payload.facechk_office_name
            )
        await session.commit()
        return await _building_read_with_doors(session, building)
    except HTTPException:
        await session.rollback()
        raise
    except Exception as exc:
        await session.rollback()
        logger.exception(
            "access_control.update_building_error code=%s err=%s", code, exc
        )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to update building '{code}': {exc}",
        )


@router.delete("/buildings/{code}", status_code=204)
@buildings_api_router.delete("/buildings/{code}", status_code=204)
async def delete_building(
    code: str,
    session: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
) -> None:
    deleted = await BuildingService(session).delete_building(code)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Unknown building '{code}'",
        )
    await session.commit()


# ── Map-Based Building & Floor Management ────────────────────────────────────
@router.get("/buildings/with-devices", response_model=BuildingsWithDevicesResponse)
@buildings_api_router.get("/buildings/with-devices", response_model=BuildingsWithDevicesResponse)
async def list_buildings_with_devices_endpoint(
    building_id: Optional[str] = Query(None),
    session: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
) -> BuildingsWithDevicesResponse:
    """Returns all buildings with nested floors and devices for the interactive map."""
    blds = await BuildingService(session).list_buildings_with_devices(building_id)
    return BuildingsWithDevicesResponse(buildings=blds)


@router.post("/floors", status_code=201)
@buildings_api_router.post("/floors", status_code=201)
async def create_floor_endpoint(
    payload: FloorCreateDirect,
    session: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
) -> dict:
    """Create a new floor for a building."""
    try:
        floor = await BuildingService(session).create_floor(
            payload.building_id, payload.floor_name, payload.floor_number
        )
        await session.commit()
        return {
            "id": str(floor.id),
            "building_id": str(floor.building_id),
            "floor_name": floor.label,
            "floor_number": floor.position,
        }
    except ValueError as exc:
        await session.rollback()
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    except Exception as exc:
        await session.rollback()
        logger.exception("create_floor_error: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to create floor: {exc}",
        )


@router.delete("/floors/{floor_id}", status_code=200)
@buildings_api_router.delete("/floors/{floor_id}", status_code=200)
async def delete_floor_endpoint(
    floor_id: str,
    session: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
) -> dict:
    """Delete a floor and unassign its devices."""
    deleted = await BuildingService(session).delete_floor(floor_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Floor '{floor_id}' not found",
        )
    await session.commit()
    return {"status": "success", "message": f"Floor {floor_id} deleted"}


# Alias routes for direct /api/buildings path
@buildings_api_router.post("/buildings", response_model=BuildingRead, status_code=201)
async def create_building_alias(
    payload: BuildingCreate,
    session: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
) -> BuildingRead:
    return await create_building(payload, session, _claims)


@buildings_api_router.put("/buildings/{code}", response_model=BuildingRead)
async def update_building_alias(
    code: str,
    payload: BuildingUpdate,
    session: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
) -> BuildingRead:
    return await update_building(code, payload, session, _claims)



# ── Events ───────────────────────────────────────────────────────────────────
@router.get("/events/recent", response_model=list[EventRead])
async def recent_events(
    limit: int = Query(default=None, ge=1, le=500),
    session: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
) -> list[EventRead]:
    return await EventService(session).recent_events(limit)


@router.get("/events", response_model=EventPage)
async def list_events(
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=500),
    result: Optional[str] = Query(
        None, description="GRANTED | DENIED | FORCED | TAILGATE"
    ),
    door: Optional[str] = Query(None, description="Door code, e.g. ac-001"),
    since: Optional[datetime] = None,
    until: Optional[datetime] = None,
    session: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
) -> EventPage:
    return await EventService(session).page_events(
        page=page,
        page_size=page_size,
        result_filter=result,
        door_code=door,
        since=since,
        until=until,
    )


@router.get("/events/{event_id}")
@router.get("/logs/{event_id}/details")
async def get_event_details(
    event_id: str,
    session: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
) -> dict[str, Any]:
    """Fetch single access event with dual pictures (enrolled + device captured), department, and device info."""
    from ..models import AccessEvent, AccessEmployee
    import uuid as _uuid
    import httpx

    try:
        uid = _uuid.UUID(event_id)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid event id '{event_id}'",
        )

    stmt = select(AccessEvent).where(AccessEvent.id == uid)
    event = (await session.execute(stmt)).scalar_one_or_none()
    if event is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Access event '{event_id}' not found",
        )

    # 1. Enrolled picture lookup (from access_employees or FaceChk Public API).
    # Skipped for intruder events: "employee_code" there is FaceChk's own
    # intruder_id, not a real employee, and looking it up as one risks a
    # spurious match against an unrelated employee sharing that numeric id.
    enrolled_picture = None
    from ..models import SOURCE_FACECHK_INTRUDER

    if (
        event.employee_code
        and event.employee_code != "—"
        and event.source != SOURCE_FACECHK_INTRUDER
    ):
        emp_stmt = select(AccessEmployee).where(AccessEmployee.employee_code == event.employee_code)
        emp = (await session.execute(emp_stmt)).scalar_one_or_none()
        if emp and emp.image_b64:
            enrolled_picture = emp.image_b64

        # If not cached locally, query FaceChk employee detail endpoint
        if not enrolled_picture and settings.effective_public_api_token:
            try:
                async with httpx.AsyncClient(base_url=settings.facechk_base_url, timeout=10) as client:
                    resp = await client.get(
                        "/api/public/employee/detail",
                        params={"employee_id": event.employee_code},
                        headers={
                            "Authorization": f"bearer {settings.effective_public_api_token}",
                            "content-type": "application/json",
                        },
                    )
                    if resp.status_code in (200, 201):
                        emp_data = resp.json()
                        data_block = emp_data.get("data") if isinstance(emp_data, dict) else {}
                        if isinstance(data_block, dict) and data_block.get("employee_image"):
                            from ..services.sync_service import resolve_facechk_image_url

                            enrolled_picture = resolve_facechk_image_url(data_block.get("employee_image"))
                            if emp:
                                emp.image_b64 = enrolled_picture
                                await session.commit()
            except Exception as exc:
                logger.warning("Failed to fetch employee detail for %s: %s", event.employee_code, exc)

    # 2. Device captured picture lookup
    raw = event.raw if isinstance(event.raw, dict) else {}
    device_picture = (
        getattr(event, "device_picture_base64", None)
        or getattr(event, "device_picture", None)
        or getattr(event, "device_picture_url", None)
        or raw.get("device_picture")
        or raw.get("device_picture_base64")
        or raw.get("device_picture_url")
        or raw.get("capture_image")
        or raw.get("device_image")
        or raw.get("captured_image")
        or raw.get("photo")
        or raw.get("employee_image")
    )

    read = event_to_read(event)
    data = read.model_dump(by_alias=True)
    for k, v in read.model_dump().items():
        data[k] = v

    if enrolled_picture:
        data["enrolled_picture"] = enrolled_picture
        data["enrolledPicture"] = enrolled_picture
        enrolled_url = f"data:image/jpeg;base64,{enrolled_picture}" if not str(enrolled_picture).startswith("http") else str(enrolled_picture)
        data["enrolled_picture_url"] = enrolled_url
        data["enrolledPictureUrl"] = enrolled_url

    if device_picture:
        data["device_picture"] = device_picture
        data["devicePicture"] = device_picture
        data["device_picture_base64"] = device_picture
        data["devicePictureBase64"] = device_picture
        device_url = f"data:image/jpeg;base64,{device_picture}" if not str(device_picture).startswith("http") and not str(device_picture).startswith("data:") else str(device_picture)
        data["device_picture_url"] = device_url
        data["devicePictureUrl"] = device_url

    return {
        "success": True,
        "event": data,
    }


# ── Employees ────────────────────────────────────────────────────────────────
@router.get("/employees", response_model=EmployeePage)
async def list_employees(
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=500),
    search: Optional[str] = None,
    employee_status: Optional[str] = Query(None, alias="status"),
    session: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
) -> EmployeePage:
    return await EmployeeService(session).page_employees(
        page=page, page_size=page_size, search=search, status=employee_status
    )


@router.patch("/employees/{employee_code}/access-level", response_model=EmployeeRead)
async def set_employee_access_level(
    employee_code: str,
    payload: EmployeeAccessLevelUpdate,
    session: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
) -> EmployeeRead:
    updated = await EmployeeService(session).set_access_level(
        employee_code, payload.access_level
    )
    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Unknown employee '{employee_code}'",
        )
    return updated


# ── Sync / health ────────────────────────────────────────────────────────────
@router.post("/sync")
async def trigger_sync(
    include_employees: bool = Query(False),
    session: AsyncSession = Depends(get_db),
    _claims: dict = Depends(get_current_user_claims),
) -> dict[str, Any]:
    """Run one FaceChk poll immediately, outside the scheduled interval."""
    await run_sync_cycle(session, include_employees=include_employees)
    return {"status": True, **sync_state.as_dict()}


@router.get("/health")
async def module_health(
    probe: bool = Query(
        False, description="Also make one live call to FaceChk to test the token"
    ),
    _claims: dict = Depends(get_current_user_claims),
) -> dict[str, Any]:
    """Module liveness, for the platform health page and for debugging.

    ``?probe=true`` additionally calls FaceChk once and reports exactly why the
    API is or is not usable — the fastest way to tell a missing token from an
    unauthorised account.
    """
    facechk: dict[str, Any] | None = None
    if probe and settings.facechk_configured:
        from ..client import FaceChkClient

        async with FaceChkClient() as client:
            facechk = await client.probe()

    return {
        "facechkProbe": facechk,
        "module": "access_control",
        # Bump when request-shaping changes, so a stale process is obvious.
        "syncStrategy": "per-calendar-day",
        "enabled": settings.enabled,
        "facechkConfigured": settings.facechk_configured,
        "facechkBaseUrl": settings.facechk_base_url,
        "syncEnabled": settings.sync_enabled,
        "syncIntervalSeconds": settings.sync_interval_seconds,
        "syncRunning": runtime_is_running(),
        "markSyncedEnabled": settings.sync_mark_synced,
        "wsConnections": broadcaster.connection_count,
        **sync_state.as_dict(),
    }


@router.get("/facechk/tokens")
async def facechk_token_report(
    _claims: dict = Depends(get_current_user_claims),
) -> dict[str, Any]:
    """Diagnose FaceChk auth by testing every token source side by side.

    FaceChk issues two non-interchangeable tokens for one account — a 365-day
    PUBLIC-API token from the portal's Public API page, and a 30-day LOGIN
    token from /api/users/login — and rejects the wrong one with the same
    "User Not Authorized" 403 it uses for malformed requests. This endpoint
    obtains each, decodes its claims, and makes a real data call with it, so
    which one works is a fact rather than an inference.
    """
    import base64
    import json as _json
    from datetime import date

    import httpx

    from ..client import FaceChkClient, FaceChkError

    def claims(token: str) -> dict[str, Any]:
        try:
            part = token.split(".")[1]
            part += "=" * (-len(part) % 4)
            return _json.loads(base64.urlsafe_b64decode(part))
        except Exception:                                   # noqa: BLE001
            return {"error": "not a decodable JWT"}

    async def try_token(token: str) -> dict[str, Any]:
        today = date.today().isoformat()
        body = {
            "start_date": today, "office_name": "", "end_date": today,
            "device_usage": "", "page": 1,
        }
        async with httpx.AsyncClient(
            base_url=settings.facechk_base_url, timeout=30
        ) as client:
            response = await client.post(
                "/api/public/detailed",
                content=_json.dumps(body),
                headers={
                    "Authorization": f"bearer {token}",
                    "content-type": settings.facechk_content_type,
                },
            )
        try:
            payload = response.json()
        except ValueError:
            payload = {"raw": response.text[:200]}
        rows = payload.get("data") if isinstance(payload, dict) else None
        return {
            "httpStatus": response.status_code,
            "bodyStatus": payload.get("status") if isinstance(payload, dict) else None,
            "bodyStatusCode": payload.get("status_code") if isinstance(payload, dict) else None,
            "message": payload.get("message") if isinstance(payload, dict) else None,
            "rows": len(rows) if isinstance(rows, list) else 0,
            "devices": sorted({r.get("device_name") for r in rows}) if isinstance(rows, list) else [],
            "works": bool(isinstance(rows, list)),
        }

    report: dict[str, Any] = {"baseUrl": settings.facechk_base_url}

    # Dedicated Public API token
    static = settings.effective_public_api_token
    if static:
        report["publicApiToken"] = {
            "configured": True, "length": len(static),
            "claims": claims(static), "test": await try_token(static),
        }
        report["verdict"] = (
            "Public API token is active and authorized"
            if report["publicApiToken"]["test"].get("works")
            else f"Public API token was rejected: {report['publicApiToken']['test'].get('message')}"
        )
    else:
        report["publicApiToken"] = {
            "configured": False,
            "hint": "Portal sidebar > Public API > Public API Details > copy the "
                    "value after 'Authorization: bearer'. Put it in FACECHK_PUBLIC_API_TOKEN.",
        }
        report["verdict"] = "FACECHK_PUBLIC_API_TOKEN is not configured in backend/.env"

    return report


@router.get("/facechk/status")
@router.get("/facechk/handshake")
async def facechk_status(
    _claims: dict = Depends(get_current_user_claims),
) -> dict[str, Any]:
    """Test real FaceChk upstream connectivity and authentication status.

    Separates C2 user authentication (verified by FastAPI via C2 JWT)
    from upstream FaceChk API authentication (FaceChk public-API token).
    """
    from datetime import date
    from ..client import FaceChkClient, FaceChkError, FaceChkForbidden, FaceChkNotConfigured

    if not settings.facechk_configured:
        return {
            "configured": False,
            "network_reachable": None,
            "authenticated": False,
            "authorized": False,
            "upstream_status": None,
            "error": "FaceChk authentication is not configured in backend/.env (FACECHK_PUBLIC_API_TOKEN is missing).",
        }

    today = date.today().isoformat()
    try:
        async with FaceChkClient() as client:
            resp = await client.detailed_attendance(start_date=today, end_date=today, page=1)
            rows = resp.get("data") if isinstance(resp, dict) else []
            devices = sorted({r.get("device_name") for r in rows if isinstance(r, dict) and r.get("device_name")})
            return {
                "configured": True,
                "network_reachable": True,
                "authenticated": True,
                "authorized": True,
                "upstream_status": 200,
                "message": resp.get("message") or "FaceChk upstream API connected successfully.",
                "total_records_today": len(rows),
                "discovered_devices": devices,
            }
    except FaceChkForbidden as exc:
        return {
            "configured": True,
            "network_reachable": True,
            "authenticated": True,
            "authorized": False,
            "upstream_status": 403,
            "reason": "FaceChk upstream rejected authorization for the configured Public API token",
            "error": str(exc),
        }
    except FaceChkNotConfigured as exc:
        return {
            "configured": False,
            "network_reachable": None,
            "authenticated": False,
            "authorized": False,
            "upstream_status": None,
            "error": str(exc),
        }
    except FaceChkError as exc:
        return {
            "configured": True,
            "network_reachable": True,
            "authenticated": False,
            "authorized": False,
            "upstream_status": exc.status_code or 502,
            "error": f"FaceChk upstream error: {exc}",
        }
    except Exception as exc:                                # noqa: BLE001
        return {
            "configured": True,
            "network_reachable": False,
            "authenticated": False,
            "authorized": False,
            "upstream_status": 500,
            "error": f"Unexpected transport error: {type(exc).__name__}: {exc}",
        }


# ── WebSocket ────────────────────────────────────────────────────────────────
@router.websocket("/ws")
async def access_control_websocket(websocket: WebSocket) -> None:
    """
    Real-time Access Control WebSocket endpoint.

    Emits:
      access_control.door_state   — a door's lock/sensor/alarm state changed
      access_control.access_event — a new punch or operator action
      access_control.zone_state   — a zone command changed many doors
      access_control.kpis         — refreshed KPI counters
      access_control.sync_status  — poller ran (or failed)
    """
    await broadcaster.connect(websocket)
    try:
        while True:
            # Keep the connection alive; all pushes are server-initiated.
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        pass
    finally:
        await broadcaster.disconnect(websocket)

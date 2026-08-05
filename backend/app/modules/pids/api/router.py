"""
PIDS API router.

All endpoints under ``/api/pids``.

Routing
    Router → Service → SQLAlchemy models (async engine).

WebSocket
    /api/pids/ws — one connection per client tab, receives every ``pids.*``
    event envelope emitted by the event processor.
"""

from __future__ import annotations

import logging
from datetime import datetime
from typing import Any
from uuid import UUID
from app.config import BASE_DIR
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    WebSocket,
    WebSocketDisconnect,
    status,
    UploadFile,
    File,
)
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.deps import get_current_user_claims

from ..runtime import get_runtime
from ..schemas import (
    AlarmAcknowledge,
    AlarmDetail,
    AlarmEventRead,
    AlarmListResponse,
    GlobalAlarmEventRead,
    ConnectionConfig,
    ConnectionConfigUpdate,
    DashboardSummary,
    DeviceDetail,
    DeviceHealthSample,
    DeviceListResponse,
    DeviceUpdate,
    EventListResponse,
    ModuleHealth,
    TopologyNode,
    ZoneRead,
    ZoneWrite,
    MapConfigSummary,
    PIDSZoneUploadMetaListRead,
)
from ..services import (
    AlarmService,
    DashboardService,
    DeviceService,
    EventLogService,
    HealthService,
    TopologyService,
    ZoneService,
    MapConfigService,
)
from ..websocket import broadcaster

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/pids", tags=["pids"])


# ── Auth policy ──────────────────────────────────────────────────────────────
# PIDS is an operator-facing module (single workspace, no admin CRUD). All
# endpoints — reads, acknowledge, and Settings-tab writes — require only an
# authenticated user, matching the VMS module and the operator workspace
# design. Custom pids:* permissions were removed because they were never
# seeded and produced silent 403s.
_READ = get_current_user_claims
_ACK = get_current_user_claims
_CONFIGURE = get_current_user_claims


async def _get_unit_ids(asset_ids: list[UUID] | None, db: AsyncSession) -> list[int] | None:
    if not asset_ids:
        return None
    from app.models import Asset
    from sqlalchemy import select
    res = await db.execute(select(Asset.port).where(Asset.id.in_(asset_ids)))
    ports = res.scalars().all()
    return [(p - 849) for p in ports if p is not None]

# ── Dashboard ────────────────────────────────────────────────────────────────

@router.get("/dashboard", response_model=DashboardSummary)
async def dashboard(
    asset_ids: list[UUID] | None = Query(None),
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> DashboardSummary:
    from app.modules.pids.runtime import get_runtimes
    runtimes = get_runtimes(asset_ids)
    snapshots = [r.snapshot() for r in runtimes]
    unit_ids = await _get_unit_ids(asset_ids, db)
    return await DashboardService(db).summary(runtime_snapshots=snapshots, unit_ids=unit_ids)


# ── Devices ──────────────────────────────────────────────────────────────────

@router.get("/devices", response_model=DeviceListResponse)
async def list_devices(
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    search: str | None = Query(None, max_length=128),
    status_filter: str | None = Query(None, alias="status"),
    model: str | None = Query(None),
    family: str | None = Query(None),
    zone_id: UUID | None = Query(None),
    asset_ids: list[UUID] | None = Query(None),
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> DeviceListResponse:
    unit_ids = await _get_unit_ids(asset_ids, db)
    return await DeviceService(db).list_devices(
        limit=limit,
        offset=offset,
        search=search,
        status=status_filter,
        model=model,
        family=family,
        zone_id=zone_id,
        unit_ids=unit_ids,
    )


@router.get("/devices/{device_id}", response_model=DeviceDetail)
async def get_device(
    device_id: UUID,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> DeviceDetail:
    detail = await DeviceService(db).get_device(device_id)
    if detail is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found")
    return detail


@router.patch("/devices/{device_id}", response_model=DeviceDetail)
async def update_device(
    device_id: UUID,
    patch: DeviceUpdate,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_CONFIGURE),
) -> DeviceDetail:
    detail = await DeviceService(db).update_device(device_id, patch)
    if detail is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found")
    return detail


@router.get(
    "/devices/{device_id}/health",
    response_model=list[DeviceHealthSample],
)
async def device_health(
    device_id: UUID,
    limit: int = Query(100, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> list[DeviceHealthSample]:
    return await HealthService(db).device_history(device_id, limit=limit)


# ── Alarms ───────────────────────────────────────────────────────────────────

@router.get("/alarms", response_model=AlarmListResponse)
async def list_alarms(
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    status_filter: str | None = Query(None, alias="status"),
    severity: str | None = Query(None),
    category: str | None = Query(None),
    device_id: UUID | None = Query(None),
    asset_ids: list[UUID] | None = Query(None),
    search: str | None = Query(None, max_length=128),
    since: datetime | None = Query(None),
    until: datetime | None = Query(None),
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> AlarmListResponse:
    unit_ids = await _get_unit_ids(asset_ids, db)
    return await AlarmService(db).list_alarms(
        limit=limit,
        offset=offset,
        status=status_filter,
        severity=severity,
        category=category,
        device_id=device_id,
        unit_ids=unit_ids,
        search=search,
        since=since,
        until=until,
    )


@router.get("/alarms/{alarm_id}", response_model=AlarmDetail)
async def get_alarm(
    alarm_id: UUID,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> AlarmDetail:
    detail = await AlarmService(db).get_alarm(alarm_id)
    if detail is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alarm not found")
    return detail


@router.get(
    "/alarms/{alarm_id}/history",
    response_model=list[AlarmEventRead],
)
async def alarm_history(
    alarm_id: UUID,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> list[AlarmEventRead]:
    return await AlarmService(db).alarm_history(alarm_id)

@router.get(
    "/alarms/history/recent",
    response_model=list[GlobalAlarmEventRead],
)
async def recent_global_history(
    limit: int = Query(20, ge=1, le=100),
    asset_ids: list[UUID] | None = Query(None),
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> list[GlobalAlarmEventRead]:
    unit_ids = await _get_unit_ids(asset_ids, db)
    return await AlarmService(db).recent_global_history(limit, unit_ids=unit_ids)


@router.post("/alarm/{alarm_id}/ack", response_model=AlarmDetail)
async def acknowledge_alarm(
    alarm_id: UUID,
    patch: AlarmAcknowledge,
    db: AsyncSession = Depends(get_db),
    claims: dict[str, Any] = Depends(_ACK),
) -> AlarmDetail:
    try:
        user_id = UUID(str(claims["sub"]))
    except Exception as exc:                                # noqa: BLE001
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token subject",
        ) from exc
    detail = await AlarmService(db).acknowledge(alarm_id, user_id, patch)
    if detail is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alarm not found")
    return detail


# ── Events (communication log) ───────────────────────────────────────────────

@router.get("/events", response_model=EventListResponse)
async def list_events(
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    event_type: str | None = Query(None, max_length=32),
    device_id: UUID | None = Query(None),
    asset_ids: list[UUID] | None = Query(None),
    since: datetime | None = Query(None),
    until: datetime | None = Query(None),
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> EventListResponse:
    unit_ids = await _get_unit_ids(asset_ids, db)
    return await EventLogService(db).list_events(
        limit=limit,
        offset=offset,
        event_type=event_type,
        device_id=device_id,
        unit_ids=unit_ids,
        since=since,
        until=until,
    )


# ── Health, topology, zones ──────────────────────────────────────────────────

@router.get("/health", response_model=ModuleHealth)
async def module_health(
    asset_ids: list[UUID] | None = Query(None),
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> ModuleHealth:
    from app.modules.pids.runtime import get_runtimes
    runtimes = get_runtimes(asset_ids)
    snapshots = [r.snapshot() for r in runtimes]
    unit_ids = await _get_unit_ids(asset_ids, db)
    return await HealthService(db).module_health(
        runtime_snapshots=snapshots,
        unit_ids=unit_ids,
    )


@router.get("/topology", response_model=TopologyNode)
async def topology(
    asset_ids: list[UUID] | None = Query(None),
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> TopologyNode:
    from app.modules.pids.runtime import get_runtimes
    runtimes = get_runtimes(asset_ids)
    snapshots = [r.snapshot() for r in runtimes]
    unit_ids = await _get_unit_ids(asset_ids, db)
    return await TopologyService(db).build(runtime_snapshots=snapshots, unit_ids=unit_ids)


@router.get("/zones", response_model=list[ZoneRead])
async def list_zones(
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> list[ZoneRead]:
    return await ZoneService(db).list_zones()


@router.post("/zones", response_model=ZoneRead, status_code=status.HTTP_201_CREATED)
async def create_zone(
    body: ZoneWrite,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_CONFIGURE),
) -> ZoneRead:
    return await ZoneService(db).create_zone(body)


@router.put("/zones/{zone_id}", response_model=ZoneRead)
async def update_zone(
    zone_id: UUID,
    body: ZoneWrite,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_CONFIGURE),
) -> ZoneRead:
    updated = await ZoneService(db).update_zone(zone_id, body)
    if updated is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Zone not found")
    return updated


@router.delete("/zones/{zone_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_zone(
    zone_id: UUID,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_CONFIGURE),
) -> None:
    ok = await ZoneService(db).delete_zone(zone_id)
    if not ok:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Zone not found")


# ── Configuration ────────────────────────────────────────────────────────────

@router.get("/configuration", response_model=ConnectionConfig)
async def get_configuration(_claims=Depends(_READ)) -> ConnectionConfig:
    s = get_runtime().settings
    return ConnectionConfig(
        enabled=s.enabled,
        host=s.host,
        unit_id=s.unit_id,
        port=s.port,
        heartbeat_interval_seconds=s.heartbeat_interval_seconds,
        connect_timeout_seconds=s.connect_timeout_seconds,
    )


@router.patch("/configuration", response_model=ConnectionConfig)
async def update_configuration(
    body: ConnectionConfigUpdate,
    _claims=Depends(_CONFIGURE),
) -> ConnectionConfig:
    runtime = get_runtime()
    new = await runtime.reconfigure(host=body.host, unit_id=body.unit_id)
    return ConnectionConfig(
        enabled=new.enabled,
        host=new.host,
        unit_id=new.unit_id,
        port=new.port,
        heartbeat_interval_seconds=new.heartbeat_interval_seconds,
        connect_timeout_seconds=new.connect_timeout_seconds,
    )


# ── Map Configuration ────────────────────────────────────────────────────────

TRACE_FILE = BASE_DIR / "trace.json"

@router.get("/map-config", response_model=MapConfigSummary)
async def get_map_config(
    asset_ids: list[UUID] | None = Query(None, description="Filter map configuration by asset_ids"),
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> MapConfigSummary:
    return await MapConfigService(db).get_combined_map_config(asset_ids=asset_ids)


@router.post("/map-config/upload", response_model=MapConfigSummary)
async def upload_map_config(
    asset_id: UUID = Query(..., description="The ID of the PIDS asset this configuration belongs to"),
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_CONFIGURE),
) -> MapConfigSummary:
    return await MapConfigService(db).upload_config(file, asset_id=asset_id)


@router.delete("/map-config/uploads/{meta_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_map_config(
    meta_id: UUID,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_CONFIGURE),
) -> None:
    await MapConfigService(db).delete_specific_config(meta_id)

@router.get("/map-config/uploads", response_model=list[PIDSZoneUploadMetaListRead])
async def list_map_configs(
    asset_id: UUID = Query(None, description="Filter map configurations by asset_id"),
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> list[PIDSZoneUploadMetaListRead]:
    return await MapConfigService(db).list_configs(asset_id=asset_id)

@router.patch("/map-config/uploads/{meta_id}/active", status_code=status.HTTP_204_NO_CONTENT)
async def activate_map_config(
    meta_id: UUID,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_CONFIGURE),
) -> None:
    await MapConfigService(db).set_active_config(meta_id)


# ── WebSocket ────────────────────────────────────────────────────────────────

@router.websocket("/ws")
async def pids_ws(websocket: WebSocket) -> None:
    """Fan-out for all ``pids.*`` events (device, alarm, health, comm)."""
    await broadcaster.connect(websocket)
    try:
        while True:
            # We only fan out; a keepalive read keeps the socket healthy
            # and lets clients gracefully close.
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    except Exception as exc:                                # noqa: BLE001
        logger.debug("pids.ws.receive_error error=%s", exc)
    finally:
        await broadcaster.disconnect(websocket)

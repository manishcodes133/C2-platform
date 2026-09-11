"""
Flood Light API Router
======================
All endpoints under ``/api/flood-light``.

Routing:
    Router → Service → SQLAlchemy models (async engine)
    Router → FloodLightMQTTService → MQTT broker

WebSocket:
    /api/flood-light/ws — one connection per client tab, receives every
    ``flood_light.*`` event envelope emitted by the MQTT service.
"""

from __future__ import annotations

import logging
import uuid
from typing import Any, Dict, List, Optional

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.deps import get_current_user_claims

from ..models.gateway import FloodLightGateway
from ..models.group import FloodLightGroup
from ..mqtt.service import FloodLightMQTTService, get_fl_mqtt_service
# from ..schemas import (
#     CommandIssued,
#     CommandRead,
#     FenceMappingCreate,
#     FenceMappingRead,
#     FloodLightListResponse,
#     FloodLightRead,
#     FloodLightUpdate,
from ..schemas import (
    CommandIssued,
    CommandRead,
    FenceMappingCreate,
    FenceMappingRead,
    FloodLightCreate,
    FloodLightListResponse,
    FloodLightRead,
    FloodLightUpdate,
    GatewayCreate,
    GatewayListResponse,
    GatewayRead,
    GatewayStatusRead,
    GatewayUpdate,
    GroupCommandRequest,
    GroupCreate,
    GroupListResponse,
    GroupRead,
    GroupUpdate,
    LightCommandRequest,
    ReportingConfigUpdate,
)
from ..services import (
    CommandService,
    GatewayService,
    GroupService,
    LightService,
    ReportingService,
)
from ..websocket import broadcaster

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/flood-light", tags=["flood-light"])

# Auth aliases (any authenticated user for reads; same for writes — adjust as needed)
_READ = get_current_user_claims
_WRITE = get_current_user_claims


# ═══════════════════════════════════════════════════════════════════════════════
# Gateway endpoints
# ═══════════════════════════════════════════════════════════════════════════════

@router.get("/gateways", response_model=GatewayListResponse, summary="List all gateways")
async def list_gateways(
    site_id: Optional[str] = Query(None, description="Filter by site ID"),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> GatewayListResponse:
    return await GatewayService(db).list_gateways(limit=limit, offset=offset, site_id=site_id)


@router.post(
    "/gateways",
    response_model=GatewayRead,
    status_code=status.HTTP_201_CREATED,
    summary="Manually register a gateway",
)
async def create_gateway(
    data: GatewayCreate,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_WRITE),
) -> GatewayRead:
    try:
        gw = await GatewayService(db).create(data)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc))
    return GatewayRead.model_validate(gw)


@router.get(
    "/gateways/{gateway_id}",
    response_model=GatewayRead,
    summary="Get a specific gateway",
)
async def get_gateway(
    gateway_id: str,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> GatewayRead:
    gw = await GatewayService(db).get(gateway_id)
    if gw is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Gateway not found")
    return GatewayRead.model_validate(gw)


@router.patch(
    "/gateways/{gateway_id}",
    response_model=GatewayRead,
    summary="Update gateway metadata",
)
# async def update_gateway(
#     gateway_id: str,
#     data: GatewayUpdate,
#     db: AsyncSession = Depends(get_db),
#     _claims=Depends(_WRITE),
# ) -> GatewayRead:
#     gw = await GatewayService(db).get(gateway_id)
#     if gw is None:
#         raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Gateway not found")
#     gw = await GatewayService(db).update(gw.id, data)
#     return GatewayRead.model_validate(gw)

async def update_gateway(
    gateway_id: str,
    data: GatewayUpdate,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_WRITE),
) -> GatewayRead:
    gw = await GatewayService(db).get(gateway_id)
    if gw is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Gateway not found")
    try:
        gw = await GatewayService(db).update(gw.id, data)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc))
    return GatewayRead.model_validate(gw)


@router.delete(
    "/gateways/{gateway_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a gateway and all its lights/groups",
)
async def delete_gateway(
    gateway_id: str,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_WRITE),
) -> None:
    gw = await GatewayService(db).get(gateway_id)
    if gw is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Gateway not found")
    deleted = await GatewayService(db).delete(gw.id)
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Gateway not found")


@router.get(
    "/gateways/{gateway_id}/status",
    response_model=GatewayStatusRead,
    summary="Get live gateway status",
)
async def get_gateway_status(
    gateway_id: str,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> GatewayStatusRead:
    gw = await GatewayService(db).get(gateway_id)
    if gw is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Gateway not found")
    return GatewayStatusRead.model_validate(gw)


@router.get(
    "/gateways/{gateway_id}/reporting",
    summary="Get current reporting configuration",
)
async def get_reporting_config(
    gateway_id: str,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> Dict[str, Any]:
    gw = await GatewayService(db).get(gateway_id)
    if gw is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Gateway not found")
    return gw.reporting_config or {}


@router.put(
    "/gateways/{gateway_id}/reporting",
    response_model=CommandIssued,
    summary="Update gateway reporting configuration via MQTT",
)
async def update_reporting_config(
    gateway_id: str,
    data: ReportingConfigUpdate,
    db: AsyncSession = Depends(get_db),
    fl_mqtt: FloodLightMQTTService = Depends(get_fl_mqtt_service),
    _claims=Depends(_WRITE),
) -> CommandIssued:
    gw = await GatewayService(db).get(gateway_id)
    if gw is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Gateway not found")

    reporting_svc = ReportingService(db)
    cmd_svc = CommandService(db)

    cmd = await cmd_svc.create_command(
        gateway_db_id=gw.id,
        target_type="reporting",
        target_id=None,
        command_type="REPORTING_UPDATE",
        payload={},
    )
    payload = await reporting_svc.build_reporting_payload(cmd.request_id, data.config)

    # Update command record with full payload
    cmd.payload = payload
    await db.commit()

    await fl_mqtt.publish_reporting_config(
        site_id=gw.site_id,
        gateway_id=gw.gateway_id,
        payload=payload,
    )

    return CommandIssued(
        request_id=cmd.request_id,
        status="pending",
        message="Reporting configuration command sent. Awaiting MQTT acknowledgement.",
    )


# ═══════════════════════════════════════════════════════════════════════════════
# MQTT service status
# ═══════════════════════════════════════════════════════════════════════════════

@router.get("/mqtt/status", summary="Get Flood Light MQTT service status")
async def mqtt_status(
    fl_mqtt: FloodLightMQTTService = Depends(get_fl_mqtt_service),
    _claims=Depends(_READ),
) -> Dict[str, Any]:
    return fl_mqtt.get_status()


# ═══════════════════════════════════════════════════════════════════════════════
# Individual light endpoints
# ═══════════════════════════════════════════════════════════════════════════════

# @router.get("/lights", response_model=FloodLightListResponse, summary="List all lights")
# async def list_lights(

@router.post(
    "/lights",
    response_model=FloodLightRead,
    status_code=status.HTTP_201_CREATED,
    summary="Manually register a new light under a gateway",
)
async def create_light(
    data: FloodLightCreate,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_WRITE),
) -> FloodLightRead:
    try:
        light = await LightService(db).create(data)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return FloodLightRead.model_validate(light)


@router.get("/lights", response_model=FloodLightListResponse, summary="List all lights")
async def list_lights(
    gateway_id: Optional[str] = Query(None, description="Filter by gateway"),
    fault_only: bool = Query(False, description="Only return lights with fault=True"),
    limit: int = Query(200, ge=1, le=1000),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> FloodLightListResponse:
    gw_db_id = None
    if gateway_id:
        gw = await GatewayService(db).get(gateway_id)
        if gw:
            gw_db_id = gw.id

    return await LightService(db).list_lights(
        gateway_db_id=gw_db_id,
        fault_only=fault_only,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/lights/{light_id}",
    response_model=FloodLightRead,
    summary="Get a single light",
)
async def get_light(
    light_id: str,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> FloodLightRead:
    light = await LightService(db).get(light_id)
    if light is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Light not found")
    return FloodLightRead.model_validate(light)


@router.patch(
    "/lights/{light_id}",
    response_model=FloodLightRead,
    summary="Update light metadata (name)",
)
async def update_light(
    light_id: str,
    data: FloodLightUpdate,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_WRITE),
) -> FloodLightRead:
    light = await LightService(db).get(light_id)
    if light is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Light not found")
    light = await LightService(db).update(light.id, data)
    return FloodLightRead.model_validate(light)

@router.delete(
    "/lights/{light_id}",
    summary="Delete a light",
)
async def delete_light(
    light_id: str,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_WRITE),
) -> Dict[str, bool]:
    light = await LightService(db).get(light_id)
    if light is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Light not found")
    deleted = await LightService(db).delete(light.id)
    return {"deleted": deleted}


@router.post(
    "/lights/{light_id}/command",
    response_model=CommandIssued,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Send a command to an individual light",
)

# @router.post(
#     "/lights/{light_id}/command",
#     response_model=CommandIssued,
#     status_code=status.HTTP_202_ACCEPTED,
#     summary="Send a command to an individual light",
# )
async def send_light_command(
    light_id: str,
    data: LightCommandRequest,
    db: AsyncSession = Depends(get_db),
    fl_mqtt: FloodLightMQTTService = Depends(get_fl_mqtt_service),
    _claims=Depends(_WRITE),
) -> CommandIssued:
    light = await LightService(db).get(light_id)
    if light is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Light not found")

    # Resolve gateway
    gw = await db.get(FloodLightGateway, light.gateway_id)
    if gw is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Parent gateway not found",
        )

    # Build MQTT payload from command request
    payload: Dict[str, Any] = {}
    if data.power is not None:
        payload["p"] = int(data.power)
    if data.brightness_pct is not None:
        payload["b"] = data.brightness_pct
    if data.auto_off is not None:
        ao: Dict[str, Any] = {"en": int(data.auto_off.enable)}
        if data.auto_off.hold_time_s is not None:
            ao["ht"] = data.auto_off.hold_time_s
        if data.auto_off.fade_time_s is not None:
            ao["ft"] = data.auto_off.fade_time_s
        payload["ao"] = ao
    if data.fencing is not None:
        f: Dict[str, Any] = {}
        if data.fencing.enable is not None:
            f["en"] = int(data.fencing.enable)
        if data.fencing.sensitivity is not None:
            f["sens"] = data.fencing.sensitivity
        if data.fencing.hold_time_s is not None:
            f["ht"] = data.fencing.hold_time_s
        if data.fencing.fall_time_s is not None:
            f["ft"] = data.fencing.fall_time_s
        if data.fencing.auto_resume is not None:
            f["ar"] = int(data.fencing.auto_resume)
        payload["f"] = f

    # Determine command type
    if data.power is True:
        cmd_type = "ON"
    elif data.power is False:
        cmd_type = "OFF"
    elif data.brightness_pct is not None:
        cmd_type = "BRIGHTNESS"
    elif data.fencing is not None:
        cmd_type = "FENCING"
    else:
        cmd_type = "CONFIGURE"

    # Create command record
    cmd_svc = CommandService(db)
    cmd = await cmd_svc.create_command(
        gateway_db_id=gw.id,
        target_type="light",
        target_id=light.light_id,
        command_type=cmd_type,
        payload=payload,
    )
    payload["request_id"] = cmd.request_id

    # Publish MQTT command
    await fl_mqtt.publish_light_command(
        site_id=gw.site_id,
        gateway_id=gw.gateway_id,
        light_id=light.light_id,
        payload=payload,
    )

    return CommandIssued(
        request_id=cmd.request_id,
        status="pending",
        message=f"Command {cmd_type} sent to light {light.light_id}. Awaiting MQTT acknowledgement.",
    )


# ═══════════════════════════════════════════════════════════════════════════════
# Group endpoints
# ═══════════════════════════════════════════════════════════════════════════════

@router.get("/groups", response_model=GroupListResponse, summary="List all light groups")
async def list_groups(
    gateway_id: Optional[str] = Query(None),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> GroupListResponse:
    gw_db_id = None
    if gateway_id:
        gw = await GatewayService(db).get(gateway_id)
        if gw:
            gw_db_id = gw.id

    return await GroupService(db).list_groups(
        gateway_db_id=gw_db_id, limit=limit, offset=offset
    )


@router.post(
    "/groups",
    response_model=GroupRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new light group and provision it via MQTT",
)
async def create_group(
    data: GroupCreate,
    db: AsyncSession = Depends(get_db),
    fl_mqtt: FloodLightMQTTService = Depends(get_fl_mqtt_service),
    _claims=Depends(_WRITE),
) -> GroupRead:
    try:
        group_svc = GroupService(db)
        group = await group_svc.create(data)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT if "already exists" in str(exc) else status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )

    # Resolve gateway
    gw = await db.get(FloodLightGateway, group.gateway_id)
    if gw is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Parent gateway not found",
        )

    # Create command record and provision via MQTT
    cmd_svc = CommandService(db)
    provision_payload: Dict[str, Any] = {
        "id": group.group_id,
        "members": group.members,
    }
    cmd = await cmd_svc.create_command(
        gateway_db_id=gw.id,
        target_type="group",
        target_id=group.group_id,
        command_type="GROUP_PROVISION",
        payload=provision_payload,
    )
    provision_payload["request_id"] = cmd.request_id

    await fl_mqtt.publish_group_command(
        site_id=gw.site_id,
        gateway_id=gw.gateway_id,
        group_id=group.group_id,
        payload=provision_payload,
    )

    # Mark as in_progress
    await GroupService(db).mark_provisioning_started(group.id, len(group.members))

    return GroupRead.model_validate(group)


@router.get(
    "/groups/{group_id}",
    response_model=GroupRead,
    summary="Get a specific group",
)
async def get_group(
    group_id: str,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> GroupRead:
    group = await GroupService(db).get(group_id)
    if group is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found")
    return GroupRead.model_validate(group)


@router.patch(
    "/groups/{group_id}",
    response_model=GroupRead,
    summary="Update a group (triggers MQTT re-provisioning if members changed)",
)
async def update_group(
    group_id: str,
    data: GroupUpdate,
    db: AsyncSession = Depends(get_db),
    fl_mqtt: FloodLightMQTTService = Depends(get_fl_mqtt_service),
    _claims=Depends(_WRITE),
) -> GroupRead:
    group_svc = GroupService(db)
    old_group = await group_svc.get(group_id)
    if old_group is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found")

    group = await group_svc.update(old_group.id, data)
    if group is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found")

    # If members changed, re-provision via MQTT
    if data.members is not None and data.members != old_group.members:
        gw = await db.get(FloodLightGateway, group.gateway_id)
        if gw:
            cmd_svc = CommandService(db)
            provision_payload: Dict[str, Any] = {
                "id": group.group_id,
                "members": group.members,
            }
            cmd = await cmd_svc.create_command(
                gateway_db_id=gw.id,
                target_type="group",
                target_id=group.group_id,
                command_type="GROUP_PROVISION",
                payload=provision_payload,
            )
            provision_payload["request_id"] = cmd.request_id
            await fl_mqtt.publish_group_command(
                site_id=gw.site_id,
                gateway_id=gw.gateway_id,
                group_id=group.group_id,
                payload=provision_payload,
            )
            await group_svc.mark_provisioning_started(group.id, len(group.members))

    return GroupRead.model_validate(group)


@router.delete(
    "/groups/{group_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a group",
)
async def delete_group(
    group_id: str,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_WRITE),
) -> None:
    group = await GroupService(db).get(group_id)
    if group is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found")
    deleted = await GroupService(db).delete(group.id)
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found")


@router.post(
    "/groups/{group_id}/command",
    response_model=CommandIssued,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Send a command to all lights in a group",
)
async def send_group_command(
    group_id: str,
    data: GroupCommandRequest,
    db: AsyncSession = Depends(get_db),
    fl_mqtt: FloodLightMQTTService = Depends(get_fl_mqtt_service),
    _claims=Depends(_WRITE),
) -> CommandIssued:
    group = await GroupService(db).get(group_id)
    if group is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found")

    gw = await db.get(FloodLightGateway, group.gateway_id)
    if gw is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Parent gateway not found",
        )

    # Build payload
    payload: Dict[str, Any] = {}
    if data.power is not None:
        payload["p"] = int(data.power)
    if data.brightness_pct is not None:
        payload["b"] = data.brightness_pct
    if data.auto_resume is not None:
        payload["ar"] = int(data.auto_resume)
    if data.auto_off_enable is not None:
        ao: Dict[str, Any] = {"en": int(data.auto_off_enable)}
        if data.auto_off_hold_time_s is not None:
            ao["ht"] = data.auto_off_hold_time_s
        if data.auto_off_fade_time_s is not None:
            ao["ft"] = data.auto_off_fade_time_s
        payload["ao"] = ao

    cmd_type = "GROUP_OPERATE"
    cmd_svc = CommandService(db)
    cmd = await cmd_svc.create_command(
        gateway_db_id=gw.id,
        target_type="group",
        target_id=group.group_id,
        command_type=cmd_type,
        payload=payload,
    )
    payload["request_id"] = cmd.request_id

    await fl_mqtt.publish_group_command(
        site_id=gw.site_id,
        gateway_id=gw.gateway_id,
        group_id=group.group_id,
        payload=payload,
    )

    return CommandIssued(
        request_id=cmd.request_id,
        status="pending",
        message=f"Group command sent to group {group.group_id}. Awaiting MQTT acknowledgement.",
    )


# ═══════════════════════════════════════════════════════════════════════════════
# Fence-zone mapping endpoints
# ═══════════════════════════════════════════════════════════════════════════════

@router.get(
    "/fence-mappings",
    response_model=List[FenceMappingRead],
    summary="List fence-zone to light-group mappings",
)
async def list_fence_mappings(
    group_id: Optional[uuid.UUID] = Query(None),
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> List[FenceMappingRead]:
    mappings = await GroupService(db).list_fence_mappings(group_db_id=group_id)
    return [FenceMappingRead.model_validate(m) for m in mappings]


@router.post(
    "/fence-mappings",
    response_model=FenceMappingRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create a fence-zone → light-group mapping",
)
async def create_fence_mapping(
    data: FenceMappingCreate,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_WRITE),
) -> FenceMappingRead:
    try:
        mapping = await GroupService(db).create_fence_mapping(data)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return FenceMappingRead.model_validate(mapping)


@router.delete(
    "/fence-mappings/{mapping_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a fence-zone mapping",
)
async def delete_fence_mapping(
    mapping_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_WRITE),
) -> None:
    deleted = await GroupService(db).delete_fence_mapping(mapping_id)
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Mapping not found")


# ═══════════════════════════════════════════════════════════════════════════════
# Command tracking
# ═══════════════════════════════════════════════════════════════════════════════

@router.get(
    "/commands/{request_id}",
    response_model=CommandRead,
    summary="Check the status of a command by request_id",
)
async def get_command(
    request_id: str,
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> CommandRead:
    cmd_svc = CommandService(db)
    cmd = await cmd_svc.get_by_request_id(request_id)
    if cmd is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Command not found: {request_id}",
        )
    return CommandRead.model_validate(cmd)


@router.get(
    "/commands",
    response_model=List[CommandRead],
    summary="List recent commands (optionally filtered by gateway)",
)
async def list_commands(
    gateway_id: Optional[uuid.UUID] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
    _claims=Depends(_READ),
) -> List[CommandRead]:
    cmd_svc = CommandService(db)
    cmds = await cmd_svc.list_recent_commands(
        gateway_db_id=gateway_id, limit=limit
    )
    return [CommandRead.model_validate(c) for c in cmds]


# ═══════════════════════════════════════════════════════════════════════════════
# WebSocket
# ═══════════════════════════════════════════════════════════════════════════════

@router.websocket("/ws")
async def flood_light_websocket(websocket: WebSocket) -> None:
    """
    Real-time Flood Light WebSocket endpoint.

    Emits events:
      flood_light.light_state      — individual light telemetry
      flood_light.gateway_status   — gateway heartbeat / status change
      flood_light.command_ack      — MQTT command acknowledgement
      flood_light.group_state      — group provisioning / state update
    """
    await broadcaster.connect(websocket)
    try:
        while True:
            # Keep connection alive; all pushes are server-initiated
            data = await websocket.receive_text()
            # Echo pong for client heartbeat
            if data == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        pass
    finally:
        await broadcaster.disconnect(websocket)

"""HPM (high power microwave) control endpoints.

An HPM is an Admin > Assets item of type HPM: Modbus/TCP host in `ip_address`, port in
`port`, Modbus unit id in `operator_id`, and the APU it is mounted on in `signal_source`
(the APU asset id; the HPM's location was copied from that APU when it was saved).

Fire control is interlocked to the APU: see app.services.hpm.manager.
"""

from __future__ import annotations

import asyncio
import logging
import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.deps import require_permission
from app.models import Asset
from app.services.hpm import (
    HPMController,
    HPMRefusal,
    HPMService,
    get_hpm_service,
    register_hpm_service,
    remove_hpm_service,
)
from app.services.hpm.manager import MAX_POWER_PCT, MIN_POWER_PCT

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/hpm", tags=["hpm"])

# The HPM is its own module and asset type, separate from the jammer: own permission
# resource ("hpm") and own license feature ("hpm").
_read = Depends(require_permission("hpm", "read"))
_write = Depends(require_permission("hpm", "write"))

DEFAULT_MODBUS_PORT = 502


class FireRequest(BaseModel):
    power_pct: int = Field(..., ge=MIN_POWER_PCT, le=MAX_POWER_PCT)


def _refusal(exc: HPMRefusal) -> HTTPException:
    return HTTPException(status_code=409, detail={"code": exc.code, "message": exc.message, **exc.details})


def _service_or_404(asset_id: uuid.UUID) -> HPMService:
    service = get_hpm_service(str(asset_id))
    if service is None:
        raise HTTPException(status_code=409, detail={"code": "not_connected", "message": "HPM is not connected. Connect it first."})
    return service


async def _run(service: HPMService, fn, *args) -> dict[str, Any]:
    try:
        await asyncio.to_thread(fn, *args)
    except HPMRefusal as exc:
        raise _refusal(exc) from exc
    return await asyncio.to_thread(service.status)


async def _load_hpm(asset_id: uuid.UUID, db: AsyncSession) -> Asset:
    asset = (await db.execute(select(Asset).where(Asset.id == asset_id))).scalar_one_or_none()
    if asset is None or (asset.type or "").upper() != "HPM":
        raise HTTPException(status_code=404, detail={"code": "not_found", "message": "HPM asset not found."})
    return asset


@router.get("/{asset_id}/status")
async def hpm_status(asset_id: uuid.UUID, _: dict = _read):
    service = get_hpm_service(str(asset_id))
    if service is None:
        return {"hpm_id": str(asset_id), "connected": False, "intent": "SAFE"}
    return await asyncio.to_thread(service.status)


@router.post("/{asset_id}/connect")
async def hpm_connect(asset_id: uuid.UUID, db: AsyncSession = Depends(get_db), claims: dict = _write):
    asset = await _load_hpm(asset_id, db)
    if (asset.status or "ACTIVE").upper() != "ACTIVE":
        raise HTTPException(status_code=409, detail={"code": "inactive", "message": f"'{asset.name}' is INACTIVE. Activate it in Admin > Assets."})
    if not asset.ip_address:
        raise HTTPException(status_code=400, detail={"code": "no_address", "message": "The HPM asset has no IP address."})

    apu_id = (asset.signal_source or "").strip() or None
    controller = HPMController(asset.ip_address, asset.port or DEFAULT_MODBUS_PORT, asset.operator_id or 1)
    service = HPMService(str(asset.id), asset.name or "HPM", apu_id, controller)
    try:
        await asyncio.to_thread(service.start)
    except HPMRefusal as exc:
        raise _refusal(exc) from exc
    register_hpm_service(service)
    logger.info("[HPM %s] connected by %s", asset.name, claims.get("sub"))
    return await asyncio.to_thread(service.status)


@router.post("/{asset_id}/disconnect")
async def hpm_disconnect(asset_id: uuid.UUID, _: dict = _write):
    await asyncio.to_thread(remove_hpm_service, str(asset_id))
    return {"hpm_id": str(asset_id), "connected": False, "intent": "SAFE"}


@router.post("/{asset_id}/arm")
async def hpm_arm(asset_id: uuid.UUID, claims: dict = _write):
    service = _service_or_404(asset_id)
    logger.warning("[HPM %s] ARM requested by %s", service.name, claims.get("sub"))
    return await _run(service, service.arm)


@router.post("/{asset_id}/disarm")
async def hpm_disarm(asset_id: uuid.UUID, claims: dict = _write):
    service = _service_or_404(asset_id)
    logger.warning("[HPM %s] DISARM requested by %s", service.name, claims.get("sub"))
    return await _run(service, service.disarm)


@router.post("/{asset_id}/fire")
async def hpm_fire(asset_id: uuid.UUID, body: FireRequest, claims: dict = _write):
    service = _service_or_404(asset_id)
    logger.warning("[HPM %s] FIRE %s%% requested by %s", service.name, body.power_pct, claims.get("sub"))
    return await _run(service, service.fire, body.power_pct)


@router.post("/{asset_id}/stop")
async def hpm_stop(asset_id: uuid.UUID, claims: dict = _write):
    service = _service_or_404(asset_id)
    logger.warning("[HPM %s] STOP requested by %s", service.name, claims.get("sub"))
    return await _run(service, service.stop, "Operator stop")

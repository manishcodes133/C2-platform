"""
jammer_ew_router.py
===================
REST + WebSocket endpoints for the Jammer EW Control System.
Prefix: /api/v1/jammer
WebSocket: /ws/jammer/live
"""

import asyncio
import json
import logging

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.deps import require_permission
from app.services.jammer_ew_service import (
    get_system_status,
    get_frequency_bands,
    get_modes,
    get_configuration,
    get_system_health,
    get_latest_metrics,
    toggle_mode,
    update_frequency_band,
    update_configuration,
    action_full_power,
    action_silent_mode,
    action_emergency_stop,
    action_default_config,
    generate_live_telemetry,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/jammer", tags=["jammer-ew"])


# ── Pydantic request bodies ────────────────────────────────────────────────────

class ModeToggleRequest(BaseModel):
    mode_id: int
    is_active: bool


class BandUpdateRequest(BaseModel):
    band_id: int
    power_percentage: float
    is_enabled: bool


class ConfigUpdateRequest(BaseModel):
    frequency_hopping: bool | None = None
    hop_rate: float | None = None
    dwell_time: float | None = None
    amplitude: float | None = None
    modulation: str | None = None
    polarization: str | None = None


# ── GET endpoints ──────────────────────────────────────────────────────────────

@router.get("/status")
async def get_status(
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("jammer", "read")),
):
    return await get_system_status(db)


@router.get("/frequency-bands")
async def get_bands(
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("jammer", "read")),
):
    return await get_frequency_bands(db)


@router.get("/modes")
async def get_jammer_modes(
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("jammer", "read")),
):
    return await get_modes(db)


@router.get("/metrics")
async def get_metrics(
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("jammer", "read")),
):
    return await get_latest_metrics(db)


@router.get("/configuration")
async def get_config(
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("jammer", "read")),
):
    return await get_configuration(db)


@router.get("/system-health")
async def get_health(
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("jammer", "read")),
):
    return await get_system_health(db)


# ── POST endpoints ─────────────────────────────────────────────────────────────

@router.post("/modes/toggle")
async def toggle_jammer_mode(
    body: ModeToggleRequest,
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("jammer", "write")),
):
    try:
        return await toggle_mode(db, body.mode_id, body.is_active)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.post("/frequency/update")
async def update_band(
    body: BandUpdateRequest,
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("jammer", "write")),
):
    try:
        return await update_frequency_band(db, body.band_id, body.power_percentage, body.is_enabled)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.post("/configuration/update")
async def update_config(
    body: ConfigUpdateRequest,
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("jammer", "write")),
):
    payload = body.model_dump(exclude_none=True)
    return await update_configuration(db, payload)


@router.post("/actions/full-power")
async def full_power(
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("jammer", "write")),
):
    return await action_full_power(db)


@router.post("/actions/silent-mode")
async def silent_mode(
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("jammer", "write")),
):
    return await action_silent_mode(db)


@router.post("/actions/emergency-stop")
async def emergency_stop(
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("jammer", "write")),
):
    return await action_emergency_stop(db)


@router.post("/actions/default-config")
async def default_config(
    db: AsyncSession = Depends(get_db),
    _: dict = Depends(require_permission("jammer", "write")),
):
    return await action_default_config(db)


# ── WebSocket live stream ──────────────────────────────────────────────────────
# NOTE: This route is registered directly on the FastAPI app in main.py as
#   @app.websocket("/ws/jammer/live")
# because APIRouter with a prefix cannot host WebSocket routes at a different
# path root. The handler function is exported here for reuse.

async def jammer_live_stream_handler(websocket: WebSocket) -> None:
    """
    Live telemetry stream — waveform, spectrum, radar sweep, metrics, power.
    Updates every 500ms.
    """
    await websocket.accept()
    logger.info("[jammer_ew] WebSocket client connected")
    try:
        while True:
            payload = generate_live_telemetry()
            await websocket.send_text(json.dumps(payload))
            await asyncio.sleep(0.5)
    except WebSocketDisconnect:
        logger.info("[jammer_ew] WebSocket client disconnected")
    except Exception as exc:
        logger.warning("[jammer_ew] WebSocket error: %s", exc)
    finally:
        try:
            await websocket.close()
        except Exception:
            pass

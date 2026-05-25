"""
Simulator Control Router
REST + WebSocket endpoints for the radar simulator control panel.

REST:
  POST /simulator/start   — start with optional config
  POST /simulator/stop    — stop gracefully
  POST /simulator/reset   — stop + reset to defaults
  PATCH /simulator/config — hot-update config while running
  GET  /simulator/status  — current state snapshot

WebSocket:
  /ws/simulator — streams status every 500ms
  Message: { type: "simulator_status", ...SimulatorState }
"""
from __future__ import annotations

import asyncio
from typing import Any

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field

from app.services.simulator_service import (
    SCENARIOS,
    get_status,
    reset_simulator,
    start_simulator,
    stop_simulator,
    update_config,
)

router = APIRouter(prefix="/simulator", tags=["simulator"])


# ── Schemas ───────────────────────────────────────────────────────────────────

class SimulatorStartRequest(BaseModel):
    num_targets: int   = Field(default=5,    ge=1,  le=30)
    rate_hz:     float = Field(default=5.0,  ge=0.5, le=20.0)
    scenario:    str   = Field(default="normal_traffic")
    noise_level: str   = Field(default="medium")
    speed_mult:  float = Field(default=1.0,  ge=0.1, le=5.0)


class SimulatorConfigRequest(BaseModel):
    num_targets: int   | None = Field(default=None, ge=1,  le=30)
    rate_hz:     float | None = Field(default=None, ge=0.5, le=20.0)
    scenario:    str   | None = None
    noise_level: str   | None = None
    speed_mult:  float | None = Field(default=None, ge=0.1, le=5.0)


# ── REST ──────────────────────────────────────────────────────────────────────

@router.post("/start")
async def sim_start(req: SimulatorStartRequest) -> dict[str, Any]:
    """
    Internal demo simulator → LIVE radar TCP :5000 only.
    Does NOT bind ports 9100–9103. For multi-radar use external
    `python backend/tools/multi_radar_simulator.py` + SIMULATOR mode button.
    """
    result = await start_simulator(req.model_dump(exclude_none=True))
    result["warning"] = (
        "Not multi-radar. Ports 9100–9103 require external multi_radar_simulator.py; "
        "use POST /mode/set {mode: SIMULATOR} for client ingestion only."
    )
    return result


@router.post("/stop")
async def sim_stop() -> dict[str, Any]:
    return await stop_simulator()


@router.post("/reset")
async def sim_reset() -> dict[str, Any]:
    return await reset_simulator()


@router.patch("/config")
async def sim_config(req: SimulatorConfigRequest) -> dict[str, Any]:
    return update_config(req.model_dump(exclude_none=True))


@router.get("/status")
async def sim_status() -> dict[str, Any]:
    return get_status()


@router.get("/scenarios")
async def sim_scenarios() -> dict[str, Any]:
    return {k: {"label": v["label"], "num_targets": v["num_targets"], "rate_hz": v["rate_hz"]}
            for k, v in SCENARIOS.items()}


# ── WebSocket ─────────────────────────────────────────────────────────────────

@router.websocket("/ws/simulator")
async def ws_simulator(websocket: WebSocket) -> None:
    """
    Streams simulator status every 500ms.
    Message: { type: "simulator_status", running, packets_sent, targets_active, ... }
    """
    await websocket.accept()
    try:
        while True:
            status = get_status()
            await websocket.send_json({"type": "simulator_status", **status})
            await asyncio.sleep(0.5)
    except WebSocketDisconnect:
        pass
    except Exception:
        pass

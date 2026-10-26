"""
System Mode Control Router
REST API for switching between DEMO / LIVE / SIMULATOR modes.

Endpoints:
  POST /mode/set   — switch mode
  GET  /mode/status — current mode + history
"""
from __future__ import annotations

from app.deps import get_current_user_claims
from fastapi import Depends
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.core.mode_manager import get_mode_status, set_mode

router = APIRouter(prefix="/mode", tags=["mode"])

ModeType = Literal["DEMO", "LIVE", "SIMULATOR"]


class SetModeRequest(BaseModel):
    mode: ModeType


@router.post("/set")
async def api_set_mode(req: SetModeRequest, _auth_claims: dict = Depends(get_current_user_claims)) -> dict:
    """
    Switch system mode.
    Body: { "mode": "DEMO" | "LIVE" | "SIMULATOR" }

    SIMULATOR: starts TCP *clients* to ports 9100–9103 only.
    Does not bind ports — run multi_radar_simulator.py separately.
    """
    result = await set_mode(req.mode)
    if result.get("status") == "error":
        raise HTTPException(status_code=400, detail=result.get("error"))
    return result


@router.get("/status")
async def api_get_mode_status(_auth_claims: dict = Depends(get_current_user_claims)) -> dict:
    """Get current mode and history."""
    return get_mode_status()

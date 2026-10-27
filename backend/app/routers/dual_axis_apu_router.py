"""Dual-Axis APU positioner control endpoints (Azimuth & Elevation).

Supports:
- Modbus RTU / Modbus TCP drives for both axes
- Open-loop dead reckoning position tracking
- Limit switches monitoring and automatic re-sync
- Azimuth homing (+170 forward limit) and elevation zeroing
- Go-to absolute targets
- Table mode with custom speeds and edge protections
- Step sequences and sequence configuration persistence
- Auto-detect, port scanning, and identify pulse
"""

from __future__ import annotations

import asyncio
import uuid
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.deps import require_permission
from app.models import Asset
from app.services.apu.dual_axis_controller import (
    DualAxisAPURefusal,
    list_serial_ports,
)
from app.services.apu.dual_axis_manager import (
    asset_dual_ports,
    connect_dual_axis_asset,
    get_dual_axis_apu_manager,
    is_dual_axis_asset,
)

router = APIRouter(prefix="/dual-apu", tags=["dual-axis-apu"])

_read = Depends(require_permission("jammer", "read"))
_write = Depends(require_permission("jammer", "write"))


# ── Pydantic Request Models ──────────────────────────────────────────────────

class ConnectRequest(BaseModel):
    az_port: str = Field(..., description="COM port or IP:port for azimuth")
    el_port: str = Field(..., description="COM port or IP:port for elevation")
    baudrate: int | None = Field(default=9600, ge=1200, le=115200)


class TestNetworkRequest(BaseModel):
    az_port: str = Field(..., description="IP:port for azimuth simulator")
    el_port: str = Field(..., description="IP:port for elevation simulator")


class IdentifyPortRequest(BaseModel):
    port: str = Field(..., description="COM port to pulse brake on")


class SetSpeedRequest(BaseModel):
    axis: Literal["az", "el"] | None = None
    rpm: float | None = None
    az_speed: float | None = None
    el_speed: float | None = None


class SetTableSpeedRequest(BaseModel):
    axis: Literal["az", "el"] | None = None
    rpm: float | None = None
    az_speed: float | None = None
    el_speed: float | None = None


class GotoRequest(BaseModel):
    az_target: float | None = None
    el_target: float | None = None
    az_speed: float | None = Field(default=None, gt=0)
    el_speed: float | None = Field(default=None, gt=0)


class JogRequest(BaseModel):
    axis: Literal["az", "el"]
    direction: Literal["forward", "reverse", "+", "-"]
    speed: float | None = Field(default=None, gt=0)


class TableMotionRequest(BaseModel):
    az_angle: float | None = None
    el_angle: float | None = None
    az_target: float | None = None
    el_target: float | None = None
    az_speed: float | None = Field(default=None, gt=0)
    el_speed: float | None = Field(default=None, gt=0)


class EstimateTableMoveRequest(BaseModel):
    az_target: float | None = None
    el_target: float | None = None
    az_speed: float | None = Field(default=None, gt=0)
    el_speed: float | None = Field(default=None, gt=0)


class ActionRequest(BaseModel):
    action: str
    az_speed: Any = None
    el_speed: Any = None
    az_target: Any = None
    el_target: Any = None


class SequenceStep(BaseModel):
    az_speed: int = Field(default=500, ge=0)
    az_target: float | None = None
    el_speed: int = Field(default=200, ge=0)
    el_target: float | None = None


class SequenceRunRequest(BaseModel):
    loop: bool = False


class SequenceSaveRequest(BaseModel):
    name: str = Field(..., min_length=1)


class SequenceLoadRequest(BaseModel):
    name: str = Field(..., min_length=1)


class JoystickToggleRequest(BaseModel):
    enabled: bool | None = None


# ── Execution Helpers ────────────────────────────────────────────────────────

async def _run_controller(fn, *args):
    """Run a controller command in threadpool and map refusals to HTTP 409."""
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    try:
        res = await asyncio.to_thread(fn, manager.active, *args)
    except DualAxisAPURefusal as exc:
        raise HTTPException(
            status_code=409,
            detail={"code": exc.code, "message": exc.message, **exc.details},
        ) from exc
    return res if res is not None else {"ok": True, "status": manager.status()}


async def _run_manager(fn, *args):
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    try:
        res = await asyncio.to_thread(fn, manager, *args)
    except DualAxisAPURefusal as exc:
        raise HTTPException(
            status_code=409,
            detail={"code": exc.code, "message": exc.message, **exc.details},
        ) from exc
    return res if res is not None else {"ok": True, "status": manager.status()}


def _parse_float(val: Any) -> float | None:
    if val is None or (isinstance(val, str) and val.strip() == ""):
        return None
    return float(val)


# ── Status and State Endpoints ───────────────────────────────────────────────

@router.get("/status")
@router.get("/state")
@router.get("/api/state")
async def get_state(_: dict = _read):
    """Return complete dual-axis status, positions, limits, speeds, and sequence steps."""
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    return await asyncio.to_thread(manager.status)


# ── Unified Action Endpoint ──────────────────────────────────────────────────

@router.post("/action")
@router.post("/api/action")
async def api_action(body: ActionRequest, _: dict = _write):
    """Unified action endpoint matching the dual axis web frontend actions."""
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    c = manager.active
    action = body.action

    if action == "stop":
        c.stop_all_motion()
        manager.status_text = "Stopped"
        return {"status": manager.status_text}

    # Validate and set speeds if provided
    err = c.check_speeds(az=body.az_speed, el=body.el_speed)
    if err:
        raise HTTPException(status_code=400, detail={"error": err})
    c.set_speeds(az=body.az_speed, el=body.el_speed)

    if action == "set":
        manager.status_text = f"Speeds applied (AZ {c.az_speed} RPM, EL {c.el_speed} RPM)"

    elif action in ("go_az", "go_el", "go_both"):
        az_t = _parse_float(body.az_target) if action in ("go_az", "go_both") else None
        el_t = _parse_float(body.el_target) if action in ("go_el", "go_both") else None

        if az_t is None and el_t is None:
            raise HTTPException(status_code=400, detail={"error": "Enter a valid target angle."})

        err = c.check_targets(az_t, el_t)
        if err:
            raise HTTPException(status_code=400, detail={"error": err})

        c.go_to(az_t, el_t)
        parts = []
        if az_t is not None:
            homing_note = "" if (c.az_homed or not c.az_available) else " (homing first)"
            parts.append(f"azimuth → {az_t:g}°{homing_note}")
        if el_t is not None:
            parts.append(f"elevation → {el_t:g}°")
        manager.status_text = "Moving: " + ", ".join(parts)

    elif action in ("jog_az_fwd", "jog_az_rev"):
        c.az_dir = "forward" if action.endswith("fwd") else "reverse"
        c.manual_azimuth()
        manager.status_text = f"Azimuth jogging {c.az_dir} at {c._az_manual_speed()} RPM (until STOP)"

    elif action in ("jog_el_fwd", "jog_el_rev"):
        c.el_dir = "forward" if action.endswith("fwd") else "reverse"
        c.manual_elevation()
        manager.status_text = f"Elevation jogging {c.el_dir} at {c._el_manual_speed()} RPM (until STOP)"

    else:
        raise HTTPException(status_code=400, detail={"error": f"Unknown action: {action}"})

    return {"status": manager.status_text}


# ── Ports & Communication Endpoints ──────────────────────────────────────────

@router.get("/ports")
@router.get("/api/ports")
async def get_ports(_: dict = _read):
    """List available COM ports and remembered network addresses."""
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    c = manager.active
    ports = await asyncio.to_thread(list_serial_ports)
    network = c.remembered_network()
    return {
        "ports": ports,
        "az_port": c.az_port,
        "el_port": c.el_port,
        "baudrate": c.baudrate,
        "network": network,
    }


@router.post("/ports")
@router.post("/api/ports")
async def connect_ports(body: ConnectRequest, _: dict = _write):
    """Connect azimuth and elevation drives to COM ports or simulator addresses."""
    az_port = body.az_port.strip()
    el_port = body.el_port.strip()
    if not az_port or not el_port:
        raise HTTPException(status_code=400, detail={"error": "Specify ports for both azimuth and elevation."})
    if az_port == el_port:
        raise HTTPException(status_code=400, detail={"error": "Azimuth and elevation require distinct ports."})

    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    res = await asyncio.to_thread(manager.connect, az_port, el_port, body.baudrate)
    if not res.get("ok"):
        raise HTTPException(status_code=409, detail=res)
    return res


@router.post("/connect-asset/{asset_id}")
async def connect_asset(asset_id: uuid.UUID, db: AsyncSession = Depends(get_db), _: dict = _write):
    """Connect both drives using the ports saved on a dual-axis APU asset (Admin > Assets)."""
    asset = (await db.execute(select(Asset).where(Asset.id == asset_id))).scalar_one_or_none()
    if asset is None or (asset.type or "").upper() != "APU":
        raise HTTPException(status_code=404, detail={"error": "APU asset not found."})
    if not is_dual_axis_asset(asset):
        raise HTTPException(status_code=400, detail={"error": f"'{asset.name}' is not a dual-axis APU."})
    if (asset.status or "ACTIVE").upper() != "ACTIVE":
        raise HTTPException(status_code=409, detail={"error": f"'{asset.name}' is INACTIVE. Activate it in Admin > Assets."})

    az, el, _baud = asset_dual_ports(asset)
    if not az or not el:
        raise HTTPException(status_code=400, detail={"error": "Asset needs both an azimuth and an elevation port."})
    if az == el:
        raise HTTPException(status_code=400, detail={"error": "Azimuth and elevation require distinct ports."})

    res = await asyncio.to_thread(connect_dual_axis_asset, asset)
    if not res.get("ok"):
        raise HTTPException(status_code=409, detail=res)
    return res


@router.post("/disconnect")
async def disconnect_ports(_: dict = _write):
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    return await asyncio.to_thread(manager.disconnect)


@router.post("/ports/scan")
@router.post("/api/ports/scan")
async def scan_ports(_: dict = _write):
    """Scan all COM ports and suggest Azimuth / Elevation assignments."""
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    return await asyncio.to_thread(manager.active.scan_ports)


@router.post("/ports/identify")
@router.post("/api/ports/identify")
async def identify_port(body: IdentifyPortRequest, _: dict = _write):
    """Send brake click identify pulse (no movement) on specified COM port."""
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    ok, message = await asyncio.to_thread(manager.active.identify_port, body.port.strip())
    return {"ok": ok, "message": message}


@router.post("/ports/test-network")
@router.post("/api/ports/test_network")
async def test_network(body: TestNetworkRequest, _: dict = _write):
    """Test connection to Modbus TCP drives or simulator."""
    az_port = body.az_port.strip()
    el_port = body.el_port.strip()
    if az_port == el_port:
        raise HTTPException(status_code=400, detail={"error": "Azimuth and elevation require distinct ports."})
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    return await asyncio.to_thread(manager.active.test_network, az_port, el_port)


# ── Speed Control Endpoints ──────────────────────────────────────────────────

@router.post("/speed")
@router.post("/set_speed")
async def set_speed(body: SetSpeedRequest, _: dict = _write):
    """Set manual / go-to speeds (RPM)."""
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    c = manager.active

    az_val = body.rpm if body.axis == "az" else body.az_speed
    el_val = body.rpm if body.axis == "el" else body.el_speed

    err = c.check_speeds(az=az_val, el=el_val)
    if err:
        raise HTTPException(status_code=400, detail={"error": err, "az_speed": c.az_speed, "el_speed": c.el_speed})

    applied = c.set_speeds(az=az_val, el=el_val)
    return {"status": "ok", **applied}


@router.post("/table/speed")
@router.post("/set_table_speed")
async def set_table_speed(body: SetTableSpeedRequest, _: dict = _write):
    """Set table mode speeds (RPM, up to 1500 Az / 500 El)."""
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    c = manager.active

    az_val = body.rpm if body.axis == "az" else body.az_speed
    el_val = body.rpm if body.axis == "el" else body.el_speed

    err = c.check_table_speeds(az=az_val, el=el_val)
    if err:
        raise HTTPException(status_code=400, detail={"error": err, "table_az_speed": c.table_az_speed, "table_el_speed": c.table_el_speed})

    applied = c.set_table_speeds(az=az_val, el=el_val)
    return {"status": "ok", **applied}


# ── Direct Motion Commands ───────────────────────────────────────────────────

@router.post("/home")
@router.post("/home_azimuth")
async def home_azimuth(_: dict = _write):
    """Trigger azimuth homing routine seeking forward end-stop X2 (+170°)."""
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    c = manager.active
    c.home_azimuth(blocking=False)
    manager.status_text = "Homing azimuth..."
    return {"status": manager.status_text}


@router.post("/zero-elevation")
@router.post("/zero_elevation")
async def zero_elevation(_: dict = _write):
    """Set current elevation position as 0 degrees centre/home."""
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    c = manager.active
    c.zero_elevation()
    return {"status": "ok", "elevation": c.get_el_position()}


@router.post("/goto")
async def goto(body: GotoRequest, _: dict = _write):
    """Move Azimuth and/or Elevation to absolute angle targets."""
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    c = manager.active

    if body.az_target is None and body.el_target is None:
        raise HTTPException(status_code=400, detail={"error": "Specify at least one target angle."})

    err = c.check_targets(body.az_target, body.el_target)
    if err:
        raise HTTPException(status_code=400, detail={"error": err})

    if body.az_speed or body.el_speed:
        err_spd = c.check_speeds(az=body.az_speed, el=body.el_speed)
        if err_spd:
            raise HTTPException(status_code=400, detail={"error": err_spd})
        c.set_speeds(az=body.az_speed, el=body.el_speed)

    c.go_to(body.az_target, body.el_target, body.az_speed, body.el_speed)
    return {"ok": True, "az_target": body.az_target, "el_target": body.el_target}


@router.post("/jog")
async def jog(body: JogRequest, _: dict = _write):
    """Jog axis until STOP command is received."""
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    c = manager.active
    forward = body.direction in ("forward", "+")

    if body.speed:
        err = c.check_speeds(**{body.axis: body.speed})
        if err:
            raise HTTPException(status_code=400, detail={"error": err})
        c.set_speeds(**{body.axis: body.speed})

    if body.axis == "az":
        c.az_dir = "forward" if forward else "reverse"
        c.manual_azimuth()
    else:
        c.el_dir = "forward" if forward else "reverse"
        c.manual_elevation()

    return {"ok": True, "axis": body.axis, "direction": "forward" if forward else "reverse"}


@router.post("/stop")
async def stop_all(_: dict = _write):
    """Emergency / standard stop for all axes and active sequences."""
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    c = manager.active
    c.stop_all_motion()
    manager.status_text = "Stopped"
    return {"status": manager.status_text}


@router.post("/stop/azimuth")
async def stop_azimuth(_: dict = _write):
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    manager.active.stop_azimuth()
    return {"status": "Azimuth stopped"}


@router.post("/stop/elevation")
async def stop_elevation(_: dict = _write):
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    manager.active.stop_elevation()
    return {"status": "Elevation stopped"}


# ── Table Mode Endpoints ─────────────────────────────────────────────────────

@router.post("/table/estimate")
async def estimate_table(body: EstimateTableMoveRequest, _: dict = _read):
    """Calculate expected travel duration for table motion."""
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    c = manager.active
    est = c.estimate_table_move(body.az_target, body.el_target, body.az_speed, body.el_speed)
    return est


@router.post("/table/motion")
@router.post("/run_table_motion")
async def run_table_motion(body: TableMotionRequest, _: dict = _write):
    """Execute table motion with table-calibrated speeds and edge detection."""
    az_t = body.az_target if body.az_target is not None else body.az_angle
    el_t = body.el_target if body.el_target is not None else body.el_angle

    if az_t is None and el_t is None:
        raise HTTPException(status_code=400, detail={"error": "Pick at least one target angle."})

    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    c = manager.active

    edge = c.check_table_edges(az_t, el_t)
    if edge:
        raise HTTPException(status_code=400, detail={"error": edge, "edge": True})

    err = c.check_targets(az_t, el_t)
    if err:
        raise HTTPException(status_code=400, detail={"error": err})

    if body.az_speed or body.el_speed:
        err_spd = c.check_table_speeds(az=body.az_speed, el=body.el_speed)
        if err_spd:
            raise HTTPException(status_code=400, detail={"error": err_spd})
        c.set_table_speeds(az=body.az_speed, el=body.el_speed)

    est = c.estimate_table_move(az_t, el_t, c.table_az_speed, c.table_el_speed)
    c.table_motion(az_t, el_t, c.table_az_speed, c.table_el_speed)

    manager.status_text = (
        f"Table motion started (AZ {c.table_az_speed} RPM, EL {c.table_el_speed} RPM)"
        + (f" - about {est['total']:.1f} s" if est["total"] > 0 else "")
    )
    return {"status": manager.status_text, "estimated_seconds": est["total"]}


# ── Sequence Execution Endpoints ─────────────────────────────────────────────

@router.post("/sequence/add")
@router.post("/api/seq/add")
async def seq_add(body: SequenceStep, _: dict = _write):
    """Add a movement step to the sequence list."""
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    c = manager.active

    err = c.check_speeds(az=body.az_speed, el=body.el_speed)
    if err:
        raise HTTPException(status_code=400, detail={"error": err})

    if body.az_target is None and body.el_target is None:
        raise HTTPException(status_code=400, detail={"error": "Enter at least one target angle."})

    err = c.check_targets(body.az_target, body.el_target)
    if err:
        raise HTTPException(status_code=400, detail={"error": err})

    step_dict = {
        "az_speed": body.az_speed,
        "az_target": body.az_target,
        "el_speed": body.el_speed,
        "el_target": body.el_target,
    }
    manager.sequence_steps.append(step_dict)
    return {"ok": True, "step_count": len(manager.sequence_steps)}


@router.post("/sequence/clear")
@router.post("/api/seq/clear")
async def seq_clear(_: dict = _write):
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    manager.sequence_steps = []
    return {"ok": True}


@router.post("/sequence/run")
@router.post("/api/seq/run")
async def seq_run(body: SequenceRunRequest, _: dict = _write):
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    if not manager.sequence_steps:
        manager.status_text = "Sequence is empty - add a step first"
        return {"status": manager.status_text}

    manager.active.run_sequence(list(manager.sequence_steps), is_loop=body.loop)
    manager.status_text = "Sequence loop started" if body.loop else "Sequence started"
    return {"status": manager.status_text}


@router.post("/sequence/save")
@router.post("/api/seq/save")
async def seq_save(body: SequenceSaveRequest, _: dict = _write):
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    if not manager.sequence_steps:
        raise HTTPException(status_code=400, detail={"error": "Add at least one step before saving."})
    manager.active.save_config(body.name.strip(), manager.sequence_steps)
    return {"ok": True, "message": f"Saved '{body.name}'"}


@router.post("/sequence/load")
@router.post("/api/seq/load")
async def seq_load(body: SequenceLoadRequest, _: dict = _write):
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    loaded = manager.active.load_config(body.name.strip())
    manager.sequence_steps = loaded
    return {"ok": True, "step_count": len(loaded)}


@router.get("/sequence/configs")
async def seq_configs(_: dict = _read):
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    return {"configs": manager.active.get_config_list()}


# ── Joystick Endpoint ────────────────────────────────────────────────────────

@router.post("/joystick")
@router.post("/api/joystick")
async def toggle_joystick(body: JoystickToggleRequest = JoystickToggleRequest(), _: dict = _write):
    manager = await asyncio.to_thread(get_dual_axis_apu_manager)
    enabled = manager.toggle_joystick(body.enabled)
    return {"joystick": enabled, "status": manager.status_text}

"""APU-100KG antenna positioner — manual control endpoints.

Drives either the real Moons' M54S drive over Modbus RTU (the backend must
run on the machine the USB-RS485 adapter is plugged into) or an APU network
simulator over its REST API (mode="simulator", sim_url="IP:5004").
"""

import asyncio
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.deps import require_permission
from app.services.apu import APURefusal, get_apu_manager, list_serial_ports
from app.services.apu.df_tracker import df_apu_tracker

router = APIRouter(prefix="/apu", tags=["apu"])

_read = Depends(require_permission("jammer", "read"))
_write = Depends(require_permission("jammer", "write"))


class ConnectRequest(BaseModel):
    mode: Literal["hardware", "simulator"] = "hardware"
    sim_url: str | None = None
    port: str | None = None
    baudrate: Literal[9600, 19200, 38400, 57600, 115200] | None = None
    slave: int | None = Field(default=None, ge=1, le=247)


class HomeRequest(BaseModel):
    rpm: float | None = Field(default=None, gt=0)


class GotoRequest(BaseModel):
    angle: float
    dps: float | None = Field(default=None, gt=0)
    # target_id = str


class MoveByRequest(BaseModel):
    delta: float
    dps: float | None = Field(default=None, gt=0)


class JogRequest(BaseModel):
    direction: Literal["+", "-"]
    dps: float | None = Field(default=None, gt=0)


class TrackRequest(BaseModel):
    target_id: str
    system_id: str | None = None
    doa: float | None = None


class CompassConnectRequest(BaseModel):
    port: str
    baud: int | None = None
    addr: int | None = Field(default=None, ge=0, le=255)


async def _run(fn, *args):
    """Run a controller command off the event loop and map refusals to HTTP 409."""
    manager = await asyncio.to_thread(get_apu_manager)
    try:
        await asyncio.to_thread(fn, manager.active, *args)
    except APURefusal as exc:
        raise HTTPException(status_code=409, detail={"code": exc.code, "message": exc.message, **exc.details}) from exc
    return {"ok": True, "status": manager.status()}


async def _run_manager(fn):
    manager = await asyncio.to_thread(get_apu_manager)
    try:
        await asyncio.to_thread(fn, manager)
    except APURefusal as exc:
        raise HTTPException(status_code=409, detail={"code": exc.code, "message": exc.message, **exc.details}) from exc
    return {"ok": True, "status": manager.status()}


@router.get("/ports")
async def ports(_: dict = _read):
    return await asyncio.to_thread(list_serial_ports)


@router.get("/status")
async def status(_: dict = _read):
    return (await asyncio.to_thread(get_apu_manager)).status()


@router.post("/connect")
async def connect(body: ConnectRequest, _: dict = _write):
    return await _run_manager(lambda m: m.connect(body.mode, body.port, body.baudrate, body.slave, body.sim_url))


@router.post("/disconnect")
async def disconnect(_: dict = _write):
    return await _run_manager(lambda m: m.disconnect())


@router.post("/home")
async def home(body: HomeRequest, _: dict = _write):
    return await _run(lambda c: c.home(body.rpm))


@router.post("/goto")
async def goto(body: GotoRequest, _: dict = _write):
    return await _run(lambda c: c.goto(body.angle, body.dps))


@router.post("/move-by")
async def move_by(body: MoveByRequest, _: dict = _write):
    return await _run(lambda c: c.move_by(body.delta, body.dps))


@router.post("/jog")
async def jog(body: JogRequest, _: dict = _write):
    return await _run(lambda c: c.jog(1 if body.direction == "+" else -1, body.dps))


@router.post("/stop")
async def stop(_: dict = _write):
    return await _run(lambda c: c.stop())


@router.post("/brake/engage")
async def brake_engage(_: dict = _write):
    return await _run(lambda c: c.brake_manual(True))


@router.post("/brake/release")
async def brake_release(_: dict = _write):
    return await _run(lambda c: c.brake_manual(False))


@router.post("/reset-alarm")
async def reset_alarm(_: dict = _write):
    return await _run(lambda c: c.reset_alarm())


@router.get("/track")
async def track_status(_: dict = _read):
    return df_apu_tracker.status()


@router.post("/track")
async def track_start(body: TrackRequest, _: dict = _write):
    """Follow the live DOA of one DF target with the APU."""
    return await asyncio.to_thread(df_apu_tracker.start, body.target_id, body.system_id, body.doa)


@router.post("/track/stop")
async def track_stop(_: dict = _write):
    return df_apu_tracker.stop()


@router.post("/compass/connect")
async def compass_connect(body: CompassConnectRequest, _: dict = _write):
    return await _run(lambda c: c.compass_connect(body.port, body.baud, body.addr))


@router.post("/compass/disconnect")
async def compass_disconnect(_: dict = _write):
    return await _run(lambda c: c.compass_disconnect())

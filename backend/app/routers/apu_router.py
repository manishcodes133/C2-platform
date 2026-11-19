

"""APU-100KG antenna positioner — manual control endpoints."""

import asyncio
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from app.utils.bearing import calculate_apu_doa

from app.services.apu.location_service import (
    get_df_location,
    get_apu_location,
)

from app.deps import require_permission
from app.services.apu import (
    APURefusal,
    get_apu_manager,
    list_serial_ports,
)
from app.services.apu.tracker_registry import get_apu_tracker
import json

from fastapi import WebSocket, WebSocketDisconnect

router = APIRouter(prefix="/apu", tags=["apu"])

_read = Depends(require_permission("jammer", "read"))
_write = Depends(require_permission("jammer", "write"))


# ---------------------------------------------------------------------
# Request models
# ---------------------------------------------------------------------

class ConnectRequest(BaseModel):
    mode: Literal["hardware", "simulator"] = "hardware"
    apu_id: str | None = Field(
        default=None,
        description="UUID of the APU asset",
    )
    sim_url: str | None = Field(
        default=None,
        description="Simulator URL, e.g. http://192.168.1.101:5004",
    )
    port: str | int | None = Field(
        default=None,
        description="Serial COM port (e.g. 'COM3'), 'host:port' or TCP port number",
    )
    host: str | None = Field(
        default=None,
        description="TCP host / IP address for network-attached APU hardware",
    )
    baudrate: int | None = Field(
        default=None,
        description="Serial baud rate (e.g. 9600, 115200)",
    )
    slave: int | None = Field(default=None, ge=1, le=247)


class HomeRequest(BaseModel):
    rpm: float | None = Field(default=None, gt=0)


class GotoRequest(BaseModel):
    angle: float
    dps: float | None = Field(default=None, gt=0)


class MoveByRequest(BaseModel):
    delta: float
    dps: float | None = Field(default=None, gt=0)


class JogRequest(BaseModel):
    direction: Literal["+", "-"]
    dps: float | None = Field(default=None, gt=0)


class TrackRequest(BaseModel):
    apu_id: UUID = Field(..., description="UUID of the APU asset")
    target_id: str
    system_id: str | None = None
    doa: float | None = None


class CompassConnectRequest(BaseModel):
    port: str
    baud: int | None = None
    addr: int | None = Field(default=None, ge=0, le=255)


class TrackingModeRequest(BaseModel):
    apu_id: UUID
    mode: Literal["AUTO", "MANUAL"]

# ---------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------

def _refusal_to_http(exc: APURefusal) -> HTTPException:
    return HTTPException(
        status_code=409,
        detail={
            "code": exc.code,
            "message": exc.message,
            **exc.details,
        },
    )


async def _run(fn, *args):
    """Run a command against the default controller."""
    manager = await asyncio.to_thread(get_apu_manager)

    try:
        await asyncio.to_thread(fn, manager.active, *args)
        status = await asyncio.to_thread(manager.status)
    except APURefusal as exc:
        raise _refusal_to_http(exc) from exc

    return {"ok": True, "status": status}


async def _run_for_apu(apu_id: str, fn, *args):
    """Run a command against the controller registered for this APU."""
    manager = await asyncio.to_thread(get_apu_manager)

    try:
        controller = await asyncio.to_thread(
            manager.get_controller_for_apu,
            apu_id,
        )
        await asyncio.to_thread(fn, controller, *args)
        status = await asyncio.to_thread(manager.status, apu_id)
    except APURefusal as exc:
        raise _refusal_to_http(exc) from exc

    return {
        "ok": True,
        "apu_id": apu_id,
        "status": status,
    }


async def _run_selected(apu_id: str | None, fn, *args):
    """Use the selected APU or the default controller."""
    if apu_id is not None:
        return await _run_for_apu(apu_id, fn, *args)

    return await _run(fn, *args)


async def _run_manager(fn, apu_id: str | None = None):
    """Run a manager-level operation."""
    manager = await asyncio.to_thread(get_apu_manager)

    try:
        await asyncio.to_thread(fn, manager)

        if apu_id is not None:
            status = await asyncio.to_thread(manager.status, apu_id)
        else:
            status = await asyncio.to_thread(manager.status)
    except APURefusal as exc:
        raise _refusal_to_http(exc) from exc

    result = {"ok": True, "status": status}
    if apu_id is not None:
        result["apu_id"] = apu_id

    return result


# ---------------------------------------------------------------------
# Ports and status
# ---------------------------------------------------------------------

@router.get("/ports")
async def ports(_: dict = _read):
    return await asyncio.to_thread(list_serial_ports)


@router.get("/status")
async def status(
    apu_id: str | None = Query(default=None, description="Optional UUID of the APU asset"),
    _: dict = _read,
):
    """Get status for the default controller or specified APU asset."""
    manager = await asyncio.to_thread(get_apu_manager)
    return await asyncio.to_thread(manager.status, apu_id)


@router.get("/status2")
async def status_for_apu(
    apu_id: str = Query(..., description="UUID of the APU asset"),
    _: dict = _read,
):
    """Get status for a specific APU."""
    manager = await asyncio.to_thread(get_apu_manager)
    return await asyncio.to_thread(manager.status, apu_id)


# ---------------------------------------------------------------------
# Connect and disconnect
# ---------------------------------------------------------------------

@router.post("/connect")
async def connect(body: ConnectRequest, _: dict = _write):
    """Connect physical hardware or simulator with optional APU asset binding."""
    manager = await asyncio.to_thread(get_apu_manager)

    try:
        if body.mode == "simulator":
            if not body.sim_url:
                raise HTTPException(
                    status_code=400,
                    detail="sim_url is required when mode='simulator'.",
                )

            if body.apu_id is not None:
                return await _run_manager(
                    lambda m: m.connect_for_apu(
                        body.apu_id,
                        body.sim_url,
                    ),
                    apu_id=body.apu_id,
                )

            return await _run_manager(
                lambda m: m.connect(
                    "simulator",
                    sim_url=body.sim_url,
                )
            )

        # mode == "hardware"
        target_port = None
        if body.host:
            h = str(body.host).strip()
            target_port = f"{h}:{body.port}" if body.port is not None else h
        elif body.port is not None:
            target_port = str(body.port).strip()

        return await _run_manager(
            lambda m: m.connect(
                mode="hardware",
                port=target_port,
                baudrate=body.baudrate,
                slave=body.slave,
                host=body.host,
                apu_id=body.apu_id,
            ),
            apu_id=body.apu_id,
        )

    except APURefusal as exc:
        raise _refusal_to_http(exc) from exc


@router.post("/disconnect")
async def disconnect(
    apu_id: str | None = Query(default=None),
    _: dict = _write,
):
    """Disconnect one APU, or the default controller if no ID is provided."""

    if apu_id is not None:
        return await _run_manager(
            lambda m: m.disconnect_apu(apu_id),
            apu_id=apu_id,
        )

    return await _run_manager(lambda m: m.disconnect())


# ---------------------------------------------------------------------
# Home and movement commands
# ---------------------------------------------------------------------

@router.post("/home")
async def home(
    body: HomeRequest,
    apu_id: str | None = Query(default=None),
    _: dict = _write,
):
    return await _run_selected(
        apu_id,
        lambda controller, rpm: controller.home(rpm),
        body.rpm,
    )


@router.post("/home2")
async def home2(
    body: HomeRequest,
    apu_id: str = Query(..., description="UUID of the APU asset"),
    _: dict = _write,
):
    """Home a specific APU."""
    return await _run_for_apu(
        apu_id,
        lambda controller, rpm: controller.home(rpm),
        body.rpm,
    )


@router.post("/goto")
async def goto(
    body: GotoRequest,
    apu_id: str | None = Query(default=None),
    _: dict = _write,
):
    return await _run_selected(
        apu_id,
        lambda controller, angle, dps: controller.goto(angle, dps),
        body.angle,
        body.dps,
    )


@router.post("/move-by")
async def move_by(
    body: MoveByRequest,
    apu_id: str | None = Query(default=None),
    _: dict = _write,
):
    return await _run_selected(
        apu_id,
        lambda controller, delta, dps: controller.move_by(delta, dps),
        body.delta,
        body.dps,
    )


@router.post("/jog")
async def jog(
    body: JogRequest,
    apu_id: str | None = Query(default=None),
    _: dict = _write,
):
    direction = 1 if body.direction == "+" else -1

    return await _run_selected(
        apu_id,
        lambda controller, direction_value, dps: controller.jog(
            direction_value,
            dps,
        ),
        direction,
        body.dps,
    )


@router.post("/stop")
async def stop(
    apu_id: str | None = Query(default=None),
    _: dict = _write,
):
    return await _run_selected(
        apu_id,
        lambda controller: controller.stop(),
    )


@router.post("/brake/engage")
async def brake_engage(
    apu_id: str | None = Query(default=None),
    _: dict = _write,
):
    return await _run_selected(
        apu_id,
        lambda controller: controller.brake_manual(True),
    )


@router.post("/brake/release")
async def brake_release(
    apu_id: str | None = Query(default=None),
    _: dict = _write,
):
    return await _run_selected(
        apu_id,
        lambda controller: controller.brake_manual(False),
    )


@router.post("/reset-alarm")
async def reset_alarm(
    apu_id: str | None = Query(default=None),
    _: dict = _write,
):
    return await _run_selected(
        apu_id,
        lambda controller: controller.reset_alarm(),
    )


# ---------------------------------------------------------------------
# DF tracking — one tracker per APU
# ---------------------------------------------------------------------

@router.get("/track")
async def track_status(
    apu_id: str = Query(..., description="UUID of the APU asset"),
    _: dict = _read,
):
    tracker = get_apu_tracker(apu_id)
    return await asyncio.to_thread(tracker.status)


# @router.post("/track")
# async def track_start(body: TrackRequest, _: dict = _write):
#     tracker = get_apu_tracker(str(body.apu_id))

#     return await asyncio.to_thread(
#         tracker.start,
#         body.target_id,
#         body.system_id,
#         body.doa,
#     )


@router.post("/track")
async def track_start(body: TrackRequest, _: dict = _write):
    tracker = get_apu_tracker(str(body.apu_id))

    if tracker.operating_mode != "MANUAL":
        raise HTTPException(
            status_code=409,
            detail="APU is in AUTO mode. Switch to MANUAL first.",
        )

    if body.doa is None:
        raise HTTPException(
            status_code=400,
            detail="DOA bearing is required",
        )

    # TODO: Retrieve these coordinates from your existing database/services.
    # DF coordinates: locate the DF using body.system_id.
    # APU coordinates: locate the APU using body.apu_id.
    df_lat, df_lon = await get_df_location(body.system_id)
    apu_lat, apu_lon = await get_apu_location(body.apu_id)

    if None in (df_lat, df_lon, apu_lat, apu_lon):
        raise HTTPException(
            status_code=404,
            detail="DF or APU location is missing",
        )

    apu_doa = calculate_apu_doa(
        df_lat=float(df_lat),
        df_lon=float(df_lon),
        apu_lat=float(apu_lat),
        apu_lon=float(apu_lon),
        df_doa=float(body.doa),
    )

    return await asyncio.to_thread(
        tracker.start,
        target_id=body.target_id,
        system_id=body.system_id,
        doa=apu_doa,
        tracking_mode="MANUAL",
    )

    

@router.post("/track/stop")
async def track_stop(
    apu_id: str = Query(..., description="UUID of the APU asset"),
    _: dict = _write,
):
    tracker = get_apu_tracker(apu_id)
    return await asyncio.to_thread(tracker.stop)


# ---------------------------------------------------------------------
# Compass
# ---------------------------------------------------------------------

@router.post("/compass/connect")
async def compass_connect(
    body: CompassConnectRequest,
    apu_id: str | None = Query(default=None),
    _: dict = _write,
):
    return await _run_selected(
        apu_id,
        lambda controller, port, baud, addr: controller.compass_connect(
            port,
            baud,
            addr,
        ),
        body.port,
        body.baud,
        body.addr,
    )


@router.post("/compass/disconnect")
async def compass_disconnect(
    apu_id: str | None = Query(default=None),
    _: dict = _write,
):
    return await _run_selected(
        apu_id,
        lambda controller: controller.compass_disconnect(),
    )


@router.websocket("/ws/{apu_id}")
async def apu_status_websocket(
    websocket: WebSocket,
    apu_id: str,
):
    """
    Stream status updates for one APU over WebSocket.
    The frontend no longer needs to poll /status2.
    """
    await websocket.accept()

    manager = await asyncio.to_thread(get_apu_manager)

    try:
        while True:
            try:
                # manager.status() is synchronous, so run it in a thread.
                status = await asyncio.to_thread(
                    manager.status,
                    apu_id,
                )

                # Convert the status to JSON-compatible data.
                if hasattr(status, "model_dump"):
                    status = status.model_dump(mode="json")
                elif hasattr(status, "dict"):
                    status = status.dict()

                await websocket.send_json({
                    "type": "apu_status",
                    "apu_id": apu_id,
                    "data": status,
                })

            except APURefusal as exc:
                await websocket.send_json({
                    "type": "error",
                    "apu_id": apu_id,
                    "message": str(exc),
                })

            # Backend-side refresh interval.
            await asyncio.sleep(0.5)

    except WebSocketDisconnect:
        pass

    except Exception as exc:
        try:
            await websocket.close(code=1011, reason="APU status stream failed")
        except Exception:
            pass


@router.post("/tracking-mode")
async def change_tracking_mode(
    body: TrackingModeRequest,
    _: dict = _write,
):
    tracker = get_apu_tracker(str(body.apu_id))

    try:
        result = await asyncio.to_thread(
            tracker.set_operating_mode,
            body.mode,
        )
        return {
            "ok": True,
            "message": f"APU operating mode changed to {body.mode}",
            "tracking": result,
        }

    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    except Exception as exc:
        raise HTTPException(status_code=409, detail=str(exc))
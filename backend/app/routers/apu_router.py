# """APU-100KG antenna positioner — manual control endpoints.

# Drives either the real Moons' M54S drive over Modbus RTU (the backend must
# run on the machine the USB-RS485 adapter is plugged into) or an APU network
# simulator over its REST API (mode="simulator", sim_url="IP:5004").
# """

# import asyncio
# from typing import Literal
# from uuid import UUID

# from app.services.apu.tracker_registry import get_apu_tracker
# from fastapi import APIRouter, Depends, HTTPException
# from pydantic import BaseModel, Field

# from app.deps import require_permission
# from app.services.apu import APURefusal, get_apu_manager, list_serial_ports
# # from app.services.apu.df_tracker import df_apu_tracker

# router = APIRouter(prefix="/apu", tags=["apu"])

# _read = Depends(require_permission("jammer", "read"))
# _write = Depends(require_permission("jammer", "write"))


# class ConnectRequest(BaseModel):
#     mode: Literal["hardware", "simulator"] = "hardware"
#     sim_url: str | None = None
#     port: str | None = None
#     baudrate: Literal[9600, 19200, 38400, 57600, 115200] | None = None
#     slave: int | None = Field(default=None, ge=1, le=247)


# class HomeRequest(BaseModel):
#     rpm: float | None = Field(default=None, gt=0)


# class GotoRequest(BaseModel):
#     angle: float
#     dps: float | None = Field(default=None, gt=0)
#     # target_id = str


# class MoveByRequest(BaseModel):
#     delta: float
#     dps: float | None = Field(default=None, gt=0)


# class JogRequest(BaseModel):
#     direction: Literal["+", "-"]
#     dps: float | None = Field(default=None, gt=0)


# class TrackRequest(BaseModel):
#     apu_id: UUID = Field(..., description="UUID of the APU asset")
#     target_id: str
#     system_id: str | None = None
#     doa: float | None = None


# class CompassConnectRequest(BaseModel):
#     port: str
#     baud: int | None = None
#     addr: int | None = Field(default=None, ge=0, le=255)


# async def _run(fn, *args):
#     """Run a controller command off the event loop and map refusals to HTTP 409."""
#     manager = await asyncio.to_thread(get_apu_manager)
#     try:
#         await asyncio.to_thread(fn, manager.active, *args)
#     except APURefusal as exc:
#         raise HTTPException(status_code=409, detail={"code": exc.code, "message": exc.message, **exc.details}) from exc
#     return {"ok": True, "status": manager.status()}

# async def _run2(fn, *args, apu_id: str | None = None):
#     """Run a controller command off the event loop and map refusals to HTTP 409."""
#     manager = await asyncio.to_thread(get_apu_manager)

#     try:
#         if apu_id is not None:
#             await asyncio.to_thread(manager.home, apu_id, *args)
#         else:
#             await asyncio.to_thread(fn, manager.active, *args)
#     except APURefusal as exc:
#         raise HTTPException(
#             status_code=409,
#             detail={
#                 "code": exc.code,
#                 "message": exc.message,
#                 **exc.details,
#             },
#         ) from exc

#     return {"ok": True, "status": manager.status(apu_id)}


# async def _run_manager(fn):
#     manager = await asyncio.to_thread(get_apu_manager)
#     try:
#         await asyncio.to_thread(fn, manager)
#     except APURefusal as exc:
#         raise HTTPException(status_code=409, detail={"code": exc.code, "message": exc.message, **exc.details}) from exc
#     return {"ok": True, "status": manager.status()}

# # from fastapi import Depends
# # from sqlalchemy import func, select
# # from sqlalchemy.ext.asyncio import AsyncSession

# # @router.get("/apu", response_model=list[AssetRead])
# # async def list_apu_assets(
# #     db: AsyncSession = Depends(get_db),
# #     _claims: dict = Depends(require_permission("assets", "read")),
# # ):
# #     """List APU assets for the APU selection dropdown."""

# #     result = await db.execute(
# #         select(Asset)
# #         .where(func.upper(Asset.type) == "APU")
# #         .order_by(Asset.name.asc())
# #     )

# #     rows = result.scalars().all()

# #     return [_to_asset_read(row) for row in rows]



# @router.get("/ports")
# async def ports(_: dict = _read):
#     return await asyncio.to_thread(list_serial_ports)


# @router.get("/status")
# async def status(_: dict = _read):
#     return (await asyncio.to_thread(get_apu_manager)).status()
# from fastapi import Query


# @router.get("/status2")
# async def status(
#     apu_id: str = Query(..., description="UUID of the APU"),
#     _: dict = _read,
# ):
#     manager = await asyncio.to_thread(get_apu_manager)
#     return await asyncio.to_thread(manager.status, apu_id)


# @router.post("/connect")
# async def connect(body: ConnectRequest, _: dict = _write):
#     return await _run_manager(lambda m: m.connect(body.mode, body.port, body.baudrate, body.slave, body.sim_url))


# @router.post("/disconnect")
# async def disconnect(_: dict = _write):
#     return await _run_manager(lambda m: m.disconnect())


# @router.post("/home")
# async def home(body: HomeRequest, _: dict = _write):
#     return await _run(lambda c: c.home(body.rpm))
# # @router.post("/home")
# # async def home(
# #     body: HomeRequest,
# #     apu_id: str = Query(..., description="UUID of the APU"),
# #     _: dict = _write,
# # ):
# #     manager = await asyncio.to_thread(get_apu_manager)

# #     return await _run(
# #         lambda c: c.home(body.rpm)
# #     )

# @router.post("/home2")
# async def home2(
#     body: HomeRequest,
#     apu_id: str = Query(..., description="UUID of the APU"),
#     _: dict = _write,
# ):
#     return await _run2(
#         lambda c: c.home(body.rpm),
#         body.rpm,
#         apu_id=apu_id,
#     )
    
# @router.post("/goto")
# async def goto(body: GotoRequest, _: dict = _write):
#     return await _run(lambda c: c.goto(body.angle, body.dps))


# @router.post("/move-by")
# async def move_by(body: MoveByRequest, _: dict = _write):
#     return await _run(lambda c: c.move_by(body.delta, body.dps))


# @router.post("/jog")
# async def jog(body: JogRequest, _: dict = _write):
#     return await _run(lambda c: c.jog(1 if body.direction == "+" else -1, body.dps))


# @router.post("/stop")
# async def stop(_: dict = _write):
#     return await _run(lambda c: c.stop())


# @router.post("/brake/engage")
# async def brake_engage(_: dict = _write):
#     return await _run(lambda c: c.brake_manual(True))


# @router.post("/brake/release")
# async def brake_release(_: dict = _write):
#     return await _run(lambda c: c.brake_manual(False))


# @router.post("/reset-alarm")
# async def reset_alarm(_: dict = _write):
#     return await _run(lambda c: c.reset_alarm())


# # @router.get("/track")
# # async def track_status(_: dict = _read):
# #     return df_apu_tracker.status()

# @router.get("/track")
# async def track_status(
#     apu_id: str = Query(..., description="UUID of the APU"),
#     _: dict = _read,
# ):
#     tracker = get_apu_tracker(apu_id)
#     return tracker.status()


# @router.post("/track/stop")
# async def track_stop(
#     apu_id: str = Query(..., description="UUID of the APU"),
#     _: dict = _write,
# ):
#     tracker = get_apu_tracker(apu_id)
#     return await asyncio.to_thread(tracker.stop)


# # @router.post("/track")
# # async def track_start(body: TrackRequest, _: dict = _write):
# #     """Follow the live DOA of one DF target with the APU."""
# #     return await asyncio.to_thread(df_apu_tracker.start, body.target_id, body.system_id, body.doa)
# @router.post("/track")
# async def track_start(
#     body: TrackRequest,
#     _: dict = _write,
# ):
#     """Follow the live DOA of a DF target using the selected APU asset."""
#     tracker = get_apu_tracker(str(body.apu_id))

#     return await asyncio.to_thread(
#         tracker.start,
#         body.target_id,
#         body.system_id,
#         body.doa,
#     )

# # @router.post("/track/stop")
# # async def track_stop(_: dict = _write):
# #     return df_apu_tracker.stop()

# @router.post("/track/stop")
# async def track_stop(
#     apu_id: str = Query(..., description="UUID of the APU"),
#     _: dict = _write,
# ):
#     tracker = get_apu_tracker(apu_id)
#     return await asyncio.to_thread(tracker.stop)


# @router.post("/compass/connect")
# async def compass_connect(body: CompassConnectRequest, _: dict = _write):
#     return await _run(lambda c: c.compass_connect(body.port, body.baud, body.addr))


# @router.post("/compass/disconnect")
# async def compass_disconnect(_: dict = _write):
#     return await _run(lambda c: c.compass_disconnect())






"""APU-100KG antenna positioner — manual control endpoints."""

import asyncio
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from app.deps import require_permission
from app.services.apu import (
    APURefusal,
    get_apu_manager,
    list_serial_ports,
)
from app.services.apu.tracker_registry import get_apu_tracker

router = APIRouter(prefix="/apu", tags=["apu"])

_read = Depends(require_permission("jammer", "read"))
_write = Depends(require_permission("jammer", "write"))


# ---------------------------------------------------------------------
# Request models
# ---------------------------------------------------------------------

class ConnectRequest(BaseModel):
    mode: Literal["hardware", "simulator"] = "hardware"
    # apu_id: str | None = Field(
    #     default=None,
    #     description="UUID of the APU asset",
    # )
    apu_id: str
    sim_url: str | None = Field(
        default=None,
        description="Simulator URL, e.g. http://192.168.1.101:5004",
    )
    port: str | None = None
    baudrate: Literal[9600, 19200, 38400, 57600, 115200] | None = None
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
async def status(_: dict = _read):
    """Get status for the default controller."""
    manager = await asyncio.to_thread(get_apu_manager)
    return await asyncio.to_thread(manager.status)


@router.get("/status2")
async def status_for_apu(
    apu_id: str = Query(..., description="UUID of the APU asset"),
    _: dict = _read,
):
    """Get status for a specific APU."""
    manager = await asyncio.to_thread(get_apu_manager)

    try:
        return await asyncio.to_thread(manager.status, apu_id)
    except APURefusal as exc:
        raise _refusal_to_http(exc) from exc


# ---------------------------------------------------------------------
# Connect and disconnect
# ---------------------------------------------------------------------

@router.post("/connect")
async def connect(body: ConnectRequest, _: dict = _write):
    """Connect the default controller or register an individual simulator."""

    manager = await asyncio.to_thread(get_apu_manager)

    try:
        if body.apu_id is not None:
            if body.mode != "simulator":
                raise HTTPException(
                    status_code=400,
                    detail="Per-APU connections require mode='simulator'.",
                )

            if not body.sim_url:
                raise HTTPException(
                    status_code=400,
                    detail="sim_url is required when apu_id is provided.",
                )

            return await _run_manager(
                lambda m: m.connect_for_apu(
                    body.apu_id,
                    body.sim_url,
                ),
                apu_id=body.apu_id,
            )

        return await _run_manager(
            lambda m: m.connect(
                body.mode,
                body.port,
                body.baudrate,
                body.slave,
                body.sim_url,
            )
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


@router.post("/track")
async def track_start(body: TrackRequest, _: dict = _write):
    tracker = get_apu_tracker(str(body.apu_id))

    return await asyncio.to_thread(
        tracker.start,
        body.target_id,
        body.system_id,
        body.doa,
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

from fastapi import APIRouter, Depends, WebSocket
from sqlalchemy.ext.asyncio import AsyncSession
from typing import List

from app.schemas.jammer.schemas import (
    JammerSystemStatusRead,
    JammerFrequencyBandRead,
    JammerModeRead,
)
from app.services.jammer import crud
from app.db.session import get_async_session
from app.websocket.jammer.streams import (
    waveform_stream_generator,
    fft_stream_generator,
    threat_stream_generator,
)

router = APIRouter(prefix="/api/v1/jammer", tags=["jammer"])


@router.get("/system/status", response_model=JammerSystemStatusRead)
async def read_system_status(session: AsyncSession = Depends(get_async_session)):
    s = await crud.get_system_status(session)
    return s


@router.get("/bands", response_model=List[JammerFrequencyBandRead])
async def list_bands(session: AsyncSession = Depends(get_async_session)):
    return await crud.list_frequency_bands(session)


@router.get("/modes", response_model=List[JammerModeRead])
async def list_modes(session: AsyncSession = Depends(get_async_session)):
    return await crud.list_frequency_bands(session)


# WebSocket endpoints (simple examples)
@router.websocket("/ws/waveform")
async def ws_waveform(ws: WebSocket):
    await ws.accept()
    async for pt in waveform_stream_generator():
        await ws.send_json(pt)


@router.websocket("/ws/fft")
async def ws_fft(ws: WebSocket):
    await ws.accept()
    async for pt in fft_stream_generator():
        await ws.send_json(pt)


@router.websocket("/ws/threats")
async def ws_threats(ws: WebSocket):
    await ws.accept()
    async for pt in threat_stream_generator():
        await ws.send_json(pt)

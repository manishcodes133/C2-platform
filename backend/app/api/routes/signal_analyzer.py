from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from jose import JWTError
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
import logging

from app.core.security import decode_access_token
from app.core.signal_stream_hub import signal_stream_hub
from app.database import get_db
from app.deps import require_permission
from app.models import SignalAnalyzer
from app.schemas import SignalAnalyzerResponse, SpectrumData, WaterfallData
from app.services.signal_analyzer_service import (
    get_latest_stream_spectrum,
    get_waterfall_history,
    process_wav_bytes,
    save_wav_upload_record,
)
from app.services.signal_control_service import signal_control_state

router = APIRouter(prefix="/signal", tags=["signal_analyzer"])

logger = logging.getLogger(__name__)


class LiveConnectRequest(BaseModel):
    host: str | None = None
    port: int | None = None


def _authorize_websocket(websocket: WebSocket) -> dict[str, Any] | None:
    token = websocket.query_params.get("token") or websocket.cookies.get("access_token")
    if not token:
        return None
    try:
        payload = decode_access_token(token)
    except JWTError:
        return None
    if not payload.get("sub"):
        return None
    return payload


@router.get("/logs", response_model=list[SignalAnalyzerResponse])
async def get_signal_logs(
    limit: int = Query(200, ge=1, le=1000),
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    try:
        query = select(SignalAnalyzer).order_by(SignalAnalyzer.timestamp.desc()).limit(limit)
        result = await db.execute(query)
        rows = result.scalars().all()
        return rows
    except Exception as exc:
        logger.exception("Error fetching signal logs: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to fetch signal logs")


@router.get("/spectrum", response_model=SpectrumData)
async def get_signal_spectrum(
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    try:
        spectrum = get_latest_stream_spectrum()
        if spectrum is not None:
            return spectrum

        query = select(SignalAnalyzer).order_by(SignalAnalyzer.timestamp.desc()).limit(256)
        result = await db.execute(query)
        records = result.scalars().all()
        if not records:
            raise HTTPException(status_code=404, detail="No signal records available")

        frequencies = [float(record.frequency_hz) for record in records if record.frequency_hz is not None]
        powers = [float(record.power_dbm or 0.0) for record in records]
        timestamp = records[0].timestamp or datetime.now(timezone.utc)
        return SpectrumData(frequencies=frequencies, powers=powers, timestamp=timestamp)
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Error fetching signal spectrum: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to load signal spectrum")


@router.get("/waterfall", response_model=list[WaterfallData])
async def get_signal_waterfall(
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    try:
        buffer = get_waterfall_history()
        if buffer:
            return buffer

        query = select(SignalAnalyzer).order_by(SignalAnalyzer.timestamp.desc()).limit(64)
        result = await db.execute(query)
        records = result.scalars().all()
        if not records:
            raise HTTPException(status_code=404, detail="No waterfall history available")

        newest = records[0]
        return [
            WaterfallData(
                timestamp=newest.timestamp or datetime.now(timezone.utc),
                frequencies=[float(r.frequency_hz) for r in records if r.frequency_hz is not None],
                powers=[float(r.power_dbm or 0.0) for r in records],
            )
        ]
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Error fetching signal waterfall: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to load waterfall data")


@router.post("/upload", response_model=SpectrumData)
async def upload_wav_file(
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    if file.content_type not in {"audio/wav", "audio/x-wav", "audio/wave"}:
        raise HTTPException(status_code=400, detail="Unsupported file type")

    content = await file.read()
    try:
        spectrum, sample_count = await run_in_threadpool(process_wav_bytes, content)
        await save_wav_upload_record(db, file.filename or "wav_upload", spectrum, sample_count)
        return spectrum
    except ValueError as exc:
        logger.warning("Invalid WAV upload attempt: %s", exc)
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        logger.exception("Failed to process WAV upload: %s", exc)
        raise HTTPException(status_code=500, detail="Invalid WAV upload")


@router.post("/stream/start")
async def start_signal_stream(
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    try:
        await signal_control_state.start_stream()
        return {"ok": True, "stream_running": signal_control_state.stream_running}
    except Exception as exc:
        logger.exception("Failed to start signal stream: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to start stream")


@router.post("/stream/stop")
async def stop_signal_stream(
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    try:
        await signal_control_state.stop_stream()
        return {"ok": True, "stream_running": signal_control_state.stream_running}
    except Exception as exc:
        logger.exception("Failed to stop signal stream: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to stop stream")


@router.post("/play")
async def play_wav(
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    try:
        await signal_control_state.play_wav()
        return {"ok": True, "wav_state": signal_control_state.wav_state}
    except Exception as exc:
        logger.exception("Failed to play WAV: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to play WAV")


@router.post("/pause")
async def pause_wav(
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    try:
        await signal_control_state.pause_wav()
        return {"ok": True, "wav_state": signal_control_state.wav_state}
    except Exception as exc:
        logger.exception("Failed to pause WAV: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to pause WAV")


@router.post("/stop")
async def stop_wav(
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    try:
        await signal_control_state.stop_wav()
        return {"ok": True, "wav_state": signal_control_state.wav_state}
    except Exception as exc:
        logger.exception("Failed to stop WAV: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to stop WAV")


@router.post("/live/connect")
async def connect_live(
    payload: LiveConnectRequest,
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    try:
        await signal_control_state.connect_live()
        return {"ok": True, "live_connected": signal_control_state.live_connected, "host": payload.host, "port": payload.port}
    except Exception as exc:
        logger.exception("Failed to connect live device: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to connect live device")


@router.post("/live/disconnect")
async def disconnect_live(
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    try:
        await signal_control_state.disconnect_live()
        return {"ok": True, "live_connected": signal_control_state.live_connected}
    except Exception as exc:
        logger.exception("Failed to disconnect live device: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to disconnect live device")


@router.websocket("/stream")
async def websocket_signal_stream(websocket: WebSocket):
    claims = _authorize_websocket(websocket)
    if claims is None:
        await websocket.close(code=1008)
        return

    await signal_stream_hub.connect(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        await signal_stream_hub.disconnect(websocket)
    except Exception:
        await signal_stream_hub.disconnect(websocket)

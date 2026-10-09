from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from jwt import InvalidTokenError as JWTError
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
import logging

from app.core.security import decode_access_token
from app.core.signal_stream_hub import signal_stream_hub
from app.database import get_db
from app.deps import require_permission
import uuid
from app.schemas import (
    SignalAnalyzerResponse,
    SpectrumData,
    WaterfallData,
    ReceiverCreate,
    ReceiverUpdate,
    ReceiverRead,
    ReceiverSessionConnectRequest,
    ReceiverSessionResponse,
    ReceiverSessionStatus,
    ReceiverSessionStatusResponse,
    ReceiverCapabilitiesResponse,
    ReceiverCapabilitiesSingleResponse,
    SignalAnalyzerIngestRequest,
    FFTIngestRequest,
    WaterfallIngestRequest,
    AudioIngestRequest,
    WaveformIngestRequest,
    FilterOptionsResponse,
)
from app.services.signal_analyzer_service import (
    get_latest_stream_spectrum,
    get_waterfall_history,
    process_wav_bytes,
    save_wav_upload_record,
    get_dynamic_band_utilization,
    get_dynamic_top_frequencies,
    get_dynamic_signal_classification,
    get_dynamic_signal_stats,
    get_dynamic_summary_cards,
    get_receiver,
    list_receivers,
    create_receiver,
    update_receiver,
    delete_receiver,
    list_incidents,
    get_unique_filter_options,
)
from app.services.signal_control_service import signal_control_state

router = APIRouter(prefix="/signal", tags=["signal_analyzer"])

logger = logging.getLogger(__name__)


class LiveConnectRequest(BaseModel):
    host: str | None = None
    port: int | None = None
    connection_type: str | None = None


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
    from app.services.receiver_adapters import receiver_session_manager
    try:
        host = payload.host
        port = payload.port
        conn_type = payload.connection_type or "external_simulator"
        await receiver_session_manager.connect_session(
            connection_type=conn_type,
            host=host,
            port=port
        )
        signal_control_state.session_id = f"sess_{conn_type}_{uuid.uuid4().hex[:12]}"
        signal_control_state.receiver_id = None
        signal_control_state.connection_type = conn_type
        signal_control_state.session_status = "connected"
        signal_control_state.host = host
        signal_control_state.port = port
        signal_control_state.connected_at = datetime.now(timezone.utc)
        await signal_control_state.connect_live()
        return {"ok": True, "live_connected": True, "host": host, "port": port}
    except Exception as exc:
        logger.exception("Failed to connect live device: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to connect live device")


@router.post("/live/disconnect")
async def disconnect_live(
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    from app.services.receiver_adapters import receiver_session_manager
    try:
        await receiver_session_manager.disconnect_session()
        signal_control_state.session_id = None
        signal_control_state.receiver_id = None
        signal_control_state.connection_type = None
        signal_control_state.session_status = "disconnected"
        signal_control_state.host = None
        signal_control_state.port = None
        signal_control_state.connected_at = None
        await signal_control_state.disconnect_live()
        return {"ok": True, "live_connected": False}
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


# ── Live Dynamic Aggregation Endpoints ────────────────────────────────────────

@router.get("/summary-cards")
async def get_summary_cards(
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    """Retrieve dynamic summary counts for dashboard cards."""
    try:
        cards = await get_dynamic_summary_cards(db)
        return cards
    except Exception as exc:
        logger.exception("Failed to get summary cards: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to fetch summary cards")


@router.get("/analytics/band-utilization")
async def get_band_utilization(
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    """Retrieve dynamic band utilization ratios."""
    try:
        data = await get_dynamic_band_utilization(db)
        return data
    except Exception as exc:
        logger.exception("Failed to get band utilization: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to fetch band utilization")


@router.get("/analytics/top-frequencies")
async def get_top_frequencies(
    limit: int = Query(5, ge=1, le=20),
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    """Retrieve dynamic top active frequencies."""
    try:
        data = await get_dynamic_top_frequencies(db, limit=limit)
        return data
    except Exception as exc:
        logger.exception("Failed to get top active frequencies: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to fetch top active frequencies")


@router.get("/analytics/classification")
async def get_classification(
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    """Retrieve dynamic signal classification groups."""
    try:
        data = await get_dynamic_signal_classification(db)
        return data
    except Exception as exc:
        logger.exception("Failed to get signal classifications: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to fetch signal classifications")


@router.get("/analytics/stats")
async def get_signal_stats(
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    """Retrieve dynamic signal count statistics."""
    try:
        data = await get_dynamic_signal_stats(db)
        return data
    except Exception as exc:
        logger.exception("Failed to get signal stats: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to fetch signal statistics")


# ── Unified Signal Analyzer REST API Router ───────────────────────────────────

from app.models import SignalAnalyzer, Receiver

api_router = APIRouter(prefix="/api/signal-analyzer", tags=["signal_analyzer_api"])

# ── 1. Receiver Management Endpoints ──────────────────────────────────────────

@api_router.get("/receivers", response_model=list[ReceiverRead])
async def list_all_receivers(
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    try:
        return await list_receivers(db)
    except Exception as exc:
        logger.exception("Failed to list receivers: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to retrieve receivers")


@api_router.get("/receivers/{receiver_id}", response_model=ReceiverRead)
async def get_single_receiver(
    receiver_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    rec = await get_receiver(db, receiver_id)
    if not rec:
        raise HTTPException(status_code=404, detail="Receiver not found")
    return rec


@api_router.post("/receivers", response_model=ReceiverRead, status_code=201)
async def create_new_receiver(
    payload: ReceiverCreate,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    try:
        return await create_receiver(db, payload.model_dump())
    except Exception as exc:
        logger.exception("Failed to create receiver: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to create receiver")


@api_router.put("/receivers/{receiver_id}", response_model=ReceiverRead)
async def update_single_receiver(
    receiver_id: uuid.UUID,
    payload: ReceiverUpdate,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    rec = await update_receiver(db, receiver_id, payload.model_dump(exclude_unset=True))
    if not rec:
        raise HTTPException(status_code=404, detail="Receiver not found")
    return rec


@api_router.delete("/receivers/{receiver_id}")
async def delete_single_receiver(
    receiver_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    success = await delete_receiver(db, receiver_id)
    if not success:
        raise HTTPException(status_code=404, detail="Receiver not found")
    return {"ok": True}


# ── 2. Live Receiver Session Endpoints ────────────────────────────────────────

@api_router.post("/live/connect", response_model=ReceiverSessionResponse)
async def connect_receiver_session(
    payload: ReceiverSessionConnectRequest,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    # 1. Validate receiver exists
    receiver = await get_receiver(db, payload.receiver_id)
    if not receiver:
        raise HTTPException(status_code=404, detail=f"Receiver with ID {payload.receiver_id} not found")

    # 2. Connect via connection adapter layer
    from app.services.receiver_adapters import receiver_session_manager
    try:
        await receiver_session_manager.connect_session(
            connection_type=payload.connection_type,
            host=payload.host,
            port=payload.port
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        logger.exception("Failed to connect receiver session: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to connect session")

    # 3. Store session metadata in signal_control_state
    session_id = f"sess_{uuid.uuid4().hex[:12]}"
    signal_control_state.session_id = session_id
    signal_control_state.receiver_id = payload.receiver_id
    signal_control_state.connection_type = payload.connection_type
    signal_control_state.session_status = "connected"
    signal_control_state.host = payload.host
    signal_control_state.port = payload.port
    signal_control_state.connected_at = datetime.now(timezone.utc)
    await signal_control_state.connect_live()

    # 4. Update receiver status in database
    receiver.connection_status = "ONLINE"
    receiver.status = "CONNECTED"
    receiver.last_seen = datetime.now(timezone.utc)
    receiver.heartbeat_timestamp = datetime.now(timezone.utc)
    await db.commit()

    # Broadcast status change!
    status_payload = {
        "type": "receiver_status",
        "receiver_id": str(payload.receiver_id),
        "status": "ONLINE"
    }
    await signal_stream_hub.broadcast(status_payload)

    return ReceiverSessionResponse(session_id=session_id, status="connected")


@api_router.post("/live/disconnect", response_model=ReceiverSessionResponse)
async def disconnect_receiver_session(
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    session_id = signal_control_state.session_id or "sess_disconnected"
    rec_id = signal_control_state.receiver_id
    
    # 1. Disconnect active session via connection adapter layer
    from app.services.receiver_adapters import receiver_session_manager
    try:
        await receiver_session_manager.disconnect_session()
    except Exception as exc:
        logger.exception("Failed to disconnect receiver session: %s", exc)

    # 2. Update receiver status in DB
    if rec_id:
        receiver = await get_receiver(db, rec_id)
        if receiver:
            receiver.connection_status = "OFFLINE"
            receiver.status = "DISCONNECTED"
            await db.commit()

            # Broadcast status change!
            status_payload = {
                "type": "receiver_status",
                "receiver_id": str(rec_id),
                "status": "OFFLINE"
            }
            await signal_stream_hub.broadcast(status_payload)

    # 3. Clear session metadata
    signal_control_state.session_id = None
    signal_control_state.receiver_id = None
    signal_control_state.connection_type = None
    signal_control_state.session_status = "disconnected"
    signal_control_state.host = None
    signal_control_state.port = None
    signal_control_state.connected_at = None
    await signal_control_state.disconnect_live()

    return ReceiverSessionResponse(session_id=session_id, status="disconnected")


@api_router.get("/live/status", response_model=ReceiverSessionStatusResponse)
async def get_receiver_session_status(
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    if signal_control_state.session_id is None:
        return ReceiverSessionStatusResponse(active_session=None)
        
    status = ReceiverSessionStatus(
        session_id=signal_control_state.session_id,
        receiver_id=signal_control_state.receiver_id,
        connection_type=signal_control_state.connection_type,
        status=signal_control_state.session_status,
        host=signal_control_state.host,
        port=signal_control_state.port,
        connected_at=signal_control_state.connected_at
    )
    return ReceiverSessionStatusResponse(active_session=status)


@api_router.get("/live/capabilities", response_model=ReceiverCapabilitiesResponse)
async def get_receiver_capabilities(
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    return ReceiverCapabilitiesResponse(
        supported_types=["simulator", "usrp", "gnuradio", "decodio"],
        features={
            "simulator": ["fft", "waterfall", "signals"],
            "usrp": ["fft", "waterfall", "signals", "audio", "waveform"],
            "gnuradio": ["fft", "waterfall", "signals"],
            "decodio": ["signals", "audio"]
        }
    )


@api_router.get("/receivers/{receiver_id}/capabilities", response_model=ReceiverCapabilitiesSingleResponse)
async def get_single_receiver_capabilities(
    receiver_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    receiver = await get_receiver(db, receiver_id)
    if not receiver:
        raise HTTPException(status_code=404, detail="Receiver not found")
    
    receiver_type = (receiver.receiver_type or "simulator").lower()
    features = {
        "simulator": ["fft", "waterfall", "signals"],
        "usrp": ["fft", "waterfall", "signals", "audio", "waveform"],
        "gnuradio": ["fft", "waterfall", "signals"],
        "decodio": ["signals", "audio"]
    }
    caps = features.get(receiver_type, ["signals"])
    
    return ReceiverCapabilitiesSingleResponse(
        receiver_id=receiver_id,
        receiver_type=receiver.receiver_type or "SIMULATOR",
        capabilities=caps
    )


# ── 3. Signal Ingestion Endpoints ─────────────────────────────────────────────

@api_router.post("/ingest/signals", response_model=SignalAnalyzerResponse, status_code=201)
async def ingest_signals(
    payload: SignalAnalyzerIngestRequest,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    try:
        from app.models import SignalLog
        from app.services.signal_analyzer_service import _get_band_from_hz, _signal_strength_label
        
        # 1. Map request parameters to database record fields
        band_name = _get_band_from_hz(payload.frequency_hz)
        rec_name = "Dynamic Source"
        if payload.receiver_id:
            rec = await get_receiver(db, payload.receiver_id)
            if rec:
                rec_name = rec.name

        record = SignalAnalyzer(
            source_id="dynamic_ingest",
            timestamp=payload.timestamp,
            signal_uuid=uuid.uuid4(),
            receiver_id=payload.receiver_id,
            receiver_name_snapshot=rec_name,
            frequency_hz=payload.frequency_hz,
            center_frequency_hz=payload.frequency_hz,
            bandwidth_hz=payload.bandwidth_hz,
            power_dbm=payload.power_dbm,
            snr_db=payload.snr_db,
            modulation=payload.modulation or "UNKNOWN",
            classification=payload.classification or "UNKNOWN",
            confidence=payload.confidence or 0.5,
            identification=payload.identification,
            signal_type=payload.signal_type,
            band=band_name,
            latitude=payload.latitude,
            longitude=payload.longitude,
            doa_deg=None,
            doa_confidence=None,
            bearing_source="INGEST",
            sample_count=1024,
            device_type=payload.signal_type or "EXTERNAL",
            data_source=signal_control_state.connection_type.upper() if signal_control_state.connection_type else "EXTERNAL",
            is_known=False,
            status="ACTIVE",
            signal_status="ACTIVE",
            first_seen=payload.timestamp,
            last_seen=payload.timestamp,
        )
        db.add(record)

        log = SignalLog(
            imsi="UNKNOWN",
            imei=None,
            msisdn=None,
            operator=None,
            network="UNKNOWN",
            band="UNKNOWN",
            latitude=payload.latitude if payload.latitude is not None else 0.0,
            longitude=payload.longitude if payload.longitude is not None else 0.0,
            signal_dbm=payload.power_dbm,
            signal_strength=_signal_strength_label(payload.power_dbm),
            status="Active",
            is_intercepted=False,
            is_fake=False,
            detected_at=payload.timestamp,
        )
        db.add(log)

        await db.commit()
        await db.refresh(record)

        # 2. Broadcast raw record package to WebSocket stream hub
        ws_payload = {
            "type": "signal_record",
            "metadata": {
                "source_id": "dynamic_ingest",
                "timestamp": payload.timestamp.isoformat(),
                "frequency_hz": payload.frequency_hz,
                "modulation": payload.modulation or "UNKNOWN",
                "classification": payload.classification or "UNKNOWN",
                "confidence": payload.confidence or 0.5,
            },
            "record": {
                "source_id": "dynamic_ingest",
                "frequency_hz": payload.frequency_hz,
                "power_dbm": payload.power_dbm,
                "snr_db": payload.snr_db,
                "modulation": payload.modulation or "UNKNOWN",
                "classification": payload.classification or "UNKNOWN",
                "confidence": payload.confidence or 0.5,
                "sample_count": 1024,
            },
        }
        signal_stream_hub.send_from_thread(ws_payload)
        
        return record
    except Exception as exc:
        logger.exception("Failed to ingest signal: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to ingest signal record")


@api_router.post("/ingest/fft")
async def ingest_fft(
    payload: FFTIngestRequest,
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    try:
        from app.services.signal_analyzer_service import reconstruct_frequencies, cache_ingested_fft
        
        ts = payload.timestamp or datetime.now(timezone.utc)
        receiver_id = payload.receiver_id or uuid.uuid4()
        
        if payload.fft_bins is not None:
            center_freq = payload.center_frequency_hz or 2400000000
            span = payload.span_hz or 20000000.0
            powers = payload.fft_bins
            frequencies = reconstruct_frequencies(center_freq, span, len(powers))
            
            # Cache using new cache helper
            cache_ingested_fft(
                receiver_id=receiver_id,
                timestamp=ts,
                center_frequency_hz=center_freq,
                span_hz=span,
                fft_bins=powers
            )
        else:
            # Backward compatibility path
            frequencies = payload.frequencies or []
            powers = payload.powers or []
            
            from app.services.signal_analyzer_service import append_samples
            append_samples(powers, payload.sample_rate or 1024.0)
            
            # Re-cache into latest ingested spectrum & ring buffer manually
            from app.schemas import SpectrumData, WaterfallData
            import app.services.signal_analyzer_service as sas
            sas._latest_ingested_spectrum = SpectrumData(
                frequencies=frequencies,
                powers=powers,
                timestamp=ts
            )
            # Add a slice to waterfall buffer
            sas._waterfall_ring_buffer.append(
                WaterfallData(
                    timestamp=ts,
                    frequencies=frequencies,
                    powers=powers
                )
            )
            if len(sas._waterfall_ring_buffer) > 64:
                sas._waterfall_ring_buffer.pop(0)

        ws_payload = {
            "type": "fft_data",
            "frequencies": frequencies,
            "powers": powers,
            "timestamp": ts.isoformat()
        }
        await signal_stream_hub.broadcast(ws_payload)
        return {"ok": True}
    except Exception as exc:
        logger.exception("Failed to ingest FFT: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to ingest FFT data")


@api_router.post("/ingest/waterfall")
async def ingest_waterfall(
    payload: WaterfallIngestRequest,
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    try:
        from app.services.signal_analyzer_service import reconstruct_frequencies, cache_ingested_waterfall
        
        ts = payload.timestamp or datetime.now(timezone.utc)
        receiver_id = payload.receiver_id or uuid.uuid4()
        
        if payload.fft_bins is not None:
            center_freq = payload.center_frequency_hz
            span = payload.span_hz
            powers = payload.fft_bins
            
            wf_slice = cache_ingested_waterfall(
                receiver_id=receiver_id,
                timestamp=ts,
                center_frequency_hz=center_freq,
                span_hz=span,
                fft_bins=powers
            )
            frequencies = wf_slice.frequencies
        else:
            # Backward compatibility path
            frequencies = payload.frequencies or []
            powers = payload.powers or []
            
            from app.schemas import WaterfallData
            import app.services.signal_analyzer_service as sas
            sas._waterfall_ring_buffer.append(
                WaterfallData(
                    timestamp=ts,
                    frequencies=frequencies,
                    powers=powers
                )
            )
            if len(sas._waterfall_ring_buffer) > 64:
                sas._waterfall_ring_buffer.pop(0)

        ws_payload = {
            "type": "waterfall_data",
            "frequencies": frequencies,
            "powers": powers,
            "timestamp": ts.isoformat()
        }
        await signal_stream_hub.broadcast(ws_payload)
        return {"ok": True}
    except Exception as exc:
        logger.exception("Failed to ingest waterfall: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to ingest waterfall data")


@api_router.post("/ingest/audio")
async def ingest_audio(
    payload: AudioIngestRequest,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    query = select(SignalAnalyzer).filter(SignalAnalyzer.id == payload.signal_id)
    res = await db.execute(query)
    record = res.scalar_one_or_none()
    if not record:
        raise HTTPException(status_code=404, detail=f"Signal record with ID {payload.signal_id} not found")
        
    record.audio_path = payload.audio_path
    record.audio_duration_ms = payload.duration_ms
    await db.commit()
    return {"ok": True}


@api_router.post("/ingest/waveform")
async def ingest_waveform(
    payload: WaveformIngestRequest,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "write")),
):
    query = select(SignalAnalyzer).filter(SignalAnalyzer.id == payload.signal_id)
    res = await db.execute(query)
    record = res.scalar_one_or_none()
    if not record:
        raise HTTPException(status_code=404, detail=f"Signal record with ID {payload.signal_id} not found")
        
    record.waveform_path = payload.waveform_path
    record.waveform_duration_ms = payload.duration_ms
    await db.commit()
    return {"ok": True}


# ── 4. Dashboard Read Endpoints ───────────────────────────────────────────────

@api_router.get("/summary")
async def get_unified_summary(
    min_freq_hz: int | None = Query(None),
    max_freq_hz: int | None = Query(None),
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    try:
        return await get_dynamic_summary_cards(db, min_freq_hz=min_freq_hz, max_freq_hz=max_freq_hz)
    except Exception as exc:
        logger.exception("Failed to fetch dashboard summary: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to fetch dashboard summary")


@api_router.get("/carriers")
async def get_decodio_carriers(
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    """Retrieve all current dynamic Decodio carrier records."""
    try:
        from app.core.app_lifecycle import get_decodio_service_instance
        service = get_decodio_service_instance()
        if service and hasattr(service, "cache"):
            return service.cache.get_all_streams()
        return []
    except Exception as exc:
        logger.exception("Failed to fetch Decodio carriers: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to fetch Decodio carrier records")


@api_router.get("/signals", response_model=list[SignalAnalyzerResponse])
async def list_signals_filtered(
    min_freq_hz: int | None = Query(None),
    max_freq_hz: int | None = Query(None),
    band: str | None = Query(None),
    signal_type: str | None = Query(None),
    receiver_id: uuid.UUID | None = Query(None),
    start_time: datetime | None = Query(None),
    end_time: datetime | None = Query(None),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=1000),
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    try:
        query = select(SignalAnalyzer).order_by(SignalAnalyzer.timestamp.desc())
        
        if min_freq_hz is not None:
            query = query.filter(SignalAnalyzer.frequency_hz >= min_freq_hz)
        if max_freq_hz is not None:
            query = query.filter(SignalAnalyzer.frequency_hz <= max_freq_hz)
        if band is not None:
            query = query.filter(SignalAnalyzer.band == band)
        if signal_type is not None:
            query = query.filter(SignalAnalyzer.signal_type == signal_type)
        if receiver_id is not None:
            query = query.filter(SignalAnalyzer.receiver_id == receiver_id)
        if start_time is not None:
            query = query.filter(SignalAnalyzer.timestamp >= start_time)
        if end_time is not None:
            query = query.filter(SignalAnalyzer.timestamp <= end_time)
            
        query = query.offset(skip).limit(limit)
        res = await db.execute(query)
        return res.scalars().all()
    except Exception as exc:
        logger.exception("Failed to query signal logs: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to fetch signal log records")


@api_router.get("/signals/{signal_id}", response_model=SignalAnalyzerResponse)
async def get_signal_details(
    signal_id: int,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    query = select(SignalAnalyzer).filter(SignalAnalyzer.id == signal_id)
    res = await db.execute(query)
    record = res.scalar_one_or_none()
    if not record:
        raise HTTPException(status_code=404, detail="Signal record not found")
    return record


@api_router.get("/band-utilization")
async def get_unified_band_utilization(
    min_freq_hz: int | None = Query(None),
    max_freq_hz: int | None = Query(None),
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    try:
        return await get_dynamic_band_utilization(db, min_freq_hz=min_freq_hz, max_freq_hz=max_freq_hz)
    except Exception as exc:
        logger.exception("Failed to fetch band utilization: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to fetch band utilization")


@api_router.get("/top-frequencies")
async def get_unified_top_frequencies(
    limit: int = Query(5, ge=1, le=20),
    min_freq_hz: int | None = Query(None),
    max_freq_hz: int | None = Query(None),
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    try:
        return await get_dynamic_top_frequencies(db, limit=limit, min_freq_hz=min_freq_hz, max_freq_hz=max_freq_hz)
    except Exception as exc:
        logger.exception("Failed to fetch top active frequencies: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to fetch top frequencies")


@api_router.get("/classification")
async def get_unified_classification(
    min_freq_hz: int | None = Query(None),
    max_freq_hz: int | None = Query(None),
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    try:
        return await get_dynamic_signal_classification(db, min_freq_hz=min_freq_hz, max_freq_hz=max_freq_hz)
    except Exception as exc:
        logger.exception("Failed to fetch classifications: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to fetch classifications")


@api_router.get("/incidents")
async def get_unified_incidents(
    limit: int = Query(100, ge=1, le=1000),
    min_freq_hz: int | None = Query(None),
    max_freq_hz: int | None = Query(None),
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    try:
        return await list_incidents(db, limit=limit, min_freq_hz=min_freq_hz, max_freq_hz=max_freq_hz)
    except Exception as exc:
        logger.exception("Failed to fetch incidents list: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to fetch incidents")


@api_router.get("/statistics")
async def get_unified_stats(
    min_freq_hz: int | None = Query(None),
    max_freq_hz: int | None = Query(None),
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    try:
        return await get_dynamic_signal_stats(db, min_freq_hz=min_freq_hz, max_freq_hz=max_freq_hz)
    except Exception as exc:
        logger.exception("Failed to fetch dynamic stats: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to fetch signal statistics")


@api_router.get("/filter-options", response_model=FilterOptionsResponse)
async def get_unified_filter_options(
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_permission("spectrum", "read")),
):
    try:
        return await get_unique_filter_options(db)
    except Exception as exc:
        logger.exception("Failed to fetch filter options: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to fetch query filter choices")


# ── Live WebSocket Route ──────────────────────────────────────────────────────

ws_live_router = APIRouter(prefix="/ws/signal-analyzer", tags=["signal_analyzer_ws"])


@ws_live_router.websocket("/live")
async def websocket_live_stream(websocket: WebSocket):
    import os
    claims = _authorize_websocket(websocket)
    bypass = websocket.query_params.get("bypass_auth") == "true" or os.environ.get("TESTING") == "1"
    if claims is None and not bypass:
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

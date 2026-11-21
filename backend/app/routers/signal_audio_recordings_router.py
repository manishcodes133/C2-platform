import asyncio
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.deps import require_permission
from app.models import SignalAudioRecording
from app.routers.decodio_router import get_decodio_service
from app.services import signal_audio_recordings as recordings

router = APIRouter(prefix="/decodio", tags=["signal_audio_recordings"])


def view(record, claims):
    return {**recordings.describe(record), "can_stop": str(record.created_by) == str(claims.get("sub"))}


@router.post("/streams/{stream_id}/recordings", dependencies=[Depends(require_permission("decodio", "read"))])
async def start(stream_id: str, request: Request, claims: dict = Depends(require_permission("signal_recordings", "record"))):
    from app.licensing.runtime import require_capabilities
    await require_capabilities("decodio")
    try:
        record = await recordings.start_recording(get_decodio_service(request), stream_id, uuid.UUID(claims["sub"]))
        return view(record, claims)
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from exc
    except (OSError, asyncio.TimeoutError, asyncio.IncompleteReadError) as exc:
        raise HTTPException(502, f"Unable to record live audio: {type(exc).__name__}: {exc}") from exc


@router.get("/streams/{stream_id}/recordings")
async def for_stream(stream_id: str, request: Request, db: AsyncSession = Depends(get_db), claims: dict = Depends(require_permission("decodio", "read"))):
    service = get_decodio_service(request)
    query = select(SignalAudioRecording).where(SignalAudioRecording.stream_id == stream_id,
        SignalAudioRecording.source_host == service.host, SignalAudioRecording.source_port == service.port)
    carrier = service.cache.streams.get(stream_id)
    if carrier and carrier.get("DeviceId") is not None:
        query = query.where(SignalAudioRecording.device_id == str(carrier["DeviceId"]))
    rows = (await db.scalars(query.order_by(SignalAudioRecording.started_at.desc()).limit(100))).all()
    return [view(record, claims) for record in rows]


@router.get("/recordings")
async def for_signal(signal_id: int, db: AsyncSession = Depends(get_db), claims: dict = Depends(require_permission("decodio", "read"))):
    rows = (await db.scalars(select(SignalAudioRecording).where(SignalAudioRecording.signal_id == signal_id).order_by(SignalAudioRecording.started_at.desc()).limit(100))).all()
    return [view(record, claims) for record in rows]


@router.post("/recordings/{recording_id}/stop")
async def stop(recording_id: uuid.UUID, db: AsyncSession = Depends(get_db), claims: dict = Depends(require_permission("signal_recordings", "record"))):
    record = await db.get(SignalAudioRecording, recording_id)
    if record is None:
        raise HTTPException(404, "Recording not found")
    if str(record.created_by) != str(claims.get("sub")):
        raise HTTPException(403, "Only the recording operator can stop this recording")
    await recordings.stop_recording(recording_id)
    await db.refresh(record)
    return view(record, claims)


@router.get("/recordings/{recording_id}/audio")
async def audio(recording_id: uuid.UUID, download: bool = False, db: AsyncSession = Depends(get_db), _: dict = Depends(require_permission("decodio", "read"))):
    record = await db.get(SignalAudioRecording, recording_id)
    if record is None:
        raise HTTPException(404, "Recording not found")
    if record.status not in {"saved", "partial"}:
        raise HTTPException(409, "Recording is not ready for playback")
    path = recordings.wav_path(recording_id)
    if not path.is_file():
        raise HTTPException(404, "Recording file is unavailable")
    return FileResponse(path, media_type="audio/wav", filename=f"signal-{recording_id}.wav", content_disposition_type="attachment" if download else "inline", headers={"Cache-Control": "private, no-store"})


@router.on_event("startup")
async def recover():
    await recordings.recover_recordings()


@router.on_event("shutdown")
async def finish_recordings():
    await asyncio.gather(*(recordings.stop_recording(key) for key in list(recordings.tasks)), return_exceptions=True)

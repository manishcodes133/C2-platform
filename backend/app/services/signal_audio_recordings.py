"""Durable, row-bound recordings of software-demodulated live carrier audio."""
import asyncio
from datetime import datetime, timezone
from pathlib import Path
import uuid
import wave

import numpy as np
from sqlalchemy import select

from app.database import AsyncSessionLocal
from app.integrations.decodio.narrowband import NarrowbandDecoder, read_packet, streaming_port
from app.models import Receiver, SignalAnalyzer, SignalAudioRecording

ROOT = Path("/app/recordings/signal-audio")
MAX_SECONDS = 300
tasks: dict[uuid.UUID, asyncio.Task] = {}
lock = asyncio.Lock()


def wav_path(recording_id: uuid.UUID) -> Path:
    return ROOT / f"{recording_id}.wav"


def pcm16(samples) -> bytes:
    data = np.asarray(samples, dtype=np.float64)
    if not np.all(np.isfinite(data)):
        raise ValueError("Audio contains invalid samples")
    return (np.clip(data, -1, 1) * 32767).astype("<i2").tobytes()


def describe(record: SignalAudioRecording) -> dict:
    return {key: getattr(record, key) for key in (
        "id", "signal_id", "stream_id", "device_id", "source_host", "source_port", "frequency_hz", "mode", "label",
        "started_at", "ended_at", "status", "duration_ms", "sample_rate", "file_size", "error",
    )}


async def start_recording(service, stream_id: str, user_id: uuid.UUID) -> SignalAudioRecording:
    async with lock:
        carrier = dict(service.cache.streams.get(stream_id) or {})
        if not carrier:
            raise ValueError("Select an available live carrier first")
        if carrier.get("Running") in (False, "false"):
            raise ValueError("Carrier is stopped. Start it in Decodio first.")
        mode = str(carrier.get("Demodulator") or "").upper()
        if mode not in {"WFM", "NFM", "FM", "AM"}:
            raise ValueError("Audio recording supports AM/FM carriers only")
        device_id = str(carrier.get("DeviceId", ""))
        port = streaming_port(carrier.get("StreamingDest"))
        async with AsyncSessionLocal() as db:
            existing = await db.scalar(select(SignalAudioRecording.id).where(
                SignalAudioRecording.source_host == service.host, SignalAudioRecording.source_port == service.port,
                SignalAudioRecording.device_id == device_id, SignalAudioRecording.stream_id == stream_id,
                SignalAudioRecording.status == "recording",
            ).limit(1))
            if existing:
                raise ValueError("This carrier already has a recording in progress")
        writer = None
        try:
            reader, writer = await asyncio.wait_for(asyncio.open_connection(service.host, port), 5)
            decoder = NarrowbandDecoder(mode)
            first = decoder.decode(await read_packet(reader))
            recording_id = uuid.uuid4()
            ROOT.mkdir(parents=True, exist_ok=True)
            path = wav_path(recording_id)
            frequency = int(first["center_frequency"])
            async with AsyncSessionLocal() as db:
                query = select(SignalAnalyzer.id).join(Receiver, SignalAnalyzer.receiver_id == Receiver.id).where(
                    SignalAnalyzer.source_id == stream_id, SignalAnalyzer.frequency_hz == frequency,
                    Receiver.device_id == int(carrier.get("DeviceId", -1)),
                ).order_by(SignalAnalyzer.timestamp.desc()).limit(1)
                signal_id = await db.scalar(query)
                record = SignalAudioRecording(id=recording_id, signal_id=signal_id, stream_id=stream_id, device_id=device_id,
                    source_host=service.host, source_port=service.port, frequency_hz=frequency, mode=mode,
                    label=str(carrier.get("Label") or ""), created_by=user_id, started_at=datetime.now(timezone.utc),
                    status="recording", file_path=str(path), sample_rate=24000, duration_ms=0, file_size=0)
                db.add(record)
                await db.commit()
            tasks[recording_id] = asyncio.create_task(_capture(recording_id, reader, writer, decoder, first), name=f"signal-recording-{recording_id}")
            return record
        except BaseException:
            if writer:
                writer.close()
            raise


async def _capture(recording_id, reader, writer, decoder, first):
    count = 0
    error = None
    status = "saved"
    path = wav_path(recording_id)
    try:
        with wave.open(str(path), "wb") as output:
            output.setnchannels(1); output.setsampwidth(2); output.setframerate(24000)
            frame = first
            while count < MAX_SECONDS * 24000:
                if frame["center_frequency"] != first["center_frequency"] or frame["device_id"] != first["device_id"]:
                    status = "partial"
                    error = "Carrier tuning changed; saved audio remains bound to its original frequency and device"
                    break
                remaining = MAX_SECONDS * 24000 - count
                audio = frame["audio"][:remaining]
                output.writeframes(pcm16(audio))
                count += len(audio)
                if count >= MAX_SECONDS * 24000:
                    break
                frame = decoder.decode(await read_packet(reader))
    except asyncio.CancelledError:
        # Stop finalizes the WAV; recordings are never silently discarded.
        pass
    except Exception as exc:
        status = "partial" if count else "failed"
        error = f"{type(exc).__name__}: {exc}"
    finally:
        writer.close()
        try:
            await asyncio.wait_for(writer.wait_closed(), 2)
        except (OSError, asyncio.TimeoutError):
            pass
        async with AsyncSessionLocal() as db:
            record = await db.get(SignalAudioRecording, recording_id)
            if record:
                record.status = status if count else "failed"
                record.error = error if count else error or "No audio samples were recorded"
                record.duration_ms = count / 24
                record.ended_at = datetime.now(timezone.utc)
                record.file_size = path.stat().st_size if path.exists() else 0
                if record.signal_id and count:
                    signal = await db.get(SignalAnalyzer, record.signal_id)
                    if signal:
                        signal.audio_path = f"/decodio/recordings/{record.id}/audio"
                        signal.audio_duration_ms = record.duration_ms
                await db.commit()
        tasks.pop(recording_id, None)


async def stop_recording(recording_id: uuid.UUID):
    task = tasks.get(recording_id)
    if task:
        # Give a newly-created task a chance to enter its finalization block.
        await asyncio.sleep(0)
        task.cancel()
        await task


async def recover_recordings():
    """Finalize valid partial WAVs left by a process interruption."""
    async with AsyncSessionLocal() as db:
        records = (await db.scalars(select(SignalAudioRecording).where(SignalAudioRecording.status == "recording"))).all()
        for record in records:
            path = wav_path(record.id)
            record.status = "failed"
            record.error = "Recording interrupted by server restart"
            record.ended_at = datetime.now(timezone.utc)
            try:
                with wave.open(str(path), "rb") as audio:
                    record.duration_ms = audio.getnframes() / audio.getframerate() * 1000
                    record.file_size = path.stat().st_size
                    if audio.getnframes(): record.status = "partial"
            except (OSError, EOFError, wave.Error):
                pass
        await db.commit()

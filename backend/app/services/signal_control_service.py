"""
Signal Control Service

Central manager for real-time signal state, receiver sessions, and FFT spectrum caching.
Provides thread-safe in-memory storage for live Decodio FFT frames.
"""

import asyncio
import logging
import math
import random
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from app.core.signal_stream_hub import signal_stream_hub
from app.database import AsyncSessionLocal
from app.models import SignalAnalyzer, SignalLog
from app.services.signal_analyzer_service import (
    append_samples,
    generate_spectrum,
    _detect_modulation,
    _extract_peak_frequency_hz,
)
from app.schemas import SpectrumData

logger = logging.getLogger(__name__)


def _signal_strength_label(power_dbm: Optional[float]) -> str:
    if power_dbm is None:
        return "Medium"
    if power_dbm >= -40.0:
        return "Strong"
    if power_dbm <= -90.0:
        return "Weak"
    return "Medium"


def _create_stream_samples(sample_rate: float = 1024.0, chunk_size: int = 1024) -> List[float]:
    """Generate realistic RF signal samples with modulation characteristics."""
    carrier_freqs = [0.1, 0.15, 0.2]
    amplitudes = [0.8, 0.5, 0.3]
    noise_level = 0.1
    
    samples: List[float] = []
    now = time.time()
    
    for index in range(chunk_size):
        t = now + index / sample_rate
        value = 0.0
        
        for freq, amp in zip(carrier_freqs, amplitudes):
            phase = 2 * math.pi * freq * t + random.uniform(-math.pi * 0.1, math.pi * 0.1)
            value += amp * math.sin(phase)
        
        envelope = 0.5 + 0.3 * math.sin(2 * math.pi * 0.05 * t)
        value *= envelope
        value += (random.random() - 0.5) * noise_level
        samples.append(value)
    
    return samples


async def _persist_stream_record(
    source_id: str,
    spectrum: SpectrumData,
    sample_count: int,
    samples: List[float],
    device_type: str = "STREAM",
) -> None:
    """Persist streaming signal record with real frequency and modulation detection."""
    frequency = _extract_peak_frequency_hz(spectrum, sample_rate=1024.0)
    power = float(max(spectrum.powers)) if spectrum.powers else 0.0
    modulation = _detect_modulation(spectrum, samples)
    classification = modulation if modulation != "UNKNOWN" else "STREAM"

    async with AsyncSessionLocal() as db:
        analyzer = SignalAnalyzer(
            source_id=source_id,
            timestamp=spectrum.timestamp,
            frequency_hz=frequency,
            center_frequency_hz=frequency,
            bandwidth_hz=None,
            power_dbm=power,
            snr_db=None,
            modulation=modulation,
            classification=classification,
            confidence=0.7,
            latitude=None,
            longitude=None,
            doa_deg=None,
            sample_count=sample_count,
            device_type=device_type,
        )
        db.add(analyzer)

        log = SignalLog(
            imsi="UNKNOWN",
            imei=None,
            msisdn=None,
            operator=None,
            network="UNKNOWN",
            band="UNKNOWN",
            latitude=0.0,
            longitude=0.0,
            signal_dbm=power,
            signal_strength=_signal_strength_label(power),
            status="Active",
            is_intercepted=False,
            is_fake=False,
            detected_at=spectrum.timestamp,
        )
        db.add(log)

        try:
            await db.commit()
            await db.refresh(analyzer)

            from app.schemas import SignalAnalyzerResponse
            try:
                response_data = SignalAnalyzerResponse.model_validate(analyzer).model_dump(mode="json")
                ws_payload = {
                    "type": "signal_record",
                    "record": response_data
                }
                await signal_stream_hub.broadcast(ws_payload)
            except Exception as ws_exc:
                logger.debug("Failed to broadcast stream record: %s", ws_exc)
        except Exception as exc:
            await db.rollback()
            logger.exception("Failed to persist stream signal record: %s", exc)


class SignalControlState:
    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self.stream_running = False
        self.wav_state = "idle"
        self.live_connected = False
        self._stream_task: Optional[asyncio.Task[Any]] = None
        self._wav_task: Optional[asyncio.Task[Any]] = None
        self._live_task: Optional[asyncio.Task[Any]] = None

        # Real-time in-memory FFT frame cache
        self._latest_fft_frame: Optional[Dict[str, Any]] = None

        # Receiver Session variables
        self.session_id: Optional[str] = None
        self.receiver_id: Optional[uuid.UUID] = None
        self.connection_type: Optional[str] = None
        self.session_status: str = "disconnected"
        self.host: Optional[str] = None
        self.port: Optional[int] = None
        self.connected_at: Optional[datetime] = None

    async def ingest_real_fft(self, frame: Dict[str, Any]) -> None:
        """
        Thread-safe ingestion and caching of parsed real Decodio FFT frame.
        Stores the latest frame in memory for downstream WebSocket broadcasting and REST calls.
        """
        async with self._lock:
            self._latest_fft_frame = frame
            # logger.debug(
            #     "Real FFT frame ingested into SignalControlState: device_id=%s, bins=%d",
            #     frame.get("device_id"),
            #     len(frame.get("powers", [])),
            # )

    async def get_latest_fft(self) -> Optional[Dict[str, Any]]:
        """
        Thread-safe retrieval of the latest cached FFT frame.
        """
        async with self._lock:
            return self._latest_fft_frame

    async def clear_fft(self) -> None:
        """
        Thread-safe clearing of the cached FFT frame.
        """
        async with self._lock:
            self._latest_fft_frame = None
            logger.debug("SignalControlState FFT frame cache cleared")

    async def start_stream(self) -> None:
        async with self._lock:
            if self.stream_running:
                logger.debug("Signal stream already running")
                return

            self.stream_running = True
            logger.info("Signal stream started")
            self._stream_task = asyncio.create_task(self._stream_monitor(), name="signal_stream_monitor")

    async def stop_stream(self) -> None:
        async with self._lock:
            if not self.stream_running:
                logger.debug("Signal stream already stopped")
                return

            self.stream_running = False
            logger.info("Signal stream stopping")
            if self._stream_task is not None:
                self._stream_task.cancel()
                self._stream_task = None

    async def play_wav(self) -> None:
        async with self._lock:
            self.wav_state = "playing"
            logger.info("WAV playback marked as playing")
            if self._wav_task is None or self._wav_task.done():
                self._wav_task = asyncio.create_task(self._wav_monitor(), name="signal_wav_monitor")

    async def pause_wav(self) -> None:
        async with self._lock:
            if self.wav_state != "playing":
                logger.debug("WAV playback pause request ignored because not playing")
                return
            self.wav_state = "paused"
            logger.info("WAV playback paused")

    async def stop_wav(self) -> None:
        async with self._lock:
            self.wav_state = "stopped"
            logger.info("WAV playback stopped")
            if self._wav_task is not None:
                self._wav_task.cancel()
                self._wav_task = None

    async def connect_live(self) -> None:
        async with self._lock:
            if self.live_connected:
                logger.debug("Live device already connected")
                return
            self.live_connected = True
            self._disconnect_checks = 0
            logger.info("Live device connection started")
            self._live_task = asyncio.create_task(self._live_monitor(), name="signal_live_monitor")

    async def disconnect_live(self) -> None:
        async with self._lock:
            if not self.live_connected:
                logger.debug("Live device already disconnected")
                return
            self.live_connected = False
            logger.info("Live device connection stopped")
            if self._live_task is not None:
                self._live_task.cancel()
                self._live_task = None

    def current_state(self) -> Dict[str, Any]:
        return {
            "stream_running": self.stream_running,
            "wav_state": self.wav_state,
            "live_connected": self.live_connected,
            "has_latest_fft": self._latest_fft_frame is not None,
        }

    async def _stream_monitor(self) -> None:
        try:
            while self.stream_running:
                # logger.debug("Signal stream background monitor heartbeat")
                samples = _create_stream_samples(sample_rate=1024.0, chunk_size=1024)
                append_samples(samples, 1024.0)
                spectrum = generate_spectrum(samples, 1024.0)
                
                await _persist_stream_record("streamer", spectrum, len(samples), samples, device_type="STREAM")
                
                frequency_hz = _extract_peak_frequency_hz(spectrum, sample_rate=1024.0)
                modulation = _detect_modulation(spectrum, samples)

                payload = {
                    "type": "stream_data",
                    "metadata": {
                        "sample_rate": 1024,
                        "center_frequency": frequency_hz,
                        "timestamp": spectrum.timestamp.isoformat(),
                        "modulation": modulation,
                        "source": "streamer",
                    },
                    "signalData": samples,
                    "received_at": datetime.now(timezone.utc).timestamp(),
                }

                try:
                    await signal_stream_hub.broadcast(payload)
                except Exception as exc:
                    logger.debug("Failed to broadcast stream payload: %s", exc)

                await asyncio.sleep(1)
        except asyncio.CancelledError:
            logger.debug("Signal stream monitor cancelled")
        finally:
            logger.debug("Signal stream background monitor ended")

    async def _wav_monitor(self) -> None:
        try:
            while self.wav_state == "playing":
                # logger.debug("WAV playback background monitor heartbeat")
                await asyncio.sleep(1)
        except asyncio.CancelledError:
            logger.debug("WAV playback monitor cancelled")
        finally:
            logger.debug("WAV playback background monitor ended")

    async def _live_monitor(self) -> None:
        try:
            health_check_counter = 0
            while self.live_connected:
                from app.services.receiver_adapters import receiver_session_manager
                adapter = receiver_session_manager.active_adapter
                
                if adapter is not None and hasattr(adapter, "client") and adapter.client.connected:
                    samples = _create_stream_samples(sample_rate=1024.0, chunk_size=1024)
                    append_samples(samples, 1024.0)
                    spectrum = generate_spectrum(samples, 1024.0)
                    
                    ts = datetime.now(timezone.utc)
                    rec_id = self.receiver_id
                    
                    from app.services.signal_analyzer_service import cache_ingested_fft
                    if rec_id:
                        if isinstance(rec_id, str):
                            try:
                                rec_uuid = uuid.UUID(rec_id)
                            except Exception:
                                rec_uuid = None
                        else:
                            rec_uuid = rec_id
                        
                        if rec_uuid:
                            cache_ingested_fft(
                                receiver_id=rec_uuid,
                                timestamp=ts,
                                center_frequency_hz=2400000000,
                                span_hz=20000000.0,
                                fft_bins=spectrum.powers
                            )
                    
                    ws_payload = {
                        "type": "fft_data",
                        "frequencies": spectrum.frequencies,
                        "powers": spectrum.powers,
                        "timestamp": ts.isoformat()
                    }
                    await signal_stream_hub.broadcast(ws_payload)

                await asyncio.sleep(0.5)

                health_check_counter += 1
                if health_check_counter >= 10:
                    health_check_counter = 0
                    if adapter is not None and hasattr(adapter, "client"):
                        if adapter.client.connected:
                            self._disconnect_checks = 0
                        else:
                            self._disconnect_checks = getattr(self, "_disconnect_checks", 0) + 1
                            logger.warning(f"Live connection check: client not connected ({self._disconnect_checks}/6)")
                            if self._disconnect_checks >= 6:
                                logger.warning("Live connection heartbeat failed: client disconnected for 30s")

                                rec_id = self.receiver_id
                                if rec_id:
                                    try:
                                        from sqlalchemy import select
                                        async with AsyncSessionLocal() as db:
                                            from app.models import Receiver
                                            if isinstance(rec_id, str):
                                                try:
                                                    rec_uuid = uuid.UUID(rec_id)
                                                except Exception:
                                                    rec_uuid = None
                                            else:
                                                rec_uuid = rec_id

                                            if rec_uuid:
                                                result = await db.execute(select(Receiver).filter(Receiver.id == rec_uuid))
                                                receiver = result.scalar_one_or_none()
                                                if receiver:
                                                    receiver.connection_status = "OFFLINE"
                                                    receiver.status = "DISCONNECTED"
                                                    await db.commit()
                                                    logger.info(f"Marked receiver {rec_id} as OFFLINE in database.")
                                    except Exception as db_exc:
                                        logger.exception("Failed to update receiver status to OFFLINE: %s", db_exc)

                                if rec_id:
                                    try:
                                        status_payload = {
                                            "type": "receiver_status",
                                            "receiver_id": str(rec_id),
                                            "status": "OFFLINE"
                                        }
                                        await signal_stream_hub.broadcast(status_payload)
                                    except Exception as ws_exc:
                                        logger.error("Failed to broadcast receiver OFFLINE status: %s", ws_exc)

                                try:
                                    await receiver_session_manager.disconnect_session()
                                except Exception as close_exc:
                                    logger.error("Error disconnecting session: %s", close_exc)

                                self.session_id = None
                                self.receiver_id = None
                                self.connection_type = None
                                self.session_status = "disconnected"
                                self.host = None
                                self.port = None
                                self.connected_at = None
                                self.live_connected = False
                                break
        except asyncio.CancelledError:
            logger.debug("Live device monitor cancelled")
        finally:
            logger.debug("Live device connection background monitor ended")


signal_control_state = SignalControlState()

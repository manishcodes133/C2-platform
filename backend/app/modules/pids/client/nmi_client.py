"""
Senstar NMI TCP client.

Asyncio implementation of the raw NMI TCP protocol described in
00DA0209-001 (Rev AH). The client:

* opens a persistent TCP session to ``host:port`` (port = 849 + Unit ID)
* frames every outbound and inbound message using the 5-byte header
* sends a periodic ``NM_MT_LOOPBACK`` heartbeat and expects the peer to
  echo the inverted bytes back within the ACK timeout
* reconnects with exponential backoff on any I/O error
* on connect: requests ``NM_MT_VERSION``, ``NM_MT_DEVC_TYPE`` (all devices)
  and ``NM_MT_COMM_STAT`` (all devices) so the DB is primed
* on unsolicited server messages (SENSOR_ALARM, DIAG_ALARM, COMM_STAT,
  DEVC_TYPE, DB_VERSION) it parses the body and dispatches to the
  :class:`~backend.app.modules.pids.services.event_processor.EventProcessor`

The client is a single :class:`asyncio.Task` created by
``runtime.start()`` and cancelled cleanly on shutdown.
"""

from __future__ import annotations

import asyncio
import logging
import random
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from typing import Optional, Iterable, Any

from ..config import PIDSSettings
from ..events import (
    CommStatusChanged,
    DeviceDatabaseVersion,
    DeviceObserved,
    DiagAlarmChanged,
    DiagAlarmsSnapshot,
    NMVersion,
    SensorAlarmReceived,
    SensorAlarmsSnapshot,
    now as _now,
    packet_log_results,
    packet_corr_id,
    packet_timing_ctx,
    PacketTiming,
)
from ..protocol import codec, queries
from ..protocol.codec import FramingError, NMIFrame
from ..protocol.constants import MessageType
from ..protocol.messages import (
    CommStatusMessage,
    DatabaseVersionMessage,
    DeviceSummaryMessage,
    DeviceTypeMessage,
    DiagAlarmMessage,
    DiagAlarmsMessage,
    SensorAlarmMessage,
    SensorAlarmsMessage,
    SensorTroubleMessage,
    VersionMessage,
    SensorInUseMessage,
    ControlInUseMessage,
    SmryInUseMessage,
    DescMessage,
    parse as parse_body,
)
from ..protocol.mapper import ProtocolEventMapper
from ..protocol.tracer import trace_packet
from ..services.event_processor import EventProcessor

logger = logging.getLogger(__name__)


class NMIClientState(str, Enum):
    DISABLED = "disabled"
    DISCONNECTED = "disconnected"
    CONNECTING = "connecting"
    CONNECTED = "connected"
    RECONNECTING = "reconnecting"


@dataclass
class _Stats:
    frames_received: int = 0
    frames_sent: int = 0
    parse_errors: int = 0
    reconnect_attempts: int = 0
    connected_since: Optional[datetime] = None
    last_frame_at: Optional[datetime] = None
    last_heartbeat_ack_at: Optional[datetime] = None
    last_error: Optional[str] = None
    nm_version: Optional[str] = None


class NMIClient:
    """Persistent NMI TCP client."""

    def __init__(self, settings: PIDSSettings, processor: EventProcessor, asset_id: Optional[Any] = None) -> None:
        self._settings = settings
        self._processor = processor
        self._asset_id = asset_id
        self._state: NMIClientState = NMIClientState.DISABLED if not settings.enabled else NMIClientState.DISCONNECTED
        self._stats = _Stats()
        self._reader: Optional[asyncio.StreamReader] = None
        self._writer: Optional[asyncio.StreamWriter] = None
        self._task: Optional[asyncio.Task] = None
        self._heartbeat_task: Optional[asyncio.Task] = None
        self._periodic_sync_task: Optional[asyncio.Task] = None
        self._query_lock = asyncio.Lock()
        self._send_lock = asyncio.Lock()
        self._stop = asyncio.Event()
        self._last_heartbeat_seq: int = 0

    @property
    def _tag(self) -> str:
        aid = str(self._asset_id) if self._asset_id else "-"
        return f"[PIDS][asset={aid}][host={self._settings.host}][port={self._settings.port}]"

    # ── Public control surface ───────────────────────────────────────────

    @property
    def state(self) -> NMIClientState:
        return self._state

    def snapshot(self) -> dict:
        return {
            "enabled": self._settings.enabled,
            "state": self._state.value,
            "host": self._settings.host,
            "port": self._settings.port,
            "unit_id": self._settings.unit_id,
            "connected_since": self._stats.connected_since,
            "last_frame_at": self._stats.last_frame_at,
            "last_heartbeat_ack_at": self._stats.last_heartbeat_ack_at,
            "reconnect_attempts": self._stats.reconnect_attempts,
            "frames_received": self._stats.frames_received,
            "frames_sent": self._stats.frames_sent,
            "parse_errors": self._stats.parse_errors,
            "last_error": self._stats.last_error,
            "nm_version": self._stats.nm_version,
        }

    async def start(self) -> None:
        if not self._settings.enabled:
            logger.info("%s Client disabled by configuration", self._tag)
            return
        if self._task is not None and not self._task.done():
            return
        self._stop.clear()
        self._task = asyncio.create_task(self._run(), name="pids-nmi-client")

    async def stop(self) -> None:
        self._stop.set()
        if self._writer is not None:
            try:
                self._writer.close()
                await self._writer.wait_closed()
                logger.info("%s Socket Closed", self._tag)
            except Exception:
                pass
            self._writer = None
        self._reader = None
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            except Exception as exc:                        # noqa: BLE001
                logger.error("%s stop_error: %s", self._tag, exc)
        self._task = None
        self._state = (
            NMIClientState.DISABLED
            if not self._settings.enabled
            else NMIClientState.DISCONNECTED
        )

    # ── Internal run loop ────────────────────────────────────────────────

    async def _run(self) -> None:
        delay = self._settings.reconnect_min_seconds
        while not self._stop.is_set():
            self._state = NMIClientState.CONNECTING
            logger.info("%s CONNECTING", self._tag)
            try:
                await self._connect_once()
                # If we reach here connection ended cleanly (EOF or heartbeat
                # timeout); reset the backoff so the next attempt is quick.
                delay = self._settings.reconnect_min_seconds
            except asyncio.CancelledError:
                raise
            except (ConnectionError, ConnectionResetError, ConnectionAbortedError, OSError) as exc:
                # Expected network errors — log once at WARNING, no traceback
                self._stats.last_error = f"{type(exc).__name__}: {exc}"
                logger.warning("%s DISCONNECTED: %s", self._tag, self._stats.last_error)
                logger.debug("%s session_error error=%s", self._tag, self._stats.last_error, exc_info=True)
            except Exception as exc:                        # noqa: BLE001
                # Unexpected errors — full traceback at ERROR (once)
                self._stats.last_error = f"{type(exc).__name__}: {exc}"
                logger.error("%s session_error error=%s", self._tag, self._stats.last_error, exc_info=True)

            if self._stop.is_set():
                break

            self._state = NMIClientState.RECONNECTING
            self._stats.reconnect_attempts += 1
            await self._processor.on_nm_disconnected(self._stats.last_error or "reconnecting")

            jitter = random.uniform(0.0, delay * 0.2)
            wait = min(delay + jitter, self._settings.reconnect_max_seconds)
            
            logger.info("%s RECONNECTING (Attempt %d in %.2fs)", self._tag, self._stats.reconnect_attempts, wait)
            try:
                await asyncio.wait_for(self._stop.wait(), timeout=wait)
                break
            except asyncio.TimeoutError:
                pass
            delay = min(delay * 2.0, self._settings.reconnect_max_seconds)

        self._state = (
            NMIClientState.DISABLED
            if not self._settings.enabled
            else NMIClientState.DISCONNECTED
        )

    async def _connect_once(self) -> None:
        host = self._settings.host
        port = self._settings.port
        try:
            reader, writer = await asyncio.wait_for(
                asyncio.open_connection(host=host, port=port),
                timeout=self._settings.connect_timeout_seconds,
            )
        except (asyncio.TimeoutError, OSError) as exc:
            raise ConnectionError(f"connect to {host}:{port} failed: {exc}") from exc

        self._reader = reader
        self._writer = writer
        self._state = NMIClientState.CONNECTED
        self._stats.connected_since = _now()
        self._stats.last_error = None
        self._stats.reconnect_attempts = 0
        logger.info("%s CONNECTED", self._tag)
        await self._processor.on_nm_connected()

        # Kick off heartbeat and periodic sync coroutines
        heartbeat_task = asyncio.create_task(
            self._heartbeat_loop(), name="pids-nmi-heartbeat"
        )
        self._heartbeat_task = heartbeat_task

        sync_task = asyncio.create_task(
            self._periodic_sync_loop(), name="pids-nmi-periodic-sync"
        )
        self._periodic_sync_task = sync_task

        try:
            # Prime the state: version, all devices, all comm stats.
            await asyncio.sleep(self._settings.initial_devc_query_delay_seconds)
            await self.poll_devices(include_version=True)

            await self._read_loop()
        finally:
            heartbeat_task.cancel()
            sync_task.cancel()
            for t in (heartbeat_task, sync_task):
                try:
                    await t
                except asyncio.CancelledError:
                    pass
                except Exception as exc:                        # noqa: BLE001
                    logger.debug("pids.client.task_end_error error=%s", exc)
            try:
                writer.close()
                await writer.wait_closed()
            except Exception:                               # noqa: BLE001
                pass
            self._reader = None
            self._writer = None

    # ── Frame I/O ────────────────────────────────────────────────────────

    async def _send_frame(self, frame: bytes, label: str = "") -> None:
        async with self._send_lock:
            writer = self._writer
            if writer is None:
                raise ConnectionError("not connected")
            logger.info("pids.client.frame.tx label=%s bytes=%s", label or "-", frame.hex(" "))
            writer.write(frame)
            try:
                await writer.drain()
            except (ConnectionResetError, ConnectionAbortedError, BrokenPipeError, OSError) as exc:
                logger.error(
                    "pids.client.send_failed label=%s bytes=%s error=%s: %s",
                    label or "-", frame.hex(" "), type(exc).__name__, exc,
                )
                raise
            self._stats.frames_sent += 1

    async def _read_loop(self) -> None:
        assert self._reader is not None
        reader = self._reader
        buffer = bytearray()
        while not self._stop.is_set():
            t_receive_start = time.perf_counter()
            chunk = await reader.read(self._settings.read_buffer_bytes)
            t_receive_end = time.perf_counter()
            if not chunk:
                raise ConnectionError("peer closed connection")
            buffer.extend(chunk)
            while True:
                t_decode_start = time.perf_counter()
                try:
                    frame, consumed = codec.try_decode_one(bytes(buffer))
                except FramingError as exc:
                    self._stats.parse_errors += 1
                    self._stats.last_error = str(exc)
                    # Include a hex snapshot so the exact byte that broke
                    # framing is visible in the log.
                    peek = bytes(buffer[:16]).hex(" ")
                    logger.exception(
                        "pids.client.framing_error error=%s buffer_head=%s",
                        exc, peek,
                    )
                    raise
                if frame is None:
                    break
                t_decode_end = time.perf_counter()
                # Log the raw packet before any parsing/dispatch so that if
                # anything below throws we still have the wire evidence.
                # INFO (not DEBUG) so RX frames are visible during connect
                # troubleshooting without enabling full debug logging.
                raw = bytes(buffer[:consumed]).hex(" ")
                logger.info(
                    "pids.client.frame.rx type=0x%02X len=%d body=%s",
                    frame.msg_type, len(frame.body), raw,
                )
                del buffer[:consumed]
                self._stats.frames_received += 1
                self._stats.last_frame_at = _now()
                
                timing = PacketTiming()
                timing.t_receive = (t_receive_end - t_receive_start) * 1000.0
                timing.t_decode = (t_decode_end - t_decode_start) * 1000.0
                packet_timing_ctx.set(timing)
                
                corr_id = f"PKT-{self._stats.frames_received:06d}"
                packet_corr_id.set(corr_id)
                
                start_time = time.perf_counter()
                log_list = []
                packet_log_results.set(log_list)
                
                await self._dispatch(frame)
                
                timing.t_total = (time.perf_counter() - start_time) * 1000.0 + timing.t_receive + timing.t_decode
                
                if log_list:
                    for action in log_list:
                        logger.debug(
                            "pids.client.packet.processed corr_id=%s decoded=%s device=%s point=%s total_ms=%.2f",
                            corr_id,
                            action.get("decoded", "Unknown"),
                            action.get("device", "-"),
                            action.get("point", "-"),
                            timing.t_total
                        )
                else:
                    logger.debug(
                        "pids.client.packet.ignored corr_id=%s type=0x%02X total_ms=%.2f",
                        corr_id, frame.msg_type, timing.t_total
                    )

    # ── Heartbeat ────────────────────────────────────────────────────────

    async def _heartbeat_loop(self) -> None:
        interval = self._settings.heartbeat_interval_seconds
        while not self._stop.is_set():
            try:
                await asyncio.sleep(interval)
            except asyncio.CancelledError:
                return
            if self._writer is None:
                return
            seq = (self._last_heartbeat_seq + 1) & 0xFF
            self._last_heartbeat_seq = seq
            frame = queries.loopback(seq, (~seq) & 0xFF)
            try:
                await self._send_frame(frame, label="LOOPBACK")
            except Exception as exc:                        # noqa: BLE001
                logger.warning("Heartbeat Missed: %s", exc)
                return
            # We don't hard-fail on missing ACK — the read loop will detect
            # actual disconnects via EOF or heartbeat timeout is enforced by
            # the OS TCP timeout / router disconnect. If NM completely stops
            # sending anything (including heartbeat echoes), the read()
            # will still eventually raise. We do surface an approximate
            # "last ack" from any successful LOOPBACK reply below.

    # ── Discovery & Sync ──────────────────────────────────────────────────

    async def poll_devices(self, include_version: bool = False) -> None:
        """Query NMS for device configuration and communication statuses."""
        if self._writer is None or self._state != NMIClientState.CONNECTED:
            return
        async with self._query_lock:
            try:
                if include_version:
                    await self._send_frame(queries.request_version(), label="VERSION")
                await self._send_frame(queries.request_devc_type(None), label="DEVC_TYPE(all)")
                await self._send_frame(queries.request_comm_stat(None), label="COMM_STAT(all)")
            except Exception as exc:                        # noqa: BLE001
                logger.debug("pids.client.poll_devices_failed err=%s", exc)

    async def _periodic_sync_loop(self) -> None:
        """Periodically re-queries NMS device configuration (every 10s) to detect live simulator changes."""
        interval = 10.0
        while not self._stop.is_set():
            try:
                await asyncio.sleep(interval)
            except asyncio.CancelledError:
                return
            if self._writer is None or self._state != NMIClientState.CONNECTED:
                continue
            await self.poll_devices()

    # ── Dispatch ─────────────────────────────────────────────────────────

    async def _dispatch(self, frame: NMIFrame) -> None:
        t0 = time.perf_counter()
        parsed_result = parse_body(frame.msg_type, frame.body)
        t_parse = (time.perf_counter() - t0) * 1000.0
        
        if parsed_result.error:
            self._stats.parse_errors += 1
            self._stats.last_error = parsed_result.error
            logger.debug(
                "pids.client.parse_failed type=0x%02X err=%s length=%d hex=%s",
                frame.msg_type, parsed_result.error, parsed_result.packet_length, parsed_result.raw_hex,
            )
            trace_packet(frame, parsed_result, [], t_parse, 0.0, t_parse)
            return

        parsed = parsed_result.message

        if parsed is None:
            # Message type not implemented in this build — ignore quietly.
            logger.debug("pids.client.unhandled_message type=0x%02X", frame.msg_type)
            trace_packet(frame, parsed_result, [], t_parse, 0.0, t_parse)
            return

        logger.debug(
            "pids.client.parsed type=0x%02X parsed=%s",
            frame.msg_type, type(parsed).__name__,
        )

        now = _now()
        
        t1 = time.perf_counter()
        domain_events = list(ProtocolEventMapper.map_message(parsed, now))
        t_map = (time.perf_counter() - t1) * 1000.0
        
        t_total = t_parse + t_map
        trace_packet(frame, parsed_result, domain_events, t_parse, t_map, t_total)

        if frame.msg_type == MessageType.NULL:
            # NM heartbeat — spec says ignore. Nothing to do.
            return

        if frame.msg_type == MessageType.LOOPBACK:
            self._stats.last_heartbeat_ack_at = now
            logger.info("Heartbeat Received")
            return

        if isinstance(parsed, VersionMessage):
            self._stats.nm_version = parsed.to_string()
            await self._processor.on_nm_version(
                NMVersion(version_string=parsed.to_string(), observed_at=now)
            )
            return

        if isinstance(parsed, DeviceTypeMessage):
            for rec in parsed.devices:
                await self._processor.on_device_observed(
                    DeviceObserved(
                        address=rec.address,
                        device_type_code=rec.device_type,
                        diag_alarm_count=rec.diag_alarm_count,
                        sensor_alarm_count=rec.sensor_alarm_count,
                        control_point_count=rec.control_point_count,
                        observed_at=now,
                    )
                )
            # After learning the device inventory, pull each device's sensor
            # and diagnostic alarm bitmaps so the DB reflects the full state.
            for rec in parsed.devices:
                if rec.sensor_alarm_count > 0:
                    try:
                        await self._send_frame(
                            queries.request_sensor_inuse(rec.address),
                            label=f"SENSOR_INUSE(dev={rec.address})",
                        )
                        await self._send_frame(
                            queries.request_sensor_alarms(rec.address),
                            label=f"SENSOR_ALARMS(dev={rec.address})",
                        )
                    except Exception as exc:                # noqa: BLE001
                        logger.debug("pids.client.query_failed err=%s", exc)
                if rec.diag_alarm_count > 0:
                    try:
                        await self._send_frame(
                            queries.request_diag_alarms(rec.address),
                            label=f"DIAG_ALARMS(dev={rec.address})",
                        )
                    except Exception as exc:                # noqa: BLE001
                        logger.debug("pids.client.query_failed err=%s", exc)
                try:
                    await self._send_frame(
                        queries.request_db_version(rec.address),
                        label=f"DB_VERSION(dev={rec.address})",
                    )
                except Exception as exc:                    # noqa: BLE001
                    logger.debug("pids.client.query_failed err=%s", exc)
            return

        # Route supported protocol messages through the Event Mapper
        if isinstance(parsed, (
            CommStatusMessage,
            DeviceSummaryMessage,
            SensorTroubleMessage,
            SensorAlarmMessage,
            DatabaseVersionMessage,
            SensorInUseMessage,
            ControlInUseMessage,
            SmryInUseMessage,
            DescMessage,
        )):
            await self._dispatch_domain_events(domain_events)
            return

        # Legacy direct dispatch (to be migrated)

        if isinstance(parsed, DiagAlarmMessage):
            await self._processor.on_diag_alarm(
                DiagAlarmChanged(
                    address=parsed.device_address,
                    point=parsed.point,
                    active=parsed.active,
                    observed_at=now,
                )
            )
            return

        if isinstance(parsed, DiagAlarmsMessage):
            await self._processor.on_diag_alarms(
                DiagAlarmsSnapshot(
                    address=parsed.device_address,
                    states=parsed.states,
                    observed_at=now,
                )
            )
            return

        if isinstance(parsed, SensorAlarmsMessage):
            await self._processor.on_sensor_alarms(
                SensorAlarmsSnapshot(
                    address=parsed.device_address,
                    states=parsed.states,
                    observed_at=now,
                )
            )
            return

    async def _dispatch_domain_events(self, events: Iterable[Any]) -> None:
        from ..events import (
            CommunicationStateChanged,
            DeviceHealthUpdated,
            SensorTroubleDetected,
            SensorAlarmReceived,
            DeviceDatabaseVersion,
            SensorPointsDiscovered,
            ControlPointsDiscovered,
            SummaryPointsDiscovered,
            PointDescriptionReceived,
        )
        
        for event in events:
            if isinstance(event, CommunicationStateChanged):
                await self._processor.on_communication_state_changed(event)
            elif isinstance(event, DeviceHealthUpdated):
                await self._processor.on_device_health_updated(event)
            elif isinstance(event, SensorTroubleDetected):
                await self._processor.on_sensor_trouble_detected(event)
            elif isinstance(event, SensorAlarmReceived):
                await self._processor.on_sensor_alarm_received(event)
            elif isinstance(event, DeviceDatabaseVersion):
                await self._processor.on_device_database_version(event)
            elif isinstance(event, SensorPointsDiscovered):
                await self._processor.on_sensor_points_discovered(event)
            elif isinstance(event, ControlPointsDiscovered):
                await self._processor.on_control_points_discovered(event)
            elif isinstance(event, SummaryPointsDiscovered):
                await self._processor.on_summary_points_discovered(event)
            elif isinstance(event, PointDescriptionReceived):
                await self._processor.on_point_description_received(event)

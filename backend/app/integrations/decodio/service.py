"""
DECODIO-RED Integration Service

Manages Decodio TCP connection lifecycle, JSON control message handling,
and binary FFT packet parsing via standalone FFT parser modules.
Orchestrates forwarding parsed FFT frames to SignalControlService for caching
and to SignalStreamHub for real-time WebSocket broadcasting.
"""

import asyncio
from datetime import datetime, timezone
import struct
from typing import Any, Dict, List, Optional

from geoalchemy2.elements import WKTElement

from app.core.signal_stream_hub import signal_stream_hub
from app.core.websocket_manager import manager
from app.database import AsyncSessionLocal
from app.models import Alert
from app.schemas import RFSignalCreate
from app.integrations.decodio.models import DecodioConnectionHealth
from app.integrations.decodio.state_cache import DecodioStateCache
from app.integrations.decodio.transport import DecodioTransport
from app.integrations.decodio.fft_parser import parse_header
from app.integrations.decodio.fft_decoder import decode_payload
from app.integrations.decodio.fft_processor import bytes_to_fft, scale_fft, build_frequency_axis
from app.logging_config import logger
from app.services.rf_service import ingest_signal
from app.services.signal_control_service import signal_control_state


class DecodioIntegrationService:
    def __init__(
        self,
        enabled: bool,
        host: str,
        port: int,
        connect_timeout: float,
        read_timeout: float,
        heartbeat_interval: int,
        reconnect_max_seconds: int,
        ack_timeout_seconds: float,
        json_format: str = "auto",
        event_aliases: Optional[Dict[str, List[str]]] = None,
    ) -> None:
        self.enabled = enabled
        self.host = host
        self.port = port
        self.connect_timeout = connect_timeout
        self.read_timeout = read_timeout
        self.heartbeat_interval = heartbeat_interval
        self.reconnect_max_seconds = reconnect_max_seconds
        self.ack_timeout_seconds = ack_timeout_seconds
        self.json_format = json_format
        self.event_aliases = event_aliases or {}
        self.control_port = self.port if (self.port and self.port > 0) else 0
        self.fft_port = (self.control_port + 1) if self.control_port > 0 else 0
        self.cache = DecodioStateCache()
        self.control_transport = self._build_transport(self.control_port)
        self.fft_transport = self._build_transport(self.fft_port)

    def _build_transport(self, target_port: int) -> DecodioTransport:
        return DecodioTransport(
            host=self.host,
            port=target_port,
            connect_timeout=self.connect_timeout,
            read_timeout=self.read_timeout,
            heartbeat_interval=self.heartbeat_interval,
            reconnect_max_seconds=self.reconnect_max_seconds,
            ack_timeout_seconds=self.ack_timeout_seconds,
            on_message=self._handle_message,
            on_connected=self._on_connected,
        )

    async def apply_runtime_config(
        self,
        enabled: bool,
        host: str,
        port: int,
        connect_timeout: float,
        read_timeout: float,
        heartbeat_interval: int,
        reconnect_max_seconds: int,
        ack_timeout_seconds: float,
        json_format: str,
        event_aliases: Optional[Dict[str, List[str]]],
    ) -> None:
        await self.stop()

        self.enabled = enabled
        self.host = host
        self.port = port
        self.control_port = self.port if (self.port and self.port > 0) else 0
        self.fft_port = (self.control_port + 1) if self.control_port > 0 else 0
        self.connect_timeout = connect_timeout
        self.read_timeout = read_timeout
        self.heartbeat_interval = heartbeat_interval
        self.reconnect_max_seconds = reconnect_max_seconds
        self.ack_timeout_seconds = ack_timeout_seconds
        self.json_format = json_format
        self.event_aliases = event_aliases or {}

        self.control_transport = self._build_transport(self.control_port)
        self.fft_transport = self._build_transport(self.fft_port)
        if self.enabled:
            await self.start()

    async def start(self) -> None:
        if not self.enabled:
            logger.info("Decodio integration disabled by configuration")
            return

        if not self.host or not str(self.host).strip():
            logger.error("Signal Analyzer IP address is not configured in the database.")
            return

        if not self.port or self.port <= 0 or self.port > 65534:
            logger.error("Signal Analyzer base port is not configured in the database.")
            return

        if self.fft_port > 65535:
            logger.error("Signal Analyzer derived FFT port exceeds valid TCP port range.")
            return

        logger.info(
            "Decodio integration enabled. Starting Control transport for %s:%d and FFT transport for %s:%d",
            self.host,
            self.control_port,
            self.host,
            self.fft_port,
        )
        await self.control_transport.start()
        await self.fft_transport.start()

    async def stop(self) -> None:
        await self.control_transport.stop()
        await self.fft_transport.stop()

    async def _on_connected(self) -> None:
        logger.info("Decodio connected, running bootstrap sync")
        try:
            await self.get_carrier_info()
            self.cache.mark_synced()
        except Exception as exc:
            logger.warning(f"Decodio bootstrap sync failed: {exc}")

    async def _handle_message(self, message: Dict[str, Any]) -> None:
        # Check if message is a binary envelope from codec.py
        if isinstance(message, Dict) and ("raw_bytes" in message or message.get("packet_format") == "binary"):
            await self.handle_binary_envelope(message)
            return

        name = self._extract_message_name(message)
        payload = self._extract_payload(message)

        # Check if message is modifyStream command/event
        command = message.get("Command") or message.get("command") or name
        if command and str(command).lower() in ("modifystream", "modify_stream"):
            combined = {**message, **payload} if isinstance(payload, dict) else dict(message)
            await self.handle_modify_stream(combined)
            return

        if not name:
            return

        if self._is_event(name, "callInfo"):
            await self.handle_call_info(payload)
        elif self._is_event(name, "dataInfo"):
            await self.handle_data_info(payload)
        elif self._is_event(name, "triggerUpdate"):
            await self.handle_trigger_update(payload)
        elif self._is_event(name, "laInfo"):
            await self.handle_la_info(payload)
        elif self._is_event(name, "LiveChanged"):
            await self.handle_live_changed(payload)
        elif self._is_event(name, "slotInfo"):
            await self.handle_slot_info(payload)

    async def handle_modify_stream(self, payload: Dict[str, Any]) -> None:
        stream_id = self._extract_entity_id(payload, ["StreamId", "streamId", "id", "UUID", "Uuid"])
        if not stream_id and payload.get("StreamId") is not None:
            stream_id = str(payload["StreamId"])

        if not stream_id:
            logger.debug("modifyStream message received without valid StreamId")
            return

        if "StreamId" not in payload:
            payload["StreamId"] = stream_id

        # Canonicalize Filter BW / FilterBW keys
        filter_bw = payload.get("Filter BW") if payload.get("Filter BW") is not None else payload.get("FilterBW")
        if filter_bw is None:
            filter_bw = payload.get("bandwidth")
        if filter_bw is not None:
            payload["Filter BW"] = filter_bw
            payload["FilterBW"] = filter_bw

        from app.integrations.decodio.parser import normalize_record
        normalized = normalize_record(payload)
        normalized["received_at"] = datetime.now(timezone.utc).isoformat()
        self.cache.upsert_stream(stream_id, normalized)

        # Persist carrier stream to PostgreSQL database (c2db -> signal_analyzer table)
        asyncio.create_task(self._persist_carrier_to_db(normalized))

        cached_carrier = self.cache.streams.get(str(stream_id), normalized)

        try:
            ws_payload = {
                "type": "carrier_record",
                "carrier": cached_carrier,
            }
            await signal_stream_hub.broadcast(ws_payload)
        except Exception as ws_exc:
            logger.debug(f"Failed to broadcast Decodio carrier record: {ws_exc}")

    async def _persist_carrier_to_db(self, carrier_payload: Dict[str, Any]) -> None:
        try:
            from app.database import AsyncSessionLocal
            from app.services.signal_analyzer_service import save_external_signal_record

            async with AsyncSessionLocal() as db:
                await save_external_signal_record(db, carrier_payload)
        except Exception as db_exc:
            logger.debug(f"Failed to persist Decodio carrier record to DB: {db_exc}")

    async def handle_binary_envelope(self, message: Dict[str, Any]) -> None:
        """
        Process binary envelope message containing raw Decodio FFT stream bytes.
        Parses raw bytes into structured FFT frame, ingests into SignalControlService,
        and broadcasts to SignalStreamHub.
        """
        raw_bytes = message.get("raw_bytes")
        if not isinstance(raw_bytes, (bytes, bytearray)):
            logger.debug("Decodio binary envelope missing valid raw_bytes")
            return

        total_bytes = len(raw_bytes)
        # logger.info(f"--- [FFT INGEST START] Received binary envelope ({total_bytes} bytes) ---")

        if total_bytes < 56:
            logger.warning(f"Decodio binary packet skipped: total length ({total_bytes} bytes) smaller than minimum 56-byte header")
            return

        try:
            # Stage 1: Header Parsing
            header = parse_header(raw_bytes)
            # logger.info(f"[STAGE 1: HEADER PARSED] fields: packet_length={header['packet_length']}, header_length={header['header_length']}, header_id={header['header_id']}, packet_version={header['packet_version']}, device_id={header['device_id']}, series_id={header['series_id']}, mean={header['mean']}, range={header['range']}, timestamp={header['timestamp']}, sample_rate={header['sample_rate']}, center_frequency={header['center_frequency']} Hz, visible_bandwidth={header['visible_bandwidth']} Hz")

            header_len = max(header["header_length"], 56)
            payload_bytes = raw_bytes[header_len:]
            payload_len = len(payload_bytes)
            # logger.info(f"[STAGE 2: PAYLOAD EXTRACTED] header_len={header_len}, payload_len={payload_len} bytes")

            # Stage 2: Compression & Decompression
            if payload_len >= 4:
                prefix_expected_size = struct.unpack_from("<I", payload_bytes, 0)[0]
                # logger.info(f"[STAGE 3: COMPRESSION CHECK] 4-byte prefix expected_size={prefix_expected_size} (0x{prefix_expected_size:08X})")
            else:
                prefix_expected_size = 0
                logger.warning(f"[STAGE 3: COMPRESSION CHECK] payload_len ({payload_len}) < 4 bytes threshold")

            # logger.info(f"[STAGE 4: DECOMPRESSION START] Attempting payload decoding on {payload_len} bytes...")
            decoded_bytes = decode_payload(payload_bytes)
            decoded_len = len(decoded_bytes)
            # logger.info(f"[STAGE 4: DECOMPRESSION SUCCESS] Decoded payload into {decoded_len} bytes")

            # Stage 3: FFT Bin Conversion & OEM Scaling
            # logger.info(f"[STAGE 5: FFT CONVERSION & SCALING START] Converting {decoded_len} int8 bytes to float32 NumPy array...")
            raw_fft = bytes_to_fft(decoded_bytes)
            bin_count = len(raw_fft)
            # logger.info(f"[STAGE 5: FFT BINS UNPACKED] Unpacked {bin_count} int8 FFT bins")

            # logger.info(f"[STAGE 6: OEM SCALING START] Scaling {bin_count} bins with mean={header['mean']} dBm, range={header['range']} dB...")
            powers_array = scale_fft(raw_fft, header["mean"], header["range"])
            
            # logger.info(f"[STAGE 7: FREQUENCY AXIS START] Building axis centered at {header['center_frequency']} Hz across BW {header['visible_bandwidth']} Hz for {bin_count} bins...")
            freq_array = build_frequency_axis(
                center_hz=float(header["center_frequency"]),
                bandwidth_hz=float(header["visible_bandwidth"]),
                fft_size=len(powers_array),
            )

            powers = powers_array.tolist() if hasattr(powers_array, "tolist") else list(powers_array)
            frequencies = freq_array.tolist() if hasattr(freq_array, "tolist") else list(freq_array)
            # logger.info(f"[STAGE 7: FREQUENCY AXIS BUILT] Axis generated with {len(frequencies)} points (start={frequencies[0] if frequencies else 0} Hz, end={frequencies[-1] if frequencies else 0} Hz)")

            # Stage 4: Timestamp Formatting
            ts_raw = header["timestamp"]
            if ts_raw > 1e12:
                ts_sec = ts_raw / 1000.0 if ts_raw < 1e15 else ts_raw / 1000000.0
            else:
                ts_sec = float(ts_raw)

            try:
                formatted_ts = datetime.fromtimestamp(ts_sec, timezone.utc).isoformat()
            except (OverflowError, OSError, ValueError):
                formatted_ts = datetime.now(timezone.utc).isoformat()

            fft_frame = {
                "device_id": header["device_id"],
                "series_id": header["series_id"],
                "timestamp": formatted_ts,
                "center_frequency": header["center_frequency"],
                "visible_bandwidth": header["visible_bandwidth"],
                "sample_rate": header["sample_rate"],
                "mean": header["mean"],
                "range": header["range"],
                "frequencies": frequencies,
                "powers": powers,
            }

            # Stage 5: Caching & Broadcasting
            await signal_control_state.ingest_real_fft(fft_frame)
            # logger.info(f"[STAGE 8: CACHE SUCCESS] FFT frame ingested into SignalControlService (device_id={header['device_id']}, bins={len(powers)})")

            try:
                await signal_stream_hub.broadcast_fft(fft_frame)
                # logger.info(f"[STAGE 9: BROADCAST SUCCESS] FFT frame broadcast to WebSocket clients via SignalStreamHub")
            except Exception as ws_exc:
                logger.warning(f"[STAGE 9: BROADCAST WARNING] Failed to broadcast Decodio FFT frame to SignalStreamHub: {ws_exc}")

            # logger.info(f"--- [FFT INGEST COMPLETE] Successfully processed Decodio FFT frame (device={header['device_id']}, bins={len(powers)}) ---")
        except Exception as exc:
            logger.exception(f"[FFT INGEST ERROR] Failed to parse Decodio binary FFT packet (len={len(raw_bytes)} bytes): {exc}")

    def _extract_message_name(self, message: Dict[str, Any]) -> Optional[str]:
        for key in ("name", "method", "event", "type", "action"):
            value = message.get(key)
            if isinstance(value, str) and value.strip():
                return value.strip()
        return None

    def _extract_payload(self, message: Dict[str, Any]) -> Dict[str, Any]:
        if self.json_format == "payload":
            payload = message.get("payload")
            return payload if isinstance(payload, dict) else {}
        if self.json_format == "data":
            payload = message.get("data")
            return payload if isinstance(payload, dict) else {}
        if self.json_format == "root":
            return {k: v for k, v in message.items() if k not in {"name", "method", "event", "type", "action", "requestId", "timestamp", "messageType"}}

        payload = message.get("payload")
        if isinstance(payload, dict) and payload:
            return payload
        data = message.get("data")
        if isinstance(data, dict) and data:
            return data
        return {k: v for k, v in message.items() if k not in {"name", "method", "event", "type", "action", "requestId", "timestamp", "messageType"}}

    def _is_event(self, incoming: str, canonical: str) -> bool:
        aliases = self.event_aliases.get(canonical) or [canonical]
        normalized_incoming = incoming.lower()
        return any(alias.lower() == normalized_incoming for alias in aliases)

    @staticmethod
    def _get_first(payload: Dict[str, Any], keys: List[str]) -> Any:
        for key in keys:
            if key in payload and payload[key] is not None:
                return payload[key]
        return None

    @staticmethod
    def _as_float(value: Any) -> Optional[float]:
        if value is None:
            return None
        try:
            return float(value)
        except (TypeError, ValueError):
            return None

    @staticmethod
    def _extract_entity_id(payload: Dict[str, Any], keys: List[str]) -> Optional[str]:
        value = DecodioIntegrationService._get_first(payload, keys)
        if value is None:
            return None
        return str(value)

    async def modify_device(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        response = await self.control_transport.send_command("modifyDevice", payload)
        if response.get("success", True):
            device_id = self._extract_entity_id(payload, ["deviceId", "id"])
            if device_id:
                self.cache.upsert_device(device_id, payload)
        return response

    async def start_device(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        response = await self.control_transport.send_command("startDevice", payload)
        if response.get("success", True):
            device_id = self._extract_entity_id(payload, ["deviceId", "id"])
            if device_id:
                existing = self.cache.devices.get(device_id, {})
                self.cache.upsert_device(device_id, {**existing, **payload, "runtimeState": "RUNNING"})
        return response

    async def stop_device(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        response = await self.control_transport.send_command("stopDevice", payload)
        if response.get("success", True):
            device_id = self._extract_entity_id(payload, ["deviceId", "id"])
            if device_id:
                existing = self.cache.devices.get(device_id, {})
                self.cache.upsert_device(device_id, {**existing, **payload, "runtimeState": "STOPPED"})
        return response

    async def delete_device(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        response = await self.control_transport.send_command("deleteDevice", payload)
        if response.get("success", True):
            device_id = self._extract_entity_id(payload, ["deviceId", "id"])
            if device_id:
                self.cache.remove_device(device_id)
        return response

    async def modify_stream(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        response = await self.control_transport.send_command("modifyStream", payload)
        if response.get("success", True):
            await self.handle_modify_stream(payload)
        return response

    async def delete_stream(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        response = await self.control_transport.send_command("deleteStream", payload)
        if response.get("success", True):
            stream_id = self._extract_entity_id(payload, ["streamId", "id"])
            if stream_id:
                self.cache.remove_stream(stream_id)
        return response

    async def get_carrier_info(self) -> Dict[str, Any]:
        return await self.control_transport.send_command("GetCarrierInfo", {})

    async def add_neighbour_streams(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        return await self.control_transport.send_command("AddNeighbourStreams", payload)

    async def seed_test_events(self) -> Dict[str, Any]:
        now = datetime.now(timezone.utc)

        await self.handle_la_info(
            {
                "deviceId": "decodio-device-1",
                "name": "Decodio Receiver Alpha",
                "runtimeState": "RUNNING",
                "latitude": 12.9716,
                "longitude": 77.5946,
            }
        )
        await self.handle_slot_info(
            {
                "streamId": "decodio-stream-1",
                "name": "Primary Stream",
                "status": "ACTIVE",
            }
        )

        await self.handle_call_info(
            {
                "frequency": 151_500_000,
                "powerLevel": -49.5,
                "modulation": "FM",
                "bandwidthHz": 25000,
                "confidence": 0.91,
                "doaDeg": 36,
                "lat": 12.9722,
                "lon": 77.5951,
                "timestamp": now.isoformat(),
            }
        )
        await self.handle_data_info(
            {
                "frequency": 433_920_000,
                "power": -61.2,
                "mode": "DATA",
                "bandwidth": 125000,
                "confidence": 0.77,
                "doa": 241,
                "latitude": 12.9702,
                "longitude": 77.6025,
                "time": now.isoformat(),
            }
        )

        await self.handle_trigger_update(
            {
                "severity": "HIGH",
                "description": "Decodio test trigger near central command",
                "latitude": 12.9716,
                "longitude": 77.5946,
            }
        )
        await self.handle_trigger_update(
            {
                "level": "MEDIUM",
                "message": "Decodio test trigger near relay corridor",
                "lat": 12.9648,
                "lng": 77.6087,
            }
        )

        await self.handle_live_changed(
            {
                "deviceId": "decodio-device-1",
                "runtimeState": "RUNNING",
                "health": "GOOD",
            }
        )

        return {
            "seeded": True,
            "events": {
                "laInfo": 1,
                "slotInfo": 1,
                "callInfo": 1,
                "dataInfo": 1,
                "triggerUpdate": 2,
                "LiveChanged": 1,
            },
            "note": "Seeded Decodio sample events for alerts, map blink, RF signals, and cache updates.",
        }

    async def handle_call_info(self, payload: Dict[str, Any]) -> None:
        await self._try_ingest_rf_signal(payload, modulation_default="CALL")

    async def handle_data_info(self, payload: Dict[str, Any]) -> None:
        await self._try_ingest_rf_signal(payload, modulation_default="DATA")

    async def handle_trigger_update(self, payload: Dict[str, Any]) -> None:
        severity = str(self._get_first(payload, ["severity", "level", "priority"]) or "MEDIUM").upper()
        description = str(self._get_first(payload, ["description", "message", "triggerName"]) or "Decodio trigger update")
        status = "NEW"

        latitude = self._as_float(self._get_first(payload, ["latitude", "lat"]))
        longitude = self._as_float(self._get_first(payload, ["longitude", "lon", "lng"]))
        location = None
        if latitude is not None and longitude is not None:
            location = WKTElement(f"POINT({longitude} {latitude})", srid=4326)

        async with AsyncSessionLocal() as session:
            alert = Alert(
                alert_name=description,
                alert_type="DECODIO_TRIGGER",
                severity=severity,
                status=status,
                description=description,
                location=location,
            )
            session.add(alert)
            await session.commit()
            await session.refresh(alert)

        await manager.broadcast(
            {
                "event": "decodio_trigger_update",
                "alert_id": str(alert.id),
                "severity": severity,
                "description": description,
                "latitude": latitude,
                "longitude": longitude,
                "blink": True,
            }
        )

    async def handle_slot_info(self, payload: Dict[str, Any]) -> None:
        stream_id = self._extract_entity_id(payload, ["streamId", "id", "slotId"])
        if stream_id:
            self.cache.upsert_stream(stream_id, payload)

    async def handle_la_info(self, payload: Dict[str, Any]) -> None:
        device_id = self._extract_entity_id(payload, ["deviceId", "id", "laId"])
        if device_id:
            self.cache.upsert_device(device_id, payload)

    async def handle_live_changed(self, payload: Dict[str, Any]) -> None:
        entity_id = self._extract_entity_id(payload, ["deviceId", "streamId", "id"])
        if entity_id:
            self.cache.upsert_device(entity_id, payload)

    async def _try_ingest_rf_signal(self, payload: Dict[str, Any], modulation_default: str) -> None:
        frequency = self._as_float(self._get_first(payload, ["frequency", "carrierFreq", "frequencyHz"]))
        power_level = self._as_float(self._get_first(payload, ["powerLevel", "power", "rssi"]))
        latitude = self._as_float(self._get_first(payload, ["latitude", "lat"]))
        longitude = self._as_float(self._get_first(payload, ["longitude", "lon", "lng"]))

        if None in (frequency, power_level, latitude, longitude):
            logger.info(f"Decodio event skipped for RF ingest due to missing required fields: keys={list(payload.keys())}")
            return

        modulation = str(self._get_first(payload, ["modulation", "mode"]) or modulation_default)
        bandwidth_hz = self._as_float(self._get_first(payload, ["bandwidth_hz", "bandwidthHz", "bandwidth"]))
        confidence = self._as_float(self._get_first(payload, ["confidence"]))
        doa_deg = self._as_float(self._get_first(payload, ["doa_deg", "doaDeg", "doa"]))

        detected_at_raw = self._get_first(payload, ["detected_at", "timestamp", "time"])
        if isinstance(detected_at_raw, str):
            try:
                detected_at = datetime.fromisoformat(detected_at_raw.replace("Z", "+00:00"))
            except ValueError:
                detected_at = datetime.now(timezone.utc)
        else:
            detected_at = datetime.now(timezone.utc)

        signal = RFSignalCreate(
            frequency=frequency,
            modulation=modulation,
            power_level=power_level,
            bandwidth_hz=bandwidth_hz,
            confidence=confidence if confidence is not None else 0.5,
            doa_deg=doa_deg,
            latitude=latitude,
            longitude=longitude,
            detected_at=detected_at,
        )

        async with AsyncSessionLocal() as session:
            await ingest_signal(signal, session)
            
            # Always insert a new row in SignalAnalyzer for every signal event
            from app.models import SignalAnalyzer
            
            record = SignalAnalyzer(
                source_id=f"decodio_{frequency}_{int(detected_at.timestamp())}",
                timestamp=detected_at,
                frequency_hz=frequency,
                center_frequency_hz=frequency,
                bandwidth_hz=bandwidth_hz,
                power_dbm=power_level,
                modulation=modulation,
                confidence=confidence if confidence is not None else 0.5,
                latitude=latitude,
                longitude=longitude,
                doa_deg=doa_deg,
                device_type="DECODIO",
                data_source="DECODIO",
                signal_status="ACTIVE",
                first_seen=detected_at,
                last_seen=detected_at
            )
            session.add(record)
            await session.commit()
            await session.refresh(record)
            
            # Broadcast the new signal record over WebSocket so the UI table updates instantly
            try:
                from app.services.signal_control_service import signal_stream_hub
                from app.schemas import SignalAnalyzerResponse
                response_data = SignalAnalyzerResponse.model_validate(record).model_dump(mode="json")
                ws_payload = {
                    "type": "signal_record",
                    "record": response_data
                }
                await signal_stream_hub.broadcast(ws_payload)
            except Exception as ws_exc:
                logger.debug(f"Failed to broadcast decodio signal record: {ws_exc}")


    def health(self) -> DecodioConnectionHealth:
        transport_health = self.control_transport.health()
        return DecodioConnectionHealth(enabled=self.enabled, **transport_health)

"""
Dynamic Radar TCP Connection & Ingestion Manager.

Responsibilities:
    - Manage isolated, production-grade TCP connections mapped to active Radar Assets from PostgreSQL.
    - Ensure 1-to-1 mapping: Radar Asset (ID/Port) -> Isolated Connection Lifecycle.
    - Adaptive Ingestion:
        * Client Mode (Primary for industrial radars listening on remote/local IP:port):
          Connects outward to radar hardware/stream at (ip_address, tcp_port).
          Features exponential backoff retry, read timeouts, connection watchdogs, and stale detection.
        * Server Mode (Fallback when ip_address is 0.0.0.0 or unspecified):
          Binds 0.0.0.0:tcp_port to accept incoming radar push streams.
    - Streaming message framing (MessageFramer), UTF-8 safe decoding, and JSON validation.
    - Protocol parsing and coordinate normalization using the Radar Asset's authoritative location.
    - Single source of truth for circle_range_km configured in PostgreSQL.
    - Structured logging strictly per specification.
    - Real-time WebSocket broadcasting and database persistence.
"""
from __future__ import annotations

import asyncio
import ipaddress
import json
import logging
import math
import time
import uuid
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional

from sqlalchemy import select, func, update
from app.database import AsyncSessionLocal
from app.models import Asset
from app.core.websocket_manager import manager as ws_manager
from app.services.radar.db_writer import buffer_simulator_track

logger = logging.getLogger("radar_tcp")

M_PER_DEG_LAT = 111_320.0
MAX_LINE_BYTES = 65_536
DEFAULT_STALE_TIMEOUT_SEC = 15.0
DEFAULT_CONNECT_TIMEOUT_SEC = 5.0


@dataclass
class RadarAssetConfig:
    asset_id: str
    asset_name: str
    ip_address: str = "0.0.0.0"
    tcp_port: int = 5001
    latitude: float = 28.6139
    longitude: float = 77.2090
    circle_range_km: float = 50.0
    range_m: float = 50_000.0
    bearing_deg: float = 0.0
    fov_deg: float = 120.0
    height_m: float = 10.0
    status: str = "ACTIVE"


@dataclass
class RadarListenerStatus:
    asset_id: str
    asset_name: str
    ip_address: str
    tcp_port: int
    circle_range_km: float = 50.0
    connection_status: str = "DISCONNECTED"  # DISCONNECTED, CONNECTING, CONNECTED, RECONNECTING, STALE, ERROR
    health_status: str = "HEALTHY"          # HEALTHY, DEGRADED, OFFLINE
    listener_state: str = "DISCONNECTED"    # Backward-compat: DISCONNECTED, LISTENING, CONNECTED, ERROR
    client_state: str = "DISCONNECTED"      # Backward-compat: DISCONNECTED, CONNECTED, RECEIVING
    connected_at: Optional[str] = None
    disconnected_at: Optional[str] = None
    last_seen_at: Optional[str] = None
    last_message_at: Optional[str] = None
    message_rate_hz: float = 0.0
    target_count: int = 0
    total_messages: int = 0
    received_message_count: int = 0
    invalid_messages: int = 0
    parse_error_count: int = 0
    targets_received: int = 0
    connection_count: int = 0
    reconnect_count: int = 0
    remote_address: Optional[str] = None
    last_error: Optional[str] = None
    connection_error: Optional[str] = None


class MessageFramer:
    """Persistent receive buffer assembling newline-delimited TCP packets."""
    def __init__(self, max_bytes: int = MAX_LINE_BYTES):
        self._buf = bytearray()
        self._max_bytes = max_bytes
        self._last_frames: list[str] = []

    def feed(self, chunk: bytes) -> list[str]:
        self._buf.extend(chunk)
        if len(self._buf) > self._max_bytes:
            idx = self._buf.rfind(b"\n")
            if idx != -1:
                del self._buf[:idx + 1]
            else:
                self._buf.clear()
        frames = self._extract()
        self._last_frames = frames
        return frames

    def _extract(self) -> list[str]:
        messages: list[str] = []
        while b"\n" in self._buf:
            idx = self._buf.find(b"\n")
            line = self._buf[:idx]
            del self._buf[:idx + 1]
            if not line or len(line) > self._max_bytes:
                continue
            try:
                decoded = line.decode("utf-8").strip()
                if decoded:
                    messages.append(decoded)
            except UnicodeDecodeError:
                decoded = line.decode("utf-8", errors="replace").strip()
                if decoded:
                    messages.append(decoded)
        return messages

    def get_frames(self) -> list[str]:
        if b"\n" in self._buf:
            return self._extract()
        res = list(self._last_frames)
        self._last_frames = []
        return res

    def get_messages(self) -> list[str]:
        return self.get_frames()

    def clear(self) -> None:
        self._buf.clear()
        self._last_frames.clear()


class JsonValidator:
    """Safely validates and parses radar JSON strings."""
    @staticmethod
    def validate(raw_json: str) -> Optional[dict[str, Any]]:
        if not raw_json or not isinstance(raw_json, str):
            return None
        try:
            parsed = json.loads(raw_json)
            if isinstance(parsed, dict):
                return parsed
            return None
        except Exception:
            return None

    @staticmethod
    def parse(line: str) -> Optional[dict[str, Any]]:
        return JsonValidator.validate(line)


@dataclass
class RadarTarget:
    target_id: str | int
    position_x: float = 0.0
    position_y: float = 0.0
    velocity_mps: float = 0.0
    heading_deg: float = 0.0
    angle_deg: float = 0.0
    range_m: float = 0.0
    timestamp_utc: str = ""
    lat: float = 0.0
    lon: float = 0.0
    speed_kmh: float = 0.0
    altitude: float = 100.0
    radar_id: str = "RADAR"
    status: str = "TRACKED"
    drone_type: str = "DRONE"
    signal_strength: float = -75.0

    def to_dict(self) -> dict[str, Any]:
        d = asdict(self)
        d["track_id"] = f"{self.radar_id}_{self.target_id}".replace(" ", "_")
        d["source"] = "radar"
        d["timestamp"] = self.timestamp_utc
        d["speed"] = round(self.velocity_mps, 2)
        d["heading"] = round(self.heading_deg, 1)
        d["doa"] = round(self.angle_deg, 1)
        d["distance_m"] = round(self.range_m, 1)
        return d


class RadarNormalizer:
    """Calculates geographic projections and track normalization relative to a Radar Asset."""
    def __init__(
        self,
        asset_id: str,
        asset_name: str,
        asset_lat: float,
        asset_lon: float,
        tcp_port: int,
        height_m: float = 10.0,
        circle_range_km: float = 50.0,
    ):
        self.asset_id = asset_id
        self.asset_name = asset_name
        self.asset_lat = asset_lat
        self.asset_lon = asset_lon
        self.tcp_port = tcp_port
        self.height_m = height_m
        self.circle_range_km = circle_range_km

    def normalize(self, frame: dict[str, Any]) -> list[dict[str, Any]]:
        raw_targets = frame.get("targets") or frame.get("tracks") or []
        if isinstance(raw_targets, dict):
            raw_targets = list(raw_targets.values())

        if not raw_targets and any(k in frame for k in ("target_id", "id", "track_id")):
            raw_targets = [frame]

        base_lat = self.asset_lat
        base_lon = self.asset_lon
        max_dist_m = self.circle_range_km * 1000.0
        enriched_targets: list[dict[str, Any]] = []

        for t in raw_targets:
            if not isinstance(t, dict):
                continue
            tid = t.get("target_id") or t.get("id") or t.get("track_id")
            if tid is None:
                continue

            pos_x = float(t.get("position_x_m") or t.get("position_x") or 0.0)
            pos_y = float(t.get("position_y_m") or t.get("position_y") or 0.0)
            vel = float(t.get("velocity_mps") or (float(t.get("speed_kmh", 0.0)) / 3.6) or t.get("speed") or 0.0)
            hdg = float(t.get("heading_deg") or t.get("heading") or t.get("azimuth_deg") or t.get("bearing") or 0.0) % 360.0
            angle = float(t.get("azimuth_deg") or t.get("bearing_deg") or t.get("bearing") or t.get("angle_deg") or t.get("doa") or hdg) % 360.0
            rng = float(t.get("range_m") or t.get("distance_m") or (float(t.get("range_km", 0.0)) * 1000.0) or math.sqrt(pos_x**2 + pos_y**2))

            if pos_x == 0.0 and pos_y == 0.0 and rng > 0:
                rad = math.radians(angle)
                pos_x = rng * math.sin(rad)
                pos_y = rng * math.cos(rad)

            # Geographic projection or explicit coordinates
            if t.get("lat") is not None and t.get("lon") is not None:
                lat = float(t["lat"])
                lon = float(t["lon"])
                if rng <= 0:
                    d_lat = (lat - base_lat) * M_PER_DEG_LAT
                    d_lon = (lon - base_lon) * (M_PER_DEG_LAT * math.cos(math.radians(base_lat)))
                    rng = math.sqrt(d_lat**2 + d_lon**2)
            else:
                lat = round(base_lat + (pos_y / M_PER_DEG_LAT), 6)
                lon = round(base_lon + (pos_x / (M_PER_DEG_LAT * math.cos(math.radians(lat)))), 6)

            sig = float(t.get("signal_strength") or t.get("signal_dbm") or -75.0)
            elev = float(t.get("elevation_deg") or t.get("elevation") or 0.0)
            drone_type = str(t.get("classification") or t.get("drone_type") or "UNKNOWN")
            status_val = str(t.get("status") or "TRACKED")
            ts_str = str(t.get("timestamp_utc") or t.get("timestamp") or datetime.now(timezone.utc).isoformat())

            enriched = {
                "track_id": f"{self.asset_name}_{tid}".replace(" ", "_"),
                "raw_track_id": str(tid),
                "target_id": tid,
                "asset_id": self.asset_id,
                "asset_name": self.asset_name,
                "tcp_port": self.tcp_port,
                "radar_id": self.asset_name,
                "position_x": pos_x,
                "position_y": pos_y,
                "position_x_m": pos_x,
                "position_y_m": pos_y,
                "velocity_mps": round(vel, 2),
                "lat": lat,
                "lon": lon,
                "altitude": float(t.get("altitude") or t.get("altitude_m") or self.height_m or 100.0),
                "altitude_m": float(t.get("altitude_m") or t.get("altitude") or self.height_m or 100.0),
                "speed": round(vel, 2),
                "speed_kmh": round(vel * 3.6, 2),
                "heading": round(hdg, 1),
                "heading_deg": round(hdg, 1),
                "azimuth_deg": round(angle, 1),
                "elevation_deg": round(elev, 1),
                "doa": round(angle, 1),
                "angle_deg": round(angle, 1),
                "distance_m": round(rng, 1),
                "range_m": round(rng, 1),
                "range_km": round(rng / 1000.0, 2),
                "signal_strength": sig,
                "signal_dbm": sig,
                "drone_type": drone_type,
                "classification": drone_type,
                "status": status_val,
                "threat_level": str(t.get("threat_level") or t.get("threat") or "UNKNOWN"),
                "timestamp": ts_str,
                "timestamp_utc": ts_str,
                "source": "radar",
            }
            enriched_targets.append(enriched)

        return enriched_targets

    def normalize_frame(self, frame: dict[str, Any], radar_id: Optional[str] = None) -> list[RadarTarget]:
        enriched = self.normalize(frame)
        rid = radar_id or self.asset_id
        targets: list[RadarTarget] = []
        for e in enriched:
            rt = RadarTarget(
                radar_id=rid,
                target_id=e["target_id"],
                position_x=float(e.get("position_x", 0.0)),
                position_y=float(e.get("position_y", 0.0)),
                velocity_mps=float(e.get("velocity_mps", 0.0)),
                heading_deg=float(e.get("heading_deg", 0.0)),
                angle_deg=float(e.get("angle_deg", 0.0)),
                range_m=float(e.get("range_m", 0.0)),
                timestamp_utc=str(e.get("timestamp_utc", "")),
                lat=float(e.get("lat", 0.0)),
                lon=float(e.get("lon", 0.0)),
                speed_kmh=float(e.get("speed_kmh", 0.0)),
                altitude=float(e.get("altitude", 100.0)),
                drone_type=str(e.get("drone_type", "UNKNOWN")),
                status=str(e.get("status", "TRACKED")),
                signal_strength=float(e.get("signal_strength", -75.0)),
            )
            targets.append(rt)
        return targets


class RadarConnectionInstance:
    """
    Manages the complete TCP socket lifecycle for a single Radar Asset.
    Isolated per radar: Temporary network disconnects or bad packets will NEVER crash FastAPI.
    Supports Adaptive Client Mode (connecting to remote radar) or Server Mode (listening on 0.0.0.0).
    """
    def __init__(self, config: RadarAssetConfig, manager_ref: RadarTcpListenerManager):
        self.config = config
        self.manager = manager_ref
        self.status = RadarListenerStatus(
            asset_id=config.asset_id,
            asset_name=config.asset_name,
            ip_address=config.ip_address,
            tcp_port=config.tcp_port,
            circle_range_km=config.circle_range_km,
        )
        self.normalizer = RadarNormalizer(
            asset_id=config.asset_id,
            asset_name=config.asset_name,
            asset_lat=config.latitude,
            asset_lon=config.longitude,
            tcp_port=config.tcp_port,
            height_m=config.height_m,
            circle_range_km=config.circle_range_km,
        )
        self._server: Optional[asyncio.Server] = None
        self._active_writer: Optional[asyncio.StreamWriter] = None
        self._task: Optional[asyncio.Task] = None
        self._watchdog_task: Optional[asyncio.Task] = None
        self._stop_event = asyncio.Event()
        self._ready_event = asyncio.Event()
        self._msg_times: list[float] = []

    async def start(self) -> None:
        self._stop_event.clear()
        self._ready_event.clear()
        self._task = asyncio.create_task(
            self._run_loop(),
            name=f"radar-tcp-{self.config.tcp_port}-{self.config.asset_name}"
        )
        self._watchdog_task = asyncio.create_task(
            self._watchdog_loop(),
            name=f"radar-watchdog-{self.config.tcp_port}-{self.config.asset_name}"
        )
        try:
            await asyncio.wait_for(self._ready_event.wait(), timeout=3.0)
        except asyncio.TimeoutError:
            pass

    async def stop(self) -> None:
        self._stop_event.set()
        self._ready_event.set()

        if self._watchdog_task and not self._watchdog_task.done():
            self._watchdog_task.cancel()
            try:
                await self._watchdog_task
            except asyncio.CancelledError:
                pass

        if self._server:
            self._server.close()
            try:
                await self._server.wait_closed()
            except Exception:
                pass
            self._server = None

        if self._active_writer:
            try:
                self._active_writer.close()
                await self._active_writer.wait_closed()
            except Exception:
                pass
            self._active_writer = None

        if self._task and not self._task.done():
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass

        self._update_connection_state("DISCONNECTED", "OFFLINE")
        self.status.disconnected_at = datetime.now(timezone.utc).isoformat()
        print(f"RADAR_TCP_DISCONNECTED radar_id={self.config.asset_id} name={self.config.asset_name}")
        await self._broadcast_status_change()
        await self._persist_db_status("DISCONNECTED", "OFFLINE")

    async def _run_loop(self) -> None:
        """Isolated connection loop: selects client or server mode adaptively."""
        ip = (self.config.ip_address or "").strip()
        is_server_mode = ip in ("0.0.0.0", "", "INADDR_ANY")

        if is_server_mode:
            await self._run_server_mode()
        else:
            await self._run_client_mode()

    async def _run_server_mode(self) -> None:
        """Binds 0.0.0.0:tcp_port and accepts incoming radar hardware streams."""
        port = self.config.tcp_port
        asset_id = self.config.asset_id
        backoff = 1.0

        while not self._stop_event.is_set():
            try:
                print(f"RADAR_TCP_CONNECT radar_id={asset_id} mode=SERVER bind=0.0.0.0 port={port}")
                self._server = await asyncio.start_server(
                    self._handle_server_client,
                    host="0.0.0.0",
                    port=port,
                    reuse_port=False if hasattr(asyncio, "SO_REUSEPORT") else None,
                )
                self._update_connection_state("CONNECTING", "HEALTHY")
                self.status.listener_state = "LISTENING"
                self._ready_event.set()
                await self._broadcast_status_change()

                await self._stop_event.wait()
                break
            except (OSError, Exception) as exc:
                self._update_connection_state("ERROR", "DEGRADED", error=str(exc))
                self.status.listener_state = "ERROR"
                self._ready_event.set()
                print(f"RADAR_TCP_DISCONNECTED radar_id={asset_id} error={exc}")
                await self._broadcast_status_change()
                await asyncio.sleep(backoff)
                backoff = min(backoff * 1.5, 15.0)

    async def _handle_server_client(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        remote = writer.get_extra_info("peername")
        remote_str = f"{remote[0]}:{remote[1]}" if remote else "UNKNOWN"

        if self._active_writer and not self._active_writer.is_closing():
            try:
                self._active_writer.close()
            except Exception:
                pass

        self._active_writer = writer
        self._update_connection_state("CONNECTED", "HEALTHY")
        self.status.connected_at = datetime.now(timezone.utc).isoformat()
        self.status.last_seen_at = self.status.connected_at
        self.status.connection_count += 1
        self.status.remote_address = remote_str
        self.status.last_error = None
        self.status.connection_error = None

        print(f"RADAR_TCP_CONNECTED radar_id={self.config.asset_id} remote={remote_str}")
        await self._broadcast_status_change()
        await self._persist_db_status("CONNECTED", "HEALTHY")

        try:
            await self._read_stream(reader)
        finally:
            if self._active_writer is writer:
                self._active_writer = None
            self._update_connection_state("DISCONNECTED", "DEGRADED")
            self.status.listener_state = "LISTENING"
            self.status.disconnected_at = datetime.now(timezone.utc).isoformat()
            print(f"RADAR_TCP_DISCONNECTED radar_id={self.config.asset_id}")
            await self._broadcast_status_change()
            await self._persist_db_status("DISCONNECTED", "HEALTHY")

    async def _run_client_mode(self) -> None:
        """Connects outward to radar hardware/stream at configured IP:Port with auto-reconnect."""
        ip = self.config.ip_address
        port = self.config.tcp_port
        asset_id = self.config.asset_id
        attempt = 0

        while not self._stop_event.is_set():
            attempt += 1
            print(f"RADAR_TCP_CONNECT radar_id={asset_id} ip={ip} port={port} attempt={attempt}")
            self._update_connection_state("CONNECTING" if attempt == 1 else "RECONNECTING", "HEALTHY")
            if attempt > 1:
                self.status.reconnect_count += 1
                print(f"RADAR_TCP_RECONNECT radar_id={asset_id} attempt={attempt}")
            await self._broadcast_status_change()

            try:
                reader, writer = await asyncio.wait_for(
                    asyncio.open_connection(host=ip, port=port),
                    timeout=DEFAULT_CONNECT_TIMEOUT_SEC,
                )
                self._active_writer = writer
                self._ready_event.set()
                attempt = 0
                remote_str = f"{ip}:{port}"
                self._update_connection_state("CONNECTED", "HEALTHY")
                self.status.connected_at = datetime.now(timezone.utc).isoformat()
                self.status.last_seen_at = self.status.connected_at
                self.status.connection_count += 1
                self.status.remote_address = remote_str
                self.status.last_error = None
                self.status.connection_error = None

                print(f"RADAR_TCP_CONNECTED radar_id={asset_id} ip={ip} port={port}")
                await self._broadcast_status_change()
                await self._persist_db_status("CONNECTED", "HEALTHY")

                try:
                    await self._read_stream(reader)
                finally:
                    if self._active_writer is writer:
                        self._active_writer = None
                    try:
                        writer.close()
                        await writer.wait_closed()
                    except Exception:
                        pass
                    self._update_connection_state("DISCONNECTED", "DEGRADED")
                    self.status.disconnected_at = datetime.now(timezone.utc).isoformat()
                    print(f"RADAR_TCP_DISCONNECTED radar_id={asset_id}")
                    await self._broadcast_status_change()
                    await self._persist_db_status("DISCONNECTED", "HEALTHY")

            except asyncio.CancelledError:
                break
            except (OSError, asyncio.TimeoutError, Exception) as exc:
                self._ready_event.set()
                self._update_connection_state("RECONNECTING", "DEGRADED", error=str(exc))
                print(f"RADAR_TCP_DISCONNECTED radar_id={asset_id} error={exc}")
                await self._broadcast_status_change()

            if not self._stop_event.is_set():
                backoff = min(1.0 * (1.5 ** min(attempt, 6)), 15.0)
                try:
                    await asyncio.sleep(backoff)
                except asyncio.CancelledError:
                    break

    async def _read_stream(self, reader: asyncio.StreamReader) -> None:
        """Stream reader with persistent framing buffer and malformed packet protection."""
        framer = MessageFramer()
        while not self._stop_event.is_set():
            try:
                chunk = await asyncio.wait_for(reader.read(4096), timeout=30.0)
            except asyncio.TimeoutError:
                # Read timeout watchdog — check connection health
                continue
            except asyncio.CancelledError:
                break
            except Exception as exc:
                logger.warning(f"Radar read stream error {self.config.asset_id}: {exc}")
                break

            if not chunk:
                # EOF reached
                break

            print(f"RADAR_MESSAGE_RECEIVED radar_id={self.config.asset_id} bytes={len(chunk)}")
            messages = framer.feed(chunk)
            for msg in messages:
                self._process_message(msg)

    def _process_message(self, raw_line: str) -> None:
        """Parse raw JSON line, normalize coordinates, buffer to DB, and broadcast."""
        try:
            payload = json.loads(raw_line)
            if not isinstance(payload, dict):
                self.status.invalid_messages += 1
                self.status.parse_error_count += 1
                print(f"RADAR_MESSAGE_PARSE_ERROR radar_id={self.config.asset_id} error=not_a_dict")
                return
        except Exception as exc:
            self.status.invalid_messages += 1
            self.status.parse_error_count += 1
            print(f"RADAR_MESSAGE_PARSE_ERROR radar_id={self.config.asset_id} error={exc}")
            return

        now = time.time()
        now_iso = datetime.now(timezone.utc).isoformat()
        self.status.last_message_at = now_iso
        self.status.last_seen_at = now_iso
        self.status.total_messages += 1
        self.status.received_message_count += 1
        self.status.connection_status = "CONNECTED"
        self.status.client_state = "RECEIVING"

        # Update rate calculation (last 5s window)
        self._msg_times.append(now)
        cutoff = now - 5.0
        self._msg_times = [t for t in self._msg_times if t > cutoff]
        self.status.message_rate_hz = round(len(self._msg_times) / 5.0, 1)

        enriched_targets = self.normalizer.normalize(payload)
        self.status.target_count = len(enriched_targets)
        self.status.targets_received += len(enriched_targets)

        for enriched in enriched_targets:
            try:
                buffer_simulator_track(enriched)
            except Exception:
                pass

        asyncio.create_task(self._broadcast_targets(enriched_targets))

    async def _watchdog_loop(self) -> None:
        """Periodic watchdog for stale data detection and health monitoring."""
        while not self._stop_event.is_set():
            try:
                await asyncio.sleep(3.0)
                if self.status.connection_status == "CONNECTED" and self.status.last_message_at:
                    try:
                        last_dt = datetime.fromisoformat(self.status.last_message_at)
                        elapsed = (datetime.now(timezone.utc) - last_dt).total_seconds()
                        if elapsed > DEFAULT_STALE_TIMEOUT_SEC:
                            self.status.connection_status = "STALE"
                            self.status.health_status = "DEGRADED"
                            await self._broadcast_status_change()
                    except Exception:
                        pass
            except asyncio.CancelledError:
                break
            except Exception:
                pass

    def _update_connection_state(self, conn_status: str, health: str, error: Optional[str] = None) -> None:
        self.status.connection_status = conn_status
        self.status.health_status = health
        self.status.client_state = "CONNECTED" if conn_status == "CONNECTED" else "DISCONNECTED"
        if error:
            self.status.last_error = error
            self.status.connection_error = error

    async def _broadcast_status_change(self) -> None:
        evt = {
            "type": "radar_connection_status",
            "event": "radar_connection_status",
            "asset_id": self.config.asset_id,
            "asset_name": self.config.asset_name,
            "ip_address": self.config.ip_address,
            "tcp_port": self.config.tcp_port,
            "circle_range_km": self.config.circle_range_km,
            "connection_status": self.status.connection_status,
            "health_status": self.status.health_status,
            "last_seen_at": self.status.last_seen_at,
            "last_message_at": self.status.last_message_at,
            "message_rate_hz": self.status.message_rate_hz,
            "target_count": self.status.target_count,
            "reconnect_count": self.status.reconnect_count,
            "error": self.status.connection_error,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        await ws_manager.broadcast(evt)

        # Backward compatibility events
        if self.status.connection_status == "CONNECTED":
            await ws_manager.broadcast({
                "type": "radar_client_connected",
                "asset_id": self.config.asset_id,
                "asset_name": self.config.asset_name,
                "tcp_port": self.config.tcp_port,
                "timestamp": datetime.now(timezone.utc).isoformat(),
            })
        elif self.status.connection_status == "DISCONNECTED":
            await ws_manager.broadcast({
                "type": "radar_client_disconnected",
                "asset_id": self.config.asset_id,
                "asset_name": self.config.asset_name,
                "tcp_port": self.config.tcp_port,
                "timestamp": datetime.now(timezone.utc).isoformat(),
            })

    async def _broadcast_targets(self, targets: list[dict[str, Any]]) -> None:
        ws_event = {
            "type": "radar_update",
            "event": "radar_update",
            "asset_id": self.config.asset_id,
            "asset_name": self.config.asset_name,
            "ip_address": self.config.ip_address,
            "tcp_port": self.config.tcp_port,
            "circle_range_km": self.config.circle_range_km,
            "status": self.status.connection_status,
            "connection_status": self.status.connection_status,
            "health_status": self.status.health_status,
            "timestamp": self.status.last_message_at,
            "message_rate_hz": self.status.message_rate_hz,
            "target_count": len(targets),
            "targets": targets,
            "data": {
                self.config.asset_name: targets,
                self.config.asset_id: targets,
            },
        }
        await ws_manager.broadcast(ws_event)

    async def _persist_db_status(self, conn_status: str, health: str) -> None:
        """Asynchronously updates radar connection and health state in PostgreSQL."""
        try:
            async with AsyncSessionLocal() as session:
                aid = uuid.UUID(self.config.asset_id) if isinstance(self.config.asset_id, str) and len(self.config.asset_id) == 36 else None
                if aid:
                    await session.execute(
                        update(Asset)
                        .where(Asset.id == aid)
                        .values(
                            connection_status=conn_status,
                            health_status=health,
                            last_seen_at=datetime.now(timezone.utc),
                        )
                    )
                    await session.commit()
        except Exception:
            pass


# Backward compatibility alias
RadarListenerInstance = RadarConnectionInstance


class RadarTcpListenerManager:
    """
    Singleton Manager overseeing all dynamic Radar Asset TCP connections.
    """
    def __init__(self):
        self._connections: dict[str, RadarConnectionInstance] = {}
        self._asset_to_id: dict[str, str] = {}
        self._listeners: dict[Any, RadarConnectionInstance] = {}
        self._asset_to_port: dict[str, int] = {}
        self._lock = asyncio.Lock()
        self._running = False

    async def start(self) -> None:
        """FastAPI startup hook: loads active Radar assets from PostgreSQL and starts connections."""
        async with self._lock:
            if self._running:
                return
            self._running = True

        print("\n[RADAR TCP MANAGER] Loading active radar assets from PostgreSQL...")
        try:
            async with AsyncSessionLocal() as session:
                query = select(Asset).where(
                    func.upper(Asset.type) == "RADAR",
                    func.upper(Asset.status) == "ACTIVE",
                    Asset.tcp_port.isnot(None),
                )
                res = await session.execute(query)
                assets = res.scalars().all()

            for a in assets:
                cfg = self._asset_to_config(a)
                await self.start_connection(cfg)

        except Exception as e:
            print(f"[RADAR TCP MANAGER] Error initializing radar connections: {e}")

    async def stop(self) -> None:
        """FastAPI shutdown hook: cleanly closes all sockets and stops background tasks."""
        async with self._lock:
            self._running = False
            conns = list(self._connections.values())
            self._connections.clear()
            self._asset_to_id.clear()
            self._listeners.clear()

        for c in conns:
            await c.stop()
        print("[RADAR TCP MANAGER] All radar TCP connections stopped cleanly.")

    async def start_connection(self, asset: RadarAssetConfig | Asset | Any) -> None:
        """Start or replace TCP connection for a Radar Asset."""
        cfg = asset if isinstance(asset, RadarAssetConfig) else self._asset_to_config(asset)
        if not cfg.tcp_port:
            return

        aid = str(cfg.asset_id)
        async with self._lock:
            # Stop existing connection for this asset if present
            if aid in self._connections:
                old_conn = self._connections[aid]
                keys_to_remove = [k for k, v in self._listeners.items() if v is old_conn]
                for k in keys_to_remove:
                    self._listeners.pop(k, None)
                await old_conn.stop()

            inst = RadarConnectionInstance(cfg, self)
            self._connections[aid] = inst
            self._asset_to_id[aid] = aid
            self._listeners[cfg.tcp_port] = inst
            self._listeners[aid] = inst

        await inst.start()

    # Alias for backward compatibility
    start_listener = start_connection

    async def stop_connection(self, asset_id: str | uuid.UUID | int) -> None:
        """Stop TCP connection when asset is deactivated or deleted."""
        aid = str(asset_id)
        inst = None
        async with self._lock:
            if aid in self._connections:
                inst = self._connections.pop(aid, None)
                self._asset_to_id.pop(aid, None)
            elif aid in self._listeners:
                inst = self._listeners.pop(aid, None)
            elif isinstance(asset_id, int) and asset_id in self._listeners:
                inst = self._listeners.pop(asset_id, None)

            if inst:
                keys_to_remove = [k for k, v in self._listeners.items() if v is inst]
                for k in keys_to_remove:
                    self._listeners.pop(k, None)
                self._connections.pop(str(inst.config.asset_id), None)

        if inst:
            await inst.stop()

    # Alias for backward compatibility
    stop_listener = stop_connection

    async def restart_connection(self, asset: RadarAssetConfig | Asset | Any) -> None:
        """Restart connection when IP, port, or radar parameters change."""
        cfg = asset if isinstance(asset, RadarAssetConfig) else self._asset_to_config(asset)
        await self.stop_connection(cfg.asset_id)
        if str(cfg.status).upper() == "ACTIVE":
            await self.start_connection(cfg)

    # Alias for backward compatibility
    restart_listener = restart_connection

    def get_listener_status(self, asset_id: Any) -> Optional[RadarListenerStatus]:
        aid = str(asset_id)
        if aid in self._connections:
            return self._connections[aid].status
        for inst in self._connections.values():
            if str(inst.config.tcp_port) == aid or inst.config.asset_id == aid:
                return inst.status
        if asset_id in self._listeners:
            return self._listeners[asset_id].status
        for inst in self._listeners.values():
            if str(inst.config.tcp_port) == aid or inst.config.asset_id == aid:
                return inst.status
        return None

    def get_health(self) -> dict[str, Any]:
        """Aggregate health metrics across all configured radar assets."""
        all_insts = dict(self._connections)
        for k, v in self._listeners.items():
            if v.config.asset_id not in all_insts:
                all_insts[v.config.asset_id] = v

        radars_health: list[dict[str, Any]] = []
        for aid, inst in all_insts.items():
            radars_health.append(asdict(inst.status))

        active_count = sum(1 for r in radars_health if r["connection_status"] in ("CONNECTED", "RECEIVING"))
        primary = radars_health[0] if radars_health else None

        return {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "total_radars": len(radars_health),
            "connected_radars": active_count,
            "radar_tcp": "CONNECTED" if active_count > 0 else "DISCONNECTED",
            "connection": f"{primary['ip_address']}:{primary['tcp_port']}" if primary else "NONE",
            "last_packet": primary["last_message_at"] if primary else None,
            "messages_per_sec": primary["message_rate_hz"] if primary else 0.0,
            "targets": primary["target_count"] if primary else 0,
            "radars": radars_health,
        }

    @staticmethod
    def _asset_to_config(asset: Any) -> RadarAssetConfig:
        from geoalchemy2.shape import to_shape
        lat = 28.6139
        lon = 77.2090
        try:
            if hasattr(asset, "location") and asset.location is not None:
                pt = to_shape(asset.location)
                lat = float(pt.y)
                lon = float(pt.x)
            elif hasattr(asset, "latitude") and asset.latitude is not None:
                lat = float(asset.latitude)
                lon = float(asset.longitude)
        except Exception:
            pass

        circle_km = float(getattr(asset, "circle_range_km", 0.0) or 0.0)
        rng_m = float(getattr(asset, "range_m", 0.0) or 0.0)
        if circle_km <= 0 and rng_m > 0:
            circle_km = rng_m / 1000.0
        elif circle_km <= 0:
            circle_km = 50.0

        if rng_m <= 0:
            rng_m = circle_km * 1000.0

        ip_addr = str(getattr(asset, "ip_address", "127.0.0.1") or "127.0.0.1")

        return RadarAssetConfig(
            asset_id=str(asset.id),
            asset_name=str(asset.name or "Radar"),
            ip_address=ip_addr,
            tcp_port=int(asset.tcp_port) if getattr(asset, "tcp_port", None) is not None else 5001,
            latitude=lat,
            longitude=lon,
            circle_range_km=circle_km,
            range_m=rng_m,
            bearing_deg=float(getattr(asset, "bearing_deg", 0.0) or 0.0),
            fov_deg=float(getattr(asset, "fov_deg", 120.0) or 120.0),
            height_m=float(getattr(asset, "height_m", 10.0) or 10.0),
            status=str(getattr(asset, "status", "ACTIVE") or "ACTIVE"),
        )


# Global singleton instance
radar_tcp_manager = RadarTcpListenerManager()

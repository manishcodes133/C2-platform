"""
Radar TCP Ingestion Server
Async TCP server that receives real-time radar track data from hardware.

Architecture:
  RADAR DEVICE → TCP SOCKET → parse_buffer() → validate() → radar_queue → consumers

Features:
  - asyncio-native, non-blocking
  - Multiple simultaneous radar clients
  - Per-connection heartbeat watchdog (10s idle → disconnect)
  - Newline-delimited JSON framing
  - Structured JSON logging
  - Feeds fusion engine + WebSocket broadcaster
"""

from __future__ import annotations

import asyncio
import time
from datetime import datetime, timezone
from typing import Any

from app.core.websocket_manager import manager
from app.logging_config import logger
from app.radar.parser import parse_buffer
from app.radar.queue import enqueue_nowait, queue_stats
from app.services.fusion_service import fusion_engine

# ── Configuration ─────────────────────────────────────────────────────────────
RADAR_TCP_HOST = "0.0.0.0"
RADAR_TCP_PORT = 5100  # dedicated radar port (separate from generic TCP on 5000)
HEARTBEAT_TIMEOUT = 10.0  # seconds — disconnect if no data
MAX_LINE_BYTES = 65_536  # 64 KB max per line
MAX_CONNECTIONS = 32

# ── Connection registry ───────────────────────────────────────────────────────
_connections: dict[str, "_RadarConnection"] = {}
_server: asyncio.base_events.Server | None = None

# ── Stats ─────────────────────────────────────────────────────────────────────
_stats = {
    "total_connections": 0,
    "active_connections": 0,
    "messages_received": 0,
    "messages_rejected": 0,
    "messages_enqueued": 0,
    "messages_dropped": 0,
    "started_at": None,
}


# ── Per-connection handler ────────────────────────────────────────────────────


class _RadarConnection:
    """Manages one persistent radar client connection."""

    __slots__ = (
        "conn_id",
        "reader",
        "writer",
        "peer",
        "connected_at",
        "last_rx",
        "rx_count",
        "reject_count",
    )

    def __init__(
        self,
        conn_id: str,
        reader: asyncio.StreamReader,
        writer: asyncio.StreamWriter,
        peer: str,
    ):
        self.conn_id = conn_id
        self.reader = reader
        self.writer = writer
        self.peer = peer
        self.connected_at = time.monotonic()
        self.last_rx = time.monotonic()
        self.rx_count = 0
        self.reject_count = 0

    def touch(self) -> None:
        self.last_rx = time.monotonic()

    def idle_seconds(self) -> float:
        return time.monotonic() - self.last_rx

    def to_dict(self) -> dict[str, Any]:
        return {
            "conn_id": self.conn_id,
            "peer": self.peer,
            "uptime_s": round(time.monotonic() - self.connected_at, 1),
            "idle_s": round(self.idle_seconds(), 1),
            "rx_count": self.rx_count,
            "reject_count": self.reject_count,
        }


async def _handle_client(
    reader: asyncio.StreamReader,
    writer: asyncio.StreamWriter,
) -> None:
    """asyncio stream callback — one coroutine per connected radar client."""
    peer_info = writer.get_extra_info("peername")
    peer = f"{peer_info[0]}:{peer_info[1]}" if peer_info else "unknown"
    source_port = peer_info[1] if peer_info and len(peer_info) > 1 else None
    conn_id = f"{peer}@{int(time.monotonic() * 1000) % 1_000_000}"

    if len(_connections) >= MAX_CONNECTIONS:
        logger.warning(
            "radar_tcp_server",
            extra={
                "event": "connection_rejected",
                "reason": "max_connections_reached",
                "peer": peer,
                "max": MAX_CONNECTIONS,
            },
        )
        writer.close()
        return

    conn = _RadarConnection(conn_id, reader, writer, peer)
    _connections[conn_id] = conn
    _stats["total_connections"] += 1
    _stats["active_connections"] = len(_connections)

    logger.info(
        "radar_tcp_server",
        extra={
            "event": "client_connected",
            "conn_id": conn_id,
            "peer": peer,
            "active": len(_connections),
        },
    )

    buf = ""
    try:
        while True:
            # Read with heartbeat timeout
            try:
                chunk = await asyncio.wait_for(
                    reader.read(4096),
                    timeout=HEARTBEAT_TIMEOUT,
                )
            except asyncio.TimeoutError:
                logger.warning(
                    "radar_tcp_server",
                    extra={
                        "event": "heartbeat_timeout",
                        "conn_id": conn_id,
                        "peer": peer,
                        "idle_s": conn.idle_seconds(),
                    },
                )
                break

            if not chunk:
                # Clean EOF — client disconnected
                break

            conn.touch()
            text = chunk.decode("utf-8", errors="replace")

            # Guard against oversized lines
            if len(buf) + len(text) > MAX_LINE_BYTES * 4:
                logger.warning(
                    "radar_tcp_server",
                    extra={
                        "event": "buffer_overflow",
                        "conn_id": conn_id,
                        "peer": peer,
                        "buf_len": len(buf),
                    },
                )
                buf = ""  # reset — discard garbage
                continue

            buf += text
            results, buf = parse_buffer(buf, source_addr=peer)

            for result in results:
                _stats["messages_received"] += 1
                conn.rx_count += 1

                if not result.ok:
                    _stats["messages_rejected"] += 1
                    conn.reject_count += 1
                    logger.warning(
                        "radar_tcp_server",
                        extra={
                            "event": "invalid_packet",
                            "conn_id": conn_id,
                            "peer": peer,
                            "error": result.error,
                            "raw": result.raw_line[:120],
                        },
                    )
                    continue

                data = result.data

                # 🔥 TAG SOURCE AS LIVE (for mode isolation)
                data["source"] = "live"
                data["source_addr"] = peer
                data["source_port"] = source_port

                logger.debug(
                    "radar_tcp_server",
                    extra={
                        "event": "packet_parsed",
                        "conn_id": conn_id,
                        "track_id": data.get("track_id"),
                        "lat": data.get("lat"),
                        "lon": data.get("lon"),
                        "speed": data.get("speed"),
                        "timestamp": data.get("timestamp"),
                    },
                )

                # ── Enqueue for consumers ─────────────────────────────────
                queued = enqueue_nowait(data)
                if queued:
                    _stats["messages_enqueued"] += 1
                else:
                    _stats["messages_dropped"] += 1
                    logger.warning(
                        "radar_tcp_server",
                        extra={
                            "event": "queue_full_drop",
                            "track_id": data.get("track_id"),
                        },
                    )

                # ── Feed fusion engine directly ───────────────────────────
                asyncio.create_task(_feed_fusion(data))

                # ── Broadcast to WebSocket clients ────────────────────────
                asyncio.create_task(_broadcast(data))

    except (ConnectionResetError, BrokenPipeError, OSError) as exc:
        logger.warning(
            "radar_tcp_server",
            extra={
                "event": "connection_error",
                "conn_id": conn_id,
                "peer": peer,
                "error": str(exc),
            },
        )
    except Exception as exc:
        logger.error(
            "radar_tcp_server",
            extra={
                "event": "unexpected_error",
                "conn_id": conn_id,
                "peer": peer,
                "error": str(exc),
            },
        )
    finally:
        _connections.pop(conn_id, None)
        _stats["active_connections"] = len(_connections)
        try:
            writer.close()
            await writer.wait_closed()
        except Exception:
            pass
        logger.info(
            "radar_tcp_server",
            extra={
                "event": "client_disconnected",
                "conn_id": conn_id,
                "peer": peer,
                "rx_count": conn.rx_count,
                "reject_count": conn.reject_count,
                "uptime_s": round(time.monotonic() - conn.connected_at, 1),
            },
        )


async def _feed_fusion(data: dict[str, Any]) -> None:
    """Push parsed radar track into the fusion engine."""
    try:
        # Map radar packet fields to fusion engine expected shape
        det = {
            "id": data["track_id"],
            "lat": data["lat"],
            "lon": data["lon"],
            "altitude": data.get("altitude") or 0.0,
            "speed": data.get("speed") or 0.0,
            "heading": data.get("heading") or 0.0,
            "confidence": _signal_to_confidence(data.get("signal_strength")),
            "drone_type": data.get("drone_type", "UNKNOWN"),
            "status": data.get("status", "TRACKED"),
            "timestamp": data.get("timestamp"),
        }
        await fusion_engine.ingest_radar(det)
    except Exception as exc:
        logger.error(
            "radar_tcp_server", extra={"event": "fusion_feed_error", "error": str(exc)}
        )


async def _broadcast(data: dict[str, Any]) -> None:
    """Broadcast parsed radar track to all WebSocket clients."""
    try:
        await manager.broadcast(
            {
                "type": "radar_detection",
                "id": data["track_id"],
                "lat": data["lat"],
                "lon": data["lon"],
                "altitude": data.get("altitude"),
                "speed": data.get("speed"),
                "heading": data.get("heading"),
                "confidence": _signal_to_confidence(data.get("signal_strength")),
                "threat": data.get("drone_type", "UNKNOWN"),
                "status": data.get("status", "TRACKED"),
                "timestamp": data.get("timestamp"),
                "source": "radar_tcp",
            }
        )
    except Exception as exc:
        logger.error(
            "radar_tcp_server", extra={"event": "broadcast_error", "error": str(exc)}
        )


def _signal_to_confidence(signal_dbm: float | None) -> float:
    """Convert signal strength dBm → confidence 0-1."""
    if signal_dbm is None:
        return 0.7
    # -40 dBm → 0.99, -100 dBm → 0.30
    return round(max(0.10, min(0.99, (signal_dbm + 100) / 70)), 3)


# ── Server lifecycle ──────────────────────────────────────────────────────────


async def start_radar_tcp_server() -> None:
    from app.licensing.runtime import require_capabilities
    await require_capabilities('radar','mode')

    """Start the async radar TCP server. Call from FastAPI startup."""
    global _server
    _stats["started_at"] = datetime.now(timezone.utc).isoformat()

    _server = await asyncio.start_server(
        _handle_client,
        host=RADAR_TCP_HOST,
        port=RADAR_TCP_PORT,
        limit=MAX_LINE_BYTES,
        reuse_address=True,
    )
    logger.info(
        "radar_tcp_server",
        extra={
            "event": "server_started",
            "host": RADAR_TCP_HOST,
            "port": RADAR_TCP_PORT,
        },
    )


async def stop_radar_tcp_server() -> None:
    """Graceful shutdown."""
    global _server
    if _server:
        _server.close()
        await _server.wait_closed()
        _server = None
    logger.info("radar_tcp_server", extra={"event": "server_stopped"})


def get_server_health() -> dict[str, Any]:
    """Health snapshot for REST endpoint."""
    return {
        "running": _server is not None,
        "host": RADAR_TCP_HOST,
        "port": RADAR_TCP_PORT,
        "active_connections": _stats["active_connections"],
        "total_connections": _stats["total_connections"],
        "messages_received": _stats["messages_received"],
        "messages_rejected": _stats["messages_rejected"],
        "messages_enqueued": _stats["messages_enqueued"],
        "messages_dropped": _stats["messages_dropped"],
        "started_at": _stats["started_at"],
        "connections": [c.to_dict() for c in _connections.values()],
        "queue": queue_stats(),
    }

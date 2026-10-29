"""
DF TCP Forwarder & Stream Server
================================
Supports dual-mode TCP streaming for Direction Finder (DF) data:
1. TCP Server (Inbound Clients):
   Listens on 0.0.0.0:9300 (or configured TCP_LISTENER_PORT).
   Allows tools like Hercules (in TCP Client mode) or remote devices/simulators on the network
   to connect and receive live newline-delimited JSON streams for all enabled DF sensors.
2. TCP Client (Outbound Sender):
   Pushes live DF packets outbound to remote TCP servers (e.g. Jammer listening on an external IP:port).
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
import json
import logging
import socket
from typing import Any
import uuid

logger = logging.getLogger(__name__)

DEFAULT_SERVER_HOST = "0.0.0.0"
DEFAULT_SERVER_PORT = 9300

DF_KEY_ORDER = [
    "schema_version",
    "source",
    "country",
    "station_id",
    "target_id",
    "profile_id",
    "target_type",
    "category",
    "sequence",
    "timestamp",
    "frequency_hz",
    "min_hz",
    "max_hz",
    "bandwidth_hz",
    "modulation",
    "azimuth_deg",
    "rssi_dbm",
    "snr_db",
    "bearing_stddev_deg",
    "detected",
    "action",
]

DF_WHITELIST = {
    "schema_version",
    "source",
    "country",
    "station_id",
    "target_id",
    "profile_id",
    "target_type",
    "category",
    "sequence",
    "timestamp",
    "frequency_hz",
    "min_hz",
    "max_hz",
    "bandwidth_hz",
    "modulation",
    "azimuth_deg",
    "rssi_dbm",
    "snr_db",
    "bearing_stddev_deg",
    "detected",
    "action",
}


def sanitize_df_packet(packet: dict[str, Any]) -> dict[str, Any]:
    """Ensure the packet contains only fields as received from the DF, stripping C2 pipeline metadata."""
    out = dict(packet)
    if "raw" in out and isinstance(out["raw"], dict):
        out = dict(out["raw"])
    elif "raw_df_payload" in out and isinstance(out["raw_df_payload"], dict):
        out = dict(out["raw_df_payload"])

    if "station_id" not in out and "system_id" in out:
        out["station_id"] = out.pop("system_id")
    if "frequency_hz" not in out and "freq" in out:
        val = out.pop("freq")
        if val is not None:
            out["frequency_hz"] = float(val) * 1e6
    if "bandwidth_hz" not in out and "bw" in out:
        val = out.pop("bw")
        if val is not None:
            out["bandwidth_hz"] = float(val) * 1e3
    if "azimuth_deg" not in out:
        for k in ("DOA", "doa", "doa_deg", "doa_azimuth_deg"):
            if k in out:
                val = out.pop(k)
                if val is not None:
                    out["azimuth_deg"] = float(val)
                break
    if "rssi_dbm" not in out:
        for k in ("power", "power_dbm"):
            if k in out:
                val = out.pop(k)
                if val is not None:
                    out["rssi_dbm"] = float(val)
                break
    if "snr_db" not in out and "snr" in out:
        val = out.pop("snr")
        if val is not None:
            out["snr_db"] = float(val)
    if "bearing_stddev_deg" not in out and "doa_std" in out:
        val = out.pop("doa_std")
        if val is not None:
            out["bearing_stddev_deg"] = float(val)
        else:
            out["bearing_stddev_deg"] = 0.0
    if "detected" not in out:
        out["detected"] = True

    # Strip internal C2 pipeline fields that the DF does not produce
    for key in (
        "id",
        "system_id",
        "network_node_id",
        "lat",
        "latitude",
        "lon",
        "longitude",
        "DOA",
        "doa",
        "power",
        "freq",
        "bw",
        "snr",
        "status",
        "duration",
        "doa_avg",
        "doa_std",
        "peak",
        "isStale",
        "packet_time",
        "raw_doa",
        "calibrated_doa",
        "calibration_applied",
        "calibration_version",
        "calibration_status",
        "quality_score",
        "measurement_quality",
        "quality_reasons",
        "quality_version",
        "quality_factors",
        "quality",
        "raw",
        "raw_df_payload",
        "msg_id",
        "sender_id",
        "source_name",
        "source_type",
        "event_type",
    ):
        out.pop(key, None)

    filtered = {k: v for k, v in out.items() if k in DF_WHITELIST and v is not None}
    ordered = {k: filtered[k] for k in DF_KEY_ORDER if k in filtered}
    for k, v in filtered.items():
        if k not in ordered:
            ordered[k] = v

    return ordered


class DFTcpForwarder:
    def __init__(self) -> None:
        self.server_host = DEFAULT_SERVER_HOST
        self.server_port = DEFAULT_SERVER_PORT
        self._server: asyncio.base_events.Server | None = None
        self._clients: dict[str, asyncio.Queue[bytes]] = {}
        self._targets: dict[str, dict[str, Any]] = {}
        self._last_raw_packets: dict[str, dict[str, Any]] = {}
        self._total_connections = 0
        self._total_stream_packets = 0
        self._server_starting = False

    def record_raw_packet(self, target_id: str, raw_packet: dict[str, Any]) -> None:
        """Cache the pristine raw DF packet received directly from the DF."""
        if isinstance(raw_packet, dict):
            raw_copy = dict(raw_packet)
            if target_id:
                self._last_raw_packets[str(target_id).strip()] = raw_copy
            station_id = raw_copy.get("station_id") or raw_copy.get("system_id")
            if station_id:
                self._last_raw_packets[str(station_id).strip()] = raw_copy
            self._last_raw_packets["__latest__"] = raw_copy

    def is_enabled(self, system_id: str) -> bool:
        tgt = self._targets.get(str(system_id))
        return bool(tgt and tgt.get("enabled"))

    async def start_server(self, host: str | None = None, port: int | None = None) -> None:
        """Start the background TCP Stream Server so Hercules or other devices can connect as clients."""
        if self._server is not None or self._server_starting:
            return

        self._server_starting = True
        self.server_host = host or DEFAULT_SERVER_HOST
        self.server_port = int(port or DEFAULT_SERVER_PORT)

        try:
            self._server = await asyncio.start_server(
                self._handle_client,
                self.server_host,
                self.server_port,
            )
            logger.info(
                "[DF TCP FORWARDER] Stream server listening on %s:%d. Ready for Hercules / external clients.",
                self.server_host,
                self.server_port,
            )
        except Exception as exc:
            logger.warning(
                "[DF TCP FORWARDER] Could not bind stream server to %s:%d: %s",
                self.server_host,
                self.server_port,
                exc,
            )
            self._server = None
        finally:
            self._server_starting = False

    async def stop_server(self) -> None:
        if self._server is None:
            return
        server = self._server
        self._server = None
        server.close()
        for queue in list(self._clients.values()):
            while not queue.empty():
                queue.get_nowait()
            queue.put_nowait(b"")
        try:
            await server.wait_closed()
        except Exception:
            pass
        self._clients.clear()
        logger.info("[DF TCP FORWARDER] Stream server stopped.")

    async def _handle_client(
        self,
        reader: asyncio.StreamReader,
        writer: asyncio.StreamWriter,
    ) -> None:
        peer = writer.get_extra_info("peername")
        conn_id = f"{peer[0]}:{peer[1]}" if peer else f"client-{self._total_connections}"
        queue: asyncio.Queue[bytes] = asyncio.Queue(maxsize=1000)
        self._clients[conn_id] = queue
        self._total_connections += 1
        logger.info("[DF TCP FORWARDER] [+] Client connected: %s (Total clients: %d)", conn_id, len(self._clients))

        closed = asyncio.create_task(reader.read())
        try:
            while self._server is not None:
                next_line = asyncio.create_task(queue.get())
                done, _ = await asyncio.wait(
                    {next_line, closed},
                    return_when=asyncio.FIRST_COMPLETED,
                )
                if closed in done:
                    next_line.cancel()
                    break
                line = next_line.result()
                if not line:
                    break
                writer.write(line)
                await writer.drain()
        except (ConnectionError, OSError) as exc:
            logger.info("[DF TCP FORWARDER] Client %s dropped: %s", conn_id, exc)
        finally:
            closed.cancel()
            self._clients.pop(conn_id, None)
            writer.close()
            try:
                await writer.wait_closed()
            except Exception:
                pass
            logger.info("[DF TCP FORWARDER] [-] Client disconnected: %s", conn_id)

    def get_status(self) -> dict[str, Any]:
        self._ensure_server_started_background()
        return {
            "targets": self._targets,
            "default_host": self.server_host,
            "default_port": self.server_port,
            "server_running": self._server is not None,
            "connected_clients": list(self._clients.keys()),
            "connected_clients_count": len(self._clients),
            "total_connections": self._total_connections,
            "total_stream_packets": self._total_stream_packets,
        }

    def _ensure_server_started_background(self) -> None:
        if self._server is None and not self._server_starting:
            try:
                loop = asyncio.get_running_loop()
                loop.create_task(self.start_server(self.server_host, self.server_port))
            except RuntimeError:
                pass

    def set_forwarding(
        self,
        system_id: str,
        enabled: bool,
        target_id: str,
        host: str | None = None,
        port: int | None = None,
    ) -> dict[str, Any]:
        """Enable/disable forwarding for a system, filtered by target_id."""
        self._ensure_server_started_background()
        target_host = (host or self.server_host).strip()
        target_port = int(port or self.server_port)

        current = self._targets.get(str(system_id), {
            "system_id": str(system_id),
            "packets_sent": 0,
            "last_sent_at": None,
            "last_error": None,
        })
        current["system_id"] = str(system_id)
        current["enabled"] = bool(enabled)
        current["host"] = target_host
        current["port"] = target_port
        current["target_id"] = str(target_id).strip()
        self._targets[str(system_id)] = current

        logger.info(
            "[DF TCP FORWARDER] System '%s' forwarding set to %s "
            "(Target: %s:%d, target_id=%s)",
            system_id,
            enabled,
            target_host,
            target_port,
            current["target_id"],
        )
        return current

    @staticmethod
    def should_forward(reading: dict[str, Any], configured_target_id: str | None) -> bool:
        """Return True only when the reading matches the configured target ID."""
        if not configured_target_id:
            return False
        reading_target_id = reading.get("target_id")
        return (
            reading_target_id is not None
            and str(reading_target_id).strip() == str(configured_target_id).strip()
        )

    def forward_reading(self, reading: dict[str, Any]) -> None:
        """Called whenever a DF reading arrives from the pipeline."""
        sys_id = str(reading.get("system_id") or reading.get("network_node_id") or "")
        if not sys_id:
            return

        cfg = self._targets.get(sys_id)
        if not cfg or not cfg.get("enabled"):
            return

        if not self.should_forward(reading, cfg.get("target_id")):
            logger.debug(
                "[DF TCP FORWARDER] Skipping reading for system '%s': "
                "target_id=%r does not match configured target_id=%r",
                sys_id,
                reading.get("target_id"),
                cfg.get("target_id"),
            )
            return

        try:
            loop = asyncio.get_running_loop()
            loop.create_task(self._broadcast_and_forward(cfg, reading))
        except RuntimeError:
            pass

    async def _broadcast_and_forward(
        self,
        cfg: dict[str, Any],
        reading: dict[str, Any],
        force: bool = False,
        prepared_payload: dict[str, Any] | None = None,
    ) -> bool:
        self._ensure_server_started_background()

        # 1. Filter by configured target ID.
        configured_target_id = cfg.get("target_id")
        reading_target_id = (
            reading.get("target_id")
            or (reading.get("raw", {}).get("target_id") if isinstance(reading.get("raw"), dict) else None)
        )

        if not force and (
            configured_target_id is None
            or reading_target_id is None
            or str(reading_target_id).strip() != str(configured_target_id).strip()
        ):
            logger.debug(
                "[DF TCP FORWARDER] Dropping reading: target_id=%r, configured=%r",
                reading_target_id,
                configured_target_id,
            )
            return False

        # 2. Use the caller-prepared payload as-is (e.g. Jammer start/stop with action flag),
        #    otherwise prefer the cached pristine raw packet from DF, falling back to reading.
        if prepared_payload is not None:
            payload = prepared_payload
        else:
            target_id_key = str(reading_target_id or "").strip()
            raw_cached = self._last_raw_packets.get(target_id_key) if target_id_key else None
            if not raw_cached:
                sys_key = str(cfg.get("system_id") or "").strip()
                raw_cached = self._last_raw_packets.get(sys_key)

            candidate = raw_cached or reading.get("raw") or reading.get("raw_df_payload") or reading
            payload = sanitize_df_packet(candidate)

        line = (json.dumps(payload, separators=(",", ":")) + "\n").encode("utf-8")
        sent_any = False
        remote_error = None

        # 3. Broadcast to connected TCP clients (e.g. Hercules / TCP Jammer).
        for conn_id, queue in list(self._clients.items()):
            try:
                queue.put_nowait(line)
                sent_any = True
            except asyncio.QueueFull:
                logger.warning(
                    "[DF TCP FORWARDER] Queue full for client %s; packet dropped",
                    conn_id,
                )
            except Exception:
                logger.exception(
                    "[DF TCP FORWARDER] Failed queueing packet for client %s",
                    conn_id,
                )

        # 4. Forward to the configured remote TCP destination.
        target_host = cfg.get("host")
        target_port = int(cfg.get("port") or self.server_port)

        local_hosts = {
            "127.0.0.1",
            "0.0.0.0",
            "localhost",
            self.server_host,
        }

        is_local_stream_port = (
            target_host in local_hosts and target_port == self.server_port
        )

        if target_host and not is_local_stream_port:
            def _outbound_send() -> None:
                with socket.create_connection(
                    (target_host, target_port),
                    timeout=2.0,
                ) as sock:
                    sock.sendall(line)

            try:
                await asyncio.to_thread(_outbound_send)
                sent_any = True
            except (OSError, TimeoutError) as exc:
                remote_error = str(exc)
                logger.error(
                    "[DF TCP FORWARDER] Failed sending target_id=%s to %s:%s: %s",
                    reading_target_id,
                    target_host,
                    target_port,
                    exc,
                )
            except Exception as exc:
                remote_error = str(exc)
                logger.exception(
                    "[DF TCP FORWARDER] Unexpected outbound error for %s:%s",
                    target_host,
                    target_port,
                )

        # 5. Update statistics and preserve outbound errors.
        if sent_any:
            cfg["packets_sent"] = cfg.get("packets_sent", 0) + 1
            cfg["last_sent_at"] = datetime.now(timezone.utc).isoformat()
            self._total_stream_packets += 1

        if remote_error:
            cfg["last_error"] = remote_error
        elif sent_any:
            cfg["last_error"] = None

        if sent_any:
            logger.info(
                "[DF TCP FORWARDER] Dispatched packet #%d for system=%s "
                "target_id=%s azimuth=%s clients=%d",
                cfg.get("packets_sent", 0),
                cfg["system_id"],
                reading_target_id,
                payload.get("azimuth_deg"),
                len(self._clients),
            )

        return sent_any

    async def send_immediate(
        self,
        system_id: str,
        reading: dict[str, Any],
        host: str | None = None,
        port: int | None = None,
    ) -> bool:
        sys_id = str(system_id)
        cfg = self._targets.get(sys_id)
        target_id_key = str(reading.get("target_id") or "").strip()
        if not cfg:
            cfg = {
                "system_id": sys_id,
                "enabled": False,
                "host": host or self.server_host,
                "port": int(port or self.server_port),
                "target_id": target_id_key,
                "packets_sent": 0,
            }
            self._targets[sys_id] = cfg
        else:
            # Ensure continuous forwarding is turned off so only 1 packet is sent per click
            cfg["enabled"] = False
            if target_id_key:
                cfg["target_id"] = target_id_key
            if host:
                cfg["host"] = host
            if port:
                cfg["port"] = int(port)

        action = reading.get("action")

        if action is False:
            # Stop Jammer: send ONLY the action flag, nothing else.
            prepared = {"action": False}
        else:
            # Start Jammer: send the authentic DF data plus action: true.
            raw_cached = self._last_raw_packets.get(target_id_key) if target_id_key else None
            if not raw_cached:
                raw_cached = self._last_raw_packets.get(sys_id)

            candidate = raw_cached or reading.get("raw") or reading.get("raw_df_payload") or reading
            prepared = sanitize_df_packet(candidate)
            prepared["action"] = True if action is None else action

        return await self._broadcast_and_forward(
            cfg, reading, force=True, prepared_payload=prepared
        )


df_tcp_forwarder = DFTcpForwarder()

# """
# DF TCP Forwarder & Stream Server
# ================================
# Supports dual-mode TCP streaming for Direction Finder (DF) data:
# 1. TCP Server (Inbound Clients):
#    Listens on 0.0.0.0:9300 (or configured TCP_LISTENER_PORT).
#    Allows tools like Hercules (in TCP Client mode) or remote devices/simulators on the network
#    to connect and receive live newline-delimited JSON streams for all enabled DF sensors.
# 2. TCP Client (Outbound Sender):
#    Pushes live DF packets outbound to remote TCP servers (e.g. Jammer listening on an external IP:port).
# """

# from __future__ import annotations

# import asyncio
# from datetime import datetime, timezone
# import json
# import logging
# import socket
# from typing import Any
# import uuid

# logger = logging.getLogger(__name__)

# DEFAULT_SERVER_HOST = "0.0.0.0"
# DEFAULT_SERVER_PORT = 9300


# class DFTcpForwarder:
#     def __init__(self) -> None:
#         self.server_host = DEFAULT_SERVER_HOST
#         self.server_port = DEFAULT_SERVER_PORT
#         self._server: asyncio.base_events.Server | None = None
#         self._clients: dict[str, asyncio.Queue[bytes]] = {}
#         self._targets: dict[str, dict[str, Any]] = {}
#         self._total_connections = 0
#         self._total_stream_packets = 0
#         self._server_starting = False

#     def is_enabled(self, system_id: str) -> bool:
#         tgt = self._targets.get(str(system_id))
#         return bool(tgt and tgt.get("enabled"))

#     async def start_server(self, host: str | None = None, port: int | None = None) -> None:
#         """Start the background TCP Stream Server so Hercules or other devices can connect as clients."""
#         if self._server is not None or self._server_starting:
#             return

#         self._server_starting = True
#         self.server_host = host or DEFAULT_SERVER_HOST
#         self.server_port = int(port or DEFAULT_SERVER_PORT)

#         try:
#             self._server = await asyncio.start_server(
#                 self._handle_client,
#                 self.server_host,
#                 self.server_port,
#             )
#             logger.info(
#                 "[DF TCP FORWARDER] Stream server listening on %s:%d. Ready for Hercules / external clients.",
#                 self.server_host,
#                 self.server_port,
#             )
#             print(f"🚀 [DF TCP FORWARDER] Stream server listening on {self.server_host}:{self.server_port}")
#         except Exception as exc:
#             logger.warning(
#                 "[DF TCP FORWARDER] Could not bind stream server to %s:%d: %s",
#                 self.server_host,
#                 self.server_port,
#                 exc,
#             )
#             self._server = None
#         finally:
#             self._server_starting = False

#     async def stop_server(self) -> None:
#         if self._server is None:
#             return
#         server = self._server
#         self._server = None
#         server.close()
#         for queue in list(self._clients.values()):
#             while not queue.empty():
#                 queue.get_nowait()
#             queue.put_nowait(b"")
#         try:
#             await server.wait_closed()
#         except Exception:
#             pass
#         self._clients.clear()
#         logger.info("[DF TCP FORWARDER] Stream server stopped.")

#     async def _handle_client(
#         self,
#         reader: asyncio.StreamReader,
#         writer: asyncio.StreamWriter,
#     ) -> None:
#         peer = writer.get_extra_info("peername")
#         conn_id = f"{peer[0]}:{peer[1]}" if peer else f"client-{self._total_connections}"
#         queue: asyncio.Queue[bytes] = asyncio.Queue(maxsize=1000)
#         self._clients[conn_id] = queue
#         self._total_connections += 1
#         logger.info("[DF TCP FORWARDER] [+] Client connected: %s (Total clients: %d)", conn_id, len(self._clients))
#         print(f"🔥 [DF TCP FORWARDER] Client connected: {conn_id}")

#         closed = asyncio.create_task(reader.read())
#         try:
#             while self._server is not None:
#                 next_line = asyncio.create_task(queue.get())
#                 done, _ = await asyncio.wait(
#                     {next_line, closed},
#                     return_when=asyncio.FIRST_COMPLETED,
#                 )
#                 if closed in done:
#                     next_line.cancel()
#                     break
#                 line = next_line.result()
#                 if not line:
#                     break
#                 writer.write(line)
#                 await writer.drain()
#         except (ConnectionError, OSError) as exc:
#             logger.info("[DF TCP FORWARDER] Client %s dropped: %s", conn_id, exc)
#         finally:
#             closed.cancel()
#             self._clients.pop(conn_id, None)
#             writer.close()
#             try:
#                 await writer.wait_closed()
#             except Exception:
#                 pass
#             logger.info("[DF TCP FORWARDER] [-] Client disconnected: %s", conn_id)

#     def get_status(self) -> dict[str, Any]:
#         self._ensure_server_started_background()
#         return {
#             "targets": self._targets,
#             "default_host": self.server_host,
#             "default_port": self.server_port,
#             "server_running": self._server is not None,
#             "connected_clients": list(self._clients.keys()),
#             "connected_clients_count": len(self._clients),
#             "total_connections": self._total_connections,
#             "total_stream_packets": self._total_stream_packets,
#         }

#     def _ensure_server_started_background(self) -> None:
#         if self._server is None and not self._server_starting:
#             try:
#                 loop = asyncio.get_running_loop()
#                 loop.create_task(self.start_server(self.server_host, self.server_port))
#             except RuntimeError:
#                 pass

#     def set_forwarding(
#         self,
#         system_id: str,
#         enabled: bool,
#         host: str | None = None,
#         port: int | None = None,
#         target_id: str,
#     ) -> dict[str, Any]:
#         self._ensure_server_started_background()
#         target_host = (host or self.server_host).strip()
#         target_port = int(port or self.server_port)

#         current = self._targets.get(str(system_id), {
#             "system_id": str(system_id),
#             "packets_sent": 0,
#             "last_sent_at": None,
#             "last_error": None,
#         })
#         current["system_id"] = str(system_id)
#         current["enabled"] = enabled
#         current["host"] = target_host
#         current["port"] = target_port
#         self._targets[str(system_id)] = current

#         logger.info(
#             "[DF TCP FORWARDER] System '%s' forwarding set to %s (Target: %s:%d)",
#             system_id,
#             enabled,
#             target_host,
#             target_port,
#         )
#         return current

#     def should_forward(message: str, configured_target_id: str) -> bool:
#         try:
#             reading = json.loads(message)
#         except json.JSONDecodeError:
#             return False

#         return reading.get("target_id") == configured_target_id

#     def forward_reading(self, reading: dict[str, Any]) -> None:
#         """Called whenever a DF reading arrives from the pipeline."""
#         sys_id = str(reading.get("system_id") or reading.get("network_node_id") or "")
#         if not sys_id:
#             return

#         cfg = self._targets.get(sys_id)
#         if not cfg or not cfg.get("enabled"):
#             return

#         try:
#             loop = asyncio.get_running_loop()
#             loop.create_task(self._broadcast_and_forward(cfg, reading))
#         except RuntimeError:
#             pass

#     async def _broadcast_and_forward(self, cfg: dict[str, Any], reading: dict[str, Any]) -> bool:
#         self._ensure_server_started_background()

#         # Build clean JSON packet
#         payload = {
#             "msg_id": str(uuid.uuid4()),
#             "sender_id": cfg["system_id"],
#             "source_name": f"DF_{cfg['system_id']}",
#             "source_type": "DIRECTION_FINDER",
#             "event_type": "df",
#             "freq": reading.get("freq") or reading.get("frequency_mhz"),
#             "power": reading.get("power") or reading.get("power_dbm"),
#             "doa": reading.get("doa") or reading.get("DOA"),
#             "snr": reading.get("snr") or reading.get("snr_db"),
#             "bw": reading.get("bw") or reading.get("bandwidth_khz"),
#             "status": reading.get("status") or "UPDATE",
#             "latitude": reading.get("lat") or reading.get("latitude"),
#             "longitude": reading.get("lon") or reading.get("longitude"),
#             "duration": reading.get("duration"),
#             "doa_avg": reading.get("doa_avg"),
#             "doa_std": reading.get("doa_std"),
#             "peak": reading.get("peak"),
#             "timestamp": reading.get("timestamp") or datetime.now(timezone.utc).isoformat(),
#         }

#         line = (json.dumps(payload, separators=(",", ":")) + "\n").encode("utf-8")
#         sent_any = False

#         # 1. Broadcast to any connected TCP clients (e.g. Hercules, Jammer simulator, or remote PC)
#         if self._clients:
#             for conn_id, queue in list(self._clients.items()):
#                 try:
#                     queue.put_nowait(line)
#                     sent_any = True
#                 except asyncio.QueueFull:
#                     pass

#         # 2. If target is not loopback server port, also push outbound to remote TCP server
#         target_host = cfg.get("host")
#         target_port = int(cfg.get("port") or self.server_port)
#         is_local_stream_port = (
#             target_host in ("127.0.0.1", "0.0.0.0", "localhost", self.server_host)
#             and target_port == self.server_port
#         )

#         if not is_local_stream_port and target_host:
#             def _outbound_send() -> None:
#                 with socket.create_connection((target_host, target_port), timeout=2.0) as sock:
#                     sock.sendall(line)

#             try:
#                 await asyncio.to_thread(_outbound_send)
#                 sent_any = True
#             except Exception as exc:
#                 cfg["last_error"] = str(exc)

#         cfg["packets_sent"] = cfg.get("packets_sent", 0) + 1
#         cfg["last_sent_at"] = datetime.now(timezone.utc).isoformat()
#         cfg["last_error"] = None
#         self._total_stream_packets += 1

#         logger.info(
#             "[DF TCP FORWARDER] Dispatched reading #%d for %s (DOA=%s, Clients=%d)",
#             cfg["packets_sent"],
#             cfg["system_id"],
#             payload.get("doa"),
#             len(self._clients),
#         )
#         return sent_any

#     async def send_immediate(
#         self,
#         system_id: str,
#         reading: dict[str, Any],
#         host: str | None = None,
#         port: int | None = None,
#     ) -> bool:
#         sys_id = str(system_id)
#         cfg = self._targets.get(sys_id)
#         if not cfg:
#             cfg = {
#                 "system_id": sys_id,
#                 "enabled": True,
#                 "host": host or self.server_host,
#                 "port": int(port or self.server_port),
#                 "packets_sent": 0,
#             }
#             self._targets[sys_id] = cfg
#         else:
#             if host:
#                 cfg["host"] = host
#             if port:
#                 cfg["port"] = int(port)

#         return await self._broadcast_and_forward(cfg, reading)


# df_tcp_forwarder = DFTcpForwarder()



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


class DFTcpForwarder:
    def __init__(self) -> None:
        self.server_host = DEFAULT_SERVER_HOST
        self.server_port = DEFAULT_SERVER_PORT
        self._server: asyncio.base_events.Server | None = None
        self._clients: dict[str, asyncio.Queue[bytes]] = {}
        self._targets: dict[str, dict[str, Any]] = {}
        self._total_connections = 0
        self._total_stream_packets = 0
        self._server_starting = False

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
            print(f"🚀 [DF TCP FORWARDER] Stream server listening on {self.server_host}:{self.server_port}")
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
        print(f"🔥 [DF TCP FORWARDER] Client connected: {conn_id}")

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

    # async def _broadcast_and_forward(self, cfg: dict[str, Any], reading: dict[str, Any]) -> bool:
    #     self._ensure_server_started_background()

    #     # Enforce target filtering here as well, so every forwarding path is covered.
    #     if not self.should_forward(reading, cfg.get("target_id")):
    #         logger.debug(
    #             "[DF TCP FORWARDER] Dropping reading: target_id=%r, configured target_id=%r",
    #             reading.get("target_id"),
    #             cfg.get("target_id"),
    #         )
    #         return False

    #     # Build clean JSON packet
    #     payload = {
    #         "msg_id": str(uuid.uuid4()),
    #         "sender_id": cfg["system_id"],
    #         "source_name": f"DF_{cfg['system_id']}",
    #         "source_type": "DIRECTION_FINDER",
    #         "event_type": "df",
    #         "target_id": reading.get("target_id"),
    #         "freq": reading.get("freq") or reading.get("frequency_mhz"),
    #         "power": reading.get("power") or reading.get("power_dbm"),
    #         "doa": reading.get("doa") or reading.get("DOA"),
    #         "snr": reading.get("snr") or reading.get("snr_db"),
    #         "bw": reading.get("bw") or reading.get("bandwidth_khz"),
    #         "status": reading.get("status") or "UPDATE",
    #         "latitude": reading.get("lat") or reading.get("latitude"),
    #         "longitude": reading.get("lon") or reading.get("longitude"),
    #         "duration": reading.get("duration"),
    #         "doa_avg": reading.get("doa_avg"),
    #         "doa_std": reading.get("doa_std"),
    #         "peak": reading.get("peak"),
    #         "timestamp": reading.get("timestamp") or datetime.now(timezone.utc).isoformat(),
    #     }

    #     line = (json.dumps(payload, separators=(",", ":")) + "\n").encode("utf-8")
    #     sent_any = False

    #     # 1. Broadcast to any connected TCP clients (e.g. Hercules, Jammer simulator, or remote PC)
    #     if self._clients:
    #         for conn_id, queue in list(self._clients.items()):
    #             try:
    #                 queue.put_nowait(line)
    #                 sent_any = True
    #             except asyncio.QueueFull:
    #                 pass

    #     # 2. If target is not loopback server port, also push outbound to remote TCP server
    #     target_host = cfg.get("host")
    #     target_port = int(cfg.get("port") or self.server_port)
    #     is_local_stream_port = (
    #         target_host in ("127.0.0.1", "0.0.0.0", "localhost", self.server_host)
    #         and target_port == self.server_port
    #     )

    #     if not is_local_stream_port and target_host:
    #         def _outbound_send() -> None:
    #             with socket.create_connection((target_host, target_port), timeout=2.0) as sock:
    #                 sock.sendall(line)

    #         try:
    #             await asyncio.to_thread(_outbound_send)
    #             sent_any = True
    #         except Exception as exc:
    #             cfg["last_error"] = str(exc)

    #     cfg["packets_sent"] = cfg.get("packets_sent", 0) + 1
    #     cfg["last_sent_at"] = datetime.now(timezone.utc).isoformat()
    #     cfg["last_error"] = None
    #     self._total_stream_packets += 1

    #     logger.info(
    #         "[DF TCP FORWARDER] Dispatched reading #%d for %s (DOA=%s, Clients=%d)",
    #         cfg["packets_sent"],
    #         cfg["system_id"],
    #         payload.get("doa"),
    #         len(self._clients),
    #     )
    #     return sent_any



    

    async def _broadcast_and_forward(
        self,
        cfg: dict[str, Any],
        reading: dict[str, Any],
    ) -> bool:
        self._ensure_server_started_background()

        # 1. Filter by configured target ID.
        configured_target_id = cfg.get("target_id")
        reading_target_id = reading.get("target_id")

        if (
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

        # Helper: preserve valid values such as 0.
        def first_not_none(*values: Any) -> Any:
            return next((value for value in values if value is not None), None)

        # 2. Build the outgoing JSON packet.
        payload = {
            "msg_id": str(uuid.uuid4()),
            "sender_id": cfg["system_id"],
            "source_name": f"DF_{cfg['system_id']}",
            "source_type": "DIRECTION_FINDER",
            "event_type": "df",
            "target_id": reading_target_id,
            "freq": first_not_none(reading.get("freq"), reading.get("frequency_mhz")),
            "power": first_not_none(reading.get("power"), reading.get("power_dbm")),
            "doa": first_not_none(reading.get("doa"), reading.get("DOA")),
            "snr": first_not_none(reading.get("snr"), reading.get("snr_db")),
            "bw": first_not_none(reading.get("bw"), reading.get("bandwidth_khz")),
            "status": reading.get("status") or "UPDATE",
            "latitude": first_not_none(reading.get("lat"), reading.get("latitude")),
            "longitude": first_not_none(reading.get("lon"), reading.get("longitude")),
            "duration": reading.get("duration"),
            "doa_avg": reading.get("doa_avg"),
            "doa_std": reading.get("doa_std"),
            "peak": reading.get("peak"),
            "timestamp": reading.get("timestamp")
            or datetime.now(timezone.utc).isoformat(),
        }

        line = (json.dumps(payload, separators=(",", ":")) + "\n").encode("utf-8")
        sent_any = False
        remote_error = None

        # 3. Broadcast to connected TCP clients.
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
                "target_id=%s DOA=%s clients=%d",
                cfg.get("packets_sent", 0),
                cfg["system_id"],
                reading_target_id,
                payload.get("doa"),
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
        if not cfg:
            cfg = {
                "system_id": sys_id,
                "enabled": True,
                "host": host or self.server_host,
                "port": int(port or self.server_port),
                "target_id": reading.get("target_id"),
                "packets_sent": 0,
            }
            self._targets[sys_id] = cfg
        else:
            if host:
                cfg["host"] = host
            if port:
                cfg["port"] = int(port)

        return await self._broadcast_and_forward(cfg, reading)


df_tcp_forwarder = DFTcpForwarder()

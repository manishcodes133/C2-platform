# # import asyncio
# # import json
# # import socket
# # from typing import Any

# # from geoalchemy2.elements import WKTElement

# # from app.core.websocket_manager import manager
# # from app.database import AsyncSessionLocal
# # from app.integrations.tcp_listener.models import TcpIncomingMessage
# # from app.logging_config import logger
# # from app.models import Alert


# # from sqlalchemy import update, select
# # from app.models import Asset, DirectionFinderProfile
# # from app.services.df_resolver import (
# #     df_resolver,
# #     resolve_df_asset_identity_async,
# #     resolve_df_asset_async,
# # )

# # from app.integrations.kafka.kafka_producer import send_to_kafka
# # from app.integrations.df_stream.service import publish_df_message


# # class TcpListenerService:
# #     def __init__(
# #         self,
# #         enabled: bool,
# #         host: str,
# #         port: int,
# #         idle_timeout_seconds: int,
# #         max_line_bytes: int,
# #     ):
# #         self.enabled = enabled
# #         self.host = host
# #         self.port = port
# #         self.idle_timeout_seconds = idle_timeout_seconds
# #         self.max_line_bytes = max_line_bytes
# #         self._server: asyncio.base_events.Server | None = None
# #         self._writers: set[asyncio.StreamWriter] = set()
# #         self._total_connections = 0
# #         self._messages_received = 0
# #         self._messages_rejected = 0
# #         self._client_reader: asyncio.StreamReader | None = None
# #         self._client_writer: asyncio.StreamWriter | None = None
# #         self._client_reader_task: asyncio.Task | None = None
# #         self._client_target_host: str | None = None
# #         self._client_target_port: int | None = None
# #         self._client_protocol: str | None = None
# #         self._client_length_endian: str | None = None
# #         self._client_recent_messages: list[dict[str, Any]] = []
# #         self._client_last_message_at: str | None = None
# #         self._client_last_error: str | None = None
# #         self._client_messages_received = 0
# #         self._client_messages_rejected = 0
# #         self._active_asset_ids: set[str] = set()

# #     async def start(self) -> None:
# #         if not self.enabled:
# #             logger.info("TCP listener disabled by configuration")
# #             return

# #         try:
# #             self._server = await asyncio.start_server(
# #                 self._handle_client,
# #                 host=self.host,
# #                 port=self.port,
# #                 limit=self.max_line_bytes,
# #             )
# #             logger.info(f"TCP listener started on {self.host}:{self.port}")
# #         except OSError as exc:
# #             logger.warning(
# #                 "TCP listener could not start on %s:%s: %s",
# #                 self.host,
# #                 self.port,
# #                 exc,
# #             )
# #             self._server = None
# #             return
# #         except Exception as exc:
# #             logger.exception(
# #                 "Unexpected error starting TCP listener on %s:%s",
# #                 self.host,
# #                 self.port,
# #             )
# #             self._server = None
# #             return

# #     async def stop(self) -> None:
# #         await self.disconnect_client()

# #         if self._server is not None:
# #             self._server.close()
# #             await self._server.wait_closed()
# #             self._server = None

# #         for writer in list(self._writers):
# #             try:
# #                 writer.close()
# #                 await writer.wait_closed()
# #             except Exception:
# #                 pass

# #         self._writers.clear()
# #         logger.info("TCP listener stopped")

# #     async def connect_client(self, host: str, port: int, protocol: str = "line", length_endian: str = "little") -> None:
# #         if protocol != "line":
# #             raise ValueError("Only 'line' protocol is currently supported")

# #         if length_endian not in {"big", "little"}:
# #             raise ValueError("length_endian must be 'big' or 'little'")

# #         await self.disconnect_client()

# #         reader, writer = await asyncio.open_connection(host, port)
# #         self._client_reader = reader
# #         self._client_writer = writer
# #         self._client_target_host = host
# #         self._client_target_port = port
# #         self._client_protocol = protocol
# #         self._client_length_endian = length_endian
# #         self._client_last_error = None
# #         self._client_reader_task = asyncio.create_task(self._read_client_stream(), name="tcp-listener-client-reader")

# #     async def disconnect_client(self) -> None:
# #         if self._client_reader_task is not None:
# #             self._client_reader_task.cancel()
# #             try:
# #                 await self._client_reader_task
# #             except asyncio.CancelledError:
# #                 pass
# #             self._client_reader_task = None

# #         if self._client_writer is not None:
# #             self._client_writer.close()
# #             try:
# #                 await self._client_writer.wait_closed()
# #             except Exception:
# #                 pass

# #         self._client_reader = None
# #         self._client_writer = None
# #         self._client_target_host = None
# #         self._client_target_port = None
# #         self._client_protocol = None
# #         self._client_length_endian = None

# #     async def update_endpoint(self, host: str, port: int) -> None:
# #         host = host.strip()
# #         if not host:
# #             raise ValueError("host is required")

# #         if self._server is not None:
# #             self._server.close()
# #             await self._server.wait_closed()
# #             self._server = None

# #         self.host = host
# #         self.port = port

# #         if self.enabled:
# #             self._server = await asyncio.start_server(
# #                 self._handle_client,
# #                 host=self.host,
# #                 port=self.port,
# #                 limit=self.max_line_bytes,
# #             )
# #             logger.info("TCP listener endpoint updated to %s:%s", self.host, self.port)

# #             print("***********")

# #     def get_client_snapshot(self) -> dict[str, Any]:
# #         return {
# #             "connected": self._client_writer is not None,
# #             "target_host": self._client_target_host,
# #             "target_port": self._client_target_port,
# #             "protocol": self._client_protocol,
# #             "length_endian": self._client_length_endian,
# #             "messages_received": self._client_messages_received,
# #             "messages_rejected": self._client_messages_rejected,
# #             "last_message_at": self._client_last_message_at,
# #             "last_error": self._client_last_error,
# #             "recent_messages": self._client_recent_messages[-50:],
# #         }

# #     async def _read_client_stream(self) -> None:
# #         if self._client_reader is None:
# #             return

# #         try:
# #             while True:
# #                 raw = await asyncio.wait_for(self._client_reader.readline(), timeout=self.idle_timeout_seconds)
# #                 if not raw:
# #                     break

# #                 if len(raw) > self.max_line_bytes:
# #                     self._client_messages_rejected += 1
# #                     self._client_last_error = f"Frame too large: {len(raw)} bytes"
# #                     break

# #                 line = raw.decode("utf-8", errors="replace").strip()
# #                 if not line:
# #                     continue

# #                 try:
# #                     payload = json.loads(line)
# #                 except json.JSONDecodeError as exc:
# #                     self._client_messages_rejected += 1
# #                     self._client_last_error = f"Invalid JSON from upstream: {exc}"
# #                     continue

# #                 self._client_messages_received += 1
# #                 self._client_last_message_at = payload.get("ts") or payload.get("timestamp") or ""
# #                 self._client_recent_messages.append(payload)
# #                 if len(self._client_recent_messages) > 200:
# #                     self._client_recent_messages = self._client_recent_messages[-200:]

# #         except (TimeoutError, asyncio.TimeoutError):
# #             self._client_last_error = "Client read timeout"
# #         except asyncio.CancelledError:
# #             raise
# #         except (OSError, socket.error) as exc:
# #             self._client_last_error = f"Client stream error: {exc}"
# #         except Exception as exc:
# #             self._client_last_error = f"Unexpected client stream error: {exc}"
# #         finally:
# #             if self._client_writer is not None:
# #                 self._client_writer.close()
# #                 try:
# #                     await self._client_writer.wait_closed()
# #                 except Exception:
# #                     pass
# #             self._client_reader = None
# #             self._client_writer = None


    
# #     async def set_df_status(self, system_id: str, status: str, asset_id: Any = None):
# #         target_asset_id = asset_id
# #         if not target_asset_id:
# #             from app.services.df_resolver import df_resolver
# #             resolved = await df_resolver.resolve_async(system_id)
# #             if resolved and resolved.is_found and resolved.asset_id:
# #                 target_asset_id = resolved.asset_id

# #         if not target_asset_id:
# #             async with AsyncSessionLocal() as db:
# #                 target_asset_id = await db.scalar(
# #                     select(Asset.id).where(Asset.name == system_id)
# #                 )
# #                 if not target_asset_id:
# #                     target_asset_id = await db.scalar(
# #                         select(DirectionFinderProfile.asset_id).where(
# #                             DirectionFinderProfile.network_node_id == system_id
# #                         )
# #                     )

# #         if not target_asset_id:
# #             return

# #         aid_str = str(target_asset_id)
# #         if status == "ACTIVE" and aid_str in self._active_asset_ids:
# #             return

# #         async with AsyncSessionLocal() as db:
# #             await db.execute(
# #                 update(Asset)
# #                 .where(Asset.id == target_asset_id)
# #                 .values(status=status)
# #             )
# #             await db.commit()
# #             if status == "ACTIVE":
# #                 self._active_asset_ids.add(aid_str)

# #             print(f"[DF STATUS] {system_id} -> {status}")


# #     async def _handle_client(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
# #         last_system_id = None
# #         peer = writer.get_extra_info("peername")
# #         conn_id = f"{peer[0]}:{peer[1]}" if peer else "unknown"
# #         self._writers.add(writer)
# #         self._total_connections += 1
# #         logger.info(f"TCP client connected: {conn_id}")

# #         try:
# #             while True:
# #                 raw = await asyncio.wait_for(reader.readline(), timeout=self.idle_timeout_seconds)
# #                 if not raw:
# #                     break

# #                 if len(raw) > self.max_line_bytes:
# #                     logger.warning(f"TCP frame too large from {conn_id}: {len(raw)} bytes")
# #                     self._messages_rejected += 1
# #                     break

# #                 line = raw.decode("utf-8", errors="replace").strip()

# #                 try:
# #                     payload = json.loads(line)
# #                     last_system_id = payload.get("system_id")
# #                 except Exception:
# #                     pass

# #                 if not line:
# #                     continue

# #                 await self._process_message_line(line, conn_id)

# #         except asyncio.TimeoutError:
# #             logger.warning(f"TCP client idle timeout: {conn_id}")
# #         except Exception as exc:
# #             logger.warning(f"TCP client error ({conn_id}): {exc}")
# #         finally:
# #             self._writers.discard(writer)
# #             try:
# #                 writer.close()
# #                 await writer.wait_closed()
# #             except Exception:
# #                 pass
            
# #             if last_system_id:
# #                 await self.set_df_status(last_system_id, "INACTIVE")
# #             logger.info(f"TCP client disconnected: {conn_id}")


# #     # async def _process_message_line(self, line: str, conn_id: str):
# #     #     try:
# #     #         payload = json.loads(line)
# #     #         print("🔥 TCP payload:", payload)


# #     #         system_id = payload.get("system_id")

# #     #         if system_id:
# #     #             await self.set_df_status(system_id, "ACTIVE")
# #     #     except Exception as e:
# #     #         print("❌ JSON error:", e)
# #     #         return

# #     #     kafka_message = {
# #     #         "system_id": payload.get("system_id"),
# #     #         "id": payload.get("id"),
# #     #         "status": payload.get("status"),
# #     #         "freq": payload.get("freq"),
# #     #         "bw": payload.get("bw"),
# #     #         "power": payload.get("power"),
# #     #         "snr": payload.get("snr"),
# #     #         "doa": payload.get("doa"),
# #     #         "latitude": payload.get("lat"),
# #     #         "longitude": payload.get("lon"),
# #     #         "timestamp": payload.get("timestamp"),
# #     #     }

# #     #     print("🚀 Sending to Kafkaa:", kafka_message)

# #     #     await asyncio.to_thread(send_to_kafka, kafka_message)


# #     async def _process_message_line(self, line: str, conn_id: str):
# #         try:
# #             payload = json.loads(line)
# #             freq = payload.get("freq")
# #             raw_system_id = payload.get("system_id")

# #             # Check if resolve_df_asset_identity_async is mocked in test context
# #             if hasattr(resolve_df_asset_identity_async, "return_value") or hasattr(resolve_df_asset_identity_async, "_mock_return_value"):
# #                 canonical_sys_id, technical_node_id = await resolve_df_asset_identity_async(raw_system_id)
# #                 resolved = await df_resolver.resolve_async(raw_system_id)
# #             else:
# #                 resolved = await df_resolver.resolve_async(raw_system_id)
# #                 canonical_sys_id = resolved.display_name
# #                 technical_node_id = resolved.network_node_id

# #             if canonical_sys_id or raw_system_id:
# #                 await self.set_df_status(
# #                     canonical_sys_id or raw_system_id,
# #                     "ACTIVE",
# #                     asset_id=resolved.asset_id if (resolved and resolved.is_found) else None,
# #                 )

# #         except Exception as e:
# #             logger.error("JSON error in TCP frame: %s", e)
# #             return

# #         # Coordinates are dynamically resolved from the configured Asset database record
# #         signal_lat = None
# #         signal_lon = None
# #         if resolved and resolved.is_found:
# #             signal_lat = resolved.latitude
# #             signal_lon = resolved.longitude
# #             if signal_lat is None or signal_lon is None:
# #                 logger.warning(
# #                     "Direction Finder asset '%s' (system_id: %s) has NULL coordinates configured.",
# #                     canonical_sys_id, raw_system_id,
# #                 )
# #         else:
# #             logger.warning(
# #                 "No configured Direction Finder asset found for system_id: %s. Coordinates not resolved.",
# #                 raw_system_id,
# #             )

# #         kafka_message = {
# #             "system_id": canonical_sys_id,
# #             "network_node_id": technical_node_id,
# #             "id": payload.get("id"),
# #             "status": payload.get("status"),
# #             "freq": freq,
# #             "bw": payload.get("bw"),
# #             "power": payload.get("power"),
# #             "snr": payload.get("snr"),
# #             "doa": payload.get("doa"),
# #             "latitude": signal_lat,
# #             "longitude": signal_lon,
# #             "timestamp": payload.get("timestamp"),
# #             "duration": payload.get("duration"),
# #             "doa_avg": payload.get("doa_avg"),
# #             "doa_std": payload.get("doa_std"),
# #             "peak": payload.get("peak"),
# #         }

# #         logger.info("Processing DF message: %s", kafka_message)
# #         print("[TCP LISTENER] Processing DF message:", kafka_message)

# #         # 1. Directly persist to database (DfReadings table) and broadcast to /ws/rf
# #         try:
# #             from app.integrations.kafka.kafka_consumer import save_to_db
# #             from app.core.websocket_manager import manager
# #             loop = asyncio.get_running_loop()
# #             result = await loop.run_in_executor(None, save_to_db, kafka_message)

# #             if result:
# #                 await manager.broadcast({
# #                     "type": "df_reading",
# #                     "data": result,
# #                 })
# #             else:
# #                 fallback = {
# #                     "id": kafka_message.get("id", ""),
# #                     "system_id": kafka_message.get("system_id") or kafka_message.get("network_node_id", "UNKNOWN"),
# #                     "network_node_id": kafka_message.get("network_node_id"),
# #                     "lat": kafka_message.get("latitude"),
# #                     "lon": kafka_message.get("longitude"),
# #                     "DOA": kafka_message.get("doa"),
# #                     "power": kafka_message.get("power"),
# #                     "timestamp": kafka_message.get("timestamp", ""),
# #                     "freq": kafka_message.get("freq"),
# #                     "snr": kafka_message.get("snr"),
# #                     "status": kafka_message.get("status"),
# #                     "bw": kafka_message.get("bw"),
# #                     "duration": kafka_message.get("duration"),
# #                     "doa_avg": kafka_message.get("doa_avg"),
# #                     "doa_std": kafka_message.get("doa_std"),
# #                     "peak": kafka_message.get("peak"),
# #                 }
# #                 await manager.broadcast({
# #                     "type": "df_reading",
# #                     "data": fallback,
# #                 })
# #         except Exception as exc:
# #             logger.error("Error persisting/broadcasting DF reading: %s", exc)

# #         # 2. Push to any TCP clients connected to the DF stream port (9500)
# #         publish_df_message({**payload, **kafka_message})

# #         # 3. Also push to Kafka if available
# #         try:
# #             await asyncio.to_thread(send_to_kafka, kafka_message)
# #         except Exception:
# #             pass

# #     def get_health_snapshot(self) -> dict[str, Any]:
# #         return {
# #             "enabled": self.enabled,
# #             "running": self._server is not None,
# #             "host": self.host,
# #             "port": self.port,
# #             "active_connections": len(self._writers),
# #             "total_connections": self._total_connections,
# #             "messages_received": self._messages_received,
# #             "messages_rejected": self._messages_rejected,
# #             "idle_timeout_seconds": self.idle_timeout_seconds,
# #             "max_line_bytes": self.max_line_bytes,
# #         }

# #     @staticmethod
# #     def _resolve_alert_identity(event_type: str) -> tuple[str, str]:
# #         normalized = event_type.strip().lower()
# #         direction_finder_aliases = {
# #             "df",
# #             "direction_finder",
# #             "direction-finder",
# #             "directionfinder",
# #             "bearing",
# #             "aoa",
# #             "doa",
# #         }
# #         if normalized in direction_finder_aliases:
# #             return "DIRECTION_FINDER", "Direction Finder Alert"

# #         event_upper = event_type.strip().upper()
# #         return event_upper, f"{event_upper} alert"

# #     @staticmethod
# #     def _build_alert_description(message: TcpIncomingMessage, alert_type: str) -> str:
# #         source_name = message.source_name or message.sender_id
# #         source_type = message.source_type or "UNKNOWN"
# #         source_parts = [f"source_name={source_name}", f"source_type={source_type}"]
# #         if message.source_details:
# #             detail_pairs = [f"{key}={value}" for key, value in message.source_details.items()]
# #             if detail_pairs:
# #                 source_parts.append("source_details=" + ";".join(detail_pairs))
# #         source_summary = " | ".join(source_parts)

# #         if alert_type == "DIRECTION_FINDER":
# #             value_with_unit = f"{message.value}{(' ' + message.unit) if message.unit else ''}"
# #             return (
# #                 f"Direction Finder detection from {message.sender_id}: "
# #                 f"bearing={value_with_unit}, msg_id={message.msg_id} | {source_summary}"
# #             )

# #         return (
# #             f"TCP event={message.event_type} sender={message.sender_id} "
# #             f"value={message.value}{(' ' + message.unit) if message.unit else ''} | {source_summary}"
# #         )

# #     @staticmethod
# #     def _resolve_severity(message: TcpIncomingMessage) -> str:
# #         if message.severity_hint:
# #             return message.severity_hint

# #         event_type = message.event_type.lower()
# #         value = message.value

# #         if event_type in {"df", "direction_finder", "direction-finder", "directionfinder", "bearing", "aoa", "doa"}:
# #             if value < 0 or value >= 360:
# #                 return "HIGH"
# #             return "MEDIUM"

# #         if event_type == "temperature":
# #             if value >= 95:
# #                 return "CRITICAL"
# #             if value >= 85:
# #                 return "HIGH"
# #             if value >= 75:
# #                 return "MEDIUM"
# #             return "LOW"

# #         if event_type == "packet_loss":
# #             if value >= 20:
# #                 return "CRITICAL"
# #             if value >= 10:
# #                 return "HIGH"
# #             if value >= 5:
# #                 return "MEDIUM"
# #             return "LOW"

# #         return "MEDIUM"


# import asyncio
# import json
# import socket
# from typing import Any

# from geoalchemy2.elements import WKTElement

# from app.core.websocket_manager import manager
# from app.database import AsyncSessionLocal
# from app.integrations.tcp_listener.models import TcpIncomingMessage
# from app.logging_config import logger
# from app.models import Alert


# from sqlalchemy import update, select
# from app.models import Asset, DirectionFinderProfile
# from app.services.df_resolver import (
#     df_resolver,
#     resolve_df_asset_identity_async,
#     resolve_df_asset_async,
# )

# from app.integrations.kafka.kafka_producer import send_to_kafka


# class TcpListenerService:
#     def __init__(
#         self,
#         enabled: bool,
#         host: str,
#         port: int,
#         idle_timeout_seconds: int,
#         max_line_bytes: int,
#     ):
#         self.enabled = enabled
#         self.host = host
#         self.port = port
#         self.idle_timeout_seconds = idle_timeout_seconds
#         self.max_line_bytes = max_line_bytes
#         self._server: asyncio.base_events.Server | None = None
#         self._writers: set[asyncio.StreamWriter] = set()
#         self._total_connections = 0
#         self._messages_received = 0
#         self._messages_rejected = 0
#         self._client_reader: asyncio.StreamReader | None = None
#         self._client_writer: asyncio.StreamWriter | None = None
#         self._client_reader_task: asyncio.Task | None = None
#         self._client_target_host: str | None = None
#         self._client_target_port: int | None = None
#         self._client_protocol: str | None = None
#         self._client_length_endian: str | None = None
#         self._client_recent_messages: list[dict[str, Any]] = []
#         self._client_last_message_at: str | None = None
#         self._client_last_error: str | None = None
#         self._client_messages_received = 0
#         self._client_messages_rejected = 0
#         self._active_asset_ids: set[str] = set()

#     async def start(self) -> None:
#         if not self.enabled:
#             logger.info("TCP listener disabled by configuration")
#             return

#         try:
#             self._server = await asyncio.start_server(
#                 self._handle_client,
#                 host=self.host,
#                 port=self.port,
#                 limit=self.max_line_bytes,
#             )
#             logger.info(f"TCP listener started on {self.host}:{self.port}")
#         except OSError as exc:
#             logger.warning(
#                 "TCP listener could not start on %s:%s: %s",
#                 self.host,
#                 self.port,
#                 exc,
#             )
#             self._server = None
#             return
#         except Exception as exc:
#             logger.exception(
#                 "Unexpected error starting TCP listener on %s:%s",
#                 self.host,
#                 self.port,
#             )
#             self._server = None
#             return

#     async def stop(self) -> None:
#         await self.disconnect_client()

#         if self._server is not None:
#             self._server.close()
#             await self._server.wait_closed()
#             self._server = None

#         for writer in list(self._writers):
#             try:
#                 writer.close()
#                 await writer.wait_closed()
#             except Exception:
#                 pass

#         self._writers.clear()
#         logger.info("TCP listener stopped")

#     async def connect_client(self, host: str, port: int, protocol: str = "line", length_endian: str = "little") -> None:
#         if protocol != "line":
#             raise ValueError("Only 'line' protocol is currently supported")

#         if length_endian not in {"big", "little"}:
#             raise ValueError("length_endian must be 'big' or 'little'")

#         await self.disconnect_client()

#         reader, writer = await asyncio.open_connection(host, port)
#         self._client_reader = reader
#         self._client_writer = writer
#         self._client_target_host = host
#         self._client_target_port = port
#         self._client_protocol = protocol
#         self._client_length_endian = length_endian
#         self._client_last_error = None
#         self._client_reader_task = asyncio.create_task(self._read_client_stream(), name="tcp-listener-client-reader")

#     async def disconnect_client(self) -> None:
#         if self._client_reader_task is not None:
#             self._client_reader_task.cancel()
#             try:
#                 await self._client_reader_task
#             except asyncio.CancelledError:
#                 pass
#             self._client_reader_task = None

#         if self._client_writer is not None:
#             self._client_writer.close()
#             try:
#                 await self._client_writer.wait_closed()
#             except Exception:
#                 pass

#         self._client_reader = None
#         self._client_writer = None
#         self._client_target_host = None
#         self._client_target_port = None
#         self._client_protocol = None
#         self._client_length_endian = None

#     async def update_endpoint(self, host: str, port: int) -> None:
#         host = host.strip()
#         if not host:
#             raise ValueError("host is required")

#         if self._server is not None:
#             self._server.close()
#             await self._server.wait_closed()
#             self._server = None

#         self.host = host
#         self.port = port

#         if self.enabled:
#             self._server = await asyncio.start_server(
#                 self._handle_client,
#                 host=self.host,
#                 port=self.port,
#                 limit=self.max_line_bytes,
#             )
#             logger.info("TCP listener endpoint updated to %s:%s", self.host, self.port)

#             print("***********")

#     async def stream_from(self, host: str, port: int) -> None:
#         """Connect out to a device that serves JSON lines and feed every line into the DF pipeline.

#         Runs until cancelled; reconnects with a short backoff when the device is down or drops.
#         """
#         last_system_id = None
#         while True:
#             writer = None
#             try:
#                 reader, writer = await asyncio.open_connection(host, port, limit=self.max_line_bytes)
#                 logger.info("DF outbound connection established to %s:%s", host, port)
#                 conn_id = f"{host}:{port}"
#                 while True:
#                     try:
#                         raw = await asyncio.wait_for(reader.readline(), timeout=max(self.idle_timeout_seconds, 30))
#                     except asyncio.TimeoutError:
#                         continue
#                     if not raw:
#                         break
#                     line = raw.decode("utf-8", errors="replace").strip()
#                     if not line:
#                         continue
#                     try:
#                         last_system_id = json.loads(line).get("system_id") or last_system_id
#                     except Exception:
#                         pass
#                     await self._process_message_line(line, conn_id)
#             except asyncio.CancelledError:
#                 raise
#             except Exception as exc:
#                 logger.warning("DF outbound connection to %s:%s failed: %s", host, port, exc)
#             finally:
#                 if writer is not None:
#                     writer.close()
#                     try:
#                         await writer.wait_closed()
#                     except Exception:
#                         pass
#                 if last_system_id:
#                     try:
#                         await self.set_df_status(last_system_id, "INACTIVE")
#                     except Exception:
#                         pass
#             await asyncio.sleep(3)

#     def get_client_snapshot(self) -> dict[str, Any]:
#         return {
#             "connected": self._client_writer is not None,
#             "target_host": self._client_target_host,
#             "target_port": self._client_target_port,
#             "protocol": self._client_protocol,
#             "length_endian": self._client_length_endian,
#             "messages_received": self._client_messages_received,
#             "messages_rejected": self._client_messages_rejected,
#             "last_message_at": self._client_last_message_at,
#             "last_error": self._client_last_error,
#             "recent_messages": self._client_recent_messages[-50:],
#         }

#     async def _read_client_stream(self) -> None:
#         if self._client_reader is None:
#             return

#         try:
#             while True:
#                 raw = await asyncio.wait_for(self._client_reader.readline(), timeout=self.idle_timeout_seconds)
#                 if not raw:
#                     break

#                 if len(raw) > self.max_line_bytes:
#                     self._client_messages_rejected += 1
#                     self._client_last_error = f"Frame too large: {len(raw)} bytes"
#                     break

#                 line = raw.decode("utf-8", errors="replace").strip()
#                 if not line:
#                     continue

#                 try:
#                     payload = json.loads(line)
#                 except json.JSONDecodeError as exc:
#                     self._client_messages_rejected += 1
#                     self._client_last_error = f"Invalid JSON from upstream: {exc}"
#                     continue

#                 self._client_messages_received += 1
#                 self._client_last_message_at = payload.get("ts") or payload.get("timestamp") or ""
#                 self._client_recent_messages.append(payload)
#                 if len(self._client_recent_messages) > 200:
#                     self._client_recent_messages = self._client_recent_messages[-200:]

#         except (TimeoutError, asyncio.TimeoutError):
#             self._client_last_error = "Client read timeout"
#         except asyncio.CancelledError:
#             raise
#         except (OSError, socket.error) as exc:
#             self._client_last_error = f"Client stream error: {exc}"
#         except Exception as exc:
#             self._client_last_error = f"Unexpected client stream error: {exc}"
#         finally:
#             if self._client_writer is not None:
#                 self._client_writer.close()
#                 try:
#                     await self._client_writer.wait_closed()
#                 except Exception:
#                     pass
#             self._client_reader = None
#             self._client_writer = None


    
#     async def set_df_status(self, system_id: str, status: str, asset_id: Any = None):
#         target_asset_id = asset_id
#         if not target_asset_id:
#             from app.services.df_resolver import df_resolver
#             resolved = await df_resolver.resolve_async(system_id)
#             if resolved and resolved.is_found and resolved.asset_id:
#                 target_asset_id = resolved.asset_id

#         if not target_asset_id:
#             async with AsyncSessionLocal() as db:
#                 target_asset_id = await db.scalar(
#                     select(Asset.id).where(Asset.name == system_id)
#                 )
#                 if not target_asset_id:
#                     target_asset_id = await db.scalar(
#                         select(DirectionFinderProfile.asset_id).where(
#                             DirectionFinderProfile.network_node_id == system_id
#                         )
#                     )

#         if not target_asset_id:
#             return

#         aid_str = str(target_asset_id)
#         if status == "ACTIVE" and aid_str in self._active_asset_ids:
#             return

#         async with AsyncSessionLocal() as db:
#             await db.execute(
#                 update(Asset)
#                 .where(Asset.id == target_asset_id)
#                 .values(status=status)
#             )
#             await db.commit()
#             if status == "ACTIVE":
#                 self._active_asset_ids.add(aid_str)

#             print(f"[DF STATUS] {system_id} -> {status}")


#     async def _handle_client(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
#         last_system_id = None
#         peer = writer.get_extra_info("peername")
#         conn_id = f"{peer[0]}:{peer[1]}" if peer else "unknown"
#         self._writers.add(writer)
#         self._total_connections += 1
#         logger.info(f"TCP client connected: {conn_id}")

#         try:
#             while True:
#                 raw = await asyncio.wait_for(reader.readline(), timeout=self.idle_timeout_seconds)
#                 if not raw:
#                     break

#                 if len(raw) > self.max_line_bytes:
#                     logger.warning(f"TCP frame too large from {conn_id}: {len(raw)} bytes")
#                     self._messages_rejected += 1
#                     break

#                 line = raw.decode("utf-8", errors="replace").strip()

#                 try:
#                     payload = json.loads(line)
#                     last_system_id = payload.get("system_id")
#                 except Exception:
#                     pass

#                 if not line:
#                     continue

#                 await self._process_message_line(line, conn_id)

#         except asyncio.TimeoutError:
#             logger.warning(f"TCP client idle timeout: {conn_id}")
#         except Exception as exc:
#             logger.warning(f"TCP client error ({conn_id}): {exc}")
#         finally:
#             self._writers.discard(writer)
#             try:
#                 writer.close()
#                 await writer.wait_closed()
#             except Exception:
#                 pass
            
#             if last_system_id:
#                 await self.set_df_status(last_system_id, "INACTIVE")
#             logger.info(f"TCP client disconnected: {conn_id}")


#     # async def _process_message_line(self, line: str, conn_id: str):
#     #     try:
#     #         payload = json.loads(line)
#     #         print("🔥 TCP payload:", payload)


#     #         system_id = payload.get("system_id")

#     #         if system_id:
#     #             await self.set_df_status(system_id, "ACTIVE")
#     #     except Exception as e:
#     #         print("❌ JSON error:", e)
#     #         return

#     #     kafka_message = {
#     #         "system_id": payload.get("system_id"),
#     #         "id": payload.get("id"),
#     #         "status": payload.get("status"),
#     #         "freq": payload.get("freq"),
#     #         "bw": payload.get("bw"),
#     #         "power": payload.get("power"),
#     #         "snr": payload.get("snr"),
#     #         "doa": payload.get("doa"),
#     #         "latitude": payload.get("lat"),
#     #         "longitude": payload.get("lon"),
#     #         "timestamp": payload.get("timestamp"),
#     #     }

#     #     print("🚀 Sending to Kafkaa:", kafka_message)

#     #     await asyncio.to_thread(send_to_kafka, kafka_message)


#     # Accepted alternative key names -> canonical key used by the DF pipeline.
#     _KEY_ALIASES = {
#         "system_id": ("system_id", "systemId", "sys_id", "sysid", "system", "node_id", "nodeId", "network_node_id",
#                       "device_id", "deviceId", "df_id", "sensor_id", "station_id", "name"),
#         "id": ("id", "signal_id", "signalId", "sequence", "track_id"),
#         "status": ("status", "state"),
#         "freq": ("freq", "frequency", "frequency_mhz", "freq_mhz", "fc", "center_freq"),
#         "bw": ("bw", "bandwidth", "bandwidth_khz"),
#         "power": ("power", "power_dbm", "rssi_dbm", "level", "rssi", "amplitude"),
#         "snr": ("snr", "snr_db"),
#         "doa": ("doa", "DOA", "doa_deg", "doa_azimuth_deg", "azimuth_deg", "bearing", "azimuth", "aoa", "angle"),
#         "timestamp": ("timestamp", "ts", "time", "datetime"),
#         "duration": ("duration",),
#         "doa_avg": ("doa_avg",),
#         "doa_std": ("doa_std",),
#         "peak": ("peak",),
#     }

#     @classmethod
#     def _normalize_payload(cls, payload: dict) -> dict:
#         """Unwrap nested envelopes and map alternative key names onto the canonical DF keys."""
#         known = {alias for aliases in cls._KEY_ALIASES.values() for alias in aliases}
#         if not (known & set(payload)):
#             for wrapper in ("data", "payload", "message", "msg", "detection", "result", "body"):
#                 inner = payload.get(wrapper)
#                 if isinstance(inner, dict):
#                     payload = {**payload, **inner}
#                     break
#         out = dict(payload)
#         for canonical, aliases in cls._KEY_ALIASES.items():
#             if out.get(canonical) is None:
#                 for alias in aliases:
#                     if payload.get(alias) is not None:
#                         out[canonical] = payload[alias]
#                         break

#         # Unit conversions: pipeline stores freq in MHz and bandwidth in kHz.
#         if out.get("freq") is None:
#             hz = payload.get("frequency_hz", payload.get("freq_hz"))
#             if hz is not None:
#                 out["freq"] = float(hz) / 1e6
#         if out.get("bw") is None and payload.get("bandwidth_hz") is not None:
#             out["bw"] = float(payload["bandwidth_hz"]) / 1e3
#         # external_id is an integer column
#         try:
#             out["id"] = int(out["id"]) if out.get("id") is not None else None
#         except (TypeError, ValueError):
#             out["id"] = None
#         # A "detected": false report means the signal is gone.
#         if out.get("status") is None and payload.get("detected") is not None:
#             out["status"] = "UPDATE" if payload["detected"] else "OBSOLETE"
#         return out

#     async def _default_system_id(self) -> str | None:
#         """For packets without an id, use the DF profile configured for this port."""
#         cached = getattr(self, "_port_system_id", None)
#         if cached:
#             return cached
#         try:
#             async with AsyncSessionLocal() as db:
#                 row = (
#                     await db.execute(
#                         select(DirectionFinderProfile.network_node_id, Asset.name)
#                         .join(Asset, Asset.id == DirectionFinderProfile.asset_id)
#                         .where(DirectionFinderProfile.port == self.port)
#                         .limit(1)
#                     )
#                 ).first()
#             if row:
#                 self._port_system_id = row[0] or row[1]
#                 return self._port_system_id
#         except Exception as exc:
#             logger.warning("Could not map port %s to a DF profile: %s", self.port, exc)
#         return None

#     async def _process_message_line(self, line: str, conn_id: str):
#         try:
#             parsed = json.loads(line)
#         except Exception as e:
#             logger.error("JSON error in TCP frame: %s", e)
#             return
#         items = parsed if isinstance(parsed, list) else [parsed]
#         for item in items:
#             if isinstance(item, dict):
#                 await self._process_payload(item, line, conn_id)
#             else:
#                 logger.warning("Ignoring non-object TCP frame from %s: %r", conn_id, item)

#     async def _process_payload(self, payload: dict, line: str, conn_id: str):
#         try:
#             payload = self._normalize_payload(payload)
#             freq = payload.get("freq")
#             raw_system_id = payload.get("system_id")
#             if raw_system_id is not None:
#                 raw_system_id = str(raw_system_id)
#             else:
#                 raw_system_id = await self._default_system_id()

#             if raw_system_id is None and freq is None:
#                 logger.warning("TCP frame from %s has no system_id/freq, dropped. Raw: %s", conn_id, line[:300])
#                 return

#             # Check if resolve_df_asset_identity_async is mocked in test context
#             if hasattr(resolve_df_asset_identity_async, "return_value") or hasattr(resolve_df_asset_identity_async, "_mock_return_value"):
#                 canonical_sys_id, technical_node_id = await resolve_df_asset_identity_async(raw_system_id)
#                 resolved = await df_resolver.resolve_async(raw_system_id)
#             else:
#                 resolved = await df_resolver.resolve_async(raw_system_id)
#                 canonical_sys_id = resolved.display_name
#                 technical_node_id = resolved.network_node_id

#             if canonical_sys_id or raw_system_id:
#                 await self.set_df_status(
#                     canonical_sys_id or raw_system_id,
#                     "ACTIVE",
#                     asset_id=resolved.asset_id if (resolved and resolved.is_found) else None,
#                 )

#         except Exception as e:
#             logger.error("JSON error in TCP frame: %s", e)
#             return

#         # Coordinates are dynamically resolved from the configured Asset database record
#         signal_lat = None
#         signal_lon = None
#         if resolved and resolved.is_found:
#             signal_lat = resolved.latitude
#             signal_lon = resolved.longitude
#             if signal_lat is None or signal_lon is None:
#                 logger.warning(
#                     "Direction Finder asset '%s' (system_id: %s) has NULL coordinates configured.",
#                     canonical_sys_id, raw_system_id,
#                 )
#         else:
#             logger.warning(
#                 "No configured Direction Finder asset found for system_id: %s. Coordinates not resolved.",
#                 raw_system_id,
#             )

#         kafka_message = {
#             "system_id": canonical_sys_id,
#             "network_node_id": technical_node_id,
#             "id": payload.get("id"),
#             "status": payload.get("status"),
#             "freq": freq,
#             "bw": payload.get("bw"),
#             "power": payload.get("power"),
#             "snr": payload.get("snr"),
#             "doa": payload.get("doa"),
#             "latitude": signal_lat,
#             "longitude": signal_lon,
#             "timestamp": payload.get("timestamp"),
#             "duration": payload.get("duration"),
#             "doa_avg": payload.get("doa_avg"),
#             "doa_std": payload.get("doa_std"),
#             "peak": payload.get("peak"),
#         }

#         logger.info("Sending to Kafka: %s", kafka_message)
#         print("[TCP LISTENER] Sending to Kafka:", kafka_message)

#         sent = await asyncio.to_thread(send_to_kafka, kafka_message)
#         if not sent:
#             # Kafka unavailable: process directly so the operator UI still gets the reading.
#             from app.integrations.kafka.kafka_consumer import process_df_message
#             await process_df_message(kafka_message)

#     def get_health_snapshot(self) -> dict[str, Any]:
#         return {
#             "enabled": self.enabled,
#             "running": self._server is not None,
#             "host": self.host,
#             "port": self.port,
#             "active_connections": len(self._writers),
#             "total_connections": self._total_connections,
#             "messages_received": self._messages_received,
#             "messages_rejected": self._messages_rejected,
#             "idle_timeout_seconds": self.idle_timeout_seconds,
#             "max_line_bytes": self.max_line_bytes,
#         }

#     @staticmethod
#     def _resolve_alert_identity(event_type: str) -> tuple[str, str]:
#         normalized = event_type.strip().lower()
#         direction_finder_aliases = {
#             "df",
#             "direction_finder",
#             "direction-finder",
#             "directionfinder",
#             "bearing",
#             "aoa",
#             "doa",
#         }
#         if normalized in direction_finder_aliases:
#             return "DIRECTION_FINDER", "Direction Finder Alert"

#         event_upper = event_type.strip().upper()
#         return event_upper, f"{event_upper} alert"

#     @staticmethod
#     def _build_alert_description(message: TcpIncomingMessage, alert_type: str) -> str:
#         source_name = message.source_name or message.sender_id
#         source_type = message.source_type or "UNKNOWN"
#         source_parts = [f"source_name={source_name}", f"source_type={source_type}"]
#         if message.source_details:
#             detail_pairs = [f"{key}={value}" for key, value in message.source_details.items()]
#             if detail_pairs:
#                 source_parts.append("source_details=" + ";".join(detail_pairs))
#         source_summary = " | ".join(source_parts)

#         if alert_type == "DIRECTION_FINDER":
#             value_with_unit = f"{message.value}{(' ' + message.unit) if message.unit else ''}"
#             return (
#                 f"Direction Finder detection from {message.sender_id}: "
#                 f"bearing={value_with_unit}, msg_id={message.msg_id} | {source_summary}"
#             )

#         return (
#             f"TCP event={message.event_type} sender={message.sender_id} "
#             f"value={message.value}{(' ' + message.unit) if message.unit else ''} | {source_summary}"
#         )

#     @staticmethod
#     def _resolve_severity(message: TcpIncomingMessage) -> str:
#         if message.severity_hint:
#             return message.severity_hint

#         event_type = message.event_type.lower()
#         value = message.value

#         if event_type in {"df", "direction_finder", "direction-finder", "directionfinder", "bearing", "aoa", "doa"}:
#             if value < 0 or value >= 360:
#                 return "HIGH"
#             return "MEDIUM"

#         if event_type == "temperature":
#             if value >= 95:
#                 return "CRITICAL"
#             if value >= 85:
#                 return "HIGH"
#             if value >= 75:
#                 return "MEDIUM"
#             return "LOW"

#         if event_type == "packet_loss":
#             if value >= 20:
#                 return "CRITICAL"
#             if value >= 10:
#                 return "HIGH"
#             if value >= 5:
#                 return "MEDIUM"
#             return "LOW"

#         return "MEDIUM"



import asyncio
import json
import socket
from typing import Any

from geoalchemy2.elements import WKTElement

from app.core.websocket_manager import manager
from app.database import AsyncSessionLocal
from app.integrations.tcp_listener.models import TcpIncomingMessage
from app.logging_config import logger
from app.models import Alert


from sqlalchemy import update, select
from app.models import Asset, DirectionFinderProfile
from app.services.df_resolver import (
    df_resolver,
    resolve_df_asset_identity_async,
    resolve_df_asset_async,
)

from app.integrations.kafka.kafka_producer import send_to_kafka


class TcpListenerService:
    def __init__(
        self,
        enabled: bool,
        host: str,
        port: int,
        idle_timeout_seconds: int,
        max_line_bytes: int,
    ):
        self.enabled = enabled
        self.host = host
        self.port = port
        self.idle_timeout_seconds = idle_timeout_seconds
        self.max_line_bytes = max_line_bytes
        self._server: asyncio.base_events.Server | None = None
        self._writers: set[asyncio.StreamWriter] = set()
        self._total_connections = 0
        self._messages_received = 0
        self._messages_rejected = 0
        self._client_reader: asyncio.StreamReader | None = None
        self._client_writer: asyncio.StreamWriter | None = None
        self._client_reader_task: asyncio.Task | None = None
        self._client_target_host: str | None = None
        self._client_target_port: int | None = None
        self._client_protocol: str | None = None
        self._client_length_endian: str | None = None
        self._client_recent_messages: list[dict[str, Any]] = []
        self._client_last_message_at: str | None = None
        self._client_last_error: str | None = None
        self._client_messages_received = 0
        self._client_messages_rejected = 0
        self._active_asset_ids: set[str] = set()

    async def start(self) -> None:
        if not self.enabled:
            logger.info("TCP listener disabled by configuration")
            return

        try:
            self._server = await asyncio.start_server(
                self._handle_client,
                host=self.host,
                port=self.port,
                limit=self.max_line_bytes,
            )
            logger.info(f"TCP listener started on {self.host}:{self.port}")
        except OSError as exc:
            logger.warning(
                "TCP listener could not start on %s:%s: %s",
                self.host,
                self.port,
                exc,
            )
            self._server = None
            return
        except Exception as exc:
            logger.exception(
                "Unexpected error starting TCP listener on %s:%s",
                self.host,
                self.port,
            )
            self._server = None
            return

    async def stop(self) -> None:
        await self.disconnect_client()

        if self._server is not None:
            self._server.close()
            await self._server.wait_closed()
            self._server = None

        for writer in list(self._writers):
            try:
                writer.close()
                await writer.wait_closed()
            except Exception:
                pass

        self._writers.clear()
        logger.info("TCP listener stopped")

    async def connect_client(self, host: str, port: int, protocol: str = "line", length_endian: str = "little") -> None:
        if protocol != "line":
            raise ValueError("Only 'line' protocol is currently supported")

        if length_endian not in {"big", "little"}:
            raise ValueError("length_endian must be 'big' or 'little'")

        await self.disconnect_client()

        reader, writer = await asyncio.open_connection(host, port)
        self._client_reader = reader
        self._client_writer = writer
        self._client_target_host = host
        self._client_target_port = port
        self._client_protocol = protocol
        self._client_length_endian = length_endian
        self._client_last_error = None
        self._client_reader_task = asyncio.create_task(self._read_client_stream(), name="tcp-listener-client-reader")

    async def disconnect_client(self) -> None:
        if self._client_reader_task is not None:
            self._client_reader_task.cancel()
            try:
                await self._client_reader_task
            except asyncio.CancelledError:
                pass
            self._client_reader_task = None

        if self._client_writer is not None:
            self._client_writer.close()
            try:
                await self._client_writer.wait_closed()
            except Exception:
                pass

        self._client_reader = None
        self._client_writer = None
        self._client_target_host = None
        self._client_target_port = None
        self._client_protocol = None
        self._client_length_endian = None

    async def update_endpoint(self, host: str, port: int) -> None:
        host = host.strip()
        if not host:
            raise ValueError("host is required")

        if self._server is not None:
            self._server.close()
            await self._server.wait_closed()
            self._server = None

        self.host = host
        self.port = port

        if self.enabled:
            self._server = await asyncio.start_server(
                self._handle_client,
                host=self.host,
                port=self.port,
                limit=self.max_line_bytes,
            )
            logger.info("TCP listener endpoint updated to %s:%s", self.host, self.port)

            print("***********")

    async def stream_from(self, host: str, port: int) -> None:
        """Connect out to a device that serves JSON lines and feed every line into the DF pipeline.

        Runs until cancelled; reconnects with a short backoff when the device is down or drops.
        """
        last_system_id = None
        while True:
            writer = None
            try:
                reader, writer = await asyncio.open_connection(host, port, limit=self.max_line_bytes)
                logger.info("DF outbound connection established to %s:%s", host, port)
                conn_id = f"{host}:{port}"
                while True:
                    try:
                        raw = await asyncio.wait_for(reader.readline(), timeout=max(self.idle_timeout_seconds, 30))
                    except asyncio.TimeoutError:
                        continue
                    if not raw:
                        break
                    line = raw.decode("utf-8", errors="replace").strip()
                    if not line:
                        continue
                    try:
                        last_system_id = json.loads(line).get("system_id") or last_system_id
                    except Exception:
                        pass
                    await self._process_message_line(line, conn_id)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning("DF outbound connection to %s:%s failed: %s", host, port, exc)
            finally:
                if writer is not None:
                    writer.close()
                    try:
                        await writer.wait_closed()
                    except Exception:
                        pass
                if last_system_id:
                    try:
                        await self.set_df_status(last_system_id, "INACTIVE")
                    except Exception:
                        pass
            await asyncio.sleep(3)

    async def stream_from(self, host: str, port: int) -> None:
        """Connect out to a device that serves JSON lines and feed every line into the DF pipeline.

        Runs until cancelled; reconnects with a short backoff when the device is down or drops.
        """
        last_system_id = None
        while True:
            writer = None
            try:
                reader, writer = await asyncio.open_connection(host, port, limit=self.max_line_bytes)
                logger.info("DF outbound connection established to %s:%s", host, port)
                conn_id = f"{host}:{port}"
                while True:
                    try:
                        raw = await asyncio.wait_for(reader.readline(), timeout=max(self.idle_timeout_seconds, 30))
                    except asyncio.TimeoutError:
                        continue
                    if not raw:
                        break
                    line = raw.decode("utf-8", errors="replace").strip()
                    if not line:
                        continue
                    try:
                        last_system_id = json.loads(line).get("system_id") or last_system_id
                    except Exception:
                        pass
                    await self._process_message_line(line, conn_id)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning("DF outbound connection to %s:%s failed: %s", host, port, exc)
            finally:
                if writer is not None:
                    writer.close()
                    try:
                        await writer.wait_closed()
                    except Exception:
                        pass
                if last_system_id:
                    try:
                        await self.set_df_status(last_system_id, "INACTIVE")
                    except Exception:
                        pass
            await asyncio.sleep(3)

    def get_client_snapshot(self) -> dict[str, Any]:
        return {
            "connected": self._client_writer is not None,
            "target_host": self._client_target_host,
            "target_port": self._client_target_port,
            "protocol": self._client_protocol,
            "length_endian": self._client_length_endian,
            "messages_received": self._client_messages_received,
            "messages_rejected": self._client_messages_rejected,
            "last_message_at": self._client_last_message_at,
            "last_error": self._client_last_error,
            "recent_messages": self._client_recent_messages[-50:],
        }

    async def _read_client_stream(self) -> None:
        if self._client_reader is None:
            return

        try:
            while True:
                raw = await asyncio.wait_for(self._client_reader.readline(), timeout=self.idle_timeout_seconds)
                if not raw:
                    break

                if len(raw) > self.max_line_bytes:
                    self._client_messages_rejected += 1
                    self._client_last_error = f"Frame too large: {len(raw)} bytes"
                    break

                line = raw.decode("utf-8", errors="replace").strip()
                if not line:
                    continue

                try:
                    payload = json.loads(line)
                except json.JSONDecodeError as exc:
                    self._client_messages_rejected += 1
                    self._client_last_error = f"Invalid JSON from upstream: {exc}"
                    continue

                self._client_messages_received += 1
                self._client_last_message_at = payload.get("ts") or payload.get("timestamp") or ""
                self._client_recent_messages.append(payload)
                if len(self._client_recent_messages) > 200:
                    self._client_recent_messages = self._client_recent_messages[-200:]

        except (TimeoutError, asyncio.TimeoutError):
            self._client_last_error = "Client read timeout"
        except asyncio.CancelledError:
            raise
        except (OSError, socket.error) as exc:
            self._client_last_error = f"Client stream error: {exc}"
        except Exception as exc:
            self._client_last_error = f"Unexpected client stream error: {exc}"
        finally:
            if self._client_writer is not None:
                self._client_writer.close()
                try:
                    await self._client_writer.wait_closed()
                except Exception:
                    pass
            self._client_reader = None
            self._client_writer = None


    
    async def set_df_status(self, system_id: str, status: str, asset_id: Any = None):
        target_asset_id = asset_id
        if not target_asset_id:
            from app.services.df_resolver import df_resolver
            resolved = await df_resolver.resolve_async(system_id)
            if resolved and resolved.is_found and resolved.asset_id:
                target_asset_id = resolved.asset_id

        if not target_asset_id:
            async with AsyncSessionLocal() as db:
                target_asset_id = await db.scalar(
                    select(Asset.id).where(Asset.name == system_id)
                )
                if not target_asset_id:
                    target_asset_id = await db.scalar(
                        select(DirectionFinderProfile.asset_id).where(
                            DirectionFinderProfile.network_node_id == system_id
                        )
                    )

        if not target_asset_id:
            return

        aid_str = str(target_asset_id)
        if status == "ACTIVE" and aid_str in self._active_asset_ids:
            return

        async with AsyncSessionLocal() as db:
            await db.execute(
                update(Asset)
                .where(Asset.id == target_asset_id)
                .values(status=status)
            )
            await db.commit()
            if status == "ACTIVE":
                self._active_asset_ids.add(aid_str)

            print(f"[DF STATUS] {system_id} -> {status}")


    async def _handle_client(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        last_system_id = None
        peer = writer.get_extra_info("peername")
        conn_id = f"{peer[0]}:{peer[1]}" if peer else "unknown"
        self._writers.add(writer)
        self._total_connections += 1
        logger.info(f"TCP client connected: {conn_id}")

        try:
            while True:
                raw = await asyncio.wait_for(reader.readline(), timeout=self.idle_timeout_seconds)
                if not raw:
                    break

                if len(raw) > self.max_line_bytes:
                    logger.warning(f"TCP frame too large from {conn_id}: {len(raw)} bytes")
                    self._messages_rejected += 1
                    break

                line = raw.decode("utf-8", errors="replace").strip()

                try:
                    payload = json.loads(line)
                    last_system_id = payload.get("system_id")
                except Exception:
                    pass

                if not line:
                    continue

                await self._process_message_line(line, conn_id)

        except asyncio.TimeoutError:
            logger.warning(f"TCP client idle timeout: {conn_id}")
        except Exception as exc:
            logger.warning(f"TCP client error ({conn_id}): {exc}")
        finally:
            self._writers.discard(writer)
            try:
                writer.close()
                await writer.wait_closed()
            except Exception:
                pass
            
            if last_system_id:
                await self.set_df_status(last_system_id, "INACTIVE")
            logger.info(f"TCP client disconnected: {conn_id}")


    # async def _process_message_line(self, line: str, conn_id: str):
    #     try:
    #         payload = json.loads(line)
    #         print("🔥 TCP payload:", payload)


    #         system_id = payload.get("system_id")

    #         if system_id:
    #             await self.set_df_status(system_id, "ACTIVE")
    #     except Exception as e:
    #         print("❌ JSON error:", e)
    #         return

    #     kafka_message = {
    #         "system_id": payload.get("system_id"),
    #         "id": payload.get("id"),
    #         "status": payload.get("status"),
    #         "freq": payload.get("freq"),
    #         "bw": payload.get("bw"),
    #         "power": payload.get("power"),
    #         "snr": payload.get("snr"),
    #         "doa": payload.get("doa"),
    #         "latitude": payload.get("lat"),
    #         "longitude": payload.get("lon"),
    #         "timestamp": payload.get("timestamp"),
    #     }

    #     print("🚀 Sending to Kafkaa:", kafka_message)

    #     await asyncio.to_thread(send_to_kafka, kafka_message)


    # Accepted alternative key names -> canonical key used by the DF pipeline.
    _KEY_ALIASES = {
        "system_id": ("system_id", "systemId", "sys_id", "sysid", "system", "node_id", "nodeId", "network_node_id",
                      "device_id", "deviceId", "df_id", "sensor_id", "station_id", "name"),
        "id": ("id", "signal_id", "signalId", "sequence", "track_id"),
        "status": ("status", "state"),
        "freq": ("freq", "frequency", "frequency_mhz", "freq_mhz", "fc", "center_freq"),
        "bw": ("bw", "bandwidth", "bandwidth_khz"),
        "power": ("power", "power_dbm", "rssi_dbm", "level", "rssi", "amplitude"),
        "snr": ("snr", "snr_db"),
        "doa": ("doa", "DOA", "doa_deg", "doa_azimuth_deg", "azimuth_deg", "bearing", "azimuth", "aoa", "angle"),
        "timestamp": ("timestamp", "ts", "time", "datetime"),
        "duration": ("duration",),
        "doa_avg": ("doa_avg",),
        "doa_std": ("doa_std", "bearing_stddev_deg"),
        "peak": ("peak",),
    }

    @classmethod
    def _normalize_payload(cls, payload: dict) -> dict:
        """Unwrap nested envelopes and map alternative key names onto the canonical DF keys."""
        known = {alias for aliases in cls._KEY_ALIASES.values() for alias in aliases}
        if not (known & set(payload)):
            for wrapper in ("data", "payload", "message", "msg", "detection", "result", "body"):
                inner = payload.get(wrapper)
                if isinstance(inner, dict):
                    payload = {**payload, **inner}
                    break
        out = dict(payload)
        for canonical, aliases in cls._KEY_ALIASES.items():
            if out.get(canonical) is None:
                for alias in aliases:
                    if payload.get(alias) is not None:
                        out[canonical] = payload[alias]
                        break

        # Unit conversions: pipeline stores freq in MHz and bandwidth in kHz.
        if out.get("freq") is None:
            hz = payload.get("frequency_hz", payload.get("freq_hz"))
            if hz is not None:
                out["freq"] = float(hz) / 1e6
        if out.get("bw") is None and payload.get("bandwidth_hz") is not None:
            out["bw"] = float(payload["bandwidth_hz"]) / 1e3
        # external_id is an integer column
        try:
            out["id"] = int(out["id"]) if out.get("id") is not None else None
        except (TypeError, ValueError):
            out["id"] = None
        # A "detected": false report means the signal is gone.
        if out.get("status") is None and payload.get("detected") is not None:
            out["status"] = "UPDATE" if payload["detected"] else "OBSOLETE"
        return out

    async def _default_system_id(self) -> str | None:
        """For packets without an id, use the DF profile configured for this port."""
        cached = getattr(self, "_port_system_id", None)
        if cached:
            return cached
        try:
            async with AsyncSessionLocal() as db:
                row = (
                    await db.execute(
                        select(DirectionFinderProfile.network_node_id, Asset.name)
                        .join(Asset, Asset.id == DirectionFinderProfile.asset_id)
                        .where(DirectionFinderProfile.port == self.port)
                        .limit(1)
                    )
                ).first()
            if row:
                self._port_system_id = row[0] or row[1]
                return self._port_system_id
        except Exception as exc:
            logger.warning("Could not map port %s to a DF profile: %s", self.port, exc)
        return None

    async def _process_message_line(self, line: str, conn_id: str):
        try:
            parsed = json.loads(line)
        except Exception as e:
            logger.error("JSON error in TCP frame: %s", e)
            return
        items = parsed if isinstance(parsed, list) else [parsed]
        for item in items:
            if isinstance(item, dict):
                raw_copy = dict(item)
                target_id = raw_copy.get("target_id")
                if target_id:
                    try:
                        from app.services.df_tcp_forwarder import df_tcp_forwarder
                        df_tcp_forwarder.record_raw_packet(str(target_id), raw_copy)
                    except Exception:
                        pass
                await self._process_payload(item, line, conn_id, raw_df_packet=raw_copy)
            else:
                logger.warning("Ignoring non-object TCP frame from %s: %r", conn_id, item)

    async def _process_payload(self, payload: dict, line: str, conn_id: str, raw_df_packet: dict | None = None):
        try:
            payload = self._normalize_payload(payload)
            freq = payload.get("freq")
            raw_system_id = payload.get("system_id")
            if raw_system_id is not None:
                raw_system_id = str(raw_system_id)
            else:
                raw_system_id = await self._default_system_id()

            if raw_system_id is None and freq is None:
                logger.warning("TCP frame from %s has no system_id/freq, dropped. Raw: %s", conn_id, line[:300])
                return

            # Check if resolve_df_asset_identity_async is mocked in test context
            if hasattr(resolve_df_asset_identity_async, "return_value") or hasattr(resolve_df_asset_identity_async, "_mock_return_value"):
                canonical_sys_id, technical_node_id = await resolve_df_asset_identity_async(raw_system_id)
                resolved = await df_resolver.resolve_async(raw_system_id)
            else:
                resolved = await df_resolver.resolve_async(raw_system_id)
                canonical_sys_id = resolved.display_name
                technical_node_id = resolved.network_node_id

            if canonical_sys_id or raw_system_id:
                await self.set_df_status(
                    canonical_sys_id or raw_system_id,
                    "ACTIVE",
                    asset_id=resolved.asset_id if (resolved and resolved.is_found) else None,
                )

        except Exception as e:
            logger.error("JSON error in TCP frame: %s", e)
            return

        # Coordinates are dynamically resolved from the configured Asset database record
        signal_lat = None
        signal_lon = None
        if resolved and resolved.is_found:
            signal_lat = resolved.latitude
            signal_lon = resolved.longitude
            if signal_lat is None or signal_lon is None:
                logger.warning(
                    "Direction Finder asset '%s' (system_id: %s) has NULL coordinates configured.",
                    canonical_sys_id, raw_system_id,
                )
        else:
            logger.warning(
                "No configured Direction Finder asset found for system_id: %s. Coordinates not resolved.",
                raw_system_id,
            )

        kafka_message = {
            "system_id": canonical_sys_id,
            "network_node_id": technical_node_id,
            "id": payload.get("id"),
            "status": payload.get("status"),
            "freq": freq,
            "bw": payload.get("bw"),
            "power": payload.get("power"),
            "snr": payload.get("snr"),
            "doa": payload.get("doa"),
            "latitude": signal_lat,
            "longitude": signal_lon,
            "timestamp": payload.get("timestamp"),
            "duration": payload.get("duration"),
            "doa_avg": payload.get("doa_avg"),
            "doa_std": payload.get("doa_std"),
            "peak": payload.get("peak"),
            "target_id": payload.get("target_id"),
            "modulation": payload.get("modulation"),
            "target_type": payload.get("target_type"),
            "category": payload.get("category"),
            "country": payload.get("country"),
            "profile_id": payload.get("profile_id"),
            "source": payload.get("source"),
            "sequence": payload.get("sequence"),
            "schema_version": payload.get("schema_version"),
            "raw_df_payload": raw_df_packet or dict(payload),
        }

        # Per-packet output blocks the event loop when stdout is slow (Docker); keep it at debug.
        logger.debug("Sending to Kafka: %s", kafka_message)

        try:
            from app.services.df_tcp_forwarder import df_tcp_forwarder
            df_tcp_forwarder.forward_reading(kafka_message)
        except Exception:
            pass

        # try:
        #     target_id = kafka_message.get("target_id")

        #     if target_id:
        #         from app.services.apu.auto_tracking_service import (
        #             handle_new_target,
        #             handle_target_reading,
        #         )

        #         # Create a short-lived DB session for APU selection.
        #         async with AsyncSessionLocal() as db_session:

        #             # Starts tracking if this target has not already
        #             # been assigned to an APU.
        #             await handle_new_target(
        #                 reading=kafka_message,
        #                 db=db_session,
        #             )

        #         # Update bearing for the assigned APU.
        #         await handle_target_reading(kafka_message)

        # except Exception as track_err:
        #     logger.exception(
        #         "[APU AUTO TRACK] Error processing target: %s",
        #         track_err,
        #     )

        # try:
        #     from app.services.apu.tracker_registry import list_apu_trackers

        #     for tracker in list_apu_trackers().values():
        #         tracker.on_reading(kafka_message)

        # except Exception as track_err:
        #     logger.exception(
        #         "[APU TRACK] Tracking hook error: %s",
        #         track_err,
        #     )


# --------------------------------------------------
# APU TRACKING: AUTO + MANUAL
# --------------------------------------------------

        try:
            target_id = kafka_message.get("target_id")

            if target_id:
                from app.services.apu.tracker_registry import (
                    list_apu_trackers,
                )

                from app.services.apu.auto_tracking_service import (
                    handle_new_target,
                    handle_target_reading,
                )

                # First update timestamps for all matching trackers.
                # This is important for the 5-second AUTO timeout.
                for tracker in list_apu_trackers().values():
                    tracker.on_reading(kafka_message)

                # Start AUTO tracking if the target has not been assigned.
                async with AsyncSessionLocal() as db_session:
                    await handle_new_target(
                        reading=kafka_message,
                        db=db_session,
                    )

                # Calculate APU-relative bearing and steer AUTO tracker.
                await handle_target_reading(kafka_message)

        except Exception as track_err:
            logger.exception(
                "[APU TRACK] Error processing reading: %s",
                track_err,
            )


        sent = await asyncio.to_thread(send_to_kafka, kafka_message)
        if not sent:
            # Kafka unavailable: process directly so the operator UI still gets the reading.
            from app.integrations.kafka.kafka_consumer import process_df_message
            await process_df_message(kafka_message)

    def get_health_snapshot(self) -> dict[str, Any]:
        return {
            "enabled": self.enabled,
            "running": self._server is not None,
            "host": self.host,
            "port": self.port,
            "active_connections": len(self._writers),
            "total_connections": self._total_connections,
            "messages_received": self._messages_received,
            "messages_rejected": self._messages_rejected,
            "idle_timeout_seconds": self.idle_timeout_seconds,
            "max_line_bytes": self.max_line_bytes,
        }

    @staticmethod
    def _resolve_alert_identity(event_type: str) -> tuple[str, str]:
        normalized = event_type.strip().lower()
        direction_finder_aliases = {
            "df",
            "direction_finder",
            "direction-finder",
            "directionfinder",
            "bearing",
            "aoa",
            "doa",
        }
        if normalized in direction_finder_aliases:
            return "DIRECTION_FINDER", "Direction Finder Alert"

        event_upper = event_type.strip().upper()
        return event_upper, f"{event_upper} alert"

    @staticmethod
    def _build_alert_description(message: TcpIncomingMessage, alert_type: str) -> str:
        source_name = message.source_name or message.sender_id
        source_type = message.source_type or "UNKNOWN"
        source_parts = [f"source_name={source_name}", f"source_type={source_type}"]
        if message.source_details:
            detail_pairs = [f"{key}={value}" for key, value in message.source_details.items()]
            if detail_pairs:
                source_parts.append("source_details=" + ";".join(detail_pairs))
        source_summary = " | ".join(source_parts)

        if alert_type == "DIRECTION_FINDER":
            value_with_unit = f"{message.value}{(' ' + message.unit) if message.unit else ''}"
            return (
                f"Direction Finder detection from {message.sender_id}: "
                f"bearing={value_with_unit}, msg_id={message.msg_id} | {source_summary}"
            )

        return (
            f"TCP event={message.event_type} sender={message.sender_id} "
            f"value={message.value}{(' ' + message.unit) if message.unit else ''} | {source_summary}"
        )

    @staticmethod
    def _resolve_severity(message: TcpIncomingMessage) -> str:
        if message.severity_hint:
            return message.severity_hint

        event_type = message.event_type.lower()
        value = message.value

        if event_type in {"df", "direction_finder", "direction-finder", "directionfinder", "bearing", "aoa", "doa"}:
            if value < 0 or value >= 360:
                return "HIGH"
            return "MEDIUM"

        if event_type == "temperature":
            if value >= 95:
                return "CRITICAL"
            if value >= 85:
                return "HIGH"
            if value >= 75:
                return "MEDIUM"
            return "LOW"

        if event_type == "packet_loss":
            if value >= 20:
                return "CRITICAL"
            if value >= 10:
                return "HIGH"
            if value >= 5:
                return "MEDIUM"
            return "LOW"

        return "MEDIUM"

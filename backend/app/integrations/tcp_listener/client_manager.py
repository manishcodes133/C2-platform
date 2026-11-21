"""
DF TCP Client Manager
=====================
Maintains persistent outbound TCP client connections to remote Direction Finder devices
configured in the database (via primary_ipv4 and port).

When an asset is added or modified in the Admin UI, this service dynamically starts
or updates the TCP connection to stream data, verifies whether data is actively arriving,
updates asset status to ACTIVE/INACTIVE, and pipes frames into the DF intelligence pipeline.
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
import json
import os
from typing import Any
import uuid

from sqlalchemy import select

from app.config import settings
from app.database import AsyncSessionLocal
from app.integrations.tcp_listener.service import TcpListenerService
from app.logging_config import logger
from app.models import Asset, DirectionFinderProfile


def _connect_host(host: str) -> str:
    """Host to actually dial. Inside Docker, 127.0.0.1/localhost is the container itself, so a
    DF configured on the loopback address is reached through the Docker host instead."""
    if os.getenv("RUNNING_IN_DOCKER", "").strip().lower() in ("1", "true", "yes") and host.lower() in (
        "127.0.0.1",
        "localhost",
        "::1",
    ):
        return os.getenv("DOCKER_HOST_ALIAS", "host.docker.internal")
    return host


class DfTcpClientManager:
    def __init__(
        self,
        idle_timeout_seconds: int = 5,
        max_line_bytes: int = 16384,
        auth_token: str | None = None,
    ):
        self.idle_timeout_seconds = idle_timeout_seconds
        self.max_line_bytes = max_line_bytes
        # Sent (plus LF) right after connecting, for sources that require it. Never logged.
        self.auth_token = (settings.DF_TCP_TOKEN if auth_token is None else auth_token).strip()
        self._running = False
        self._tasks: dict[str, asyncio.Task] = {}
        self._stats: dict[str, dict[str, Any]] = {}
        self._foreign_ids: dict[str, set[str]] = {}
        self._listener_helper = TcpListenerService(
            enabled=True,
            host="127.0.0.1",
            port=0,
            idle_timeout_seconds=idle_timeout_seconds,
            max_line_bytes=max_line_bytes,
        )

    async def start(self) -> None:
        if self._running:
            return
        self._running = True
        logger.info("[DF TCP CLIENT MANAGER] Starting DF TCP Client Manager...")
        await self.sync_from_database()

    async def stop(self) -> None:
        self._running = False
        logger.info("[DF TCP CLIENT MANAGER] Stopping DF TCP Client Manager...")
        for key, task in list(self._tasks.items()):
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass
        self._tasks.clear()

    def sync_from_database_background(self) -> None:
        """Fire-and-forget sync triggered by admin asset create/update/delete."""
        try:
            loop = asyncio.get_running_loop()
            loop.create_task(self.sync_from_database())
        except RuntimeError:
            pass

    async def sync_from_database(self) -> None:
        """Fetch all DF profiles from DB and start/update client connection workers."""
        if not self._running:
            return

        active_keys: set[str] = set()

        try:
            async with AsyncSessionLocal() as session:
                stmt = (
                    select(
                        Asset.id.label("asset_id"),
                        Asset.name.label("asset_name"),
                        DirectionFinderProfile.id.label("profile_id"),
                        DirectionFinderProfile.primary_ipv4,
                        DirectionFinderProfile.port,
                        DirectionFinderProfile.network_node_id,
                    )
                    .join(DirectionFinderProfile, DirectionFinderProfile.asset_id == Asset.id)
                    .where(DirectionFinderProfile.port.isnot(None))
                )
                rows = (await session.execute(stmt)).all()

            # IDs claimed by each asset, grouped by endpoint, so a device shared by several
            # assets can be demultiplexed by station_id.
            endpoint_ids: dict[tuple[str, int], dict[str, set[str]]] = {}
            for row in rows:
                key = ((row.primary_ipv4 or "").strip(), row.port)
                ids = {str(i) for i in (row.network_node_id, row.asset_name) if i}
                endpoint_ids.setdefault(key, {})[str(row.asset_id)] = ids

            for row in rows:
                raw_host = (row.primary_ipv4 or "").strip()
                port = row.port

                # We connect to valid remote hosts. If 0.0.0.0 or empty, it's a server listener, not an outbound client.
                if not raw_host or raw_host == "0.0.0.0" or not port:
                    continue

                asset_id_str = str(row.asset_id)
                active_keys.add(asset_id_str)
                self._foreign_ids[asset_id_str] = set().union(
                    *(ids for aid, ids in endpoint_ids[(raw_host, port)].items() if aid != asset_id_str)
                )

                # Check if already running for this target
                existing_stat = self._stats.get(asset_id_str)
                if (
                    existing_stat
                    and existing_stat.get("host") == raw_host
                    and existing_stat.get("port") == port
                    and asset_id_str in self._tasks
                    and not self._tasks[asset_id_str].done()
                ):
                    continue

                # Stop previous task if host/port changed
                if asset_id_str in self._tasks:
                    self._tasks[asset_id_str].cancel()
                    try:
                        await self._tasks[asset_id_str]
                    except asyncio.CancelledError:
                        pass
                    self._tasks.pop(asset_id_str, None)

                # Launch connection worker
                task = asyncio.create_task(
                    self._device_loop(
                        asset_id=asset_id_str,
                        name=row.asset_name or f"DF-{row.network_node_id or port}",
                        host=raw_host,
                        port=int(port),
                        network_node_id=str(row.network_node_id or row.asset_name or ""),
                    ),
                    name=f"df-tcp-client-{asset_id_str}",
                )
                self._tasks[asset_id_str] = task

            # Cancel tasks for removed assets
            for key in list(self._tasks.keys()):
                if key not in active_keys:
                    self._tasks[key].cancel()
                    try:
                        await self._tasks[key]
                    except asyncio.CancelledError:
                        pass
                    self._tasks.pop(key, None)
                    self._stats.pop(key, None)
                    self._foreign_ids.pop(key, None)

        except Exception as exc:
            logger.error("[DF TCP CLIENT MANAGER] Error syncing from database: %s", exc)

    async def _device_loop(
        self,
        asset_id: str,
        name: str,
        host: str,
        port: int,
        network_node_id: str,
    ) -> None:
        """Continuous reconnection loop streaming DF telemetry from remote TCP device."""
        self._stats[asset_id] = {
            "asset_id": asset_id,
            "name": name,
            "host": host,
            "port": port,
            "network_node_id": network_node_id,
            "connected": False,
            "packets_received": 0,
            "last_packet_at": None,
            "connected_at": None,
            "last_error": None,
            "reconnect_count": 0,
        }
        st = self._stats[asset_id]

        while self._running:
            st["connected"] = False
            writer: asyncio.StreamWriter | None = None
            try:
                logger.info("[DF TCP CLIENT] Connecting to %s at %s:%s...", name, host, port)
                reader, writer = await asyncio.wait_for(
                    asyncio.open_connection(_connect_host(host), port),
                    timeout=5.0,
                )
            except (ConnectionRefusedError, OSError, asyncio.TimeoutError) as exc:
                st["last_error"] = str(exc)
                st["reconnect_count"] += 1
                logger.warning(
                    f"[DF TCP CLIENT] Could not connect to {name} at {_connect_host(host)}:{port}: "
                    f"{exc!r}. Retrying in 5s..."
                )
                await self._listener_helper.set_df_status(network_node_id or name, "INACTIVE", asset_id=asset_id)
                await asyncio.sleep(5.0)
                continue
            except asyncio.CancelledError:
                break
            except Exception as exc:
                st["last_error"] = str(exc)
                logger.exception("[DF TCP CLIENT] Unexpected connection error for %s: %s", name, exc)
                await asyncio.sleep(5.0)
                continue

            if self.auth_token:
                try:
                    writer.write(self.auth_token.encode("utf-8") + b"\n")
                    await asyncio.wait_for(writer.drain(), timeout=5.0)
                except (OSError, asyncio.TimeoutError) as exc:
                    st["last_error"] = f"Could not send auth token: {exc}"
                    st["reconnect_count"] += 1
                    writer.close()
                    await asyncio.sleep(5.0)
                    continue

            st["connected"] = True
            st["last_error"] = None
            st["connected_at"] = datetime.now(timezone.utc).isoformat()
            logger.info("[DF TCP CLIENT] [+] Connected to %s (%s:%s). Streaming DF data...", name, host, port)
            await self._listener_helper.set_df_status(network_node_id or name, "ACTIVE", asset_id=asset_id)

            try:
                while self._running:
                    raw = await reader.readline()
                    if not raw:
                        logger.warning("[DF TCP CLIENT] Remote host %s (%s:%s) closed stream.", name, host, port)
                        break

                    if len(raw) > self.max_line_bytes:
                        logger.warning("[DF TCP CLIENT] Frame too large from %s: %d bytes", name, len(raw))
                        continue

                    line = raw.decode("utf-8", errors="replace").strip()
                    if not line:
                        continue

                    try:
                        payload = json.loads(line)
                    except json.JSONDecodeError as exc:
                        st["last_error"] = f"Invalid JSON: {exc}"
                        continue

                    # Skip packets that belong to another asset configured on the same device
                    station_id = payload.get("station_id")
                    if station_id and str(station_id) in self._foreign_ids.get(asset_id, set()):
                        continue

                    # Ensure system_id is present so df_resolver and DFContext can route it
                    if not payload.get("system_id"):
                        payload["system_id"] = network_node_id or name

                    st["packets_received"] += 1
                    st["last_packet_at"] = datetime.now(timezone.utc).isoformat()
                    # Per-packet logging blocks the event loop when stdout is slow (Docker); keep it at debug.
                    logger.debug("[DF TCP CLIENT] Received #%d from %s (%s:%s): DOA=%s Freq=%sMHz",
                                 st["packets_received"], name, host, port, payload.get("doa"), payload.get("freq"))

                    # Push to DF processing pipeline (coordinate enrichment -> DB -> WebSocket /ws/rf)
                    await self._listener_helper._process_message_line(
                        json.dumps(payload),
                        f"{host}:{port}",
                    )

            except asyncio.CancelledError:
                break
            except Exception as exc:
                st["last_error"] = str(exc)
                logger.warning("[DF TCP CLIENT] Stream interrupted for %s (%s:%s): %s", name, host, port, exc)
            finally:
                st["connected"] = False
                if writer is not None:
                    try:
                        writer.close()
                        await writer.wait_closed()
                    except Exception:
                        pass
                await self._listener_helper.set_df_status(network_node_id or name, "INACTIVE", asset_id=asset_id)
                if self._running:
                    await asyncio.sleep(3.0)

    def get_device_status(self) -> list[dict[str, Any]]:
        """Return real-time connection and telemetry statistics for all managed devices."""
        return list(self._stats.values())


df_tcp_client_manager = DfTcpClientManager()

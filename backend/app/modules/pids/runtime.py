"""
PIDS runtime — process-wide singleton wiring the NMI client, event
processor, and settings together. Started from ``app.main`` at FastAPI
startup and stopped at shutdown.
"""

from __future__ import annotations

import asyncio
import logging
import gc
from typing import Optional

from .client import NMIClient
from .config import PIDSSettings, load_settings
from .services.event_processor import EventProcessor

logger = logging.getLogger(__name__)


class PIDSRuntime:
    """Lifecycle owner for the PIDS module."""

    def __init__(self) -> None:
        self._settings: PIDSSettings = load_settings()
        self._processor: EventProcessor = EventProcessor(
            network_manager_id=self._settings.unit_id
        )
        self._client: NMIClient = NMIClient(self._settings, self._processor)

    @property
    def settings(self) -> PIDSSettings:
        return self._settings

    @property
    def client(self) -> NMIClient:
        return self._client

    def snapshot(self) -> dict:
        return self._client.snapshot()

    async def _monitor(self) -> None:
        while not self._client._stop.is_set():
            await asyncio.sleep(10)
            stats = self._client._stats
            import psutil
            import os
            try:
                process = psutil.Process(os.getpid())
                mem_mb = process.memory_info().rss / 1024 / 1024
                open_fds = len(process.open_files()) if hasattr(process, 'open_files') else 0
            except:
                mem_mb = 0
                open_fds = 0
                
            tasks = len(asyncio.all_tasks())
            from .websocket import broadcaster
            
            logger.debug(
                "pids.runtime.health unit=%d mem_mb=%.1f tasks=%d fds=%d ws=%d state=%s rx=%d errors=%d reconnects=%d",
                self._settings.unit_id,
                mem_mb,
                tasks,
                open_fds,
                broadcaster.connection_count,
                self._client._state.name,
                stats.frames_received,
                stats.parse_errors,
                stats.reconnect_attempts,
            )

    async def start(self) -> None:
        logger.info(
            "pids.runtime.start host=%s port=%d unit=%d enabled=%s",
            self._settings.host,
            self._settings.port,
            self._settings.unit_id,
            self._settings.enabled,
        )
        await self._client.start()
        self._monitor_task = asyncio.create_task(self._monitor())

    async def stop(self) -> None:
        if hasattr(self, '_monitor_task'):
            self._monitor_task.cancel()
        logger.info("pids.runtime.stop")
        await self._client.stop()

    async def reconfigure(self, host: str | None, unit_id: int | None) -> PIDSSettings:
        """Hot-swap host/unit id. Restarts the TCP client."""
        cur = self._settings
        new = PIDSSettings(
            enabled=cur.enabled,
            host=host if host is not None else cur.host,
            unit_id=unit_id if unit_id is not None else cur.unit_id,
            connect_timeout_seconds=cur.connect_timeout_seconds,
            heartbeat_interval_seconds=cur.heartbeat_interval_seconds,
            heartbeat_ack_timeout_seconds=cur.heartbeat_ack_timeout_seconds,
            reconnect_min_seconds=cur.reconnect_min_seconds,
            reconnect_max_seconds=cur.reconnect_max_seconds,
            read_buffer_bytes=cur.read_buffer_bytes,
            initial_devc_query_delay_seconds=cur.initial_devc_query_delay_seconds,
        )
        await self._client.stop()
        self._settings = new
        self._processor = EventProcessor(network_manager_id=new.unit_id)
        self._client = NMIClient(new, self._processor)
        await self._client.start()
        return new


runtime: Optional[PIDSRuntime] = None


def get_runtime() -> PIDSRuntime:
    """Return the module-wide singleton, creating it on first access."""
    global runtime
    if runtime is None:
        runtime = PIDSRuntime()
    return runtime

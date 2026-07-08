"""
PIDS runtime — process-wide singleton wiring the NMI client, event
processor, and settings together. Started from ``app.main`` at FastAPI
startup and stopped at shutdown.
"""

from __future__ import annotations

import logging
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

    async def start(self) -> None:
        logger.info(
            "pids.runtime.start host=%s port=%d unit=%d enabled=%s",
            self._settings.host,
            self._settings.port,
            self._settings.unit_id,
            self._settings.enabled,
        )
        await self._client.start()

    async def stop(self) -> None:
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

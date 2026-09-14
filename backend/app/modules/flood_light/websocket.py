"""
Flood Light WebSocket Broadcaster.

Per-module singleton WebSocket fan-out — follows the PIDSBroadcaster pattern
exactly. Clients connect to ``/api/flood-light/ws`` and receive all
``flood_light.*`` events.

Message envelope:
    {"type": "flood_light.<event>", "payload": {...}}

Event types emitted:
    flood_light.light_state        — individual light telemetry update
    flood_light.gateway_status     — gateway heartbeat / status change
    flood_light.command_ack        — MQTT command acknowledgement
    flood_light.group_state        — group provisioning / state update
"""

from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime
from typing import Any
from uuid import UUID

from fastapi import WebSocket

logger = logging.getLogger(__name__)


def _json_default(value: Any) -> Any:
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, UUID):
        return str(value)
    raise TypeError(f"not serialisable: {type(value).__name__}")


class FloodLightBroadcaster:
    """Thread-safe (single event loop) WebSocket fan-out for the Flood Light module."""

    _instance: "FloodLightBroadcaster | None" = None

    def __new__(cls) -> "FloodLightBroadcaster":
        if cls._instance is None:
            inst = super().__new__(cls)
            inst._connections: set[WebSocket] = set()
            inst._lock: asyncio.Lock = asyncio.Lock()
            cls._instance = inst
        return cls._instance

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._connections.add(websocket)
        logger.info(
            "flood_light.ws.connect count=%d", len(self._connections)
        )

    async def disconnect(self, websocket: WebSocket) -> None:
        async with self._lock:
            self._connections.discard(websocket)
        logger.info(
            "flood_light.ws.disconnect count=%d", len(self._connections)
        )

    @property
    def connection_count(self) -> int:
        return len(self._connections)

    async def broadcast(self, event_type: str, payload: dict[str, Any]) -> None:
        """Send an envelope to every connected Flood Light WebSocket client."""
        message = json.dumps(
            {"type": event_type, "payload": payload},
            default=_json_default,
        )
        async with self._lock:
            targets = list(self._connections)

        stale: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_text(message)
            except Exception as exc:
                logger.debug("flood_light.ws.send_failed error=%s", exc)
                stale.append(ws)

        if stale:
            async with self._lock:
                for ws in stale:
                    self._connections.discard(ws)


# Module-level singleton
broadcaster = FloodLightBroadcaster()

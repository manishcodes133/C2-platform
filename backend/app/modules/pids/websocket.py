"""
PIDS WebSocket broadcaster.

Follows the exact pattern used by the VMS module: a singleton
:class:`PIDSBroadcaster` keeps a set of WebSocket connections and pushes
domain events as JSON. The frontend module (``useWebSocket``) opens one
connection per browser tab; server-side broadcast is fan-out only.

Message envelope:
    {"type": "pids.<event>", "payload": {...}}
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from datetime import datetime
from typing import Any
from uuid import UUID

from fastapi import WebSocket

from .events import packet_timing_ctx

logger = logging.getLogger(__name__)


def _json_default(value: Any) -> Any:
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, UUID):
        return str(value)
    raise TypeError(f"not serialisable: {type(value).__name__}")


class PIDSBroadcaster:
    """Thread-safe (single event loop) WebSocket fan-out."""

    _instance: "PIDSBroadcaster | None" = None

    def __new__(cls) -> "PIDSBroadcaster":
        if cls._instance is None:
            inst = super().__new__(cls)
            inst._connections = set()      # type: ignore[attr-defined]
            inst._lock = asyncio.Lock()    # type: ignore[attr-defined]
            cls._instance = inst
        return cls._instance

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._connections.add(websocket)
        logger.info("pids.ws.connect count=%d", len(self._connections))

    async def disconnect(self, websocket: WebSocket) -> None:
        async with self._lock:
            self._connections.discard(websocket)
        logger.info("pids.ws.disconnect count=%d", len(self._connections))

    @property
    def connection_count(self) -> int:
        return len(self._connections)

    async def broadcast(self, event_type: str, payload: dict[str, Any]) -> None:
        """Send an envelope to every connected client."""
        t0 = time.perf_counter()
        message = json.dumps(
            {"type": event_type, "payload": payload},
            default=_json_default,
        )
        # Snapshot to avoid mutating while iterating
        async with self._lock:
            targets = list(self._connections)
        stale: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_text(message)
            except Exception as exc:                        # noqa: BLE001
                logger.debug("pids.ws.send_failed error=%s", exc)
                stale.append(ws)
        if stale:
            async with self._lock:
                for ws in stale:
                    self._connections.discard(ws)
                    
        timing = packet_timing_ctx.get()
        if timing:
            timing.t_broadcast += (time.perf_counter() - t0) * 1000.0


broadcaster = PIDSBroadcaster()

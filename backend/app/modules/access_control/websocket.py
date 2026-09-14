"""
Access Control WebSocket broadcaster.

Per-module singleton fan-out, following the PIDSBroadcaster / FloodLight
pattern exactly. Clients connect to ``/api/access-control/ws`` and receive
every ``access_control.*`` event.

Envelope:
    {"type": "access_control.<event>", "payload": {...}}

Events emitted:
    access_control.door_state   - a door's lock/sensor/alarm state changed
    access_control.access_event - a new punch or operator action was logged
    access_control.zone_state   - a zone command changed many doors at once
    access_control.kpis         - refreshed KPI counters
    access_control.sync_status  - poller ran (or failed)
"""

from __future__ import annotations

import asyncio
import json
import logging
from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from fastapi import WebSocket

logger = logging.getLogger(__name__)

EVENT_DOOR_STATE = "access_control.door_state"
EVENT_ACCESS_EVENT = "access_control.access_event"
EVENT_ZONE_STATE = "access_control.zone_state"
EVENT_KPIS = "access_control.kpis"
EVENT_SYNC_STATUS = "access_control.sync_status"


def _json_default(value: Any) -> Any:
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, Decimal):
        return float(value)
    raise TypeError(f"not serialisable: {type(value).__name__}")


class AccessControlBroadcaster:
    """Thread-safe (single event loop) WebSocket fan-out for Access Control."""

    _instance: "AccessControlBroadcaster | None" = None

    def __new__(cls) -> "AccessControlBroadcaster":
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
        logger.info("access_control.ws.connect count=%d", len(self._connections))

    async def disconnect(self, websocket: WebSocket) -> None:
        async with self._lock:
            self._connections.discard(websocket)
        logger.info("access_control.ws.disconnect count=%d", len(self._connections))

    @property
    def connection_count(self) -> int:
        return len(self._connections)

    async def broadcast(self, event_type: str, payload: Any) -> None:
        """Send an envelope to every connected client, dropping dead sockets.

        Never raises: a broken client socket must not fail the command or the
        poller run that triggered the broadcast.
        """
        if not self._connections:
            return

        try:
            message = json.dumps(
                {"type": event_type, "payload": payload}, default=_json_default
            )
        except TypeError:
            logger.exception(
                "access_control.ws.serialise_failed type=%s", event_type
            )
            return

        async with self._lock:
            targets = list(self._connections)

        dead: list[WebSocket] = []
        for socket in targets:
            try:
                await socket.send_text(message)
            except Exception:                      # noqa: BLE001 — client gone
                dead.append(socket)

        if dead:
            async with self._lock:
                for socket in dead:
                    self._connections.discard(socket)
            logger.info(
                "access_control.ws.pruned dropped=%d remaining=%d",
                len(dead), len(self._connections),
            )


broadcaster = AccessControlBroadcaster()

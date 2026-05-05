"""
VehicleConnectionManager
========================
Manages active WebSocket connections for the /ws/vehicles endpoint.

- Tracks connected clients in a set
- Guards every send with a WebSocketState check before attempting
- Catches WebSocketDisconnect and generic send errors separately
- Removes dead connections without modifying the set during iteration
"""

import logging
from typing import Set

from fastapi import WebSocket
from starlette.websockets import WebSocketDisconnect, WebSocketState

logger = logging.getLogger(__name__)


class VehicleConnectionManager:
    def __init__(self) -> None:
        self._clients: Set[WebSocket] = set()

    # ------------------------------------------------------------------
    # Lifecycle
    # ------------------------------------------------------------------

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self._clients.add(ws)
        logger.debug("Vehicle WS connected. active=%d", len(self._clients))

    def disconnect(self, ws: WebSocket) -> None:
        self._clients.discard(ws)
        logger.debug("Vehicle WS removed. active=%d", len(self._clients))

    # ------------------------------------------------------------------
    # Broadcast to all active clients
    # ------------------------------------------------------------------

    async def broadcast(self, payload: list) -> None:
        dead: list[WebSocket] = []

        for ws in list(self._clients):
            if ws.client_state != WebSocketState.CONNECTED:
                dead.append(ws)
                continue
            try:
                await ws.send_json(payload)
            except WebSocketDisconnect:
                dead.append(ws)
            except Exception as exc:
                logger.debug("Vehicle WS send error (%s); dropping client.", exc)
                dead.append(ws)

        for ws in dead:
            self.disconnect(ws)

    @property
    def connection_count(self) -> int:
        return len(self._clients)


# Singleton — imported by main.py
vehicle_ws_manager = VehicleConnectionManager()

"""
Signal Stream Hub

Dedicated high-rate WebSocket broadcast manager for real-time RF signal streaming.
Provides hardware-independent broadcast capabilities for structured FFT frames,
keeping high-frequency spectrum feeds isolated from unrelated system WebSockets.
"""

import asyncio
import logging
from typing import Any, Dict, Optional, Set

from fastapi import WebSocket

logger = logging.getLogger(__name__)


class SignalStreamHub:
    """
    Dedicated websocket hub for high-rate signal streaming.
    Kept separate from the global websocket manager to avoid broadcasting
    signal packets to unrelated websocket endpoints (alerts, rf-data, etc).
    """

    def __init__(self) -> None:
        self._connections: Set[WebSocket] = set()
        try:
            self.loop: Optional[asyncio.AbstractEventLoop] = asyncio.get_event_loop()
        except RuntimeError:
            self.loop = None

    async def connect(self, websocket: WebSocket) -> None:
        """Accept and register new streaming WebSocket client."""
        await websocket.accept()
        self._connections.add(websocket)
        logger.debug("SignalStreamHub client connected: active_count=%d", len(self._connections))

    async def disconnect(self, websocket: WebSocket) -> None:
        """Unregister and close streaming WebSocket client."""
        self._connections.discard(websocket)
        try:
            await websocket.close(code=1000)
        except Exception:
            pass
        logger.debug("SignalStreamHub client disconnected: active_count=%d", len(self._connections))

    async def broadcast(self, message: Dict[str, Any]) -> None:
        """Broadcast arbitrary JSON message payload to all connected WebSocket clients."""
        dead: list[WebSocket] = []
        for ws in list(self._connections):
            try:
                await ws.send_json(message)
            except Exception as exc:
                logger.debug("Signal stream ws send failed: %s", exc)
                dead.append(ws)
        for ws in dead:
            self._connections.discard(ws)

    async def broadcast_fft(self, frame: Dict[str, Any]) -> None:
        """
        Broadcast structured real-time FFT spectrum frame to all connected clients.
        Formats frame into standard WebSocket payload expected by React Signal Analyzer components.
        """
        if not self._connections:
            return

        payload = {
            "type": "fft_data",
            "frequencies": frame.get("frequencies", []),
            "powers": frame.get("powers", []),
            "timestamp": frame.get("timestamp"),
            "center_frequency": frame.get("center_frequency"),
            "visible_bandwidth": frame.get("visible_bandwidth"),
            "device_id": frame.get("device_id"),
        }
        await self.broadcast(payload)

    def send_from_thread(self, message: Dict[str, Any]) -> None:
        """Thread-safe helper to schedule broadcast from background threads."""
        if self.loop is None:
            return
        asyncio.run_coroutine_threadsafe(self.broadcast(message), self.loop)


signal_stream_hub = SignalStreamHub()

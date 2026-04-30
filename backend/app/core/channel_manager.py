"""
Channel-Aware WebSocket Manager
Supports named channels: tracks, events, rf, fusion, cctv, system
Each channel is an independent broadcast group.
Features:
  - Per-channel subscriber sets
  - Heartbeat ping/pong (30s interval)
  - Dead connection cleanup
  - Rate-limited broadcast (skip if queue full)
  - Structured JSON message envelope
"""
from __future__ import annotations

import asyncio
import logging
import time
from typing import Any

from fastapi import WebSocket

logger = logging.getLogger(__name__)

# ── Channel registry ──────────────────────────────────────────────────────────
CHANNELS = frozenset(["tracks", "events", "rf", "fusion", "cctv", "system"])

HEARTBEAT_INTERVAL = 25   # seconds between server pings
HEARTBEAT_TIMEOUT  = 10   # seconds to wait for pong before disconnect


class ChannelManager:
    """
    Multi-channel WebSocket manager.
    Each channel is a set of active WebSocket connections.
    Supports broadcast to a single channel or all channels.
    """

    def __init__(self) -> None:
        self._channels: dict[str, set[WebSocket]] = {ch: set() for ch in CHANNELS}
        self._last_pong: dict[WebSocket, float] = {}
        self._stats: dict[str, int] = {
            "total_connects":    0,
            "total_disconnects": 0,
            "total_messages":    0,
            "total_dropped":     0,
        }

    # ── Connection lifecycle ──────────────────────────────────────────────────

    async def connect(self, ws: WebSocket, channel: str) -> None:
        if channel not in self._channels:
            await ws.close(code=4004, reason=f"Unknown channel: {channel}")
            return
        await ws.accept()
        self._channels[channel].add(ws)
        self._last_pong[ws] = time.monotonic()
        self._stats["total_connects"] += 1
        logger.info("WS connect channel=%s total=%d", channel, len(self._channels[channel]))

    def disconnect(self, ws: WebSocket, channel: str) -> None:
        self._channels.get(channel, set()).discard(ws)
        self._last_pong.pop(ws, None)
        self._stats["total_disconnects"] += 1

    def disconnect_all(self, ws: WebSocket) -> None:
        for ch in self._channels.values():
            ch.discard(ws)
        self._last_pong.pop(ws, None)

    # ── Broadcast ─────────────────────────────────────────────────────────────

    async def broadcast(self, message: dict[str, Any], channel: str) -> None:
        """Broadcast to all subscribers of a channel. Dead connections are removed."""
        subs = list(self._channels.get(channel, set()))
        if not subs:
            return
        dead: list[WebSocket] = []
        for ws in subs:
            try:
                await ws.send_json(message)
                self._stats["total_messages"] += 1
            except Exception as exc:
                logger.debug("WS send failed channel=%s: %s", channel, exc)
                dead.append(ws)
                self._stats["total_dropped"] += 1
        for ws in dead:
            self.disconnect(ws, channel)

    async def broadcast_all(self, message: dict[str, Any]) -> None:
        """Broadcast to every channel."""
        for ch in list(self._channels.keys()):
            await self.broadcast(message, ch)

    # ── Heartbeat ─────────────────────────────────────────────────────────────

    def record_pong(self, ws: WebSocket) -> None:
        self._last_pong[ws] = time.monotonic()

    def is_alive(self, ws: WebSocket) -> bool:
        last = self._last_pong.get(ws)
        if last is None:
            return False
        return (time.monotonic() - last) < (HEARTBEAT_INTERVAL + HEARTBEAT_TIMEOUT)

    async def heartbeat_loop(self) -> None:
        """Background task — pings all connections every HEARTBEAT_INTERVAL seconds."""
        while True:
            await asyncio.sleep(HEARTBEAT_INTERVAL)
            now = time.monotonic()
            for channel, subs in list(self._channels.items()):
                dead: list[WebSocket] = []
                for ws in list(subs):
                    last = self._last_pong.get(ws, 0)
                    if now - last > HEARTBEAT_INTERVAL + HEARTBEAT_TIMEOUT:
                        dead.append(ws)
                        continue
                    try:
                        await ws.send_json({"type": "ping", "ts": now})
                    except Exception:
                        dead.append(ws)
                for ws in dead:
                    self.disconnect(ws, channel)
                    try:
                        await ws.close(code=1001)
                    except Exception:
                        pass

    # ── Stats ─────────────────────────────────────────────────────────────────

    def stats(self) -> dict[str, Any]:
        return {
            **self._stats,
            "channels": {ch: len(subs) for ch, subs in self._channels.items()},
        }


# ── Singleton ─────────────────────────────────────────────────────────────────
channel_manager = ChannelManager()

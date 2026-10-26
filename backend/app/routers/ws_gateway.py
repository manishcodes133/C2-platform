"""
WebSocket Gateway — Channel-based real-time data router

Endpoints:
  /ws/radar/tracks   → radar track stream (position, speed, heading)
  /ws/radar/events   → radar events (NEW_TRACK, LOST_TRACK, ANOMALY, CRITICAL)
  /ws/rf             → RF signal detections
  /ws/fusion         → fused multi-sensor state (already exists, kept for compat)
  /ws/system         → system alerts, health, status

Each endpoint:
  1. Accepts WebSocket connection
  2. Registers with channel_manager
  3. Reads client messages (pong, commands)
  4. Stays alive until disconnect

Message envelope (all channels):
  {
    "type":    "track" | "event" | "rf" | "fusion" | "system_alert" | "ping",
    "channel": "tracks" | "events" | "rf" | "fusion" | "system",
    "ts":      "ISO-8601",
    ...payload fields
  }
"""
from __future__ import annotations

from app.deps import require_admin_role
from fastapi import Depends
import asyncio
import logging
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.core.channel_manager import channel_manager

logger = logging.getLogger(__name__)
router = APIRouter(tags=["ws-gateway"])


# ── Shared connection handler ─────────────────────────────────────────────────

async def _handle(ws: WebSocket, channel: str) -> None:
    """
    Generic WebSocket handler for any channel.
    - Registers connection
    - Reads client frames (pong, commands, keepalive)
    - Cleans up on disconnect
    """
    await channel_manager.connect(ws, channel)
    try:
        # Send welcome frame
        await ws.send_json({
            "type":    "connected",
            "channel": channel,
            "ts":      datetime.now(timezone.utc).isoformat(),
        })

        while True:
            try:
                # Wait for client message with timeout
                raw = await asyncio.wait_for(ws.receive_text(), timeout=60.0)
                # Handle pong
                if raw == "pong" or raw == '{"type":"pong"}':
                    channel_manager.record_pong(ws)
                # Handle ping from client
                elif raw == "ping":
                    await ws.send_json({"type": "pong", "ts": datetime.now(timezone.utc).isoformat()})
            except asyncio.TimeoutError:
                # No message for 60s — send ping to check liveness
                try:
                    await ws.send_json({"type": "ping", "ts": datetime.now(timezone.utc).isoformat()})
                except Exception:
                    break
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        logger.debug("WS handler error channel=%s: %s", channel, exc)
    finally:
        channel_manager.disconnect(ws, channel)
        logger.info("WS disconnected channel=%s", channel)


# ── Channel endpoints ─────────────────────────────────────────────────────────

@router.websocket("/ws/radar/tracks")
async def ws_radar_tracks(ws: WebSocket) -> None:
    """
    Radar track stream — continuous position/state updates.
    Message format:
    {
      "type": "track",
      "track_id": "TRK_0001",
      "lat": 12.9716, "lon": 77.5946,
      "altitude": 120.0, "speed": 45.0, "heading": 230.0,
      "confidence": 0.92, "threat_level": "HIGH",
      "sources": ["radar", "rf"],
      "ts": "ISO-8601"
    }
    """
    await _handle(ws, "tracks")


@router.websocket("/ws/radar/events")
async def ws_radar_events(ws: WebSocket) -> None:
    """
    Radar event stream — detections, locks, anomalies, lost tracks.
    Message format:
    {
      "type": "event",
      "event": "NEW_TRACK" | "LOST_TRACK" | "ANOMALY" | "CRITICAL" | "THREAT_CHANGE",
      "track_id": "TRK_0001",
      "severity": "CRITICAL",
      "description": "Drone detected via RF + Radar",
      "ts": "ISO-8601"
    }
    """
    await _handle(ws, "events")


@router.websocket("/ws/rf/signals")
async def ws_rf_signals(ws: WebSocket) -> None:
    """
    RF signal stream — SDR/DF detections.
    Message format:
    {
      "type": "rf",
      "id": "RF_0042",
      "frequency": "2.4GHz", "power_dbm": -72.5,
      "doa": 135.0, "signal_type": "DRONE",
      "confidence": 0.87,
      "ts": "ISO-8601"
    }
    """
    await _handle(ws, "rf")


@router.websocket("/ws/system")
async def ws_system(ws: WebSocket) -> None:
    """
    System channel — health, alerts, status changes.
    Message format:
    {
      "type": "system_alert",
      "message": "Radar TCP server offline",
      "severity": "HIGH",
      "ts": "ISO-8601"
    }
    """
    await _handle(ws, "system")


@router.get("/ws/gateway/stats")
async def gateway_stats(_auth_claims: dict = Depends(require_admin_role)) -> dict[str, Any]:
    """Live WebSocket gateway statistics."""
    return {
        "gateway": channel_manager.stats(),
        "ts": datetime.now(timezone.utc).isoformat(),
    }

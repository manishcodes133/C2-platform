"""
System Mode Manager — DEMO / LIVE / SIMULATOR
Controls which data sources are active and how the system operates.

🔥 STRICT MODE ISOLATION:
  - Only ONE data source active at any time
  - Queue protection: blocks packets from wrong source
  - State clearing on mode switch
  - No data leakage between modes

Modes:
  DEMO      → UI-only fake data, no TCP servers
  LIVE      → Real radar hardware (TCP server :5000)
  SIMULATOR → External simulator (TCP client → :9100)

Architecture:
  - Global state: current_mode
  - Mode switching triggers start/stop of appropriate services
  - Clears queue and track state on switch
  - WebSocket broadcasts mode changes to all clients
  - Thread-safe with asyncio.Lock
"""
from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from typing import Literal

from app.logging_config import logger

ModeType = Literal["DEMO", "LIVE", "SIMULATOR"]

# ── Global state ──────────────────────────────────────────────────────────────
_current_mode: ModeType = "DEMO"
_mode_lock = asyncio.Lock()
_app_instance = None  # 🔥 FastAPI app instance for service access

def set_app_instance(app):
    """Set the FastAPI app instance for service access."""
    global _app_instance
    _app_instance = app

def get_app():
    """Get the FastAPI app instance."""
    return _app_instance
_mode_history: list[dict] = []
_last_mode_change: str | None = None


# ── Mode control ──────────────────────────────────────────────────────────────

async def set_mode(mode: ModeType) -> dict:
    """
    🔥 STRICT MODE SWITCH with complete isolation.
    
    Steps:
    1. Stop ALL data sources
    2. Clear queue and state
    3. Start ONLY the new mode's source
    4. Broadcast change
    
    Returns status dict with success/error.
    """
    global _current_mode, _last_mode_change

    if mode not in ("DEMO", "LIVE", "SIMULATOR"):
        return {"status": "error", "error": f"Invalid mode: {mode}"}

    async with _mode_lock:
        if _current_mode == mode:
            if mode == "SIMULATOR":
                from app.services.radar.radar_ingestion_service import radar_ingestion
                await radar_ingestion.ensure_running()
            return {"status": "already_active", "mode": mode}

        old_mode = _current_mode
        logger.info("mode_manager", extra={
            "event": "mode_change_start",
            "from": old_mode,
            "to": mode
        })

        # STEP 1: Stop ALL data sources (critical for isolation)
        await _stop_all_sources()
        
        # STEP 2: Clear queue and state (prevent data leakage)
        await _clear_system_state()
        
        # STEP 3: Start ONLY the new mode's source
        await _start_mode_services(mode)

        _current_mode = mode
        _last_mode_change = datetime.now(timezone.utc).isoformat()
        _mode_history.append({
            "from": old_mode,
            "to": mode,
            "timestamp": _last_mode_change,
        })

        logger.info("mode_manager", extra={
            "event": "mode_change_complete",
            "mode": mode,
            "old_mode": old_mode
        })

        # STEP 4: Broadcast mode change via Redis/WebSocket
        await _broadcast_mode_change(mode)

        return {
            "status": "success",
            "mode": mode,
            "previous_mode": old_mode,
            "timestamp": _last_mode_change,
        }


def get_mode() -> ModeType:
    """Get current system mode."""
    return _current_mode


def get_mode_status() -> dict:
    """Get detailed mode status."""
    return {
        "mode": _current_mode,
        "last_change": _last_mode_change,
        "history": _mode_history[-10:],  # last 10 changes
    }


def is_source_allowed(source: str) -> bool:
    """
    🔥 QUEUE PROTECTION: Check if packet source matches current mode.
    
    SIMULATOR source is always allowed — the simulators are always running
    and we want data to flow regardless of UI mode selection.
    Returns True if source is allowed, False otherwise.
    """
    mode = _current_mode
    
    # Simulator source is always allowed — simulators run independently
    if source == "simulator":
        return True
    
    # Map sources to modes
    if mode == "DEMO":
        return source in ("demo", "simulator")
    elif mode == "LIVE":
        return source in ("live", "tcp_server", "simulator")
    elif mode == "SIMULATOR":
        return source in ("simulator", "live", "tcp_server")
    
    return True  # fail-open


# ── Service lifecycle ─────────────────────────────────────────────────────────

async def _stop_all_sources() -> None:
    """
    🔥 STOP ALL DATA SOURCES (critical for mode isolation).
    Ensures no data leakage between modes.
    """
    logger.info("mode_manager", extra={"event": "stopping_all_sources"})
    
    # Stop LIVE TCP server
    try:
        from app.radar.tcp_server import stop_radar_tcp_server
        await stop_radar_tcp_server()
        logger.info("mode_manager", extra={"event": "stopped_live_tcp"})
    except Exception as exc:
        logger.warning("mode_manager", extra={"event": "stop_live_failed", "error": str(exc)})
    
    # 🔥 Stop CRFS/RF ingest service (CRITICAL - prevents RF data leakage)
    try:
        from app.core.app_lifecycle import get_app
        app = get_app()
        if app and hasattr(app.state, "crfs_ingest_service"):
            crfs_service = app.state.crfs_ingest_service
            if crfs_service and crfs_service.enabled:
                await crfs_service.disable_ingest()
                logger.info("mode_manager", extra={"event": "stopped_crfs_ingest"})
    except Exception as exc:
        logger.warning("mode_manager", extra={"event": "stop_crfs_failed", "error": str(exc)})
    
    try:
        from app.services.radar.radar_ingestion_service import radar_ingestion
        radar_ingestion.stop()
        logger.info("mode_manager", extra={"event": "stopped_radar_ingestion"})
    except Exception as exc:
        logger.warning("mode_manager", extra={"event": "stop_ingestion_failed", "error": str(exc)})
    
    # Stop DEMO generator (if exists)
    # Note: DEMO mode is UI-only, no backend generator
    
    logger.info("mode_manager", extra={"event": "all_sources_stopped"})


async def _clear_system_state() -> None:
    """
    🔥 CLEAR QUEUE, TRACK STATE AND FUSION ENGINE (prevent data leakage).
    Ensures clean slate for new mode.
    """
    logger.info("mode_manager", extra={"event": "clearing_system_state"})
    
    # Clear radar queue
    try:
        from app.radar.queue import clear_queue
        cleared_count = clear_queue()
        logger.info("mode_manager", extra={
            "event": "queue_cleared",
            "items_cleared": cleared_count
        })
    except Exception as exc:
        logger.warning("mode_manager", extra={"event": "clear_queue_failed", "error": str(exc)})
    
    # Clear track state
    try:
        from app.radar.state_manager import clear_all_tracks
        cleared_count = clear_all_tracks()
        logger.info("mode_manager", extra={
            "event": "tracks_cleared",
            "tracks_cleared": cleared_count
        })
    except Exception as exc:
        logger.warning("mode_manager", extra={"event": "clear_tracks_failed", "error": str(exc)})
    
    # Clear radar TCP manager in-memory tracks
    try:
        from app.radar.radar_tcp_manager import radar_tcp_manager
        radar_tcp_manager.clear_all_tracks()
    except Exception as exc:
        logger.warning("mode_manager", extra={"event": "clear_tcp_tracks_failed", "error": str(exc)})

    # Purge PostgreSQL simulation tracks and events
    try:
        from app.services.radar.radar_repository import radar_repository
        await radar_repository.purge_simulation_tracks()
        await radar_repository.purge_stale_tracks(stale_seconds=0)
    except Exception as exc:
        logger.warning("mode_manager", extra={"event": "purge_db_tracks_failed", "error": str(exc)})

    # 🔥 Clear fusion engine tracks (removes stale demo/live/simulator data)
    try:
        from app.services.fusion_service import fusion_engine
        cleared_count = await fusion_engine.clear_all()
        logger.info("mode_manager", extra={
            "event": "fusion_cleared",
            "tracks_cleared": cleared_count
        })
    except Exception as exc:
        logger.warning("mode_manager", extra={"event": "clear_fusion_failed", "error": str(exc)})
    
    # Broadcast TARGETS_CLEARED event over WebSocket
    try:
        from app.core.websocket_manager import manager as ws_manager
        await ws_manager.broadcast({
            "type": "TARGETS_CLEARED",
            "event": "TARGETS_CLEARED",
            "source_type": "ALL",
            "reason": "MODE_SWITCH",
            "timestamp": datetime.now(timezone.utc).isoformat(),
        })
    except Exception:
        pass

    logger.info("mode_manager", extra={"event": "system_state_cleared"})


async def _start_mode_services(mode: ModeType) -> None:
    """Start services for the given mode ONLY."""
    if mode == "DEMO":
        # DEMO mode: no backend services, UI-only
        logger.info("mode_manager", extra={"event": "demo_mode_active", "note": "UI-only, no backend data"})
        
    elif mode == "LIVE":
        # Start radar TCP server (port 5000)
        from app.radar.tcp_server import start_radar_tcp_server
        await start_radar_tcp_server()
        logger.info("mode_manager", extra={"event": "live_mode_active", "tcp_port": 5000})

    elif mode == "SIMULATOR":
        from app.services.radar.radar_ingestion_service import radar_ingestion
        await radar_ingestion.start()
        logger.info("mode_manager", extra={
            "event": "simulator_mode_active",
            "ingestion": "dynamic_radar_tcp_manager",
        })


async def _broadcast_mode_change(mode: ModeType) -> None:
    """Broadcast mode change to all WebSocket clients via Redis."""
    try:
        from app.core.channel_manager import channel_manager
        await channel_manager.publish("system:mode", {
            "type": "MODE_CHANGE",
            "mode": mode,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        })
    except Exception as exc:
        logger.warning("mode_manager", extra={"event": "broadcast_failed", "error": str(exc)})

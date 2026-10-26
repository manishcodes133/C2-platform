"""
External Radar Simulator TCP Client
Connects to an external simulator running as a TCP SERVER on port 9100.
Backend acts as TCP CLIENT — reads the stream and pushes into the existing pipeline.

Architecture:
  External Simulator (TCP Server :9100)
      ↓  TCP connection (this module)
  simulator_client.py
      ↓  parse + validate
  radar_queue (existing)
      ↓
  processor → fusion → WebSocket → UI

Config (via env vars or docker/.env):
  RADAR_SIM_ENABLED = true
  RADAR_SIM_HOST    = 127.0.0.1   (same PC) or 192.168.x.x (LAN)
  RADAR_SIM_PORT    = 9100

Supports:
  - Newline-delimited JSON (primary)
  - Auto-reconnect on disconnect (3s backoff, max 30s)
  - Graceful shutdown
  - Field normalization for non-standard simulator output
  - Detailed structured logging
"""
from __future__ import annotations

import asyncio
import json
import os
import time
from datetime import datetime, timezone
from typing import Any

from app.logging_config import logger
from app.radar.adapters.simulator_adapter import adapt
from app.radar.parser import parse_line
from app.radar.queue import enqueue_nowait

# ── Configuration (env-overridable) ──────────────────────────────────────────
RADAR_SIM_ENABLED: bool = os.getenv("RADAR_SIM_ENABLED", "false").lower() == "true"
RADAR_SIM_HOST:    str  = os.getenv("RADAR_SIM_HOST", "127.0.0.1")  # host machine (backend runs locally)
RADAR_SIM_PORT:    int  = int(os.getenv("RADAR_SIM_PORT", "9100"))

RECONNECT_DELAY_MIN = 3.0    # seconds before first retry
RECONNECT_DELAY_MAX = 30.0   # max backoff
MAX_LINE_BYTES      = 65_536  # 64 KB safety limit
READ_TIMEOUT        = 15.0   # seconds — if no data, assume connection dead

# ── State ─────────────────────────────────────────────────────────────────────
_running   = False
_connected = False
_stats: dict[str, Any] = {
    "connected":       False,
    "host":            RADAR_SIM_HOST,
    "port":            RADAR_SIM_PORT,
    "packets_received": 0,
    "packets_queued":  0,
    "packets_dropped": 0,
    "parse_errors":    0,
    "reconnect_count": 0,
    "connected_at":    None,
    "last_packet_at":  None,
    "last_error":      None,
}


# ── Field normalizer ──────────────────────────────────────────────────────────

def _normalize_packet(raw: dict[str, Any]) -> dict[str, Any]:
    """
    Normalize field names from various simulator output formats.
    Maps common alternative field names to the expected schema.
    """
    # track_id aliases
    for alias in ("id", "target_id", "object_id", "uid", "trackId", "track"):
        if "track_id" not in raw and alias in raw:
            raw["track_id"] = raw[alias]
            break

    # timestamp aliases
    for alias in ("time", "ts", "datetime", "time_utc", "t"):
        if "timestamp" not in raw and alias in raw:
            raw["timestamp"] = raw[alias]
            break

    # If still no timestamp, inject current time
    if "timestamp" not in raw or not raw["timestamp"]:
        raw["timestamp"] = datetime.now(timezone.utc).isoformat()

    # lat/lon aliases
    for alias in ("latitude", "lat_deg", "y"):
        if "lat" not in raw and alias in raw:
            raw["lat"] = raw[alias]
            break
    for alias in ("longitude", "lon_deg", "lng", "x"):
        if "lon" not in raw and alias in raw:
            raw["lon"] = raw[alias]
            break

    # speed aliases (handle km/h → m/s conversion if unit hint present)
    for alias in ("velocity", "spd", "speed_ms", "speed_kmh"):
        if "speed" not in raw and alias in raw:
            val = float(raw[alias])
            if "kmh" in alias or "kph" in alias:
                val = val / 3.6
            raw["speed"] = val
            break

    # heading aliases
    for alias in ("course", "bearing", "azimuth", "direction", "hdg"):
        if "heading" not in raw and alias in raw:
            raw["heading"] = raw[alias]
            break

    # altitude aliases
    for alias in ("alt", "altitude_m", "height", "elevation", "z"):
        if "altitude" not in raw and alias in raw:
            raw["altitude"] = raw[alias]
            break

    # signal_strength aliases — map power_dbm / rssi / signal to signal_strength
    for alias in ("signal", "rssi", "power_dbm", "snr", "rcs", "signal_dbm"):
        if "signal_strength" not in raw and alias in raw:
            raw["signal_strength"] = raw[alias]
            break

    # drone_type aliases
    for alias in ("type", "target_type", "class", "classification", "category"):
        if "drone_type" not in raw and alias in raw:
            raw["drone_type"] = str(raw[alias]).upper()
            break

    # 🔥 frequency string → keep as-is (fusion engine handles string freq)
    # Also map freq_mhz / freq_hz to a numeric field if needed
    if "frequency" not in raw:
        if "freq_mhz" in raw:
            raw["frequency"] = f"{raw['freq_mhz']}MHz"
        elif "freq_hz" in raw:
            raw["frequency"] = f"{raw['freq_hz'] / 1e6:.1f}MHz"

    return raw


# ── Core client loop ──────────────────────────────────────────────────────────

async def _client_loop() -> None:
    """
    Main TCP client loop.
    Connects to the external simulator, reads newline-delimited JSON,
    validates and pushes into radar_queue.
    Auto-reconnects with exponential backoff on failure.
    """
    global _connected
    delay = RECONNECT_DELAY_MIN

    while _running:
        _connected = False
        _stats["connected"] = False

        logger.info("sim_client", extra={
            "event": "connecting",
            "host":  RADAR_SIM_HOST,
            "port":  RADAR_SIM_PORT,
        })

        try:
            reader, writer = await asyncio.wait_for(
                asyncio.open_connection(RADAR_SIM_HOST, RADAR_SIM_PORT),
                timeout=5.0,
            )
        except (ConnectionRefusedError, OSError, asyncio.TimeoutError) as exc:
            _stats["last_error"] = str(exc)
            _stats["reconnect_count"] += 1
            logger.warning("sim_client", extra={
                "event":   "connect_failed",
                "error":   str(exc),
                "retry_s": delay,
            })
            await asyncio.sleep(delay)
            delay = min(delay * 1.5, RECONNECT_DELAY_MAX)
            continue

        # Connected
        _connected = True
        _stats["connected"]    = True
        _stats["connected_at"] = datetime.now(timezone.utc).isoformat()
        _stats["last_error"]   = None
        delay = RECONNECT_DELAY_MIN  # reset backoff on success

        logger.info("sim_client", extra={
            "event": "connected",
            "host":  RADAR_SIM_HOST,
            "port":  RADAR_SIM_PORT,
        })

        buf = ""
        try:
            while _running:
                # Read with timeout — detect dead connections
                try:
                    chunk = await asyncio.wait_for(reader.read(4096), timeout=READ_TIMEOUT)
                except asyncio.TimeoutError:
                    logger.warning("sim_client", extra={
                        "event": "read_timeout",
                        "idle_s": READ_TIMEOUT,
                    })
                    break

                if not chunk:
                    logger.info("sim_client", extra={"event": "eof"})
                    break

                # Guard against buffer overflow
                if len(buf) + len(chunk) > MAX_LINE_BYTES * 4:
                    logger.warning("sim_client", extra={"event": "buffer_overflow", "buf_len": len(buf)})
                    buf = ""
                    continue

                buf += chunk.decode("utf-8", errors="replace")

                # Process all complete lines
                while "\n" in buf:
                    line, buf = buf.split("\n", 1)
                    line = line.strip()
                    if not line:
                        continue

                    _stats["packets_received"] += 1
                    _stats["last_packet_at"] = datetime.now(timezone.utc).isoformat()

                    # Parse JSON
                    try:
                        raw = json.loads(line)
                    except json.JSONDecodeError as exc:
                        _stats["parse_errors"] += 1
                        logger.debug("sim_client", extra={
                            "event": "json_error",
                            "error": str(exc),
                            "raw":   line[:100],
                        })
                        continue

                    if not isinstance(raw, dict):
                        _stats["parse_errors"] += 1
                        continue

                    # ── Adapt: Cartesian frame OR flat track → normalised list ──
                    tracks = adapt(raw)

                    if not tracks:
                        # adapt() already logged the reason; fall back to legacy
                        # _normalize_packet path for unknown formats
                        raw = _normalize_packet(raw)
                        result = parse_line(
                            json.dumps(raw),
                            source_addr=f"{RADAR_SIM_HOST}:{RADAR_SIM_PORT}",
                            source="simulator",
                        )
                        if not result.ok:
                            _stats["parse_errors"] += 1
                            logger.debug("sim_client", extra={
                                "event": "validation_error",
                                "error": result.error,
                                "raw":   line[:100],
                            })
                            continue
                        tracks = [result.data]

                    # ── Push each normalised track into the queue ──────────────
                    for track in tracks:
                        track["source"]      = "simulator"
                        track["source_addr"] = f"{RADAR_SIM_HOST}:{RADAR_SIM_PORT}"

                        # Validate through parse_line so the queue gets a
                        # fully-normalised, timestamped packet
                        result = parse_line(
                            json.dumps(track),
                            source_addr=f"{RADAR_SIM_HOST}:{RADAR_SIM_PORT}",
                            source="simulator",
                        )
                        if not result.ok:
                            _stats["parse_errors"] += 1
                            logger.debug("sim_client", extra={
                                "event": "validation_error",
                                "error": result.error,
                                "track_id": track.get("track_id"),
                            })
                            continue

                        queued = enqueue_nowait(result.data)
                        if queued:
                            _stats["packets_queued"] += 1
                        else:
                            _stats["packets_dropped"] += 1

        except (ConnectionResetError, BrokenPipeError, OSError) as exc:
            _stats["last_error"] = str(exc)
            logger.warning("sim_client", extra={"event": "connection_error", "error": str(exc)})
        except Exception as exc:
            _stats["last_error"] = str(exc)
            logger.error("sim_client", extra={"event": "unexpected_error", "error": str(exc)})
        finally:
            _connected = False
            _stats["connected"] = False
            try:
                writer.close()
                await writer.wait_closed()
            except Exception:
                pass
            logger.info("sim_client", extra={
                "event":    "disconnected",
                "received": _stats["packets_received"],
                "queued":   _stats["packets_queued"],
            })
            # 🔥 CRITICAL: Clear fusion engine immediately on disconnect
            # Prevents stale simulator tracks from persisting in UI
            if _running:  # only clear if still in SIMULATOR mode (not a deliberate stop)
                try:
                    from app.services.fusion_service import fusion_engine
                    from app.radar.queue import clear_queue
                    from app.radar.state_manager import clear_all_tracks
                    cleared_fusion = await fusion_engine.clear_all()
                    cleared_queue  = clear_queue()
                    cleared_tracks = clear_all_tracks()
                    logger.info("sim_client", extra={
                        "event":          "stale_data_cleared_on_disconnect",
                        "fusion_cleared": cleared_fusion,
                        "queue_cleared":  cleared_queue,
                        "tracks_cleared": cleared_tracks,
                    })
                except Exception as exc:
                    logger.warning("sim_client", extra={
                        "event": "clear_on_disconnect_failed",
                        "error": str(exc),
                    })

        if _running:
            await asyncio.sleep(delay)
            delay = min(delay * 1.5, RECONNECT_DELAY_MAX)


# ── Public API ────────────────────────────────────────────────────────────────

async def start_simulator_client() -> None:
    from app.licensing.runtime import require_capabilities
    await require_capabilities('radar','simulator','mode')

    """
    Start the TCP client as a background asyncio task.
    Called when SIMULATOR mode is activated.
    """
    global _running
    if _running:
        logger.info("sim_client", extra={"event": "already_running"})
        return

    _running = True
    asyncio.create_task(_client_loop(), name="radar-sim-client")
    logger.info("sim_client", extra={
        "event": "started",
        "host":  RADAR_SIM_HOST,
        "port":  RADAR_SIM_PORT,
    })


def stop_simulator_client() -> None:
    """Signal the client loop to stop."""
    global _running
    _running = False


def get_client_status() -> dict[str, Any]:
    """Health snapshot for REST endpoint."""
    return {
        **_stats,
        "enabled": RADAR_SIM_ENABLED,
        "running": _running,
    }


def update_client_config(host: str, port: int) -> None:
    """
    Hot-update host/port (takes effect on next reconnect).
    Useful for switching between same-PC and LAN simulator.
    """
    global RADAR_SIM_HOST, RADAR_SIM_PORT
    RADAR_SIM_HOST = host
    RADAR_SIM_PORT = port
    _stats["host"] = host
    _stats["port"] = port
    logger.info("sim_client", extra={"event": "config_updated", "host": host, "port": port})

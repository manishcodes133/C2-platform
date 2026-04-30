"""
Multi-Radar Simulator Client
Connects to 4 independent radar simulators (ports 9100-9103) simultaneously.
Each connection runs as an independent asyncio task.
Packets are tagged with radar_id before entering the existing queue pipeline.

Architecture:
  RADAR_1 (port 9100) ─┐
  RADAR_2 (port 9101) ─┤→ multi_simulator_client → queue → processor → fusion → WS → UI
  RADAR_3 (port 9102) ─┤
  RADAR_4 (port 9103) ─┘

Each radar runs its own _client_loop() — independent reconnect, independent stats.
The existing single-radar simulator_client.py is untouched.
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

# ── Radar node definitions ────────────────────────────────────────────────────
RADAR_NODES: list[dict[str, Any]] = [
    {"radar_id": "RADAR_1", "host": os.getenv("RADAR_1_HOST", "host.docker.internal"), "port": int(os.getenv("RADAR_1_PORT", "9100"))},
    {"radar_id": "RADAR_2", "host": os.getenv("RADAR_2_HOST", "host.docker.internal"), "port": int(os.getenv("RADAR_2_PORT", "9101"))},
    {"radar_id": "RADAR_3", "host": os.getenv("RADAR_3_HOST", "host.docker.internal"), "port": int(os.getenv("RADAR_3_PORT", "9102"))},
    {"radar_id": "RADAR_4", "host": os.getenv("RADAR_4_HOST", "host.docker.internal"), "port": int(os.getenv("RADAR_4_PORT", "9103"))},
]

RECONNECT_DELAY_MIN = 3.0
RECONNECT_DELAY_MAX = 30.0
READ_TIMEOUT        = 15.0
MAX_LINE_BYTES      = 65_536

# ── Per-radar state ───────────────────────────────────────────────────────────
_running = False
_tasks: list[asyncio.Task[None]] = []

_stats: dict[str, dict[str, Any]] = {
    node["radar_id"]: {
        "connected":        False,
        "host":             node["host"],
        "port":             node["port"],
        "packets_received": 0,
        "packets_queued":   0,
        "packets_dropped":  0,
        "parse_errors":     0,
        "reconnect_count":  0,
        "connected_at":     None,
        "last_packet_at":   None,
        "last_error":       None,
    }
    for node in RADAR_NODES
}


# ── Single radar connection loop ──────────────────────────────────────────────

async def _radar_loop(radar_id: str, host: str, port: int) -> None:
    """
    Persistent TCP client for one radar node.
    Reconnects automatically on failure.
    Tags every packet with radar_id before queuing.
    """
    st    = _stats[radar_id]
    delay = RECONNECT_DELAY_MIN

    while _running:
        st["connected"] = False

        logger.info("multi_sim_client", extra={
            "event":    "connecting",
            "radar_id": radar_id,
            "host":     host,
            "port":     port,
        })

        try:
            reader, writer = await asyncio.wait_for(
                asyncio.open_connection(host, port),
                timeout=5.0,
            )
        except (ConnectionRefusedError, OSError, asyncio.TimeoutError) as exc:
            st["last_error"]      = str(exc)
            st["reconnect_count"] += 1
            logger.warning("multi_sim_client", extra={
                "event":    "connect_failed",
                "radar_id": radar_id,
                "error":    str(exc),
                "retry_s":  delay,
            })
            await asyncio.sleep(delay)
            delay = min(delay * 1.5, RECONNECT_DELAY_MAX)
            continue

        st["connected"]    = True
        st["connected_at"] = datetime.now(timezone.utc).isoformat()
        st["last_error"]   = None
        delay = RECONNECT_DELAY_MIN

        print(f"[CONNECTED] {radar_id} → {host}:{port}")
        logger.info("multi_sim_client", extra={
            "event":    "connected",
            "radar_id": radar_id,
            "host":     host,
            "port":     port,
        })

        buf = ""
        try:
            while _running:
                try:
                    chunk = await asyncio.wait_for(reader.read(4096), timeout=READ_TIMEOUT)
                except asyncio.TimeoutError:
                    logger.warning("multi_sim_client", extra={
                        "event":    "read_timeout",
                        "radar_id": radar_id,
                    })
                    break

                if not chunk:
                    break

                if len(buf) + len(chunk) > MAX_LINE_BYTES * 4:
                    buf = ""
                    continue

                buf += chunk.decode("utf-8", errors="replace")

                while "\n" in buf:
                    line, buf = buf.split("\n", 1)
                    line = line.strip()
                    if not line:
                        continue

                    st["packets_received"] += 1
                    st["last_packet_at"]    = datetime.now(timezone.utc).isoformat()

                    try:
                        raw = json.loads(line)
                    except json.JSONDecodeError as exc:
                        st["parse_errors"] += 1
                        logger.debug("multi_sim_client", extra={
                            "event":    "json_error",
                            "radar_id": radar_id,
                            "error":    str(exc),
                        })
                        continue

                    if not isinstance(raw, dict):
                        st["parse_errors"] += 1
                        continue

                    # ── Handle frame format (multi-target) or flat track ──────
                    # Frame format: { "radar_id": "RADAR_1", "targets": [...] }
                    # Flat format:  { "track_id": "...", "lat": ..., ... }
                    if "targets" in raw and isinstance(raw["targets"], list):
                        # Pass the WHOLE FRAME to adapt() — it handles Cartesian conversion
                        frame_radar_id = raw.get("radar_id", radar_id)
                        raw["radar_id"] = frame_radar_id
                        tracks = adapt(raw)  # adapt_cartesian_frame handles position_x_m/y_m
                        print(f"[FRAME] {frame_radar_id}: {len(raw['targets'])} raw → {len(tracks)} adapted")
                        logger.debug("multi_sim_client", extra={
                            "event":    "frame_adapted",
                            "radar_id": frame_radar_id,
                            "raw_targets": len(raw["targets"]),
                            "adapted":  len(tracks),
                        })
                        for track in tracks:
                            track["radar_id"]     = frame_radar_id
                            track["radar_id_tag"] = frame_radar_id
                            _enqueue_track(track, frame_radar_id, st)
                    else:
                        # Flat single-track format
                        raw["radar_id"]     = radar_id
                        raw["radar_id_tag"] = radar_id
                        _process_target(raw, radar_id, st)

        except (ConnectionResetError, BrokenPipeError, OSError) as exc:
            st["last_error"] = str(exc)
            logger.warning("multi_sim_client", extra={
                "event":    "connection_error",
                "radar_id": radar_id,
                "error":    str(exc),
            })
        except Exception as exc:
            st["last_error"] = str(exc)
            logger.error("multi_sim_client", extra={
                "event":    "unexpected_error",
                "radar_id": radar_id,
                "error":    str(exc),
            })
        finally:
            st["connected"] = False
            try:
                writer.close()
                await writer.wait_closed()
            except Exception:
                pass
            logger.info("multi_sim_client", extra={
                "event":    "disconnected",
                "radar_id": radar_id,
                "received": st["packets_received"],
                "queued":   st["packets_queued"],
            })

        if _running:
            await asyncio.sleep(delay)
            delay = min(delay * 1.5, RECONNECT_DELAY_MAX)


def _enqueue_track(track: dict[str, Any], radar_id: str, st: dict[str, Any]) -> None:
    """Validate and enqueue one already-adapted track dict."""
    track["source"]      = "simulator"
    track["radar_id"]    = radar_id
    track["radar_id_tag"] = radar_id

    result = parse_line(
        json.dumps(track),
        source_addr=radar_id,
        source="simulator",
    )
    if not result.ok:
        st["parse_errors"] += 1
        logger.debug("multi_sim_client", extra={
            "event":    "validation_error",
            "radar_id": radar_id,
            "error":    result.error,
            "track_id": track.get("track_id"),
        })
        return

    result.data["radar_id"]     = radar_id
    result.data["radar_id_tag"] = radar_id

    queued = enqueue_nowait(result.data)
    if queued:
        st["packets_queued"] += 1
        if st["packets_queued"] % 100 == 1:
            print(f"[QUEUE OK] {radar_id}: {st['packets_queued']} total queued")
    else:
        st["packets_dropped"] += 1
        if st["packets_dropped"] % 10 == 1:
            print(f"[QUEUE DROP] {radar_id}: {st['packets_dropped']} dropped — check mode/source")


def _process_target(raw: dict[str, Any], radar_id: str, st: dict[str, Any]) -> None:
    """Normalize a flat single-track packet and enqueue it."""
    tracks = adapt(raw)

    if not tracks:
        # adapt() returned nothing — try direct parse_line as last resort
        result = parse_line(
            json.dumps(raw),
            source_addr=radar_id,
            source="simulator",
        )
        if not result.ok:
            st["parse_errors"] += 1
            logger.debug("multi_sim_client", extra={
                "event":    "adapt_failed",
                "radar_id": radar_id,
                "keys":     list(raw.keys()),
                "error":    result.error,
            })
            return
        tracks = [result.data]

    for track in tracks:
        _enqueue_track(track, radar_id, st)


# ── Public API ────────────────────────────────────────────────────────────────

async def start_multi_simulator_client(
    nodes: list[dict[str, Any]] | None = None,
) -> None:
    """
    Start one asyncio task per radar node.
    Called when SIMULATOR mode is activated.
    Automatically sets system mode to SIMULATOR so queue accepts packets.
    """
    global _running, _tasks
    if _running:
        logger.info("multi_sim_client", extra={"event": "already_running"})
        return

    # 🔥 CRITICAL: Set mode to SIMULATOR so queue accepts source="simulator" packets
    try:
        import app.core.mode_manager as _mm
        if _mm._current_mode != "SIMULATOR":
            _mm._current_mode = "SIMULATOR"
            print(f"[INGEST] Mode forced to SIMULATOR — queue will accept simulator packets")
    except Exception as exc:
        logger.warning("multi_sim_client", extra={"event": "mode_set_failed", "error": str(exc)})

    _running = True
    active_nodes = nodes or RADAR_NODES

    for node in active_nodes:
        print(f"[CONNECTING] {node['radar_id']} → {node['host']}:{node['port']}")
        task = asyncio.create_task(
            _radar_loop(node["radar_id"], node["host"], node["port"]),
            name=f"radar-sim-{node['radar_id']}",
        )
        _tasks.append(task)
        logger.info("multi_sim_client", extra={
            "event":    "task_started",
            "radar_id": node["radar_id"],
            "host":     node["host"],
            "port":     node["port"],
        })

    logger.info("multi_sim_client", extra={
        "event":       "all_started",
        "radar_count": len(_tasks),
    })


def stop_multi_simulator_client() -> None:
    """Signal all radar loops to stop."""
    global _running
    _running = False
    for task in _tasks:
        task.cancel()
    _tasks.clear()
    logger.info("multi_sim_client", extra={"event": "all_stopped"})


def get_multi_client_status() -> dict[str, Any]:
    """Health snapshot for all radar connections."""
    return {
        "running":      _running,
        "radar_count":  len(RADAR_NODES),
        "radars":       dict(_stats),
        "connected_count": sum(1 for s in _stats.values() if s["connected"]),
    }

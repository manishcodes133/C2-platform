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
from app.radar.db_writer import buffer_raw_simulator_track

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
    Uses readline() for clean newline-delimited JSON parsing.
    Never breaks on timeout — reconnects only on true connection failure.
    """
    st    = _stats[radar_id]
    delay = RECONNECT_DELAY_MIN

    while _running:
        st["connected"] = False

        print(f"[CONNECTING] {radar_id} → {host}:{port}")
        logger.info("multi_sim_client", extra={
            "event": "connecting", "radar_id": radar_id, "host": host, "port": port,
        })

        try:
            reader, writer = await asyncio.wait_for(
                asyncio.open_connection(host, port),
                timeout=5.0,
            )
        except (ConnectionRefusedError, OSError, asyncio.TimeoutError) as exc:
            st["last_error"]      = str(exc)
            st["reconnect_count"] += 1
            print(f"[CONNECT FAILED] {radar_id}: {exc} — retry in {delay}s")
            await asyncio.sleep(delay)
            delay = min(delay * 1.5, RECONNECT_DELAY_MAX)
            continue

        st["connected"]    = True
        st["connected_at"] = datetime.now(timezone.utc).isoformat()
        st["last_error"]   = None
        delay = RECONNECT_DELAY_MIN

        print(f"[CONNECTED] {radar_id} → {host}:{port}")
        logger.info("multi_sim_client", extra={
            "event": "connected", "radar_id": radar_id, "host": host, "port": port,
        })

        # ── Persistent stream loop — never exits unless connection drops ──────
        buf = b""
        try:
            while _running:
                # Read raw bytes — no timeout, blocks until data arrives
                # Using wait_for with a long timeout so we can check _running
                try:
                    chunk = await asyncio.wait_for(reader.read(65535), timeout=60.0)
                except asyncio.TimeoutError:
                    # No data for 60s — connection may be stale, but don't disconnect
                    # Just log and continue — the simulator sends at 5Hz so this shouldn't happen
                    print(f"[KEEPALIVE] {radar_id}: no data for 60s, still connected")
                    continue

                if not chunk:
                    # True EOF — simulator closed the connection
                    print(f"[EOF] {radar_id}: simulator closed connection")
                    break

                buf += chunk

                # Process all complete newline-delimited frames
                while b"\n" in buf:
                    line_bytes, buf = buf.split(b"\n", 1)
                    line = line_bytes.decode("utf-8", errors="replace").strip()
                    if not line:
                        continue

                    st["packets_received"] += 1
                    st["last_packet_at"]    = datetime.now(timezone.utc).isoformat()

                    try:
                        raw = json.loads(line)
                    except json.JSONDecodeError:
                        st["parse_errors"] += 1
                        continue

                    if not isinstance(raw, dict):
                        st["parse_errors"] += 1
                        continue

                    if "targets" in raw and isinstance(raw["targets"], list):
                        frame_radar_id = raw.get("radar_id", radar_id)
                        raw["radar_id"] = frame_radar_id
                        tracks = adapt(raw)
                        print(f"[FRAME] {frame_radar_id}: {len(raw['targets'])} raw → {len(tracks)} adapted")
                        for track in tracks:
                            track["radar_id"]     = frame_radar_id
                            track["radar_id_tag"] = frame_radar_id
                            buffer_raw_simulator_track(track)
                            _enqueue_track(track, frame_radar_id, st)
                    else:
                        raw["radar_id"]     = radar_id
                        raw["radar_id_tag"] = radar_id
                        _process_target(raw, radar_id, st)

        except (ConnectionResetError, BrokenPipeError, OSError) as exc:
            st["last_error"] = str(exc)
            print(f"[DISCONNECTED] {radar_id}: {exc}")
        except Exception as exc:
            st["last_error"] = str(exc)
            print(f"[ERROR] {radar_id}: {exc}")
        finally:
            st["connected"] = False
            # Do NOT actively close the writer — let the OS clean up
            # Actively closing sends FIN which triggers simulator's disconnect handler
            try:
                writer.close()
            except Exception:
                pass
            print(f"[STREAM ENDED] {radar_id} — will reconnect in {delay}s")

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
    Auto-starts on backend startup — no UI click required.
    Sets mode to SIMULATOR so queue accepts packets.
    """
    global _running, _tasks

    if _running:
        print("[INGEST] Already running — skipping duplicate start")
        return

    # 🔥 Force SIMULATOR mode so queue accepts source="simulator" packets
    try:
        import app.core.mode_manager as _mm
        _mm._current_mode = "SIMULATOR"
        print("[INGEST] Mode set to SIMULATOR — queue will accept simulator packets")
    except Exception as exc:
        print(f"[INGEST] Mode set failed: {exc}")

    _running = True
    _tasks.clear()
    active_nodes = nodes or RADAR_NODES

    for node in active_nodes:
        print(f"[INGEST] Starting task for {node['radar_id']} → {node['host']}:{node['port']}")
        task = asyncio.create_task(
            _radar_loop(node["radar_id"], node["host"], node["port"]),
            name=f"radar-sim-{node['radar_id']}",
        )
        _tasks.append(task)

    print(f"[INGEST] {len(_tasks)} radar ingestion tasks started")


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

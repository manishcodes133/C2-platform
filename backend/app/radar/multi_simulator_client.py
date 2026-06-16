"""
Multi-Radar Simulator Client — CONNECT ONLY (no TCP server bind).

Pipeline:
  TCP read → adapt → validate → buffer_simulator_track + queue
  → processor → db_writer → PostgreSQL → /ws/multi-radar
"""

from __future__ import annotations

import asyncio
import json
import os
from datetime import datetime, timezone
from typing import Any

from app.logging_config import logger
from app.radar.adapters.simulator_adapter import adapt
from app.radar.parser import parse_line
from app.radar.queue import enqueue_nowait
from app.services.radar.db_writer import buffer_simulator_track
from app.services.radar.pipeline_debug import (
    inc,
    log_parsed,
    log_tcp,
    log_validation,
)

RECONNECT_DELAY_MIN = 3.0
RECONNECT_DELAY_MAX = 30.0
MAX_LINE_BYTES = 65_536
_LOG_RAW_EVERY = 50

_running = False
_tasks: list[asyncio.Task[None]] = []
_stats: dict[str, dict[str, Any]] = {}


def _default_nodes() -> list[dict[str, Any]]:
    # Default to 127.0.0.1 — backend runs on host machine alongside simulator.
    # Override via env: RADAR_SIM_HOST=<ip> or per-radar RADAR_1_HOST=<ip>
    host = os.getenv("RADAR_SIM_HOST", "127.0.0.1")
    return [
        {
            "radar_id": "RADAR_1",
            "host": os.getenv("RADAR_1_HOST", host),
            "port": int(os.getenv("RADAR_1_PORT", "9100")),
        },
        {
            "radar_id": "RADAR_2",
            "host": os.getenv("RADAR_2_HOST", host),
            "port": int(os.getenv("RADAR_2_PORT", "9101")),
        },
        {
            "radar_id": "RADAR_3",
            "host": os.getenv("RADAR_3_HOST", host),
            "port": int(os.getenv("RADAR_3_PORT", "9102")),
        },
        {
            "radar_id": "RADAR_4",
            "host": os.getenv("RADAR_4_HOST", host),
            "port": int(os.getenv("RADAR_4_PORT", "9103")),
        },
    ]


def _init_stats(nodes: list[dict[str, Any]]) -> None:
    global _stats
    _stats = {
        n["radar_id"]: {
            "connected": False,
            "host": n["host"],
            "port": n["port"],
            "packets_received": 0,
            "packets_queued": 0,
            "packets_buffered": 0,
            "packets_dropped": 0,
            "parse_errors": 0,
            "validation_errors": 0,
            "reconnect_count": 0,
            "connected_at": None,
            "last_packet_at": None,
            "last_error": None,
        }
        for n in nodes
    }


def _sample_track(track: dict[str, Any]) -> dict[str, Any]:
    return {
        "track_id": track.get("track_id"),
        "lat": track.get("lat"),
        "lon": track.get("lon"),
        "altitude": track.get("altitude"),
        "speed_kmh": round(float(track.get("speed", 0)) * 3.6, 1),
        "heading": track.get("heading"),
        "radar_id": track.get("radar_id"),
    }


async def _radar_loop(radar_id: str, host: str, port: int) -> None:
    st = _stats[radar_id]
    delay = RECONNECT_DELAY_MIN

    while _running:
        st["connected"] = False
        print(f"[CONNECTING] {radar_id} -> {host}:{port}")

        try:
            reader, writer = await asyncio.wait_for(
                asyncio.open_connection(host, port),
                timeout=8.0,
            )
        except (ConnectionRefusedError, OSError, asyncio.TimeoutError) as exc:
            st["last_error"] = str(exc)
            st["reconnect_count"] += 1
            print(f"[CONNECT FAILED] {radar_id}: {exc} — retry in {delay:.0f}s")
            await asyncio.sleep(delay)
            delay = min(delay * 1.5, RECONNECT_DELAY_MAX)
            continue

        st["connected"] = True
        st["connected_at"] = datetime.now(timezone.utc).isoformat()
        st["last_error"] = None
        delay = RECONNECT_DELAY_MIN
        print(f"[RADAR TCP] Connected successfully to {host}:{port} ({radar_id})")

        buf = b""
        try:
            while _running:
                try:
                    chunk = await asyncio.wait_for(reader.read(65535), timeout=60.0)
                except asyncio.TimeoutError:
                    continue

                if not chunk:
                    print(f"[CLIENT EOF] {radar_id}")
                    break

                preview = chunk[:400].decode("utf-8", errors="replace")
                logger.info(
                    f"[RAW FRAME] {radar_id} bytes={len(chunk)} preview={preview[:200]}"
                )
                log_tcp(radar_id, len(chunk), preview)

                if st["packets_received"] % _LOG_RAW_EVERY == 0:
                    print(
                        f"[{radar_id} RAW] bytes={len(chunk)} payload={preview[:200]}..."
                    )

                buf += chunk
                if len(buf) > MAX_LINE_BYTES * 4:
                    buf = buf[-MAX_LINE_BYTES:]

                while b"\n" in buf:
                    line_bytes, buf = buf.split(b"\n", 1)
                    line = line_bytes.decode("utf-8", errors="replace").strip()
                    if not line or len(line) > MAX_LINE_BYTES:
                        continue

                    st["packets_received"] += 1
                    st["last_packet_at"] = datetime.now(timezone.utc).isoformat()

                    try:
                        raw = json.loads(line)
                    except json.JSONDecodeError as exc:
                        st["parse_errors"] += 1
                        if st["parse_errors"] % 10 == 1:
                            print(f"[{radar_id} JSON ERROR] {exc}")
                        continue

                    if not isinstance(raw, dict):
                        st["parse_errors"] += 1
                        continue

                    # Log every raw packet (throttled to avoid log flood)
                    if st["packets_received"] % 10 == 1:
                        print(
                            f"[RAW PACKET] {radar_id} port={port} keys={list(raw.keys())} preview={json.dumps(raw)[:300]}"
                        )

                    if "targets" in raw and isinstance(raw["targets"], list):
                        frame_radar_id = raw.get("radar_id", radar_id)
                        raw["radar_id"] = frame_radar_id
                        raw_targets = raw["targets"]
                        tracks = adapt(raw)
                        n_raw = len(raw_targets)
                        n_adapted = len(tracks)

                        logger.info(
                            f"[PARSED TRACKS] {frame_radar_id} count={n_adapted}"
                        )
                        print(
                            f"[{frame_radar_id} PARSED] tracks_received={n_adapted} (raw_targets={n_raw})"
                        )
                        if tracks and st["packets_received"] % _LOG_RAW_EVERY == 1:
                            print(
                                f"[{frame_radar_id} PARSED] sample={json.dumps(_sample_track(tracks[0]))}"
                            )
                        log_parsed(
                            frame_radar_id,
                            n_adapted,
                            _sample_track(tracks[0]) if tracks else None,
                        )

                        if not tracks:
                            print(
                                f"[{frame_radar_id} PARSED] no valid tracks found in raw payload"
                            )

                        for track in tracks:
                            track["radar_id"] = frame_radar_id
                            track["radar_id_tag"] = frame_radar_id
                            track["source_port"] = port
                            _ingest_track(track, frame_radar_id, port, st)
                    else:
                        raw["radar_id"] = radar_id
                        raw["source_port"] = port
                        tracks = adapt(raw)
                        if tracks:
                            logger.info(
                                f"[PARSED TRACKS] {radar_id} count={len(tracks)}"
                            )
                            log_parsed(radar_id, len(tracks), _sample_track(tracks[0]))
                            for track in tracks:
                                track["source_port"] = port
                                _ingest_track(track, radar_id, port, st)
                        else:
                            logger.info(f"[PARSED TRACKS] {radar_id} count=0")
                            _ingest_track(raw, radar_id, port, st)

        except (ConnectionResetError, BrokenPipeError, OSError) as exc:
            st["last_error"] = str(exc)
            print(f"[CLIENT DISCONNECTED] {radar_id}: {exc}")
        except asyncio.CancelledError:
            break
        except Exception as exc:
            st["last_error"] = str(exc)
            print(f"[CLIENT ERROR] {radar_id}: {exc}")
            logger.exception("multi_sim_client loop error")
        finally:
            st["connected"] = False
            try:
                writer.close()
                await writer.wait_closed()
            except Exception:
                pass

        if _running:
            print(f"[CLIENT RECONNECT] {radar_id} in {delay:.0f}s")
            await asyncio.sleep(delay)
            delay = min(delay * 1.5, RECONNECT_DELAY_MAX)


def _ingest_track(
    track: dict[str, Any], radar_id: str, source_port: int | None, st: dict[str, Any]
) -> None:
    """Validate → buffer for DB → enqueue for processor."""
    track["source"] = "simulator"
    track["radar_id"] = radar_id
    if source_port is not None:
        track["source_port"] = int(source_port)

    track_id = track.get("track_id") or "UNKNOWN"

    # ── Clamp heading to [0, 360) to avoid floating-point edge case ──────────
    if "heading" in track and track["heading"] is not None:
        try:
            h = float(track["heading"]) % 360.0
            track["heading"] = h if h < 360.0 else 0.0
        except (TypeError, ValueError):
            track["heading"] = 0.0

    # ── Clamp signal_strength to valid range ──────────────────────────────────
    if "signal_strength" in track and track["signal_strength"] is not None:
        try:
            ss = float(track["signal_strength"])
            if ss > 0.0:
                track["signal_strength"] = -1.0
            elif ss < -150.0:
                track["signal_strength"] = -150.0
        except (TypeError, ValueError):
            track["signal_strength"] = -75.0
    else:
        track["signal_strength"] = -75.0

    # ── Ensure required fields exist ──────────────────────────────────────────
    if not track.get("timestamp"):
        track["timestamp"] = datetime.now(timezone.utc).isoformat()
    if track.get("lat") is None or track.get("lon") is None:
        st["validation_errors"] += 1
        log_validation(radar_id, 1, 0, False, "missing lat/lon", track_id)
        print(
            f"[VALIDATION] radar={radar_id} track={track_id} after=0 reason=missing lat/lon"
        )
        return

    result = parse_line(json.dumps(track), source_addr=radar_id, source="simulator")

    print(f"[VALIDATION] radar={radar_id} track={track_id} before=1")
    if not result.ok:
        st["validation_errors"] += 1
        log_validation(radar_id, 1, 0, False, result.error, track_id)
        print(
            f"[VALIDATION] radar={radar_id} track={track_id} after=0 reason={result.error}"
        )
        if st["validation_errors"] % 20 == 1:
            print(
                f"[{radar_id} VALIDATION] REJECTED track_id={track_id} reason={result.error}"
            )
        return

    log_validation(radar_id, 1, 1, True, track_id=track_id)
    print(
        f"[VALIDATION] radar={radar_id} track={track_id} after=1 [TARGET VALIDATION PASSED]"
    )
    result.data["radar_id"] = radar_id
    result.data["radar_id_tag"] = radar_id

    # Direct DB buffer (primary persistence path)
    buffer_simulator_track(result.data)
    st["packets_buffered"] += 1
    inc("buffer_ok")

    # Queue for enrichment / fusion (secondary)
    if enqueue_nowait(result.data):
        st["packets_queued"] += 1
        inc("queue_ok")
    else:
        st["packets_dropped"] += 1
        inc("queue_blocked")
        if st["packets_dropped"] % 20 == 1:
            try:
                from app.core.mode_manager import get_mode

                print(
                    f"[{radar_id} QUEUE BLOCKED] mode={get_mode()} "
                    f"track_id={result.data.get('track_id')} (DB buffer still active)"
                )
            except Exception:
                pass


async def start_multi_simulator_client(
    nodes: list[dict[str, Any]] | None = None,
) -> None:
    global _running, _tasks

    if _running and _tasks:
        print("[INGEST] Client ingestion already running")
        return

    active_nodes = nodes or _default_nodes()
    _init_stats(active_nodes)
    _running = True
    _tasks.clear()

    for node in active_nodes:
        rid, host, port = node["radar_id"], node["host"], node["port"]
        print(rid,"kkkkkkkkkkkkk")
        print(f"[INGEST] Client task {rid} -> {host}:{port}")
        _tasks.append(
            asyncio.create_task(
                _radar_loop(rid, host, port),
                name=f"radar-ingest-{rid}",
            )
        )

    print(f"[INGEST] {len(_tasks)} ingestion clients started")


def stop_multi_simulator_client() -> None:
    global _running, _tasks
    _running = False
    for task in _tasks:
        task.cancel()
    _tasks.clear()
    for st in _stats.values():
        st["connected"] = False


def get_multi_client_status() -> dict[str, Any]:
    return {
        "running": _running,
        "radar_count": len(_stats),
        "radars": dict(_stats),
        "connected_count": sum(1 for s in _stats.values() if s["connected"]),
    }


RADAR_NODES = _default_nodes()

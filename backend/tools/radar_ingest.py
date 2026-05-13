#!/usr/bin/env python3
"""
Standalone Radar Ingestion Service
Connects to all 4 simulator ports and writes directly to PostgreSQL.
Runs INDEPENDENTLY of the FastAPI backend and mode system.

Usage:
  python backend/tools/radar_ingest.py

This bypasses the queue/mode-check entirely.
Data goes: Simulator TCP → This script → PostgreSQL directly.

Start this BEFORE or ALONGSIDE the backend.
"""
from __future__ import annotations

import asyncio
import json
import math
import os
import random
import sys
from datetime import datetime, timezone
from typing import Any

# ── Config ────────────────────────────────────────────────────────────────────
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+asyncpg://c2user:postgres@localhost:5432/c2db",
)

RADAR_NODES = [
    {"radar_id": "RADAR_1", "host": os.getenv("RADAR_1_HOST", "127.0.0.1"), "port": int(os.getenv("RADAR_1_PORT", "9100"))},
    {"radar_id": "RADAR_2", "host": os.getenv("RADAR_2_HOST", "127.0.0.1"), "port": int(os.getenv("RADAR_2_PORT", "9101"))},
    {"radar_id": "RADAR_3", "host": os.getenv("RADAR_3_HOST", "127.0.0.1"), "port": int(os.getenv("RADAR_3_PORT", "9102"))},
    {"radar_id": "RADAR_4", "host": os.getenv("RADAR_4_HOST", "127.0.0.1"), "port": int(os.getenv("RADAR_4_PORT", "9103"))},
]

BASE_LAT = float(os.getenv("RADAR_BASE_LAT", "12.9716"))
BASE_LON = float(os.getenv("RADAR_BASE_LON", "77.5946"))
M_PER_DEG = 111_320.0

FLUSH_INTERVAL = 2.0   # seconds between DB flushes
RECONNECT_DELAY = 3.0  # seconds before reconnect

# ── Frequency pool ────────────────────────────────────────────────────────────
_FREQ_POOL = [("2.4GHz", 2440), ("5.8GHz", 5800), ("900MHz", 915)]
_track_freq: dict[str, tuple[str, int]] = {}

def _freq(tid: str) -> tuple[str, int]:
    if tid not in _track_freq:
        _track_freq[tid] = random.choice(_FREQ_POOL)
    return _track_freq[tid]

# ── Coordinate conversion ─────────────────────────────────────────────────────
def _xy_to_latlon(x_m: float, y_m: float) -> tuple[float, float]:
    lat = BASE_LAT + (y_m / M_PER_DEG)
    lon = BASE_LON + (x_m / (M_PER_DEG * math.cos(math.radians(lat))))
    return round(lat, 6), round(lon, 6)

def _range_m(x_m: float, y_m: float) -> float:
    return round(math.sqrt(x_m**2 + y_m**2), 1)

# ── In-memory buffer ──────────────────────────────────────────────────────────
_buffer: dict[str, dict[str, Any]] = {}   # track_id → latest row
_history: list[dict[str, Any]] = []

def _adapt_target(t: dict[str, Any], radar_id: str) -> dict[str, Any] | None:
    """Convert one simulator target dict to a DB-ready row."""
    raw_id = t.get("target_id") or t.get("id") or t.get("track_id")
    if raw_id is None:
        return None

    track_id = f"{radar_id}_{raw_id}"

    # Position
    if "position_x_m" in t or "position_y_m" in t:
        x_m = float(t.get("position_x_m") or 0.0)
        y_m = float(t.get("position_y_m") or 0.0)
        lat, lon = _xy_to_latlon(x_m, y_m)
        range_m  = _range_m(x_m, y_m)
    elif "lat" in t and "lon" in t:
        lat, lon = float(t["lat"]), float(t["lon"])
        dx = (lon - BASE_LON) * M_PER_DEG * math.cos(math.radians(lat))
        dy = (lat - BASE_LAT) * M_PER_DEG
        range_m = round(math.sqrt(dx**2 + dy**2), 1)
    else:
        return None

    speed_mps = float(t.get("velocity_mps") or t.get("speed") or 0.0)
    heading   = float(t.get("heading_deg") or t.get("heading") or 0.0) % 360.0
    altitude  = float(t.get("altitude_m") or t.get("altitude") or 100.0)
    signal    = float(t.get("signal_strength") or t.get("power_dbm") or -75.0)
    dtype     = str(t.get("drone_type") or "DRONE").upper()
    threat    = str(t.get("threat_level") or "LOW").upper()
    ts        = t.get("timestamp_utc") or t.get("timestamp") or datetime.now(timezone.utc).isoformat()
    freq_str, freq_mhz = _freq(track_id)

    return {
        "track_id":    track_id,
        "radar_id":    radar_id,
        "lat":         lat,
        "lon":         lon,
        "altitude":    altitude,
        "speed_kmh":   round(speed_mps * 3.6, 2),
        "heading":     heading,
        "signal_dbm":  signal,
        "drone_type":  dtype,
        "status":      "TRACKED",
        "threat_level": threat,
        "distance_m":  range_m,
        "is_approaching": False,
        "in_restricted_zone": False,
        "anomalies":   "[]",
        "last_updated": ts,
        "frequency":   freq_str,
        "freq_mhz":    freq_mhz,
    }

# ── DB flush ──────────────────────────────────────────────────────────────────
async def _flush(pool: Any) -> None:
    if not _buffer and not _history:
        return

    tracks  = list(_buffer.values())
    history = list(_history)
    _history.clear()

    if not tracks:
        return

    upsert_sql = """
        INSERT INTO radar_tracks (
            track_id, lat, lon, altitude, speed_kmh, heading,
            signal_dbm, drone_type, status, threat_level, distance_m,
            is_approaching, in_restricted_zone, anomalies, last_updated, update_count
        ) VALUES (
            $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15,1
        )
        ON CONFLICT (track_id) DO UPDATE SET
            lat=EXCLUDED.lat, lon=EXCLUDED.lon, altitude=EXCLUDED.altitude,
            speed_kmh=EXCLUDED.speed_kmh, heading=EXCLUDED.heading,
            signal_dbm=EXCLUDED.signal_dbm, drone_type=EXCLUDED.drone_type,
            status=EXCLUDED.status, threat_level=EXCLUDED.threat_level,
            distance_m=EXCLUDED.distance_m, last_updated=EXCLUDED.last_updated,
            update_count=radar_tracks.update_count+1
    """

    history_sql = """
        INSERT INTO radar_track_history (
            track_id, lat, lon, altitude, speed_kmh, heading,
            signal_dbm, drone_type, status, threat_level, recorded_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
    """

    try:
        async with pool.acquire() as conn:
            async with conn.transaction():
                for row in tracks:
                    await conn.execute(upsert_sql,
                        row["track_id"], row["lat"], row["lon"], row["altitude"],
                        row["speed_kmh"], row["heading"], row["signal_dbm"],
                        row["drone_type"], row["status"], row["threat_level"],
                        row["distance_m"], row["is_approaching"],
                        row["in_restricted_zone"], row["anomalies"],
                        row["last_updated"],
                    )
                for row in history[:500]:
                    await conn.execute(history_sql,
                        row["track_id"], row["lat"], row["lon"], row["altitude"],
                        row["speed_kmh"], row["heading"], row["signal_dbm"],
                        row["drone_type"], row["status"], row["threat_level"],
                        row["last_updated"],
                    )
        print(f"[DB COMMIT] tracks={len(tracks)} history={len(history)}")
    except Exception as exc:
        print(f"[DB ERROR] {exc}")

# ── Flush loop ────────────────────────────────────────────────────────────────
async def _flush_loop(pool: Any) -> None:
    while True:
        await asyncio.sleep(FLUSH_INTERVAL)
        await _flush(pool)

# ── Per-radar TCP loop ────────────────────────────────────────────────────────
async def _radar_loop(radar_id: str, host: str, port: int) -> None:
    while True:
        try:
            print(f"[CONNECTING] {radar_id} → {host}:{port}")
            reader, writer = await asyncio.wait_for(
                asyncio.open_connection(host, port),
                timeout=5.0,
            )
            print(f"[CONNECTED] {radar_id}")
            buf = ""

            while True:
                try:
                    chunk = await asyncio.wait_for(reader.read(65535), timeout=30.0)
                except asyncio.TimeoutError:
                    print(f"[IDLE] {radar_id}: no data for 30s, still connected")
                    continue

                if not chunk:
                    print(f"[EOF] {radar_id}: simulator closed connection")
                    break

                buf += chunk.decode("utf-8", errors="replace")

                while "\n" in buf:
                    line, buf = buf.split("\n", 1)
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        frame = json.loads(line)
                    except json.JSONDecodeError:
                        continue

                    targets_raw = frame.get("targets", [])
                    frame_rid   = frame.get("radar_id", radar_id)
                    adapted = 0
                    for t in targets_raw:
                        row = _adapt_target(t, frame_rid)
                        if row:
                            _buffer[row["track_id"]] = row
                            _history.append(dict(row))
                            adapted += 1
                    if adapted:
                        print(f"[FRAME] {frame_rid}: {len(targets_raw)} raw → {adapted} buffered")

        except (ConnectionRefusedError, OSError, asyncio.TimeoutError) as exc:
            print(f"[CONNECT FAILED] {radar_id}: {exc}")
        except Exception as exc:
            print(f"[ERROR] {radar_id}: {exc}")

        print(f"[RETRY] {radar_id} in {RECONNECT_DELAY}s")
        await asyncio.sleep(RECONNECT_DELAY)

# ── Main ──────────────────────────────────────────────────────────────────────
async def main() -> None:
    try:
        import asyncpg
    except ImportError:
        print("ERROR: asyncpg not installed. Run: pip install asyncpg")
        sys.exit(1)

    # Convert SQLAlchemy URL to asyncpg DSN
    dsn = DATABASE_URL.replace("postgresql+asyncpg://", "postgresql://")
    print(f"[DB] Connecting to: {dsn.split('@')[-1]}")

    try:
        pool = await asyncpg.create_pool(dsn, min_size=2, max_size=5)
        print("[DB] Connected")
    except Exception as exc:
        print(f"[DB ERROR] Cannot connect: {exc}")
        sys.exit(1)

    print("=" * 60)
    print("RADAR INGESTION SERVICE")
    print("=" * 60)
    for node in RADAR_NODES:
        print(f"  {node['radar_id']} → {node['host']}:{node['port']}")
    print("=" * 60)

    tasks = [
        asyncio.create_task(_radar_loop(n["radar_id"], n["host"], n["port"]))
        for n in RADAR_NODES
    ]
    tasks.append(asyncio.create_task(_flush_loop(pool)))

    try:
        await asyncio.gather(*tasks)
    except KeyboardInterrupt:
        print("\n[STOPPED]")
    finally:
        await pool.close()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\n[STOPPED]")

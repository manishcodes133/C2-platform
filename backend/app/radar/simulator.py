"""
Radar TCP Simulator
Sends realistic moving radar track data to the TCP server.
Simulates multiple targets with dynamic lat/lon, speed, heading changes.

Usage:
  python -m app.radar.simulator [--host HOST] [--port PORT] [--targets N] [--rate HZ]

Or import and call run_simulator() from tests / tools.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import math
import random
import time
from datetime import datetime, timezone
from typing import Any


# ── Target profiles ───────────────────────────────────────────────────────────

PROFILES = [
    {"type": "QUADCOPTER",         "speed_min": 5,  "speed_max": 20,  "alt_min": 30,  "alt_max": 150,  "sig_min": -75, "sig_max": -45},
    {"type": "FPV_RACER",          "speed_min": 15, "speed_max": 40,  "alt_min": 10,  "alt_max": 100,  "sig_min": -80, "sig_max": -50},
    {"type": "MILITARY_UAV",       "speed_min": 20, "speed_max": 60,  "alt_min": 100, "alt_max": 500,  "sig_min": -60, "sig_max": -35},
    {"type": "LOITERING_MUNITION", "speed_min": 25, "speed_max": 80,  "alt_min": 50,  "alt_max": 300,  "sig_min": -65, "sig_max": -40},
    {"type": "NANO_DRONE",         "speed_min": 3,  "speed_max": 12,  "alt_min": 5,   "alt_max": 50,   "sig_min": -90, "sig_max": -65},
    {"type": "BIRD",               "speed_min": 5,  "speed_max": 18,  "alt_min": 20,  "alt_max": 200,  "sig_min": -95, "sig_max": -70},
]

BASE_LAT = 12.9716
BASE_LON = 77.5946


def _rand(a: float, b: float) -> float:
    return a + random.random() * (b - a)


class SimTarget:
    """One simulated radar target with realistic movement."""

    def __init__(self, track_id: str):
        self.track_id  = track_id
        profile        = random.choice(PROFILES)
        self.drone_type = profile["type"]
        self.speed_min  = profile["speed_min"]
        self.speed_max  = profile["speed_max"]

        # Start at random position within 15 km of base
        angle      = _rand(0, 2 * math.pi)
        range_m    = _rand(2_000, 14_000)
        self.lat   = BASE_LAT + (range_m * math.cos(angle)) / 111_320
        self.lon   = BASE_LON + (range_m * math.sin(angle)) / (111_320 * math.cos(math.radians(BASE_LAT)))
        self.alt   = _rand(profile["alt_min"], profile["alt_max"])
        self.speed = _rand(profile["speed_min"], profile["speed_max"])
        self.heading = _rand(0, 360)
        self.sig   = _rand(profile["sig_min"], profile["sig_max"])
        self._age  = 0
        self._sig_min = profile["sig_min"]
        self._sig_max = profile["sig_max"]

    def step(self, dt: float = 0.1) -> None:
        """Advance target state by dt seconds."""
        self._age += 1
        rad = math.radians(self.heading)
        step = self.speed * dt
        self.lat += (step * math.cos(rad)) / 111_320
        self.lon += (step * math.sin(rad)) / (111_320 * math.cos(math.radians(self.lat)))

        # Random maneuver
        if random.random() < 0.05:
            self.heading = (self.heading + _rand(-25, 25)) % 360
        if random.random() < 0.03:
            self.speed = max(self.speed_min, min(self.speed_max, self.speed + _rand(-3, 3)))

        self.alt = max(5.0, self.alt + _rand(-2, 2))
        self.sig = max(self._sig_min, min(self._sig_max, self.sig + _rand(-1.5, 1.5)))

    def to_packet(self) -> dict[str, Any]:
        return {
            "track_id":        self.track_id,
            "timestamp":       datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "lat":             round(self.lat, 6),
            "lon":             round(self.lon, 6),
            "altitude":        round(self.alt, 1),
            "speed":           round(self.speed, 2),
            "heading":         round(self.heading, 1),
            "signal_strength": round(self.sig, 1),
            "drone_type":      self.drone_type,
            "status":          "TRACKED",
        }

    def is_out_of_range(self) -> bool:
        dist_m = math.sqrt(
            ((self.lat - BASE_LAT) * 111_320) ** 2 +
            ((self.lon - BASE_LON) * 111_320 * math.cos(math.radians(BASE_LAT))) ** 2
        )
        return dist_m > 18_000 or self._age > 3000


# ── Simulator coroutine ───────────────────────────────────────────────────────

async def run_simulator(
    host: str = "127.0.0.1",
    port: int = 5100,
    num_targets: int = 5,
    rate_hz: float = 10.0,       # messages per second per target
    duration_s: float | None = None,
    verbose: bool = True,
) -> None:
    """
    Connect to the radar TCP server and stream simulated track data.

    Args:
        host:        TCP server host
        port:        TCP server port
        num_targets: number of simultaneous targets
        rate_hz:     update rate per target (Hz)
        duration_s:  run for this many seconds (None = forever)
        verbose:     print sent packets
    """
    interval = 1.0 / max(rate_hz, 0.1)
    targets  = [SimTarget(f"TRK_{i:04d}") for i in range(num_targets)]
    tid_seq  = num_targets
    start_ts = time.monotonic()

    print(f"[SIMULATOR] Connecting to {host}:{port} ...")
    while True:
        try:
            reader, writer = await asyncio.open_connection(host, port)
            print(f"[SIMULATOR] Connected. Streaming {num_targets} targets @ {rate_hz} Hz")
            break
        except (ConnectionRefusedError, OSError) as exc:
            print(f"[SIMULATOR] Connection failed: {exc} — retrying in 2s")
            await asyncio.sleep(2)

    sent = 0
    try:
        while True:
            tick_start = time.monotonic()

            # Spawn new target occasionally
            if random.random() < 0.02 and len(targets) < num_targets + 3:
                new_t = SimTarget(f"TRK_{tid_seq:04d}")
                targets.append(new_t)
                tid_seq += 1
                if verbose:
                    print(f"[SIMULATOR] New target spawned: {new_t.track_id} ({new_t.drone_type})")

            for t in targets:
                t.step(dt=interval)
                pkt = t.to_packet()
                line = json.dumps(pkt) + "\n"
                try:
                    writer.write(line.encode())
                    await writer.drain()
                    sent += 1
                    if verbose and sent % 50 == 0:
                        print(f"[SIMULATOR] Sent {sent} | {t.track_id} lat={t.lat:.5f} lon={t.lon:.5f} spd={t.speed:.1f} m/s")
                except (BrokenPipeError, ConnectionResetError, OSError) as exc:
                    print(f"[SIMULATOR] Connection lost: {exc}")
                    return

            # Remove out-of-range targets
            before = len(targets)
            targets = [t for t in targets if not t.is_out_of_range()]
            if len(targets) < before and verbose:
                print(f"[SIMULATOR] {before - len(targets)} target(s) left range")

            # Duration check
            if duration_s and (time.monotonic() - start_ts) >= duration_s:
                print(f"[SIMULATOR] Duration {duration_s}s reached. Sent {sent} packets.")
                break

            # Rate limiting
            elapsed = time.monotonic() - tick_start
            sleep_t = max(0.0, interval - elapsed)
            await asyncio.sleep(sleep_t)

    finally:
        writer.close()
        try:
            await writer.wait_closed()
        except Exception:
            pass
        print(f"[SIMULATOR] Disconnected. Total sent: {sent}")


# ── CLI entry point ───────────────────────────────────────────────────────────

def _cli() -> None:
    parser = argparse.ArgumentParser(description="Radar TCP Simulator")
    parser.add_argument("--host",    default="127.0.0.1", help="TCP server host")
    parser.add_argument("--port",    type=int, default=5100, help="TCP server port")
    parser.add_argument("--targets", type=int, default=5,    help="Number of targets")
    parser.add_argument("--rate",    type=float, default=10.0, help="Update rate Hz")
    parser.add_argument("--duration", type=float, default=None, help="Run duration seconds")
    parser.add_argument("--quiet",   action="store_true", help="Suppress per-packet logs")
    args = parser.parse_args()

    asyncio.run(run_simulator(
        host=args.host,
        port=args.port,
        num_targets=args.targets,
        rate_hz=args.rate,
        duration_s=args.duration,
        verbose=not args.quiet,
    ))


if __name__ == "__main__":
    _cli()

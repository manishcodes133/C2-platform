"""
Standalone Radar TCP Simulator (Developer / Testing Tool)
==========================================================
Simulates moving radar targets with realistic kinematics and transmits
newline-delimited JSON frames over a TCP socket to the C2 Platform listener.

Usage:
  python tools/radar_simulator/simulator.py --port <PORT> [--host HOST] [--targets N] [--rate HZ] [--duration S]

Example:
  python tools/radar_simulator/simulator.py --port 5555 --targets 5 --rate 5.0
"""
from __future__ import annotations

import argparse
import asyncio
import json
import math
import random
import sys
import time
from datetime import datetime, timezone
from typing import Any


PROFILES = [
    {"type": "QUADCOPTER",         "speed_min": 5,  "speed_max": 20,  "alt_min": 30,  "alt_max": 150,  "sig_min": -75, "sig_max": -45},
    {"type": "FPV_RACER",          "speed_min": 15, "speed_max": 40,  "alt_min": 10,  "alt_max": 100,  "sig_min": -80, "sig_max": -50},
    {"type": "MILITARY_UAV",       "speed_min": 20, "speed_max": 60,  "alt_min": 100, "alt_max": 500,  "sig_min": -60, "sig_max": -35},
    {"type": "LOITERING_MUNITION", "speed_min": 25, "speed_max": 80,  "alt_min": 50,  "alt_max": 300,  "sig_min": -65, "sig_max": -40},
    {"type": "NANO_DRONE",         "speed_min": 3,  "speed_max": 12,  "alt_min": 5,   "alt_max": 50,   "sig_min": -90, "sig_max": -65},
    {"type": "BIRD",               "speed_min": 5,  "speed_max": 18,  "alt_min": 20,  "alt_max": 200,  "sig_min": -95, "sig_max": -70},
]


def _rand(a: float, b: float) -> float:
    return a + random.random() * (b - a)


class SimTarget:
    """Simulated radar target with Cartesian coordinates relative to radar origin."""

    def __init__(self, target_id: int):
        self.target_id = target_id
        profile = random.choice(PROFILES)
        self.drone_type = profile["type"]
        self.speed_min = profile["speed_min"]
        self.speed_max = profile["speed_max"]

        # Initial range & azimuth
        self.range_m = _rand(1_500, 15_000)
        self.azimuth_deg = _rand(0, 360)
        self.pos_x = self.range_m * math.cos(math.radians(self.azimuth_deg))
        self.pos_y = self.range_m * math.sin(math.radians(self.azimuth_deg))
        self.alt = _rand(profile["alt_min"], profile["alt_max"])
        self.speed = _rand(profile["speed_min"], profile["speed_max"])
        self.heading = _rand(0, 360)
        self.sig = _rand(profile["sig_min"], profile["sig_max"])

    def step(self, dt: float) -> None:
        """Advance target position based on heading and speed."""
        # Gentle heading drift
        self.heading = (self.heading + _rand(-5, 5) * dt) % 360
        self.speed = max(self.speed_min, min(self.speed_max, self.speed + _rand(-1, 1) * dt))

        rad = math.radians(self.heading)
        self.pos_x += self.speed * math.cos(rad) * dt
        self.pos_y += self.speed * math.sin(rad) * dt

        self.range_m = math.hypot(self.pos_x, self.pos_y)
        self.azimuth_deg = math.degrees(math.atan2(self.pos_y, self.pos_x)) % 360

    def to_dict(self) -> dict[str, Any]:
        return {
            "target_id": self.target_id,
            "position_x_m": round(self.pos_x, 2),
            "position_y_m": round(self.pos_y, 2),
            "velocity_mps": round(self.speed, 2),
            "heading_deg": round(self.heading, 1),
            "angle_deg": round(self.azimuth_deg, 1),
            "range_m": round(self.range_m, 1),
            "altitude_m": round(self.alt, 1),
            "rcs_dbsm": round(self.sig, 1),
            "drone_type": self.drone_type,
            "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        }


async def run_simulator(
    host: str,
    port: int,
    num_targets: int = 5,
    rate_hz: float = 5.0,
    duration_s: float | None = None,
    verbose: bool = True,
) -> None:
    """Connects to the C2 Radar TCP listener on host:port and streams target frames."""
    print(f"[RADAR SIMULATOR] Connecting to C2 Radar listener at {host}:{port}...")
    try:
        reader, writer = await asyncio.open_connection(host, port)
        print(f"[RADAR SIMULATOR] Connected to {host}:{port} successfully!")
    except Exception as exc:
        print(f"[RADAR SIMULATOR] Connection failed: {exc}")
        print(f"[RADAR SIMULATOR] Please verify a Radar Asset with TCP Port {port} is configured in C2.")
        return

    targets = [SimTarget(i + 1) for i in range(num_targets)]
    interval = 1.0 / max(rate_hz, 0.1)
    sent_count = 0
    start_time = time.monotonic()

    try:
        while True:
            tick_start = time.monotonic()

            for t in targets:
                t.step(interval)

            frame = {
                "frame_timestamp_utc": datetime.now(timezone.utc).isoformat(),
                "update_rate_hz": rate_hz,
                "target_count": len(targets),
                "targets": [t.to_dict() for t in targets],
            }

            raw_bytes = (json.dumps(frame) + "\n").encode("utf-8")
            writer.write(raw_bytes)
            await writer.drain()
            sent_count += 1

            if verbose and sent_count % 10 == 0:
                print(f"[RADAR SIMULATOR] Port {port} | Frames sent: {sent_count} | Active targets: {len(targets)}")

            if duration_s and (time.monotonic() - start_time) >= duration_s:
                print(f"[RADAR SIMULATOR] Duration limit ({duration_s}s) reached. Exiting.")
                break

            elapsed = time.monotonic() - tick_start
            sleep_time = max(0.0, interval - elapsed)
            await asyncio.sleep(sleep_time)

    except (BrokenPipeError, ConnectionResetError, OSError) as exc:
        print(f"[RADAR SIMULATOR] Connection to {host}:{port} closed: {exc}")
    finally:
        writer.close()
        try:
            await writer.wait_closed()
        except Exception:
            pass
        print(f"[RADAR SIMULATOR] Disconnected. Total frames transmitted: {sent_count}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Standalone C2 Radar Simulator")
    parser.add_argument("--port", type=int, required=True, help="Target C2 Radar TCP Port (e.g. 5555, 9101)")
    parser.add_argument("--host", default="127.0.0.1", help="C2 Server Host (default: 127.0.0.1)")
    parser.add_argument("--targets", type=int, default=5, help="Number of simulated targets (default: 5)")
    parser.add_argument("--rate", type=float, default=5.0, help="Frame transmission rate in Hz (default: 5.0)")
    parser.add_argument("--duration", type=float, default=None, help="Duration in seconds (default: unlimited)")
    parser.add_argument("--quiet", action="store_true", help="Suppress periodic transmission logs")

    args = parser.parse_args()

    try:
        asyncio.run(
            run_simulator(
                host=args.host,
                port=args.port,
                num_targets=args.targets,
                rate_hz=args.rate,
                duration_s=args.duration,
                verbose=not args.quiet,
            )
        )
    except KeyboardInterrupt:
        print("\n[RADAR SIMULATOR] Interrupted by user. Exiting.")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""
Multi-Radar Simulator — 4 independent radar nodes streaming on separate TCP ports.

Ports:
  9100 → RADAR_1  (Urban — slow, dense, short-range)
  9101 → RADAR_2  (High-speed drones — fast, sparse, medium-range)
  9102 → RADAR_3  (Border — long-range, mixed threats)
  9103 → RADAR_4  (Coastal — random patterns, sea-skimming)

Usage:
  python multi_radar_simulator.py                  # all 4 radars
  python multi_radar_simulator.py --radars 1 2     # only RADAR_1 and RADAR_2
  python multi_radar_simulator.py --hz 5           # 5 Hz update rate

Output format (newline-delimited JSON per frame):
  {
    "radar_id": "RADAR_1",
    "frame_timestamp_utc": "2026-...",
    "target_count": 8,
    "targets": [
      {
        "target_id": "R1_001",
        "radar_id": "RADAR_1",
        "track_id": "R1_001",
        "lat": 12.9820,
        "lon": 77.6039,
        "altitude": 120.0,
        "speed": 45.0,
        "heading": 270.0,
        "velocity_mps": 12.5,
        "range_m": 5000.0,
        "signal_strength": -72.0,
        "drone_type": "QUADCOPTER",
        "threat_level": "LOW",
        "timestamp": "2026-..."
      }
    ]
  }
"""
from __future__ import annotations

import argparse
import asyncio
import json
import math
import multiprocessing
import random
import signal
import sys
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

# ── Base coordinates (Bengaluru, India) ───────────────────────────────────────
BASE_LAT = 12.9716
BASE_LON = 77.5946

# ── Radar profiles ────────────────────────────────────────────────────────────

@dataclass
class RadarProfile:
    radar_id:       str
    name:           str
    port:           int
    num_targets:    int
    speed_min_mps:  float   # m/s
    speed_max_mps:  float
    range_min_m:    float
    range_max_m:    float
    alt_min_m:      float
    alt_max_m:      float
    heading_drift:  float   # max heading change per tick (degrees)
    drone_types:    list[str]
    threat_weights: dict[str, float]  # threat_level → probability weight
    description:    str


RADAR_PROFILES: dict[str, RadarProfile] = {
    "RADAR_1": RadarProfile(
        radar_id      = "RADAR_1",
        name          = "Radar Alpha — Urban",
        port          = 9100,
        num_targets   = 10,
        speed_min_mps = 2.0,    # slow urban drones
        speed_max_mps = 25.0,
        range_min_m   = 200,
        range_max_m   = 8_000,
        alt_min_m     = 10,
        alt_max_m     = 200,
        heading_drift = 15.0,   # erratic urban movement
        drone_types   = ["QUADCOPTER", "NANO_DRONE", "BIRD", "QUADCOPTER", "QUADCOPTER"],
        threat_weights= {"LOW": 0.60, "MEDIUM": 0.30, "HIGH": 0.08, "CRITICAL": 0.02},
        description   = "Urban surveillance — dense, slow, short-range",
    ),
    "RADAR_2": RadarProfile(
        radar_id      = "RADAR_2",
        name          = "Radar Bravo — High-Speed",
        port          = 9101,
        num_targets   = 6,
        speed_min_mps = 30.0,   # fast attack drones
        speed_max_mps = 120.0,
        range_min_m   = 1_000,
        range_max_m   = 18_000,
        alt_min_m     = 50,
        alt_max_m     = 800,
        heading_drift = 5.0,    # straight fast approach
        drone_types   = ["FPV_RACER", "MILITARY_UAV", "LOITERING_MUNITION", "FIXED_WING"],
        threat_weights= {"LOW": 0.10, "MEDIUM": 0.25, "HIGH": 0.40, "CRITICAL": 0.25},
        description   = "High-speed attack drones — fast, sparse, high-threat",
    ),
    "RADAR_3": RadarProfile(
        radar_id      = "RADAR_3",
        name          = "Radar Charlie — Border",
        port          = 9102,
        num_targets   = 8,
        speed_min_mps = 10.0,
        speed_max_mps = 60.0,
        range_min_m   = 5_000,
        range_max_m   = 25_000,  # long range
        alt_min_m     = 100,
        alt_max_m     = 2_000,
        heading_drift = 8.0,
        drone_types   = ["MILITARY_UAV", "FIXED_WING", "QUADCOPTER", "UNKNOWN"],
        threat_weights= {"LOW": 0.20, "MEDIUM": 0.35, "HIGH": 0.30, "CRITICAL": 0.15},
        description   = "Border surveillance — long-range, mixed threats",
    ),
    "RADAR_4": RadarProfile(
        radar_id      = "RADAR_4",
        name          = "Radar Delta — Coastal",
        port          = 9103,
        num_targets   = 7,
        speed_min_mps = 5.0,
        speed_max_mps = 45.0,
        range_min_m   = 500,
        range_max_m   = 15_000,
        alt_min_m     = 2,      # sea-skimming
        alt_max_m     = 150,
        heading_drift = 20.0,   # random coastal patterns
        drone_types   = ["QUADCOPTER", "FIXED_WING", "UNKNOWN", "BIRD", "LOITERING_MUNITION"],
        threat_weights= {"LOW": 0.35, "MEDIUM": 0.30, "HIGH": 0.25, "CRITICAL": 0.10},
        description   = "Coastal patrol — sea-skimming, random patterns",
    ),
}


# ── Target simulation ─────────────────────────────────────────────────────────

class RadarTarget:
    """One simulated target for a specific radar."""

    def __init__(self, target_id: str, profile: RadarProfile):
        self.target_id  = target_id
        self.radar_id   = profile.radar_id
        self.profile    = profile

        # Initial position — random bearing + range from base
        angle    = random.uniform(0, 2 * math.pi)
        range_m  = random.uniform(profile.range_min_m, profile.range_max_m)
        self.lat = BASE_LAT + (range_m * math.cos(angle)) / 111_320
        self.lon = BASE_LON + (range_m * math.sin(angle)) / (
            111_320 * math.cos(math.radians(BASE_LAT))
        )
        self.altitude       = random.uniform(profile.alt_min_m, profile.alt_max_m)
        self.speed_mps      = random.uniform(profile.speed_min_mps, profile.speed_max_mps)
        self.heading        = random.uniform(0, 360)
        self.signal_strength = random.uniform(-95, -45)
        self.drone_type     = random.choice(profile.drone_types)
        self.threat_level   = self._pick_threat()
        self._age           = 0
        self._max_age       = random.randint(60, 300)  # ticks before respawn

    def _pick_threat(self) -> str:
        levels  = list(self.profile.threat_weights.keys())
        weights = list(self.profile.threat_weights.values())
        return random.choices(levels, weights=weights)[0]

    def _range_from_base(self) -> float:
        dx = (self.lon - BASE_LON) * 111_320 * math.cos(math.radians(self.lat))
        dy = (self.lat - BASE_LAT) * 111_320
        return math.sqrt(dx ** 2 + dy ** 2)

    def update(self, dt: float) -> None:
        """Advance position by dt seconds."""
        self._age += 1

        # Respawn if too old or out of range
        if self._age > self._max_age or self._range_from_base() > self.profile.range_max_m * 1.2:
            self.__init__(self.target_id, self.profile)
            return

        # Move
        rad = math.radians(self.heading)
        self.lat += (self.speed_mps * dt * math.cos(rad)) / 111_320
        self.lon += (self.speed_mps * dt * math.sin(rad)) / (
            111_320 * math.cos(math.radians(self.lat))
        )

        # Drift
        self.heading = (self.heading + random.uniform(
            -self.profile.heading_drift, self.profile.heading_drift
        )) % 360
        self.speed_mps = max(
            self.profile.speed_min_mps,
            min(self.profile.speed_max_mps, self.speed_mps + random.uniform(-2, 2)),
        )
        self.altitude = max(
            self.profile.alt_min_m,
            min(self.profile.alt_max_m, self.altitude + random.uniform(-5, 5)),
        )
        self.signal_strength = max(-115, min(-30, self.signal_strength + random.uniform(-1, 1)))

    def to_dict(self) -> dict[str, Any]:
        return {
            "target_id":       self.target_id,
            "radar_id":        self.radar_id,
            "track_id":        self.target_id,   # alias for backend adapter
            "lat":             round(self.lat, 6),
            "lon":             round(self.lon, 6),
            "altitude":        round(self.altitude, 1),
            "speed":           round(self.speed_mps * 3.6, 1),   # km/h for adapter
            "velocity_mps":    round(self.speed_mps, 2),
            "heading":         round(self.heading, 1),
            "heading_deg":     round(self.heading, 1),
            "range_m":         round(self._range_from_base(), 1),
            "signal_strength": round(self.signal_strength, 1),
            "power_dbm":       round(self.signal_strength, 1),
            "drone_type":      self.drone_type,
            "threat_level":    self.threat_level,
            "timestamp":       datetime.now(timezone.utc).isoformat(),
            "timestamp_utc":   datetime.now(timezone.utc).isoformat(),
        }


# ── TCP server for one radar ──────────────────────────────────────────────────

class RadarSimulator:
    """One radar node — TCP server + target simulation loop."""

    def __init__(self, profile: RadarProfile, hz: float = 5.0):
        self.profile  = profile
        self.hz       = hz
        self.interval = 1.0 / hz
        self.targets  = [
            RadarTarget(f"{profile.radar_id}_{i:03d}", profile)
            for i in range(1, profile.num_targets + 1)
        ]
        self._clients: set[asyncio.StreamWriter] = set()

    def _build_frame(self) -> bytes:
        target_dicts = [t.to_dict() for t in self.targets]
        frame = {
            "radar_id":            self.profile.radar_id,
            "frame_timestamp_utc": datetime.now(timezone.utc).isoformat(),
            "target_count":        len(target_dicts),
            "targets":             target_dicts,
        }
        return (json.dumps(frame) + "\n").encode()

    async def _handle_client(
        self,
        reader: asyncio.StreamReader,
        writer: asyncio.StreamWriter,
    ) -> None:
        addr = writer.get_extra_info("peername")
        self._clients.add(writer)
        print(f"[SIM] {self.profile.radar_id} ← client connected: {addr}")
        try:
            # Keep connection alive until client disconnects
            await reader.read()
        except Exception:
            pass
        finally:
            self._clients.discard(writer)
            try:
                writer.close()
                await writer.wait_closed()
            except Exception:
                pass
            print(f"[SIM] {self.profile.radar_id} ← client disconnected: {addr}")

    async def _broadcast_loop(self) -> None:
        """Update targets and broadcast to all connected clients."""
        while True:
            tick_start = time.monotonic()

            for t in self.targets:
                t.update(self.interval)

            if self._clients:
                frame = self._build_frame()
                dead: set[asyncio.StreamWriter] = set()
                for writer in list(self._clients):
                    try:
                        writer.write(frame)
                        await writer.drain()
                    except (ConnectionResetError, BrokenPipeError, OSError):
                        # Only remove on fatal connection errors, not transient ones
                        dead.add(writer)
                    except Exception:
                        pass  # Ignore transient errors — keep client connected
                if dead:
                    self._clients -= dead
                    print(f"[SIM] {self.profile.radar_id}: removed {len(dead)} dead client(s)")

            print(
                f"[SIM] {self.profile.radar_id} → {len(self.targets)} targets"
                f" @ port {self.profile.port}"
                f" | clients: {len(self._clients)}"
            )

            elapsed = time.monotonic() - tick_start
            await asyncio.sleep(max(0, self.interval - elapsed))

    async def run(self) -> None:
        try:
            server = await asyncio.start_server(
                self._handle_client,
                "0.0.0.0",
                self.profile.port,
            )
        except OSError as exc:
            if getattr(exc, "winerror", None) == 10048 or exc.errno in (98, 10048):
                print(
                    f"[SIM ERROR] Port {self.profile.port} already in use for {self.profile.radar_id}.\n"
                    f"  → Do NOT start a second simulator on this port.\n"
                    f"  → Keep ONE multi_radar_simulator.py process running.\n"
                    f"  → In the UI, click SIMULATOR to connect ingestion clients only."
                )
            raise
        addr = server.sockets[0].getsockname()
        print(f"[SIM] {self.profile.radar_id} listening on {addr[0]}:{addr[1]}")
        print(f"      {self.profile.description}")
        print(f"      Targets: {self.profile.num_targets} | Rate: {self.hz} Hz")

        async with server:
            await asyncio.gather(
                server.serve_forever(),
                self._broadcast_loop(),
            )


# ── Per-process entry point ───────────────────────────────────────────────────

def _run_radar_process(radar_id: str, hz: float) -> None:
    """Entry point for each subprocess — runs one radar node."""
    # Ignore SIGINT in child processes (parent handles shutdown)
    signal.signal(signal.SIGINT, signal.SIG_IGN)

    profile   = RADAR_PROFILES[radar_id]
    simulator = RadarSimulator(profile, hz=hz)

    try:
        asyncio.run(simulator.run())
    except KeyboardInterrupt:
        pass


# ── Main launcher ─────────────────────────────────────────────────────────────

def main() -> None:
    parser = argparse.ArgumentParser(description="Multi-Radar Simulator")
    parser.add_argument(
        "--radars", nargs="+", type=int, default=[1, 2, 3, 4],
        metavar="N", help="Radar numbers to start (e.g. --radars 1 2 3 4)",
    )
    parser.add_argument(
        "--hz", type=float, default=5.0,
        help="Update rate in Hz (default: 5)",
    )
    args = parser.parse_args()

    radar_ids = [f"RADAR_{n}" for n in args.radars]
    invalid   = [rid for rid in radar_ids if rid not in RADAR_PROFILES]
    if invalid:
        print(f"❌ Unknown radar IDs: {invalid}")
        print(f"   Valid: {list(RADAR_PROFILES.keys())}")
        sys.exit(1)

    print("=" * 70)
    print("MULTI-RADAR SIMULATOR")
    print("=" * 70)
    for rid in radar_ids:
        p = RADAR_PROFILES[rid]
        print(f"  {rid:10s} -> port {p.port}  |  {p.description}")
    print(f"\n  Update rate: {args.hz} Hz  |  Interval: {1/args.hz*1000:.0f} ms")
    print("=" * 70)
    print("  Connect backend simulator_client to each port.")
    print("  Press Ctrl+C to stop all radars.")
    print("=" * 70)

    processes: list[multiprocessing.Process] = []
    for rid in radar_ids:
        p = multiprocessing.Process(
            target=_run_radar_process,
            args=(rid, args.hz),
            name=rid,
            daemon=True,
        )
        p.start()
        processes.append(p)
        print(f"[LAUNCHER] Started {rid} (PID {p.pid})")

    try:
        for p in processes:
            p.join()
    except KeyboardInterrupt:
        print("\n[LAUNCHER] Shutting down all radars...")
        for p in processes:
            p.terminate()
        for p in processes:
            p.join(timeout=3)
        print("[LAUNCHER] All radars stopped.")


if __name__ == "__main__":
    main()

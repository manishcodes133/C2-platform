#!/usr/bin/env python3
"""
vehicle_simulator.py
====================
Simulates exactly 20 vehicles sending GPS telemetry to the Vehicle TCP Server.

Fleet distribution (Task 6):
  ARMR  × 5  → VEHICLE_ARMORED
  PTL   × 5  → VEHICLE_PATROL
  TRK   × 5  → VEHICLE_TRUCK
  SUP   × 5  → VEHICLE_MEDICAL   (support/medical)

Each vehicle has a FIXED device_code that maps to a real DB asset.
No random UUIDs per packet — device_code is stable across restarts.

Windows socket stability (Task 11):
  - One persistent TCP connection per vehicle (not per packet)
  - Exponential back-off reconnect (max 30 s)
  - SO_LINGER(0) + explicit close to release ports immediately
  - send timeout to prevent blocking threads
  - Graceful shutdown on Ctrl-C
"""

import json
import math
import random
import socket
import threading
import time
import signal
import sys
from dataclasses import dataclass, field
from typing import Optional

# ── Config ────────────────────────────────────────────────────────────────────

SERVER_HOST = "127.0.0.1"
SERVER_PORT = 5001

SEND_INTERVAL   = 1.0   # seconds between telemetry packets per vehicle
RECONNECT_MIN   = 2.0   # initial reconnect delay
RECONNECT_MAX   = 30.0  # max reconnect delay
SEND_TIMEOUT    = 5.0   # socket send timeout

# Delhi NCR bounding box — vehicles roam inside this area
BASE_LAT = 28.6139
BASE_LON = 77.2090
AREA_DEG = 0.25         # ±0.25° ≈ 25 km radius

# ── Fleet definition ──────────────────────────────────────────────────────────

FLEET_DISTRIBUTION = {
    "ARMR": ("VEHICLE_ARMORED", 5),
    "PTL":  ("VEHICLE_PATROL",  5),
    "TRK":  ("VEHICLE_TRUCK",   5),
    "SUP":  ("VEHICLE_MEDICAL", 5),
}


def _build_fleet() -> list[dict]:
    fleet = []
    for prefix, (vtype, count) in FLEET_DISTRIBUTION.items():
        for i in range(1, count + 1):
            device_code = f"{prefix}-{i:03d}"
            fleet.append({
                "device_code":  device_code,
                "vehicle_type": vtype,
                "name":         f"{vtype.replace('VEHICLE_', '').title()} {i:02d}",
                # Spread initial positions across the area
                "lat": BASE_LAT + random.uniform(-AREA_DEG, AREA_DEG),
                "lon": BASE_LON + random.uniform(-AREA_DEG, AREA_DEG),
                "heading": random.uniform(0, 360),
                "speed":   random.uniform(5, 40),
            })
    return fleet


# ── Vehicle state ─────────────────────────────────────────────────────────────

@dataclass
class VehicleState:
    device_code:  str
    vehicle_type: str
    lat:          float
    lon:          float
    heading:      float       # degrees
    speed:        float       # km/h
    battery:      int   = field(default_factory=lambda: random.randint(60, 100))
    ignition:     bool  = True

    def move(self) -> None:
        """Advance position by one tick."""
        # Occasionally change heading and speed
        if random.random() < 0.05:
            self.heading = (self.heading + random.uniform(-30, 30)) % 360
        if random.random() < 0.03:
            self.speed = max(0, min(80, self.speed + random.uniform(-10, 10)))

        # Convert speed (km/h) to degrees per second
        speed_deg_per_sec = (self.speed / 3600) / 111_000 * 1_000_000 / 1_000_000
        rad = math.radians(self.heading)
        self.lat += speed_deg_per_sec * math.cos(rad) * SEND_INTERVAL
        self.lon += speed_deg_per_sec * math.sin(rad) * SEND_INTERVAL

        # Bounce off bounding box
        if abs(self.lat - BASE_LAT) > AREA_DEG:
            self.heading = (180 - self.heading) % 360
        if abs(self.lon - BASE_LON) > AREA_DEG:
            self.heading = (360 - self.heading) % 360

        # Slowly drain battery
        if random.random() < 0.01:
            self.battery = max(5, self.battery - 1)

    def to_packet(self) -> bytes:
        payload = {
            "device_code":  self.device_code,
            "vehicle_type": self.vehicle_type,
            "type":         self.vehicle_type,
            "latitude":     round(self.lat, 6),
            "longitude":    round(self.lon, 6),
            "speed_kmh":    round(self.speed, 1),
            "heading_deg":  round(self.heading, 1),
            "battery_pct":  self.battery,
            "ignition":     self.ignition,
            "device_health": "OK",
        }
        return (json.dumps(payload) + "\n").encode()


# ── Socket helpers ────────────────────────────────────────────────────────────

def _make_socket() -> socket.socket:
    """Create a TCP socket with proper options to avoid WinError 10055."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    # SO_LINGER(on, 0) — RST on close, releases port immediately
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER,
                    bytes([1, 0, 0, 0, 0, 0, 0, 0]))
    sock.settimeout(SEND_TIMEOUT)
    return sock


def _close_socket(sock: Optional[socket.socket]) -> None:
    if sock is None:
        return
    try:
        sock.shutdown(socket.SHUT_RDWR)
    except Exception:
        pass
    try:
        sock.close()
    except Exception:
        pass


# ── Per-vehicle thread ────────────────────────────────────────────────────────

_stop_event = threading.Event()


def _vehicle_thread(state: VehicleState) -> None:
    reconnect_delay = RECONNECT_MIN
    sock: Optional[socket.socket] = None

    while not _stop_event.is_set():
        # ── Connect ──────────────────────────────────────────────────────
        try:
            _close_socket(sock)
            sock = _make_socket()
            sock.connect((SERVER_HOST, SERVER_PORT))
            reconnect_delay = RECONNECT_MIN   # reset on success
            print(f"[{state.device_code}] connected")
        except Exception as exc:
            print(f"[{state.device_code}] connect failed: {exc} — retry in {reconnect_delay:.0f}s")
            _close_socket(sock)
            sock = None
            _stop_event.wait(reconnect_delay)
            reconnect_delay = min(reconnect_delay * 2, RECONNECT_MAX)
            continue

        # ── Send loop ─────────────────────────────────────────────────────
        while not _stop_event.is_set():
            try:
                state.move()
                sock.sendall(state.to_packet())
            except (socket.timeout, OSError, BrokenPipeError) as exc:
                print(f"[{state.device_code}] send error: {exc} — reconnecting")
                break   # outer loop will reconnect

            _stop_event.wait(SEND_INTERVAL)

    _close_socket(sock)
    print(f"[{state.device_code}] stopped")


# ── Main ──────────────────────────────────────────────────────────────────────

def main() -> None:
    fleet_defs = _build_fleet()
    states = [
        VehicleState(
            device_code=v["device_code"],
            vehicle_type=v["vehicle_type"],
            lat=v["lat"],
            lon=v["lon"],
            heading=v["heading"],
            speed=v["speed"],
        )
        for v in fleet_defs
    ]

    print(f"🚗 Starting {len(states)} vehicle simulators → {SERVER_HOST}:{SERVER_PORT}")
    for s in states:
        print(f"   {s.device_code:12s}  {s.vehicle_type}")

    threads = [
        threading.Thread(target=_vehicle_thread, args=(s,), daemon=True, name=s.device_code)
        for s in states
    ]

    def _shutdown(sig, frame):
        print("\n⏹  Stopping simulator...")
        _stop_event.set()

    signal.signal(signal.SIGINT,  _shutdown)
    signal.signal(signal.SIGTERM, _shutdown)

    for t in threads:
        t.start()

    # Stagger starts slightly to avoid thundering-herd on the server
    time.sleep(0.1)

    # Wait until stop signal
    _stop_event.wait()

    # Give threads a moment to exit cleanly
    for t in threads:
        t.join(timeout=3.0)

    print("✅ Simulator stopped.")


if __name__ == "__main__":
    main()

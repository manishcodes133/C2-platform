#!/usr/bin/env python3
"""
test_radar_tcp_device.py — Standalone External Radar Device Simulator / Test Tool.

Purpose:
  Simulates a real-world hardware Radar device communicating over TCP.
  Emits newline-delimited JSON telemetry to verify C2 Platform real-time ingestion,
  normalization, WebSocket broadcasting, and tactical UI rendering.

Modes:
  1. server (Default):
     Acts as a hardware Radar device. Listens on IP:PORT (e.g. 0.0.0.0:5005).
     The C2 platform connects to this device as an adaptive client.
  2. client:
     Acts as a device pushing data into the C2 platform. Connects to C2 listening port.

Usage Examples:
  # Server mode on port 5005 (C2 connects to 127.0.0.1:5005)
  python tools/test_radar_tcp_device.py --mode server --port 5005

  # Client mode connecting to C2 listening on port 5002
  python tools/test_radar_tcp_device.py --mode client --host 127.0.0.1 --port 5002

  # Custom tracks and emission rate
  python tools/test_radar_tcp_device.py --port 5005 --interval 0.5 --tracks 4 --range-km 15
"""

import argparse
import asyncio
import json
import math
import random
import signal
import sys
import time
from typing import Optional


class SimulatedDrone:
    def __init__(self, track_id: str, max_range_m: float, radar_lat: float, radar_lon: float):
        self.track_id = track_id
        self.max_range_m = max_range_m
        self.radar_lat = radar_lat
        self.radar_lon = radar_lon

        # Initial polar coordinates
        self.distance_m = random.uniform(max_range_m * 0.2, max_range_m * 0.8)
        self.bearing_deg = random.uniform(0, 360)
        self.speed_kmh = random.uniform(25.0, 75.0)
        self.heading_deg = random.uniform(0, 360)
        self.altitude_m = random.uniform(40.0, 180.0)
        self.threat_level = random.choice(["LOW", "MEDIUM", "HIGH", "CRITICAL"])
        self.drone_type = random.choice(["QUADCOPTER", "FIXED_WING", "OCTOCOPTER", "DJI_MAVIC"])

    def update(self, dt: float):
        # Move target in direction of heading
        speed_mps = self.speed_kmh / 3.6
        travel_m = speed_mps * dt

        # Current cartesian offset from radar
        cur_rad = math.radians(self.bearing_deg)
        x = self.distance_m * math.sin(cur_rad)
        y = self.distance_m * math.cos(cur_rad)

        # Move by travel_m along heading
        hdg_rad = math.radians(self.heading_deg)
        x += travel_m * math.sin(hdg_rad)
        y += travel_m * math.cos(hdg_rad)

        # Compute new polar coordinates
        self.distance_m = math.sqrt(x**2 + y**2)
        new_bearing = math.degrees(math.atan2(x, y))
        self.bearing_deg = (new_bearing + 360) % 360

        # Boundary check: bounce back toward center if leaving max range
        if self.distance_m > self.max_range_m:
            self.heading_deg = (self.bearing_deg + 180 + random.uniform(-30, 30)) % 360

        # Gentle altitude & speed fluctuations
        self.altitude_m = max(10.0, min(300.0, self.altitude_m + random.uniform(-2.0, 2.0)))
        self.speed_kmh = max(15.0, min(90.0, self.speed_kmh + random.uniform(-1.5, 1.5)))

    def to_dict(self) -> dict:
        return {
            "track_id": self.track_id,
            "target_id": self.track_id,
            "distance_m": round(self.distance_m, 1),
            "range_m": round(self.distance_m, 1),
            "bearing": round(self.bearing_deg, 1),
            "azimuth_deg": round(self.bearing_deg, 1),
            "heading": round(self.heading_deg, 1),
            "speed_kmh": round(self.speed_kmh, 1),
            "velocity_mps": round(self.speed_kmh / 3.6, 2),
            "altitude_m": round(self.altitude_m, 1),
            "threat_level": self.threat_level,
            "drone_type": self.drone_type,
            "signal_dbm": round(random.uniform(-85.0, -55.0), 1),
            "timestamp": time.time(),
        }


async def run_server(host: str, port: int, interval: float, tracks_count: int, range_km: float, lat: float, lon: float):
    print(f"[*] Starting Radar Device TCP Server on {host}:{port}...")
    print(f"[*] Simulating {tracks_count} target tracks within {range_km} km circle range (Update interval: {interval}s)")

    drones = [
        SimulatedDrone(f"TGT-{101 + i}", range_km * 1000.0, lat, lon)
        for i in range(tracks_count)
    ]

    active_clients: set[asyncio.StreamWriter] = set()

    async def client_handler(reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
        peer = writer.get_extra_info("peername")
        print(f"[+] C2 Platform Client Connected from {peer}")
        active_clients.add(writer)
        try:
            while not reader.at_eof():
                # Keep read open to detect client disconnection
                data = await reader.read(1024)
                if not data:
                    break
        except Exception as e:
            pass
        finally:
            print(f"[-] Client Disconnected: {peer}")
            active_clients.discard(writer)
            writer.close()
            try:
                await writer.wait_closed()
            except Exception:
                pass

    server = await asyncio.start_server(client_handler, host, port)
    print(f"[✓] Radar Device Ready. Waiting for C2 connection on {host}:{port}...\n")

    last_time = time.time()
    packet_count = 0

    try:
        while True:
            await asyncio.sleep(interval)
            now = time.time()
            dt = now - last_time
            last_time = now

            for drone in drones:
                drone.update(dt)

            if active_clients:
                payload = {
                    "device": "RADAR_SIM_PRO",
                    "status": "OPERATIONAL",
                    "timestamp": now,
                    "targets": [d.to_dict() for d in drones],
                }
                msg = (json.dumps(payload) + "\n").encode("utf-8")

                dead_clients = set()
                for writer in active_clients:
                    try:
                        writer.write(msg)
                        await writer.drain()
                    except Exception:
                        dead_clients.add(writer)

                for dc in dead_clients:
                    active_clients.discard(dc)

                packet_count += 1
                if packet_count % 5 == 0:
                    print(f"--> Transmitted telemetry frame #{packet_count} with {len(drones)} tracks to {len(active_clients)} client(s)")
    finally:
        server.close()
        await server.wait_closed()


async def run_client(host: str, port: int, interval: float, tracks_count: int, range_km: float, lat: float, lon: float):
    print(f"[*] Starting Radar Device in CLIENT mode, connecting to C2 at {host}:{port}...")

    drones = [
        SimulatedDrone(f"TGT-{201 + i}", range_km * 1000.0, lat, lon)
        for i in range(tracks_count)
    ]

    while True:
        try:
            print(f"[*] Connecting to {host}:{port}...")
            reader, writer = await asyncio.open_connection(host, port)
            print(f"[✓] Connected to C2 at {host}:{port}! Streaming telemetry...")

            last_time = time.time()
            packet_count = 0

            while True:
                await asyncio.sleep(interval)
                now = time.time()
                dt = now - last_time
                last_time = now

                for drone in drones:
                    drone.update(dt)

                payload = {
                    "device": "RADAR_SIM_PRO",
                    "status": "OPERATIONAL",
                    "timestamp": now,
                    "targets": [d.to_dict() for d in drones],
                }
                writer.write((json.dumps(payload) + "\n").encode("utf-8"))
                await writer.drain()

                packet_count += 1
                if packet_count % 5 == 0:
                    print(f"--> Pushed telemetry frame #{packet_count} ({len(drones)} tracks)")

        except (ConnectionRefusedError, OSError) as e:
            print(f"[!] Connection failed: {e}. Retrying in 2 seconds...")
            await asyncio.sleep(2.0)
        except Exception as e:
            print(f"[!] Error: {e}. Reconnecting...")
            await asyncio.sleep(2.0)


def main():
    parser = argparse.ArgumentParser(description="External Radar TCP Device Test Tool")
    parser.add_argument("--mode", choices=["server", "client"], default="server", help="TCP mode (default: server)")
    parser.add_argument("--host", default="0.0.0.0", help="Host/IP to bind or connect (default: 0.0.0.0)")
    parser.add_argument("--port", type=int, default=5005, help="TCP port (default: 5005)")
    parser.add_argument("--interval", type=float, default=1.0, help="Packet interval in seconds (default: 1.0)")
    parser.add_argument("--tracks", type=int, default=3, help="Number of simulated targets (default: 3)")
    parser.add_argument("--range-km", type=float, default=15.0, help="Radar circle range in km (default: 15.0)")
    parser.add_argument("--lat", type=float, default=13.0827, help="Radar latitude (default: 13.0827)")
    parser.add_argument("--lon", type=float, default=80.2707, help="Radar longitude (default: 80.2707)")
    args = parser.parse_args()

    # If in client mode and host is 0.0.0.0, connect to 127.0.0.1
    if args.mode == "client" and args.host == "0.0.0.0":
        args.host = "127.0.0.1"

    try:
        if args.mode == "server":
            asyncio.run(run_server(args.host, args.port, args.interval, args.tracks, args.range_km, args.lat, args.lon))
        else:
            asyncio.run(run_client(args.host, args.port, args.interval, args.tracks, args.range_km, args.lat, args.lon))
    except KeyboardInterrupt:
        print("\n[*] Exiting test radar device tool.")


if __name__ == "__main__":
    main()

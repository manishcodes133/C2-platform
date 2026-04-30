#!/usr/bin/env python3
"""
Radar Simulation Engine — Defense-Grade Anti-Drone System
Generates realistic radar detection data with:
• Multiple drone types (quadcopter, FPV, military UAV, nano, loitering munition)
• Realistic physics (range, azimuth, elevation, speed, RCS)
• False positives (birds, noise)
• Real-time streaming via WebSocket (100ms intervals)
• ~3000 detection points over time

Usage:
  python radar_simulator.py --host localhost --port 8000 --ws-path /ws/radar
"""
import argparse
import asyncio
import json
import math
import random
import time
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from typing import Literal

import websockets


# ── Drone type definitions ───────────────────────────────────────────────────

@dataclass
class DroneProfile:
    type_name:    str
    speed_min:    float  # m/s
    speed_max:    float
    altitude_min: float  # m
    altitude_max: float
    rcs_min:      float  # m² (radar cross-section)
    rcs_max:      float
    maneuver:     float  # 0-1 (how erratic)
    threat_level: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"]


DRONE_TYPES = {
    "QUADCOPTER":         DroneProfile("Quadcopter",         5,  20,  30,  150, 0.01, 0.05, 0.3, "LOW"),
    "FPV_RACER":          DroneProfile("FPV Racer",         15,  40,  10,  100, 0.008, 0.03, 0.6, "MEDIUM"),
    "MILITARY_UAV":       DroneProfile("Military UAV",      20,  60, 100,  500, 0.05, 0.15, 0.2, "HIGH"),
    "NANO_DRONE":         DroneProfile("Nano Drone",         3,  12,  10,   50, 0.002, 0.01, 0.5, "MEDIUM"),
    "LOITERING_MUNITION": DroneProfile("Loitering Munition",25,  80,  50,  300, 0.03, 0.10, 0.4, "CRITICAL"),
    "BIRD":               DroneProfile("Bird (False+)",      5,  18,  20,  200, 0.005, 0.02, 0.8, "LOW"),
}


# ── Radar detection ───────────────────────────────────────────────────────────

@dataclass
class RadarDetection:
    id:         str
    type:       str
    range_m:    float
    azimuth:    float   # degrees (0-360)
    elevation:  float   # degrees (0-90)
    speed:      float   # m/s
    rcs:        float   # m²
    confidence: float   # 0-1
    lat:        float
    lon:        float
    altitude:   float   # m
    timestamp:  str
    status:     Literal["NEW", "TRACKING", "LOST"]


# ── Radar simulation state ───────────────────────────────────────────────────

class RadarSimulator:
    def __init__(self, base_lat=12.9716, base_lon=77.5946, max_range_km=15.0):
        self.base_lat = base_lat
        self.base_lon = base_lon
        self.max_range_m = max_range_km * 1000
        self.targets: list[dict] = []
        self.detection_id = 0
        self.tick = 0

    def spawn_target(self, drone_type: str) -> dict:
        """Create a new target at random position on radar perimeter."""
        profile = DRONE_TYPES[drone_type]
        angle   = random.uniform(0, 2 * math.pi)
        range_m = random.uniform(self.max_range_m * 0.6, self.max_range_m * 0.95)

        # Polar → Cartesian → Lat/Lon
        x = range_m * math.cos(angle)
        y = range_m * math.sin(angle)
        lat = self.base_lat + (y / 111320)
        lon = self.base_lon + (x / (111320 * math.cos(math.radians(self.base_lat))))

        speed     = random.uniform(profile.speed_min, profile.speed_max)
        altitude  = random.uniform(profile.altitude_min, profile.altitude_max)
        rcs       = random.uniform(profile.rcs_min, profile.rcs_max)
        heading   = random.uniform(0, 360)
        elevation = math.degrees(math.atan2(altitude, range_m))

        return {
            "id":         f"TGT_{self.detection_id:04d}",
            "type":       profile.type_name,
            "lat":        lat,
            "lon":        lon,
            "altitude":   altitude,
            "speed":      speed,
            "heading":    heading,
            "rcs":        rcs,
            "maneuver":   profile.maneuver,
            "threat":     profile.threat_level,
            "status":     "NEW",
            "age":        0,
        }

    def update_targets(self, dt=0.1):
        """Move targets, age them, remove stale ones."""
        self.tick += 1

        # Spawn new targets occasionally
        if self.tick % 50 == 0 and len(self.targets) < 12:
            # Weighted spawn: more common drones spawn more often
            weights = [0.35, 0.25, 0.15, 0.10, 0.08, 0.07]  # quad, fpv, military, nano, munition, bird
            drone_type = random.choices(list(DRONE_TYPES.keys()), weights=weights)[0]
            self.targets.append(self.spawn_target(drone_type))
            self.detection_id += 1

        # Update each target
        for t in self.targets:
            t["age"] += 1

            # Move target
            rad  = math.radians(t["heading"])
            step = t["speed"] * dt
            dx   = step * math.sin(rad)
            dy   = step * math.cos(rad)
            t["lat"] += dy / 111320
            t["lon"] += dx / (111320 * math.cos(math.radians(t["lat"])))

            # Maneuver (random heading change)
            if random.random() < t["maneuver"] * 0.05:
                t["heading"] = (t["heading"] + random.uniform(-30, 30)) % 360

            # Speed variation
            profile = next((p for p in DRONE_TYPES.values() if p.type_name == t["type"]), None)
            if profile:
                t["speed"] = max(profile.speed_min, min(profile.speed_max, t["speed"] + random.uniform(-1, 1)))

            # Altitude drift
            t["altitude"] = max(5, t["altitude"] + random.uniform(-2, 2))

            # Status lifecycle
            if t["status"] == "NEW" and t["age"] > 3:
                t["status"] = "TRACKING"
            if t["age"] > 200:  # ~20 seconds
                t["status"] = "LOST"

        # Remove lost targets
        self.targets = [t for t in self.targets if t["status"] != "LOST"]

    def generate_detections(self) -> list[RadarDetection]:
        """Convert current targets to radar detection messages."""
        detections: list[RadarDetection] = []

        for t in self.targets:
            # Compute range/azimuth/elevation from base
            dx = (t["lon"] - self.base_lon) * 111320 * math.cos(math.radians(t["lat"]))
            dy = (t["lat"] - self.base_lat) * 111320
            range_m   = math.sqrt(dx**2 + dy**2)
            azimuth   = (math.degrees(math.atan2(dx, dy)) + 360) % 360
            elevation = math.degrees(math.atan2(t["altitude"], range_m))

            # Confidence: decreases with range, RCS, and maneuver
            base_conf = 0.95 - (range_m / self.max_range_m) * 0.3
            rcs_factor = min(1.0, t["rcs"] / 0.05)
            maneuver_penalty = t["maneuver"] * 0.15
            confidence = max(0.3, min(0.99, base_conf * rcs_factor - maneuver_penalty + random.uniform(-0.05, 0.05)))

            # False positive: birds have lower confidence
            if t["type"] == "Bird (False+)":
                confidence = random.uniform(0.25, 0.55)

            detections.append(RadarDetection(
                id=t["id"],
                type=t["type"],
                range_m=range_m,
                azimuth=azimuth,
                elevation=elevation,
                speed=t["speed"],
                rcs=t["rcs"],
                confidence=confidence,
                lat=t["lat"],
                lon=t["lon"],
                altitude=t["altitude"],
                timestamp=datetime.now(timezone.utc).isoformat(),
                status=t["status"],
            ))

        return detections


# ── WebSocket streaming ───────────────────────────────────────────────────────

async def stream_radar_data(ws_url: str, interval_ms=100):
    """Connect to WebSocket and stream radar detections."""
    sim = RadarSimulator()
    print(f"🛰️  Radar Simulator starting — streaming to {ws_url}")
    print(f"📡 Generating detections every {interval_ms}ms")

    async with websockets.connect(ws_url) as websocket:
        print("✅ Connected to WebSocket")
        sent_count = 0

        while True:
            sim.update_targets(dt=interval_ms / 1000)
            detections = sim.generate_detections()

            for det in detections:
                payload = {
                    "type": "radar_detection",
                    "data": asdict(det),
                }
                await websocket.send(json.dumps(payload))
                sent_count += 1

            if sent_count % 100 == 0:
                print(f"📊 Sent {sent_count} detections | Active targets: {len(sim.targets)}")

            await asyncio.sleep(interval_ms / 1000)


# ── CLI ───────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(description="Radar Simulator for Anti-Drone System")
    parser.add_argument("--host", default="localhost", help="Backend host")
    parser.add_argument("--port", type=int, default=8000, help="Backend port")
    parser.add_argument("--ws-path", default="/ws/radar", help="WebSocket path")
    parser.add_argument("--interval", type=int, default=100, help="Interval in ms")
    args = parser.parse_args()

    ws_url = f"ws://{args.host}:{args.port}{args.ws_path}"

    try:
        asyncio.run(stream_radar_data(ws_url, interval_ms=args.interval))
    except KeyboardInterrupt:
        print("\n🛑 Radar simulator stopped")
    except Exception as exc:
        print(f"❌ Error: {exc}")


if __name__ == "__main__":
    main()

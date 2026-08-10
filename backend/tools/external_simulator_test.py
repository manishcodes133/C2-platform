# #!/usr/bin/env python3
# """
# External Radar Simulator Test Server
# Simulates an external radar system sending data to the Anti-Drone system.

# Usage:
#     python external_simulator_test.py

# This script:
# 1. Starts a TCP server on port 9100
# 2. Generates simulated radar tracks
# 3. Sends newline-delimited JSON to connected clients
# 4. Perfect for testing SIMULATOR mode

# Data Format:
#     { "track_id": "TRK_001", "timestamp": "...", "lat": 28.61, "lon": 77.20, "speed": 45, "heading": 270 }
# """
# import asyncio
# import json
# import math
# import random
# import time
# from datetime import datetime, timezone

# # ── Configuration ─────────────────────────────────────────────────────────────
# HOST = "127.0.0.1"
# PORT = 9100
# BASE_LAT = 28.6139  # New Delhi
# BASE_LON = 77.2090
# NUM_TARGETS = 5
# UPDATE_RATE_HZ = 2.0  # 2 updates per second

# # ── Target simulation ─────────────────────────────────────────────────────────

# class SimulatedTarget:
#     def __init__(self, track_id: str):
#         self.track_id = track_id
#         # Random position around base
#         angle = random.uniform(0, 2 * math.pi)
#         dist_km = random.uniform(1, 10)
#         self.lat = BASE_LAT + (dist_km * math.cos(angle)) / 111.32
#         self.lon = BASE_LON + (dist_km * math.sin(angle)) / (111.32 * math.cos(math.radians(BASE_LAT)))
#         self.altitude = random.uniform(50, 500)
#         self.speed = random.uniform(20, 100)  # km/h
#         self.heading = random.uniform(0, 360)
#         self.signal_strength = random.uniform(-95, -50)
#         self.drone_type = random.choice(["QUADCOPTER", "FIXED_WING", "BIRD", "UNKNOWN"])

#     def update(self, dt: float):
#         """Update position based on speed and heading."""
#         # Convert speed from km/h to degrees per second
#         speed_deg_per_sec = (self.speed / 3600) / 111.32
#         rad = math.radians(self.heading)
#         self.lat += speed_deg_per_sec * math.cos(rad) * dt
#         self.lon += speed_deg_per_sec * math.sin(rad) * dt / math.cos(math.radians(self.lat))
        
#         # Add some randomness
#         self.heading = (self.heading + random.uniform(-5, 5)) % 360
#         self.speed = max(10, min(120, self.speed + random.uniform(-2, 2)))
#         self.altitude = max(10, min(1000, self.altitude + random.uniform(-10, 10)))
#         self.signal_strength = max(-115, min(-30, self.signal_strength + random.uniform(-2, 2)))

#     def to_json(self) -> str:
#         """Convert to JSON format expected by the system."""
#         return json.dumps({
#             "track_id": self.track_id,
#             "timestamp": datetime.now(timezone.utc).isoformat(),
#             "lat": round(self.lat, 6),
#             "lon": round(self.lon, 6),
#             "altitude": round(self.altitude, 1),
#             "speed": round(self.speed, 1),
#             "heading": round(self.heading, 1),
#             "signal_strength": round(self.signal_strength, 1),
#             "drone_type": self.drone_type,
#         })

# # ── TCP Server ────────────────────────────────────────────────────────────────

# async def handle_client(reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
#     """Handle a connected client (the Anti-Drone system)."""
#     addr = writer.get_extra_info('peername')
#     print(f"✅ Client connected: {addr}")
    
#     # Create simulated targets
#     targets = [SimulatedTarget(f"TRK_{i:03d}") for i in range(NUM_TARGETS)]
    
#     try:
#         interval = 1.0 / UPDATE_RATE_HZ
#         while True:
#             tick_start = time.monotonic()
            
#             # Update all targets
#             for target in targets:
#                 target.update(interval)
                
#                 # Send JSON line
#                 line = target.to_json() + "\n"
#                 writer.write(line.encode())
                
#             await writer.drain()
            
#             # Sleep to maintain update rate
#             elapsed = time.monotonic() - tick_start
#             await asyncio.sleep(max(0, interval - elapsed))
            
#     except (ConnectionResetError, BrokenPipeError):
#         print(f"❌ Client disconnected: {addr}")
#     except Exception as exc:
#         print(f"⚠️  Error: {exc}")
#     finally:
#         writer.close()
#         await writer.wait_closed()

# async def main():
#     """Start the TCP server."""
#     server = await asyncio.start_server(handle_client, HOST, PORT)
#     addr = server.sockets[0].getsockname()
    
#     print("=" * 70)
#     print("🎯 EXTERNAL RADAR SIMULATOR")
#     print("=" * 70)
#     print(f"📡 Listening on {addr[0]}:{addr[1]}")
#     print(f"🎯 Simulating {NUM_TARGETS} targets")
#     print(f"⚡ Update rate: {UPDATE_RATE_HZ} Hz")
#     print(f"📍 Base: {BASE_LAT}, {BASE_LON}")
#     print("=" * 70)
#     print("✅ Ready for connections...")
#     print("💡 In the UI, click SIMULATOR mode to connect")
#     print("=" * 70)
    
#     async with server:
#         await server.serve_forever()

# if __name__ == "__main__":
#     try:
#         asyncio.run(main())
#     except KeyboardInterrupt:
#         print("\n\n🛑 Simulator stopped")

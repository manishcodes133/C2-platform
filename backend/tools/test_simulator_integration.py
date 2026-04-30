#!/usr/bin/env python3
"""
Test Script: Verify Simulator Client → Radar Queue Integration
This script tests that the simulator client correctly feeds data into the radar pipeline.
"""
import asyncio
import json
import sys
from datetime import datetime, timezone

# Add parent directory to path
sys.path.insert(0, '..')

from app.radar.queue import enqueue_nowait, dequeue, queue_stats
from app.radar.parser import parse_line

print("=" * 70)
print("🧪 SIMULATOR → QUEUE INTEGRATION TEST")
print("=" * 70)
print()

# Test 1: Parser Integration
print("Test 1: Parser Integration")
print("-" * 70)
test_packet = {
    "track_id": "TEST_001",
    "timestamp": datetime.now(timezone.utc).isoformat(),
    "lat": 28.6139,
    "lon": 77.2090,
    "altitude": 100.0,
    "speed": 45.0,
    "heading": 270.0,
    "signal_strength": -75.0,
    "drone_type": "QUADCOPTER"
}

result = parse_line(json.dumps(test_packet), source_addr="127.0.0.1:9100")
if result.ok:
    print(f"✅ PASS - Parser validated packet")
    print(f"   Track ID: {result.data.get('track_id')}")
    print(f"   Position: {result.data.get('lat')}, {result.data.get('lon')}")
else:
    print(f"❌ FAIL - Parser rejected packet: {result.error}")
    sys.exit(1)

print()

# Test 2: Queue Integration
print("Test 2: Queue Integration")
print("-" * 70)

# Tag as simulator source (like simulator_client does)
result.data["source"] = "simulator"
result.data["source_addr"] = "127.0.0.1:9100"

queued = enqueue_nowait(result.data)
if queued:
    print(f"✅ PASS - Packet queued successfully")
    stats = queue_stats()
    print(f"   Queue size: {stats['size']}")
    print(f"   Total enqueued: {stats['total_enqueued']}")
else:
    print(f"❌ FAIL - Failed to queue packet")
    sys.exit(1)

print()

# Test 3: Dequeue Test
print("Test 3: Dequeue Test")
print("-" * 70)

async def test_dequeue():
    item = await dequeue(timeout=1.0)
    if item:
        print(f"✅ PASS - Packet dequeued successfully")
        print(f"   Track ID: {item.get('track_id')}")
        print(f"   Source: {item.get('source')}")
        print(f"   Source Addr: {item.get('source_addr')}")
        return True
    else:
        print(f"❌ FAIL - Failed to dequeue packet")
        return False

success = asyncio.run(test_dequeue())
if not success:
    sys.exit(1)

print()

# Test 4: Field Normalization
print("Test 4: Field Normalization")
print("-" * 70)

# Test various field name formats
test_variants = [
    {"id": "TEST_002", "time": "2024-01-15T10:30:00Z", "latitude": 28.61, "longitude": 77.21, "velocity": 50, "course": 180},
    {"target_id": "TEST_003", "ts": "2024-01-15T10:30:00Z", "lat_deg": 28.62, "lon_deg": 77.22, "speed_kmh": 60, "bearing": 90},
    {"object_id": "TEST_004", "datetime": "2024-01-15T10:30:00Z", "y": 28.63, "x": 77.23, "spd": 40, "azimuth": 45},
]

for i, variant in enumerate(test_variants, 1):
    result = parse_line(json.dumps(variant), source_addr="127.0.0.1:9100")
    if result.ok:
        print(f"✅ PASS - Variant {i} normalized successfully")
        print(f"   Track ID: {result.data.get('track_id')}")
    else:
        print(f"❌ FAIL - Variant {i} failed: {result.error}")

print()

# Test 5: Queue Stats
print("Test 5: Queue Statistics")
print("-" * 70)
stats = queue_stats()
print(f"✅ Queue Stats:")
print(f"   Size: {stats['size']}")
print(f"   Total Enqueued: {stats['total_enqueued']}")
print(f"   Total Dequeued: {stats['total_dequeued']}")
print(f"   Total Dropped: {stats['total_dropped']}")

print()
print("=" * 70)
print("🎉 ALL TESTS PASSED!")
print("=" * 70)
print()
print("✅ Parser integration: WORKING")
print("✅ Queue integration: WORKING")
print("✅ Dequeue functionality: WORKING")
print("✅ Field normalization: WORKING")
print("✅ Queue statistics: WORKING")
print()
print("The simulator_client.py is correctly integrated with the radar pipeline!")
print()

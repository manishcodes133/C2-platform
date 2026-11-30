"""
test_radar_tcp_manager.py — Unit and integration tests for Radar TCP architecture:
- Asset schema validations (IP address, Port 1-65535, Circle Range km, Range m sync)
- MessageFramer buffer handling, chunking, and 64KB oversized frame protection
- JsonValidator parsing and schema validation
- RadarNormalizer parsing, geographic coordinate calculation, and resilience
- RadarConnectionInstance lifecycle and state transitions
"""

import asyncio
import json
import unittest
from datetime import datetime, timezone

from app.schemas import AssetCreate, AssetUpdate
from app.radar.radar_tcp_manager import (
    MessageFramer,
    JsonValidator,
    RadarNormalizer,
    RadarAssetConfig,
    RadarListenerStatus,
    RadarConnectionInstance,
    RadarTcpListenerManager,
)


class TestRadarSchemas(unittest.TestCase):
    """Test validation rules for Radar asset creation and updating."""

    def test_valid_radar_asset_creation(self):
        payload = {
            "name": "Radar Alpha",
            "type": "RADAR",
            "status": "ACTIVE",
            "latitude": 13.0827,
            "longitude": 80.2707,
            "circle_range_km": 15.0,
            "ip_address": "192.168.1.100",
            "tcp_port": 5005,
            "height_m": 25.0,
            "bearing_deg": 45.0,
            "fov_deg": 90.0,
        }
        asset = AssetCreate(**payload)
        self.assertEqual(asset.circle_range_km, 15.0)
        self.assertEqual(asset.range_m, 15000.0)  # Automatic sync
        self.assertEqual(asset.ip_address, "192.168.1.100")
        self.assertEqual(asset.tcp_port, 5005)
        self.assertEqual(asset.bearing_deg, 45.0)
        self.assertEqual(asset.fov_deg, 90.0)

    def test_wildcard_ip_and_port_range(self):
        # Port 1 (minimum allowed port)
        asset1 = AssetCreate(
            name="Radar Min Port",
            type="RADAR",
            status="ACTIVE",
            latitude=13.0,
            longitude=80.0,
            circle_range_km=10.0,
            ip_address="0.0.0.0",
            tcp_port=1,
        )
        self.assertEqual(asset1.tcp_port, 1)

        # Port 65535 (maximum allowed port)
        asset2 = AssetCreate(
            name="Radar Max Port",
            type="RADAR",
            status="ACTIVE",
            latitude=13.0,
            longitude=80.0,
            circle_range_km=10.0,
            ip_address="10.0.0.1",
            tcp_port=65535,
        )
        self.assertEqual(asset2.tcp_port, 65535)

    def test_invalid_port_rejected(self):
        with self.assertRaises(ValueError):
            AssetCreate(
                name="Radar Zero Port",
                type="RADAR",
                status="ACTIVE",
                latitude=13.0,
                longitude=80.0,
                circle_range_km=10.0,
                ip_address="192.168.1.1",
                tcp_port=0,
            )

        with self.assertRaises(ValueError):
            AssetCreate(
                name="Radar Out of Bounds Port",
                type="RADAR",
                status="ACTIVE",
                latitude=13.0,
                longitude=80.0,
                circle_range_km=10.0,
                ip_address="192.168.1.1",
                tcp_port=65536,
            )

    def test_invalid_ip_address_rejected(self):
        with self.assertRaises(ValueError):
            AssetCreate(
                name="Radar Bad IP",
                type="RADAR",
                status="ACTIVE",
                latitude=13.0,
                longitude=80.0,
                circle_range_km=10.0,
                ip_address="999.999.999.999",
                tcp_port=5000,
            )

    def test_circle_range_km_positive_validation(self):
        with self.assertRaises(ValueError):
            AssetCreate(
                name="Radar Negative Range",
                type="RADAR",
                status="ACTIVE",
                latitude=13.0,
                longitude=80.0,
                circle_range_km=-5.0,
                ip_address="192.168.1.1",
                tcp_port=5000,
            )


class TestMessageFramer(unittest.TestCase):
    """Test TCP stream framing and protection against fragmentation and buffer attacks."""

    def setUp(self):
        self.framer = MessageFramer()

    def test_single_complete_line(self):
        data = b'{"track_id": "T1", "distance_m": 1200}\n'
        messages = self.framer.feed(data)
        self.assertEqual(len(messages), 1)
        self.assertEqual(messages[0], '{"track_id": "T1", "distance_m": 1200}')

    def test_chunked_packets_reassembly(self):
        chunk1 = b'{"track_id": "T'
        chunk2 = b'2", "distance_'
        chunk3 = b'm": 2500}\n'

        self.assertEqual(self.framer.feed(chunk1), [])
        self.assertEqual(self.framer.feed(chunk2), [])
        messages = self.framer.feed(chunk3)
        self.assertEqual(len(messages), 1)
        self.assertEqual(messages[0], '{"track_id": "T2", "distance_m": 2500}')

    def test_multiple_messages_in_one_packet(self):
        data = b'{"id": 1}\n{"id": 2}\r\n{"id": 3}\n'
        messages = self.framer.feed(data)
        self.assertEqual(len(messages), 3)
        self.assertEqual(messages[0], '{"id": 1}')
        self.assertEqual(messages[1], '{"id": 2}')
        self.assertEqual(messages[2], '{"id": 3}')

    def test_oversized_frame_protection(self):
        framer = MessageFramer()
        # Feed 70KB without newline (exceeds limit)
        huge_chunk = b"X" * (70 * 1024)
        messages = framer.feed(huge_chunk)
        self.assertEqual(messages, [])
        # Buffer was handled without crashing
        self.assertLessEqual(len(framer._buf), 70 * 1024)

        # Subsequent valid message must still be processed normally
        valid = b'{"recovered": true}\n'
        recovered = framer.feed(valid)
        self.assertEqual(len(recovered), 1)
        self.assertEqual(recovered[0], '{"recovered": true}')


class TestRadarNormalizer(unittest.TestCase):
    """Test normalization of raw JSON payloads into standard radar targets."""

    def setUp(self):
        self.normalizer = RadarNormalizer(
            asset_id="RADAR_001",
            asset_name="Primary Radar",
            asset_lat=13.0827,
            asset_lon=80.2707,
            tcp_port=5001,
            circle_range_km=10.0,
        )

    def test_normalize_single_target(self):
        frame = {
            "track_id": "DRONE-ALPHA",
            "distance_m": 3500.0,
            "azimuth_deg": 90.0,
            "speed_kmh": 65.0,
            "altitude_m": 120.0,
            "threat_level": "HIGH",
        }
        targets = self.normalizer.normalize(frame)
        self.assertEqual(len(targets), 1)
        t = targets[0]
        self.assertEqual(t["raw_track_id"], "DRONE-ALPHA")
        self.assertIn("DRONE-ALPHA", t["track_id"])
        self.assertEqual(t["asset_id"], "RADAR_001")
        self.assertEqual(t["radar_id"], "RADAR_001")
        self.assertEqual(t["radar_name"], "Primary Radar")
        self.assertEqual(t["distance_m"], 3500.0)
        self.assertEqual(t["range_m"], 3500.0)
        self.assertEqual(t["heading"], 90.0)
        self.assertEqual(t["speed_kmh"], 65.0)
        self.assertEqual(t["altitude"], 120.0)
        self.assertEqual(t["threat_level"], "HIGH")

        # East of radar -> Longitude should have increased
        self.assertGreater(t["lon"], 80.2707)

    def test_normalize_batch_targets(self):
        frame = {
            "targets": [
                {"track_id": "T1", "distance_m": 1000.0, "bearing": 0.0},
                {"track_id": "T2", "distance_m": 2000.0, "bearing": 180.0},
            ]
        }
        targets = self.normalizer.normalize(frame)
        self.assertEqual(len(targets), 2)
        # North target: lat > radar_lat
        self.assertGreater(targets[0]["lat"], 13.0827)
        # South target: lat < radar_lat
        self.assertLess(targets[1]["lat"], 13.0827)

    def test_json_validator_tolerance(self):
        self.assertIsNone(JsonValidator.validate("NOT_JSON_DATA{{}"))
        self.assertIsNone(JsonValidator.validate("   "))
        parsed = JsonValidator.validate('{"valid": 123}')
        self.assertIsNotNone(parsed)
        self.assertEqual(parsed["valid"], 123)


class TestRadarTcpConnectionLifecycle(unittest.IsolatedAsyncioTestCase):
    """Test RadarConnectionInstance connecting to a mock TCP device and processing packets."""

    async def test_adaptive_client_connect_and_receive(self):
        # Create a mock TCP server
        server_received_client = asyncio.Event()

        async def handle_client(reader, writer):
            server_received_client.set()
            packet = json.dumps({
                "track_id": "SIM_DRONE_1",
                "distance_m": 4200.0,
                "bearing": 45.0,
                "speed_kmh": 40.0,
                "altitude_m": 80.0,
            }) + "\n"
            writer.write(packet.encode())
            await writer.drain()
            try:
                while True:
                    data = await reader.read(100)
                    if not data:
                        break
            except Exception:
                pass
            writer.close()
            await writer.wait_closed()

        server = await asyncio.start_server(handle_client, "127.0.0.1", 0)
        port = server.sockets[0].getsockname()[1]

        manager = RadarTcpListenerManager()
        config = RadarAssetConfig(
            asset_id="RADAR_LIFECYCLE_TEST",
            asset_name="Test Radar",
            ip_address="127.0.0.1",
            tcp_port=port,
            latitude=12.9716,
            longitude=77.5946,
            circle_range_km=10.0,
            status="ACTIVE",
        )
        instance = RadarConnectionInstance(config=config, manager_ref=manager)

        try:
            await instance.start()
            # Wait for mock server to receive client connection
            await asyncio.wait_for(server_received_client.wait(), timeout=4.0)
            await asyncio.sleep(0.3)

            # Check status
            self.assertEqual(instance.status.connection_status, "CONNECTED")
            self.assertGreaterEqual(instance.status.received_message_count, 1)
        finally:
            await instance.stop()
            server.close()
            await server.wait_closed()

        self.assertEqual(instance.status.connection_status, "DISCONNECTED")


if __name__ == "__main__":
    unittest.main()

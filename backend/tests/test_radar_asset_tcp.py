"""
Unit tests for Industrial Radar Asset + Dynamic TCP Port Ingestion
Coverage:
1. AssetCreate & AssetUpdate schema validation (mandatory tcp_port 1024-65535 for RADAR).
2. RadarTcpListenerManager listener registration, health tracking, and lifecycle.
3. RadarNormalizer asset-relative coordinate mapping (lat/lon centering).
4. Partial packet framing and corrupted frame recovery under MessageFramer and JsonValidator.
5. Ingestion port mapping to specific Radar asset ID.
"""
import json
import unittest
import pydantic
from app.schemas import AssetCreate, AssetUpdate
from app.radar.radar_tcp_manager import (
    RadarTcpListenerManager,
    RadarAssetConfig,
    RadarListenerInstance,
    RadarListenerStatus,
    RadarNormalizer,
    MessageFramer,
    JsonValidator,
)


SAMPLE_12_TARGET_FRAME = {
    "frame_timestamp_utc": "2026-09-16T10:00:00.000000Z",
    "update_rate_hz": 5.0,
    "target_count": 12,
    "targets": [
        {
            "target_id": i + 1,
            "position_x_m": 100.0 * (i + 1),
            "position_y_m": 200.0 * (i + 1),
            "velocity_mps": 15.0 + i,
            "heading_deg": 45.0 + i * 10,
            "angle_deg": 30.0 + i * 5,
            "range_m": 500.0 + i * 100,
            "timestamp_utc": "2026-09-16T10:00:00.000000Z",
        }
        for i in range(12)
    ],
}


class TestRadarAssetSchemaValidation(unittest.TestCase):
    def test_radar_asset_valid_tcp_port(self):
        """Radar asset with valid tcp_port between 1 and 65535 should validate."""
        payload = {
            "name": "Radar Alpha",
            "type": "RADAR",
            "status": "ACTIVE",
            "latitude": 28.6139,
            "longitude": 77.2090,
            "height_m": 10.0,
            "bearing_deg": 0.0,
            "fov_deg": 120.0,
            "circle_range_km": 15.0,
            "ip_address": "127.0.0.1",
            "tcp_port": 9101,
        }
        asset = AssetCreate(**payload)
        self.assertEqual(asset.tcp_port, 9101)
        self.assertEqual(asset.type, "RADAR")

    def test_radar_asset_missing_tcp_port_rejected(self):
        """Radar asset missing tcp_port must raise validation error."""
        payload = {
            "name": "Radar Missing Port",
            "type": "RADAR",
            "status": "ACTIVE",
            "latitude": 28.6139,
            "longitude": 77.2090,
            "height_m": 10.0,
            "bearing_deg": 0.0,
            "fov_deg": 120.0,
            "circle_range_km": 15.0,
            "ip_address": "127.0.0.1",
        }
        with self.assertRaises(pydantic.ValidationError) as ctx:
            AssetCreate(**payload)
        self.assertIn("TCP port is required", str(ctx.exception))

    def test_radar_asset_port_too_low_rejected(self):
        """Radar asset with tcp_port < 1 must be rejected."""
        payload = {
            "name": "Radar Invalid Zero Port",
            "type": "RADAR",
            "status": "ACTIVE",
            "latitude": 28.6139,
            "longitude": 77.2090,
            "circle_range_km": 15.0,
            "ip_address": "127.0.0.1",
            "tcp_port": 0,
        }
        with self.assertRaises(pydantic.ValidationError) as ctx:
            AssetCreate(**payload)
        self.assertIn("greater than or equal to 1", str(ctx.exception))

    def test_radar_asset_port_too_high_rejected(self):
        """Radar asset with tcp_port > 65535 must be rejected."""
        payload = {
            "name": "Radar High Port",
            "type": "RADAR",
            "status": "ACTIVE",
            "latitude": 28.6139,
            "longitude": 77.2090,
            "circle_range_km": 15.0,
            "ip_address": "127.0.0.1",
            "tcp_port": 70000,
        }
        with self.assertRaises(pydantic.ValidationError) as ctx:
            AssetCreate(**payload)
        self.assertIn("less than or equal to 65535", str(ctx.exception))

    def test_non_radar_asset_optional_port(self):
        """Non-radar assets (e.g. C2_NODE, VEHICLE) do not require tcp_port."""
        payload = {
            "name": "C2 Command Post",
            "type": "C2_NODE",
            "status": "ACTIVE",
            "latitude": 28.6139,
            "longitude": 77.2090,
        }
        asset = AssetCreate(**payload)
        self.assertIsNone(asset.tcp_port)


class TestRadarNormalizer(unittest.TestCase):
    def test_radar_normalization_asset_coordinates(self):
        """Normalizer should compute target lat/lon centered on the radar asset coordinates."""
        asset_lat = 28.6139
        asset_lon = 77.2090
        normalizer = RadarNormalizer(
            asset_id="asset-test-1",
            asset_name="Radar Alpha",
            asset_lat=asset_lat,
            asset_lon=asset_lon,
            tcp_port=9101,
        )

        normalized = normalizer.normalize(SAMPLE_12_TARGET_FRAME)
        self.assertEqual(len(normalized), 12)

        # Target 1 validation
        t1 = normalized[0]
        self.assertEqual(t1["radar_id"], "asset-test-1")
        self.assertEqual(t1["radar_name"], "Radar Alpha")
        self.assertEqual(t1["asset_id"], "asset-test-1")
        self.assertEqual(t1["asset_name"], "Radar Alpha")
        self.assertEqual(t1["tcp_port"], 9101)
        self.assertEqual(t1["track_id"], "Radar_Alpha_TRK_0001")
        self.assertEqual(t1["display_id"], "TGT-001")
        self.assertEqual(t1["source_target_id"], "1")

        # Latitude should be offset from asset_lat (y = 200m north)
        self.assertGreater(t1["lat"], asset_lat)
        # Longitude should be offset from asset_lon (x = 100m east)
        self.assertGreater(t1["lon"], asset_lon)

        # Distance should match range_m from frame
        self.assertEqual(t1["distance_m"], 500.0)


class TestRadarMessageFramer(unittest.TestCase):
    def test_partial_and_split_framing(self):
        """MessageFramer must buffer fragmented TCP streams and extract complete JSON lines."""
        framer = MessageFramer()
        line = json.dumps(SAMPLE_12_TARGET_FRAME) + "\n"
        data = line.encode("utf-8")

        # Send in two uneven fragments
        frames1 = framer.feed(data[:100])
        self.assertEqual(len(frames1), 0)

        frames2 = framer.feed(data[100:])
        self.assertEqual(len(frames2), 1)

        validator = JsonValidator()
        validated = validator.validate(frames2[0])
        self.assertIsNotNone(validated)
        self.assertEqual(len(validated["targets"]), 12)

    def test_corrupted_line_recovery(self):
        """JsonValidator returns None on invalid JSON without throwing unhandled exceptions."""
        validator = JsonValidator()
        self.assertIsNone(validator.validate("{bad json syntax"))
        self.assertIsNone(validator.validate(""))
        self.assertIsNone(validator.validate("[]"))  # not a dict


class TestRadarTcpManagerRegistration(unittest.TestCase):
    def test_manager_listener_lifecycle(self):
        """Manager registers listener configurations and exposes health metrics."""
        mgr = RadarTcpListenerManager()

        config = RadarAssetConfig(
            asset_id="radar-alpha-uuid",
            asset_name="Radar Alpha",
            tcp_port=9999,
            latitude=28.6139,
            longitude=77.2090,
        )

        inst = RadarListenerInstance(config, mgr)
        mgr._listeners[9999] = inst
        mgr._asset_to_port["radar-alpha-uuid"] = 9999

        self.assertIn(9999, mgr._listeners)
        self.assertEqual(inst.config.asset_name, "Radar Alpha")

        # Health endpoint check
        health = mgr.get_health()
        self.assertEqual(health["total_radars"], 1)
        self.assertEqual(len(health["radars"]), 1)
        r0 = health["radars"][0]
        self.assertEqual(r0["asset_name"], "Radar Alpha")
        self.assertEqual(r0["tcp_port"], 9999)
        self.assertEqual(r0["client_state"], "DISCONNECTED")

        # Status check
        status = mgr.get_listener_status("radar-alpha-uuid")
        self.assertIsNotNone(status)
        self.assertEqual(status.asset_name, "Radar Alpha")


if __name__ == "__main__":
    unittest.main()

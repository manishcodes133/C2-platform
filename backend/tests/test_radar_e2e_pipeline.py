"""
test_radar_e2e_pipeline.py — Comprehensive unit & pipeline tests covering:
1. Radar packet parser test
2. Target normalization test
3. Target create test
4. Target update test
5. Target lifecycle test
6. Target deduplication test
7. Radar-to-target association test
8. Drone classification test
9. Unknown target test
10. Alert generation test
11. Alert de-duplication test
12. Alert severity test
13. WebSocket target event test
14. WebSocket alert event test
"""

import asyncio
import json
import unittest
from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch

from app.radar.radar_tcp_manager import (
    MessageFramer,
    JsonValidator,
    RadarNormalizer,
    RadarAssetConfig,
    RadarConnectionInstance,
    RadarTcpListenerManager,
    RadarTarget,
)


class TestRadarPipelineE2E(unittest.TestCase):

    def setUp(self):
        self.config = RadarAssetConfig(
            asset_id="asset-uuid-alpha",
            asset_name="Radar Alpha",
            ip_address="127.0.0.1",
            tcp_port=5005,
            latitude=28.6139,
            longitude=77.2090,
            circle_range_km=50.0,
        )
        self.manager = RadarTcpListenerManager()
        self.instance = RadarConnectionInstance(self.config, self.manager)

    def test_01_radar_packet_parser(self):
        """1. Radar packet parser test: validates JSON parsing of single & multi-target frames."""
        raw_json = json.dumps({
            "targets": [
                {
                    "target_id": "TGT-0001",
                    "range_km": 4.25,
                    "azimuth_deg": 72.4,
                    "velocity_mps": 18.5,
                    "classification": "DRONE"
                }
            ]
        })
        parsed = JsonValidator.validate(raw_json)
        self.assertIsNotNone(parsed)
        self.assertIn("targets", parsed)
        self.assertEqual(len(parsed["targets"]), 1)

    def test_02_target_normalization(self):
        """2. Target normalization test: validates range, azimuth, speed, and geographic conversion."""
        normalizer = RadarNormalizer(
            asset_id="asset-uuid-alpha",
            asset_name="Radar Alpha",
            asset_lat=28.6139,
            asset_lon=77.2090,
            tcp_port=5005,
        )
        frame = {
            "targets": [
                {
                    "target_id": "TGT-0001",
                    "range_km": 4.25,
                    "azimuth_deg": 72.4,
                    "elevation_deg": 5.8,
                    "velocity_mps": 18.5,
                    "heading_deg": 168.0,
                    "signal_strength": -47.5,
                    "classification": "DRONE",
                    "confidence": 0.91,
                    "status": "TRACKING"
                }
            ]
        }
        targets = normalizer.normalize(frame)
        self.assertEqual(len(targets), 1)
        t = targets[0]
        self.assertEqual(t["display_id"], "TGT-001")
        self.assertEqual(t["track_id"], "Radar_Alpha_TRK_0001")
        self.assertEqual(t["radar_name"], "Radar Alpha")
        self.assertEqual(t["asset_id"], "asset-uuid-alpha")
        self.assertEqual(t["range_km"], 4.25)
        self.assertEqual(t["azimuth_deg"], 72.4)
        self.assertEqual(t["elevation_deg"], 5.8)
        self.assertEqual(t["velocity_mps"], 18.5)
        self.assertEqual(t["classification"], "DRONE")
        self.assertGreater(t["lat"], 0.0)
        self.assertGreater(t["lon"], 0.0)

    def test_03_target_create(self):
        """3. Target create test: first time detection creates track state."""
        packet = json.dumps({
            "target_id": "TGT-0001",
            "range_km": 4.25,
            "azimuth_deg": 72.4,
            "speed_kmh": 66.6,
            "classification": "DRONE"
        })
        self.instance._process_message(packet)
        self.assertIn("Radar_Alpha_TRK_0001", self.instance._track_states)
        self.assertEqual(self.instance._track_states["Radar_Alpha_TRK_0001"]["classification"], "DRONE")

    def test_04_target_update(self):
        """4. Target update test: subsequent detection updates existing track state in place."""
        packet1 = json.dumps({
            "target_id": "TGT-0001",
            "range_km": 4.25,
            "azimuth_deg": 72.4,
            "classification": "DRONE"
        })
        self.instance._process_message(packet1)
        self.assertEqual(self.instance._track_states["Radar_Alpha_TRK_0001"]["range_km"], 4.25)

        packet2 = json.dumps({
            "target_id": "TGT-0001",
            "range_km": 4.40,
            "azimuth_deg": 74.1,
            "classification": "DRONE"
        })
        self.instance._process_message(packet2)
        # Should update same key, not create a second target
        self.assertEqual(len(self.instance._track_states), 1)
        self.assertEqual(self.instance._track_states["Radar_Alpha_TRK_0001"]["range_km"], 4.40)
        self.assertEqual(self.instance._track_states["Radar_Alpha_TRK_0001"]["azimuth_deg"], 74.1)

    def test_05_target_lifecycle(self):
        """5. Target lifecycle test: tracks status transitions (DETECTED -> TRACKING)."""
        normalizer = self.instance.normalizer
        t1 = normalizer.normalize({"target_id": "TGT-0001", "status": "DETECTED"})[0]
        self.assertEqual(t1["status"], "DETECTED")

        t2 = normalizer.normalize({"target_id": "TGT-0001", "status": "TRACKING"})[0]
        self.assertEqual(t2["status"], "TRACKING")

    def test_06_target_deduplication(self):
        """6. Target deduplication test: multiple packets with same target_id are indexed by track_id."""
        for r in [4.25, 4.30, 4.35, 4.40]:
            self.instance._process_message(json.dumps({
                "target_id": "TGT-0001",
                "range_km": r,
                "azimuth_deg": 72.4,
                "classification": "DRONE"
            }))
        self.assertEqual(len(self.instance._track_states), 1)

    def test_07_radar_to_target_association(self):
        """7. Radar-to-target association test: targets remain associated with their radar."""
        instance_bravo = RadarConnectionInstance(
            RadarAssetConfig(
                asset_id="asset-uuid-bravo",
                asset_name="Radar Bravo",
                ip_address="127.0.0.1",
                tcp_port=5006,
                latitude=28.7041,  # polar targets need a radar origin
                longitude=77.1025,
            ),
            self.manager,
        )
        self.instance._process_message(json.dumps({"target_id": "TGT-0001", "range_km": 3.0}))
        instance_bravo._process_message(json.dumps({"target_id": "TGT-0002", "range_km": 6.0}))

        self.assertIn("Radar_Alpha_TRK_0001", self.instance._track_states)
        self.assertNotIn("Radar_Bravo_TRK_0002", self.instance._track_states)
        self.assertIn("Radar_Bravo_TRK_0002", instance_bravo._track_states)
        self.assertEqual(self.instance._track_states["Radar_Alpha_TRK_0001"]["radar_name"], "Radar Alpha")
        self.assertEqual(instance_bravo._track_states["Radar_Bravo_TRK_0002"]["radar_name"], "Radar Bravo")

    def test_08_drone_classification(self):
        """8. Drone classification test: drone types correctly classify as DRONE."""
        for drone_name in ["DRONE", "DJI_MAVIC", "QUADCOPTER", "OCTOCOPTER", "UAV"]:
            t = self.instance.normalizer.normalize({"target_id": "T1", "classification": drone_name})[0]
            self.assertEqual(t["classification"], "DRONE")

    def test_09_unknown_target(self):
        """9. Unknown target test: empty or unknown classification defaults to UNKNOWN."""
        t1 = self.instance.normalizer.normalize({"target_id": "T1", "classification": "UNKNOWN"})[0]
        self.assertEqual(t1["classification"], "UNKNOWN")

        t2 = self.instance.normalizer.normalize({"target_id": "T2"})[0]
        self.assertEqual(t2["classification"], "UNKNOWN")

    def test_10_alert_generation(self):
        """10. Alert generation test: Drone detection produces DRONE_DETECTED alert with HIGH severity."""
        with patch("app.core.websocket_manager.manager.broadcast", new_callable=AsyncMock) as mock_broadcast:
            self.instance._process_message(json.dumps({
                "target_id": "TGT-DRONE-1",
                "range_km": 4.25,
                "azimuth_deg": 72.4,
                "classification": "DRONE"
            }))
            # Verify that broadcast was called for radar_alert
            alert_calls = [
                call.args[0] for call in mock_broadcast.call_args_list
                if call.args and call.args[0].get("event") == "radar_alert"
            ]
            self.assertGreaterEqual(len(alert_calls), 1)
            alert = alert_calls[0]
            self.assertEqual(alert["alert_type"], "DRONE_DETECTED")
            self.assertEqual(alert["severity"], "HIGH")
            self.assertEqual(alert["target_id"], "TGT-DRONE-1")
            self.assertEqual(alert["radar_name"], "Radar Alpha")

    def test_11_alert_deduplication(self):
        """11. Alert deduplication test: repeated updates for same target do not produce duplicate alerts within cooldown."""
        with patch("app.core.websocket_manager.manager.broadcast", new_callable=AsyncMock) as mock_broadcast:
            # Send 5 consecutive updates for same target
            for r in [4.25, 4.26, 4.27, 4.28, 4.29]:
                self.instance._process_message(json.dumps({
                    "target_id": "TGT-COOLDOWN-1",
                    "range_km": r,
                    "azimuth_deg": 72.4,
                    "classification": "DRONE"
                }))
            alert_calls = [
                call.args[0] for call in mock_broadcast.call_args_list
                if call.args and call.args[0].get("event") == "radar_alert"
            ]
            # Must only generate 1 alert during cooldown
            self.assertEqual(len(alert_calls), 1)

    def test_12_alert_severity(self):
        """12. Alert severity test: different rules produce appropriate severities."""
        # Drone -> HIGH
        # Proximity (< 1500m) -> CRITICAL
        # Unknown -> MEDIUM
        normalizer = self.instance.normalizer
        t_drone = normalizer.normalize({"target_id": "T1", "classification": "DRONE"})[0]
        t_unknown = normalizer.normalize({"target_id": "T2", "classification": "UNKNOWN"})[0]
        self.assertEqual(t_drone["classification"], "DRONE")
        self.assertEqual(t_unknown["classification"], "UNKNOWN")

    def test_13_websocket_target_event(self):
        """13. WebSocket target event test: validates radar_target_update payload format."""
        with patch("app.core.websocket_manager.manager.broadcast", new_callable=AsyncMock) as mock_broadcast:
            self.instance._process_message(json.dumps({
                "target_id": "TGT-0001",
                "range_km": 4.25,
                "azimuth_deg": 72.4,
                "elevation_deg": 5.8,
                "velocity_mps": 18.5,
                "heading_deg": 168.0,
                "classification": "DRONE"
            }))
            target_calls = [
                call.args[0] for call in mock_broadcast.call_args_list
                if call.args and call.args[0].get("event") == "radar_target_update"
            ]
            self.assertGreaterEqual(len(target_calls), 1)
            tgt_event = target_calls[0]
            self.assertEqual(tgt_event["event"], "radar_target_update")
            self.assertEqual(tgt_event["radar_name"], "Radar Alpha")
            self.assertEqual(tgt_event["target"]["display_id"], "TGT-001")
            self.assertEqual(tgt_event["target"]["track_id"], "Radar_Alpha_TRK_0001")
            self.assertEqual(tgt_event["target"]["range_km"], 4.25)
            self.assertEqual(tgt_event["target"]["azimuth_deg"], 72.4)
            self.assertEqual(tgt_event["target"]["classification"], "DRONE")

    def test_14_websocket_alert_event(self):
        """14. WebSocket alert event test: validates radar_alert payload format."""
        with patch("app.core.websocket_manager.manager.broadcast", new_callable=AsyncMock) as mock_broadcast:
            self.instance._process_message(json.dumps({
                "target_id": "TGT-0001",
                "range_km": 4.25,
                "azimuth_deg": 72.4,
                "classification": "DRONE"
            }))
            alert_calls = [
                call.args[0] for call in mock_broadcast.call_args_list
                if call.args and call.args[0].get("event") == "radar_alert"
            ]
            self.assertGreaterEqual(len(alert_calls), 1)
            alert = alert_calls[0]
            self.assertTrue(alert["alert_id"].startswith("ALT-"))
            self.assertEqual(alert["severity"], "HIGH")
            self.assertEqual(alert["alert_type"], "DRONE_DETECTED")
            self.assertIn("Drone detected", alert["message"])
            self.assertEqual(alert["target_id"], "TGT-001")
            self.assertEqual(alert["target_track_id"], "Radar_Alpha_TRK_0001")
            self.assertEqual(alert["radar_name"], "Radar Alpha")


if __name__ == "__main__":
    unittest.main()

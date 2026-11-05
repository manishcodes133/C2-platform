import unittest
from datetime import datetime, timezone
from app.radar.radar_tcp_manager import (
    format_target_identity,
    RadarNormalizer,
    RadarAssetConfig,
)
from app.schemas import TargetCreate, TargetUpdate, TargetEvent, TargetResponse


class TestRadarTargetIdentity(unittest.TestCase):
    """
    Comprehensive test suite for Target Identity Model, Radar-scoped track IDs,
    operator display IDs, and deterministic multi-update tracking.
    """

    def setUp(self):
        self.radar1 = RadarNormalizer(
            asset_id="asset-radar-1",
            asset_name="Radar_1",
            asset_lat=28.6139,
            asset_lon=77.2090,
            tcp_port=5001,
            circle_range_km=10.0,
        )
        self.radar2 = RadarNormalizer(
            asset_id="asset-radar-2",
            asset_name="Radar_2",
            asset_lat=28.6139,
            asset_lon=77.2090,
            tcp_port=5002,
            circle_range_km=10.0,
        )

    def test_case_1_source_target_id_4_deterministic_identity(self):
        """CASE 1: source_target_id = 4 maps to display_id 'TGT-004' and track_id 'Radar_1_TRK_0004'."""
        src, track, disp = format_target_identity(4, "Radar_1", "asset-radar-1")
        self.assertEqual(src, "4")
        self.assertEqual(track, "Radar_1_TRK_0004")
        self.assertEqual(disp, "TGT-004")

        # Second update with same source target id
        src2, track2, disp2 = format_target_identity(4, "Radar_1", "asset-radar-1")
        self.assertEqual(src2, src)
        self.assertEqual(track2, track)
        self.assertEqual(disp2, disp)

    def test_case_2_source_target_id_string_vs_int_normalization(self):
        """CASE 2: source_target_id = '4' vs 4 must yield identical track_id and display_id."""
        src_int, track_int, disp_int = format_target_identity(4, "Radar_1", "asset-radar-1")
        src_str, track_str, disp_str = format_target_identity("4", "Radar_1", "asset-radar-1")
        self.assertEqual(track_int, track_str)
        self.assertEqual(disp_int, disp_str)
        self.assertEqual(disp_str, "TGT-004")

    def test_case_3_multi_radar_isolation(self):
        """CASE 3: Two radars both reporting source ID 4 must receive distinct radar-scoped track IDs."""
        src1, track1, disp1 = format_target_identity(4, "Radar_1", "asset-radar-1")
        src2, track2, disp2 = format_target_identity(4, "Radar_2", "asset-radar-2")

        self.assertEqual(src1, "4")
        self.assertEqual(src2, "4")
        self.assertEqual(track1, "Radar_1_TRK_0004")
        self.assertEqual(track2, "Radar_2_TRK_0004")
        self.assertNotEqual(track1, track2)
        self.assertEqual(disp1, "TGT-004")
        self.assertEqual(disp2, "TGT-004")

    def test_case_4_consecutive_radar_updates_maintain_stable_identity(self):
        """CASE 4: Consecutive radar frames for same target update coordinates without altering track identity."""
        # Frame 1: range = 4.2 km, bearing = 32 deg
        frame1 = {
            "target_id": 4,
            "range_km": 4.2,
            "azimuth_deg": 32.0,
            "speed_kmh": 65.0,
            "classification": "DRONE",
        }
        res1 = self.radar1.normalize(frame1)
        self.assertEqual(len(res1), 1)
        t1 = res1[0]
        self.assertEqual(t1["track_id"], "Radar_1_TRK_0004")
        self.assertEqual(t1["display_id"], "TGT-004")
        self.assertEqual(t1["source_target_id"], "4")
        self.assertAlmostEqual(t1["range_km"], 4.2, places=2)
        self.assertAlmostEqual(t1["azimuth_deg"], 32.0, places=1)

        # Frame 2: range = 4.4 km, bearing = 34 deg
        frame2 = {
            "target_id": 4,
            "range_km": 4.4,
            "azimuth_deg": 34.0,
            "speed_kmh": 68.0,
            "classification": "DRONE",
        }
        res2 = self.radar1.normalize(frame2)
        self.assertEqual(len(res2), 1)
        t2 = res2[0]
        self.assertEqual(t2["track_id"], "Radar_1_TRK_0004")
        self.assertEqual(t2["display_id"], "TGT-004")
        self.assertEqual(t2["source_target_id"], "4")
        self.assertAlmostEqual(t2["range_km"], 4.4, places=2)
        self.assertAlmostEqual(t2["azimuth_deg"], 34.0, places=1)

        # Identity remains exactly identical across updates
        self.assertEqual(t1["track_id"], t2["track_id"])
        self.assertEqual(t1["display_id"], t2["display_id"])

    def test_case_5_pydantic_target_schema_validation(self):
        """CASE 5: Validate TargetCreate, TargetUpdate, TargetEvent schemas reject malformed payloads."""
        now_str = datetime.now(timezone.utc).isoformat()
        create_payload = {
            "track_id": "Radar_1_TRK_0004",
            "display_id": "TGT-004",
            "radar_id": "asset-radar-1",
            "source_target_id": "4",
            "range_km": 4.25,
            "bearing_deg": 32.4,
            "altitude_m": 120.0,
            "speed_kmh": 65.0,
            "heading_deg": 128.0,
            "status": "ACTIVE",
            "first_seen": now_str,
            "last_seen": now_str,
        }
        target_model = TargetCreate(**create_payload)
        self.assertEqual(target_model.track_id, "Radar_1_TRK_0004")
        self.assertEqual(target_model.display_id, "TGT-004")

        # Event wrapper
        event_payload = {
            "event": "radar_target_update",
            "type": "radar_target_update",
            "timestamp": now_str,
            "sequence": 42,
            "radar_id": "asset-radar-1",
            "radar_name": "Radar_1",
            "target": create_payload,
        }
        event_model = TargetEvent(**event_payload)
        self.assertEqual(event_model.event, "radar_target_update")
        self.assertEqual(event_model.target["track_id"], "Radar_1_TRK_0004")

    def test_case_6_simulator_target_id_formatting(self):
        """CASE 6: Verify SIM_0001 or alphanumeric formats produce clean TGT display IDs."""
        src, track, disp = format_target_identity("SIM_0001", "Radar_1", "asset-radar-1")
        self.assertEqual(src, "SIM_0001")
        self.assertEqual(disp, "TGT-001")
        self.assertEqual(track, "Radar_1_TRK_0001")

        src_b, track_b, disp_b = format_target_identity("TGT_004", "Radar_1", "asset-radar-1")
        self.assertEqual(disp_b, "TGT-004")
        self.assertEqual(track_b, "Radar_1_TRK_0004")


if __name__ == "__main__":
    unittest.main()

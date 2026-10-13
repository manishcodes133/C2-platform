import unittest
import math
from app.radar.radar_tcp_manager import RadarNormalizer, RadarAssetConfig
from app.services.simulator_service import SimTarget, _make_target, SimulatorConfig


class TestRadarRangeSemantics(unittest.TestCase):
    """
    Test suite verifying strict Radar Max Detection Range semantics,
    target distance normalization, unit consistency, out-of-range flagging,
    multi-radar association safety, and simulator range boundaries.
    """

    def setUp(self):
        # Radar 1: 1 km detection range
        self.normalizer_1km = RadarNormalizer(
            asset_id="asset-radar-1km",
            asset_name="Radar_1km",
            asset_lat=28.6139,
            asset_lon=77.2090,
            tcp_port=5001,
            circle_range_km=1.0,
        )

        # Radar 2: 20 km detection range
        self.normalizer_20km = RadarNormalizer(
            asset_id="asset-radar-20km",
            asset_name="Radar_20km",
            asset_lat=28.6139,
            asset_lon=77.2090,
            tcp_port=5002,
            circle_range_km=20.0,
        )

        # Radar 3: 50 km detection range
        self.normalizer_50km = RadarNormalizer(
            asset_id="asset-radar-50km",
            asset_name="Radar_50km",
            asset_lat=28.6139,
            asset_lon=77.2090,
            tcp_port=5003,
            circle_range_km=50.0,
        )

    def test_test1_radar_1km_target_0_5km(self):
        """TEST 1: Radar range = 1 km, Target = 0.5 km -> status ACTIVE/TRACKING, out_of_range False"""
        frame = {
            "target_id": "TGT_001",
            "distance_m": 500.0,
            "azimuth_deg": 45.0,
            "classification": "DRONE",
            "status": "TRACKING",
        }
        res = self.normalizer_1km.normalize(frame)
        self.assertEqual(len(res), 1)
        t = res[0]
        self.assertEqual(t["display_id"], "TGT-001")
        self.assertEqual(t["source_target_id"], "TGT_001")
        self.assertAlmostEqual(t["distance_km"], 0.5, places=3)
        self.assertAlmostEqual(t["raw_distance_km"], 0.5, places=3)
        self.assertEqual(t["circle_range_km"], 1.0)
        self.assertFalse(t["out_of_range"])
        self.assertEqual(t["status"], "TRACKING")

    def test_test2_radar_1km_target_1_0km(self):
        """TEST 2: Radar range = 1 km, Target = 1.0 km -> status ACTIVE/TRACKING, out_of_range False (boundary)"""
        frame = {
            "target_id": "TGT_002",
            "distance_m": 1000.0,
            "azimuth_deg": 90.0,
            "classification": "DRONE",
            "status": "TRACKING",
        }
        res = self.normalizer_1km.normalize(frame)
        self.assertEqual(len(res), 1)
        t = res[0]
        self.assertAlmostEqual(t["distance_km"], 1.0, places=3)
        self.assertFalse(t["out_of_range"])
        self.assertEqual(t["status"], "TRACKING")

    def test_test3_radar_1km_target_20km(self):
        """TEST 3: Radar range = 1 km, Target = 20 km -> status OUT_OF_RANGE, raw_distance preserved"""
        frame = {
            "target_id": "TGT_003",
            "distance_m": 20000.0,
            "azimuth_deg": 180.0,
            "classification": "DRONE",
            "status": "TRACKING",
        }
        res = self.normalizer_1km.normalize(frame)
        self.assertEqual(len(res), 1)
        t = res[0]
        self.assertEqual(t["display_id"], "TGT-003")
        self.assertEqual(t["source_target_id"], "TGT_003")
        self.assertAlmostEqual(t["distance_km"], 20.0, places=3)
        self.assertAlmostEqual(t["raw_distance_km"], 20.0, places=3)
        self.assertAlmostEqual(t["raw_distance_m"], 20000.0, places=1)
        self.assertEqual(t["circle_range_km"], 1.0)
        self.assertTrue(t["out_of_range"])
        self.assertEqual(t["status"], "OUT_OF_RANGE")

    def test_test4_radar_20km_target_20km(self):
        """TEST 4: Radar range = 20 km, Target = 20 km -> status ACTIVE/TRACKING, out_of_range False"""
        frame = {
            "target_id": "TGT_004",
            "distance_m": 20000.0,
            "azimuth_deg": 270.0,
            "classification": "DRONE",
            "status": "TRACKING",
        }
        res = self.normalizer_20km.normalize(frame)
        self.assertEqual(len(res), 1)
        t = res[0]
        self.assertAlmostEqual(t["distance_km"], 20.0, places=3)
        self.assertFalse(t["out_of_range"])
        self.assertEqual(t["status"], "TRACKING")

    def test_test5_radar_20km_target_20_1km(self):
        """TEST 5: Radar range = 20 km, Target = 20.1 km -> status OUT_OF_RANGE, out_of_range True"""
        frame = {
            "target_id": "TGT_005",
            "distance_m": 20100.0,
            "azimuth_deg": 0.0,
            "classification": "DRONE",
            "status": "TRACKING",
        }
        res = self.normalizer_20km.normalize(frame)
        self.assertEqual(len(res), 1)
        t = res[0]
        self.assertAlmostEqual(t["distance_km"], 20.1, places=3)
        self.assertTrue(t["out_of_range"])
        self.assertEqual(t["status"], "OUT_OF_RANGE")

    def test_test6_multi_radar_isolation(self):
        """
        TEST 6: Radar A = 1 km, Radar B = 50 km.
        Target at 20 km: Valid when normalized by Radar B, Invalid when normalized by Radar A.
        """
        frame = {
            "target_id": "TGT_MULTI_20KM",
            "distance_m": 20000.0,
            "azimuth_deg": 135.0,
            "classification": "DRONE",
        }
        res_radar_a = self.normalizer_1km.normalize(frame)
        res_radar_b = self.normalizer_50km.normalize(frame)

        self.assertTrue(res_radar_a[0]["out_of_range"])
        self.assertEqual(res_radar_a[0]["status"], "OUT_OF_RANGE")

        self.assertFalse(res_radar_b[0]["out_of_range"])
        self.assertEqual(res_radar_b[0]["status"], "TRACKING")

    def test_simulator_respects_radar_max_range_1km(self):
        """Verify simulator target generator creates targets within 1 km detection range when max_range_km=1.0"""
        for i in range(25):
            t = _make_target(f"SIM_{i}", "normal_traffic", 0, max_range_km=1.0)
            pkt = t.to_packet()
            self.assertLessEqual(pkt["range_km"], 1.05)
            self.assertGreaterEqual(pkt["range_km"], 0.0)
            self.assertFalse(t.is_out_of_range(1.0))

    def test_simulator_respects_radar_max_range_50km(self):
        """Verify simulator target generator creates targets within 50 km detection range when max_range_km=50.0"""
        for i in range(25):
            t = _make_target(f"SIM_{i}", "normal_traffic", 0, max_range_km=50.0)
            pkt = t.to_packet()
            self.assertLessEqual(pkt["range_km"], 50.5)
            self.assertGreaterEqual(pkt["range_km"], 0.0)


if __name__ == "__main__":
    unittest.main()

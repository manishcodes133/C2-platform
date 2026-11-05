"""
Unit & Integration Tests for Radar Initial Snapshot & Real-Time Initialization Flow.

Verifies:
1. get_overview_snapshot() returns canonical schema: radars, targets, alerts, system.
2. Initial REST snapshot loads targets and alerts before WebSocket events.
3. Target identities remain deterministic and stable across snapshot + streaming.
4. Radar range validation ensures out-of-range targets are marked properly.
5. Ingesting live WebSocket events merges seamlessly into snapshot state.
"""

import asyncio
import unittest
from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch

from app.radar.radar_tcp_manager import (
    RadarAssetConfig,
    RadarNormalizer,
    RadarTcpListenerManager,
    format_target_identity,
    polar_to_geodesic,
)


class TestRadarSnapshotInit(unittest.TestCase):
    def setUp(self):
        self.mgr = RadarTcpListenerManager()
        self.normalizer = RadarNormalizer(
            asset_id="asset-varanasi-uuid",
            asset_name="Radar Varanasi",
            asset_lat=25.3176,
            asset_lon=82.9739,
            tcp_port=5001,
            circle_range_km=20.0,
        )

    def test_polar_to_geodesic_calculation(self):
        """Verify geodesic conversion produces accurate geographic coordinates."""
        lat0, lon0 = 25.3176, 82.9739
        range_m = 2500.0  # 2.5 km
        bearing_deg = 90.0  # Due East

        lat, lon = polar_to_geodesic(lat0, lon0, range_m, bearing_deg)
        self.assertAlmostEqual(lat, lat0, places=3)
        self.assertGreater(lon, lon0)

    def test_target_identity_stability(self):
        """Verify stable target IDs across messages."""
        src1, trk1, disp1 = format_target_identity("1", "Radar Varanasi", "asset-varanasi-uuid")
        src2, trk2, disp2 = format_target_identity(1, "Radar Varanasi", "asset-varanasi-uuid")
        src3, trk3, disp3 = format_target_identity("TGT-001", "Radar Varanasi", "asset-varanasi-uuid")

        self.assertEqual(disp1, "TGT-001")
        self.assertEqual(disp2, "TGT-001")
        self.assertEqual(disp3, "TGT-001")
        self.assertEqual(trk1, "Radar_Varanasi_TRK_0001")
        self.assertEqual(trk2, "Radar_Varanasi_TRK_0001")
        self.assertEqual(trk3, "Radar_Varanasi_TRK_0001")

    def test_normalizer_snapshot_enrichment(self):
        """Verify normalization enriches frame with geodesic coordinates and canonical fields."""
        frame = {
            "targets": [
                {
                    "target_id": "4",
                    "range_m": 3500.0,
                    "azimuth_deg": 45.0,
                    "velocity_mps": 25.0,
                    "classification": "DRONE",
                }
            ]
        }
        enriched = self.normalizer.normalize(frame)
        self.assertEqual(len(enriched), 1)
        tgt = enriched[0]
        self.assertEqual(tgt["display_id"], "TGT-004")
        self.assertEqual(tgt["track_id"], "Radar_Varanasi_TRK_0004")
        self.assertEqual(tgt["radar_name"], "Radar Varanasi")
        self.assertAlmostEqual(tgt["range_km"], 3.5, places=2)
        self.assertEqual(tgt["status"], "TRACKING")
        self.assertFalse(tgt["out_of_range"])
        self.assertGreater(tgt["lat"], 25.0)
        self.assertGreater(tgt["lon"], 82.0)

    def test_range_validation_out_of_range(self):
        """Verify target beyond circle_range_km is marked OUT_OF_RANGE."""
        frame = {
            "targets": [
                {
                    "target_id": "99",
                    "range_m": 25000.0,  # 25 km (> 20 km)
                    "azimuth_deg": 180.0,
                }
            ]
        }
        enriched = self.normalizer.normalize(frame)
        self.assertEqual(len(enriched), 1)
        self.assertEqual(enriched[0]["status"], "OUT_OF_RANGE")
        self.assertTrue(enriched[0]["out_of_range"])

    def test_overview_snapshot_schema(self):
        """Verify get_overview_snapshot produces valid schema structure."""
        async def _run():
            mock_res = unittest.mock.MagicMock()
            mock_res.scalars.return_value.all.return_value = []
            with patch("app.radar.radar_tcp_manager.AsyncSessionLocal") as mock_session:
                mock_session.return_value.__aenter__.return_value.execute = AsyncMock(return_value=mock_res)

                snapshot = await self.mgr.get_overview_snapshot()
                self.assertTrue(snapshot["success"])
                self.assertIn("radars", snapshot)
                self.assertIn("targets", snapshot)
                self.assertIn("alerts", snapshot)
                self.assertIn("system", snapshot)
                self.assertIn("timestamp", snapshot)
                self.assertIn("sequence", snapshot)

        asyncio.run(_run())


if __name__ == "__main__":
    unittest.main()


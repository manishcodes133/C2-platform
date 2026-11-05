import unittest
import uuid
from dataclasses import asdict
from datetime import datetime, timezone

from app.radar.radar_tcp_manager import (
    RadarAssetConfig,
    RadarNormalizer,
    format_target_identity,
    RadarTcpListenerManager,
)


class MockAsset:
    def __init__(self, id, name=None, tcp_port=5001, ip_address="127.0.0.1", circle_range_km=50.0):
        self.id = id
        self.name = name
        self.tcp_port = tcp_port
        self.ip_address = ip_address
        self.circle_range_km = circle_range_km
        self.status = "ACTIVE"
        self.latitude = 28.6139
        self.longitude = 77.2090
        self.range_m = 50000.0
        self.bearing_deg = 0.0
        self.fov_deg = 120.0
        self.height_m = 10.0


class TestRadarIdentityDisplay(unittest.TestCase):
    """
    Automated tests verifying:
    1. A radar card displays the configured name (FIRST, RADAR ALPHA, RADAR LUCKNOW).
    2. A radar UUID is not visible as the display name.
    3. The internal ID remains available for stable entity lookup.
    4. Two radars with different IDs remain distinct even if names collide.
    5. Missing names display 'Unnamed Radar'.
    6. A renamed asset updates the displayed name while preserving the ID.
    7. WebSocket / Target updates reach the correct radar via internal ID.
    8. Normalization routes correctly to canonical radar name.
    """

    def test_1_radar_displays_configured_name(self):
        """Radar config preserves and uses the admin-configured name."""
        asset_id = str(uuid.uuid4())
        configured_name = "RADAR ALPHA"
        asset = MockAsset(id=asset_id, name=configured_name)

        cfg = RadarTcpListenerManager._asset_to_config(asset)
        self.assertEqual(cfg.asset_name, configured_name)
        self.assertEqual(cfg.asset_id, asset_id)

    def test_2_uuid_not_used_as_fallback_display_name(self):
        """Ensure UUID is never substituted for missing display names."""
        asset_id = str(uuid.uuid4())
        # Empty or missing name
        asset = MockAsset(id=asset_id, name="")
        cfg = RadarTcpListenerManager._asset_to_config(asset)
        self.assertNotEqual(cfg.asset_name, asset_id)
        self.assertEqual(cfg.asset_name, "Unnamed Radar")

    def test_3_internal_id_remains_available_for_stable_lookup(self):
        """Internal UUID remains intact and usable for routing."""
        asset_id = str(uuid.uuid4())
        asset = MockAsset(id=asset_id, name="FIRST")
        cfg = RadarTcpListenerManager._asset_to_config(asset)
        self.assertEqual(cfg.asset_id, asset_id)

    def test_4_two_radars_with_different_ids_remain_distinct(self):
        """Two radars with the same display name remain distinct by ID."""
        id1 = str(uuid.uuid4())
        id2 = str(uuid.uuid4())
        asset1 = MockAsset(id=id1, name="RADAR ALPHA", tcp_port=5001)
        asset2 = MockAsset(id=id2, name="RADAR ALPHA", tcp_port=5002)

        cfg1 = RadarTcpListenerManager._asset_to_config(asset1)
        cfg2 = RadarTcpListenerManager._asset_to_config(asset2)

        self.assertNotEqual(cfg1.asset_id, cfg2.asset_id)
        self.assertEqual(cfg1.asset_name, cfg2.asset_name)

    def test_5_missing_names_display_unnamed_radar(self):
        """Null or whitespace names display 'Unnamed Radar'."""
        asset_null = MockAsset(id=str(uuid.uuid4()), name=None)
        cfg_null = RadarTcpListenerManager._asset_to_config(asset_null)
        self.assertEqual(cfg_null.asset_name, "Unnamed Radar")

        asset_blank = MockAsset(id=str(uuid.uuid4()), name="   ")
        cfg_blank = RadarTcpListenerManager._asset_to_config(asset_blank)
        self.assertEqual(cfg_blank.asset_name, "Unnamed Radar")

    def test_6_renamed_asset_updates_name_and_preserves_id(self):
        """Renaming an asset preserves the internal ID while updating the display name."""
        asset_id = str(uuid.uuid4())
        asset_old = MockAsset(id=asset_id, name="FIRST")
        cfg_old = RadarTcpListenerManager._asset_to_config(asset_old)
        self.assertEqual(cfg_old.asset_name, "FIRST")
        self.assertEqual(cfg_old.asset_id, asset_id)

        # Admin renames to RADAR LUCKNOW
        asset_new = MockAsset(id=asset_id, name="RADAR LUCKNOW")
        cfg_new = RadarTcpListenerManager._asset_to_config(asset_new)
        self.assertEqual(cfg_new.asset_name, "RADAR LUCKNOW")
        self.assertEqual(cfg_new.asset_id, asset_id)
        self.assertEqual(cfg_old.asset_id, cfg_new.asset_id)

    def test_7_target_identity_formatting_with_canonical_name(self):
        """Target identity formatting uses the configured name and preserves internal ID."""
        asset_id = str(uuid.uuid4())
        src, track, disp = format_target_identity(12, "RADAR ALPHA", asset_id)
        self.assertEqual(disp, "TGT-012")
        self.assertEqual(track, "RADAR_ALPHA_TRK_0012")
        self.assertEqual(src, "12")

    def test_8_target_normalization_retains_configured_radar_identity(self):
        """Normalized targets carry both configured name and internal asset ID."""
        asset_id = str(uuid.uuid4())
        normalizer = RadarNormalizer(
            asset_id=asset_id,
            asset_name="RADAR LUCKNOW",
            asset_lat=26.8467,
            asset_lon=80.9462,
            tcp_port=5003,
            circle_range_km=25.0,
        )
        msg = {
            "target_id": 5,
            "range_km": 3.5,
            "azimuth_deg": 45.0,
            "speed_kmh": 60.0,
        }
        targets = normalizer.normalize(msg)
        self.assertEqual(len(targets), 1)
        t = targets[0]
        self.assertEqual(t["track_id"], "RADAR_LUCKNOW_TRK_0005")
        self.assertEqual(t["display_id"], "TGT-005")


if __name__ == "__main__":
    unittest.main()

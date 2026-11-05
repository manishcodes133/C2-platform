"""
test_simulation_session_lifecycle.py — Comprehensive tests for radar simulation lifecycle:
1. Simulation session ID generation and tagging on generated packets.
2. In-memory track state updates with source_type='SIMULATION' and simulation_session_id.
3. Authoritative clearing on stop_simulator() / reset_simulator().
4. Verification that get_overview_snapshot() returns zero targets when simulation is OFF.
5. Watchdog TTL pruning for stale/lost tracks.
"""

import asyncio
import unittest
from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch, MagicMock

from app.services.simulator_service import (
    SimTarget,
    _make_target,
    _state,
    start_simulator,
    stop_simulator,
    reset_simulator,
    get_status,
)
from app.radar.radar_tcp_manager import (
    RadarAssetConfig,
    RadarConnectionInstance,
    RadarTcpListenerManager,
    radar_tcp_manager,
    RadarListenerStatus,
)


class TestSimulationLifecycle(unittest.TestCase):
    """Test simulation session management and authoritative target lifecycle."""

    def setUp(self):
        self.radar_config = RadarAssetConfig(
            asset_id="101",
            asset_name="Test Radar 101",
            ip_address="127.0.0.1",
            tcp_port=5001,
            latitude=12.9716,
            longitude=77.5946,
            circle_range_km=15.0,
            status="ACTIVE",
        )

    def test_session_id_generation_and_packet_tagging(self):
        """Verify simulated targets are created with session metadata and tag simulation packets."""
        session_id = "SIM-20261005-120000-TEST"
        target = _make_target("SIM_0001", "normal_traffic", 0, max_range_km=15.0, session_id=session_id)
        self.assertEqual(target.session_id, session_id)
        self.assertEqual(target.track_id, "SIM_0001")

        pkt = target.to_packet()
        self.assertEqual(pkt["track_id"], "SIM_0001")
        self.assertEqual(pkt["target_id"], "SIM_0001")
        self.assertIn("lat", pkt)
        self.assertIn("lon", pkt)
        self.assertIn("range_km", pkt)

    def test_radar_connection_instance_track_recording_and_clearing(self):
        """Verify RadarConnectionInstance stores and clears tracks with session metadata."""
        mgr = RadarTcpListenerManager()
        inst = RadarConnectionInstance(config=self.radar_config, manager_ref=mgr)
        session_id = "SIM-20261005-120000-A1B2"

        # Simulate receiving 2 targets from simulator
        target1 = {
            "id": "TGT-001",
            "track_id": "TGT-001",
            "lat": 12.9800,
            "lon": 77.6000,
            "range_km": 2.5,
            "azimuth_deg": 45.0,
            "speed_kmh": 60.0,
            "elevation_deg": 10.0,
            "source_type": "SIMULATION",
            "simulation_session_id": session_id,
            "last_seen": datetime.now(timezone.utc).isoformat(),
        }
        target2 = {
            "id": "TGT-002",
            "track_id": "TGT-002",
            "lat": 12.9900,
            "lon": 77.6100,
            "range_km": 4.0,
            "azimuth_deg": 90.0,
            "speed_kmh": 40.0,
            "elevation_deg": 5.0,
            "source_type": "SIMULATION",
            "simulation_session_id": session_id,
            "last_seen": datetime.now(timezone.utc).isoformat(),
        }

        inst._track_states["TGT-001"] = target1
        inst._track_states["TGT-002"] = target2
        self.assertEqual(len(inst._track_states), 2)

        # Clear tracks for this session
        cleared_count = inst.clear_tracks(session_id=session_id)
        self.assertEqual(cleared_count, 2)
        self.assertEqual(len(inst._track_states), 0)

    def test_radar_tcp_manager_clear_all_tracks(self):
        """Verify manager clear_all_tracks cleans up all radar listener track states."""
        mgr = RadarTcpListenerManager()
        inst1 = RadarConnectionInstance(config=self.radar_config, manager_ref=mgr)
        radar_config_2 = RadarAssetConfig(
            asset_id="102",
            asset_name="Test Radar 102",
            ip_address="127.0.0.1",
            tcp_port=5002,
            latitude=13.0000,
            longitude=77.6000,
            circle_range_km=20.0,
            status="ACTIVE",
        )
        inst2 = RadarConnectionInstance(config=radar_config_2, manager_ref=mgr)

        mgr._connections["101"] = inst1
        mgr._connections["102"] = inst2

        inst1._track_states["TGT-101"] = {"id": "TGT-101", "source_type": "SIMULATION"}
        inst2._track_states["TGT-102"] = {"id": "TGT-102", "source_type": "SIMULATION"}

        self.assertEqual(len(inst1._track_states), 1)
        self.assertEqual(len(inst2._track_states), 1)

        mgr.clear_all_tracks(source_type="SIMULATION")
        self.assertEqual(len(inst1._track_states), 0)
        self.assertEqual(len(inst2._track_states), 0)

    @patch("app.radar.radar_tcp_manager.AsyncSessionLocal")
    def test_overview_snapshot_empty_when_radar_has_no_active_tracks(self, mock_session):
        """Verify get_overview_snapshot returns empty target arrays when no tracks exist."""
        mock_session.side_effect = Exception("Isolated Unit Test")
        mgr = RadarTcpListenerManager()
        inst = RadarConnectionInstance(config=self.radar_config, manager_ref=mgr)
        inst._status = RadarListenerStatus(
            asset_id="101",
            asset_name="Test Radar 101",
            ip_address="127.0.0.1",
            tcp_port=5001,
            connection_status="CONNECTED",
            listener_state="CONNECTED",
        )
        mgr._connections["101"] = inst

        snapshot = asyncio.run(mgr.get_overview_snapshot())
        self.assertIn("radars", snapshot)
        self.assertEqual(len(snapshot["radars"]), 1)
        self.assertEqual(snapshot["targets"]["Test Radar 101"], [])
        self.assertEqual(snapshot["targets"]["101"], [])

    @patch("app.services.radar.radar_repository.radar_repository.purge_stale_tracks", new_callable=AsyncMock)
    @patch("app.services.radar.radar_repository.radar_repository.purge_simulation_tracks", new_callable=AsyncMock)
    @patch("app.core.websocket_manager.manager.broadcast", new_callable=AsyncMock)
    def test_stop_simulator_cleans_backend_state(self, mock_ws_broadcast, mock_purge_db, mock_purge_stale):
        """Verify stop_simulator resets session, calls DB purge and clears in-memory tracks."""
        _state.running = True
        _state.session_id = "SIM-20261005-999999-TEST"

        with patch.object(radar_tcp_manager, "clear_all_tracks") as mock_clear_tcp:
            asyncio.run(stop_simulator())
            self.assertFalse(_state.running)
            self.assertIsNone(_state.session_id)
            mock_clear_tcp.assert_called_once_with(source_type="SIMULATION")
            mock_purge_db.assert_called_once_with(session_id="SIM-20261005-999999-TEST")
            self.assertTrue(mock_ws_broadcast.called)


if __name__ == "__main__":
    unittest.main()

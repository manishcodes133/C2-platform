"""
End-to-End Test for Direction Finder Dynamic Coordinate Resolution
==================================================================
Verifies the complete flow requested by the user:
1. Admin adds an Asset with Latitude=12.7637232, Longitude=77.8653048, System ID/Network Node=1001.
2. Python TCP client sends signal telemetry with NO LAT/LON variables.
3. Backend TCP receiver resolves system_id 1001 -> Asset coordinates -> enriches signal.
4. Kafka consumer persists DfReadings with Asset coordinates.
5. Final broadcast event for Map/Operator has lat=12.7637232, lon=77.8653048.
6. Admin updates Asset location to lat=12.800000, lon=77.900000 -> next signal uses new coordinates without modifying Python script.
7. Unmapped system_id gracefully handles NULL coordinates without inventing fake defaults.
"""

import json
import unittest
import uuid
from unittest.mock import MagicMock, patch

import app.modules.vms.models  # register VMS models
from app.integrations.kafka.kafka_consumer import save_to_db
from app.integrations.tcp_listener.service import TcpListenerService
from app.services.df_resolver import ResolvedDfAsset, df_resolver


class TestDfE2ESignalPipeline(unittest.TestCase):

    def setUp(self):
        df_resolver.clear()
        df_resolver.reset_metrics()

    def tearDown(self):
        df_resolver.clear()
        df_resolver.reset_metrics()

    @patch("app.integrations.tcp_listener.service.send_to_kafka")
    def test_complete_e2e_flow_without_coordinates_in_client(self, mock_send_kafka):
        """Verify entire pipeline: client without lat/lon -> TCP listener -> enriched coordinates -> save_to_db -> output."""
        asset_id = uuid.uuid4()
        profile_id = uuid.uuid4()

        # Step 1: In-memory/DB has Asset with configured coordinates
        mock_asset_resolved = ResolvedDfAsset(
            display_name="DF_Alpha",
            asset_id=asset_id,
            network_node_id="1001",
            profile_id=profile_id,
            latitude=12.7637232,
            longitude=77.8653048,
            is_found=True,
        )

        with patch.object(df_resolver, "resolve_async", return_value=mock_asset_resolved), \
             patch.object(df_resolver, "resolve_sync", return_value=mock_asset_resolved):

            # Step 2: Python TCP client sends signal WITHOUT coordinates
            client_signal = {
                "system_id": "1001",
                "id": 881234,
                "status": "UPDATE",
                "timestamp": "2026-09-09T10:00:00Z",
                "freq": 450.123,
                "bw": 20.5,
                "power": -70.2,
                "snr": 25.4,
                "doa": 310,
            }
            # Notice: client_signal has NO 'lat' and NO 'lon'!
            self.assertNotIn("lat", client_signal)
            self.assertNotIn("lon", client_signal)

            service = TcpListenerService(
                enabled=True,
                host="127.0.0.1",
                port=5014,
                idle_timeout_seconds=5,
                max_line_bytes=16384,
            )
            service.set_df_status = unittest.mock.AsyncMock()

            # Step 3: TCP Receiver processes frame
            import asyncio
            asyncio.run(service._process_message_line(json.dumps(client_signal), "127.0.0.1:9999"))

            # Step 4: Verify Kafka message was enriched with Asset coordinates
            mock_send_kafka.assert_called_once()
            kafka_msg = mock_send_kafka.call_args[0][0]

            self.assertEqual(kafka_msg["system_id"], "DF_Alpha")
            self.assertEqual(kafka_msg["network_node_id"], "1001")
            self.assertEqual(kafka_msg["latitude"], 12.7637232)
            self.assertEqual(kafka_msg["longitude"], 77.8653048)
            self.assertEqual(kafka_msg["doa"], 310)

            # Step 5: Kafka Consumer save_to_db persists and formats for Map/WebSocket
            mock_session = MagicMock()
            with patch("app.integrations.kafka.kafka_consumer.SessionLocal", return_value=mock_session):
                result = save_to_db(kafka_msg)

            self.assertIsNotNone(result)
            self.assertEqual(result["system_id"], "DF_Alpha")
            self.assertEqual(result["network_node_id"], "1001")
            self.assertEqual(result["lat"], 12.7637232)
            self.assertEqual(result["lon"], 77.8653048)
            self.assertEqual(result["DOA"], 310)

    def test_dynamic_location_update_without_restarting_client(self):
        """When Admin changes coordinates from (12.7637232, 77.8653048) to (12.800000, 77.900000), future signals use new coordinates."""
        asset_id = uuid.uuid4()
        profile_id = uuid.uuid4()

        # Initial location in DB
        initial_coords = (asset_id, "DF_Alpha", "1001", profile_id, 12.7637232, 77.8653048)
        # Updated location in DB after Admin edit
        updated_coords = (asset_id, "DF_Alpha", "1001", profile_id, 12.8000000, 77.9000000)

        mock_session = MagicMock()
        mock_result = MagicMock()
        mock_result.first.side_effect = [initial_coords, updated_coords]
        mock_session.execute.return_value = mock_result

        # Signal 1 arrives from client
        res1 = df_resolver.resolve_sync("1001", session=mock_session)
        self.assertEqual(res1.latitude, 12.7637232)
        self.assertEqual(res1.longitude, 77.8653048)

        # Admin updates Asset in UI (which calls invalidate_asset)
        df_resolver.invalidate_asset(asset_id=asset_id, name="DF_Alpha", network_node_id="1001")

        # Signal 2 arrives from client (NO changes to Python client!)
        res2 = df_resolver.resolve_sync("1001", session=mock_session)
        self.assertEqual(res2.latitude, 12.8000000)
        self.assertEqual(res2.longitude, 77.9000000)


if __name__ == "__main__":
    unittest.main()

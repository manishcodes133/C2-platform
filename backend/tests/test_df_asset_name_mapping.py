import unittest
from unittest.mock import MagicMock, patch
import uuid
from datetime import datetime, timezone

import app.modules.vms.models  # register VMS models
from app.models import Asset, DirectionFinderProfile, DfReadings
from app.integrations.kafka.kafka_consumer import get_profile, save_to_db
from app.services.asset_service import _asset_projection
from app.services.tcp_server import resolve_df_asset_name


class TestDFAssetNameMapping(unittest.TestCase):

    def test_database_models_preserve_network_node_id_and_asset_name(self):
        """Verify model columns exist and types are preserved without schema changes."""
        self.assertTrue(hasattr(Asset, "name"))
        self.assertTrue(hasattr(Asset, "signal_source"))
        self.assertTrue(hasattr(DirectionFinderProfile, "network_node_id"))
        self.assertTrue(hasattr(DirectionFinderProfile, "asset_id"))
        self.assertTrue(hasattr(DfReadings, "system_id"))
        self.assertTrue(hasattr(DfReadings, "df_profile_id"))

    def test_get_profile_by_network_node_id(self):
        """get_profile should look up DirectionFinderProfile by network_node_id."""
        mock_session = MagicMock()
        mock_query = mock_session.query.return_value
        mock_profile = DirectionFinderProfile(id=uuid.uuid4(), network_node_id="11")
        mock_query.filter_by.return_value.first.return_value = mock_profile

        result = get_profile(mock_session, "11")
        self.assertEqual(result, mock_profile)
        mock_query.filter_by.assert_called_with(network_node_id="11")

    def test_get_profile_fallback_by_asset_name(self):
        """If network_node_id does not match, get_profile should fall back to matching Asset.name."""
        mock_session = MagicMock()
        mock_query1 = MagicMock()
        mock_query1.filter_by.return_value.first.return_value = None

        mock_query2 = MagicMock()
        mock_profile = DirectionFinderProfile(id=uuid.uuid4(), network_node_id="11")
        mock_query2.join.return_value.filter.return_value.first.return_value = mock_profile

        mock_session.query.side_effect = [mock_query1, mock_query2]

        result = get_profile(mock_session, "Guru1")
        self.assertEqual(result, mock_profile)
        mock_query1.filter_by.assert_called_with(network_node_id="Guru1")
        mock_query2.join.assert_called()

    @patch("app.integrations.kafka.kafka_consumer.SessionLocal")
    @patch("app.integrations.kafka.kafka_consumer.get_profile")
    def test_save_to_db_uses_asset_name_for_operator_facing_system_id(self, mock_get_profile, mock_session_local):
        """save_to_db must serialize system_id as Asset.name ('Guru1') and retain network_node_id ('11')."""
        mock_session = MagicMock()
        mock_session_local.return_value = mock_session

        profile_id = uuid.uuid4()
        asset_id = uuid.uuid4()
        mock_profile = DirectionFinderProfile(id=profile_id, asset_id=asset_id, network_node_id="11")
        mock_get_profile.return_value = mock_profile

        mock_asset = Asset(id=asset_id, name="Guru1", type="DIRECTION_FINDER", status="ACTIVE")
        mock_session.query.return_value.filter.return_value.first.return_value = mock_asset

        incoming_data = {
            "system_id": "11",
            "id": 101,
            "status": "ACTIVE",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "freq": 433.5,
            "bw": 25.0,
            "power": -72.0,
            "snr": 18.5,
            "doa": 135.0,
            "latitude": 12.9716,
            "longitude": 77.5946,
        }

        result = save_to_db(incoming_data)

        self.assertIsNotNone(result)
        # Operator-facing system_id must be the Asset Name!
        self.assertEqual(result["system_id"], "Guru1")
        # Technical network_node_id must be preserved
        self.assertEqual(result["network_node_id"], "11")
        self.assertEqual(result["DOA"], 135.0)
        self.assertEqual(result["freq"], 433.5)

        # Verify reading saved to session with technical network_node_id preserved in DB
        added_reading = mock_session.add.call_args[0][0]
        self.assertEqual(added_reading.system_id, "11")
        self.assertEqual(added_reading.df_profile_id, profile_id)

    @patch("app.integrations.kafka.kafka_consumer.SessionLocal")
    @patch("app.integrations.kafka.kafka_consumer.get_profile")
    def test_save_to_db_fallback_when_asset_name_missing(self, mock_get_profile, mock_session_local):
        """If asset has no name, safe fallback to technical system_id (network_node_id)."""
        mock_session = MagicMock()
        mock_session_local.return_value = mock_session

        profile_id = uuid.uuid4()
        asset_id = uuid.uuid4()
        mock_profile = DirectionFinderProfile(id=profile_id, asset_id=asset_id, network_node_id="11")
        mock_get_profile.return_value = mock_profile

        # Asset with None/empty name
        mock_asset = Asset(id=asset_id, name="", type="DIRECTION_FINDER", status="ACTIVE")
        mock_session.query.return_value.filter.return_value.first.return_value = mock_asset

        incoming_data = {
            "system_id": "11",
            "id": 102,
            "status": "ACTIVE",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "freq": 433.5,
            "bw": 25.0,
            "power": -72.0,
            "snr": 18.5,
            "doa": 135.0,
            "latitude": 12.9716,
            "longitude": 77.5946,
        }

        result = save_to_db(incoming_data)
        self.assertIsNotNone(result)
        self.assertEqual(result["system_id"], "11")
        self.assertEqual(result["network_node_id"], "11")

    def test_resolve_df_asset_name(self):
        """resolve_df_asset_name in tcp_server should resolve network_node_id to Asset.name."""
        with patch("app.database_sync.SessionLocal") as mock_session_local:
            mock_session = MagicMock()
            mock_session_local.return_value = mock_session

            profile_id = uuid.uuid4()
            asset_id = uuid.uuid4()
            mock_profile = DirectionFinderProfile(id=profile_id, asset_id=asset_id, network_node_id="12")
            mock_asset = Asset(id=asset_id, name="Guru2")

            mock_session.query.return_value.filter_by.return_value.first.return_value = mock_profile
            mock_session.query.return_value.filter.return_value.first.return_value = mock_asset

            name = resolve_df_asset_name("12")
            self.assertEqual(name, "Guru2")

    def test_asset_projection_includes_asset_name_in_signal_source(self):
        """Verify _asset_projection query builds case prioritizing Asset.name for DIRECTION_FINDER."""
        stmt = _asset_projection()
        sql_str = str(stmt.compile(compile_kwargs={"literal_binds": False}))
        self.assertIn("direction_finder_profiles", sql_str)
        self.assertIn("coalesce(assets.name, direction_finder_profiles.network_node_id, assets.signal_source)", sql_str)

    def test_resolve_df_asset_identity_sync_by_node_id(self):
        """resolve_df_asset_identity_sync should map technical node id '11' to ('Guru1', '11')."""
        from app.services.asset_service import resolve_df_asset_identity_sync
        mock_session = MagicMock()
        profile_id = uuid.uuid4()
        asset_id = uuid.uuid4()
        mock_profile = DirectionFinderProfile(id=profile_id, asset_id=asset_id, network_node_id="11")
        mock_asset = Asset(id=asset_id, name="Guru1")

        def mock_query(model):
            q = MagicMock()
            if model == DirectionFinderProfile:
                q.filter_by.return_value.first.return_value = mock_profile
            elif model == Asset:
                q.filter.return_value.first.return_value = mock_asset
            return q

        mock_session.query.side_effect = mock_query

        canonical_id, technical_id = resolve_df_asset_identity_sync("11", session=mock_session)
        self.assertEqual(canonical_id, "Guru1")
        self.assertEqual(technical_id, "11")

    def test_resolve_df_asset_identity_sync_backward_compat_by_name(self):
        """resolve_df_asset_identity_sync should map already-resolved 'Guru1' to ('Guru1', '11')."""
        from app.services.asset_service import resolve_df_asset_identity_sync
        mock_session = MagicMock()
        profile_id = uuid.uuid4()
        asset_id = uuid.uuid4()
        mock_profile = DirectionFinderProfile(id=profile_id, asset_id=asset_id, network_node_id="11")
        mock_asset = Asset(id=asset_id, name="Guru1")

        def mock_query(model):
            q = MagicMock()
            if model == DirectionFinderProfile:
                q.filter_by.return_value.first.return_value = None
                q.filter.return_value.first.return_value = mock_profile
            elif model == Asset:
                q.filter.return_value.first.return_value = mock_asset
            return q

        mock_session.query.side_effect = mock_query

        canonical_id, technical_id = resolve_df_asset_identity_sync("Guru1", session=mock_session)
        self.assertEqual(canonical_id, "Guru1")
        self.assertEqual(technical_id, "11")

    def test_resolve_df_asset_identity_sync_unknown_id_fallback(self):
        """Unmapped system_id (e.g. '999') falls back to ('999', '999') without crashing."""
        from app.services.asset_service import resolve_df_asset_identity_sync
        mock_session = MagicMock()
        mock_session.query.return_value.filter_by.return_value.first.return_value = None
        mock_session.query.return_value.filter.return_value.first.return_value = None

        canonical_id, technical_id = resolve_df_asset_identity_sync("999", session=mock_session)
        self.assertEqual(canonical_id, "999")
        self.assertEqual(technical_id, "999")

    def test_dynamic_future_admin_asset(self):
        """Future Admin-created asset (e.g. Guru4 / 14) resolves automatically without code changes."""
        from app.services.asset_service import resolve_df_asset_identity_sync
        mock_session = MagicMock()
        profile_id = uuid.uuid4()
        asset_id = uuid.uuid4()
        mock_profile = DirectionFinderProfile(id=profile_id, asset_id=asset_id, network_node_id="14")
        mock_asset = Asset(id=asset_id, name="Guru4")

        def mock_query(model):
            q = MagicMock()
            if model == DirectionFinderProfile:
                q.filter_by.return_value.first.return_value = mock_profile
            elif model == Asset:
                q.filter.return_value.first.return_value = mock_asset
            return q

        mock_session.query.side_effect = mock_query

        canonical_id, technical_id = resolve_df_asset_identity_sync("14", session=mock_session)
        self.assertEqual(canonical_id, "Guru4")
        self.assertEqual(technical_id, "14")

    @patch("app.integrations.tcp_listener.service.send_to_kafka")
    @patch("app.integrations.tcp_listener.service.resolve_df_asset_identity_async")
    def test_tcp_listener_produces_canonical_system_id_and_technical_node_id(self, mock_resolve, mock_send_kafka):
        """TcpListenerService._process_message_line must produce resolved asset name and preserve technical node id."""
        import asyncio
        from app.integrations.tcp_listener.service import TcpListenerService

        mock_resolve.return_value = ("Guru1", "11")

        service = TcpListenerService(
            enabled=True,
            host="127.0.0.1",
            port=5005,
            idle_timeout_seconds=10,
            max_line_bytes=65536,
        )
        service.set_df_status = unittest.mock.AsyncMock()

        async def run_async():
            line = '{"system_id": "11", "id": 881234, "status": "UPDATE", "freq": 433.5, "bw": 25.0, "power": -70.0, "snr": 20.0, "doa": 120.0, "lat": 12.77, "lon": 77.85, "timestamp": "2026-09-08T10:00:00"}'
            await service._process_message_line(line, "127.0.0.1:12345")

        asyncio.run(run_async())

        mock_send_kafka.assert_called_once()
        kafka_payload = mock_send_kafka.call_args[0][0]

        # Operator-facing system_id must be "Guru1"
        self.assertEqual(kafka_payload["system_id"], "Guru1")
        # Technical network_node_id must be "11"
        self.assertEqual(kafka_payload["network_node_id"], "11")
        self.assertEqual(kafka_payload["id"], 881234)
        self.assertEqual(kafka_payload["status"], "UPDATE")


    @patch("app.integrations.tcp_listener.service.send_to_kafka")
    @patch("app.integrations.tcp_listener.service.df_resolver.resolve_async")
    def test_tcp_listener_enriches_coordinates_from_asset_without_lat_lon_in_signal(self, mock_resolve_async, mock_send_kafka):
        """Signals without lat/lon must be enriched with latitude and longitude from the resolved Asset."""
        import asyncio
        from app.integrations.tcp_listener.service import TcpListenerService
        from app.services.df_resolver import ResolvedDfAsset

        asset_id = uuid.uuid4()
        profile_id = uuid.uuid4()
        mock_resolve_async.return_value = ResolvedDfAsset(
            display_name="DF_Alpha",
            asset_id=asset_id,
            network_node_id="1001",
            profile_id=profile_id,
            latitude=12.7637232,
            longitude=77.8653048,
            is_found=True,
        )

        service = TcpListenerService(
            enabled=True,
            host="127.0.0.1",
            port=5014,
            idle_timeout_seconds=10,
            max_line_bytes=65536,
        )
        service.set_df_status = unittest.mock.AsyncMock()

        async def run_async():
            # Payload sent by Python client without 'lat' or 'lon'
            line = '{"system_id": "1001", "id": 885001, "status": "UPDATE", "freq": 450.123, "bw": 20.5, "power": -70.2, "snr": 25.4, "doa": 310, "timestamp": "2026-09-09T10:00:00Z"}'
            await service._process_message_line(line, "127.0.0.1:54321")

        asyncio.run(run_async())

        mock_send_kafka.assert_called_once()
        kafka_payload = mock_send_kafka.call_args[0][0]

        # Verified: Dynamic coordinates populated strictly from Asset
        self.assertEqual(kafka_payload["system_id"], "DF_Alpha")
        self.assertEqual(kafka_payload["network_node_id"], "1001")
        self.assertEqual(kafka_payload["latitude"], 12.7637232)
        self.assertEqual(kafka_payload["longitude"], 77.8653048)
        self.assertEqual(kafka_payload["freq"], 450.123)
        self.assertEqual(kafka_payload["doa"], 310)

    @patch("app.integrations.tcp_listener.service.send_to_kafka")
    @patch("app.integrations.tcp_listener.service.df_resolver.resolve_async")
    def test_tcp_listener_handles_unmapped_system_id_gracefully(self, mock_resolve_async, mock_send_kafka):
        """Unmapped system_id must not crash, and must not invent fake/default coordinates."""
        import asyncio
        from app.integrations.tcp_listener.service import TcpListenerService
        from app.services.df_resolver import ResolvedDfAsset

        mock_resolve_async.return_value = ResolvedDfAsset(
            display_name="UNKNOWN_9999",
            asset_id=None,
            network_node_id="UNKNOWN_9999",
            profile_id=None,
            latitude=None,
            longitude=None,
            is_found=False,
        )

        service = TcpListenerService(
            enabled=True,
            host="127.0.0.1",
            port=5014,
            idle_timeout_seconds=10,
            max_line_bytes=65536,
        )
        service.set_df_status = unittest.mock.AsyncMock()

        async def run_async():
            line = '{"system_id": "9999", "id": 885002, "status": "UPDATE", "freq": 450.0, "doa": 180, "timestamp": "2026-09-09T10:00:00Z"}'
            await service._process_message_line(line, "127.0.0.1:54321")

        asyncio.run(run_async())

        mock_send_kafka.assert_called_once()
        kafka_payload = mock_send_kafka.call_args[0][0]

        self.assertIsNone(kafka_payload["latitude"])
        self.assertIsNone(kafka_payload["longitude"])

    @patch("app.integrations.tcp_listener.service.send_to_kafka")
    @patch("app.integrations.tcp_listener.service.df_resolver.resolve_async")
    def test_tcp_listener_handles_null_asset_coordinates(self, mock_resolve_async, mock_send_kafka):
        """Asset with NULL coordinates must result in None coordinates, never fake defaults."""
        import asyncio
        from app.integrations.tcp_listener.service import TcpListenerService
        from app.services.df_resolver import ResolvedDfAsset

        mock_resolve_async.return_value = ResolvedDfAsset(
            display_name="DF_NoCoords",
            asset_id=uuid.uuid4(),
            network_node_id="1002",
            profile_id=uuid.uuid4(),
            latitude=None,
            longitude=None,
            is_found=True,
        )

        service = TcpListenerService(
            enabled=True,
            host="127.0.0.1",
            port=5014,
            idle_timeout_seconds=10,
            max_line_bytes=65536,
        )
        service.set_df_status = unittest.mock.AsyncMock()

        async def run_async():
            line = '{"system_id": "1002", "id": 885003, "status": "UPDATE", "freq": 450.0, "doa": 180, "timestamp": "2026-09-09T10:00:00Z"}'
            await service._process_message_line(line, "127.0.0.1:54321")

        asyncio.run(run_async())

        mock_send_kafka.assert_called_once()
        kafka_payload = mock_send_kafka.call_args[0][0]

        self.assertIsNone(kafka_payload["latitude"])
        self.assertIsNone(kafka_payload["longitude"])


if __name__ == "__main__":
    unittest.main()



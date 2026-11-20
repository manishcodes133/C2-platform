import unittest
from unittest.mock import AsyncMock, MagicMock, patch
from app.integrations.decodio.service import DecodioIntegrationService
from app.services.receiver_adapters import DecodioAdapter

class SignalAnalyzerControlTests(unittest.IsolatedAsyncioTestCase):
    def service(self):
        return DecodioIntegrationService(True, '192.0.2.1', 12345, 5, 45, 15, 60, 8)

    async def test_slot_events_use_initialized_aliases(self):
        service = self.service()
        await service._handle_message({'event': 'slotInfo', 'payload': {'streamId': '7', 'Frequency': 101300000}})
        self.assertIn('7', service.cache.streams)

    async def test_live_connect_reconfigures_real_transport(self):
        service = self.service()
        service.apply_runtime_config = AsyncMock()
        writer = MagicMock()
        writer.wait_closed = AsyncMock()
        with (
            patch('app.core.app_lifecycle.get_decodio_service_instance', return_value=service),
            patch('app.licensing.runtime.require_capabilities', new_callable=AsyncMock),
            patch('asyncio.open_connection', new_callable=AsyncMock, return_value=(None, writer)) as connect,
        ):
            await DecodioAdapter().connect('192.0.2.2', 20000)
        connect.assert_awaited_once_with('192.0.2.2', 20000)
        writer.close.assert_called_once()
        service.apply_runtime_config.assert_awaited_once()
        self.assertEqual(service.apply_runtime_config.await_args.kwargs['host'], '192.0.2.2')
        self.assertEqual(service.apply_runtime_config.await_args.kwargs['port'], 20000)

    async def test_disconnect_stops_real_transport(self):
        service = self.service()
        service.stop = AsyncMock()
        with patch('app.core.app_lifecycle.get_decodio_service_instance', return_value=service):
            await DecodioAdapter().disconnect()
        service.stop.assert_awaited_once()

    async def test_failed_connection_does_not_claim_active_session(self):
        from app.services.receiver_adapters import ReceiverSessionManager
        manager = ReceiverSessionManager.__new__(ReceiverSessionManager)
        adapter = MagicMock()
        adapter.connect = AsyncMock(side_effect=ConnectionError('offline'))
        manager.adapters = {'decodio': adapter}
        manager.active_adapter = None
        with self.assertRaises(ConnectionError):
            await manager.connect_session('decodio', '192.0.2.1', 12345)
        self.assertIsNone(manager.active_adapter)

    async def test_stop_covers_startup_managed_device(self):
        from app.services.receiver_adapters import ReceiverSessionManager
        manager = ReceiverSessionManager.__new__(ReceiverSessionManager)
        adapter = MagicMock()
        adapter.disconnect = AsyncMock()
        manager.adapters = {'decodio': adapter}
        manager.active_adapter = None
        await manager.disconnect_session()
        adapter.disconnect.assert_awaited_once()

import unittest
from unittest.mock import AsyncMock, patch

from app.integrations.decodio.service import DecodioIntegrationService


class DecodioBinaryIngestTests(unittest.IsolatedAsyncioTestCase):
    async def test_binary_payload_is_decoded_cached_and_broadcast(self):
        service = DecodioIntegrationService(
            enabled=True, host="192.0.2.1", port=12345,
            connect_timeout=5, read_timeout=45, heartbeat_interval=15,
            reconnect_max_seconds=60, ack_timeout_seconds=8,
        )
        payload = b"compressed-payload"
        header = {
            "header_length": 56, "device_id": 1, "series_id": 2,
            "timestamp": 1_700_000_000, "center_frequency": 100_000_000,
            "visible_bandwidth": 4_000, "sample_rate": 4_000,
            "mean": -80, "range": 100,
        }
        module = "app.integrations.decodio.service"
        with (
            patch(f"{module}.parse_header", return_value=header),
            patch(f"{module}.decode_payload", return_value=bytes([0, 2, 254, 4])) as decode,
            patch(f"{module}.signal_control_state.ingest_real_fft", new_callable=AsyncMock) as ingest,
            patch(f"{module}.signal_stream_hub.broadcast_fft", new_callable=AsyncMock) as broadcast,
        ):
            await service.handle_binary_envelope({"raw_bytes": bytes(56) + payload})

        decode.assert_called_once_with(payload)
        ingest.assert_awaited_once()
        frame = ingest.await_args.args[0]
        self.assertEqual(frame["powers"], [-80.0, -79.0, -81.0, -78.0])
        self.assertEqual(frame["frequencies"], [99_998_000, 99_999_000, 100_000_000, 100_001_000])
        broadcast.assert_awaited_once_with(frame)

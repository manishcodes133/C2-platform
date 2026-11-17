"""DF TCP client sends the shared token (plus LF) on connect, like the Intelli RF simulator expects."""

import asyncio
import json
import unittest
from unittest import mock

from app.integrations.tcp_listener.client_manager import DfTcpClientManager

TOKEN = "unit-test-token"
PACKET = {"station_id": "DF-002", "target_id": "T1", "azimuth_deg": 65.0, "frequency_hz": 9e8}


async def fake_simulator(reader, writer, seen):
    """Closes the connection unless the first line is the token (like the real simulator)."""
    try:
        first = await asyncio.wait_for(reader.readline(), timeout=3)
    except asyncio.TimeoutError:
        first = b""
    seen.append(first.decode().strip())
    if first.decode().strip() != TOKEN:
        writer.close()
        return
    writer.write((json.dumps(PACKET) + "\n").encode())
    await writer.drain()
    await asyncio.sleep(2)
    writer.close()


class TestDfTcpClientToken(unittest.IsolatedAsyncioTestCase):
    async def run_client(self, token):
        seen, received = [], asyncio.Event()
        server = await asyncio.start_server(lambda r, w: fake_simulator(r, w, seen), "127.0.0.1", 0)
        port = server.sockets[0].getsockname()[1]

        manager = DfTcpClientManager(auth_token=token)
        manager._running = True
        manager._listener_helper = mock.Mock()
        manager._listener_helper.set_df_status = mock.AsyncMock()

        async def got_line(line, conn):
            received.set()

        manager._listener_helper._process_message_line = got_line
        task = asyncio.create_task(manager._device_loop("asset-1", "DF2", "127.0.0.1", port, "DF-002"))
        try:
            await asyncio.wait_for(received.wait(), timeout=2.5)
            got = True
        except asyncio.TimeoutError:
            got = False
        finally:
            manager._running = False
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
            server.close()
            await server.wait_closed()
        return got, seen, manager._stats["asset-1"]

    async def test_token_is_sent_and_data_flows(self):
        got, seen, stats = await self.run_client(TOKEN)
        self.assertTrue(got)
        self.assertEqual(seen[0], TOKEN)
        self.assertGreaterEqual(stats["packets_received"], 1)

    async def test_without_token_the_server_drops_us_and_no_data_arrives(self):
        got, seen, _ = await self.run_client("")
        self.assertFalse(got)

    async def test_token_is_stripped_and_defaults_to_settings(self):
        self.assertEqual(DfTcpClientManager(auth_token="  abc \n").auth_token, "abc")
        with mock.patch("app.integrations.tcp_listener.client_manager.settings") as s:
            s.DF_TCP_TOKEN = "from-settings"
            self.assertEqual(DfTcpClientManager().auth_token, "from-settings")


if __name__ == "__main__":
    unittest.main()

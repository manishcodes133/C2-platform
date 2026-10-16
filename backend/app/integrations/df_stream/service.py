import asyncio
import json
from typing import Any

from app.logging_config import logger


class DfStreamServer:
    """TCP server that pushes every Direction Finder message to all connected
    clients as newline-delimited JSON (one object per line)."""

    def __init__(self, enabled: bool, host: str, port: int, client_queue_size: int = 1000):
        self.enabled = enabled
        self.host = host
        self.port = port
        self.client_queue_size = client_queue_size
        self._server: asyncio.base_events.Server | None = None
        self._clients: dict[str, asyncio.Queue[bytes]] = {}
        self._messages_published = 0
        self._messages_dropped = 0
        self._total_connections = 0

    async def start(self) -> None:
        if not self.enabled or self._server is not None:
            return
        self._server = await asyncio.start_server(self._handle_client, self.host, self.port)
        logger.info(f"DF stream server listening on {self.host}:{self.port}")

    async def stop(self) -> None:
        if self._server is None:
            return
        server, self._server = self._server, None
        server.close()
        # Wake each client handler so it closes its socket; wait_closed() waits for them.
        for queue in list(self._clients.values()):
            while not queue.empty():
                queue.get_nowait()
            queue.put_nowait(b"")
        await server.wait_closed()

    def publish(self, message: dict[str, Any]) -> None:
        """Queue a message for every connected client. Never blocks the caller."""
        if self._server is None or not self._clients:
            return
        line = (json.dumps(message, default=str, separators=(",", ":")) + "\n").encode("utf-8")
        self._messages_published += 1
        for queue in self._clients.values():
            try:
                queue.put_nowait(line)
            except asyncio.QueueFull:
                self._messages_dropped += 1

    async def _handle_client(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        peer = writer.get_extra_info("peername")
        conn_id = f"{peer[0]}:{peer[1]}" if peer else f"client-{self._total_connections}"
        queue: asyncio.Queue[bytes] = asyncio.Queue(maxsize=self.client_queue_size)
        self._clients[conn_id] = queue
        self._total_connections += 1
        logger.info(f"DF stream client connected: {conn_id}")

        # Detect the client closing its side, since we never read from it otherwise.
        closed = asyncio.create_task(reader.read())
        try:
            while True:
                next_line = asyncio.create_task(queue.get())
                done, _ = await asyncio.wait({next_line, closed}, return_when=asyncio.FIRST_COMPLETED)
                if closed in done:
                    next_line.cancel()
                    break
                line = next_line.result()
                if not line:
                    break
                writer.write(line)
                await writer.drain()
        except (ConnectionError, OSError) as exc:
            logger.info(f"DF stream client {conn_id} dropped: {exc}")
        finally:
            closed.cancel()
            self._clients.pop(conn_id, None)
            writer.close()
            try:
                await writer.wait_closed()
            except Exception:
                pass
            logger.info(f"DF stream client disconnected: {conn_id}")

    def get_health_snapshot(self) -> dict[str, Any]:
        return {
            "enabled": self.enabled,
            "running": self._server is not None,
            "host": self.host,
            "port": self.port,
            "connected_clients": list(self._clients.keys()),
            "total_connections": self._total_connections,
            "messages_published": self._messages_published,
            "messages_dropped": self._messages_dropped,
        }


df_stream_server: DfStreamServer | None = None


def publish_df_message(message: dict[str, Any]) -> None:
    if df_stream_server is not None:
        df_stream_server.publish(message)

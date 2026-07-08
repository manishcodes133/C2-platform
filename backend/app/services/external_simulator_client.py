import asyncio
import json
import logging
from typing import Any, Awaitable, Callable

logger = logging.getLogger(__name__)

DELIMITER = b"\xfe\xff"


class ExternalSignalAnalyzerClient:
    """
    Asynchronous TCP client for connecting to an external Signal Analyzer simulator.
    Parses incoming bytes separated by the 0xFE 0xFF delimiter into JSON payloads,
    and dispatches them to a callback. Automatically reconnects on connection loss.
    Tracks packet processing stats and logs connection changes cleanly.
    """
    def __init__(self, on_message: Callable[[dict[str, Any]], Awaitable[None]]):
        self.on_message = on_message
        self.host: str | None = None
        self.port: int | None = None
        self.connected = False
        self.running = False
        self._task: asyncio.Task | None = None
        self._writer: asyncio.StreamWriter | None = None
        self._stop_event = asyncio.Event()

        # Ingestion and processing stats
        self.packets_processed = 0
        self.modify_stream_packets = 0
        self.call_info_packets = 0
        self.malformed_packets_ignored = 0

    async def start(self, host: str, port: int) -> None:
        """Start the background connection supervisor task."""
        if self.running or self._task:
            await self.stop()
            
        self.host = host
        self.port = port
        self.running = True
        self._stop_event.clear()
        
        # Reset connection stats for the new session
        self.packets_processed = 0
        self.modify_stream_packets = 0
        self.call_info_packets = 0
        self.malformed_packets_ignored = 0

        self._task = asyncio.create_task(self._run_loop(), name="external_simulator_client_loop")
        logger.info(f"External Signal Analyzer Client starting connection task for {host}:{port}")

    async def stop(self) -> None:
        """Stop the client and tear down the TCP socket immediately."""
        self.running = False
        self._stop_event.set()
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None
        if self._writer:
            try:
                self._writer.close()
                await self._writer.wait_closed()
            except Exception as exc:
                logger.debug(f"Error closing simulator socket during stop: {exc}")
            self._writer = None
        self.connected = False
        logger.info("External Signal Analyzer Client stopped")

    async def _run_loop(self) -> None:
        delay = 1.0
        try:
            while self.running and not self._stop_event.is_set():
                try:
                    logger.info(f"Attempting connection to simulator at {self.host}:{self.port}...")
                    reader, writer = await asyncio.wait_for(
                        asyncio.open_connection(self.host, self.port),
                        timeout=5.0
                    )
                    self._writer = writer
                    self.connected = True
                    logger.info(f"Connected to simulator at {self.host}:{self.port}")

                    buffer = b""
                    while self.running and not self._stop_event.is_set():
                        # Read a chunk from the TCP stream
                        chunk = await reader.read(4096)
                        if not chunk:
                            logger.info("EOF received from simulator. Connection closed by server.")
                            break

                        buffer += chunk
                        while DELIMITER in buffer:
                            parts = buffer.split(DELIMITER, 1)
                            packet = parts[0]
                            buffer = parts[1]

                            if not packet:
                                continue

                            try:
                                payload_str = packet.decode("utf-8", errors="replace")
                                payload = json.loads(payload_str)
                                
                                # Update stats
                                self.packets_processed += 1
                                cmd = payload.get("command")
                                if cmd == "modifyStream":
                                    self.modify_stream_packets += 1
                                elif cmd == "callInfo":
                                    self.call_info_packets += 1

                                await self.on_message(payload)
                            except json.JSONDecodeError as exc:
                                self.malformed_packets_ignored += 1
                                logger.warning(f"Malformed JSON from external simulator: {exc}. Ignoring...")
                            except Exception as exc:
                                logger.error(f"Error processing simulator message: {exc}", exc_info=True)

                except asyncio.CancelledError:
                    # Propagate to outermost block for graceful shutdown logging
                    raise
                except Exception as exc:
                    self.connected = False
                    logger.exception(
                        f"TCP connection to simulator at {self.host}:{self.port} failed. "
                        f"Reconnecting in {delay} seconds..."
                    )
                    try:
                        await asyncio.wait_for(self._stop_event.wait(), timeout=delay)
                    except asyncio.TimeoutError:
                        pass
                    delay = min(delay * 2, 30.0)
                finally:
                    self.connected = False
                    if self._writer:
                        try:
                            self._writer.close()
                            await self._writer.wait_closed()
                        except Exception:
                            pass
                        self._writer = None
                    logger.info(
                        f"Disconnected from simulator at {self.host}:{self.port}. "
                        f"Stats during session: processed={self.packets_processed}, "
                        f"modifyStream={self.modify_stream_packets}, callInfo={self.call_info_packets}, "
                        f"malformed_ignored={self.malformed_packets_ignored}"
                    )
        except asyncio.CancelledError:
            logger.info("External simulator client run loop cancelled (graceful shutdown)")
        except Exception as exc:
            logger.error(f"Unexpected error in external simulator client loop: {exc}", exc_info=True)

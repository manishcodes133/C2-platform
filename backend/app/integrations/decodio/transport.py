# """
# DECODIO-RED TCP Transport Layer

# Manages async TCP socket connection lifecycle, supervision, heartbeats,
# and protocol-neutral message delivery to DecodioIntegrationService.
# """

# import asyncio
# from datetime import datetime, timezone
# from typing import Any, Awaitable, Callable, Dict, Optional
# from uuid import uuid4

# from app.integrations.decodio.codec import DecodioFramer, decode_message, encode_message
# from app.logging_config import logger


# class DecodioTransport:
#     def __init__(
#         self,
#         host: str,
#         port: int,
#         connect_timeout: float,
#         read_timeout: float,
#         heartbeat_interval: int,
#         reconnect_max_seconds: int,
#         ack_timeout_seconds: float,
#         on_message: Callable[[Dict[str, Any]], Awaitable[None]],
#         on_connected: Optional[Callable[[], Awaitable[None]]] = None,
#     ) -> None:
#         self.host = host
#         self.port = port
#         self.connect_timeout = connect_timeout
#         self.read_timeout = read_timeout
#         self.heartbeat_interval = heartbeat_interval
#         self.reconnect_max_seconds = reconnect_max_seconds
#         self.ack_timeout_seconds = ack_timeout_seconds
#         self.on_message = on_message
#         self.on_connected = on_connected

#         self.state = "DISCONNECTED"
#         self.connected = False
#         self.reconnect_attempts = 0
#         self.last_error: Optional[str] = None
#         self.last_message_at: Optional[datetime] = None

#         self._stop_event = asyncio.Event()
#         self._supervisor_task: Optional[asyncio.Task] = None
#         self._reader_task: Optional[asyncio.Task] = None
#         self._writer_task: Optional[asyncio.Task] = None
#         self._heartbeat_task: Optional[asyncio.Task] = None

#         self._writer: Optional[asyncio.StreamWriter] = None
#         self._outbound: asyncio.Queue[Dict[str, Any]] = asyncio.Queue(maxsize=1000)
#         self._pending: Dict[str, asyncio.Future] = {}

#     async def start(self) -> None:
#         if self._supervisor_task and not self._supervisor_task.done():
#             return
#         self._stop_event.clear()
#         self._supervisor_task = asyncio.create_task(self._supervise(), name="decodio-supervisor")

#     async def stop(self) -> None:
#         self._stop_event.set()

#         current_task = asyncio.current_task()

#         tasks = [
#             self._heartbeat_task,
#             self._reader_task,
#             self._writer_task,
#         ]

#         for task in tasks:
#             if (
#                 task
#                 and task is not current_task
#                 and not task.done()
#             ):
#                 task.cancel()

#         # Wait until all tasks have actually stopped
#         if tasks:
#             await asyncio.gather(
#                 *[
#                     task
#                     for task in tasks
#                     if task
#                     and task is not current_task
#                 ],
#                 return_exceptions=True,
#             )

#         self._reader_task = None
#         self._writer_task = None
#         self._heartbeat_task = None

#         # Cancel supervisor only after connection tasks are stopped
#         if (
#             self._supervisor_task
#             and self._supervisor_task is not current_task
#             and not self._supervisor_task.done()
#         ):
#             self._supervisor_task.cancel()

#             await asyncio.gather(
#                 self._supervisor_task,
#                 return_exceptions=True,
#             )

#         self._supervisor_task = None

#         if self._writer:
#             try:
#                 self._writer.close()
#                 await self._writer.wait_closed()
#             except Exception as exc:
#                 logger.debug(
#                     "Error closing Decodio writer: %s",
#                     exc,
#                 )

#             self._writer = None

#         self.connected = False
#         self.state = "DISCONNECTED"

#         logger.info(
#             "Decodio transport stopped"
#         )

#     async def send_command(self, name: str, payload: Dict[str, Any]) -> Dict[str, Any]:
#         request_id = str(uuid4())
#         command = {
#             "messageType": "command",
#             "name": name,
#             "requestId": request_id,
#             "payload": payload,
#         }

#         loop = asyncio.get_running_loop()
#         future = loop.create_future()
#         self._pending[request_id] = future
#         await self._outbound.put(command)

#         try:
#             return await asyncio.wait_for(future, timeout=self.ack_timeout_seconds)
#         finally:
#             self._pending.pop(request_id, None)

#     async def _supervise(self) -> None:
#         delay_seconds = 1

#         while not self._stop_event.is_set():
#             reader = None
#             writer = None

#             try:
#                 self.state = "CONNECTING"

#                 logger.info(
#                     "Connecting to %s:%d",
#                     self.host,
#                     self.port,
#                 )

#                 reader, writer = await asyncio.wait_for(
#                     asyncio.open_connection(
#                         self.host,
#                         self.port,
#                     ),
#                     timeout=self.connect_timeout,
#                 )

#                 self._writer = writer
#                 self.connected = True
#                 self.state = "CONNECTED"
#                 self.last_error = None
#                 self.reconnect_attempts = 0
#                 delay_seconds = 1

#                 logger.info(
#                     "TCP connection established to %s:%d",
#                     self.host,
#                     self.port,
#                 )

#                 framer = DecodioFramer()

#                 self._reader_task = asyncio.create_task(
#                     self._reader_loop(reader, framer),
#                     name="decodio-reader",
#                 )

#                 self._writer_task = asyncio.create_task(
#                     self._writer_loop(writer),
#                     name="decodio-writer",
#                 )

#                 self._heartbeat_task = asyncio.create_task(
#                     self._heartbeat_loop(),
#                     name="decodio-heartbeat",
#                 )

#                 if self.on_connected:
#                     await self.on_connected()

#                 # Wait until one of the connection tasks fails.
#                 done, pending = await asyncio.wait(
#                     [
#                         self._reader_task,
#                         self._writer_task,
#                         self._heartbeat_task,
#                     ],
#                     return_when=asyncio.FIRST_EXCEPTION,
#                 )

#                 # Propagate the exception from the failed task.
#                 for task in done:
#                     if not task.cancelled():
#                         exception = task.exception()

#                         if exception:
#                             raise exception

#             except asyncio.CancelledError:
#                 raise

#             except Exception as exc:
#                 self.connected = False
#                 self.state = "DEGRADED"
#                 self.reconnect_attempts += 1
#                 self.last_error = str(exc)

#                 logger.warning(
#                     "Decodio transport degraded (%s:%d): %s",
#                     self.host,
#                     self.port,
#                     exc,
#                 )

#                 if not self._stop_event.is_set():
#                     await asyncio.sleep(
#                         min(
#                             delay_seconds,
#                             self.reconnect_max_seconds,
#                         )
#                     )

#                     delay_seconds = min(
#                         delay_seconds * 2,
#                         self.reconnect_max_seconds,
#                     )

#             finally:
#                 self.connected = False

#                 # IMPORTANT:
#                 # Stop all tasks belonging to this connection
#                 current_task = asyncio.current_task()

#                 tasks = [
#                     self._reader_task,
#                     self._writer_task,
#                     self._heartbeat_task,
#                 ]

#                 for task in tasks:
#                     if (
#                         task
#                         and task is not current_task
#                         and not task.done()
#                     ):
#                         task.cancel()

#                 # IMPORTANT:
#                 # Wait for all cancelled tasks to actually finish
#                 if tasks:
#                     await asyncio.gather(
#                         *[
#                             task
#                             for task in tasks
#                             if task
#                             and task is not current_task
#                         ],
#                         return_exceptions=True,
#                     )

#                 self._reader_task = None
#                 self._writer_task = None
#                 self._heartbeat_task = None

#                 # Now close the socket
#                 if writer:
#                     try:
#                         writer.close()
#                         await writer.wait_closed()
#                     except Exception as close_exc:
#                         logger.debug(
#                             "Error while closing Decodio socket: %s",
#                             close_exc,
#                         )

#                 if self._writer is writer:
#                     self._writer = None

#     async def _reader_loop(self, reader: asyncio.StreamReader, framer: DecodioFramer) -> None:
#         logger.info("Reader loop started for %s:%d", self.host, self.port)
#         while not self._stop_event.is_set():
#             chunk = await asyncio.wait_for(reader.read(4096), timeout=self.read_timeout)
#             if not chunk:
#                 raise ConnectionError("Decodio socket closed")
#             self.last_message_at = datetime.now(timezone.utc)
#             for frame in framer.feed(chunk):
#                 message = decode_message(frame)
#                 request_id = message.get("requestId") if isinstance(message, dict) else None
#                 if request_id and request_id in self._pending:
#                     future = self._pending[request_id]
#                     if not future.done():
#                         future.set_result(message)
#                     continue
#                 try:
#                     await self.on_message(message)
#                 except Exception as handler_exc:
#                     logger.exception("Error in Decodio message callback handler: %s", handler_exc)

#     async def _writer_loop(self, writer: asyncio.StreamWriter) -> None:
#         while not self._stop_event.is_set():
#             message = await self._outbound.get()
#             writer.write(encode_message(message))
#             await writer.drain()

#     async def _heartbeat_loop(self) -> None:
#         while not self._stop_event.is_set():
#             await asyncio.sleep(self.heartbeat_interval)
#             if not self.connected:
#                 continue
#             try:
#                 await self._outbound.put(
#                     {
#                         "messageType": "command",
#                         "name": "ping",
#                         "requestId": str(uuid4()),
#                         "payload": {},
#                     }
#                 )
#             except Exception as exc:
#                 logger.warning(f"Decodio heartbeat enqueue failed: {exc}")

#     def health(self) -> Dict[str, Any]:
#         return {
#             "state": self.state,
#             "connected": self.connected,
#             "host": self.host,
#             "port": self.port,
#             "reconnect_attempts": self.reconnect_attempts,
#             "last_error": self.last_error,
#             "last_message_at": self.last_message_at,
#         }



"""
DECODIO-RED TCP Transport Layer

Manages async TCP socket connection lifecycle, supervision, heartbeats,
and protocol-neutral message delivery to DecodioIntegrationService.
"""

import asyncio
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable, Dict, Optional
from uuid import uuid4

from app.integrations.decodio.codec import (
    DecodioFramer,
    decode_message,
    encode_message,
)
from app.logging_config import logger


class DecodioTransport:
    def __init__(
        self,
        host: str,
        port: int,
        connect_timeout: float,
        read_timeout: float,
        heartbeat_interval: int,
        reconnect_max_seconds: int,
        ack_timeout_seconds: float,
        on_message: Callable[[Dict[str, Any]], Awaitable[None]],
        on_connected: Optional[Callable[[], Awaitable[None]]] = None,
    ) -> None:
        self.host = host
        self.port = port
        self.connect_timeout = connect_timeout
        self.read_timeout = read_timeout
        self.heartbeat_interval = heartbeat_interval
        self.reconnect_max_seconds = reconnect_max_seconds
        self.ack_timeout_seconds = ack_timeout_seconds
        self.on_message = on_message
        self.on_connected = on_connected

        self.state = "DISCONNECTED"
        self.connected = False
        self.reconnect_attempts = 0
        self.last_error: Optional[str] = None
        self.last_message_at: Optional[datetime] = None

        self._stop_event = asyncio.Event()

        self._supervisor_task: Optional[asyncio.Task] = None
        self._reader_task: Optional[asyncio.Task] = None
        self._writer_task: Optional[asyncio.Task] = None
        self._heartbeat_task: Optional[asyncio.Task] = None

        self._writer: Optional[asyncio.StreamWriter] = None

        self._outbound: asyncio.Queue[Dict[str, Any]] = asyncio.Queue(
            maxsize=1000
        )

        self._pending: Dict[str, asyncio.Future] = {}

    # ------------------------------------------------------------------
    # START / STOP
    # ------------------------------------------------------------------

    async def start(self) -> None:
        """
        Start the Decodio supervisor.

        Safe to call multiple times. Only one supervisor task
        will be running at a time.
        """
        if self._supervisor_task and not self._supervisor_task.done():
            return

        self._stop_event.clear()

        self._supervisor_task = asyncio.create_task(
            self._supervise(),
            name="decodio-supervisor",
        )

        logger.info(
            "Decodio transport supervisor started for %s:%d",
            self.host,
            self.port,
        )

    async def stop(self) -> None:
        """
        Gracefully stop the transport.

        Important:
        1. Stop/cancel connection tasks.
        2. Wait for them to finish.
        3. Cancel supervisor.
        4. Close the socket.
        
        This ordering prevents Windows asyncio socket cleanup errors
        such as WinError 10038.
        """
        logger.info(
            "Stopping Decodio transport %s:%d",
            self.host,
            self.port,
        )

        self._stop_event.set()

        current_task = asyncio.current_task()

        # --------------------------------------------------------------
        # Cancel connection-specific tasks first
        # --------------------------------------------------------------

        connection_tasks = [
            self._reader_task,
            self._writer_task,
            self._heartbeat_task,
        ]

        for task in connection_tasks:
            if (
                task
                and task is not current_task
                and not task.done()
            ):
                task.cancel()

        # --------------------------------------------------------------
        # IMPORTANT:
        # Wait for all connection tasks to actually finish before
        # touching the socket.
        # --------------------------------------------------------------

        active_tasks = [
            task
            for task in connection_tasks
            if task
            and task is not current_task
        ]

        if active_tasks:
            await asyncio.gather(
                *active_tasks,
                return_exceptions=True,
            )

        self._reader_task = None
        self._writer_task = None
        self._heartbeat_task = None

        # --------------------------------------------------------------
        # Cancel supervisor
        # --------------------------------------------------------------

        supervisor = self._supervisor_task

        if (
            supervisor
            and supervisor is not current_task
            and not supervisor.done()
        ):
            supervisor.cancel()

            await asyncio.gather(
                supervisor,
                return_exceptions=True,
            )

        self._supervisor_task = None

        # --------------------------------------------------------------
        # Resolve/cancel pending commands
        # --------------------------------------------------------------

        self._fail_pending_commands(
            ConnectionError("Decodio transport stopped")
        )

        # --------------------------------------------------------------
        # Close socket only after all tasks are stopped
        # --------------------------------------------------------------

        writer = self._writer

        if writer:
            try:
                writer.close()
                await writer.wait_closed()
            except Exception as exc:
                logger.debug(
                    "Error closing Decodio writer: %s",
                    exc,
                )

        self._writer = None

        self.connected = False
        self.state = "DISCONNECTED"

        logger.info(
            "Decodio transport stopped for %s:%d",
            self.host,
            self.port,
        )

    # ------------------------------------------------------------------
    # COMMANDS
    # ------------------------------------------------------------------

    async def send_command(
        self,
        name: str,
        payload: Dict[str, Any],
    ) -> Dict[str, Any]:
        """
        Send a command to Decodio and wait for the corresponding ACK.

        Raises ConnectionError immediately when Decodio is not connected.
        """

        if not self.connected:
            raise ConnectionError(
                "Decodio transport is not connected"
            )

        request_id = str(uuid4())

        command = {
            "messageType": "command",
            "name": name,
            "requestId": request_id,
            "payload": payload,
        }

        loop = asyncio.get_running_loop()

        future = loop.create_future()

        self._pending[request_id] = future

        try:
            await self._outbound.put(command)

            return await asyncio.wait_for(
                future,
                timeout=self.ack_timeout_seconds,
            )

        except asyncio.CancelledError:
            raise

        except Exception:
            raise

        finally:
            self._pending.pop(request_id, None)

    # ------------------------------------------------------------------
    # SUPERVISOR
    # ------------------------------------------------------------------

    async def _supervise(self) -> None:
        """
        Maintain the Decodio TCP connection.

        Lifecycle:

            connect
              ↓
            start reader/writer/heartbeat
              ↓
            one task fails
              ↓
            cancel remaining tasks
              ↓
            wait for all tasks
              ↓
            close socket
              ↓
            reconnect
        """

        delay_seconds = 1

        while not self._stop_event.is_set():
            reader: Optional[asyncio.StreamReader] = None
            writer: Optional[asyncio.StreamWriter] = None

            connection_tasks = []

            try:
                # ------------------------------------------------------
                # CONNECT
                # ------------------------------------------------------

                self.state = "CONNECTING"

                logger.info(
                    "Connecting to %s:%d",
                    self.host,
                    self.port,
                )

                reader, writer = await asyncio.wait_for(
                    asyncio.open_connection(
                        self.host,
                        self.port,
                    ),
                    timeout=self.connect_timeout,
                )

                self._writer = writer

                self.connected = True
                self.state = "CONNECTED"

                self.last_error = None
                self.reconnect_attempts = 0
                delay_seconds = 1

                logger.info(
                    "TCP connection established to %s:%d",
                    self.host,
                    self.port,
                )

                # ------------------------------------------------------
                # CREATE CONNECTION TASKS
                # ------------------------------------------------------

                framer = DecodioFramer()

                self._reader_task = asyncio.create_task(
                    self._reader_loop(
                        reader,
                        framer,
                    ),
                    name="decodio-reader",
                )

                self._writer_task = asyncio.create_task(
                    self._writer_loop(writer),
                    name="decodio-writer",
                )

                self._heartbeat_task = asyncio.create_task(
                    self._heartbeat_loop(),
                    name="decodio-heartbeat",
                )

                connection_tasks = [
                    self._reader_task,
                    self._writer_task,
                    self._heartbeat_task,
                ]

                # ------------------------------------------------------
                # ON CONNECTED CALLBACK
                # ------------------------------------------------------

                if self.on_connected:
                    try:
                        await self.on_connected()

                    except Exception as callback_exc:
                        logger.exception(
                            "Decodio on_connected callback failed: %s",
                            callback_exc,
                        )

                # ------------------------------------------------------
                # WAIT UNTIL ONE CONNECTION TASK FAILS
                # ------------------------------------------------------

                done, pending = await asyncio.wait(
                    connection_tasks,
                    return_when=asyncio.FIRST_EXCEPTION,
                )

                # ------------------------------------------------------
                # Check failed task
                # ------------------------------------------------------

                for task in done:
                    if task.cancelled():
                        continue

                    exception = task.exception()

                    if exception:
                        raise exception

                # ------------------------------------------------------
                # If all tasks completed normally, reconnect.
                # ------------------------------------------------------

                if not self._stop_event.is_set():
                    raise ConnectionError(
                        "Decodio connection tasks stopped unexpectedly"
                    )

            except asyncio.CancelledError:
                raise

            except Exception as exc:
                self.connected = False
                self.state = "DEGRADED"

                self.reconnect_attempts += 1
                self.last_error = str(exc)

                logger.warning(
                    "Decodio transport degraded (%s:%d): %s",
                    self.host,
                    self.port,
                    exc,
                )

                # ------------------------------------------------------
                # Fail pending commands because their connection is gone
                # ------------------------------------------------------

                self._fail_pending_commands(
                    ConnectionError(
                        f"Decodio connection lost: {exc}"
                    )
                )

                # ------------------------------------------------------
                # Reconnect delay
                # ------------------------------------------------------

                if not self._stop_event.is_set():
                    reconnect_delay = min(
                        delay_seconds,
                        self.reconnect_max_seconds,
                    )

                    logger.info(
                        "Reconnecting to Decodio in %s seconds",
                        reconnect_delay,
                    )

                    try:
                        await asyncio.sleep(
                            reconnect_delay
                        )
                    except asyncio.CancelledError:
                        raise

                    delay_seconds = min(
                        delay_seconds * 2,
                        self.reconnect_max_seconds,
                    )

            finally:
                # ------------------------------------------------------
                # IMPORTANT:
                #
                # Never close the socket before all tasks using the
                # socket have stopped.
                # ------------------------------------------------------

                self.connected = False

                current_task = asyncio.current_task()

                tasks_to_cancel = [
                    self._reader_task,
                    self._writer_task,
                    self._heartbeat_task,
                ]

                for task in tasks_to_cancel:
                    if (
                        task
                        and task is not current_task
                        and not task.done()
                    ):
                        task.cancel()

                # ------------------------------------------------------
                # Wait for cancelled tasks
                # ------------------------------------------------------

                active_tasks = [
                    task
                    for task in tasks_to_cancel
                    if (
                        task
                        and task is not current_task
                    )
                ]

                if active_tasks:
                    await asyncio.gather(
                        *active_tasks,
                        return_exceptions=True,
                    )

                self._reader_task = None
                self._writer_task = None
                self._heartbeat_task = None

                # ------------------------------------------------------
                # Close the exact writer belonging to this connection.
                # ------------------------------------------------------

                if writer:
                    try:
                        writer.close()

                        await writer.wait_closed()

                    except Exception as close_exc:
                        logger.debug(
                            "Error while closing Decodio socket: %s",
                            close_exc,
                        )

                if self._writer is writer:
                    self._writer = None

    # ------------------------------------------------------------------
    # READER
    # ------------------------------------------------------------------

    async def _reader_loop(
        self,
        reader: asyncio.StreamReader,
        framer: DecodioFramer,
    ) -> None:
        """
        Read TCP data and convert it into Decodio messages.
        """

        logger.info(
            "Reader loop started for %s:%d",
            self.host,
            self.port,
        )

        while not self._stop_event.is_set():
            try:
                chunk = await asyncio.wait_for(
                    reader.read(4096),
                    timeout=self.read_timeout,
                )

            except asyncio.TimeoutError:
                raise TimeoutError(
                    "Decodio read operation timed out"
                )

            if not chunk:
                raise ConnectionError(
                    "Decodio socket closed"
                )

            self.last_message_at = datetime.now(
                timezone.utc
            )

            for frame in framer.feed(chunk):

                message = decode_message(frame)

                request_id = (
                    message.get("requestId")
                    if isinstance(message, dict)
                    else None
                )

                # ------------------------------------------------------
                # ACK / command response
                # ------------------------------------------------------

                if (
                    request_id
                    and request_id in self._pending
                ):
                    future = self._pending[request_id]

                    if not future.done():
                        future.set_result(message)

                    continue

                # ------------------------------------------------------
                # Normal Decodio message
                # ------------------------------------------------------

                try:
                    await self.on_message(message)

                except Exception as handler_exc:
                    logger.exception(
                        "Error in Decodio message callback handler: %s",
                        handler_exc,
                    )

    # ------------------------------------------------------------------
    # WRITER
    # ------------------------------------------------------------------

    async def _writer_loop(
        self,
        writer: asyncio.StreamWriter,
    ) -> None:
        """
        Send queued messages over the current TCP connection.
        """

        while not self._stop_event.is_set():

            message = await self._outbound.get()

            try:
                writer.write(
                    encode_message(message)
                )

                await writer.drain()

            except (ConnectionError, BrokenPipeError) as exc:
                raise ConnectionError(
                    f"Decodio writer connection lost: {exc}"
                ) from exc

            except OSError as exc:
                raise ConnectionError(
                    f"Decodio socket write failed: {exc}"
                ) from exc

            finally:
                self._outbound.task_done()

    # ------------------------------------------------------------------
    # HEARTBEAT
    # ------------------------------------------------------------------

    async def _heartbeat_loop(self) -> None:
        """
        Periodically send a ping command to Decodio.
        """

        while not self._stop_event.is_set():

            await asyncio.sleep(
                self.heartbeat_interval
            )

            if not self.connected:
                continue

            try:
                await self._outbound.put(
                    {
                        "messageType": "command",
                        "name": "ping",
                        "requestId": str(uuid4()),
                        "payload": {},
                    }
                )

            except asyncio.CancelledError:
                raise

            except Exception as exc:
                logger.warning(
                    "Decodio heartbeat enqueue failed: %s",
                    exc,
                )

    # ------------------------------------------------------------------
    # PENDING COMMANDS
    # ------------------------------------------------------------------

    def _fail_pending_commands(
        self,
        exception: Exception,
    ) -> None:
        """
        Fail all commands waiting for ACKs.

        This prevents send_command() calls from hanging until their
        ACK timeout after the TCP connection has already disappeared.
        """

        if not self._pending:
            return

        pending = list(
            self._pending.items()
        )

        self._pending.clear()

        for request_id, future in pending:

            if not future.done():
                future.set_exception(
                    exception
                )

    # ------------------------------------------------------------------
    # HEALTH
    # ------------------------------------------------------------------

    def health(self) -> Dict[str, Any]:
        """
        Return current Decodio transport health.
        """

        return {
            "state": self.state,
            "connected": self.connected,
            "host": self.host,
            "port": self.port,
            "reconnect_attempts": self.reconnect_attempts,
            "last_error": self.last_error,
            "last_message_at": self.last_message_at,
        }
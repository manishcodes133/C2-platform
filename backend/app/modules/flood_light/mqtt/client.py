# """
# Flood Light MQTT Client.

# Wraps aiomqtt.Client following the same pattern as the VMS MQTTClient.
# Supports both subscribe (for incoming telemetry/acks) and publish
# (for commands) within a single shared connection.

# Key difference from VMS client:
#   - Exposes a ``publish()`` method (VMS is subscribe-only)
#   - Manages multiple wildcard topic subscriptions
#   - Uses a queue to hand published messages out while in subscribe loop
# """

# from __future__ import annotations

# import asyncio
# import logging
# from typing import AsyncGenerator, Optional

# import aiomqtt

# from app.modules.flood_light.mqtt.config import FloodLightMQTTConfig
# from app.modules.flood_light.mqtt.publisher import FloodLightPublisher

# logger = logging.getLogger(__name__)


# class FloodLightMQTTClient:
#     """
#     Async MQTT client for the Flood Light module.

#     Manages connection lifecycle with automatic exponential-backoff reconnect.
#     Exposes:
#       - ``listen()``   — async generator yielding incoming messages
#       - ``publish()``  — publish a payload to a topic (thread-safe via asyncio)

#     The client maintains an internal asyncio.Queue for outbound publish requests
#     so that callers outside the listen loop can queue messages without blocking.
#     """

#     def __init__(self, config: Optional[FloodLightMQTTConfig] = None) -> None:
#         self.config = config or FloodLightMQTTConfig()
#         self.publisher = FloodLightPublisher(self.config)
#         self._connected: bool = False
#         self._client: Optional[aiomqtt.Client] = None
#         # Queue for messages to publish while inside the listen loop
#         self._publish_queue: asyncio.Queue = asyncio.Queue(maxsize=500)

#     @property
#     def is_connected(self) -> bool:
#         return self._connected

#     def _build_client(self) -> aiomqtt.Client:
#         """Build an aiomqtt.Client from config."""
#         return aiomqtt.Client(
#             hostname=self.config.broker_host,
#             port=self.config.broker_port,
#             identifier=self.config.client_id,
#             keepalive=self.config.keepalive,
#             username=self.config.username if self.config.username else None,
#             password=self.config.password if self.config.password else None,
#         )

#     def _wildcard_topics(self) -> list[str]:
#         """Return all wildcard topics to subscribe to."""
#         p = self.publisher
#         return [
#             p.wildcard_all_gateways_status(),   # DYNASAS/lighting/+/+/status
#             p.wildcard_all_lights_state(),       # DYNASAS/lighting/+/+/lights/+/state
#             p.wildcard_all_groups_state(),       # DYNASAS/lighting/+/+/groups/+/state
#             p.wildcard_all_acks(),               # DYNASAS/lighting/+/+/ack
#         ]

#     async def enqueue_publish(self, topic: str, payload: dict) -> None:
#         """
#         Enqueue a publish request from outside the listen loop.
#         Non-blocking — drops message with warning if queue is full.
#         """
#         try:
#             self._publish_queue.put_nowait((topic, payload))
#         except asyncio.QueueFull:
#             logger.warning(
#                 "FL MQTT publish queue full — dropping message topic=%s", topic
#             )

#     async def listen(self) -> AsyncGenerator[aiomqtt.Message, None]:
#         """
#         Connect, subscribe to all Flood Light topics, and yield incoming messages.
#         Also drains the publish queue while waiting for new messages.

#         Handles reconnects with exponential backoff (up to max_reconnect_interval).
#         """
#         reconnect_interval = self.config.reconnect_interval
#         max_interval = self.config.max_reconnect_interval

#         while self.config.enabled:
#             try:
#                 logger.info(
#                     "FL MQTT connecting to %s:%d (client_id=%s)",
#                     self.config.broker_host,
#                     self.config.broker_port,
#                     self.config.client_id,
#                 )
#                 async with self._build_client() as client:
#                     self._client = client
#                     self._connected = True
#                     reconnect_interval = self.config.reconnect_interval  # reset backoff

#                     # Subscribe to all wildcard topics
#                     for topic in self._wildcard_topics():
#                         await client.subscribe(topic)
#                         logger.info("FL MQTT subscribed to %r", topic)

#                     logger.info("FL MQTT ready — subscribed to all Flood Light topics")

#                     # Process incoming messages AND drain publish queue concurrently
#                     async for message in client.messages:
#                         # Drain any pending publish requests first
#                         while not self._publish_queue.empty():
#                             try:
#                                 pub_topic, pub_payload = self._publish_queue.get_nowait()
#                                 await self.publisher.publish(client, pub_topic, pub_payload)
#                                 self._publish_queue.task_done()
#                             except asyncio.QueueEmpty:
#                                 break
#                             except Exception as pub_exc:
#                                 logger.error(
#                                     "FL MQTT publish error topic=%s: %s", pub_topic, pub_exc
#                                 )

#                         yield message

#             except aiomqtt.MqttError as err:
#                 self._connected = False
#                 self._client = None
#                 logger.warning(
#                     "FL MQTT connection error: %s. Reconnecting in %ds...",
#                     err,
#                     reconnect_interval,
#                 )
#             except asyncio.CancelledError:
#                 self._connected = False
#                 self._client = None
#                 logger.info("FL MQTT listen task cancelled — shutting down")
#                 raise
#             except Exception as err:
#                 self._connected = False
#                 self._client = None
#                 logger.error(
#                     "FL MQTT unexpected error: %s. Reconnecting in %ds...",
#                     err,
#                     reconnect_interval,
#                     exc_info=True,
#                 )

#             if not self.config.enabled:
#                 break

#             await asyncio.sleep(reconnect_interval)
#             reconnect_interval = min(reconnect_interval * 2, max_interval)

#         self._connected = False
#         logger.info("FL MQTT client loop exited")



"""
Flood Light MQTT Client.

Async MQTT client for Flood Light telemetry, acknowledgements,
and command publishing.

The MQTT connection is isolated from the main FastAPI application.
Connection failures are treated as recoverable and retried using
exponential backoff.
"""

from __future__ import annotations

import asyncio
import logging
from typing import AsyncGenerator, Optional

import aiomqtt

from app.modules.flood_light.mqtt.config import FloodLightMQTTConfig
from app.modules.flood_light.mqtt.publisher import FloodLightPublisher

logger = logging.getLogger(__name__)


class FloodLightMQTTClient:
    """
    Async MQTT client for the Flood Light module.

    Responsibilities:
      - Maintain one MQTT connection.
      - Subscribe to Flood Light wildcard topics.
      - Queue outbound publish requests.
      - Publish queued commands through the active MQTT connection.
      - Automatically reconnect after broker/network failures.
      - Never allow MQTT failures to terminate FastAPI.
    """

    def __init__(
        self,
        config: Optional[FloodLightMQTTConfig] = None,
    ) -> None:

        self.config = config or FloodLightMQTTConfig()

        self.publisher = FloodLightPublisher(self.config)

        self._connected: bool = False
        self._client: Optional[aiomqtt.Client] = None

        self._publish_queue: asyncio.Queue = asyncio.Queue(
            maxsize=500
        )

    @property
    def is_connected(self) -> bool:
        return self._connected

    def _build_client(self) -> aiomqtt.Client:
        """
        Create a fresh MQTT client.

        Do not modify aiomqtt private socket callbacks here.
        asyncio/aiomqtt must manage the socket lifecycle itself.
        """

        return aiomqtt.Client(
            hostname=self.config.broker_host,
            port=self.config.broker_port,
            identifier=self.config.client_id,
            keepalive=self.config.keepalive,
            username=(
                self.config.username
                if self.config.username
                else None
            ),
            password=(
                self.config.password
                if self.config.password
                else None
            ),
        )

    def _wildcard_topics(self) -> list[str]:
        """Return all Flood Light wildcard topics."""

        p = self.publisher

        return [
            p.wildcard_all_gateways_status(),
            p.wildcard_all_lights_state(),
            p.wildcard_all_groups_state(),
            p.wildcard_all_acks(),
        ]

    async def enqueue_publish(
        self,
        topic: str,
        payload: dict,
    ) -> None:
        """
        Queue a publish request.

        This method does not directly access the MQTT socket.
        """

        try:
            self._publish_queue.put_nowait(
                (topic, payload)
            )

        except asyncio.QueueFull:
            logger.warning(
                "FL MQTT publish queue full. "
                "Dropping message topic=%s",
                topic,
            )

    async def _drain_publish_queue(
        self,
        client: aiomqtt.Client,
    ) -> None:
        """
        Publish queued messages using the active MQTT client.
        """

        while True:

            try:
                pub_topic, pub_payload = (
                    self._publish_queue.get_nowait()
                )

            except asyncio.QueueEmpty:
                return

            try:
                await self.publisher.publish(
                    client,
                    pub_topic,
                    pub_payload,
                )

                logger.debug(
                    "FL MQTT published topic=%s",
                    pub_topic,
                )

            except asyncio.CancelledError:
                # Put the message back if the task is being
                # cancelled before it could be published.
                try:
                    self._publish_queue.put_nowait(
                        (pub_topic, pub_payload)
                    )
                except asyncio.QueueFull:
                    logger.warning(
                        "FL MQTT queue full while cancelling. "
                        "Dropping topic=%s",
                        pub_topic,
                    )

                raise

            except Exception:
                logger.exception(
                    "FL MQTT publish failed topic=%s",
                    pub_topic,
                )

            finally:
                self._publish_queue.task_done()

    async def listen(
        self,
    ) -> AsyncGenerator[aiomqtt.Message, None]:
        """
        Connect to MQTT, subscribe and yield messages.

        Any MQTT/network failure causes a reconnect instead of
        terminating the application.
        """

        reconnect_interval = (
            self.config.reconnect_interval
        )

        max_interval = (
            self.config.max_reconnect_interval
        )

        while self.config.enabled:

            client: Optional[aiomqtt.Client] = None

            try:

                logger.info(
                    "FL MQTT connecting to %s:%d "
                    "(client_id=%s)",
                    self.config.broker_host,
                    self.config.broker_port,
                    self.config.client_id,
                )

                client = self._build_client()

                async with client:

                    self._client = client
                    self._connected = True

                    reconnect_interval = (
                        self.config.reconnect_interval
                    )

                    logger.info(
                        "FL MQTT connected successfully"
                    )

                    # -----------------------------
                    # Subscribe
                    # -----------------------------

                    for topic in self._wildcard_topics():

                        await client.subscribe(topic)

                        logger.info(
                            "FL MQTT subscribed to %r",
                            topic,
                        )

                    logger.info(
                        "FL MQTT ready — all topics subscribed"
                    )

                    # -----------------------------
                    # Message loop
                    # -----------------------------

                    async for message in client.messages:

                        # Process queued outgoing commands
                        await self._drain_publish_queue(
                            client
                        )

                        # Send incoming message to caller
                        yield message

            except asyncio.CancelledError:

                logger.info(
                    "FL MQTT listener cancelled"
                )

                raise

            except (
                aiomqtt.MqttError,
                OSError,
                TimeoutError,
                ConnectionError,
            ) as exc:

                logger.warning(
                    "FL MQTT connection error: %s. "
                    "Reconnecting in %ds...",
                    exc,
                    reconnect_interval,
                )

            except Exception:

                logger.exception(
                    "FL MQTT unexpected error. "
                    "Reconnecting in %ds...",
                    reconnect_interval,
                )

            finally:

                # ---------------------------------
                # VERY IMPORTANT
                # ---------------------------------

                self._connected = False
                self._client = None

                logger.debug(
                    "FL MQTT connection state reset"
                )

            if not self.config.enabled:
                break

            # -------------------------------------
            # Reconnect delay
            # -------------------------------------

            try:

                await asyncio.sleep(
                    reconnect_interval
                )

            except asyncio.CancelledError:

                logger.info(
                    "FL MQTT reconnect wait cancelled"
                )

                raise

            reconnect_interval = min(
                reconnect_interval * 2,
                max_interval,
            )

        self._connected = False
        self._client = None

        logger.info(
            "FL MQTT client loop exited"
        )
# """
# MQTT Async Client Wrapper
# =========================
# Async MQTT client managing connection, protocol negotiation, and reconnect loops.
# """

# import asyncio
# import logging
# from typing import AsyncGenerator, Optional
# import aiomqtt

# from app.modules.vms.mqtt.schemas import MQTTConfig

# logger = logging.getLogger(__name__)


# class MQTTClient:
#     """Async client wrapper for handling connections, keepalives, and automatic reconnection."""

#     def __init__(self, config: Optional[MQTTConfig] = None):
#         self.config = config or MQTTConfig()
#         self._connected: bool = False
#         self._client: Optional[aiomqtt.Client] = None

#     @property
#     def is_connected(self) -> bool:
#         """Indicate whether the client is currently connected to the broker."""
#         return self._connected

#     def _build_client(self) -> aiomqtt.Client:
#         """Instantiate raw aiomqtt.Client with configured options."""
#         username = self.config.username
#         password = self.config.password

#         client = aiomqtt.Client(
#             hostname=self.config.broker_host,
#             port=self.config.broker_port,
#             identifier=self.config.client_id,
#             keepalive=self.config.keepalive,
#             username=username if username else None,
#             password=password if password else None,
#         )

#         for attr_name in (
#             "_on_socket_register_write",
#             "_on_socket_unregister_write",
#             "_on_socket_register_read",
#             "_on_socket_unregister_read",
#         ):
#             if hasattr(client, attr_name):
#                 orig_cb = getattr(client, attr_name)

#                 def _make_safe(cb):
#                     def _safe_wrapper(*args, **kwargs):
#                         try:
#                             return cb(*args, **kwargs)
#                         except (NotImplementedError, AttributeError, OSError):
#                             pass
#                     return _safe_wrapper

#                 setattr(client, attr_name, _make_safe(orig_cb))

#         return client

#     async def listen(self, topic: str) -> AsyncGenerator[aiomqtt.Message, None]:
#         """
#         Asynchronously connect to the broker, subscribe to the topic, and stream incoming messages.
        
#         Handles exponential backoff reconnects automatically.
#         """
#         reconnect_interval = self.config.reconnect_interval
#         max_interval = self.config.max_reconnect_interval

#         while self.config.enabled:
#             try:
#                 logger.info(
#                     f"Connecting to MQTT broker at {self.config.broker_host}:{self.config.broker_port} "
#                     f"with client_id '{self.config.client_id}'..."
#                 )
#                 async with self._build_client() as client:
#                     self._client = client
#                     self._connected = True
#                     reconnect_interval = self.config.reconnect_interval  # Reset backoff on successful connect
#                     logger.info(f"Successfully connected to MQTT broker. Subscribing to '{topic}'...")

#                     await client.subscribe(topic)
#                     logger.info(f"Subscribed to topic '{topic}'. Ready for incoming messages.")

#                     async for message in client.messages:
#                         yield message

#             except (aiomqtt.MqttError, OSError, TimeoutError) as err:
#                 self._connected = False
#                 self._client = None
#                 logger.warning(
#                     f"MQTT connection error: {err}. Reconnecting in {reconnect_interval}s..."
#                 )
#             except asyncio.CancelledError:
#                 self._connected = False
#                 self._client = None
#                 logger.info("MQTT listening task was cancelled. Shutting down client.")
#                 raise
#             except Exception as err:
#                 self._connected = False
#                 self._client = None
#                 logger.error(
#                     f"Unexpected error in MQTT client loop: {err}. Reconnecting in {reconnect_interval}s...",
#                     exc_info=True
#                 )

#             if not self.config.enabled:
#                 break

#             try:
#                 await asyncio.sleep(reconnect_interval)
#             except asyncio.CancelledError:
#                 self._connected = False
#                 self._client = None
#                 raise
#             reconnect_interval = min(reconnect_interval * 2, max_interval)

#         self._connected = False
#         logger.info("MQTT listener connection loop exited.")




"""
MQTT Async Client Wrapper
=========================
Async MQTT client managing connection, protocol negotiation,
and reconnect loops.
"""

import asyncio
import logging
from typing import AsyncGenerator, Optional

import aiomqtt

from app.modules.vms.mqtt.schemas import MQTTConfig

logger = logging.getLogger(__name__)


class MQTTClient:
    """Async client wrapper for handling connections and automatic reconnection."""

    def __init__(self, config: Optional[MQTTConfig] = None):
        self.config = config or MQTTConfig()

        self._connected: bool = False
        self._client: Optional[aiomqtt.Client] = None

    @property
    def is_connected(self) -> bool:
        """Indicate whether the client is currently connected to the broker."""
        return self._connected

    def _build_client(self) -> aiomqtt.Client:
        """
        Create a fresh aiomqtt client.

        IMPORTANT:
        Do not modify aiomqtt's private socket callbacks here.
        aiomqtt/asyncio must be allowed to manage its own socket lifecycle.
        """

        username = self.config.username
        password = self.config.password

        # print(f"MQTTClient: Building client with host={self.config.broker_host}, port={self.config.broker_port}, client_id={self.config.client_id}")
        print(f"username: {username}, password: {password}")

        return aiomqtt.Client(
            hostname=self.config.broker_host,
            port=self.config.broker_port,
            identifier=self.config.client_id,
            keepalive=self.config.keepalive,
            username=username if username else None,
            password=password if password else None,
        )

    async def listen(
        self,
        topic: str,
    ) -> AsyncGenerator[aiomqtt.Message, None]:
        """
        Connect to MQTT broker, subscribe to topic and yield messages.

        Connection failures are isolated from the application and
        automatically retried with exponential backoff.
        """

        reconnect_interval = self.config.reconnect_interval
        max_interval = self.config.max_reconnect_interval

        while self.config.enabled:

            client: Optional[aiomqtt.Client] = None

            try:
                logger.info(
                    "Connecting to MQTT broker at %s:%s "
                    "with client_id '%s'...",
                    self.config.broker_host,
                    self.config.broker_port,
                    self.config.client_id,
                )

                client = self._build_client()

                async with client:
                    self._client = client
                    self._connected = True

                    logger.info(
                        "Successfully connected to MQTT broker. "
                        "Subscribing to '%s'...",
                        topic,
                    )

                    await client.subscribe(topic)

                    logger.info(
                        "Subscribed to topic '%s'. "
                        "Ready for incoming messages.",
                        topic,
                    )

                    # Successful connection -> reset backoff
                    reconnect_interval = self.config.reconnect_interval

                    async for message in client.messages:
                        yield message

            except asyncio.CancelledError:
                logger.info(
                    "MQTT listening task cancelled. "
                    "Stopping MQTT client."
                )

                raise

            except (
                aiomqtt.MqttError,
                OSError,
                TimeoutError,
                ConnectionError,
            ) as err:

                logger.warning(
                    "MQTT connection lost: %s. "
                    "Reconnecting in %s seconds...",
                    err,
                    reconnect_interval,
                )

            except Exception:
                # Never allow an unexpected MQTT exception
                # to kill the FastAPI application.
                logger.exception(
                    "Unexpected error in MQTT listener. "
                    "Reconnecting in %s seconds...",
                    reconnect_interval,
                )

            finally:
                # VERY IMPORTANT:
                # Always reset state after connection exits.
                self._connected = False
                self._client = None

                logger.debug("MQTT client state reset.")

            if not self.config.enabled:
                break

            try:
                await asyncio.sleep(reconnect_interval)

            except asyncio.CancelledError:
                logger.info(
                    "MQTT reconnect wait cancelled."
                )
                raise

            reconnect_interval = min(
                reconnect_interval * 2,
                max_interval,
            )

        self._connected = False
        self._client = None

        logger.info(
            "MQTT listener connection loop exited."
        )
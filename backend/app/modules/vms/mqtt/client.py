"""
MQTT Async Client Wrapper
=========================
Async MQTT client managing connection, protocol negotiation, and reconnect loops.
"""

import asyncio
import logging
from typing import AsyncGenerator, Optional
import aiomqtt

from app.modules.vms.mqtt.schemas import MQTTConfig

logger = logging.getLogger(__name__)


class MQTTClient:
    """Async client wrapper for handling connections, keepalives, and automatic reconnection."""

    def __init__(self, config: Optional[MQTTConfig] = None):
        self.config = config or MQTTConfig()
        self._connected: bool = False
        self._client: Optional[aiomqtt.Client] = None

    @property
    def is_connected(self) -> bool:
        """Indicate whether the client is currently connected to the broker."""
        return self._connected

    def _build_client(self) -> aiomqtt.Client:
        """Instantiate raw aiomqtt.Client with configured options."""
        username = self.config.username
        password = self.config.password

        return aiomqtt.Client(
            hostname=self.config.broker_host,
            port=self.config.broker_port,
            identifier=self.config.client_id,
            keepalive=self.config.keepalive,
            username=username if username else None,
            password=password if password else None,
        )

    async def listen(self, topic: str) -> AsyncGenerator[aiomqtt.Message, None]:
        """
        Asynchronously connect to the broker, subscribe to the topic, and stream incoming messages.
        
        Handles exponential backoff reconnects automatically.
        """
        reconnect_interval = self.config.reconnect_interval
        max_interval = self.config.max_reconnect_interval

        while self.config.enabled:
            try:
                logger.info(
                    f"Connecting to MQTT broker at {self.config.broker_host}:{self.config.broker_port} "
                    f"with client_id '{self.config.client_id}'..."
                )
                async with self._build_client() as client:
                    self._client = client
                    self._connected = True
                    reconnect_interval = self.config.reconnect_interval  # Reset backoff on successful connect
                    logger.info(f"Successfully connected to MQTT broker. Subscribing to '{topic}'...")

                    await client.subscribe(topic)
                    logger.info(f"Subscribed to topic '{topic}'. Ready for incoming messages.")

                    async for message in client.messages:
                        yield message

            except aiomqtt.MqttError as err:
                self._connected = False
                self._client = None
                logger.warning(
                    f"MQTT connection error: {err}. Reconnecting in {reconnect_interval}s..."
                )
            except asyncio.CancelledError:
                self._connected = False
                self._client = None
                logger.info("MQTT listening task was cancelled. Shutting down client.")
                raise
            except Exception as err:
                self._connected = False
                self._client = None
                logger.error(
                    f"Unexpected error in MQTT client loop: {err}. Reconnecting in {reconnect_interval}s...",
                    exc_info=True
                )

            if not self.config.enabled:
                break

            await asyncio.sleep(reconnect_interval)
            reconnect_interval = min(reconnect_interval * 2, max_interval)

        self._connected = False
        logger.info("MQTT listener connection loop exited.")

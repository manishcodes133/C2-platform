"""
MQTT Subscriber
===============
Listens to MQTT broker messages in a background task, parses them, and executes callbacks.
"""

import asyncio
import logging
from typing import Callable, Optional, Awaitable

from app.modules.vms.mqtt.client import MQTTClient
from app.modules.vms.mqtt.parser import MQTTMessageParser
from app.modules.vms.mqtt.schemas import MQTTConfig, MQTTAlertPayload

logger = logging.getLogger(__name__)


class MQTTSubscriber:
    """Subscriber that runs a background listener task, parsing messages to verified models."""

    def __init__(
        self,
        config: Optional[MQTTConfig] = None,
        on_message_callback: Optional[Callable[[MQTTAlertPayload], Awaitable[None]]] = None,
    ):
        self.config = config or MQTTConfig()
        self.client = MQTTClient(self.config)
        self.on_message_callback = on_message_callback or self._default_on_message
        self._task: Optional[asyncio.Task] = None
        self._running: bool = False

    @property
    def is_running(self) -> bool:
        """Indicate whether the subscriber background loop is active."""
        return self._running and self.client.is_connected

    async def start(self) -> None:
        """Start listening to MQTT messages in the background."""
        if self._running:
            logger.warning("MQTTSubscriber is already running.")
            return

        if not self.config.enabled:
            logger.info("MQTTSubscriber is disabled in config. Not starting.")
            return

        self._running = True
        self._task = asyncio.create_task(self._run_loop(), name="vms_mqtt_subscriber_task")
        logger.info(f"MQTTSubscriber background task started for topic '{self.config.topic}'.")

    async def stop(self) -> None:
        """Cancel background listener task and shutdown cleanly."""
        if not self._running:
            return

        self._running = False
        if self._task and not self._task.done():
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass

        self._task = None
        logger.info("MQTTSubscriber background task stopped.")

    async def _run_loop(self) -> None:
        """Connects client, loops over messages, parses them, and fires the callback."""
        topic = self.config.topic
        while self._running:
            try:
                async for message in self.client.listen(topic):
                    if not self._running:
                        break

                    try:
                        payload_bytes = message.payload
                        topic_name = str(message.topic)
                        qos = getattr(message, "qos", 0)
                        retain = getattr(message, "retain", False)

                        # Parse safely preserving full payload
                        parsed_alert = MQTTMessageParser.parse(
                            topic=topic_name,
                            payload=payload_bytes,
                            qos=qos,
                            retain=retain,
                        )

                        # Execute callback async
                        await self.on_message_callback(parsed_alert)

                    except Exception as exc:
                        logger.error(
                            f"Error handling message on topic '{message.topic}': {exc}",
                            exc_info=True,
                        )
            except asyncio.CancelledError:
                logger.info("MQTT subscriber main loop cancelled.")
                break
            except Exception as exc:
                logger.warning(f"MQTT subscriber loop error: {exc}. Retrying in 5s...")
                try:
                    await asyncio.sleep(5)
                except asyncio.CancelledError:
                    break
            finally:
                if not self._running:
                    break
        self._running = False

    @staticmethod
    async def _default_on_message(payload: MQTTAlertPayload) -> None:
        """Default fallback callback that logs parsed alert objects."""
        logger.info(
            f"[MQTT Alert Parsed] Topic: {payload.metadata.topic} | "
            f"Alert Type: {payload.alert_type} | Severity: {payload.severity} | "
            f"Title: {payload.title}"
        )
        logger.debug(f"[MQTT Payload details] {payload.raw_payload}")

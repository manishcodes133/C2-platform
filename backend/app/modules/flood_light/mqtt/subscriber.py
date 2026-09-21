"""
Flood Light MQTT Subscriber.

Background task that runs the MQTT listen loop, parses each incoming message,
and dispatches to the appropriate handler callback.

Follows the same pattern as the VMS MQTTSubscriber.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Callable, Optional, Awaitable

from app.modules.flood_light.mqtt.client import FloodLightMQTTClient
from app.modules.flood_light.mqtt.config import FloodLightMQTTConfig
from app.modules.flood_light.mqtt.parser import FloodLightMQTTParser

logger = logging.getLogger(__name__)


class FloodLightMQTTSubscriber:
    """
    Subscribes to all Flood Light MQTT topics and dispatches parsed messages
    to handler callbacks registered on start.

    Callbacks (all async):
      on_light_state(site_id, gateway_id, parsed_light_state)
      on_gateway_status(site_id, gateway_id, parsed_gateway_status)
      on_ack(site_id, gateway_id, parsed_ack)
      on_group_state(site_id, gateway_id, group_id, parsed_group_state)
    """

    def __init__(
        self,
        config: Optional[FloodLightMQTTConfig] = None,
        on_light_state: Optional[Callable] = None,
        on_gateway_status: Optional[Callable] = None,
        on_ack: Optional[Callable] = None,
        on_group_state: Optional[Callable] = None,
    ) -> None:
        self.config = config or FloodLightMQTTConfig()
        self.client = FloodLightMQTTClient(self.config)
        self._on_light_state = on_light_state
        self._on_gateway_status = on_gateway_status
        self._on_ack = on_ack
        self._on_group_state = on_group_state
        self._task: Optional[asyncio.Task] = None
        self._running: bool = False

    @property
    def is_running(self) -> bool:
        return self._running and self.client.is_connected

    # async def start(self) -> None:
    #     """Start the subscriber background task."""
    #     if self._running:
    #         logger.warning("FloodLightMQTTSubscriber already running")
    #         return

    #     if not self.config.enabled:
    #         logger.info("FL MQTT disabled in config — not starting subscriber")
    #         return

    #     self._running = True
    #     self._task = asyncio.create_task(
    #         self._run_loop(), name="flood_light_mqtt_subscriber"
    #     )
    #     logger.info("FL MQTT subscriber started")

    async def start(self) -> None:
        if self._running:
            logger.warning(
                "FloodLightMQTTSubscriber already running"
            )
            return

        if not self.config.enabled:
            logger.info(
                "FL MQTT disabled in config — not starting subscriber"
            )
            return

        self._running = True

        self._task = asyncio.create_task(
            self._run_loop(),
            name="flood_light_mqtt_subscriber",
        )

        logger.info("FL MQTT subscriber started")

    async def stop(self) -> None:
        """Cancel the background task and wait for clean shutdown."""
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
        logger.info("FL MQTT subscriber stopped")

    # async def _run_loop(self) -> None:
    #     """Main listen-and-dispatch loop."""
    #     parser = FloodLightMQTTParser()

    #     try:
    #         async for message in self.client.listen():
    #             if not self._running:
    #                 break

    #             topic_str = str(message.topic)
    #             raw_bytes = message.payload if isinstance(message.payload, bytes) else str(message.payload).encode()

    #             try:
    #                 await self._dispatch(topic_str, raw_bytes, parser)
    #             except Exception as exc:
    #                 logger.error(
    #                     "FL MQTT dispatch error topic=%s: %s",
    #                     topic_str,
    #                     exc,
    #                     exc_info=True,
    #                 )

    #     except asyncio.CancelledError:
    #         logger.info("FL MQTT subscriber loop cancelled")
    #         raise
    #     except Exception as exc:
    #         logger.critical("FL MQTT subscriber fatal error: %s", exc, exc_info=True)
    #     finally:
    #         self._running = False

    async def _run_loop(self) -> None:
        """
        Main MQTT listen-and-dispatch loop.

        The MQTT integration must never be allowed to terminate
        the FastAPI application. If the MQTT listener unexpectedly
        exits, restart it after a short delay.
        """

        parser = FloodLightMQTTParser()

        restart_delay = 5
        max_restart_delay = 60

        while self._running:

            try:
                logger.info("FL MQTT listener starting...")

                async for message in self.client.listen():

                    if not self._running:
                        break

                    try:
                        topic_str = str(message.topic)

                        raw_bytes = (
                            message.payload
                            if isinstance(message.payload, bytes)
                            else str(message.payload).encode()
                        )

                        await self._dispatch(
                            topic_str,
                            raw_bytes,
                            parser,
                        )

                    except asyncio.CancelledError:
                        raise

                    except Exception:
                        logger.exception(
                            "FL MQTT dispatch error"
                        )

                # If listen() exits without cancellation,
                # restart it while the subscriber is still enabled.
                if self._running:
                    logger.warning(
                        "FL MQTT listener exited unexpectedly. "
                        "Restarting in %ds...",
                        restart_delay,
                    )

            except asyncio.CancelledError:

                logger.info(
                    "FL MQTT subscriber loop cancelled"
                )

                raise

            except (
                ConnectionError,
                OSError,
                TimeoutError,
            ) as exc:

                logger.warning(
                    "FL MQTT listener connection error: %s. "
                    "Restarting in %ds...",
                    exc,
                    restart_delay,
                )

            except Exception:

                logger.exception(
                    "FL MQTT subscriber unexpected error. "
                    "Restarting in %ds...",
                    restart_delay,
                )

            if not self._running:
                break

            try:
                await asyncio.sleep(restart_delay)

            except asyncio.CancelledError:
                logger.info(
                    "FL MQTT subscriber restart wait cancelled"
                )
                raise

            restart_delay = min(
                restart_delay * 2,
                max_restart_delay,
            )

        self._running = False

        logger.info(
            "FL MQTT subscriber loop exited"
        )

    async def _dispatch(
        self,
        topic: str,
        raw_bytes: bytes,
        parser: FloodLightMQTTParser,
    ) -> None:
        """Parse a message and call the appropriate handler callback."""
        # Parse topic structure
        topic_info = self.client.publisher.parse_incoming_topic(topic)
        if topic_info is None:
            logger.debug("FL MQTT ignoring unrecognised topic: %s", topic)
            return

        msg_type = topic_info["message_type"]
        site_id = topic_info["site_id"]
        gateway_id = topic_info["gateway_id"]

        # Decode JSON payload
        data = parser.decode_payload(raw_bytes)
        if data is None:
            logger.warning("FL MQTT non-JSON payload on topic=%s", topic)
            return

        if msg_type == "light_state":
            light_id = topic_info.get("light_id", "")
            parsed = parser.parse_light_state(data)
            if parsed.light_id is None:
                parsed.light_id = light_id  # fall back to topic light_id
            if self._on_light_state:
                await self._on_light_state(site_id, gateway_id, parsed)

        elif msg_type == "gateway_status":
            parsed = parser.parse_gateway_status(data)
            if self._on_gateway_status:
                await self._on_gateway_status(site_id, gateway_id, parsed)

        elif msg_type == "ack":
            parsed = parser.parse_ack(data)
            if self._on_ack:
                await self._on_ack(site_id, gateway_id, parsed)

        elif msg_type == "group_state":
            group_id = topic_info.get("group_id", "")
            parsed = parser.parse_group_state(data, group_id)
            if self._on_group_state:
                await self._on_group_state(site_id, gateway_id, group_id, parsed)

        else:
            logger.debug(
                "FL MQTT unhandled message_type=%s topic=%s", msg_type, topic
            )

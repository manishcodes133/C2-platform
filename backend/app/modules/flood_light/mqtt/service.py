"""
Flood Light MQTT Service.

Module-level orchestrator that:
  1. Starts/stops the MQTT subscriber background task
  2. Handles all incoming MQTT messages (state, acks, gateway status)
  3. Updates the database and broadcasts real-time events
  4. Exposes publish methods for REST command handlers

Registered on ``app.state.fl_mqtt_service`` during FastAPI startup.

Dependency injection:
  def get_fl_mqtt_service(request: Request) -> FloodLightMQTTService:
      service = getattr(request.app.state, "fl_mqtt_service", None)
      ...
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from fastapi import HTTPException, Request, status

from app.database import AsyncSessionLocal
from app.modules.flood_light.mqtt.config import FloodLightMQTTConfig
from app.modules.flood_light.mqtt.parser import (
    ParsedAck,
    ParsedGatewayStatus,
    ParsedGroupState,
    ParsedLightState,
)
from app.modules.flood_light.mqtt.publisher import FloodLightPublisher
from app.modules.flood_light.mqtt.subscriber import FloodLightMQTTSubscriber
import asyncio

logger = logging.getLogger(__name__)


class FloodLightMQTTService:
    """
    Orchestrates the Flood Light MQTT integration.

    Lifecycle (via app startup/shutdown):
      await service.start()
      await service.stop()

    Command publishing:
      await service.publish_light_command(site_id, gw_id, light_id, payload)
      await service.publish_group_command(site_id, gw_id, group_id, payload)
      await service.publish_reporting_config(site_id, gw_id, payload)
    """

    def __init__(self, config: Optional[FloodLightMQTTConfig] = None) -> None:
        self.config = config or FloodLightMQTTConfig()
        self.subscriber = FloodLightMQTTSubscriber(
            config=self.config,
            on_light_state=self._on_light_state,
            on_gateway_status=self._on_gateway_status,
            on_ack=self._on_ack,
            on_group_state=self._on_group_state,
        )
        self.publisher = FloodLightPublisher(self.config)

    # ── Lifecycle ─────────────────────────────────────────────────────────────

    # async def start(self) -> None:
    #     logger.info("Starting FloodLight MQTT Service...")
    #     await self.subscriber.start()

    # async def start(self) -> None:
    #     """Start the subscriber background task."""

    #     if self._running:
    #         logger.warning(
    #             "FloodLightMQTTSubscriber already running"
    #         )
    #         return

    #     if not self.config.enabled:
    #         logger.info(
    #             "FL MQTT disabled in config — "
    #             "not starting subscriber"
    #         )
    #         return

    #     self._running = True

    #     self._task = asyncio.create_task(
    #         self._run_loop(),
    #         name="flood_light_mqtt_subscriber",
    #     )

    #     logger.info(
    #         "FL MQTT subscriber started"
    #     )

    # # async def stop(self) -> None:
    # #     logger.info("Stopping FloodLight MQTT Service...")
    # #     await self.subscriber.stop()

    # async def stop(self) -> None:
    #     """Cancel the background task and wait for clean shutdown."""

    #     if not self._running and (
    #         self._task is None or self._task.done()
    #     ):
    #         return

    #     logger.info(
    #         "Stopping FL MQTT subscriber..."
    #     )

    #     self._running = False

    #     task = self._task
    #     self._task = None

    #     if task is not None and not task.done():

    #         task.cancel()

    #         try:
    #             await task

    #         except asyncio.CancelledError:
    #             pass

    #         except Exception:
    #             logger.exception(
    #                 "Unexpected error while stopping "
    #                 "FL MQTT subscriber"
    #             )

    #     logger.info(
    #         "FL MQTT subscriber stopped"
    #     )


    async def start(self) -> None:
        logger.info("Starting FloodLight MQTT Service...")

        try:
            await self.subscriber.start()

        except asyncio.CancelledError:
            raise

        except Exception:
            logger.exception(
                "FloodLight MQTT service failed to start"
            )

    async def stop(self) -> None:
        logger.info("Stopping FloodLight MQTT Service...")

        try:
            await self.subscriber.stop()

        except asyncio.CancelledError:
            raise

        except Exception:
            logger.exception(
                "Error while stopping FloodLight MQTT service"
            )

    def get_status(self) -> Dict[str, Any]:
        return {
            "enabled": self.config.enabled,
            "broker_host": self.config.broker_host,
            "broker_port": self.config.broker_port,
            "base_topic": self.config.base_topic,
            "client_id": self.config.client_id,
            "is_connected": self.subscriber.client.is_connected,
            "is_running": self.subscriber.is_running,
        }

    # ── Incoming message handlers ─────────────────────────────────────────────

    async def _on_light_state(
        self,
        site_id: str,
        gateway_id: str,
        parsed: ParsedLightState,
    ) -> None:
        """Handle incoming light telemetry: update DB + broadcast."""
        from app.modules.flood_light.services.light_service import LightService
        from app.modules.flood_light.websocket import broadcaster

        if parsed.light_id is None:
            logger.warning(
                "FL MQTT light_state missing light_id site=%s gw=%s", site_id, gateway_id
            )
            return

        async with AsyncSessionLocal() as session:
            try:
                svc = LightService(session)
                light = await svc.upsert_from_telemetry(
                    site_id=site_id,
                    gateway_id_str=gateway_id,
                    parsed=parsed,
                )
                if light is None:
                    return

                # Raise fault alert if fault flag just became True
                if parsed.fault:
                    from app.services.alert_service import create_module_alert
                    await create_module_alert(
                        db=session,
                        alert_name=f"Flood Light Fault: {parsed.light_id}",
                        alert_type="FLOODLIGHT_FAULT",
                        severity="HIGH",
                        description=(
                            f"Light {parsed.light_id} on gateway {gateway_id} "
                            f"(site {site_id}) reported a fault condition."
                        ),
                        other={
                            "site_id": site_id,
                            "gateway_id": gateway_id,
                            "light_id": parsed.light_id,
                        },
                        module_id="LIGHT",
                    )

                # Broadcast real-time update
                await broadcaster.broadcast(
                    "flood_light.light_state",
                    {
                        "site_id": site_id,
                        "gateway_id": gateway_id,
                        "light_id": parsed.light_id,
                        "power": parsed.power,
                        "brightness_pct": parsed.brightness_pct,
                        "fencing_enabled": parsed.fencing_enabled,
                        "fencing_triggered": parsed.fencing_triggered,
                        "motion_detected": parsed.motion_detected,
                        "occupancy": parsed.occupancy,
                        "fault": parsed.fault,
                    },
                )

                # Raise motion alert if motion detected
                if parsed.motion_detected:
                    from app.services.alert_service import create_module_alert
                    await create_module_alert(
                        db=session,
                        alert_name=f"Flood Light Motion: {parsed.light_id}",
                        alert_type="FLOODLIGHT_MOTION",
                        severity="MEDIUM",
                        description=(
                            f"Motion detected by light {parsed.light_id} "
                            f"on gateway {gateway_id} (site {site_id})."
                        ),
                        other={
                            "site_id": site_id,
                            "gateway_id": gateway_id,
                            "light_id": parsed.light_id,
                        },
                        module_id="LIGHT",
                    )

            except Exception as exc:
                logger.error(
                    "FL MQTT light_state handler error site=%s gw=%s light=%s: %s",
                    site_id,
                    gateway_id,
                    parsed.light_id,
                    exc,
                    exc_info=True,
                )

    async def _on_gateway_status(
        self,
        site_id: str,
        gateway_id: str,
        parsed: ParsedGatewayStatus,
    ) -> None:
        """Handle gateway heartbeat: update status + broadcast."""
        from app.modules.flood_light.services.gateway_service import GatewayService
        from app.modules.flood_light.websocket import broadcaster

        async with AsyncSessionLocal() as session:
            try:
                svc = GatewayService(session)
                gw = await svc.upsert_from_mqtt_status(
                    site_id=site_id,
                    gateway_id_str=gateway_id,
                    parsed=parsed,
                )
                if gw is None:
                    return

                await broadcaster.broadcast(
                    "flood_light.gateway_status",
                    {
                        "site_id": site_id,
                        "gateway_id": gateway_id,
                        "status": parsed.status,
                        "uptime_s": parsed.uptime_s,
                        "num_lights": parsed.num_lights,
                        "num_groups": parsed.num_groups,
                    },
                )

            except Exception as exc:
                logger.error(
                    "FL MQTT gateway_status handler error site=%s gw=%s: %s",
                    site_id,
                    gateway_id,
                    exc,
                    exc_info=True,
                )

    async def _on_ack(
        self,
        site_id: str,
        gateway_id: str,
        parsed: ParsedAck,
    ) -> None:
        """Handle command acknowledgement: update command status + broadcast."""
        from app.modules.flood_light.services.command_service import CommandService
        from app.modules.flood_light.websocket import broadcaster

        if not parsed.request_id:
            logger.warning(
                "FL MQTT ack missing request_id site=%s gw=%s", site_id, gateway_id
            )
            return

        async with AsyncSessionLocal() as session:
            try:
                svc = CommandService(session)
                await svc.handle_ack(parsed)

                await broadcaster.broadcast(
                    "flood_light.command_ack",
                    {
                        "request_id": parsed.request_id,
                        "status": parsed.status,
                        "site_id": site_id,
                        "gateway_id": gateway_id,
                    },
                )

            except Exception as exc:
                logger.error(
                    "FL MQTT ack handler error request_id=%s: %s",
                    parsed.request_id,
                    exc,
                    exc_info=True,
                )

    async def _on_group_state(
        self,
        site_id: str,
        gateway_id: str,
        group_id: str,
        parsed: ParsedGroupState,
    ) -> None:
        """Handle group state update: update provisioning + broadcast."""
        from app.modules.flood_light.services.group_service import GroupService
        from app.modules.flood_light.websocket import broadcaster
        from app.services.alert_service import create_module_alert

        async with AsyncSessionLocal() as session:
            try:
                svc = GroupService(session)
                group = await svc.update_from_state(
                    site_id=site_id,
                    gateway_id_str=gateway_id,
                    group_id_str=group_id,
                    parsed=parsed,
                )
                if group is None:
                    return

                # Alert on provisioning failure
                if parsed.provisioning_status in ("failed", "partial"):
                    severity = "HIGH" if parsed.provisioning_status == "failed" else "MEDIUM"
                    await create_module_alert(
                        db=session,
                        alert_name=f"Group Provisioning {parsed.provisioning_status.upper()}: {group_id}",
                        alert_type=f"GROUP_PROVISIONING_{parsed.provisioning_status.upper()}",
                        severity=severity,
                        description=(
                            f"Group {group_id} provisioning {parsed.provisioning_status} "
                            f"on gateway {gateway_id} (site {site_id}). "
                            f"done={parsed.members_done}/{parsed.members_requested}"
                        ),
                        other={
                            "site_id": site_id,
                            "gateway_id": gateway_id,
                            "group_id": group_id,
                        },
                        module_id="LIGHT",
                    )

                await broadcaster.broadcast(
                    "flood_light.group_state",
                    {
                        "site_id": site_id,
                        "gateway_id": gateway_id,
                        "group_id": group_id,
                        "provisioning_status": parsed.provisioning_status,
                        "active_member_count": parsed.active_member_count,
                        "progress_pct": parsed.progress_pct,
                    },
                )

            except Exception as exc:
                logger.error(
                    "FL MQTT group_state handler error group=%s: %s",
                    group_id,
                    exc,
                    exc_info=True,
                )

    # ── Publish helpers (called by REST command handlers) ─────────────────────

    async def publish_light_command(
        self,
        site_id: str,
        gateway_id: str,
        light_id: str,
        payload: Dict[str, Any],
    ) -> None:
        """
        Publish a light command to the MQTT broker.
        Enqueues via the client's publish queue — non-blocking.
        """
        topic = self.publisher.topic_cmd_light(site_id, gateway_id, light_id)
        await self.subscriber.client.enqueue_publish(topic, payload)

    async def publish_group_command(
        self,
        site_id: str,
        gateway_id: str,
        group_id: str,
        payload: Dict[str, Any],
    ) -> None:
        """Publish a group command."""
        topic = self.publisher.topic_cmd_group(site_id, gateway_id, group_id)
        await self.subscriber.client.enqueue_publish(topic, payload)

    async def publish_reporting_config(
        self,
        site_id: str,
        gateway_id: str,
        payload: Dict[str, Any],
    ) -> None:
        """Publish a reporting configuration update."""
        topic = self.publisher.topic_cmd_reporting(site_id, gateway_id)
        await self.subscriber.client.enqueue_publish(topic, payload)

    async def publish_gateway_command(
        self,
        site_id: str,
        gateway_id: str,
        payload: Dict[str, Any],
    ) -> None:
        """Publish a gateway-level command."""
        topic = self.publisher.topic_cmd_gateway(site_id, gateway_id)
        await self.subscriber.client.enqueue_publish(topic, payload)


# ── FastAPI dependency injection ──────────────────────────────────────────────

def get_fl_mqtt_service(request: Request) -> FloodLightMQTTService:
    """
    FastAPI dependency — retrieve FloodLightMQTTService from app.state.

    Usage:
        @router.post("/lights/{light_id}/command")
        async def cmd(
            fl_mqtt: FloodLightMQTTService = Depends(get_fl_mqtt_service),
        ):
            await fl_mqtt.publish_light_command(...)
    """
    service = getattr(request.app.state, "fl_mqtt_service", None)
    if service is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Flood Light MQTT service is not initialised",
        )
    return service

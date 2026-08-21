"""
MQTT topic builder and payload publisher for the Flood Light module.

MQTT Topic Structure (from DYNASAS spec):
  Base: DYNASAS/lighting/{site_id}/{gateway_id}

  Subscribe:
    .../status                  ← Gateway heartbeat / status
    .../lights/+/state          ← Individual light telemetry (wildcard)
    .../groups/+/state          ← Group state (wildcard)
    .../ack                     ← Command acknowledgements

  Publish:
    .../cmd/gateway             ← Gateway-level commands
    .../cmd/lights/{light_id}   ← Individual light commands
    .../cmd/groups/{group_id}   ← Group commands
    .../cmd/reporting           ← Reporting configuration

All published payloads are JSON. Every command includes a unique request_id
for correlation with the MQTT ack response.
"""

from __future__ import annotations

import json
import logging
from typing import Any, Dict, Optional

import aiomqtt

from app.modules.flood_light.mqtt.config import FloodLightMQTTConfig

logger = logging.getLogger(__name__)


class FloodLightPublisher:
    """
    Builds MQTT topics and publishes command payloads.

    Requires an active ``aiomqtt.Client`` to be passed at publish time —
    the client lifecycle is managed by ``FloodLightMQTTService``.
    """

    def __init__(self, config: FloodLightMQTTConfig) -> None:
        self.config = config

    # ── Topic builders ────────────────────────────────────────────────────────

    def _base(self, site_id: str, gateway_id: str) -> str:
        return f"{self.config.base_topic}/{site_id}/{gateway_id}"

    def topic_gateway_status(self, site_id: str, gateway_id: str) -> str:
        return f"{self._base(site_id, gateway_id)}/status"

    def topic_light_state(self, site_id: str, gateway_id: str, light_id: str) -> str:
        return f"{self._base(site_id, gateway_id)}/lights/{light_id}/state"

    def topic_group_state(self, site_id: str, gateway_id: str, group_id: str) -> str:
        return f"{self._base(site_id, gateway_id)}/groups/{group_id}/state"

    def topic_ack(self, site_id: str, gateway_id: str) -> str:
        return f"{self._base(site_id, gateway_id)}/ack"

    def topic_cmd_gateway(self, site_id: str, gateway_id: str) -> str:
        return f"{self._base(site_id, gateway_id)}/cmd/gateway"

    def topic_cmd_light(self, site_id: str, gateway_id: str, light_id: str) -> str:
        return f"{self._base(site_id, gateway_id)}/cmd/lights/{light_id}"

    def topic_cmd_group(self, site_id: str, gateway_id: str, group_id: str) -> str:
        return f"{self._base(site_id, gateway_id)}/cmd/groups/{group_id}"

    def topic_cmd_reporting(self, site_id: str, gateway_id: str) -> str:
        return f"{self._base(site_id, gateway_id)}/cmd/reporting"

    # ── Wildcard subscription topics ─────────────────────────────────────────

    def wildcard_all_gateways_status(self) -> str:
        """Subscribe to status of all sites/gateways."""
        return f"{self.config.base_topic}/+/+/status"

    def wildcard_all_lights_state(self) -> str:
        return f"{self.config.base_topic}/+/+/lights/+/state"

    def wildcard_all_groups_state(self) -> str:
        return f"{self.config.base_topic}/+/+/groups/+/state"

    def wildcard_all_acks(self) -> str:
        return f"{self.config.base_topic}/+/+/ack"

    # ── Payload publishers ────────────────────────────────────────────────────

    async def publish(
        self,
        client: aiomqtt.Client,
        topic: str,
        payload: Dict[str, Any],
    ) -> None:
        """Publish a JSON payload to a topic."""
        raw = json.dumps(payload)
        try:
            await client.publish(
                topic,
                payload=raw.encode("utf-8"),
                qos=self.config.publish_qos,
            )
            logger.debug("FL MQTT publish topic=%s payload=%s", topic, raw[:200])
        except Exception as exc:
            logger.error(
                "FL MQTT publish failed topic=%s error=%s", topic, exc, exc_info=True
            )
            raise

    async def publish_light_command(
        self,
        client: aiomqtt.Client,
        site_id: str,
        gateway_id: str,
        light_id: str,
        payload: Dict[str, Any],
    ) -> None:
        """Publish an individual light command."""
        topic = self.topic_cmd_light(site_id, gateway_id, light_id)
        await self.publish(client, topic, payload)

    async def publish_group_command(
        self,
        client: aiomqtt.Client,
        site_id: str,
        gateway_id: str,
        group_id: str,
        payload: Dict[str, Any],
    ) -> None:
        """Publish a group (zone) command."""
        topic = self.topic_cmd_group(site_id, gateway_id, group_id)
        await self.publish(client, topic, payload)

    async def publish_gateway_command(
        self,
        client: aiomqtt.Client,
        site_id: str,
        gateway_id: str,
        payload: Dict[str, Any],
    ) -> None:
        """Publish a gateway-level command."""
        topic = self.topic_cmd_gateway(site_id, gateway_id)
        await self.publish(client, topic, payload)

    async def publish_reporting_config(
        self,
        client: aiomqtt.Client,
        site_id: str,
        gateway_id: str,
        payload: Dict[str, Any],
    ) -> None:
        """Publish a reporting configuration update command."""
        topic = self.topic_cmd_reporting(site_id, gateway_id)
        await self.publish(client, topic, payload)

    # ── Topic parsing (for incoming messages) ─────────────────────────────────

    def parse_incoming_topic(self, topic: str) -> Optional[Dict[str, str]]:
        """
        Parse an incoming MQTT topic and return its components.

        Returns a dict with keys:
          site_id, gateway_id, message_type, light_id (optional), group_id (optional)

        Returns None if the topic does not match the expected base.
        """
        base = self.config.base_topic
        if not topic.startswith(base + "/"):
            return None

        # Strip base prefix: site_id/gateway_id/...
        remainder = topic[len(base) + 1:]
        parts = remainder.split("/")
        if len(parts) < 3:
            return None

        site_id = parts[0]
        gateway_id = parts[1]
        rest = parts[2:]

        result: Dict[str, str] = {
            "site_id": site_id,
            "gateway_id": gateway_id,
        }

        if rest == ["status"]:
            result["message_type"] = "gateway_status"
        elif rest == ["ack"]:
            result["message_type"] = "ack"
        elif len(rest) == 3 and rest[0] == "lights" and rest[2] == "state":
            result["message_type"] = "light_state"
            result["light_id"] = rest[1]
        elif len(rest) == 3 and rest[0] == "groups" and rest[2] == "state":
            result["message_type"] = "group_state"
            result["group_id"] = rest[1]
        else:
            result["message_type"] = "unknown"
            result["raw_path"] = "/".join(rest)

        return result

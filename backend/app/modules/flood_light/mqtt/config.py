"""
Flood Light MQTT Configuration.

Reads FL_MQTT_* environment variables from backend/.env via the platform's
Settings class. Falls back to the platform's base MQTT settings if Flood Light
specific vars are not set.

Separate client ID and topic namespace keeps Flood Light MQTT traffic isolated
from the VMS MQTT client.
"""

from __future__ import annotations

from typing import Optional
from pydantic import BaseModel, Field
from app.config import settings


class FloodLightMQTTConfig(BaseModel):
    """
    Flood Light MQTT broker configuration.
    Reads from FL_MQTT_* env vars; falls back to base MQTT_* vars.
    """

    enabled: bool = Field(
        default_factory=lambda: getattr(settings, "FL_MQTT_ENABLED", settings.MQTT_ENABLED)
    )
    broker_host: str = Field(
        default_factory=lambda: getattr(settings, "FL_MQTT_BROKER_HOST", settings.MQTT_BROKER_HOST)
    )
    broker_port: int = Field(
        default_factory=lambda: getattr(settings, "FL_MQTT_BROKER_PORT", settings.MQTT_BROKER_PORT)
    )
    client_id: str = Field(
        default_factory=lambda: getattr(settings, "FL_MQTT_CLIENT_ID", "c2_flood_light_mqtt_client")
    )
    keepalive: int = Field(
        default_factory=lambda: getattr(settings, "FL_MQTT_KEEPALIVE", settings.MQTT_KEEPALIVE)
    )
    reconnect_interval: int = Field(
        default_factory=lambda: getattr(
            settings, "FL_MQTT_RECONNECT_INTERVAL", settings.MQTT_RECONNECT_INTERVAL
        )
    )
    max_reconnect_interval: int = Field(
        default_factory=lambda: getattr(
            settings, "FL_MQTT_MAX_RECONNECT_INTERVAL", settings.MQTT_MAX_RECONNECT_INTERVAL
        )
    )
    username: Optional[str] = Field(
        default_factory=lambda: getattr(settings, "FL_MQTT_USERNAME", settings.MQTT_USERNAME)
    )
    password: Optional[str] = Field(
        default_factory=lambda: getattr(settings, "FL_MQTT_PASSWORD", settings.MQTT_PASSWORD)
    )

    # Base topic prefix — topics are: {base_topic}/{site_id}/{gateway_id}/...
    base_topic: str = Field(
        default_factory=lambda: getattr(settings, "FL_MQTT_BASE_TOPIC", "DYNASAS/lighting")
    )

    # QoS level for published commands
    publish_qos: int = Field(
        default_factory=lambda: getattr(settings, "FL_MQTT_PUBLISH_QOS", 1)
    )

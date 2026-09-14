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

    Reads FL_MQTT_* env vars; falls back to base MQTT_* vars when
    the Flood Light-specific setting is None.
    """

    enabled: bool = Field(
        default_factory=lambda: (
            settings.FL_MQTT_ENABLED
            if settings.FL_MQTT_ENABLED is not None
            else settings.MQTT_ENABLED
        )
    )

    broker_host: str = Field(
        default_factory=lambda: (
            settings.FL_MQTT_BROKER_HOST
            if settings.FL_MQTT_BROKER_HOST is not None
            else settings.MQTT_BROKER_HOST
        )
    )

    broker_port: int = Field(
        default_factory=lambda: (
            settings.FL_MQTT_BROKER_PORT
            if settings.FL_MQTT_BROKER_PORT is not None
            else settings.MQTT_BROKER_PORT
        )
    )

    client_id: str = Field(
        default_factory=lambda: settings.FL_MQTT_CLIENT_ID
    )

    keepalive: int = Field(
        default_factory=lambda: (
            settings.FL_MQTT_KEEPALIVE
            if settings.FL_MQTT_KEEPALIVE is not None
            else settings.MQTT_KEEPALIVE
        )
    )

    reconnect_interval: int = Field(
        default_factory=lambda: (
            settings.FL_MQTT_RECONNECT_INTERVAL
            if settings.FL_MQTT_RECONNECT_INTERVAL is not None
            else settings.MQTT_RECONNECT_INTERVAL
        )
    )

    max_reconnect_interval: int = Field(
        default_factory=lambda: (
            settings.FL_MQTT_MAX_RECONNECT_INTERVAL
            if settings.FL_MQTT_MAX_RECONNECT_INTERVAL is not None
            else settings.MQTT_MAX_RECONNECT_INTERVAL
        )
    )

    username: Optional[str] = Field(
        default_factory=lambda: (
            settings.FL_MQTT_USERNAME
            if settings.FL_MQTT_USERNAME is not None
            else settings.MQTT_USERNAME
        )
    )

    password: Optional[str] = Field(
        default_factory=lambda: (
            settings.FL_MQTT_PASSWORD
            if settings.FL_MQTT_PASSWORD is not None
            else settings.MQTT_PASSWORD
        )
    )

    base_topic: str = Field(
        default_factory=lambda: settings.FL_MQTT_BASE_TOPIC
    )

    publish_qos: int = Field(
        default_factory=lambda: settings.FL_MQTT_PUBLISH_QOS
    )
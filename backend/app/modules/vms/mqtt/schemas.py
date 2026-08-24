"""
MQTT Schemas
============
Pydantic models for MQTT configuration and validated alert payloads.
"""

from datetime import datetime, timezone
from typing import Any, Dict, Optional
from pydantic import BaseModel, Field, ConfigDict
from app.config import settings


class MQTTConfig(BaseModel):
    """Broker configuration configuration mapped from application settings."""
    enabled: bool = Field(default_factory=lambda: settings.MQTT_ENABLED)
    broker_host: str = Field(default_factory=lambda: settings.MQTT_BROKER_HOST)
    broker_port: int = Field(default_factory=lambda: settings.MQTT_BROKER_PORT)
    topic: str = Field(default_factory=lambda: settings.MQTT_TOPIC)
    client_id: str = Field(default_factory=lambda: settings.MQTT_CLIENT_ID)
    keepalive: int = Field(default_factory=lambda: settings.MQTT_KEEPALIVE)
    reconnect_interval: int = Field(default_factory=lambda: settings.MQTT_RECONNECT_INTERVAL)
    max_reconnect_interval: int = Field(default_factory=lambda: settings.MQTT_MAX_RECONNECT_INTERVAL)
    username: Optional[str] = Field(default_factory=lambda: settings.MQTT_USERNAME)
    password: Optional[str] = Field(default_factory=lambda: settings.MQTT_PASSWORD)


class MQTTMessageMetadata(BaseModel):
    """Metadata of the physical MQTT message packet."""
    topic: str
    qos: int = 0
    retain: bool = False
    received_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class MQTTAlertPayload(BaseModel):
    """
    Validated MQTT alert schema.
    
    Preserves the complete payload in raw_payload (string) and raw_data (dict),
    while validating and exposing normalized alert attributes.
    """
    model_config = ConfigDict(extra="allow", arbitrary_types_allowed=True)

    event_id: Optional[str] = None
    camera_id: Optional[str] = None
    camera_name: Optional[str] = None
    alert_type: str = "mqtt_alert"
    severity: str = "MEDIUM"
    title: Optional[str] = None
    description: Optional[str] = None
    timestamp: Optional[str] = None

    # Phase 2 event fields
    event_name: Optional[str] = None
    task_name: Optional[str] = None
    object_type: Optional[str] = None
    zone_id: Optional[str] = None
    snapshot_url: Optional[str] = None
    playback_url: Optional[str] = None

    # Generic dynamic preservation fields
    device_ip: Optional[str] = None
    event_value: Optional[str] = None
    i2v_metadata: Dict[str, Any] = Field(default_factory=dict)
    raw_payload_data: Dict[str, Any] = Field(default_factory=dict)

    # Payload preservation
    raw_payload: str
    raw_data: Dict[str, Any] = Field(default_factory=dict)
    metadata: MQTTMessageMetadata

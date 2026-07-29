"""
VMS MQTT Integration Submodule
==============================
Standalone, independent submodule for parsing and validating real-time broker alerts.
"""

from app.modules.vms.mqtt.schemas import MQTTConfig, MQTTAlertPayload, MQTTMessageMetadata
from app.modules.vms.mqtt.client import MQTTClient
from app.modules.vms.mqtt.parser import MQTTMessageParser
from app.modules.vms.mqtt.subscriber import MQTTSubscriber
from app.modules.vms.mqtt.service import MQTTService, get_mqtt_service

__all__ = [
    "MQTTConfig",
    "MQTTAlertPayload",
    "MQTTMessageMetadata",
    "MQTTClient",
    "MQTTMessageParser",
    "MQTTSubscriber",
    "MQTTService",
    "get_mqtt_service",
]

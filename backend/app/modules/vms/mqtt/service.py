"""
MQTT Service
============
Module-level orchestrator service integrating MQTT Subscriber into application lifecycle.
"""

import logging
import uuid
from datetime import datetime
from typing import Dict, Any, Optional
from urllib.parse import urlsplit

from app.modules.vms.mqtt.schemas import MQTTConfig, MQTTAlertPayload
from app.modules.vms.mqtt.subscriber import MQTTSubscriber

logger = logging.getLogger(__name__)


class MQTTService:
    """Orchestrates starting, stopping, and checking the status of the MQTT module."""

    def __init__(self, config: Optional[MQTTConfig] = None):
        self.config = config or MQTTConfig()
        self.subscriber = MQTTSubscriber(
            config=self.config,
            on_message_callback=self.handle_mqtt_event,
        )

    async def handle_mqtt_event(self, payload: MQTTAlertPayload) -> None:
        """
        Receives validated MQTT payload, resolves camera, archives the event, and raises an alert.
        """
        import uuid
        from datetime import datetime, timezone
        from sqlalchemy import select
        from app.database import AsyncSessionLocal
        from app.models import VMSCamera
        from app.modules.vms.services.event_service import EventService
        from app.modules.vms.schemas.event import EventCreate
        from app.services.alert_service import create_module_alert

        logger.info(f"MQTT Callback: processing event {payload.event_id or 'unknown'} on topic {payload.metadata.topic}")

        async with AsyncSessionLocal() as session:
            from app.config import settings
            active_host = self.config.broker_host or settings.MQTT_BROKER_HOST or "192.168.1.19"

            def normalize_url(u: Optional[str]) -> Optional[str]:
                if not u or not isinstance(u, str):
                    return u
                u_str = u.strip()
                if not u_str:
                    return u_str
                if u_str.startswith("/"):
                    return f"http://{active_host}:8732{u_str}"
                for old_host in ("192.168.1.17", "127.0.0.1", "localhost", "0.0.0.0"):
                    if f"://{old_host}" in u_str:
                        u_str = u_str.replace(f"://{old_host}", f"://{active_host}")
                return u_str

            normalized_snapshot_url = normalize_url(payload.snapshot_url)
            normalized_playback_url = normalize_url(payload.playback_url)

            meta_dict = payload.i2v_metadata or {}
            if isinstance(meta_dict, dict):
                meta_dict = {
                    key: normalize_url(val) if isinstance(val, str) and (val.startswith("/") or "://" in val) else val
                    for key, val in meta_dict.items()
                }

            event_dict = {
                "camera_id": payload.camera_id,
                "camera_name": payload.camera_name,
                "event_id": payload.event_id,
                "provider_event_id": payload.event_id,
                "event_type": payload.event_name or payload.alert_type,
                "severity": payload.severity,
                "title": f"Camera Alert - {payload.event_name}" if payload.event_name else "Camera Alert",
                "message": payload.description,
                "timestamp": payload.timestamp,
                "snapshot_url": normalized_snapshot_url,
                "playback_url": normalized_playback_url,
                "transport": "MQTT",
                "metadata": meta_dict,
                "raw_payload": payload.raw_payload_data,
            }

            event_service = EventService(session)
            await event_service.ingest_event(
                event_data=event_dict,
                source_provider="i2v",
            )

    async def start(self) -> None:
        """Start background subscriber client."""
        logger.info("Starting MQTT integration service...")
        await self.subscriber.start()

    async def stop(self) -> None:
        """Stop background subscriber client gracefully."""
        logger.info("Stopping MQTT integration service...")
        await self.subscriber.stop()

    def get_status(self) -> Dict[str, Any]:
        """Get diagnostic status information."""
        return {
            "enabled": self.config.enabled,
            "broker_host": self.config.broker_host,
            "broker_port": self.config.broker_port,
            "topic": self.config.topic,
            "client_id": self.config.client_id,
            "is_connected": self.subscriber.client.is_connected,
            "is_running": self.subscriber.is_running,
        }


from fastapi import Request, HTTPException, status

def get_mqtt_service(request: Request) -> MQTTService:
    """Dependency injection provider for retrieving the MQTTService instance from app state."""
    service = getattr(request.app.state, "mqtt_service", None)
    if service is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="MQTT service is not running / initialized on app.state",
        )
    return service

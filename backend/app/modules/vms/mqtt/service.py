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


async def _camera_for_rules(ingested: Any) -> Optional[Dict[str, Any]]:
    """The few camera facts a rule may see, read with an explicit column list
    (never the whole row: it holds stream addresses and credentials) in its
    own short session, so it can never disturb the ingestion session.
    ``asset_id`` is what alerts store as ``asset_id``."""
    camera_id = getattr(ingested, "camera_id", None)
    if not camera_id:
        return None
    from sqlalchemy import select
    from app.database import AsyncSessionLocal
    from app.models import VMSCamera

    async with AsyncSessionLocal() as camera_session:
        row = (
            await camera_session.execute(
                select(VMSCamera.id, VMSCamera.asset_id, VMSCamera.name, VMSCamera.status, VMSCamera.lat, VMSCamera.lon).where(
                    VMSCamera.id == camera_id
                )
            )
        ).first()
    if row is None:
        return None
    return {"id": row.id, "asset_id": row.asset_id, "name": row.name, "status": row.status, "lat": row.lat, "lon": row.lon}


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
            ingested = await event_service.ingest_event(
                event_data=event_dict,
                source_provider="i2v",
            )

            # Rule engine dispatch (a "vms.event") — best-effort, must never break
            # ingestion or the alert, which are already done above. Only for a
            # camera the ingestion accepted (it returns None for an unmanaged or
            # deselected camera, where no alert exists). If ingest_event raises,
            # the exception propagates exactly as before and nothing is emitted.
            # handle_event() itself is a non-blocking no-op while
            # RULE_ENGINE_ENABLED is false; the try/except here is the required
            # second layer of protection.
            try:
                if ingested is not None:
                    from app.modules.rule_engine.config import settings as rule_engine_settings

                    if rule_engine_settings.enabled:
                        from app.modules.rule_engine.engine.dispatcher import handle_event
                        from app.modules.rule_engine.engine.normalizers import normalize_vms_event

                        camera = await _camera_for_rules(ingested)
                        await handle_event(normalize_vms_event(payload, camera))
            except Exception:
                logger.exception(
                    "vms.mqtt.rule_engine_dispatch_failed event_id=%s", payload.event_id or "unknown"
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

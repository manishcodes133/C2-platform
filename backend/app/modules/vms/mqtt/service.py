"""
MQTT Service
============
Module-level orchestrator service integrating MQTT Subscriber into application lifecycle.
"""

import logging
import uuid
from datetime import datetime
from typing import Dict, Any, Optional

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
            # 1. Resolve camera by UUID or provider identity / name
            camera_uuid = None
            lat = None
            lon = None
            camera = None

            if payload.camera_id:
                # Try raw UUID lookup first
                try:
                    resolved_uuid = uuid.UUID(payload.camera_id)
                    result = await session.execute(
                        select(VMSCamera).where(VMSCamera.id == resolved_uuid)
                    )
                    camera = result.scalar_one_or_none()
                except ValueError:
                    pass

                # Fallback to provider_camera_id or name lookup
                if not camera:
                    result = await session.execute(
                        select(VMSCamera).where(
                            (VMSCamera.provider_camera_id == payload.camera_id) |
                            (VMSCamera.name == payload.camera_id)
                        )
                    )
                    camera = result.scalar_one_or_none()

            # If still not resolved but camera_name is provided
            if not camera and payload.camera_name:
                result = await session.execute(
                    select(VMSCamera).where(VMSCamera.name == payload.camera_name)
                )
                camera = result.scalar_one_or_none()

            if camera:
                camera_uuid = camera.id
                lat = camera.lat
                lon = camera.lon

            # 2. Parse timestamp with UTC fallback
            parsed_ts = None
            if payload.timestamp:
                try:
                    parsed_ts = datetime.fromisoformat(payload.timestamp.replace("Z", "+00:00"))
                except Exception:
                    pass
            if not parsed_ts:
                parsed_ts = datetime.now(timezone.utc)

            # 3. Reconstruct preservation payload dict (Phase 2 attributes)
            event_payload_dict = {
                "event_id": payload.event_id,
                "camera_id": payload.camera_id,
                "camera_name": payload.camera_name,
                "event_name": payload.event_name,
                "task_name": payload.task_name,
                "alert_type": payload.alert_type,
                "severity": payload.severity,
                "timestamp": payload.timestamp,
                "object_type": payload.object_type,
                "zone_id": payload.zone_id,
                "snapshot_url": payload.snapshot_url,
                "playback_url": payload.playback_url,
                "raw_payload": payload.raw_payload,
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
            # Append other dynamic JSON attributes
            event_payload_dict.update({
                k: v for k, v in payload.raw_data.items()
                if k not in event_payload_dict
            })

            # Normalize severity for schema compatibility
            sev = (payload.severity or "medium").lower()
            if sev not in ("critical", "high", "medium", "low", "info"):
                sev = "medium"

            # 4. Save to camera events database
            # 4. Save to camera events database
            created_event = None
            try:
                event_create = EventCreate(
                    camera_id=camera_uuid,
                    event_type=payload.alert_type or "mqtt_alert",
                    severity=sev,
                    title=payload.title or f"MQTT Alert on {payload.metadata.topic}",
                    message=payload.description or f"MQTT Alert from camera {payload.camera_id or 'unknown'}",
                    timestamp=parsed_ts,
                    provider_event_id=payload.event_id,
                    payload=event_payload_dict,
                )

                event_service = EventService(session)
                created_event = await event_service.create_event(event_create)
                logger.info(f"VMS Camera Event saved for camera {payload.camera_id or 'unknown'}")
            except Exception as exc:
                logger.error(f"Failed to persist camera event to DB: {exc}", exc_info=True)

            # 5. Call existing AlertService to trigger system alert & websockets
            alert_data = None
            try:
                alert_data = await create_module_alert(
                    db=session,
                    alert_name=payload.title or f"MQTT Alert on {payload.metadata.topic}",
                    alert_type=(payload.alert_type or "MQTT_ALERT").upper(),
                    severity=payload.severity or "MEDIUM",
                    description=payload.description or f"MQTT VMS alert from camera {payload.camera_id or 'unknown'}",
                    latitude=lat,
                    longitude=lon,
                )
                logger.info(f"System alert successfully generated via AlertService.")
            except Exception as exc:
                logger.error(f"Failed to raise system alert via AlertService: {exc}", exc_info=True)

            # 6. Correlate alert and event into an Incident
            if created_event and alert_data:
                try:
                    from app.modules.vms.services.incident_service import IncidentService
                    incident_service = IncidentService(session)
                    await incident_service.correlate_event(
                        event_id=created_event.id,
                        alert_id=uuid.UUID(alert_data["id"]) if isinstance(alert_data.get("id"), str) else alert_data.get("id"),
                        alert_type=payload.alert_type or "mqtt_alert",
                        severity=sev.upper(),
                        title=payload.title or f"Correlated Incident: {payload.alert_type or 'VMS Alert'}",
                        description=payload.description or f"Auto-generated incident grouping alerts on topic '{payload.metadata.topic}'",
                        camera_id=camera_uuid,
                        parsed_ts=parsed_ts,
                        topic=payload.metadata.topic,
                        zone_id=payload.zone_id,
                    )
                except Exception as exc:
                    logger.error(f"Incident correlation failed: {exc}", exc_info=True)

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

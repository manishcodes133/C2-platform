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
            # 0. Duplicate Prevention / Idempotency
            if payload.event_id:
                from app.modules.vms.models import VMSCameraEvent
                result = await session.execute(
                    select(VMSCameraEvent).where(VMSCameraEvent.provider_event_id == payload.event_id)
                )
                existing_event = result.scalar_one_or_none()
                if existing_event:
                    logger.warning(f"[VMS EVENT] Duplicate event skipped\nprovider=i2v\nprovider_event_id={payload.event_id}")
                    return

            # 1. Resolve camera by UUID or provider identity / name
            camera_uuid = None
            asset_id = None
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

            camera_name = payload.camera_name or payload.camera_id or "unknown"
            provider_camera_id = payload.camera_id or "unknown"

            if camera:
                camera_uuid = camera.id
                asset_id = camera.asset_id
                camera_name = camera.name
                lat = camera.lat
                lon = camera.lon
            # else:
                # logger.warning(
                    # f"[VMS EVENT] Camera mapping failed\n"
                    # f"provider=i2v\n"
                    # f"provider_camera_id={provider_camera_id}\n"
                    # f"camera_name={camera_name}"
                # )

            # A deselected camera is intentionally hidden from the operator (Live
            # View only ever lists is_selected=True cameras) — its alerts must not
            # surface either, so drop the event here before it's persisted/broadcast.
            if camera is not None and not camera.is_selected:
                logger.info(
                    f"[VMS EVENT] Skipped — camera is deselected\n"
                    f"provider_camera_id={provider_camera_id}\n"
                    f"camera_name=\"{camera_name}\""
                )
                return

            # 2. Parse timestamp with UTC fallback
            parsed_ts = None
            if payload.timestamp:
                try:
                    parsed_ts = datetime.fromisoformat(payload.timestamp.replace("Z", "+00:00"))
                except Exception:
                    pass
            if not parsed_ts:
                parsed_ts = datetime.now(timezone.utc)

            # Normalize severity for schema compatibility
            sev = (payload.severity or "medium").lower()
            if sev not in ("critical", "high", "medium", "low", "info"):
                sev = "medium"

            # 3. Normalize event type (business and event types)
            business_alert_type = "CAMERA_ALERT"
            
            raw_event = payload.event_name or ""
            if "Crowd Detected" in raw_event or raw_event.strip().upper() == "CROWD_DETECTED":
                event_type = "CROWD_DETECTED"
            elif "Intrusion" in raw_event or raw_event.strip().upper() == "INTRUSION_DETECTED":
                event_type = "INTRUSION_DETECTED"
            elif "ANPR" in raw_event or raw_event.strip().upper() == "ANPR_DETECTED":
                event_type = "ANPR_DETECTED"
            elif "Line Crossing" in raw_event or raw_event.strip().upper() == "LINE_CROSSING":
                event_type = "LINE_CROSSING"
            elif "Motion" in raw_event or raw_event.strip().upper() == "MOTION_DETECTED":
                event_type = "MOTION_DETECTED"
            elif raw_event:
                event_type = raw_event.strip().upper().replace(" ", "_")
            else:
                event_type = "CAMERA_EVENT"

            # 4. Generate Title and Message
            if payload.event_name:
                title = f"Camera Alert - {payload.event_name}"
            else:
                title = "Camera Alert"

            msg_parts = [
                f"Camera: {camera_name}",
                f"Camera ID: {provider_camera_id}"
            ]
            if payload.event_name:
                msg_parts.append(f"Event: {payload.event_name}")
            if payload.task_name:
                msg_parts.append(f"Task: {payload.task_name}")
            msg_parts.append(f"Severity: {sev.upper()}")
            message = "\n".join(msg_parts)

            # 5. Reconstruct preservation payload dict as the generic normalized envelope
            event_payload_dict = {
                "source": "i2v",
                "topic": payload.metadata.topic,
                "camera_id": payload.camera_id or (str(camera_uuid) if camera_uuid else None),
                "camera_name": camera_name,
                "event_name": payload.event_name,
                "alert_type": payload.alert_type,
                "task_name": payload.task_name,
                "alert_time": payload.timestamp or datetime.now(timezone.utc).isoformat(),
                "severity": payload.severity,
                "device_ip": payload.device_ip,
                "zone_id": payload.zone_id,
                "message": payload.description,
                "event_value": payload.event_value,
                "metadata": payload.i2v_metadata,
                "raw_payload": payload.raw_payload_data,
                # Primary evidence image i2v always sends as a full URL. Non-ANPR
                # event types (Fire/Motion/Safety Gear, etc.) carry NO image path at
                # all inside "properties" — this is their only evidence image.
                "snapshot_url": payload.snapshot_url,
            }

            # The i2v device's "properties" block (PlateImgPath, FullImgPath, etc.)
            # carries evidence images as paths relative to the device, e.g.
            # "/CSnap/4/.../PlateImgPath/14-09-09-552.jpg" — unusable as-is in the
            # browser. Resolve them against the device host from snapshot_url
            # (the one field i2v already sends as a full URL) so the frontend can
            # load evidence thumbnails directly.
            image_base_url = None
            for candidate in (payload.snapshot_url, payload.playback_url):
                if not candidate:
                    continue
                split = urlsplit(candidate)
                if split.scheme and split.netloc:
                    image_base_url = f"{split.scheme}://{split.netloc}"
                    break

            if image_base_url and isinstance(event_payload_dict.get("metadata"), dict):
                event_payload_dict["metadata"] = {
                    key: f"{image_base_url}{val}" if isinstance(val, str) and val.startswith("/") else val
                    for key, val in event_payload_dict["metadata"].items()
                }

            # Log VMS Event normalization
            logger.info(
                f"[VMS EVENT]\n"
                f"transport=MQTT\n"
                f"provider=i2v\n"
                f"provider_camera_id={provider_camera_id}\n"
                f"camera_id={camera_uuid or 'unknown'}\n"
                f"camera_name=\"{camera_name}\"\n"
                f"alert_type={business_alert_type}\n"
                f"event_type={event_type}\n"
                f"severity={sev.upper()}"
            )

            # 6. Save to camera events database
            created_event = None
            try:
                event_create = EventCreate(
                    camera_id=camera_uuid,
                    event_type=event_type,
                    severity=sev,
                    title=title,
                    message=message,
                    timestamp=parsed_ts,
                    provider_event_id=payload.event_id,
                    payload=event_payload_dict,
                )

                event_service = EventService(session)
                created_event = await event_service.create_event(event_create)
                logger.info(f"VMS Camera Event saved for camera {provider_camera_id}")
            except Exception as exc:
                logger.error(f"Failed to persist camera event to DB: {exc}", exc_info=True)

            # 7. Call existing AlertService to trigger system alert & websockets
            alert_data = None
            try:
                other_metadata = dict(event_payload_dict)
                other_metadata.update({
                    "source": "VMS CAMERA",
                    "transport": "MQTT",
                    "provider": "i2v",
                    "provider_camera_id": provider_camera_id,
                })
                alert_data = await create_module_alert(
                    db=session,
                    alert_name=title,
                    alert_type=business_alert_type,
                    severity=sev.upper(),
                    description=message,
                    latitude=lat,
                    longitude=lon,
                    asset_id=asset_id,
                    other=other_metadata,
                )
                logger.info(f"System alert successfully generated via AlertService.")
            except Exception as exc:
                logger.error(f"Failed to raise system alert via AlertService: {exc}", exc_info=True)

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

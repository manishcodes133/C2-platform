"""
Event Service
=============
Business logic for camera events.
"""

import logging
from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from sqlalchemy import select, func, and_, or_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from ..models import VMSCameraEvent, VMSCamera
from ..schemas import EventCreate, EventResponse, EventFilter

logger = logging.getLogger(__name__)


class EventService:
    """
    Service layer for camera event management.
    
    Responsibilities:
    - Create and query events
    - Acknowledge events
    - Event statistics
    """
    
    def __init__(self, db: AsyncSession):
        self.db = db
    
    async def get_events(
        self,
        filter: Optional[EventFilter] = None,
    ) -> list[EventResponse]:
        """
        Get events with optional filtering.
        """
        query = select(VMSCameraEvent).outerjoin(
            VMSCamera, VMSCameraEvent.camera_id == VMSCamera.id
        ).options(
            selectinload(VMSCameraEvent.camera)
        )

        conditions = []

        # By default, hide events for deselected cameras from live view / active alerts.
        # Historical events remain preserved in the database.
        if filter and filter.include_deselected:
            pass
        else:
            conditions.append(
                or_(VMSCameraEvent.camera_id.is_(None), VMSCamera.is_selected.is_(True))
            )

        if filter:
            if filter.camera_id:
                conditions.append(VMSCameraEvent.camera_id == filter.camera_id)
            if filter.vms_config_id:
                conditions.append(
                    or_(
                        VMSCameraEvent.vms_config_id == filter.vms_config_id,
                        VMSCamera.vms_config_id == filter.vms_config_id,
                    )
                )
            if filter.source_provider:
                conditions.append(
                    or_(
                        VMSCameraEvent.source_provider == filter.source_provider.lower(),
                        func.lower(VMSCamera.provider) == filter.source_provider.lower(),
                    )
                )
            if filter.event_type:
                conditions.append(VMSCameraEvent.event_type == filter.event_type)
            if filter.severity:
                conditions.append(VMSCameraEvent.severity == filter.severity.lower())
            if filter.acknowledged is not None:
                conditions.append(VMSCameraEvent.acknowledged == filter.acknowledged)
            if filter.since:
                conditions.append(VMSCameraEvent.timestamp >= filter.since)
            if filter.until:
                conditions.append(VMSCameraEvent.timestamp <= filter.until)
        
        if conditions:
            query = query.where(and_(*conditions))
        
        query = query.order_by(VMSCameraEvent.timestamp.desc())
        
        if filter:
            query = query.limit(filter.limit).offset(filter.offset)
        else:
            query = query.limit(50)
        
        result = await self.db.execute(query)
        events = result.scalars().all()
        
        return [self._to_response(e) for e in events]
    
    async def get_event(self, event_id: UUID) -> Optional[EventResponse]:
        """Get a single event by ID."""
        result = await self.db.execute(
            select(VMSCameraEvent)
            .options(selectinload(VMSCameraEvent.camera))
            .where(VMSCameraEvent.id == event_id)
        )
        event = result.scalar_one_or_none()
        return self._to_response(event) if event else None

    async def ingest_event(
        self,
        event_data: dict | EventCreate,
        source_provider: Optional[str] = None,
        config_id: Optional[UUID] = None,
    ) -> Optional[EventResponse]:
        """
        Unified ingestion pipeline for camera events from i2V, Milestone, or other VMS.

        Guarantees:
        1. Camera association with correct C2 UUID, asset_id, and vms_config_id.
        2. Rejects events for unmanaged or deselected cameras.
        3. Deduplicates events using provider_event_id + (source_provider/vms_config_id).
        4. Normalizes payload into standard envelope across all providers.
        5. Persists to vms_camera_events, creates central Alert, and broadcasts to WebSocket.
        """
        if isinstance(event_data, EventCreate):
            event_dict = event_data.model_dump()
        else:
            event_dict = dict(event_data)

        raw_cam_id = str(
            event_dict.get("camera_id")
            or event_dict.get("cameraId")
            or event_dict.get("provider_camera_id")
            or ""
        ).strip()
        cleaned_cam_id = raw_cam_id.replace("cameras/", "").replace("{", "").replace("}", "").strip()
        raw_cam_name = str(event_dict.get("camera_name") or event_dict.get("sourceName") or "").strip()

        # 1. Resolve camera in database
        camera: Optional[VMSCamera] = None

        if raw_cam_id:
            try:
                cam_uuid = UUID(cleaned_cam_id)
                res = await self.db.execute(select(VMSCamera).where(VMSCamera.id == cam_uuid))
                camera = res.scalar_one_or_none()
            except (ValueError, TypeError):
                pass

            if not camera and config_id:
                res = await self.db.execute(
                    select(VMSCamera).where(
                        VMSCamera.vms_config_id == config_id,
                        or_(
                            VMSCamera.provider_camera_id == raw_cam_id,
                            func.lower(VMSCamera.provider_camera_id) == cleaned_cam_id.lower(),
                            func.lower(VMSCamera.name) == raw_cam_name.lower() if raw_cam_name else False,
                        ),
                    )
                )
                camera = res.scalars().first()

            if not camera and source_provider:
                res = await self.db.execute(
                    select(VMSCamera).where(
                        func.lower(VMSCamera.provider) == source_provider.lower(),
                        or_(
                            VMSCamera.provider_camera_id == raw_cam_id,
                            func.lower(VMSCamera.provider_camera_id) == cleaned_cam_id.lower(),
                            func.lower(VMSCamera.name) == raw_cam_name.lower() if raw_cam_name else False,
                        ),
                    )
                )
                camera = res.scalars().first()

            if not camera:
                res = await self.db.execute(
                    select(VMSCamera).where(
                        or_(
                            VMSCamera.provider_camera_id == raw_cam_id,
                            func.lower(VMSCamera.provider_camera_id) == cleaned_cam_id.lower(),
                            func.lower(VMSCamera.name) == raw_cam_id.lower(),
                            func.lower(VMSCamera.name) == raw_cam_name.lower() if raw_cam_name else False,
                        )
                    )
                )
                camera = res.scalars().first()

        if not camera and raw_cam_name:
            res = await self.db.execute(
                select(VMSCamera).where(func.lower(VMSCamera.name) == raw_cam_name.lower())
            )
            camera = res.scalars().first()

        # 2. Strict C2 Selection Check: Only accept alerts for currently selected cameras
        if camera is None or not camera.is_selected:
            logger.info(
                "[ALERT INGESTION] Dropping alert — camera not managed or deselected: "
                "camera_id=%s, camera_name=%s, source=%s",
                raw_cam_id,
                raw_cam_name,
                source_provider,
            )
            return None

        effective_source = (source_provider or camera.provider or "vms").lower()
        effective_config_id = config_id or camera.vms_config_id
        prov_cam_id = camera.provider_camera_id or raw_cam_id

        # 3. Deduplication Check
        provider_event_id = str(
            event_dict.get("provider_event_id")
            or event_dict.get("id")
            or event_dict.get("event_id")
            or ""
        ).strip() or None

        if provider_event_id:
            dedup_q = select(VMSCameraEvent).where(
                VMSCameraEvent.provider_event_id == provider_event_id,
            )
            if effective_config_id:
                dedup_q = dedup_q.where(
                    or_(
                        VMSCameraEvent.vms_config_id == effective_config_id,
                        VMSCameraEvent.camera_id == camera.id,
                        VMSCameraEvent.vms_config_id.is_(None),
                    )
                )
            if effective_source:
                dedup_q = dedup_q.where(
                    or_(
                        func.lower(VMSCameraEvent.source_provider) == effective_source.lower(),
                        VMSCameraEvent.source_provider.is_(None),
                    )
                )
            existing_res = await self.db.execute(dedup_q)
            existing_event = existing_res.scalars().first()
            if existing_event:
                logger.debug(
                    "[ALERT INGESTION] Duplicate alert ignored: provider_event_id=%s, source=%s",
                    provider_event_id,
                    effective_source,
                )
                return self._to_response(existing_event)

        # 4. Normalization
        # Parse timestamp
        raw_ts = event_dict.get("timestamp") or event_dict.get("time") or event_dict.get("alert_time")
        if isinstance(raw_ts, datetime):
            parsed_ts = raw_ts
        elif raw_ts:
            try:
                parsed_ts = datetime.fromisoformat(str(raw_ts).replace("Z", "+00:00"))
            except Exception:
                parsed_ts = datetime.now(timezone.utc)
        else:
            parsed_ts = datetime.now(timezone.utc)

        # Normalize severity
        raw_sev = str(event_dict.get("severity") or "medium").lower()
        if "crit" in raw_sev:
            sev_lower = "critical"
            sev_upper = "CRITICAL"
        elif "high" in raw_sev:
            sev_lower = "high"
            sev_upper = "HIGH"
        elif "low" in raw_sev:
            sev_lower = "low"
            sev_upper = "LOW"
        elif "info" in raw_sev:
            sev_lower = "info"
            sev_upper = "INFO"
        else:
            sev_lower = "medium"
            sev_upper = "MEDIUM"

        # Normalize event type
        raw_type = str(
            event_dict.get("event_type")
            or event_dict.get("event_name")
            or event_dict.get("type")
            or event_dict.get("title")
            or event_dict.get("name")
            or event_dict.get("message")
            or "CAMERA_EVENT"
        ).strip()

        upper_type = raw_type.upper()
        if "CROWD" in upper_type:
            event_type = "CROWD_DETECTED"
        elif "INTRUSION" in upper_type:
            event_type = "INTRUSION_DETECTED"
        elif "ANPR" in upper_type or "PLATE" in upper_type or "LPR" in upper_type:
            event_type = "ANPR_DETECTED"
        elif "LINE" in upper_type or "CROSS" in upper_type:
            event_type = "LINE_CROSSING"
        elif "MOTION" in upper_type:
            event_type = "MOTION_DETECTED"
        elif "OFFLINE" in upper_type:
            event_type = "CAMERA_OFFLINE"
        elif "ONLINE" in upper_type:
            event_type = "CAMERA_ONLINE"
        elif "FIRE" in upper_type or "SMOKE" in upper_type:
            event_type = "FIRE_DETECTED"
        elif "TAMPER" in upper_type:
            event_type = "CAMERA_TAMPERING"
        elif raw_type:
            event_type = upper_type.replace(" ", "_").replace("-", "_")
        else:
            event_type = "CAMERA_EVENT"

        # Resolve runtime severity dynamically from Admin Alert Management configuration
        from app.services.alert_management_service import resolve_alert_severity
        resolved_sev = await resolve_alert_severity(
            db=self.db,
            module_id="CAMERA",
            alert_type=event_type,
            fallback_severity=sev_upper,
        )
        sev_upper = resolved_sev.upper()
        sev_lower = resolved_sev.lower()

        # Construct Title and Message
        title = event_dict.get("title") or f"Camera Alert - {event_type.replace('_', ' ').title()}"
        message = event_dict.get("message")
        if not message:
            msg_parts = [
                f"Camera: {camera.name}",
                f"Camera ID: {prov_cam_id}",
                f"Event: {event_type}",
                f"Severity: {sev_upper}",
            ]
            if camera.location:
                msg_parts.append(f"Location: {camera.location}")
            message = "\n".join(msg_parts)

        # Construct generic normalized envelope
        payload_envelope = {
            "source": effective_source,
            "vms_config_id": str(effective_config_id) if effective_config_id else None,
            "camera_id": str(camera.id),
            "camera_name": camera.name,
            "provider_camera_id": prov_cam_id,
            "location": camera.location,
            "event_type": event_type,
            "severity": sev_lower,
            "alert_time": parsed_ts.isoformat(),
            "snapshot_url": event_dict.get("snapshot_url"),
            "playback_url": event_dict.get("playback_url"),
            "metadata": event_dict.get("metadata") or event_dict.get("i2v_metadata") or {},
            "raw_payload": event_dict.get("raw_payload") or event_dict.get("payload") or {},
        }

        # 5. Persist to vms_camera_events
        new_event = VMSCameraEvent(
            camera_id=camera.id,
            vms_config_id=effective_config_id,
            source_provider=effective_source,
            event_type=event_type,
            severity=sev_lower,
            title=title,
            message=message,
            timestamp=parsed_ts,
            provider_event_id=provider_event_id,
            payload=payload_envelope,
        )
        self.db.add(new_event)
        await self.db.commit()
        await self.db.refresh(new_event)
        await self.db.refresh(new_event, ["camera"])

        # 6. Call central AlertService to create central Alert row & broadcast
        try:
            from app.services.alert_service import create_module_alert
            alert_meta = dict(payload_envelope)
            alert_meta.update({
                "source": "VMS CAMERA",
                "transport": event_dict.get("transport", "API"),
                "provider": effective_source,
                "provider_camera_id": prov_cam_id,
                "vms_event_id": str(new_event.id),
                "vms_config_id": str(effective_config_id) if effective_config_id else None,
            })
            await create_module_alert(
                db=self.db,
                alert_name=title,
                alert_type=event_type,
                severity=sev_upper,
                description=message,
                latitude=camera.lat,
                longitude=camera.lon,
                asset_id=camera.asset_id,
                other=alert_meta,
                module_id="CAMERA",
            )
        except Exception as exc:
            logger.error("[ALERT INGESTION] Failed to create module alert: %s", exc, exc_info=True)

        resp = self._to_response(new_event)

        # 7. Broadcast to VMS WebSocket
        try:
            await event_broadcaster.broadcast_event(resp)
        except Exception as exc:
            logger.error("[ALERT INGESTION] Failed to broadcast VMS event: %s", exc, exc_info=True)

        logger.info(
            "[ALERT INGESTION] Successfully ingested %s event for camera %s (provider=%s)",
            event_type, camera.name, effective_source,
        )
        return resp
    
    async def create_event(self, data: EventCreate) -> EventResponse:
        """Create a new event via the unified ingestion pipeline."""
        ingested = await self.ingest_event(
            event_data=data,
            source_provider=data.source_provider,
            config_id=data.vms_config_id,
        )
        if ingested:
            return ingested

        # Fallback for unlinked events
        event = VMSCameraEvent(**data.model_dump())
        self.db.add(event)
        await self.db.commit()
        await self.db.refresh(event)
        if event.camera_id:
            await self.db.refresh(event, ["camera"])
        resp = self._to_response(event)
        try:
            await event_broadcaster.broadcast_event(resp)
        except Exception as exc:
            logger.error(f"Failed to broadcast VMS event: {exc}", exc_info=True)
        return resp
    
    async def acknowledge_event(
        self, 
        event_id: UUID, 
        user_id: UUID
    ) -> Optional[EventResponse]:
        """Acknowledge an event."""
        result = await self.db.execute(
            select(VMSCameraEvent)
            .options(selectinload(VMSCameraEvent.camera))
            .where(VMSCameraEvent.id == event_id)
        )
        event = result.scalar_one_or_none()
        
        if not event:
            return None
        
        event.acknowledged = True
        event.acknowledged_by = user_id
        event.acknowledged_at = datetime.now(timezone.utc)
        
        await self.db.commit()
        await self.db.refresh(event)
        
        return self._to_response(event)
    
    async def get_unacknowledged_count(self) -> int:
        """Get count of unacknowledged events."""
        result = await self.db.execute(
            select(func.count(VMSCameraEvent.id))
            .where(VMSCameraEvent.acknowledged == False)
        )
        return result.scalar() or 0
    
    async def get_events_by_severity(self) -> dict[str, int]:
        """Get event counts grouped by severity."""
        result = await self.db.execute(
            select(
                VMSCameraEvent.severity,
                func.count(VMSCameraEvent.id)
            )
            .where(VMSCameraEvent.acknowledged == False)
            .group_by(VMSCameraEvent.severity)
        )
        
        counts = {}
        for severity, count in result.all():
            counts[severity] = count
        
        return counts
    
    async def get_recent_events(self, limit: int = 10) -> list[EventResponse]:
        """Get most recent events."""
        filter = EventFilter(limit=limit)
        return await self.get_events(filter)
    
    def _to_response(self, event: VMSCameraEvent) -> EventResponse:
        """Convert ORM model to response schema."""
        camera_name = None
        location = None
        vms_config_id = event.vms_config_id
        source_provider = event.source_provider
        
        if event.camera:
            camera_name = event.camera.name
            location = event.camera.location
            if not vms_config_id:
                vms_config_id = event.camera.vms_config_id
            if not source_provider:
                source_provider = event.camera.provider
        
        return EventResponse(
            id=event.id,
            camera_id=event.camera_id,
            vms_config_id=vms_config_id,
            source_provider=source_provider,
            event_type=event.event_type,
            severity=event.severity,
            title=event.title,
            message=event.message,
            timestamp=event.timestamp,
            acknowledged=event.acknowledged,
            acknowledged_by=event.acknowledged_by,
            acknowledged_at=event.acknowledged_at,
            provider_event_id=event.provider_event_id,
            payload=event.payload or {},
            created_at=event.created_at,
            camera_name=camera_name,
            location=location,
        )


class EventBroadcaster:
    """
    Broadcasts events to WebSocket connections.
    Singleton pattern for global access.
    """
    
    _instance = None
    
    def __new__(cls):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
            cls._instance._connections = set()
        return cls._instance
    
    @property
    def connections(self):
        return self._connections
    
    async def connect(self, websocket):
        """Add a WebSocket connection."""
        await websocket.accept()
        self._connections.add(websocket)
        logger.info(f"VMS WebSocket connected. Total: {len(self._connections)}")
    
    def disconnect(self, websocket):
        """Remove a WebSocket connection."""
        self._connections.discard(websocket)
        logger.info(f"VMS WebSocket disconnected. Total: {len(self._connections)}")
    
    async def broadcast(self, message: dict):
        """Broadcast message to all connections."""
        import json
        
        disconnected = set()
        data = json.dumps(message)
        
        for ws in self._connections:
            try:
                await ws.send_text(data)
            except Exception:
                disconnected.add(ws)
        
        self._connections -= disconnected
    
    async def broadcast_event(self, event: EventResponse):
        """Broadcast a new event to all connections."""
        await self.broadcast({
            "type": "vms.event",
            "payload": event.model_dump(mode="json"),
        })
    
    async def broadcast_status(self, camera_id: str, status: str, is_recording: bool = False):
        """Broadcast camera status update."""
        await self.broadcast({
            "type": "vms.status",
            "payload": {
                "camera_id": camera_id,
                "status": status,
                "is_recording": is_recording,
                "timestamp": datetime.now(timezone.utc).isoformat(),
            },
        })


# Global broadcaster instance
event_broadcaster = EventBroadcaster()

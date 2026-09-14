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

        # A deselected camera is hidden from the operator's Live View — its
        # events must not surface in the alerts feed either. Events with no
        # resolved camera (camera_id is NULL) are kept since selection state
        # can't be determined for them.
        conditions = [
            or_(VMSCameraEvent.camera_id.is_(None), VMSCamera.is_selected.is_(True))
        ]

        if filter:
            if filter.camera_id:
                conditions.append(VMSCameraEvent.camera_id == filter.camera_id)
            if filter.event_type:
                conditions.append(VMSCameraEvent.event_type == filter.event_type)
            if filter.severity:
                conditions.append(VMSCameraEvent.severity == filter.severity)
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
    
    async def create_event(self, data: EventCreate) -> EventResponse:
        """Create a new event."""
        event = VMSCameraEvent(**data.model_dump())
        self.db.add(event)
        await self.db.commit()
        await self.db.refresh(event)
        
        # Load camera relationship
        if event.camera_id:
            await self.db.refresh(event, ["camera"])
        
        resp = self._to_response(event)
        # Broadcast to all VMS WebSocket connections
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
        
        if event.camera:
            camera_name = event.camera.name
            location = event.camera.location
        
        return EventResponse(
            id=event.id,
            camera_id=event.camera_id,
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

"""
Incident Service
================
Business logic for incident management.
"""

import logging
from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from fastapi import HTTPException

from ..models import VMSIncident, VMSIncidentNote, VMSIncidentCamera, VMSIncidentEvent, VMSCamera
from ..schemas import (
    IncidentCreate, IncidentUpdate, IncidentResponse,
    IncidentNoteCreate, IncidentNoteResponse,
)

logger = logging.getLogger(__name__)


class IncidentService:
    """
    Service layer for incident management.
    
    Responsibilities:
    - CRUD operations on incidents
    - Status transitions
    - Notes/evidence management
    - Camera associations
    """
    
    def __init__(self, db: AsyncSession):
        self.db = db
    
    async def get_incidents(
        self,
        status: Optional[str] = None,
        severity: Optional[str] = None,
        priority: Optional[str] = None,
        camera_id: Optional[UUID] = None,
        since: Optional[datetime] = None,
        until: Optional[datetime] = None,
        incident_number: Optional[str] = None,
        assigned_to: Optional[UUID] = None,
        sort_by: str = "created_at",
        sort_dir: str = "desc",
        limit: int = 50,
        offset: int = 0,
    ) -> list[IncidentResponse]:
        """Get incidents with optional filtering, sorting, and pagination."""
        from sqlalchemy import and_
        query = select(VMSIncident).options(
            selectinload(VMSIncident.assignee),
            selectinload(VMSIncident.creator),
            selectinload(VMSIncident.cameras),
        )
        
        conditions = []
        if status:
            conditions.append(VMSIncident.status == status)
        if severity:
            conditions.append(VMSIncident.severity == severity)
        if priority:
            conditions.append(VMSIncident.priority == priority)
        if incident_number:
            conditions.append(VMSIncident.incident_number == incident_number)
        if assigned_to:
            conditions.append(VMSIncident.assigned_to == assigned_to)
        if since:
            conditions.append(VMSIncident.created_at >= since)
        if until:
            conditions.append(VMSIncident.created_at <= until)
            
        if camera_id:
            query = query.join(VMSIncident.cameras).where(VMSCamera.id == camera_id)
            
        if conditions:
            query = query.where(and_(*conditions))
            
        # Sorting
        sort_col = getattr(VMSIncident, sort_by, None)
        if sort_col is None:
            sort_col = VMSIncident.created_at
            
        if sort_dir.lower() == "asc":
            query = query.order_by(sort_col.asc())
        else:
            query = query.order_by(sort_col.desc())
            
        query = query.limit(limit).offset(offset)
        
        result = await self.db.execute(query)
        incidents = result.scalars().all()
        
        return [self._to_response(i) for i in incidents]
    
    async def get_incident(self, incident_id: UUID) -> Optional[IncidentResponse]:
        """Get a single incident by ID."""
        result = await self.db.execute(
            select(VMSIncident)
            .options(
                selectinload(VMSIncident.assignee),
                selectinload(VMSIncident.creator),
                selectinload(VMSIncident.cameras),
                selectinload(VMSIncident.notes).selectinload(VMSIncidentNote.author),
            )
            .where(VMSIncident.id == incident_id)
        )
        incident = result.scalar_one_or_none()
        return self._to_response(incident) if incident else None
    
    async def create_incident(
        self, 
        data: IncidentCreate,
        created_by: Optional[UUID] = None,
    ) -> IncidentResponse:
        """Create a new incident."""
        import random
        incident_num = f"INC-{datetime.now().strftime('%Y%m%d%H%M%S')}-{random.randint(1000, 9999)}"
        # Create incident
        incident = VMSIncident(
            title=data.title,
            description=data.description,
            severity=data.severity,
            incident_type=data.incident_type,
            priority=data.priority,
            location=data.location,
            assigned_to=data.assigned_to,
            created_by=created_by,
            extra_data=data.metadata,
            incident_number=incident_num,
            occurrence_count=1,
            first_event_time=datetime.now(timezone.utc),
            latest_event_time=datetime.now(timezone.utc),
            last_updated=datetime.now(timezone.utc),
        )
        self.db.add(incident)
        await self.db.flush()  # Get the ID
        
        # Link cameras
        for camera_id in data.camera_ids:
            link = VMSIncidentCamera(
                incident_id=incident.id,
                camera_id=camera_id,
            )
            self.db.add(link)

        # Link events
        for event_id in data.event_ids:
            link = VMSIncidentEvent(
                incident_id=incident.id,
                event_id=event_id,
            )
            self.db.add(link)

        # Update extra_data with event and alert IDs
        extra = dict(data.metadata)
        extra["event_ids"] = [str(eid) for eid in data.event_ids]
        extra["alert_ids"] = [str(eid) for eid in data.event_ids]
        incident.extra_data = extra
        
        await self.db.commit()
        await self.db.refresh(incident)
        
        # Load relationships
        await self.db.refresh(incident, ["assignee", "creator", "cameras"])
        
        resp = self._to_response(incident)

        # WebSocket broadcast
        from app.core.websocket_manager import manager
        try:
            await manager.broadcast({
                "event": "incident_created",
                "incident": resp.model_dump()
            })
        except Exception as exc:
            logger.warning(f"Failed to broadcast websocket event: {exc}")
            
        return resp
    
    async def update_incident(
        self, 
        incident_id: UUID, 
        data: IncidentUpdate,
        user_id: Optional[UUID] = None,
    ) -> Optional[IncidentResponse]:
        """Update an incident with validation and state transitions."""
        result = await self.db.execute(
            select(VMSIncident).where(VMSIncident.id == incident_id)
        )
        incident = result.scalar_one_or_none()
        
        if not incident:
            return None
        
        update_data = data.model_dump(exclude_unset=True)
        
        # Check transition validation if status is changing
        if "status" in update_data:
            new_status = update_data["status"]
            if new_status != incident.status:
                # Validation rules:
                # Resolve
                if new_status == "resolved":
                    # Cannot resolve from closed
                    if incident.status == "closed":
                        raise HTTPException(status_code=400, detail="Closed incidents cannot be resolved directly. Reopen first.")
                    incident.resolved_at = datetime.now(timezone.utc)
                    if user_id:
                        incident.extra_data["resolved_by"] = str(user_id)
                # Close
                elif new_status == "closed":
                    incident.closed_at = datetime.now(timezone.utc)
                    if user_id:
                        incident.extra_data["closed_by"] = str(user_id)
                # Reopen
                elif new_status == "open":
                    if incident.status not in ("resolved", "closed"):
                        raise HTTPException(status_code=400, detail="Only resolved or closed incidents can be reopened")
                    incident.resolved_at = None
                    incident.closed_at = None
                    if user_id:
                        incident.extra_data["reopened_by"] = str(user_id)
                        incident.extra_data["reopened_at"] = datetime.now(timezone.utc).isoformat()
                # Acknowledge (investigating)
                elif new_status == "investigating":
                    if incident.status != "open":
                        raise HTTPException(status_code=400, detail="Incident is already acknowledged or processed")
                    if user_id:
                        incident.extra_data["acknowledged_by"] = str(user_id)
                        incident.extra_data["acknowledged_at"] = datetime.now(timezone.utc).isoformat()
                        
                from sqlalchemy.orm.attributes import flag_modified
                flag_modified(incident, "extra_data")

        # Handle acknowledged flag if passed explicitly
        if "acknowledged" in update_data:
            ack_flag = update_data.pop("acknowledged")
            if ack_flag and incident.status == "open":
                update_data["status"] = "investigating"
                incident.status = "investigating"
                if user_id:
                    incident.extra_data["acknowledged_by"] = str(user_id)
                    incident.extra_data["acknowledged_at"] = datetime.now(timezone.utc).isoformat()
                    from sqlalchemy.orm.attributes import flag_modified
                    flag_modified(incident, "extra_data")

        # Handle notes separately
        if "notes" in update_data:
            notes_content = update_data.pop("notes")
            if notes_content:
                # Add note to DB
                note = VMSIncidentNote(
                    incident_id=incident.id,
                    content=notes_content,
                    created_by=user_id,
                )
                self.db.add(note)
        
        # Handle camera_ids separately
        if "camera_ids" in update_data:
            camera_ids = update_data.pop("camera_ids")
            # Remove existing links
            from ..models import VMSIncidentCamera
            # For simplicity:
            for camera_id in camera_ids:
                link = VMSIncidentCamera(
                    incident_id=incident_id,
                    camera_id=camera_id,
                )
                self.db.merge(link)
        
        # Update other fields
        for field, value in update_data.items():
            setattr(incident, field, value)
        
        incident.updated_at = datetime.now(timezone.utc)
        incident.last_updated = datetime.now(timezone.utc)
        await self.db.commit()
        await self.db.refresh(incident)
        
        # Reload with relationships
        await self.db.refresh(incident, ["assignee", "creator", "cameras"])
        
        resp = self._to_response(incident)

        # Broadcast WebSocket event based on status change
        event_name = "incident_updated"
        if "status" in update_data:
            ns = update_data["status"]
            if ns == "investigating":
                event_name = "incident_acknowledged"
            elif ns == "resolved":
                event_name = "incident_resolved"
            elif ns == "closed":
                event_name = "incident_closed"
            elif ns == "open":
                event_name = "incident_reopened"
                
        from app.core.websocket_manager import manager
        try:
            await manager.broadcast({
                "event": event_name,
                "incident": resp.model_dump()
            })
        except Exception as exc:
            logger.warning(f"Failed to broadcast websocket event: {exc}")
            
        return resp
    
    async def add_note(
        self,
        incident_id: UUID,
        data: IncidentNoteCreate,
        created_by: Optional[UUID] = None,
    ) -> Optional[IncidentNoteResponse]:
        """Add a note to an incident."""
        # Verify incident exists
        result = await self.db.execute(
            select(VMSIncident).where(VMSIncident.id == incident_id)
        )
        if not result.scalar_one_or_none():
            return None
        
        note = VMSIncidentNote(
            incident_id=incident_id,
            content=data.content,
            attachments=data.attachments,
            created_by=created_by,
        )
        self.db.add(note)
        await self.db.commit()
        await self.db.refresh(note)
        
        if created_by:
            await self.db.refresh(note, ["author"])
        
        return self._note_to_response(note)
    
    async def get_notes(self, incident_id: UUID) -> list[IncidentNoteResponse]:
        """Get all notes for an incident."""
        result = await self.db.execute(
            select(VMSIncidentNote)
            .options(selectinload(VMSIncidentNote.author))
            .where(VMSIncidentNote.incident_id == incident_id)
            .order_by(VMSIncidentNote.created_at.desc())
        )
        notes = result.scalars().all()
        return [self._note_to_response(n) for n in notes]
    
    async def get_active_count(self) -> int:
        """Get count of active (non-resolved, non-closed) incidents."""
        result = await self.db.execute(
            select(func.count(VMSIncident.id))
            .where(VMSIncident.status.notin_(["resolved", "closed"]))
        )
        return result.scalar() or 0
    
    def _to_response(self, incident: VMSIncident) -> IncidentResponse:
        """Convert ORM model to response schema."""
        assigned_to_name = None
        created_by_name = None
        
        if incident.assignee:
            assigned_to_name = incident.assignee.username
        if incident.creator:
            created_by_name = incident.creator.username
        
        camera_ids = [c.id for c in incident.cameras] if incident.cameras else []
        # Legacy rows created before correlation columns were fully enforced may
        # still carry NULL. Persisted constraints are handled via Alembic, and
        # this guard prevents response serialization from failing on drift.
        occurrence_count = incident.occurrence_count if incident.occurrence_count is not None else 1
        
        # Extract event IDs safely from extra_data to avoid greenlet lazy load issues
        event_ids_str = incident.extra_data.get("event_ids", []) if incident.extra_data else []
        event_ids = []
        import uuid
        for eid in event_ids_str:
            try:
                event_ids.append(uuid.UUID(eid))
            except (ValueError, TypeError):
                pass

        return IncidentResponse(
            id=incident.id,
            title=incident.title,
            description=incident.description,
            severity=incident.severity,
            incident_type=incident.incident_type,
            status=incident.status,
            priority=incident.priority,
            location=incident.location,
            assigned_to=incident.assigned_to,
            assigned_to_name=assigned_to_name,
            created_by=incident.created_by,
            created_by_name=created_by_name,
            camera_ids=camera_ids,
            event_ids=event_ids,
            metadata=incident.extra_data or {},
            incident_number=getattr(incident, "incident_number", None),
            occurrence_count=occurrence_count,
            first_event_time=getattr(incident, "first_event_time", None),
            latest_event_time=getattr(incident, "latest_event_time", None),
            last_updated=getattr(incident, "last_updated", None),
            created_at=incident.created_at,
            updated_at=incident.updated_at,
            resolved_at=incident.resolved_at,
            closed_at=incident.closed_at,
        )
    
    def _note_to_response(self, note: VMSIncidentNote) -> IncidentNoteResponse:
        """Convert note ORM model to response schema."""
        created_by_name = None
        if note.author:
            created_by_name = note.author.username
        
        return IncidentNoteResponse(
            id=note.id,
            incident_id=note.incident_id,
            content=note.content,
            created_by=note.created_by,
            created_by_name=created_by_name,
            attachments=note.attachments or [],
            created_at=note.created_at,
        )

    async def correlate_event(
        self,
        event_id: UUID,
        alert_id: UUID,
        alert_type: str,
        severity: str,
        title: str,
        description: str,
        camera_id: Optional[UUID],
        parsed_ts: datetime,
        topic: str,
        zone_id: Optional[str] = None,
    ) -> None:
        """
        Groups related alerts/events into incidents based on configurable settings.
        Operational incident fields are stored in direct database columns.
        """
        import random
        from datetime import timezone, timedelta
        from sqlalchemy import select
        from app.config import settings
        from ..models import VMSIncident, VMSIncidentCamera, VMSIncidentEvent

        # 1. Load settings
        window_mins = getattr(settings, "MQTT_CORRELATION_TIME_WINDOW_MINUTES", 15)
        same_camera = getattr(settings, "MQTT_CORRELATION_SAME_CAMERA", True)
        same_alert_type = getattr(settings, "MQTT_CORRELATION_SAME_ALERT_TYPE", True)
        same_zone = getattr(settings, "MQTT_CORRELATION_SAME_ZONE", True)

        threshold_time = datetime.now(timezone.utc) - timedelta(minutes=window_mins)

        # 2. Search for active incidents (status in open, investigating)
        query = select(VMSIncident).where(VMSIncident.status.in_(["open", "investigating"]))
        
        # We can filter directly in SQL for performance:
        query = query.where(VMSIncident.latest_event_time >= threshold_time)
        
        if same_alert_type:
            query = query.where(VMSIncident.incident_type == alert_type)
            
        query = query.order_by(VMSIncident.created_at.desc())
        
        result = await self.db.execute(query)
        active_incidents = result.scalars().all()

        matched_incident = None

        for incident in active_incidents:
            # Check camera correlation
            if same_camera and camera_id:
                cam_check = await self.db.execute(
                    select(VMSIncidentCamera)
                    .where(
                        (VMSIncidentCamera.incident_id == incident.id) &
                        (VMSIncidentCamera.camera_id == camera_id)
                    )
                )
                if not cam_check.scalar_one_or_none():
                    continue

            # Check zone correlation
            if same_zone and zone_id:
                if incident.extra_data.get("zone_id") != zone_id:
                    continue

            # Match found
            matched_incident = incident
            break

        if matched_incident:
            # 3. Update existing matched incident using columns
            matched_incident.occurrence_count = (matched_incident.occurrence_count or 1) + 1
            matched_incident.latest_event_time = parsed_ts
            matched_incident.last_updated = datetime.now(timezone.utc)
            matched_incident.updated_at = datetime.now(timezone.utc)
            
            # Keep trace of associated alerts/events in extra_data metadata list
            alert_ids = matched_incident.extra_data.get("alert_ids", [])
            if str(alert_id) not in alert_ids:
                alert_ids.append(str(alert_id))
            matched_incident.extra_data["alert_ids"] = alert_ids

            event_ids = matched_incident.extra_data.get("event_ids", [])
            if str(event_id) not in event_ids:
                event_ids.append(str(event_id))
            matched_incident.extra_data["event_ids"] = event_ids

            from sqlalchemy.orm.attributes import flag_modified
            flag_modified(matched_incident, "extra_data")

            # Link event to incident via association table
            link = VMSIncidentEvent(
                incident_id=matched_incident.id,
                event_id=event_id,
            )
            self.db.add(link)
            await self.db.commit()
            logger.info(f"Incident Engine: correlated event {event_id} to existing incident {matched_incident.id} (Occurrence Count: {matched_incident.occurrence_count})")
        else:
            # 4. Create new incident
            incident_num = f"INC-{datetime.now().strftime('%Y%m%d%H%M%S')}-{random.randint(1000, 9999)}"
            
            inc_severity = severity.lower()
            if inc_severity not in ("critical", "high", "medium", "low"):
                inc_severity = "medium"

            new_incident = VMSIncident(
                title=title or f"Correlated Incident: {alert_type or 'VMS Alert'}",
                description=description or f"Auto-generated incident grouping alerts on topic '{topic}'",
                severity=inc_severity,
                incident_type=alert_type,
                status="open",
                priority="medium",
                incident_number=incident_num,
                occurrence_count=1,
                first_event_time=parsed_ts,
                latest_event_time=parsed_ts,
                last_updated=datetime.now(timezone.utc),
                extra_data={
                    "zone_id": zone_id,
                    "alert_ids": [str(alert_id)],
                    "event_ids": [str(event_id)],
                }
            )
            self.db.add(new_incident)
            await self.db.flush()  # Get new_incident.id

            # Link event to incident
            link = VMSIncidentEvent(
                incident_id=new_incident.id,
                event_id=event_id,
            )
            self.db.add(link)

            # Link camera to incident
            if camera_id:
                cam_link = VMSIncidentCamera(
                    incident_id=new_incident.id,
                    camera_id=camera_id,
                )
                self.db.add(cam_link)

            await self.db.commit()
            logger.info(f"Incident Engine: created new correlated incident {new_incident.id} (Number: {incident_num}) for event {event_id}")

    async def get_incident_detail(self, incident_id: UUID) -> Optional[dict]:
        """Get complete details for an incident, including linked camera, events, alerts, and timeline."""
        result = await self.db.execute(
            select(VMSIncident)
            .options(
                selectinload(VMSIncident.assignee),
                selectinload(VMSIncident.creator),
                selectinload(VMSIncident.cameras),
                selectinload(VMSIncident.events),
                selectinload(VMSIncident.notes).selectinload(VMSIncidentNote.author),
            )
            .where(VMSIncident.id == incident_id)
        )
        incident = result.scalar_one_or_none()
        if not incident:
            return None

        # 1. Map incident basic details
        incident_resp = self._to_response(incident)

        # 2. Get linked cameras
        cameras = []
        if incident.cameras:
            for camera in incident.cameras:
                cameras.append({
                    "id": str(camera.id),
                    "name": camera.name,
                    "provider": camera.provider,
                    "status": camera.status,
                    "location": camera.location,
                    "lat": camera.lat,
                    "lon": camera.lon,
                })

        # 3. Get linked events
        events = []
        for event in (incident.events or []):
            events.append({
                "id": str(event.id),
                "camera_id": str(event.camera_id) if event.camera_id else None,
                "event_type": event.event_type,
                "severity": event.severity,
                "title": event.title,
                "message": event.message,
                "timestamp": event.timestamp.isoformat() if event.timestamp else None,
                "provider_event_id": event.provider_event_id,
                "payload": event.payload,
            })

        # 4. Get linked alerts
        from app.models import Alert
        alert_ids = incident.extra_data.get("alert_ids", [])
        alerts = []
        if alert_ids:
            import uuid
            uuid_list = []
            for aid in alert_ids:
                try:
                    uuid_list.append(uuid.UUID(aid))
                except ValueError:
                    pass
            if uuid_list:
                alert_result = await self.db.execute(
                    select(Alert).where(Alert.id.in_(uuid_list))
                )
                db_alerts = alert_result.scalars().all()
                for alert in db_alerts:
                    alerts.append({
                        "id": str(alert.id),
                        "alert_name": alert.alert_name,
                        "alert_type": alert.alert_type,
                        "severity": alert.severity,
                        "status": alert.status,
                        "description": alert.description,
                        "confidence": alert.confidence,
                        "occurrence_count": alert.occurrence_count,
                        "created_at": alert.created_at.isoformat() if alert.created_at else None,
                    })

        # 5. Build timeline (sorted by timestamp ascending)
        timeline = []
        for event in (incident.events or []):
            timeline.append({
                "type": "event",
                "id": str(event.id),
                "title": event.title,
                "timestamp": event.timestamp.isoformat() if event.timestamp else None,
                "details": event.message,
            })
        for note in (incident.notes or []):
            timeline.append({
                "type": "note",
                "id": str(note.id),
                "title": f"Note added by {note.author.username if note.author else 'System'}",
                "timestamp": note.created_at.isoformat() if note.created_at else None,
                "details": note.content,
            })
        
        timeline.sort(key=lambda x: x["timestamp"] or "")

        return {
            "incident": incident_resp,
            "cameras": cameras,
            "events": events,
            "alerts": alerts,
            "timeline": timeline,
            "metadata": incident.extra_data or {},
        }

    async def resolve_incident(self, incident_id: UUID, user_id: UUID) -> Optional[IncidentResponse]:
        """Mark incident as resolved."""
        from ..schemas import IncidentUpdate
        return await self.update_incident(
            incident_id=incident_id,
            data=IncidentUpdate(status="resolved"),
            user_id=user_id
        )

    async def close_incident(self, incident_id: UUID, user_id: UUID) -> Optional[IncidentResponse]:
        """Mark incident as closed."""
        from ..schemas import IncidentUpdate
        return await self.update_incident(
            incident_id=incident_id,
            data=IncidentUpdate(status="closed"),
            user_id=user_id
        )

    async def reopen_incident(self, incident_id: UUID, user_id: UUID) -> Optional[IncidentResponse]:
        """Reopen a resolved or closed incident."""
        from ..schemas import IncidentUpdate
        return await self.update_incident(
            incident_id=incident_id,
            data=IncidentUpdate(status="open"),
            user_id=user_id
        )

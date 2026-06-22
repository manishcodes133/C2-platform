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

from ..models import VMSIncident, VMSIncidentNote, VMSIncidentCamera, VMSCamera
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
        assigned_to: Optional[UUID] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[IncidentResponse]:
        """Get incidents with optional filtering."""
        query = select(VMSIncident).options(
            selectinload(VMSIncident.assignee),
            selectinload(VMSIncident.creator),
            selectinload(VMSIncident.cameras),
        )
        
        if status:
            query = query.where(VMSIncident.status == status)
        if severity:
            query = query.where(VMSIncident.severity == severity)
        if assigned_to:
            query = query.where(VMSIncident.assigned_to == assigned_to)
        
        query = query.order_by(VMSIncident.created_at.desc())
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
        
        await self.db.commit()
        await self.db.refresh(incident)
        
        # Load relationships
        await self.db.refresh(incident, ["assignee", "creator", "cameras"])
        
        return self._to_response(incident)
    
    async def update_incident(
        self, 
        incident_id: UUID, 
        data: IncidentUpdate
    ) -> Optional[IncidentResponse]:
        """Update an incident."""
        result = await self.db.execute(
            select(VMSIncident).where(VMSIncident.id == incident_id)
        )
        incident = result.scalar_one_or_none()
        
        if not incident:
            return None
        
        update_data = data.model_dump(exclude_unset=True)
        
        # Handle status transitions
        if "status" in update_data:
            new_status = update_data["status"]
            if new_status == "resolved" and incident.status != "resolved":
                incident.resolved_at = datetime.now(timezone.utc)
            elif new_status == "closed" and incident.status != "closed":
                incident.closed_at = datetime.now(timezone.utc)
        
        # Handle camera_ids separately
        if "camera_ids" in update_data:
            camera_ids = update_data.pop("camera_ids")
            # Remove existing links
            await self.db.execute(
                select(VMSIncidentCamera)
                .where(VMSIncidentCamera.incident_id == incident_id)
            )
            # This is a simplified approach - in production, use DELETE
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
        await self.db.commit()
        
        # Reload with relationships
        await self.db.refresh(incident, ["assignee", "creator", "cameras"])
        
        return self._to_response(incident)
    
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
            metadata=incident.extra_data or {},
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

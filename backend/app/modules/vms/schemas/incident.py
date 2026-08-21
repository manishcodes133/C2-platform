"""
Incident Schemas
================
Pydantic models for incident management.
"""

from datetime import datetime
from typing import Optional, Any
from uuid import UUID
from pydantic import BaseModel, Field


class IncidentCreate(BaseModel):
    """Schema for creating an incident."""
    title: str = Field(..., max_length=255)
    description: Optional[str] = None
    severity: str = Field(..., pattern="^(critical|high|medium|low)$")
    incident_type: Optional[str] = None
    priority: str = Field(default="medium", pattern="^(critical|high|medium|low)$")
    location: Optional[str] = None
    assigned_to: Optional[UUID] = None
    camera_ids: list[UUID] = Field(default_factory=list)
    event_ids: list[UUID] = Field(default_factory=list)
    metadata: dict[str, Any] = Field(default_factory=dict)


class IncidentUpdate(BaseModel):
    """Schema for updating an incident."""
    title: Optional[str] = None
    description: Optional[str] = None
    severity: Optional[str] = None
    incident_type: Optional[str] = None
    status: Optional[str] = None  # open, investigating, resolved, closed
    priority: Optional[str] = None
    location: Optional[str] = None
    assigned_to: Optional[UUID] = None
    camera_ids: Optional[list[UUID]] = None
    metadata: Optional[dict[str, Any]] = None
    acknowledged: Optional[bool] = None
    notes: Optional[str] = None


class IncidentResponse(BaseModel):
    """Schema for incident response."""
    id: UUID
    title: str
    description: Optional[str] = None
    severity: str
    incident_type: Optional[str] = None
    status: str
    priority: str
    location: Optional[str] = None
    assigned_to: Optional[UUID] = None
    assigned_to_name: Optional[str] = None
    created_by: Optional[UUID] = None
    created_by_name: Optional[str] = None
    camera_ids: list[UUID] = Field(default_factory=list)
    event_ids: list[UUID] = Field(default_factory=list)
    metadata: dict[str, Any] = Field(default_factory=dict)
    
    # Correlation engine columns
    incident_number: Optional[str] = None
    occurrence_count: int = Field(default=1, ge=1)
    first_event_time: Optional[datetime] = None
    latest_event_time: Optional[datetime] = None
    last_updated: Optional[datetime] = None

    created_at: datetime
    updated_at: datetime
    resolved_at: Optional[datetime] = None
    closed_at: Optional[datetime] = None
    
    class Config:
        from_attributes = True


class IncidentNoteCreate(BaseModel):
    """Schema for creating an incident note."""
    content: str
    attachments: list[str] = Field(default_factory=list)  # URLs


class IncidentNoteResponse(BaseModel):
    """Schema for incident note response."""
    id: UUID
    incident_id: UUID
    content: str
    created_by: Optional[UUID] = None
    created_by_name: Optional[str] = None
    attachments: list[str] = Field(default_factory=list)
    created_at: datetime
    
    class Config:
        from_attributes = True


# ─── Legacy compatibility ─────────────────────────────────────────────────────

class IncidentLegacyResponse(BaseModel):
    """
    Legacy incident format for backward compatibility.
    """
    id: str
    severity: str
    camera_id: Optional[str] = None
    camera_name: Optional[str] = None
    location: Optional[str] = None
    title: str
    status: str
    assigned_to: Optional[str] = None
    created_at: str
    
    @classmethod
    def from_incident_response(cls, incident: IncidentResponse, camera_name: Optional[str] = None) -> "IncidentLegacyResponse":
        """Convert from new IncidentResponse to legacy format."""
        camera_id = str(incident.camera_ids[0]) if incident.camera_ids else None
        return cls(
            id=str(incident.id),
            severity=incident.severity.upper(),
            camera_id=camera_id,
            camera_name=camera_name,
            location=incident.location,
            title=incident.title,
            status=incident.status.upper(),
            assigned_to=incident.assigned_to_name,
            created_at=incident.created_at.isoformat(),
        )


class IncidentDetailResponse(BaseModel):
    incident: IncidentResponse
    cameras: list[dict[str, Any]] = Field(default_factory=list)
    events: list[dict[str, Any]] = Field(default_factory=list)
    alerts: list[dict[str, Any]] = Field(default_factory=list)
    timeline: list[dict[str, Any]] = Field(default_factory=list)
    metadata: dict[str, Any] = Field(default_factory=dict)

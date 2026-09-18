"""
Event Schemas
=============
Pydantic models for camera events.
"""

from datetime import datetime
from typing import Optional, Any
from uuid import UUID
from pydantic import BaseModel, Field


class EventCreate(BaseModel):
    """Schema for creating an event."""
    camera_id: Optional[UUID] = None
    vms_config_id: Optional[UUID] = None
    source_provider: Optional[str] = None
    event_type: str = Field(..., max_length=50)
    severity: str = Field(..., max_length=20)  # critical, high, medium, low, info
    title: str = Field(..., max_length=255)
    message: Optional[str] = None
    timestamp: datetime
    provider_event_id: Optional[str] = None
    payload: dict[str, Any] = Field(default_factory=dict)


class EventResponse(BaseModel):
    """Schema for event response."""
    id: UUID
    camera_id: Optional[UUID] = None
    vms_config_id: Optional[UUID] = None
    source_provider: Optional[str] = None
    event_type: str
    severity: str
    title: str
    message: Optional[str] = None
    timestamp: datetime
    acknowledged: bool = False
    acknowledged_by: Optional[UUID] = None
    acknowledged_at: Optional[datetime] = None
    provider_event_id: Optional[str] = None
    payload: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime
    
    # Denormalized camera info for convenience
    camera_name: Optional[str] = None
    location: Optional[str] = None
    
    class Config:
        from_attributes = True


class EventAcknowledge(BaseModel):
    """Schema for acknowledging an event."""
    user_id: UUID


class EventFilter(BaseModel):
    """Schema for filtering events."""
    camera_id: Optional[UUID] = None
    vms_config_id: Optional[UUID] = None
    source_provider: Optional[str] = None
    event_type: Optional[str] = None
    severity: Optional[str] = None
    acknowledged: Optional[bool] = None
    since: Optional[datetime] = None
    until: Optional[datetime] = None
    include_deselected: bool = False
    limit: int = Field(default=50, le=500)
    offset: int = Field(default=0, ge=0)


# ─── Legacy compatibility ─────────────────────────────────────────────────────

class EventLegacyResponse(BaseModel):
    """
    Legacy event format for backward compatibility with existing frontend.
    """
    id: str
    type: str
    title: str
    severity: str
    camera_id: Optional[str] = None
    camera_name: Optional[str] = None
    location: Optional[str] = None
    timestamp: str
    acknowledged: bool = False
    payload: Optional[dict[str, Any]] = None
    
    @classmethod
    def from_event_response(cls, event: EventResponse) -> "EventLegacyResponse":
        """Convert from new EventResponse to legacy format."""
        return cls(
            id=str(event.id),
            type=event.event_type,
            title=event.title,
            severity=event.severity,
            camera_id=str(event.camera_id) if event.camera_id else None,
            camera_name=event.camera_name,
            location=event.location,
            timestamp=event.timestamp.isoformat(),
            acknowledged=event.acknowledged,
            payload=event.payload,
        )

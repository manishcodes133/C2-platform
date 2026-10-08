"""
VMS Incident Models
===================
Incidents escalated from camera events for investigation and response.
"""

import uuid
from sqlalchemy import Column, String, ForeignKey, Text, TIMESTAMP, Integer, text, Index
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class VMSIncident(Base):
    """
    Security incidents escalated from camera events.
    
    Lifecycle:
    - OPEN: New incident, awaiting review
    - INVESTIGATING: Under active investigation
    - RESOLVED: Investigation complete, issue addressed
    - CLOSED: Administratively closed
    """
    __tablename__ = "vms_incidents"
    __table_args__ = (
        Index("ix_vms_incidents_status_created_at", "status", "created_at"),
        Index("ix_vms_incidents_assigned_to", "assigned_to"),
    )
    
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    
    # Incident details
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    
    # Classification
    severity = Column(String(20), nullable=False)  # critical, high, medium, low
    incident_type = Column(String(50), nullable=True)  # perimeter_breach, suspicious_activity, etc.
    
    # Status tracking
    status = Column(String(20), default="open")  # open, investigating, resolved, closed
    priority = Column(String(20), default="medium")  # critical, high, medium, low
    
    # Assignment
    assigned_to = Column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True
    )
    
    # Creator
    created_by = Column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True
    )
    
    # Location context
    location = Column(String(255), nullable=True)
    
    # Additional data
    extra_data = Column(JSONB, default=dict)
    
    # Persistent correlation columns
    incident_number = Column(String(50), nullable=True, unique=True)
    occurrence_count = Column(Integer, default=1, server_default=text("1"), nullable=False)
    first_event_time = Column(TIMESTAMP(timezone=True), nullable=True)
    latest_event_time = Column(TIMESTAMP(timezone=True), nullable=True)
    last_updated = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())

    # Timestamps
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())
    resolved_at = Column(TIMESTAMP(timezone=True), nullable=True)
    closed_at = Column(TIMESTAMP(timezone=True), nullable=True)
    
    # Relationships
    assignee = relationship("User", foreign_keys=[assigned_to])
    creator = relationship("User", foreign_keys=[created_by])
    notes = relationship("VMSIncidentNote", back_populates="incident", cascade="all, delete-orphan")
    cameras = relationship(
        "VMSCamera",
        secondary="vms_incident_cameras",
        backref="incidents"
    )
    events = relationship(
        "VMSCameraEvent",
        secondary="vms_incident_events",
        backref="incidents"
    )
    
    def __repr__(self):
        return f"<VMSIncident(id={self.id}, title={self.title}, status={self.status})>"


class VMSIncidentNote(Base):
    """
    Notes/comments on incidents for investigation tracking.
    """
    __tablename__ = "vms_incident_notes"
    
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    
    # Incident reference
    incident_id = Column(
        UUID(as_uuid=True),
        ForeignKey("vms_incidents.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    
    # Note content
    content = Column(Text, nullable=False)
    
    # Author
    created_by = Column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True
    )
    
    # Attachments (URLs to evidence files)
    attachments = Column(JSONB, default=list)
    
    # Timestamp
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    
    # Relationships
    incident = relationship("VMSIncident", back_populates="notes")
    author = relationship("User", foreign_keys=[created_by])
    
    def __repr__(self):
        return f"<VMSIncidentNote(id={self.id}, incident_id={self.incident_id})>"


class VMSIncidentCamera(Base):
    """
    Many-to-many association between incidents and related cameras.
    """
    __tablename__ = "vms_incident_cameras"
    
    incident_id = Column(
        UUID(as_uuid=True),
        ForeignKey("vms_incidents.id", ondelete="CASCADE"),
        primary_key=True
    )
    camera_id = Column(
        UUID(as_uuid=True),
        ForeignKey("vms_cameras.id", ondelete="CASCADE"),
        primary_key=True
    )
    
    # Optional: timestamp when camera was linked
    linked_at = Column(TIMESTAMP(timezone=True), server_default=func.now())


class VMSIncidentEvent(Base):
    """
    Many-to-many association between incidents and related camera events.
    """
    __tablename__ = "vms_incident_events"
    
    incident_id = Column(
        UUID(as_uuid=True),
        ForeignKey("vms_incidents.id", ondelete="CASCADE"),
        primary_key=True
    )
    event_id = Column(
        UUID(as_uuid=True),
        ForeignKey("vms_camera_events.id", ondelete="CASCADE"),
        primary_key=True
    )
    linked_at = Column(sa_TIMESTAMP(timezone=True) if 'sa_TIMESTAMP' in globals() else sa.TIMESTAMP(timezone=True) if 'sa' in globals() else TIMESTAMP(timezone=True), server_default=func.now())

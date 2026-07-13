"""PIDS state history events."""

from __future__ import annotations
import enum
import uuid

from sqlalchemy import (
    Column,
    ForeignKey,
    Index,
    String,
    TIMESTAMP,
    Enum as SQLEnum,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class PIDSEventType(str, enum.Enum):
    """Finite set of system state events."""
    ALARM_RAISED = "ALARM_RAISED"
    ALARM_CLEARED = "ALARM_CLEARED"
    TAMPER_RAISED = "TAMPER_RAISED"
    TAMPER_CLEARED = "TAMPER_CLEARED"
    DIAG_RAISED = "DIAG_RAISED"
    DIAG_CLEARED = "DIAG_CLEARED"
    COMM_LOST = "COMM_LOST"
    COMM_RESTORED = "COMM_RESTORED"
    CONTROL_ACTIVATED = "CONTROL_ACTIVATED"
    CONTROL_DEACTIVATED = "CONTROL_DEACTIVATED"
    SHUNT_ENABLED = "SHUNT_ENABLED"
    SHUNT_DISABLED = "SHUNT_DISABLED"
    FILTER_APPLIED = "FILTER_APPLIED"
    FILTER_REMOVED = "FILTER_REMOVED"


class PIDSStateEvent(Base):
    """
    Immutable append-only log of every state transition.
    Created when any Runtime State detects a bit flip.
    """
    __tablename__ = "pids_state_events"
    __table_args__ = (
        Index("ix_pids_state_events_device_id", "device_id"),
        Index("ix_pids_state_events_point_id", "point_id"),
        Index("ix_pids_state_events_event_type", "event_type"),
        Index("ix_pids_state_events_occurred_at", "occurred_at"),
        {"comment": "Immutable protocol event history."}
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    
    device_id = Column(
        UUID(as_uuid=True),
        ForeignKey("pids_devices.id", ondelete="CASCADE"),
        nullable=False,
    )
    point_id = Column(
        UUID(as_uuid=True),
        ForeignKey("pids_points.id", ondelete="CASCADE"),
        nullable=True,  # Null for device-level events (like COMM_LOST)
    )

    event_type = Column(SQLEnum(PIDSEventType), nullable=False)
    sdk_message_type = Column(String(64), nullable=True, comment="The raw NM_MT_* packet type that triggered this event.")
    snapshot = Column(JSONB, nullable=False, default=dict, comment="Exact copy of the entity state (e.g. coordinates, status) at the moment of the event.")
    
    occurred_at = Column(TIMESTAMP(timezone=True), server_default=func.now())

    device = relationship("PIDSDevice", back_populates="state_events")
    point = relationship("PIDSPoint", back_populates="state_events")

"""PIDS point configuration and runtime state models."""

from __future__ import annotations
import enum
import uuid

from sqlalchemy import (
    Boolean,
    Column,
    ForeignKey,
    Index,
    Integer,
    String,
    TIMESTAMP,
    UniqueConstraint,
    Enum as SQLEnum,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class PIDSPointType(str, enum.Enum):
    """Finite set of point types defined by SDK."""
    SENSOR = "SENSOR"
    DIAG = "DIAG"
    CONTROL = "CONTROL"
    SUMMARY = "SUMMARY"


class PIDSPoint(Base):
    """
    A point (Sensor, Diagnostic, Control, Summary) on a specific Device.
    Represents the SDK configuration (e.g. from NM_MT_SENSOR_INUSE, NM_MT_DESC).
    """
    __tablename__ = "pids_points"
    __table_args__ = (
        UniqueConstraint("device_id", "point_index", "type", name="uq_pids_points_dev_idx_type"),
        Index("ix_pids_points_device_id", "device_id"),
        {"comment": "Static configuration of a protocol point."}
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    device_id = Column(
        UUID(as_uuid=True),
        ForeignKey("pids_devices.id", ondelete="CASCADE"),
        nullable=False,
    )
    point_index = Column(Integer, nullable=False, comment="Zero-based index of the point within its namespace.")
    type = Column(SQLEnum(PIDSPointType), nullable=False, comment="The SDK namespace (SENSOR, DIAG, CONTROL, SUMMARY).")
    description = Column(String(255), nullable=True, comment="User-friendly name provided by NM_MT_DESC.")
    is_in_use = Column(Boolean, nullable=False, default=True)

    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(
        TIMESTAMP(timezone=True), 
        server_default=func.now(), 
        onupdate=func.now()
    )

    device = relationship("PIDSDevice", back_populates="points")
    state = relationship("PIDSPointState", back_populates="point", uselist=False, cascade="all, delete-orphan")
    state_events = relationship("PIDSStateEvent", back_populates="point", cascade="all, delete-orphan")


class PIDSPointState(Base):
    """
    The current live runtime state of a PIDSPoint.
    Only one row exists per Point. Updated by ALARM(S) messages.
    """
    __tablename__ = "pids_point_states"
    __table_args__ = (
        Index("ix_pids_point_states_point_id", "point_id"),
        {"comment": "Current runtime state of a protocol point."}
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    point_id = Column(
        UUID(as_uuid=True),
        ForeignKey("pids_points.id", ondelete="CASCADE"),
        nullable=False,
        unique=True
    )
    
    # Universal point states
    is_alarm = Column(Boolean, nullable=False, default=False)
    is_tamper = Column(Boolean, nullable=False, default=False)
    is_active = Column(Boolean, nullable=False, default=False) # For diag/control/summary
    is_shunted = Column(Boolean, nullable=False, default=False)
    
    # Device-specific SDK telemetry (e.g., FiberPatrol coordinates, distances)
    runtime_location = Column(JSONB, nullable=False, default=dict, comment="Device-specific coordinates or side info (e.g., lat/long, distance, velocity).")

    # When the protocol message was received
    last_protocol_update = Column(TIMESTAMP(timezone=True), server_default=func.now(), comment="Timestamp of the most recent SDK heartbeat or state event for this point.")
    # When the DB row was technically mutated
    updated_at = Column(
        TIMESTAMP(timezone=True), 
        server_default=func.now(), 
        onupdate=func.now()
    )

    point = relationship("PIDSPoint", back_populates="state")

"""PIDS alarms — active alarm rows and immutable state-change history."""

from __future__ import annotations

import uuid

from sqlalchemy import (
    Boolean,
    Column,
    ForeignKey,
    Index,
    Integer,
    String,
    TIMESTAMP,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


# ── Severity / status vocabularies ────────────────────────────────────────────
# Kept as plain strings so the frontend filter chips stay in sync with the
# theme's operational colours (Critical/Major/Minor/Warning/Information).

SEVERITY_CRITICAL = "CRITICAL"
SEVERITY_MAJOR = "MAJOR"
SEVERITY_MINOR = "MINOR"
SEVERITY_WARNING = "WARNING"
SEVERITY_INFORMATION = "INFORMATION"

SEVERITIES = (SEVERITY_CRITICAL, SEVERITY_MAJOR, SEVERITY_MINOR, SEVERITY_WARNING, SEVERITY_INFORMATION)
STATUSES = ("ACTIVE", "ACKNOWLEDGED", "CLEARED")

# Category maps to the tab labels in the Alarm Console.
CATEGORIES = ("SENSOR", "TAMPER", "DIAGNOSTIC", "COMMUNICATION")


class PIDSAlarm(Base):
    """
    One live alarm on a specific (device, point). An alarm row is created
    when the point transitions to an active state and remains until it is
    cleared by the NM (state → inactive).

    A unique constraint prevents duplicate ACTIVE rows for the same
    (device_id, point, category) — the event processor updates the existing
    row instead of creating a second.
    """

    __tablename__ = "pids_alarms"
    __table_args__ = (
        Index(
            "uq_pids_alarms_active_point",
            "device_id",
            "point",
            "category",
            unique=True,
            postgresql_where=Column("status").in_(["ACTIVE", "ACKNOWLEDGED"]),
        ),
        Index("ix_pids_alarms_status", "status"),
        Index("ix_pids_alarms_severity", "severity"),
        Index("ix_pids_alarms_raised_at", "raised_at"),
        Index("ix_pids_alarms_device_id", "device_id"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    # Origin
    device_id = Column(
        UUID(as_uuid=True),
        ForeignKey("pids_devices.id", ondelete="CASCADE"),
        nullable=False,
    )
    zone_id = Column(UUID(as_uuid=True), nullable=True)
    point = Column(Integer, nullable=False)

    # Classification
    category = Column(String(16), nullable=False)          # see CATEGORIES
    severity = Column(String(16), nullable=False)          # see SEVERITIES
    status = Column(String(16), nullable=False, default="ACTIVE")
    alarm_type = Column(String(64), nullable=False)        # human label
    description = Column(Text, nullable=True)

    # Flags
    is_tamper = Column(Boolean, nullable=False, default=False)

    # Location (ranging sensors only)
    location_distance_m = Column(Integer, nullable=True)
    location_side = Column(String(1), nullable=True)       # 'A' or 'B'

    # Operator handling
    acknowledged_by = Column(UUID(as_uuid=True), nullable=True)
    acknowledged_at = Column(TIMESTAMP(timezone=True), nullable=True)
    comment = Column(Text, nullable=True)

    # Extra data (e.g. raw location payload for future FiberPatrol decoding)
    payload = Column(JSONB, nullable=False, default=dict)

    # Lifecycle timestamps
    raised_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    cleared_at = Column(TIMESTAMP(timezone=True), nullable=True)
    updated_at = Column(
        TIMESTAMP(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    device = relationship("PIDSDevice", back_populates="alarms")


class PIDSAlarmHistory(Base):
    """
    Immutable log of every alarm state transition for reporting and audit.

    Rows are appended on:
      * raised   — alarm first becomes active
      * cleared  — NM reports the point inactive
      * acknowledged — operator acked
    """

    __tablename__ = "pids_alarm_history"
    __table_args__ = (
        Index("ix_pids_alarm_history_alarm_id", "alarm_id"),
        Index("ix_pids_alarm_history_at", "at"),
        Index("ix_pids_alarm_history_event_type", "event_type"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    alarm_id = Column(
        UUID(as_uuid=True),
        ForeignKey("pids_alarms.id", ondelete="CASCADE"),
        nullable=False,
    )
    event_type = Column(String(32), nullable=False)        # RAISED|CLEARED|ACKNOWLEDGED
    actor_id = Column(UUID(as_uuid=True), nullable=True)   # user, if any
    at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    detail = Column(JSONB, nullable=False, default=dict)

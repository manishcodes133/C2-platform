"""Access events — the unified log behind the KPI counters and the event table.

Rows arrive from two places:
  * the FaceChk poller, one row per punch from ``/api/public/detailed``
    (``source='facechk'``, ``external_id`` = the FaceChk row id), and
  * operator actions and door state transitions raised locally
    (``source='operator'`` / ``'system'``).

``(source, external_id)`` is unique so re-polling an overlapping window is
idempotent — the poller can safely re-read the last 24h after a restart.
"""

from __future__ import annotations

import uuid

from sqlalchemy import (
    Boolean,
    Column,
    Float,
    ForeignKey,
    Index,
    String,
    TIMESTAMP,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base

RESULT_GRANTED = "GRANTED"
RESULT_DENIED = "DENIED"
RESULT_FORCED = "FORCED"
RESULT_TAILGATE = "TAILGATE"
RESULT_UNREGISTERED = "UNREGISTERED"

SOURCE_FACECHK = "facechk"
SOURCE_FACECHK_INTRUDER = "facechk_intruder"
SOURCE_OPERATOR = "operator"
SOURCE_SYSTEM = "system"


class AccessEvent(Base):
    """One access attempt or door state transition."""

    __tablename__ = "access_events"
    __table_args__ = (
        UniqueConstraint(
            "source", "external_id", name="uq_access_events_source_external"
        ),
        Index("ix_access_events_occurred_at", "occurred_at"),
        Index("ix_access_events_result", "result"),
        Index("ix_access_events_door", "door_id"),
        Index("ix_access_events_employee", "employee_code"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    source = Column(String(16), nullable=False, default=SOURCE_FACECHK)
    # FaceChk row id as text; NULL for locally raised events.
    external_id = Column(String(64), nullable=True)

    occurred_at = Column(TIMESTAMP(timezone=True), nullable=False)

    result = Column(String(16), nullable=False, default=RESULT_GRANTED)

    # Resolved door, when the punch's device_name matched a known door.
    door_id = Column(
        UUID(as_uuid=True),
        ForeignKey("access_doors.id", ondelete="SET NULL"),
        nullable=True,
    )

    # Flag for events from unlinked or inactive devices
    is_orphaned = Column(Boolean, nullable=False, default=False)

    # Denormalised labels so the event table renders without extra joins and
    # survives a door being renamed or deleted.
    door_name = Column(String(255), nullable=True)
    zone_name = Column(String(255), nullable=True)
    device_name = Column(String(255), nullable=True)

    employee_code = Column(String(128), nullable=True)     # FaceChk employee_id
    employee_name = Column(String(255), nullable=True)

    method = Column(String(16), nullable=False, default="CARD")

    # FaceChk punch extras
    attendance_type = Column(String(16), nullable=True)    # IN | OUT
    temperature = Column(Float, nullable=True)
    office_name = Column(String(255), nullable=True)
    department_name = Column(String(255), nullable=True)
    shift_name = Column(String(255), nullable=True)
    device_picture_url = Column(String, nullable=True)
    device_picture = Column(String, nullable=True)
    device_picture_base64 = Column(String, nullable=True)
    enrolled_picture_base64 = Column(String, nullable=True)
    capture_method = Column(String(50), nullable=True)

    # Set once the row has been acknowledged back to FaceChk via
    # /api/public/detailed/mark/synced.
    marked_synced_at = Column(TIMESTAMP(timezone=True), nullable=True)

    raw = Column(JSONB, nullable=False, default=dict)

    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())

    door = relationship("AccessDoor", back_populates="events")

    def __repr__(self) -> str:                             # pragma: no cover
        return (
            f"<AccessEvent(result={self.result}, door={self.door_name!r}, "
            f"at={self.occurred_at})>"
        )

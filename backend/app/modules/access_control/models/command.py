"""Audit log for every operator command issued against a door or a zone.

With door state held locally rather than in hardware, this table is the only
record that a human unlocked something. It is append-only by convention: the
service writes a row before applying state, and never updates one.
"""

from __future__ import annotations

import uuid

from sqlalchemy import (
    Column,
    ForeignKey,
    Index,
    Integer,
    String,
    TIMESTAMP,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.sql import func

from app.database import Base

CMD_LOCK = "LOCK"
CMD_UNLOCK = "UNLOCK"
CMD_GRANT = "GRANT"
CMD_ZONE_LOCK = "ZONE_LOCK"
CMD_ZONE_UNLOCK = "ZONE_UNLOCK"

RESULT_ACCEPTED = "ACCEPTED"
RESULT_REJECTED = "REJECTED"


class AccessCommandLog(Base):
    """One issued command, accepted or rejected, with before/after state."""

    __tablename__ = "access_command_log"
    __table_args__ = (
        Index("ix_access_command_log_created", "created_at"),
        Index("ix_access_command_log_door", "door_id"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    command = Column(String(24), nullable=False)

    door_id = Column(
        UUID(as_uuid=True),
        ForeignKey("access_doors.id", ondelete="SET NULL"),
        nullable=True,
    )
    zone_id = Column(
        UUID(as_uuid=True),
        ForeignKey("access_zones.id", ondelete="SET NULL"),
        nullable=True,
    )

    # Denormalised so the audit trail survives deletion of the target.
    target_label = Column(String(255), nullable=True)

    requested_by_id = Column(String(64), nullable=True)
    requested_by_name = Column(String(255), nullable=True)

    result = Column(String(16), nullable=False, default=RESULT_ACCEPTED)
    reason = Column(String(512), nullable=True)

    # For GRANT: how long the door was held open.
    hold_open_sec = Column(Integer, nullable=True)

    # Number of doors affected (zone commands touch many).
    affected_count = Column(Integer, nullable=False, default=1)

    previous_state = Column(JSONB, nullable=False, default=dict)
    new_state = Column(JSONB, nullable=False, default=dict)

    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())

    def __repr__(self) -> str:                             # pragma: no cover
        return f"<AccessCommandLog({self.command} {self.target_label!r} {self.result})>"

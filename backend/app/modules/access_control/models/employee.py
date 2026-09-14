"""Cached FaceChk employee roster.

The panel needs a name against every punch and a credential holder list that
loads instantly. Re-hitting ``/api/public/employee/list`` on every request
would be slow and rate-limited, so the roster is mirrored here and refreshed
by the sync worker.
"""

from __future__ import annotations

import uuid

from sqlalchemy import (
    Boolean,
    Column,
    Index,
    Integer,
    String,
    Text,
    TIMESTAMP,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.sql import func

from app.database import Base


class AccessEmployee(Base):
    """A credential holder, mirrored from FaceChk AMS."""

    __tablename__ = "access_employees"
    __table_args__ = (
        UniqueConstraint("employee_code", name="uq_access_employees_code"),
        Index("ix_access_employees_status", "status"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    # FaceChk ``employee_id`` — the natural key across every FaceChk endpoint.
    employee_code = Column(String(128), nullable=False)
    name = Column(String(255), nullable=False)

    email = Column(String(255), nullable=True)
    gender = Column(String(16), nullable=True)
    designation = Column(String(255), nullable=True)
    contact_number = Column(String(32), nullable=True)

    office_name = Column(String(255), nullable=True)
    department_name = Column(String(255), nullable=True)
    shift_name = Column(String(255), nullable=True)

    contract_type = Column(String(32), nullable=True)      # PERMANENT | INTERN | ...
    status = Column(String(16), nullable=False, default="ACTIVE")
    enrolled = Column(Boolean, nullable=False, default=False)

    overtime = Column(Integer, nullable=True)
    min_overtime = Column(Integer, nullable=True)

    # Access level granted locally (FaceChk has no such concept).
    access_level = Column(Integer, nullable=False, default=1)

    # base64 portrait from FaceChk; kept out of list responses.
    image_b64 = Column(Text, nullable=True)

    extra_data = Column(JSONB, nullable=False, default=dict)

    synced_at = Column(TIMESTAMP(timezone=True), nullable=True)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(
        TIMESTAMP(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    def __repr__(self) -> str:                             # pragma: no cover
        return f"<AccessEmployee(code={self.employee_code!r}, name={self.name!r})>"

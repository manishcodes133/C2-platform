"""Access zones — a logical grouping of doors that can be locked as one unit."""

from __future__ import annotations

import uuid

from sqlalchemy import Column, Integer, String, TIMESTAMP, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class AccessZone(Base):
    """
    A named zone such as "Server Room". Doors bind to a zone via
    :attr:`AccessDoor.zone_id`; the zone's SECURE/WARNING/ALARM rollup is
    derived at read time from its doors rather than stored, so it can never
    drift out of sync with the doors it summarises.
    """

    __tablename__ = "access_zones"
    __table_args__ = (
        UniqueConstraint("code", name="uq_access_zones_code"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    # e.g. "z-2"
    code = Column(String(64), nullable=False)
    name = Column(String(128), nullable=False)            # "Server Room"

    # Long form used in the door list, e.g. "Zone 2 - Server Room"
    display_name = Column(String(255), nullable=True)

    description = Column(String(512), nullable=True)

    # Hex colour used by the map legend and zone chips.
    color = Column(String(16), nullable=False, default="#10b981")

    # Minimum access level a credential must carry for this zone (1..3).
    required_access_level = Column(Integer, nullable=False, default=1)

    position = Column(Integer, nullable=False, default=0)

    # Optional GeoJSON overlay for the map.
    geometry = Column(JSONB, nullable=True)

    extra_data = Column(JSONB, nullable=False, default=dict)

    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(
        TIMESTAMP(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    doors = relationship("AccessDoor", back_populates="zone")

    def __repr__(self) -> str:                             # pragma: no cover
        return f"<AccessZone(code={self.code!r}, name={self.name!r})>"

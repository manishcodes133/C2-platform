"""PIDS zone (logical grouping of devices along the perimeter)."""

from __future__ import annotations

import uuid

from sqlalchemy import Column, Integer, String, TIMESTAMP, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.sql import func

from app.database import Base


class PIDSZone(Base):
    """
    A named zone (e.g. "North Fence Segment 1"). Devices are optionally
    bound to a zone via :attr:`PIDSDevice.zone_id`.
    """

    __tablename__ = "pids_zones"
    __table_args__ = (
        UniqueConstraint("name", name="uq_pids_zones_name"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(128), nullable=False)
    description = Column(String(512), nullable=True)

    # GeoJSON LineString / Polygon for map overlay — kept as JSONB so the map
    # component can render it directly.
    geometry = Column(JSONB, nullable=True)

    # Ordered position along the perimeter (used by the topology view)
    position = Column(Integer, nullable=False, default=0)

    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(
        TIMESTAMP(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

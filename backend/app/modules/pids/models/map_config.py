"""PIDS Perimeter Map Configuration models."""

import uuid

from sqlalchemy import Boolean, Column, Float, ForeignKey, Integer, String, TIMESTAMP, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class PIDSZoneUploadMeta(Base):
    """Tracks the overall configuration upload status."""

    __tablename__ = "pids_zone_upload_meta"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    uploaded_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), nullable=False)
    total_zones = Column(Integer, nullable=False, default=0)
    total_paths = Column(Integer, nullable=False, default=0)
    total_points = Column(Integer, nullable=False, default=0)
    filename = Column(String(255), nullable=True)
    status = Column(String(64), nullable=False, default="SUCCESS")
    is_active = Column(Boolean, nullable=False, default=False)
    parse_logs = Column(JSONB, nullable=False, server_default='[]')
    asset_id = Column(UUID(as_uuid=True), ForeignKey("assets.id", ondelete="CASCADE"), nullable=True)


class PIDSMapZone(Base):
    """Isolated zone model for perimeter map configurations."""

    __tablename__ = "pids_map_zones"
    __table_args__ = (UniqueConstraint("meta_id", "zone_number", name="uq_pids_map_zones_meta_number"),)

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    meta_id = Column(UUID(as_uuid=True), ForeignKey("pids_zone_upload_meta.id", ondelete="CASCADE"), nullable=False)
    zone_number = Column(Integer, nullable=False)
    name = Column(String(128), nullable=False)

    min_latitude = Column(Float, nullable=True)
    max_latitude = Column(Float, nullable=True)
    min_longitude = Column(Float, nullable=True)
    max_longitude = Column(Float, nullable=True)
    center_latitude = Column(Float, nullable=True)
    center_longitude = Column(Float, nullable=True)

    total_points = Column(Integer, nullable=False, default=0)
    total_paths = Column(Integer, nullable=False, default=0)
    total_length_m = Column(Float, nullable=False, default=0.0)

    meta = relationship("PIDSZoneUploadMeta")
    points = relationship("PIDSMapPoint", back_populates="zone", cascade="all, delete-orphan")
    paths = relationship("PIDSMapPath", back_populates="zone", cascade="all, delete-orphan")


class PIDSMapPoint(Base):
    """Physical geographic point on the perimeter map. Reused by adjacent paths."""

    __tablename__ = "pids_map_points"
    __table_args__ = (
        UniqueConstraint("zone_id", "point_number", name="uq_pids_map_points_zone_num"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    zone_id = Column(UUID(as_uuid=True), ForeignKey("pids_map_zones.id", ondelete="CASCADE"), nullable=False)
    point_number = Column(Integer, nullable=False)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    altitude = Column(Float, nullable=False, default=0.0)

    zone = relationship("PIDSMapZone", back_populates="points")


class PIDSMapPath(Base):
    """A logical segment connecting two points. Preserves Excel upload order via sequence_no."""

    __tablename__ = "pids_map_paths"
    __table_args__ = (
        UniqueConstraint("zone_id", "sequence_no", name="uq_pids_map_paths_zone_seq"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    zone_id = Column(UUID(as_uuid=True), ForeignKey("pids_map_zones.id", ondelete="CASCADE"), nullable=False)
    path_name = Column(String(128), nullable=False)
    start_point_id = Column(UUID(as_uuid=True), ForeignKey("pids_map_points.id", ondelete="CASCADE"), nullable=False)
    end_point_id = Column(UUID(as_uuid=True), ForeignKey("pids_map_points.id", ondelete="CASCADE"), nullable=False)
    sequence_no = Column(Integer, nullable=False)
    is_enabled = Column(Boolean, nullable=False, default=True)

    path_length_m = Column(Float, nullable=False, default=0.0)
    cumulative_start_m = Column(Float, nullable=False, default=0.0)
    cumulative_end_m = Column(Float, nullable=False, default=0.0)

    zone = relationship("PIDSMapZone", back_populates="paths")
    start_point = relationship("PIDSMapPoint", foreign_keys=[start_point_id])
    end_point = relationship("PIDSMapPoint", foreign_keys=[end_point_id])



class PIDSPendingZoneUpload(Base):
    __tablename__ = "pids_pending_zone_uploads"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    device_name = Column(String(255), nullable=False)
    zone_number = Column(Integer, nullable=False)
    start_lat = Column(Float, nullable=False)
    start_lon = Column(Float, nullable=False)
    end_lat = Column(Float, nullable=False)
    end_lon = Column(Float, nullable=False)
    mid_points = Column(JSONB, nullable=False, default=list)
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
"""
VMS Camera and Camera Group Models
==================================
Provider-agnostic camera storage with support for multiple VMS backends.
"""

import uuid
from sqlalchemy import (
    Column, String, Boolean, ForeignKey, Text, TIMESTAMP, 
    Integer, Float, UniqueConstraint, Index
)
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


# class VMSCameraGroup(Base):
#     """
#     Camera groups/sectors for organizational hierarchy.
#     Supports nested groups via parent_group_id.
#     """
#     __tablename__ = "vms_camera_groups"
    
#     id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
#     name = Column(String(255), nullable=False)
#     description = Column(Text, nullable=True)
#     location = Column(String(255), nullable=True)
#     parent_group_id = Column(
#         UUID(as_uuid=True), 
#         ForeignKey("vms_camera_groups.id", ondelete="SET NULL"),
#         nullable=True
#     )
    
#     # Metadata
#     created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
#     updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())
    
#     # Relationships
#     cameras = relationship("VMSCamera", back_populates="group", lazy="selectin")
#     parent_group = relationship(
#         "VMSCameraGroup", 
#         remote_side=[id],
#         backref="child_groups"
#     )


# class VMSCamera(Base):
#     """
#     Provider-agnostic camera entity.
    
#     Stores cameras from any VMS provider (i2V, Milestone, Mock, ONVIF).
#     The provider_camera_id links to the external VMS system.
#     """
#     __tablename__ = "vms_cameras"
#     __table_args__ = (
#         UniqueConstraint("provider", "provider_camera_id", name="uq_vms_camera_provider_id"),
#         Index("ix_vms_cameras_provider", "provider"),
#         Index("ix_vms_cameras_status", "status"),
#         Index("ix_vms_cameras_group_id", "group_id"),
#     )
    
#     id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    
#     # Provider identification
#     provider = Column(String(50), nullable=False)  # 'mock', 'i2v', 'milestone', 'onvif'
#     provider_camera_id = Column(String(255), nullable=False)  # ID in external VMS
    
#     # Camera info
#     name = Column(String(255), nullable=False)
#     group_id = Column(
#         UUID(as_uuid=True), 
#         ForeignKey("vms_camera_groups.id", ondelete="SET NULL"),
#         nullable=True
#     )
#     location = Column(String(255), nullable=True)
    
#     # Capabilities
#     is_ptz = Column(Boolean, default=False)
#     is_recording = Column(Boolean, default=False)
#     has_audio = Column(Boolean, default=False)
    
#     # Status
#     status = Column(String(20), default="unknown")  # online, offline, error, unknown
    
#     # Stream configuration
#     stream_url = Column(Text, nullable=True)  # Primary RTSP/stream URL
#     stream_url_secondary = Column(Text, nullable=True)  # Secondary/low-res stream
#     resolution = Column(String(20), nullable=True)  # e.g., "1920x1080", "4K"
#     codec = Column(String(20), nullable=True)  # H.264, H.265
#     fps = Column(Integer, nullable=True)
    
#     # Geolocation
#     lat = Column(Float, nullable=True)
#     lon = Column(Float, nullable=True)
    
#     # Extended metadata (provider-specific data)
#     extra_data = Column(JSONB, default=dict)
    
#     # Timestamps
#     created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
#     updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())
#     last_seen = Column(TIMESTAMP(timezone=True), nullable=True)

#     is_connected = Column(Boolean, default=False)  # Indicates if the camera is currently connected to the VMS
    
#     # Relationships
#     group = relationship("VMSCameraGroup", back_populates="cameras")
#     events = relationship("VMSCameraEvent", back_populates="camera", cascade="all, delete-orphan")
#     snapshots = relationship("VMSSnapshot", back_populates="camera", cascade="all, delete-orphan")
#     exports = relationship("VMSRecordingExport", back_populates="camera", cascade="all, delete-orphan")
#     permissions = relationship("VMSUserCameraPermission", back_populates="camera", cascade="all, delete-orphan")
    
#     def __repr__(self):
#         return f"<VMSCamera(id={self.id}, name={self.name}, provider={self.provider}, status={self.status})>"

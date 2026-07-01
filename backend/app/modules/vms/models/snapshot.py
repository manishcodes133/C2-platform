"""
VMS Snapshot Model
==================
Captured camera snapshots/frames stored for evidence or review.
"""

import uuid
from sqlalchemy import Column, String, ForeignKey, Text, TIMESTAMP
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class VMSSnapshot(Base):
    """
    Camera snapshot captures.
    
    Snapshots can be:
    - Manually captured by operators
    - Auto-captured during events
    - Scheduled captures
    """
    __tablename__ = "vms_snapshots"
    
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    
    # Camera reference
    camera_id = Column(
        UUID(as_uuid=True),
        ForeignKey("vms_cameras.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    
    # Image storage
    image_url = Column(Text, nullable=False)  # URL or file path
    thumbnail_url = Column(Text, nullable=True)
    image_size_bytes = Column(String(50), nullable=True)
    
    # Capture context
    captured_at = Column(TIMESTAMP(timezone=True), nullable=False)
    captured_by = Column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True
    )
    
    # Optional event association
    event_id = Column(
        UUID(as_uuid=True),
        ForeignKey("vms_camera_events.id", ondelete="SET NULL"),
        nullable=True
    )
    
    # Notes/description
    description = Column(Text, nullable=True)
    
    # Additional metadata
    extra_data = Column(JSONB, default=dict)
    
    # Timestamps
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    
    # Relationships
    camera = relationship("VMSCamera", back_populates="snapshots")
    capturer = relationship("User", foreign_keys=[captured_by])
    event = relationship("VMSCameraEvent", foreign_keys=[event_id])
    
    def __repr__(self):
        return f"<VMSSnapshot(id={self.id}, camera_id={self.camera_id}, captured_at={self.captured_at})>"

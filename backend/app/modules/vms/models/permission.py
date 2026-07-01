"""
VMS User Camera Permission Model
================================
Fine-grained camera access control per user.
"""

import uuid
from sqlalchemy import Column, Boolean, ForeignKey, TIMESTAMP, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class VMSUserCameraPermission(Base):
    """
    Per-camera permissions for users.
    
    Allows granular control over what each user can do with specific cameras:
    - View live stream
    - Control PTZ
    - Access playback/recordings
    - Export recordings
    """
    __tablename__ = "vms_user_camera_permissions"
    __table_args__ = (
        UniqueConstraint("user_id", "camera_id", name="uq_vms_user_camera_permission"),
    )
    
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    
    # User reference
    user_id = Column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    
    # Camera reference
    camera_id = Column(
        UUID(as_uuid=True),
        ForeignKey("vms_cameras.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    
    # Permissions
    can_view = Column(Boolean, default=True)
    can_ptz = Column(Boolean, default=False)
    can_playback = Column(Boolean, default=False)
    can_export = Column(Boolean, default=False)
    can_snapshot = Column(Boolean, default=True)
    
    # Timestamps
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())
    
    # Relationships
    user = relationship("User", foreign_keys=[user_id])
    camera = relationship("VMSCamera", back_populates="permissions")
    
    def __repr__(self):
        return f"<VMSUserCameraPermission(user_id={self.user_id}, camera_id={self.camera_id})>"

"""
VMS Recording Export Model
==========================
Export jobs for recorded video clips from cameras.
"""

import uuid
from sqlalchemy import Column, String, ForeignKey, Text, TIMESTAMP, BigInteger
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class VMSRecordingExport(Base):
    """
    Recording export jobs.
    
    Tracks export requests for video clips:
    - Start/end time selection
    - Export progress
    - Download URL when complete
    """
    __tablename__ = "vms_recording_exports"
    
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    
    # Camera reference
    camera_id = Column(
        UUID(as_uuid=True),
        ForeignKey("vms_cameras.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    
    # Time range
    start_time = Column(TIMESTAMP(timezone=True), nullable=False)
    end_time = Column(TIMESTAMP(timezone=True), nullable=False)
    
    # Export format
    format = Column(String(20), default="mp4")  # mp4, avi, mkv
    
    # Job status
    status = Column(String(20), default="pending")  # pending, processing, completed, failed, cancelled
    progress_percent = Column(String(10), default="0")
    
    # Result
    export_url = Column(Text, nullable=True)
    file_size_bytes = Column(BigInteger, nullable=True)
    
    # Error handling
    error_message = Column(Text, nullable=True)
    retry_count = Column(BigInteger, default=0)
    
    # Requester
    requested_by = Column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True
    )
    
    # Provider export ID (for tracking in external VMS)
    provider_export_id = Column(String(255), nullable=True)
    
    # Additional options
    options = Column(JSONB, default=dict)  # quality, watermark, etc.
    
    # Timestamps
    created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
    completed_at = Column(TIMESTAMP(timezone=True), nullable=True)
    expires_at = Column(TIMESTAMP(timezone=True), nullable=True)  # Auto-delete exported file
    
    # Relationships
    camera = relationship("VMSCamera", back_populates="exports")
    requester = relationship("User", foreign_keys=[requested_by])
    
    def __repr__(self):
        return f"<VMSRecordingExport(id={self.id}, camera_id={self.camera_id}, status={self.status})>"

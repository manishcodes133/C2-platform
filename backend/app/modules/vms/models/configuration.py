# """
# VMS Configuration Model
# =======================
# Database model for provider-agnostic VMS configurations.
# Supports multiple providers: i2V, Milestone, Genetec, Hikvision, etc.
# """

# import uuid
# from sqlalchemy import (
#     Column, String, Boolean, Integer, Text, TIMESTAMP, Index
# )
# from sqlalchemy.dialects.postgresql import UUID
# from sqlalchemy.sql import func

# from app.database import Base


# class VMSConfiguration(Base):
#     """
#     VMS provider configuration stored in database.
    
#     Replaces environment-based configuration for flexibility.
#     Supports multiple named configurations with one marked as default.
#     """
#     __tablename__ = "vms_configurations"
#     __table_args__ = (
#         Index("ix_vms_configurations_provider", "provider"),
#         Index("ix_vms_configurations_is_default", "is_default"),
#         Index("ix_vms_configurations_is_enabled", "is_enabled"),
#     )
    
#     id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    
#     # General
#     name = Column(String(255), nullable=False, unique=True)
#     description = Column(Text, nullable=True)
    
#     # Provider selection
#     provider = Column(String(50), nullable=False)  # 'i2v', 'milestone', 'genetec', 'hikvision', 'custom'
    
#     # Connection settings
#     protocol = Column(String(10), nullable=False, default="https")  # 'http' or 'https'
#     host = Column(String(255), nullable=False)
#     api_port = Column(Integer, nullable=False)
#     stream_port = Column(Integer, nullable=True)       # RTSP port
#     streaming_port = Column(Integer, nullable=True)    # HTTP/HLS streaming port
#     websocket_port = Column(Integer, nullable=True)    # WebSocket / event channel port
#     onvif_port = Column(Integer, nullable=True)        # ONVIF discovery port
#     base_path = Column(String(255), nullable=True, default="/")  # API base path
#     api_version = Column(String(20), nullable=True)  # e.g., "v1", "v2"
    
#     # Authentication
#     username = Column(String(255), nullable=True)
#     encrypted_password = Column(Text, nullable=True)  # Fernet-encrypted
#     authentication_type = Column(String(50), nullable=False, default="basic")  # 'basic', 'token', 'oauth', 'custom'
    
#     # Timeouts and retries
#     connection_timeout = Column(Integer, nullable=False, default=30)  # seconds
#     read_timeout = Column(Integer, nullable=False, default=60)  # seconds
#     retry_count = Column(Integer, nullable=False, default=3)
#     retry_delay = Column(Integer, nullable=False, default=1)  # seconds
    
#     # SSL
#     ssl_verify = Column(Boolean, nullable=False, default=True)
    
#     # Status flags
#     is_enabled = Column(Boolean, nullable=False, default=True)
#     is_default = Column(Boolean, nullable=False, default=False)
    
#     # Timestamps
#     created_at = Column(TIMESTAMP(timezone=True), server_default=func.now())
#     updated_at = Column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())
    
#     # Connection status (cached from last test / sync / health check)
#     last_connected_at = Column(TIMESTAMP(timezone=True), nullable=True)
#     last_successful_sync_at = Column(TIMESTAMP(timezone=True), nullable=True)
#     last_health_check_at = Column(TIMESTAMP(timezone=True), nullable=True)
#     last_connection_error = Column(Text, nullable=True)

#     # Cached provider metadata
#     camera_count = Column(Integer, nullable=True)
#     server_version = Column(String(100), nullable=True)
    
#     def __repr__(self):
#         return f"<VMSConfiguration(id={self.id}, name={self.name}, provider={self.provider}, is_default={self.is_default})>"
    
#     @property
#     def base_url(self) -> str:
#         """Build base URL from components."""
#         return f"{self.protocol}://{self.host}:{self.api_port}{self.base_path or ''}"
    
#     @property
#     def rtsp_url(self) -> str:
#         """Build RTSP base URL."""
#         if self.stream_port:
#             return f"rtsp://{self.host}:{self.stream_port}"
#         return f"rtsp://{self.host}"

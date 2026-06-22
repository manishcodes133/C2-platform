"""
VMS Database Models
===================
SQLAlchemy ORM models for the Video Management System.
Provider-agnostic schema supporting i2V, Milestone, ONVIF, etc.
"""

from .camera import VMSCamera, VMSCameraGroup
from .event import VMSCameraEvent
from .snapshot import VMSSnapshot
from .export import VMSRecordingExport
from .incident import VMSIncident, VMSIncidentNote, VMSIncidentCamera
from .permission import VMSUserCameraPermission

__all__ = [
    "VMSCamera",
    "VMSCameraGroup",
    "VMSCameraEvent",
    "VMSSnapshot",
    "VMSRecordingExport",
    "VMSIncident",
    "VMSIncidentNote",
    "VMSIncidentCamera",
    "VMSUserCameraPermission",
]

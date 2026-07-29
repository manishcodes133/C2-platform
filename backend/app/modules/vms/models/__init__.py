"""
VMS Database Models
===================
SQLAlchemy ORM models for the Video Management System.
Provider-agnostic schema supporting i2V, Milestone, ONVIF, etc.

Note: VMSCamera and VMSCameraGroup are defined in the top-level
`app.models` module (single source of truth for those tables); they
are re-exported here so services can consistently do
`from ..models import VMSCamera, ...`.
"""

from app.models import VMSCamera, VMSCameraGroup

from .event import VMSCameraEvent
from .snapshot import VMSSnapshot
from .export import VMSRecordingExport
from .incident import VMSIncident, VMSIncidentNote, VMSIncidentCamera, VMSIncidentEvent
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
    "VMSIncidentEvent",
    "VMSUserCameraPermission",
]

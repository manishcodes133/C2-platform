"""
VMS Service Layer
=================
Business logic for VMS operations. Routers depend on these services;
services depend on the adapter factory; the factory never touches the DB.
"""

from .camera_service import CameraService
from .configuration_service import VMSConfigurationService, get_configuration_service
from .event_service import EventService, EventBroadcaster, event_broadcaster
from .incident_service import IncidentService
from .recording_resolver import RecordingResolver, ResolvedRecording, RecordingChunk
from .stream_service import StreamService, get_stream_service
from .mediamtx_manager import MediaMTXManager, get_mediamtx_manager
from .sync_service import SyncService
from .vms_service import VMSService, get_vms_service, measure_provider_probe

__all__ = [
    "CameraService",
    "VMSConfigurationService",
    "get_configuration_service",
    "EventService",
    "EventBroadcaster",
    "event_broadcaster",
    # "IncidentService",
    "RecordingResolver",
    "ResolvedRecording",
    "RecordingChunk",
    "StreamService",
    "get_stream_service",
    "MediaMTXManager",
    "get_mediamtx_manager",
    "SyncService",
    "VMSService",
    "get_vms_service",
    "measure_provider_probe",
]

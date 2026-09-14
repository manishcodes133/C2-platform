"""
VMS Pydantic Schemas
====================
Request/response schemas for the VMS API.
"""

from .camera import (
    CameraCreate,
    CameraUpdate,
    CameraResponse,
    CameraStatus,
    CameraGroupCreate,
    CameraGroupResponse,
    CameraWithGroup,
    CatalogCameraItem,
    CameraCatalogResponse,
    CameraSelectionBulkRequest,
    CameraSelectFromCatalogRequest,
    CameraCatalogCountsResponse,
)
from .event import (
    EventCreate,
    EventResponse,
    EventAcknowledge,
    EventFilter,
)
from .playback import (
    RecordingSegment,
    PlaybackRequest,
    ExportRequest,
    ExportResponse,
)
from .stream import (
    StreamUrlRequest,
    StreamUrlResponse,
    SnapshotResponse,
)
from .incident import (
    IncidentCreate,
    IncidentUpdate,
    IncidentResponse,
    IncidentNoteCreate,
    IncidentNoteResponse,
    IncidentDetailResponse,
)
from .health import (
    HealthResponse,
    DashboardResponse,
    StorageInfo,
    RecordingServerInfo,
)
from .ptz import (
    PTZCommand,
    PTZPreset,
    PTZPresetCreate,
    PTZStatus,
)
from .bookmark import (
    BookmarkCreateRequest,
    BookmarkUpdateRequest,
    BookmarkResponse,
)

__all__ = [
    # Bookmark
    "BookmarkCreateRequest",
    "BookmarkUpdateRequest",
    "BookmarkResponse",
    # Camera
    "CameraCreate",
    "CameraUpdate",
    "CameraResponse",
    "CameraStatus",
    "CameraGroupCreate",
    "CameraGroupResponse",
    "CameraWithGroup",
    "CameraCatalogResponse",
    "CameraSelectionBulkRequest",
    "CameraCatalogCountsResponse",
    # Event
    "EventCreate",
    "EventResponse",
    "EventAcknowledge",
    "EventFilter",
    # Playback
    "RecordingSegment",
    "PlaybackRequest",
    "ExportRequest",
    "ExportResponse",
    # Stream
    "StreamUrlRequest",
    "StreamUrlResponse",
    "SnapshotResponse",
    # Incident
    "IncidentCreate",
    "IncidentUpdate",
    "IncidentResponse",
    "IncidentNoteCreate",
    "IncidentNoteResponse",
    "IncidentDetailResponse",
    # Health
    "HealthResponse",
    "DashboardResponse",
    "StorageInfo",
    "RecordingServerInfo",
    # PTZ
    "PTZCommand",
    "PTZPreset",
    "PTZPresetCreate",
    "PTZStatus",
]

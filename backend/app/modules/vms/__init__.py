"""
VMS Module — Video Management System
=====================================

Enterprise-grade, provider-agnostic VMS integration for the C2 Platform.

Architecture:
┌─────────────────────────────────────────────────────────────────┐
│                         Frontend                                  │
│   VMSDashboard, CameraTree, VideoPlayer, PTZPanel               │
└────────────────────────┬────────────────────────────────────────┘
                         │ REST API + WebSocket + WebRTC
┌────────────────────────┴────────────────────────────────────────┐
│                       API Router                                  │
│   /api/vms/cameras, /api/vms/events, /api/vms/streams           │
└────────────────────────┬────────────────────────────────────────┘
                         │
┌────────────────────────┴────────────────────────────────────────┐
│                     Service Layer                                 │
│   CameraService, EventService, StreamService, SyncService       │
└────────────────────────┬────────────────────────────────────────┘
                         │
┌────────────────────────┴────────────────────────────────────────┐
│                    Provider Abstraction                           │
│   VMSProvider interface with method contracts                    │
└────────────────────────┬────────────────────────────────────────┘
                         │
┌────────────────────────┴────────────────────────────────────────┐
│               Provider Implementations                            │
│   MockVMSProvider │ I2VProvider │ MilestoneProvider             │
└─────────────────────────────────────────────────────────────────┘

Streaming Architecture:
┌─────────────────┐     ┌───────────────┐     ┌─────────────────┐
│   i2V Server    │────▶│   MediaMTX    │────▶│ React Frontend  │
│   RTSP Streams  │     │   Transcoder  │     │    WebRTC       │
└─────────────────┘     └───────────────┘     └─────────────────┘

Supported Providers:
- MockVMSProvider: Development/demo with 50 cameras
- I2VProvider: i2V VMS integration (production)
- MilestoneProvider: Milestone XProtect (future)

i2V API Features:
- Camera Discovery: GetAllCameras, GetAllCameraBasicInfo
- Hierarchy: GetAllCamerasManagementServerWise, GetAllCamerasRecordingServerWise
- Status: GetStatusofAllDevices, IsDeviceConnected
- Streaming: LiveUrl (types 0-7)
- PTZ: All 12 directions + presets
- Snapshots: GetSnapshot, GetSnapshotbase64format
- Playback: EventPlaybackUrl
- Export: GetExportVideoUrl, GetExportVideoStatus
- Events: GenerateEvent

Database Models:
- VMSCamera: Provider-agnostic camera storage
- VMSCameraGroup: Organizational hierarchy
- VMSCameraEvent: Events and alerts
- VMSSnapshot: Captured snapshots
- VMSRecordingExport: Export job tracking
- VMSIncident: Security incidents
- VMSIncidentNote: Investigation notes
- VMSUserCameraPermission: Per-camera access control

Configuration:
    VMS_PROVIDER=mock|i2v|milestone
    
    For i2V:
        I2V_HTTPS_URL=https://203.190.139.10:9090
        I2V_HTTP_URL=http://203.190.139.10:8800
        I2V_RTSP_HOST=203.190.139.10
        I2V_RTSP_PORT=8801
        I2V_USERNAME=admin
        I2V_PASSWORD=secret
        I2V_VERIFY_SSL=false
    
    For MediaMTX:
        MEDIAMTX_API_URL=http://localhost:9997
        MEDIAMTX_WEBRTC_URL=http://localhost:8889
        MEDIAMTX_ENABLED=true
        MEDIAMTX_AUTO_REGISTER=true
    
    For Milestone (future):
        MILESTONE_HOST=milestone-server
        MILESTONE_USERNAME=admin
        MILESTONE_PASSWORD=secret

Usage:
    from app.modules.vms.adapters import get_vms_provider
    from app.modules.vms.services import get_stream_service
    
    # Get cameras from provider
    provider = get_vms_provider()
    cameras = await provider.get_cameras()
    
    # Get WebRTC stream
    stream_service = get_stream_service()
    stream_info = await stream_service.get_stream(camera_id)
"""

from .adapters import get_vms_provider, VMSProvider
from .api.router import router as vms_router
from .config import get_vms_config, get_i2v_config, get_mediamtx_config

__all__ = [
    # Provider
    "get_vms_provider",
    "VMSProvider",
    # Router
    "vms_router",
    # Config
    "get_vms_config",
    "get_i2v_config",
    "get_mediamtx_config",
]

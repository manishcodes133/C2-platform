# VMS Implementation Plan

## Overview

This document outlines the step-by-step implementation plan for the enterprise-grade, provider-agnostic VMS module. The implementation follows a phased approach ensuring backward compatibility while building toward i2V integration and Milestone readiness.

---

## Phase 1: Backend Foundation (Week 1)

### 1.1 Database Models

Create SQLAlchemy models in `backend/app/modules/vms/models/`:

```python
# backend/app/modules/vms/models/__init__.py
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
```

### 1.2 Pydantic Schemas

Create request/response schemas in `backend/app/modules/vms/schemas/`:

- `camera.py` - CameraCreate, CameraUpdate, CameraResponse, CameraStatus
- `event.py` - EventCreate, EventResponse, EventAcknowledge
- `playback.py` - RecordingSegment, PlaybackRequest, ExportRequest
- `stream.py` - StreamUrlResponse, SnapshotResponse

### 1.3 Service Layer

Implement business logic in `backend/app/modules/vms/services/`:

```python
# camera_service.py
class CameraService:
    def __init__(self, db: AsyncSession, provider: VMSProvider):
        self.db = db
        self.provider = provider
    
    async def sync_cameras(self) -> int:
        """Sync cameras from provider to database"""
        
    async def get_cameras(self, group_id: str = None) -> list[CameraResponse]:
        """Get cameras with optional filtering"""
        
    async def get_camera_status(self, camera_id: str) -> CameraStatus:
        """Get real-time status from provider"""
```

### 1.4 Alembic Migration

```bash
alembic revision --autogenerate -m "Add VMS tables"
alembic upgrade head
```

---

## Phase 2: Enhanced Provider Interface (Week 2)

### 2.1 New Provider Base Class

```python
# backend/app/modules/vms/providers/base.py

from abc import ABC, abstractmethod
from datetime import datetime
from typing import Optional
from ..schemas import (
    CameraResponse,
    CameraStatus,
    StreamUrlResponse,
    RecordingSegment,
    ExportJobResponse,
    EventResponse,
    PTZPreset,
    HealthResponse,
)


class VMSProvider(ABC):
    """
    Abstract base class for VMS providers.
    
    Implementations:
    - MockProvider: Development/demo
    - I2VProvider: i2V VMS integration
    - MilestoneProvider: Milestone XProtect (future)
    - ONVIFProvider: Generic ONVIF cameras (future)
    """
    
    provider_name: str = "base"
    
    # ─── Connection ───────────────────────────────────────────
    
    @abstractmethod
    async def connect(self) -> bool:
        """Establish connection to VMS server"""
        ...
    
    @abstractmethod
    async def disconnect(self) -> None:
        """Close connection to VMS server"""
        ...
    
    @abstractmethod
    async def is_connected(self) -> bool:
        """Check if connection is active"""
        ...
    
    # ─── Camera Discovery ─────────────────────────────────────
    
    @abstractmethod
    async def get_cameras(self) -> list[CameraResponse]:
        """Get all cameras from provider"""
        ...
    
    @abstractmethod
    async def get_camera(self, provider_camera_id: str) -> Optional[CameraResponse]:
        """Get single camera by provider ID"""
        ...
    
    @abstractmethod
    async def get_camera_status(self, provider_camera_id: str) -> CameraStatus:
        """Get real-time status of a camera"""
        ...
    
    @abstractmethod
    async def get_all_status(self) -> list[CameraStatus]:
        """Get status of all cameras (batch)"""
        ...
    
    # ─── Live Streaming ───────────────────────────────────────
    
    @abstractmethod
    async def get_stream_url(
        self, 
        provider_camera_id: str,
        protocol: str = "rtsp",  # rtsp, hls, webrtc
        quality: str = "high",   # high, medium, low
    ) -> StreamUrlResponse:
        """Get live stream URL"""
        ...
    
    @abstractmethod
    async def get_snapshot(self, provider_camera_id: str) -> bytes:
        """Capture current frame as JPEG bytes"""
        ...
    
    @abstractmethod
    async def get_snapshot_base64(self, provider_camera_id: str) -> str:
        """Capture current frame as base64 string"""
        ...
    
    # ─── Playback & Recording ─────────────────────────────────
    
    @abstractmethod
    async def get_recordings(
        self,
        provider_camera_id: str,
        start: datetime,
        end: datetime,
    ) -> list[RecordingSegment]:
        """Get available recording segments"""
        ...
    
    @abstractmethod
    async def get_playback_url(
        self,
        provider_camera_id: str,
        start: datetime,
        end: datetime,
    ) -> str:
        """Get playback stream URL for time range"""
        ...
    
    @abstractmethod
    async def export_recording(
        self,
        provider_camera_id: str,
        start: datetime,
        end: datetime,
        format: str = "mp4",
    ) -> ExportJobResponse:
        """Start recording export job"""
        ...
    
    @abstractmethod
    async def get_export_status(self, export_id: str) -> ExportJobResponse:
        """Check export job status"""
        ...
    
    # ─── PTZ Control ──────────────────────────────────────────
    
    @abstractmethod
    async def ptz_move(
        self,
        provider_camera_id: str,
        pan: float = 0,    # -1.0 to 1.0
        tilt: float = 0,   # -1.0 to 1.0
        zoom: float = 0,   # -1.0 to 1.0
    ) -> bool:
        """Continuous PTZ movement"""
        ...
    
    @abstractmethod
    async def ptz_stop(self, provider_camera_id: str) -> bool:
        """Stop PTZ movement"""
        ...
    
    @abstractmethod
    async def ptz_absolute(
        self,
        provider_camera_id: str,
        pan: float,
        tilt: float,
        zoom: float,
    ) -> bool:
        """Move to absolute position"""
        ...
    
    @abstractmethod
    async def ptz_get_presets(self, provider_camera_id: str) -> list[PTZPreset]:
        """Get PTZ presets"""
        ...
    
    @abstractmethod
    async def ptz_goto_preset(
        self, 
        provider_camera_id: str, 
        preset_id: str,
    ) -> bool:
        """Move to preset position"""
        ...
    
    @abstractmethod
    async def ptz_save_preset(
        self,
        provider_camera_id: str,
        preset_name: str,
    ) -> PTZPreset:
        """Save current position as preset"""
        ...
    
    # ─── Events ───────────────────────────────────────────────
    
    @abstractmethod
    async def get_events(
        self,
        limit: int = 50,
        provider_camera_id: Optional[str] = None,
        event_type: Optional[str] = None,
        since: Optional[datetime] = None,
    ) -> list[EventResponse]:
        """Get events with filtering"""
        ...
    
    @abstractmethod
    async def acknowledge_event(
        self, 
        event_id: str, 
        user_id: str,
    ) -> bool:
        """Acknowledge an event"""
        ...
    
    @abstractmethod
    async def subscribe_events(
        self,
        callback: callable,
        event_types: list[str] = None,
    ) -> str:
        """Subscribe to real-time events, returns subscription ID"""
        ...
    
    @abstractmethod
    async def unsubscribe_events(self, subscription_id: str) -> bool:
        """Unsubscribe from events"""
        ...
    
    # ─── Health & Diagnostics ─────────────────────────────────
    
    @abstractmethod
    async def health_check(self) -> HealthResponse:
        """Get VMS system health"""
        ...
    
    @abstractmethod
    async def get_storage_info(self) -> dict:
        """Get storage utilization"""
        ...
```

### 2.2 I2V Provider Implementation

```python
# backend/app/modules/vms/providers/i2v_provider.py

import httpx
from datetime import datetime
from typing import Optional
from .base import VMSProvider
from ..schemas import *


class I2VProvider(VMSProvider):
    """
    i2V VMS integration provider.
    
    Implements i2V REST API:
    - GetAllCameras
    - GetAllCameraBasicInfo
    - GetStatusofAllDevices
    - GetSnapshot / GetSnapshotbase64format
    - PTZ APIs
    - LiveUrl
    - EventPlaybackUrl
    - GetExportVideoUrl
    - GenerateEvent
    """
    
    provider_name = "i2v"
    
    def __init__(
        self,
        base_url: str,
        username: str,
        password: str,
        timeout: int = 30,
    ):
        self.base_url = base_url.rstrip("/")
        self.username = username
        self.password = password
        self.timeout = timeout
        self._client: Optional[httpx.AsyncClient] = None
        self._token: Optional[str] = None
    
    async def connect(self) -> bool:
        self._client = httpx.AsyncClient(
            base_url=self.base_url,
            timeout=self.timeout,
        )
        # Authenticate and get token
        response = await self._client.post("/api/auth/login", json={
            "username": self.username,
            "password": self.password,
        })
        if response.status_code == 200:
            self._token = response.json().get("token")
            self._client.headers["Authorization"] = f"Bearer {self._token}"
            return True
        return False
    
    async def get_cameras(self) -> list[CameraResponse]:
        response = await self._client.get("/api/cameras/GetAllCameras")
        cameras = response.json()
        return [self._map_camera(c) for c in cameras]
    
    async def get_camera_status(self, provider_camera_id: str) -> CameraStatus:
        response = await self._client.get(
            f"/api/cameras/{provider_camera_id}/status"
        )
        return CameraStatus(**response.json())
    
    async def get_all_status(self) -> list[CameraStatus]:
        response = await self._client.get("/api/cameras/GetStatusofAllDevices")
        return [CameraStatus(**s) for s in response.json()]
    
    async def get_stream_url(
        self,
        provider_camera_id: str,
        protocol: str = "rtsp",
        quality: str = "high",
    ) -> StreamUrlResponse:
        response = await self._client.post(
            f"/api/cameras/{provider_camera_id}/LiveUrl",
            json={"protocol": protocol, "quality": quality}
        )
        data = response.json()
        return StreamUrlResponse(
            url=data["url"],
            protocol=protocol,
            expires_at=data.get("expires_at"),
        )
    
    async def get_snapshot(self, provider_camera_id: str) -> bytes:
        response = await self._client.get(
            f"/api/cameras/{provider_camera_id}/GetSnapshot"
        )
        return response.content
    
    async def get_snapshot_base64(self, provider_camera_id: str) -> str:
        response = await self._client.get(
            f"/api/cameras/{provider_camera_id}/GetSnapshotbase64format"
        )
        return response.json()["base64"]
    
    async def get_playback_url(
        self,
        provider_camera_id: str,
        start: datetime,
        end: datetime,
    ) -> str:
        response = await self._client.post(
            f"/api/cameras/{provider_camera_id}/EventPlaybackUrl",
            json={
                "start": start.isoformat(),
                "end": end.isoformat(),
            }
        )
        return response.json()["url"]
    
    async def export_recording(
        self,
        provider_camera_id: str,
        start: datetime,
        end: datetime,
        format: str = "mp4",
    ) -> ExportJobResponse:
        response = await self._client.post(
            "/api/recordings/GetExportVideoUrl",
            json={
                "camera_id": provider_camera_id,
                "start": start.isoformat(),
                "end": end.isoformat(),
                "format": format,
            }
        )
        return ExportJobResponse(**response.json())
    
    async def ptz_move(
        self,
        provider_camera_id: str,
        pan: float = 0,
        tilt: float = 0,
        zoom: float = 0,
    ) -> bool:
        response = await self._client.post(
            f"/api/cameras/{provider_camera_id}/ptz/move",
            json={"pan": pan, "tilt": tilt, "zoom": zoom}
        )
        return response.status_code == 200
    
    # ... implement remaining methods ...
    
    def _map_camera(self, data: dict) -> CameraResponse:
        """Map i2V camera response to our schema"""
        return CameraResponse(
            provider_camera_id=data["id"],
            name=data["name"],
            location=data.get("location"),
            is_ptz=data.get("ptz_enabled", False),
            status=data.get("status", "unknown"),
            stream_url=data.get("rtsp_url"),
            resolution=data.get("resolution"),
            codec=data.get("codec"),
            lat=data.get("latitude"),
            lon=data.get("longitude"),
            metadata=data,
        )
```

### 2.3 Provider Factory

```python
# backend/app/modules/vms/providers/__init__.py

from typing import Optional
from functools import lru_cache
from .base import VMSProvider
from .mock_provider import MockProvider
from .i2v_provider import I2VProvider
from .milestone_provider import MilestoneProvider
from ...config import settings


@lru_cache()
def get_vms_provider() -> VMSProvider:
    """
    Factory function for VMS provider.
    
    Reads VMS_PROVIDER from environment:
    - "mock" (default): MockProvider for development
    - "i2v": I2VProvider for i2V VMS
    - "milestone": MilestoneProvider for Milestone XProtect
    """
    provider_type = settings.VMS_PROVIDER.lower()
    
    if provider_type == "i2v":
        return I2VProvider(
            base_url=settings.I2V_BASE_URL,
            username=settings.I2V_USERNAME,
            password=settings.I2V_PASSWORD,
        )
    elif provider_type == "milestone":
        return MilestoneProvider(
            host=settings.MILESTONE_HOST,
            username=settings.MILESTONE_USERNAME,
            password=settings.MILESTONE_PASSWORD,
        )
    else:
        return MockProvider()


__all__ = [
    "VMSProvider",
    "MockProvider",
    "I2VProvider",
    "MilestoneProvider",
    "get_vms_provider",
]
```

---

## Phase 3: Streaming Infrastructure (Week 3)

### 3.1 MediaMTX Integration

Add to `docker-compose.yml`:

```yaml
mediamtx:
  image: bluenviron/mediamtx:latest
  ports:
    - "8554:8554"   # RTSP
    - "8889:8889"   # WebRTC
    - "8888:8888"   # HLS
  environment:
    - MTX_PROTOCOLS=tcp,udp
    - MTX_WEBRTCADDRESS=:8889
    - MTX_HLSADDRESS=:8888
  volumes:
    - ./mediamtx.yml:/mediamtx.yml
```

### 3.2 Stream Proxy Service

```python
# backend/app/modules/vms/services/stream_service.py

import httpx
from typing import Optional


class StreamService:
    """
    Manages stream proxying through MediaMTX.
    
    Flow:
    1. Frontend requests stream URL
    2. Service gets RTSP URL from provider
    3. Service registers stream with MediaMTX
    4. Returns WebRTC/HLS URL to frontend
    """
    
    def __init__(self, mediamtx_api: str = "http://mediamtx:9997"):
        self.mediamtx_api = mediamtx_api
    
    async def get_webrtc_url(
        self,
        camera_id: str,
        rtsp_url: str,
    ) -> str:
        """
        Register RTSP stream with MediaMTX and return WebRTC URL.
        """
        # Register the RTSP source
        async with httpx.AsyncClient() as client:
            await client.post(
                f"{self.mediamtx_api}/v3/config/paths/add/{camera_id}",
                json={
                    "source": rtsp_url,
                    "sourceOnDemand": True,
                }
            )
        
        # Return WebRTC URL
        return f"http://localhost:8889/{camera_id}"
    
    async def get_hls_url(
        self,
        camera_id: str,
        rtsp_url: str,
    ) -> str:
        """Register stream and return HLS URL"""
        await self.get_webrtc_url(camera_id, rtsp_url)
        return f"http://localhost:8888/{camera_id}"
```

---

## Phase 4: WebSocket Events (Week 3)

### 4.1 Event Broadcaster

```python
# backend/app/modules/vms/websocket/event_broadcaster.py

import asyncio
import json
from typing import Set
from fastapi import WebSocket
from ..providers import get_vms_provider


class EventBroadcaster:
    """
    Manages WebSocket connections and broadcasts VMS events.
    """
    
    def __init__(self):
        self.connections: Set[WebSocket] = set()
        self._running = False
    
    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.connections.add(websocket)
    
    def disconnect(self, websocket: WebSocket):
        self.connections.discard(websocket)
    
    async def broadcast(self, event: dict):
        """Send event to all connected clients"""
        message = json.dumps(event)
        disconnected = set()
        
        for ws in self.connections:
            try:
                await ws.send_text(message)
            except:
                disconnected.add(ws)
        
        self.connections -= disconnected
    
    async def start_polling(self, interval: int = 5):
        """Poll provider for new events and broadcast"""
        self._running = True
        provider = get_vms_provider()
        last_event_time = None
        
        while self._running:
            try:
                events = await provider.get_events(
                    limit=10,
                    since=last_event_time,
                )
                for event in events:
                    await self.broadcast({
                        "type": "vms.event",
                        "payload": event.dict(),
                    })
                    last_event_time = event.timestamp
            except Exception as e:
                print(f"Event polling error: {e}")
            
            await asyncio.sleep(interval)
    
    def stop_polling(self):
        self._running = False


# Singleton instance
event_broadcaster = EventBroadcaster()
```

### 4.2 WebSocket Route

```python
# backend/app/modules/vms/api/websocket_router.py

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from ..websocket.event_broadcaster import event_broadcaster

router = APIRouter(prefix="/ws/vms", tags=["vms-websocket"])


@router.websocket("/events")
async def vms_events_websocket(websocket: WebSocket):
    await event_broadcaster.connect(websocket)
    try:
        while True:
            # Keep connection alive, handle client messages if needed
            data = await websocket.receive_text()
            # Could handle subscription filters here
    except WebSocketDisconnect:
        event_broadcaster.disconnect(websocket)
```

---

## Phase 5: Frontend Restructure (Week 4)

### 5.1 TypeScript Types

```typescript
// frontend/src/modules/vms/types/camera.ts

export interface Camera {
  id: string;
  provider: string;
  providerCameraId: string;
  name: string;
  groupId: string | null;
  groupName: string | null;
  location: string;
  isPtz: boolean;
  isRecording: boolean;
  status: CameraStatus;
  streamUrl: string | null;
  resolution: string | null;
  codec: string | null;
  lat: number | null;
  lon: number | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export type CameraStatus = 'online' | 'offline' | 'error' | 'unknown';

export interface CameraGroup {
  id: string;
  name: string;
  description: string | null;
  location: string | null;
  parentGroupId: string | null;
  cameras: Camera[];
}

export interface CameraStatusUpdate {
  cameraId: string;
  status: CameraStatus;
  isRecording: boolean;
  lastSeen: string;
}
```

### 5.2 WebSocket Hook

```typescript
// frontend/src/modules/vms/hooks/useVmsWebSocket.ts

import { useEffect, useRef, useCallback } from 'react';
import { useVmsStore } from '../store';

type EventHandler = (event: VMSEvent) => void;

export function useVmsWebSocket() {
  const wsRef = useRef<WebSocket | null>(null);
  const updateCameraStatus = useVmsStore((s) => s.updateCameraStatus);
  const addEvent = useVmsStore((s) => s.addEvent);

  const connect = useCallback(() => {
    const ws = new WebSocket(`ws://${window.location.host}/ws/vms/events`);
    
    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      
      switch (data.type) {
        case 'vms.event':
          addEvent(data.payload);
          break;
        case 'vms.status':
          updateCameraStatus(data.payload);
          break;
      }
    };
    
    ws.onclose = () => {
      // Reconnect after delay
      setTimeout(connect, 5000);
    };
    
    wsRef.current = ws;
  }, [addEvent, updateCameraStatus]);

  useEffect(() => {
    connect();
    return () => wsRef.current?.close();
  }, [connect]);

  return wsRef.current;
}
```

### 5.3 Video Player Component

```typescript
// frontend/src/modules/vms/components/player/LivePlayer.tsx

import { useEffect, useRef, useState } from 'react';
import { useTheme } from '../../../../context/ThemeContext';

interface LivePlayerProps {
  streamUrl: string;
  cameraId: string;
  autoPlay?: boolean;
  muted?: boolean;
  onError?: (error: Error) => void;
}

export function LivePlayer({
  streamUrl,
  cameraId,
  autoPlay = true,
  muted = true,
  onError,
}: LivePlayerProps) {
  const { theme } = useTheme();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!videoRef.current || !streamUrl) return;

    const video = videoRef.current;
    
    // For WebRTC streams
    if (streamUrl.includes('webrtc')) {
      // Initialize WebRTC connection
      initWebRTC(streamUrl, video);
    }
    // For HLS streams
    else if (streamUrl.endsWith('.m3u8') || streamUrl.includes('hls')) {
      import('hls.js').then(({ default: Hls }) => {
        if (Hls.isSupported()) {
          const hls = new Hls();
          hls.loadSource(streamUrl);
          hls.attachMedia(video);
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            setLoading(false);
            if (autoPlay) video.play();
          });
          hls.on(Hls.Events.ERROR, (_, data) => {
            setError(data.details);
            onError?.(new Error(data.details));
          });
        }
      });
    }
  }, [streamUrl, autoPlay, onError]);

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      {loading && (
        <div style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: theme.colors.surface,
        }}>
          Loading stream...
        </div>
      )}
      {error && (
        <div style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: theme.colors.surface,
          color: theme.colors.danger,
        }}>
          {error}
        </div>
      )}
      <video
        ref={videoRef}
        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
        muted={muted}
        playsInline
      />
    </div>
  );
}

async function initWebRTC(url: string, video: HTMLVideoElement) {
  // WebRTC initialization logic
  // This would connect to MediaMTX WebRTC endpoint
}
```

---

## Phase 6: New Pages (Week 5)

### 6.1 Route Configuration

```typescript
// Add to frontend/src/App.tsx

const VMSDashboardPage = lazy(() => import("./modules/vms/pages/VMSDashboardPage"));
const CameraDetailPage = lazy(() => import("./modules/vms/pages/CameraDetailPage"));
const PlaybackPage = lazy(() => import("./modules/vms/pages/PlaybackPage"));
const EventCenterPage = lazy(() => import("./modules/vms/pages/EventCenterPage"));
const CameraMapPage = lazy(() => import("./modules/vms/pages/CameraMapPage"));
const VMSSettingsPage = lazy(() => import("./modules/vms/pages/VMSSettingsPage"));

// In Routes:
<Route path="/vms" element={<ProtectedRoute requiredRoles={["ADMIN", "OPERATOR"]}><VMSLayout /></ProtectedRoute>}>
  <Route index element={<Navigate to="dashboard" replace />} />
  <Route path="dashboard" element={<VMSDashboardPage />} />
  <Route path="cameras/:cameraId" element={<CameraDetailPage />} />
  <Route path="playback" element={<PlaybackPage />} />
  <Route path="playback/:cameraId" element={<PlaybackPage />} />
  <Route path="events" element={<EventCenterPage />} />
  <Route path="map" element={<CameraMapPage />} />
  <Route path="settings" element={<VMSSettingsPage />} />
</Route>
```

### 6.2 VMS Navigation

```typescript
// frontend/src/modules/vms/components/layout/VMSNavigation.tsx

export const VMS_NAV_ITEMS = [
  { path: '/vms/dashboard', label: 'Live View', icon: Video },
  { path: '/vms/playback', label: 'Playback', icon: History },
  { path: '/vms/events', label: 'Events', icon: Bell },
  { path: '/vms/map', label: 'Camera Map', icon: Map },
  { path: '/vms/settings', label: 'Settings', icon: Settings },
];
```

---

## Environment Configuration

Add to `.env`:

```env
# VMS Provider Configuration
VMS_PROVIDER=mock  # mock, i2v, milestone

# i2V Configuration
I2V_BASE_URL=http://i2v-server:8080
I2V_USERNAME=admin
I2V_PASSWORD=secret

# Milestone Configuration (future)
MILESTONE_HOST=milestone-server
MILESTONE_USERNAME=admin
MILESTONE_PASSWORD=secret

# MediaMTX Configuration
MEDIAMTX_API_URL=http://mediamtx:9997
MEDIAMTX_RTSP_PORT=8554
MEDIAMTX_WEBRTC_PORT=8889
MEDIAMTX_HLS_PORT=8888
```

---

## Testing Strategy

### Unit Tests
- Provider interface compliance
- Service layer logic
- Schema validation

### Integration Tests
- API endpoints with mock provider
- WebSocket event flow
- Stream proxy registration

### E2E Tests
- Camera grid rendering
- PTZ control flow
- Playback timeline
- Event acknowledgment

---

## Milestone Readiness Checklist

When Milestone integration is needed:

1. [ ] Implement `MilestoneProvider` extending `VMSProvider`
2. [ ] Add Milestone SDK dependency
3. [ ] Configure connection settings in `.env`
4. [ ] Set `VMS_PROVIDER=milestone`
5. [ ] No frontend changes required

The provider abstraction ensures:
- ✅ Same API endpoints
- ✅ Same WebSocket events
- ✅ Same stream URLs (via MediaMTX)
- ✅ Same frontend components
- ✅ Zero UI modifications

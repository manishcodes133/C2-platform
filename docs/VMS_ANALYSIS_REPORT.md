# C2 Platform VMS Analysis Report

## Executive Summary

This document provides a comprehensive analysis of the existing VMS (Video Management System) implementation within the C2 Platform, identifying gaps, technical debt, and providing a complete refactor plan for enterprise-grade, multi-provider VMS support.

**Target Architecture:** Provider-agnostic VMS supporting i2V immediately, Milestone XProtect in the future, and additional providers (ONVIF, Genetec, Hikvision, Dahua) without frontend changes.

---

## PHASE 1: Current Architecture Analysis

### 1.1 Backend Analysis

#### Existing Structure
```
backend/app/modules/vms/
├── adapters/
│   ├── __init__.py          # Provider factory
│   ├── provider.py          # Abstract VMSProvider interface
│   ├── mock_provider.py     # Development mock (50 cameras)
│   └── milestone_provider.py # Placeholder (NotImplementedError)
├── api/
│   └── router.py            # FastAPI routes under /api/vms
├── models/                  # EMPTY - no database models
├── schemas/                 # EMPTY - no Pydantic schemas
├── services/                # EMPTY - no service layer
└── __init__.py
```

#### Current Provider Interface (`VMSProvider`)
| Method | Status | Notes |
|--------|--------|-------|
| `get_cameras()` | ✅ | Returns all cameras |
| `get_camera(id)` | ✅ | Single camera lookup |
| `get_live_stream(id)` | ✅ | Returns mock URL/token |
| `get_recordings(id, start, end)` | ✅ | Mock segments |
| `ptz(id, action, **kwargs)` | ✅ | Basic pan/tilt/zoom |
| `get_events(limit)` | ✅ | Recent events |
| `acknowledge_event(id, user_id)` | ✅ | Mark event acknowledged |
| `health_check()` | ✅ | System health metrics |

#### Missing Provider Methods for i2V/Milestone
| Method | Priority | i2V API |
|--------|----------|---------|
| `get_camera_status(id)` | HIGH | GetStatusofAllDevices |
| `get_all_status()` | HIGH | GetStatusofAllDevices |
| `get_snapshot(id)` | HIGH | GetSnapshot |
| `get_snapshot_base64(id)` | HIGH | GetSnapshotbase64format |
| `get_playback_url(id, start, end)` | HIGH | EventPlaybackUrl |
| `get_export_url(id, start, end)` | HIGH | GetExportVideoUrl |
| `generate_event(params)` | MEDIUM | GenerateEvent |
| `get_presets(id)` | MEDIUM | PTZ preset listing |
| `set_preset(id, preset)` | MEDIUM | PTZ preset save |
| `get_patrol_tours(id)` | LOW | Guard tour listing |

#### Current API Endpoints
| Endpoint | Method | Status | Notes |
|----------|--------|--------|-------|
| `/api/vms/cameras` | GET | ✅ | List all |
| `/api/vms/cameras/{id}` | GET | ✅ | Single camera |
| `/api/vms/cameras/{id}/live` | POST | ✅ | Stream URL |
| `/api/vms/cameras/{id}/recordings` | GET | ✅ | Recording segments |
| `/api/vms/cameras/{id}/ptz` | POST | ✅ | PTZ control |
| `/api/vms/events` | GET | ✅ | List events |
| `/api/vms/events/{id}/acknowledge` | POST | ✅ | Acknowledge event |
| `/api/vms/incidents` | GET | ⚠️ | Directly imports mock data |
| `/api/vms/dashboard` | GET | ✅ | Health + recent events |
| `/api/vms/health` | GET | ✅ | System health |
| `/api/vms/groups` | GET | ⚠️ | Directly imports mock data |

#### Critical Backend Issues

1. **No Database Models**
   - Cameras exist only in mock memory
   - No persistence of camera configuration
   - No audit trail for events/incidents
   - No user-camera permissions

2. **No Service Layer**
   - Business logic mixed in routes/provider
   - No caching layer
   - No transaction management
   - No error handling patterns

3. **Tight Coupling to Mock Provider**
   - `router.py` imports `_INCIDENTS` directly from mock
   - `router.py` imports `GROUPS` directly from mock
   - Provider switch would break these endpoints

4. **No WebSocket Support**
   - Events require polling
   - No real-time camera status updates
   - No live event push

5. **No Stream Transcoding Layer**
   - Frontend cannot consume RTSP directly
   - Missing MediaMTX/WebRTC integration
   - No stream health monitoring

6. **No Authentication on VMS Routes**
   - No RBAC for camera access
   - No per-camera permissions
   - No audit logging

---

### 1.2 Frontend Analysis

#### Existing Structure
```
frontend/src/modules/vms/
├── api.ts                     # Axios API calls + types
├── components/
│   ├── CameraTile.tsx         # Individual camera tile
│   ├── CameraListPanel.tsx    # Left sidebar camera list
│   ├── PTZPanel.tsx           # Floating PTZ controls
│   └── PlaybackDrawer.tsx     # Right drawer for playback
├── pages/
│   └── VMSDashboardPage.tsx   # Main dashboard (single page)
├── store/
│   └── vmsStore.ts            # Zustand state
├── services/                  # EMPTY
└── types/                     # EMPTY
```

#### Component Dependency Graph
```
VMSDashboardPage
├── AppLayout
├── PageContainer
├── CameraListPanel
│   └── useVmsStore (search, filter, favorites)
├── CameraTile (×n)
│   └── useVmsStore (favorites, priority, recording, mute, quality)
├── PTZPanel (conditional)
│   └── VMSCamera type
└── PlaybackDrawer (conditional)
    └── VMSCamera type
```

#### Current State Management (Zustand)
| State | Persisted | Notes |
|-------|-----------|-------|
| `layout` | ✅ | Grid layout (1×1 to 5×5) |
| `maximizedCameraId` | ❌ | Fullscreen camera |
| `cameraOrder` | ❌ | Drag reorder |
| `favoriteIds` | ✅ | Pinned cameras |
| `priorityIds` | ✅ | High-priority cameras |
| `savedLayouts` | ✅ | Video wall presets |
| `autoRotateInterval` | ✅ | Layout rotation timing |
| `ptzCameraId` | ❌ | Open PTZ panel |
| `playbackCameraId` | ❌ | Open playback drawer |
| `streamQuality` | ❌ | Per-camera quality |
| `manualRecording` | ❌ | Client-side only |
| `mutedCameras` | ❌ | Client-side audio mute |

#### Critical Frontend Issues

1. **No Real Video Streaming**
   - Camera tiles show placeholder images
   - No video player integration (HLS/WebRTC)
   - No adaptive bitrate streaming

2. **No Separate Pages**
   - Everything in single VMSDashboardPage
   - Missing: Camera Detail, Playback, Events, Map pages

3. **No Type Safety**
   - `types/` directory empty
   - Inline type definitions scattered
   - No shared interfaces with backend

4. **No Service Abstraction**
   - API calls directly in components
   - No retry/caching logic
   - No offline handling

5. **Mock Data Leakage**
   - Playback timeline events generated client-side
   - PTZ commands only console.log
   - Snapshot/export buttons non-functional

6. **No WebSocket Integration**
   - 10-second polling for dashboard refresh
   - No real-time event updates
   - High latency for alert awareness

7. **Missing UI Features**
   - No camera map view
   - No incident management
   - No recording schedules
   - No storage management
   - No user permissions UI

---

## PHASE 2: Gap Analysis

### Backend Gaps

| Gap | Impact | Priority | Effort |
|-----|--------|----------|--------|
| No database models | Cannot persist any data | CRITICAL | 3 days |
| No service layer | Business logic scattered | HIGH | 2 days |
| Direct mock imports in router | Provider switch breaks app | HIGH | 1 day |
| No WebSocket for events | Poor UX, polling overhead | HIGH | 2 days |
| No stream proxy | No video playback | CRITICAL | 3 days |
| No authentication | Security risk | CRITICAL | 1 day |
| Missing i2V API methods | Cannot integrate | HIGH | 3 days |
| No caching | Performance issues | MEDIUM | 1 day |
| No audit logging | Compliance gap | MEDIUM | 1 day |

### Frontend Gaps

| Gap | Impact | Priority | Effort |
|-----|--------|----------|--------|
| No video player | Core feature missing | CRITICAL | 2 days |
| Single-page everything | Poor UX, navigation | HIGH | 3 days |
| No TypeScript types | Maintenance burden | MEDIUM | 1 day |
| No service layer | Code duplication | MEDIUM | 1 day |
| No WebSocket client | Manual refresh needed | HIGH | 1 day |
| No camera map | Missing feature | MEDIUM | 2 days |
| No incident management | Missing feature | MEDIUM | 2 days |
| Mock playback data | Non-functional | HIGH | 1 day |

---

## PHASE 3: Refactor Plan

### 3.1 New Backend Architecture

```
backend/app/modules/vms/
├── api/
│   ├── __init__.py
│   ├── router.py              # Main router (cameras, events)
│   ├── playback_router.py     # Playback endpoints
│   ├── stream_router.py       # Stream proxy endpoints
│   └── admin_router.py        # Admin configuration
├── providers/
│   ├── __init__.py            # Provider factory
│   ├── base.py                # Abstract VMSProvider
│   ├── i2v_provider.py        # i2V implementation
│   ├── milestone_provider.py  # Milestone implementation
│   ├── mock_provider.py       # Development mock
│   └── onvif_provider.py      # Future: ONVIF generic
├── services/
│   ├── __init__.py
│   ├── camera_service.py      # Camera CRUD + status
│   ├── event_service.py       # Event management
│   ├── playback_service.py    # Recording retrieval
│   ├── stream_service.py      # Stream proxy/transcoding
│   └── snapshot_service.py    # Snapshot capture/storage
├── models/
│   ├── __init__.py
│   ├── camera.py              # Camera ORM model
│   ├── camera_event.py        # Event ORM model
│   ├── camera_group.py        # Group ORM model
│   ├── snapshot.py            # Snapshot ORM model
│   ├── recording_export.py    # Export jobs ORM
│   └── user_camera_permission.py
├── schemas/
│   ├── __init__.py
│   ├── camera.py              # Pydantic schemas
│   ├── event.py
│   ├── playback.py
│   └── stream.py
├── websocket/
│   ├── __init__.py
│   └── event_broadcaster.py   # Real-time event push
├── utils/
│   ├── __init__.py
│   ├── stream_transcoder.py   # RTSP → WebRTC via MediaMTX
│   └── cache.py               # Redis caching helpers
└── __init__.py
```

### 3.2 Enhanced Provider Interface

```python
class VMSProvider(ABC):
    """
    Abstract VMS provider interface.
    Implement for each VMS backend (i2V, Milestone, ONVIF, etc.)
    """
    
    # ─── Camera Management ───
    @abstractmethod
    async def get_cameras(self) -> list[CameraSchema]: ...
    
    @abstractmethod
    async def get_camera(self, camera_id: str) -> CameraSchema | None: ...
    
    @abstractmethod
    async def get_camera_status(self, camera_id: str) -> CameraStatusSchema: ...
    
    @abstractmethod
    async def get_all_status(self) -> list[CameraStatusSchema]: ...
    
    # ─── Streaming ───
    @abstractmethod
    async def get_stream_url(self, camera_id: str, quality: str = "high") -> StreamUrlSchema: ...
    
    @abstractmethod
    async def get_snapshot(self, camera_id: str) -> bytes: ...
    
    @abstractmethod
    async def get_snapshot_base64(self, camera_id: str) -> str: ...
    
    # ─── Playback ───
    @abstractmethod
    async def get_playback_url(self, camera_id: str, start: datetime, end: datetime) -> str: ...
    
    @abstractmethod
    async def get_recordings(self, camera_id: str, start: datetime, end: datetime) -> list[RecordingSegment]: ...
    
    @abstractmethod
    async def export_recording(self, camera_id: str, start: datetime, end: datetime) -> ExportJobSchema: ...
    
    # ─── PTZ ───
    @abstractmethod
    async def ptz_move(self, camera_id: str, pan: float, tilt: float, zoom: float) -> bool: ...
    
    @abstractmethod
    async def ptz_stop(self, camera_id: str) -> bool: ...
    
    @abstractmethod
    async def ptz_goto_preset(self, camera_id: str, preset_id: str) -> bool: ...
    
    @abstractmethod
    async def ptz_save_preset(self, camera_id: str, preset_name: str) -> str: ...
    
    @abstractmethod
    async def ptz_get_presets(self, camera_id: str) -> list[PTZPresetSchema]: ...
    
    # ─── Events ───
    @abstractmethod
    async def get_events(self, limit: int = 50, camera_id: str | None = None) -> list[EventSchema]: ...
    
    @abstractmethod
    async def acknowledge_event(self, event_id: str, user_id: str) -> bool: ...
    
    @abstractmethod
    async def generate_event(self, event: CreateEventSchema) -> EventSchema: ...
    
    # ─── Health ───
    @abstractmethod
    async def health_check(self) -> HealthSchema: ...
```

### 3.3 Database Schema

```sql
-- Cameras (provider-agnostic)
CREATE TABLE vms_cameras (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider VARCHAR(50) NOT NULL,           -- 'i2v', 'milestone', 'mock'
    provider_camera_id VARCHAR(255) NOT NULL, -- ID in the external VMS
    name VARCHAR(255) NOT NULL,
    group_id UUID REFERENCES vms_camera_groups(id),
    location VARCHAR(255),
    is_ptz BOOLEAN DEFAULT FALSE,
    is_recording BOOLEAN DEFAULT FALSE,
    status VARCHAR(20) DEFAULT 'unknown',    -- online, offline, error
    stream_url TEXT,                         -- Proxied stream URL
    resolution VARCHAR(20),
    codec VARCHAR(20),
    lat DOUBLE PRECISION,
    lon DOUBLE PRECISION,
    metadata JSONB DEFAULT '{}',             -- Provider-specific data
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(provider, provider_camera_id)
);

-- Camera Groups
CREATE TABLE vms_camera_groups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    description TEXT,
    location VARCHAR(255),
    parent_group_id UUID REFERENCES vms_camera_groups(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Camera Events
CREATE TABLE vms_camera_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    camera_id UUID REFERENCES vms_cameras(id) ON DELETE CASCADE,
    event_type VARCHAR(50) NOT NULL,
    severity VARCHAR(20) NOT NULL,           -- critical, high, medium, low, info
    title VARCHAR(255) NOT NULL,
    message TEXT,
    timestamp TIMESTAMP WITH TIME ZONE NOT NULL,
    acknowledged BOOLEAN DEFAULT FALSE,
    acknowledged_by UUID REFERENCES users(id),
    acknowledged_at TIMESTAMP WITH TIME ZONE,
    payload JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Snapshots
CREATE TABLE vms_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    camera_id UUID REFERENCES vms_cameras(id) ON DELETE CASCADE,
    image_url TEXT NOT NULL,
    thumbnail_url TEXT,
    captured_at TIMESTAMP WITH TIME ZONE NOT NULL,
    captured_by UUID REFERENCES users(id),
    event_id UUID REFERENCES vms_camera_events(id),
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Recording Export Jobs
CREATE TABLE vms_recording_exports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    camera_id UUID REFERENCES vms_cameras(id) ON DELETE CASCADE,
    start_time TIMESTAMP WITH TIME ZONE NOT NULL,
    end_time TIMESTAMP WITH TIME ZONE NOT NULL,
    status VARCHAR(20) DEFAULT 'pending',    -- pending, processing, completed, failed
    export_url TEXT,
    file_size_bytes BIGINT,
    requested_by UUID REFERENCES users(id),
    completed_at TIMESTAMP WITH TIME ZONE,
    error_message TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- User Camera Permissions
CREATE TABLE vms_user_camera_permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    camera_id UUID REFERENCES vms_cameras(id) ON DELETE CASCADE,
    can_view BOOLEAN DEFAULT TRUE,
    can_ptz BOOLEAN DEFAULT FALSE,
    can_playback BOOLEAN DEFAULT FALSE,
    can_export BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, camera_id)
);

-- Incidents
CREATE TABLE vms_incidents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title VARCHAR(255) NOT NULL,
    description TEXT,
    severity VARCHAR(20) NOT NULL,           -- critical, high, medium, low
    status VARCHAR(20) DEFAULT 'open',       -- open, investigating, resolved, closed
    assigned_to UUID REFERENCES users(id),
    created_by UUID REFERENCES users(id),
    resolved_at TIMESTAMP WITH TIME ZONE,
    closed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Incident-Camera Links
CREATE TABLE vms_incident_cameras (
    incident_id UUID REFERENCES vms_incidents(id) ON DELETE CASCADE,
    camera_id UUID REFERENCES vms_cameras(id) ON DELETE CASCADE,
    PRIMARY KEY (incident_id, camera_id)
);

-- Incident Notes
CREATE TABLE vms_incident_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    incident_id UUID REFERENCES vms_incidents(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
```

### 3.4 New Frontend Architecture

```
frontend/src/modules/vms/
├── api/
│   ├── index.ts               # Exports all API functions
│   ├── cameras.ts             # Camera API calls
│   ├── events.ts              # Event API calls
│   ├── playback.ts            # Playback API calls
│   ├── stream.ts              # Stream URL API
│   └── websocket.ts           # WebSocket client
├── components/
│   ├── camera/
│   │   ├── CameraGrid.tsx     # Grid container
│   │   ├── CameraTile.tsx     # Individual tile
│   │   ├── CameraTree.tsx     # Hierarchical tree
│   │   ├── CameraDetail.tsx   # Detail panel
│   │   └── CameraStatus.tsx   # Status badge
│   ├── player/
│   │   ├── LivePlayer.tsx     # HLS/WebRTC live player
│   │   ├── PlaybackPlayer.tsx # Playback with timeline
│   │   └── Timeline.tsx       # Scrubber timeline
│   ├── ptz/
│   │   ├── PTZPanel.tsx       # Full PTZ controls
│   │   └── PTZJoystick.tsx    # Joystick component
│   ├── events/
│   │   ├── EventList.tsx      # Event list
│   │   ├── EventCard.tsx      # Single event
│   │   └── EventFilter.tsx    # Filter controls
│   ├── incidents/
│   │   ├── IncidentList.tsx
│   │   ├── IncidentDetail.tsx
│   │   └── IncidentForm.tsx
│   ├── map/
│   │   ├── CameraMap.tsx      # Leaflet map with cameras
│   │   └── CameraMarker.tsx   # Map marker component
│   └── layout/
│       ├── VMSLayout.tsx      # VMS-specific layout
│       ├── StatusBar.tsx      # Global status bar
│       └── Sidebar.tsx        # VMS navigation
├── pages/
│   ├── VMSDashboardPage.tsx   # Main surveillance dashboard
│   ├── CameraDetailPage.tsx   # Single camera view
│   ├── PlaybackPage.tsx       # Recording playback
│   ├── EventCenterPage.tsx    # Event management
│   ├── IncidentPage.tsx       # Incident management
│   ├── CameraMapPage.tsx      # Geographic view
│   └── SettingsPage.tsx       # VMS configuration
├── store/
│   ├── index.ts
│   ├── cameraStore.ts         # Camera state
│   ├── eventStore.ts          # Event state
│   ├── uiStore.ts             # UI state (layout, panels)
│   └── playbackStore.ts       # Playback state
├── hooks/
│   ├── useCameras.ts          # Camera data hook
│   ├── useEvents.ts           # Event subscription hook
│   ├── useStream.ts           # Stream URL management
│   └── useWebSocket.ts        # WebSocket connection
├── types/
│   ├── index.ts
│   ├── camera.ts
│   ├── event.ts
│   ├── playback.ts
│   └── stream.ts
└── utils/
    ├── formatters.ts          # Date/time formatters
    └── constants.ts           # VMS constants
```

---

## PHASE 4: i2V Integration Plan

### i2V API Mapping

| i2V API | Our Endpoint | Provider Method |
|---------|--------------|-----------------|
| GetAllCameras | GET /cameras | `get_cameras()` |
| GetAllCameraBasicInfo | GET /cameras | `get_cameras()` |
| GetStatusofAllDevices | GET /cameras/status | `get_all_status()` |
| GetSnapshot | GET /cameras/{id}/snapshot | `get_snapshot()` |
| GetSnapshotbase64format | GET /cameras/{id}/snapshot?format=base64 | `get_snapshot_base64()` |
| PTZ APIs | POST /cameras/{id}/ptz | `ptz_*()` methods |
| LiveUrl | POST /cameras/{id}/stream | `get_stream_url()` |
| EventPlaybackUrl | GET /playback/{id}/url | `get_playback_url()` |
| GetExportVideoUrl | POST /exports | `export_recording()` |
| GenerateEvent | POST /events | `generate_event()` |

### i2V Provider Implementation Plan

1. **Authentication**: Implement i2V token-based auth
2. **Camera Sync**: Periodic sync of i2V cameras to local DB
3. **Status Polling**: Background task for status updates
4. **Event Webhook**: Receive push events from i2V
5. **Stream Proxy**: Route i2V RTSP through MediaMTX

---

## PHASE 5: Migration Plan

### Week 1: Database & Core Backend
- [ ] Create database models and migrations
- [ ] Implement service layer
- [ ] Fix router to use services (remove mock imports)
- [ ] Add Pydantic schemas

### Week 2: Provider Enhancement
- [ ] Enhance provider interface
- [ ] Implement I2VProvider
- [ ] Update MockProvider to match new interface
- [ ] Add provider configuration system

### Week 3: Streaming Infrastructure
- [ ] Set up MediaMTX integration
- [ ] Implement stream proxy service
- [ ] Add WebRTC support
- [ ] Test live streaming

### Week 4: Frontend Restructure
- [ ] Create TypeScript types
- [ ] Implement service layer
- [ ] Add WebSocket client
- [ ] Integrate video player

### Week 5: New Pages
- [ ] Camera Detail page
- [ ] Playback page
- [ ] Event Center page
- [ ] Camera Map page

### Week 6: Polish & Testing
- [ ] End-to-end testing
- [ ] Performance optimization
- [ ] Documentation
- [ ] Milestone provider skeleton

---

## Deliverables Checklist

- [x] Current Architecture Analysis (this document)
- [x] Gap Analysis
- [x] Backend Refactor Plan
- [x] Frontend Refactor Plan
- [x] Database Schema Design
- [x] Provider Interface Design
- [x] i2V Integration Plan
- [x] Migration Timeline
- [ ] Implementation (pending approval)

---

## Appendix A: Current Files Reference

### Backend
- `backend/app/modules/vms/adapters/provider.py` - Abstract interface (8 methods)
- `backend/app/modules/vms/adapters/mock_provider.py` - Mock with 50 cameras
- `backend/app/modules/vms/adapters/milestone_provider.py` - Placeholder
- `backend/app/modules/vms/api/router.py` - 10 endpoints

### Frontend
- `frontend/src/modules/vms/api.ts` - 6 API functions, 4 types
- `frontend/src/modules/vms/pages/VMSDashboardPage.tsx` - 450+ lines
- `frontend/src/modules/vms/store/vmsStore.ts` - Zustand with persist
- `frontend/src/modules/vms/components/CameraTile.tsx` - Tile with toolbar
- `frontend/src/modules/vms/components/PTZPanel.tsx` - Direction pad + sliders
- `frontend/src/modules/vms/components/PlaybackDrawer.tsx` - Timeline + controls
- `frontend/src/modules/vms/components/CameraListPanel.tsx` - Searchable list

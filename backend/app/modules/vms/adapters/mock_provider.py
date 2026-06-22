"""
MockVMSProvider — Development/demo VMS provider.

Provides a fully functional mock VMS for development and demos:
- 50 cameras across 5 sectors
- Simulated events (motion, offline, alerts)
- Incidents for testing
- PTZ simulation for 10 cameras
- Recording segments for playback testing

UI is fully usable without any external VMS integration.
"""

import random
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from .provider import VMSProvider


# ──────────────────────────────────────────────────────────────────────────────
# Camera Groups / Sectors
# ──────────────────────────────────────────────────────────────────────────────

GROUPS = [
    {
        "id": "grp-1",
        "name": "Sector Alpha",
        "location": "Northern Perimeter",
        "description": "Northern boundary surveillance",
    },
    {
        "id": "grp-2",
        "name": "Sector Bravo",
        "location": "Eastern Perimeter",
        "description": "Eastern boundary surveillance",
    },
    {
        "id": "grp-3",
        "name": "Sector Charlie",
        "location": "Southern Perimeter",
        "description": "Southern boundary surveillance",
    },
    {
        "id": "grp-4",
        "name": "Sector Delta",
        "location": "Western Perimeter",
        "description": "Western boundary surveillance",
    },
    {
        "id": "grp-5",
        "name": "Command Center",
        "location": "Main Building",
        "description": "Internal facility monitoring",
    },
]


# ──────────────────────────────────────────────────────────────────────────────
# Camera Types
# ──────────────────────────────────────────────────────────────────────────────

_CAMERA_TYPES = [
    "Observation Tower",
    "Perimeter Fence",
    "Gate Checkpoint",
    "Vehicle Lane",
    "Building Entrance",
    "Corridor",
    "Server Room",
    "Parking Area",
    "Loading Dock",
    "Rooftop",
]


# ──────────────────────────────────────────────────────────────────────────────
# Generate Cameras (50 total)
# ──────────────────────────────────────────────────────────────────────────────

def _generate_cameras() -> list[dict]:
    """Generate 50 cameras distributed across 5 sectors."""
    cameras = []
    camera_no = 1
    
    for group in GROUPS:
        for i in range(10):
            camera_type = _CAMERA_TYPES[i % len(_CAMERA_TYPES)]
            
            # 92% online probability
            online = random.random() > 0.08
            
            # PTZ for observation towers only (2 per sector)
            is_ptz = camera_type == "Observation Tower"
            
            cameras.append({
                "id": f"cam-{camera_no:03d}",
                "name": f"{camera_type} {camera_no:03d}",
                "group_id": group["id"],
                "group_name": group["name"],
                "location": group["location"],
                "status": "online" if online else "offline",
                "recording": online and random.random() > 0.10,
                "stream_url": f"/mock/stream/cam-{camera_no:03d}",
                "resolution": random.choice(["1080p", "4K"]),
                "codec": random.choice(["H.264", "H.265"]),
                "ptz_capable": is_ptz,
                "has_audio": random.random() > 0.7,
                "fps": random.choice([25, 30]) if online else 0,
                "lat": 28.5 + random.uniform(-0.5, 0.5),
                "lon": 77.0 + random.uniform(-0.5, 0.5),
            })
            
            camera_no += 1
    
    return cameras


_CAMERAS = _generate_cameras()


# ──────────────────────────────────────────────────────────────────────────────
# Generate Events
# ──────────────────────────────────────────────────────────────────────────────

_EVENT_TYPES = [
    ("motion_detected", "Motion Detected", "MEDIUM"),
    ("perimeter_alert", "Perimeter Alert", "HIGH"),
    ("intrusion_detected", "Intrusion Detected", "CRITICAL"),
    ("camera_offline", "Camera Offline", "LOW"),
    ("camera_online", "Camera Online", "INFO"),
    ("recording_started", "Recording Started", "INFO"),
    ("recording_failure", "Recording Failure", "HIGH"),
    ("analytics_alert", "Analytics Alert", "MEDIUM"),
]


def _generate_events(count: int = 200) -> list[dict]:
    """Generate mock events."""
    now = datetime.now(timezone.utc)
    events = []
    
    for i in range(count):
        event_type = random.choice(_EVENT_TYPES)
        camera = random.choice(_CAMERAS)
        
        events.append({
            "id": str(uuid.uuid4()),
            "type": event_type[0],
            "title": event_type[1],
            "severity": event_type[2],
            "camera_id": camera["id"],
            "camera_name": camera["name"],
            "location": camera["location"],
            "timestamp": (now - timedelta(minutes=i * 3 + random.randint(0, 5))).isoformat(),
            "acknowledged": i > 30,
        })
    
    return events


_EVENTS = _generate_events()


# ──────────────────────────────────────────────────────────────────────────────
# Generate Incidents
# ──────────────────────────────────────────────────────────────────────────────

_INCIDENT_TYPES = [
    "Perimeter Breach",
    "Suspicious Activity",
    "Unauthorized Access",
    "Equipment Tampering",
    "Vehicle Intrusion",
    "Communication Loss",
]

_SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"]
_STATUSES = ["OPEN", "IN_PROGRESS", "RESOLVED"]


def _generate_incidents(count: int = 15) -> list[dict]:
    """Generate mock incidents."""
    now = datetime.now(timezone.utc)
    incidents = []
    
    for i in range(count):
        camera = random.choice(_CAMERAS)
        
        incidents.append({
            "id": f"INC-{1000 + i}",
            "severity": random.choice(_SEVERITIES),
            "camera_id": camera["id"],
            "camera_name": camera["name"],
            "location": camera["location"],
            "title": random.choice(_INCIDENT_TYPES),
            "status": random.choice(_STATUSES),
            "assigned_to": random.choice(["Operator 01", "Operator 02", "Supervisor", None]),
            "created_at": (now - timedelta(hours=i * 2 + random.randint(0, 10))).isoformat(),
        })
    
    return incidents


_INCIDENTS = _generate_incidents()


# ──────────────────────────────────────────────────────────────────────────────
# PTZ Presets
# ──────────────────────────────────────────────────────────────────────────────

_PTZ_PRESETS = {
    "cam-001": [
        {"id": "preset-1", "name": "Home", "is_home": True},
        {"id": "preset-2", "name": "Gate View", "is_home": False},
        {"id": "preset-3", "name": "Perimeter Scan", "is_home": False},
    ],
    "cam-011": [
        {"id": "preset-1", "name": "Home", "is_home": True},
        {"id": "preset-2", "name": "Parking Overview", "is_home": False},
    ],
}


# ──────────────────────────────────────────────────────────────────────────────
# Provider Implementation
# ──────────────────────────────────────────────────────────────────────────────

class MockVMSProvider(VMSProvider):
    """
    Mock VMS provider for development and demos.
    
    Provides 50 cameras, events, incidents, and simulated PTZ.
    No external dependencies - fully functional offline.
    """
    
    provider_name = "mock"
    
    # ─── Camera Management ────────────────────────────────────────────────────
    
    async def get_cameras(self) -> list[dict]:
        """Return all 50 mock cameras."""
        return _CAMERAS
    
    async def get_camera(self, camera_id: str) -> dict | None:
        """Return single camera by ID."""
        return next(
            (c for c in _CAMERAS if c["id"] == camera_id),
            None
        )
    
    async def get_camera_status(self, camera_id: str) -> dict:
        """Return real-time status of a camera."""
        camera = await self.get_camera(camera_id)
        
        if not camera:
            return {
                "camera_id": camera_id,
                "status": "unknown",
                "is_recording": False,
                "is_connected": False,
            }
        
        return {
            "camera_id": camera_id,
            "status": camera["status"],
            "is_recording": camera.get("recording", False),
            "is_connected": camera["status"] == "online",
            "last_seen": datetime.now(timezone.utc).isoformat(),
            "fps": camera.get("fps", 0),
            "bitrate_kbps": random.randint(2000, 8000) if camera["status"] == "online" else 0,
        }
    
    # ─── Live Streaming ───────────────────────────────────────────────────────
    
    async def get_live_stream(self, camera_id: str) -> dict:
        """Return mock stream URL."""
        camera = await self.get_camera(camera_id)
        
        if not camera:
            return {"error": "Camera not found"}
        
        return {
            "camera_id": camera_id,
            "stream_url": camera["stream_url"],
            "protocol": "HLS",
            "token": str(uuid.uuid4()),
            "expires_in": 3600,
        }
    
    async def get_snapshot(self, camera_id: str) -> bytes:
        """Return a placeholder image bytes (mock)."""
        # In real implementation, this would fetch actual snapshot
        # For mock, we return empty bytes (UI would show placeholder)
        return b""
    
    # ─── Playback & Recordings ────────────────────────────────────────────────
    
    async def get_recordings(
        self,
        camera_id: str,
        start: datetime,
        end: datetime,
    ) -> list[dict]:
        """Generate mock recording segments."""
        segments = []
        current = start
        
        while current < end:
            duration = timedelta(minutes=random.randint(15, 45))
            
            segments.append({
                "id": str(uuid.uuid4()),
                "camera_id": camera_id,
                "start": current.isoformat(),
                "end": (current + duration).isoformat(),
                "size_mb": random.randint(500, 2500),
                "has_motion": random.random() > 0.4,
                "has_audio": random.random() > 0.7,
            })
            
            current += duration
        
        return segments
    
    async def get_playback_url(
        self,
        camera_id: str,
        start: datetime,
        end: datetime,
    ) -> str:
        """Return mock playback URL."""
        return f"/mock/playback/{camera_id}?start={start.isoformat()}&end={end.isoformat()}"
    
    async def export_recording(
        self,
        camera_id: str,
        start: datetime,
        end: datetime,
        format: str = "mp4",
    ) -> dict:
        """Create mock export job."""
        export_id = str(uuid.uuid4())
        
        return {
            "id": export_id,
            "camera_id": camera_id,
            "start": start.isoformat(),
            "end": end.isoformat(),
            "format": format,
            "status": "processing",
            "progress_percent": "0",
            "export_url": None,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
    
    # ─── PTZ Control ──────────────────────────────────────────────────────────
    
    async def ptz(self, camera_id: str, action: str, **kwargs) -> dict:
        """Execute mock PTZ command."""
        camera = await self.get_camera(camera_id)
        
        if not camera:
            return {"error": "Camera not found"}
        
        if not camera.get("ptz_capable"):
            return {"error": "Camera does not support PTZ"}
        
        return {
            "camera_id": camera_id,
            "action": action,
            "status": "ok",
            **kwargs,
        }
    
    async def ptz_get_presets(self, camera_id: str) -> list[dict]:
        """Return PTZ presets for a camera."""
        return _PTZ_PRESETS.get(camera_id, [
            {"id": "preset-1", "name": "Home", "is_home": True},
        ])
    
    async def ptz_save_preset(self, camera_id: str, preset_name: str) -> dict:
        """Save a PTZ preset (mock)."""
        preset_id = f"preset-{uuid.uuid4().hex[:8]}"
        
        preset = {
            "id": preset_id,
            "name": preset_name,
            "is_home": False,
        }
        
        # Add to presets if camera has PTZ
        if camera_id not in _PTZ_PRESETS:
            _PTZ_PRESETS[camera_id] = []
        _PTZ_PRESETS[camera_id].append(preset)
        
        return preset
    
    # ─── Events ───────────────────────────────────────────────────────────────
    
    async def get_events(self, limit: int = 50) -> list[dict]:
        """Return recent events."""
        return _EVENTS[:limit]
    
    async def acknowledge_event(self, event_id: str, user_id: str) -> dict:
        """Acknowledge an event."""
        for event in _EVENTS:
            if event["id"] == event_id:
                event["acknowledged"] = True
                return {
                    "id": event_id,
                    "acknowledged": True,
                    "by": user_id,
                }
        
        return {"error": "Event not found"}
    
    async def generate_event(
        self,
        camera_id: str,
        event_type: str,
        severity: str,
        title: str,
        message: Optional[str] = None,
    ) -> dict:
        """Generate a custom event."""
        camera = await self.get_camera(camera_id)
        
        if not camera:
            return {"error": "Camera not found"}
        
        event = {
            "id": str(uuid.uuid4()),
            "type": event_type,
            "title": title,
            "severity": severity,
            "message": message,
            "camera_id": camera_id,
            "camera_name": camera["name"],
            "location": camera["location"],
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "acknowledged": False,
        }
        
        _EVENTS.insert(0, event)
        
        return event
    
    # ─── Health & Diagnostics ─────────────────────────────────────────────────
    
    async def health_check(self) -> dict:
        """Return VMS system health."""
        online = sum(1 for c in _CAMERAS if c["status"] == "online")
        recording = sum(1 for c in _CAMERAS if c.get("recording"))
        
        return {
            "status": "healthy",
            "total_cameras": len(_CAMERAS),
            "cameras_online": online,
            "cameras_offline": len(_CAMERAS) - online,
            "recording_active": recording,
            "recording_servers": {
                "status": "online",
                "count": 3,
                "active_streams": recording,
            },
            "storage": {
                "total_tb": 10.0,
                "used_tb": 6.2,
                "percent": 62,
                "status": "healthy",
            },
            "incidents_active": sum(
                1 for i in _INCIDENTS if i["status"] != "RESOLVED"
            ),
            "events_unacked": sum(
                1 for e in _EVENTS if not e["acknowledged"]
            ),
        }

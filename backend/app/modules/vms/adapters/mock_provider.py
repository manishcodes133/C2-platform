"""
MockVMSProvider — Fully functional mock for development/demo.
Provides 48 cameras, 5 groups, events, incidents, recordings.
UI is fully usable without any external VMS integration.
"""

import random
import uuid
from datetime import datetime, timedelta, timezone
from .provider import VMSProvider

# ── Camera Groups ──────────────────────────────────────────────────────────────
GROUPS = [
    {"id": "grp-1", "name": "Main Gate", "location": "North Perimeter"},
    {"id": "grp-2", "name": "Building Interior", "location": "HQ Block A"},
    {"id": "grp-3", "name": "Parking Area", "location": "East Wing"},
    {"id": "grp-4", "name": "Server Room", "location": "Basement Level 2"},
    {"id": "grp-5", "name": "Warehouse", "location": "Logistics Hub"},
]

# ── Generate 48 cameras ───────────────────────────────────────────────────────
_LOCATIONS = [
    "Main Gate", "Lobby", "Parking", "Road", "Building Entrance",
    "Corridor", "Warehouse", "Back Entrance", "Server Room", "Rooftop",
    "Loading Dock", "Office Area",
]


def _generate_cameras() -> list[dict]:
    cameras = []
    for i in range(1, 49):
        grp = GROUPS[(i - 1) % 5]
        loc = _LOCATIONS[(i - 1) % len(_LOCATIONS)]
        online = random.random() > 0.08  # ~92% online
        cameras.append({
            "id": f"cam-{i:03d}",
            "name": f"CAM {i:02d} - {loc}",
            "group_id": grp["id"],
            "group_name": grp["name"],
            "location": loc,
            "status": "online" if online else "offline",
            "recording": online and random.random() > 0.1,
            "stream_url": f"/mock/stream/cam-{i:03d}",
            "resolution": random.choice(["1080p", "4K", "720p"]),
            "codec": random.choice(["H.264", "H.265"]),
            "ptz_capable": i <= 12,  # first 12 have PTZ
            "lat": 28.6 + random.uniform(-0.05, 0.05),
            "lon": 77.2 + random.uniform(-0.05, 0.05),
        })
    return cameras


_CAMERAS = _generate_cameras()

# ── Events ─────────────────────────────────────────────────────────────────────
_EVENT_TYPES = [
    ("motion_detected", "Motion Detected", "MEDIUM"),
    ("intrusion_detected", "Intrusion Detected", "HIGH"),
    ("camera_offline", "Camera Offline", "LOW"),
    ("recording_started", "Recording Started", "INFO"),
    ("input_triggered", "Input Triggered", "MEDIUM"),
    ("camera_online", "Camera Online", "INFO"),
]


def _generate_events(count: int = 100) -> list[dict]:
    now = datetime.now(timezone.utc)
    events = []
    for i in range(count):
        etype = random.choice(_EVENT_TYPES)
        cam = random.choice(_CAMERAS)
        events.append({
            "id": str(uuid.uuid4()),
            "type": etype[0],
            "title": etype[1],
            "severity": etype[2],
            "camera_id": cam["id"],
            "camera_name": cam["name"],
            "location": cam["location"],
            "timestamp": (now - timedelta(minutes=i * 3 + random.randint(0, 5))).isoformat(),
            "acknowledged": i > 20,
        })
    return events


_EVENTS = _generate_events(100)

# ── Incidents ──────────────────────────────────────────────────────────────────
_SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"]
_STATUSES = ["OPEN", "IN_PROGRESS", "RESOLVED"]


def _generate_incidents(count: int = 20) -> list[dict]:
    now = datetime.now(timezone.utc)
    incidents = []
    for i in range(count):
        cam = random.choice(_CAMERAS)
        incidents.append({
            "id": f"INC-{1000 + i}",
            "severity": random.choice(_SEVERITIES),
            "camera_id": cam["id"],
            "camera_name": cam["name"],
            "location": cam["location"],
            "title": random.choice(["Perimeter Breach", "Suspicious Activity",
                                     "Unauthorized Access", "Equipment Tampering"]),
            "status": random.choice(_STATUSES),
            "assigned_to": random.choice(["Operator 01", "Operator 02", None]),
            "created_at": (now - timedelta(hours=i * 4 + random.randint(0, 10))).isoformat(),
        })
    return incidents


_INCIDENTS = _generate_incidents(20)


# ── Provider Implementation ────────────────────────────────────────────────────

class MockVMSProvider(VMSProvider):

    async def get_cameras(self) -> list[dict]:
        return _CAMERAS

    async def get_camera(self, camera_id: str) -> dict | None:
        return next((c for c in _CAMERAS if c["id"] == camera_id), None)

    async def get_live_stream(self, camera_id: str) -> dict:
        cam = await self.get_camera(camera_id)
        if not cam:
            return {"error": "Camera not found"}
        return {
            "camera_id": camera_id,
            "stream_url": cam["stream_url"],
            "protocol": "HLS",
            "token": str(uuid.uuid4()),
            "expires_in": 3600,
        }

    async def get_recordings(self, camera_id: str, start: datetime, end: datetime) -> list[dict]:
        segments = []
        current = start
        while current < end:
            duration = timedelta(minutes=random.randint(15, 60))
            segments.append({
                "id": str(uuid.uuid4()),
                "camera_id": camera_id,
                "start": current.isoformat(),
                "end": (current + duration).isoformat(),
                "size_mb": random.randint(100, 2000),
                "has_motion": random.random() > 0.4,
            })
            current += duration + timedelta(minutes=random.randint(0, 5))
        return segments

    async def ptz(self, camera_id: str, action: str, **kwargs) -> dict:
        return {"camera_id": camera_id, "action": action, "status": "ok", **kwargs}

    async def get_events(self, limit: int = 50) -> list[dict]:
        return _EVENTS[:limit]

    async def acknowledge_event(self, event_id: str, user_id: str) -> dict:
        for e in _EVENTS:
            if e["id"] == event_id:
                e["acknowledged"] = True
                return {"id": event_id, "acknowledged": True, "by": user_id}
        return {"error": "Event not found"}

    async def health_check(self) -> dict:
        online = sum(1 for c in _CAMERAS if c["status"] == "online")
        recording = sum(1 for c in _CAMERAS if c.get("recording"))
        return {
            "status": "healthy",
            "total_cameras": len(_CAMERAS),
            "cameras_online": online,
            "cameras_offline": len(_CAMERAS) - online,
            "recording_active": recording,
            "recording_servers": {"status": "online", "count": 3},
            "storage": {"total_tb": 6.0, "used_tb": 4.1, "percent": 68},
            "incidents_active": sum(1 for i in _INCIDENTS if i["status"] != "RESOLVED"),
            "events_unacked": sum(1 for e in _EVENTS if not e["acknowledged"]),
        }

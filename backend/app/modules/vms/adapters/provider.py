"""
VMSProvider — Abstract interface for Video Management System providers.

Implement this interface for each VMS backend:
  - MockVMSProvider (development/demo)
  - MilestoneProvider (production Milestone XProtect)
  - ONVIFProvider (generic ONVIF cameras)

Swap providers via get_vms_provider() in __init__.py.
No frontend changes required when switching providers.
"""

from abc import ABC, abstractmethod
from datetime import datetime
from typing import Any


class VMSProvider(ABC):

    @abstractmethod
    async def get_cameras(self) -> list[dict]:
        """Return all cameras with status."""
        ...

    @abstractmethod
    async def get_camera(self, camera_id: str) -> dict | None:
        """Return single camera details."""
        ...

    @abstractmethod
    async def get_live_stream(self, camera_id: str) -> dict:
        """Return stream URL/token for live view."""
        ...

    @abstractmethod
    async def get_recordings(self, camera_id: str, start: datetime, end: datetime) -> list[dict]:
        """Return recording segments for time range."""
        ...

    @abstractmethod
    async def ptz(self, camera_id: str, action: str, **kwargs) -> dict:
        """Execute PTZ command (pan/tilt/zoom/preset)."""
        ...

    @abstractmethod
    async def get_events(self, limit: int = 50) -> list[dict]:
        """Return recent VMS events."""
        ...

    @abstractmethod
    async def acknowledge_event(self, event_id: str, user_id: str) -> dict:
        """Acknowledge an event."""
        ...

    @abstractmethod
    async def health_check(self) -> dict:
        """Return system health status."""
        ...

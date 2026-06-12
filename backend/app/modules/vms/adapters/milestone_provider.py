"""
MilestoneProvider — Placeholder for Milestone XProtect VMS integration.

To enable:
  1. Install milestone-sdk package
  2. Configure connection in .env (MILESTONE_HOST, MILESTONE_USER, etc.)
  3. Replace MockVMSProvider with MilestoneProvider in adapters/__init__.py

No frontend changes required.
"""

from datetime import datetime
from .provider import VMSProvider


class MilestoneProvider(VMSProvider):
    """Milestone XProtect integration — placeholder."""

    def __init__(self, host: str = "", username: str = "", password: str = ""):
        self.host = host
        self.username = username
        self.password = password
        # TODO: Initialize Milestone SDK connection

    async def get_cameras(self) -> list[dict]:
        raise NotImplementedError("Milestone integration not configured")

    async def get_camera(self, camera_id: str) -> dict | None:
        raise NotImplementedError("Milestone integration not configured")

    async def get_live_stream(self, camera_id: str) -> dict:
        raise NotImplementedError("Milestone integration not configured")

    async def get_recordings(self, camera_id: str, start: datetime, end: datetime) -> list[dict]:
        raise NotImplementedError("Milestone integration not configured")

    async def ptz(self, camera_id: str, action: str, **kwargs) -> dict:
        raise NotImplementedError("Milestone integration not configured")

    async def get_events(self, limit: int = 50) -> list[dict]:
        raise NotImplementedError("Milestone integration not configured")

    async def acknowledge_event(self, event_id: str, user_id: str) -> dict:
        raise NotImplementedError("Milestone integration not configured")

    async def health_check(self) -> dict:
        raise NotImplementedError("Milestone integration not configured")

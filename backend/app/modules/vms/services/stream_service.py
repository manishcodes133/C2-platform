"""
Stream Service
==============
Orchestrates video streaming between the active VMS provider, MediaMTX, and
frontend clients.

This service does NOT resolve VMS providers on its own. Operations that need
provider data (camera list, RTSP URLs) take an :class:`AsyncSession` so the
caller can route the resolution through :class:`VMSService`. Operations that
only touch MediaMTX (path lifecycle, WebRTC session bookkeeping, health) are
DB-independent.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Optional
from uuid import uuid4

from sqlalchemy.ext.asyncio import AsyncSession

from ..config import get_mediamtx_config
from .mediamtx_manager import MediaMTXManager, get_mediamtx_manager

logger = logging.getLogger(__name__)


class StreamSession:
    """Active WebRTC streaming session."""

    def __init__(self, session_id: str, camera_id: str, path: str, webrtc_url: str):
        self.session_id = session_id
        self.camera_id = camera_id
        self.path = path
        self.webrtc_url = webrtc_url
        self.created_at = datetime.now(timezone.utc)
        self.last_active = self.created_at


class StreamService:
    """Video streaming orchestration.

    Pipeline: ``Provider RTSP → MediaMTX → WebRTC/HLS → Browser``.
    """

    def __init__(self, mediamtx: Optional[MediaMTXManager] = None):
        self.mediamtx = mediamtx or get_mediamtx_manager()
        self.config = get_mediamtx_config()
        self._sessions: dict[str, StreamSession] = {}
        self._registered_cameras: set[str] = set()

    # ─── Camera Registration ──────────────────────────────────────────────────

    async def register_camera(self, camera_id: str, rtsp_url: str) -> bool:
        if not self.config.enabled:
            logger.debug("MediaMTX disabled, skipping registration")
            return False
        path_name = self._camera_path(camera_id)
        if not await self.mediamtx.add_path(path_name, rtsp_url):
            return False
        self._registered_cameras.add(str(camera_id))
        logger.info("Camera %s registered with MediaMTX: %s", camera_id, path_name)
        return True

    async def unregister_camera(self, camera_id: str) -> bool:
        path_name = self._camera_path(camera_id)
        if not await self.mediamtx.remove_path(path_name):
            return False
        self._registered_cameras.discard(str(camera_id))
        for sid in [s for s, sess in self._sessions.items() if sess.camera_id == camera_id]:
            del self._sessions[sid]
        return True

    async def sync_cameras(self, db: AsyncSession) -> dict:
        """Reconcile and register only currently selected C2-managed cameras with MediaMTX."""
        from .camera_service import CameraService

        try:
            return await CameraService(db).reconcile_mediamtx()
        except Exception as exc:  # noqa: BLE001 - returned to caller
            logger.error("StreamService.sync_cameras failed: %s", exc)
            return {"error": str(exc)}

    # ─── Stream Access ────────────────────────────────────────────────────────

    async def get_stream(self, camera_id: str, db: Optional[AsyncSession] = None) -> dict:
        path_name = self._camera_path(camera_id)
        if str(camera_id) not in self._registered_cameras and db is not None:
            await self._auto_register_camera(camera_id, db)
        return {
            "camera_id": camera_id,
            "path": path_name,
            "webrtc_url": self.mediamtx.get_webrtc_url(path_name),
            "whep_url": self.mediamtx.get_whep_url(path_name),
            "hls_url": self.mediamtx.get_hls_url(path_name),
            "protocol": "webrtc",
        }

    async def create_webrtc_session(
        self,
        camera_id: str,
        db: Optional[AsyncSession] = None,
    ) -> dict:
        path_name = self._camera_path(camera_id)
        session_id = str(uuid4())
        if str(camera_id) not in self._registered_cameras and db is not None:
            await self._auto_register_camera(camera_id, db)
        session = StreamSession(
            session_id=session_id,
            camera_id=camera_id,
            path=path_name,
            webrtc_url=self.mediamtx.get_webrtc_url(path_name),
        )
        self._sessions[session_id] = session
        return {
            "session_id": session_id,
            "camera_id": camera_id,
            "whep_url": self.mediamtx.get_whep_url(path_name),
            "webrtc_url": session.webrtc_url,
            "ice_servers": self._get_ice_servers(),
        }

    async def close_session(self, session_id: str) -> bool:
        return self._sessions.pop(session_id, None) is not None

    # ─── Health ───────────────────────────────────────────────────────────────

    async def get_stream_health(self, camera_id: str) -> dict:
        path_name = self._camera_path(camera_id)
        path_info = await self.mediamtx.get_path(path_name)
        if not path_info:
            return {"camera_id": camera_id, "status": "not_registered", "ready": False}
        return {
            "camera_id": camera_id,
            "status": "ready" if path_info.ready else "connecting",
            "ready": path_info.ready,
            "viewers": path_info.readers,
            "bytes_received": path_info.bytes_received,
            "source": path_info.source,
        }

    async def get_all_stream_health(self) -> dict:
        return {
            "mediamtx": await self.mediamtx.health_check(),
            "registered_cameras": len(self._registered_cameras),
            "active_sessions": len(self._sessions),
        }

    # ─── Private ──────────────────────────────────────────────────────────────

    def _camera_path(self, camera_id: str) -> str:
        safe_id = str(camera_id).replace("/", "_").replace("\\", "_")
        return f"camera_{safe_id}"

    async def _auto_register_camera(self, camera_id: str, db: AsyncSession) -> bool:
        import uuid
        from sqlalchemy import or_, select
        from sqlalchemy.orm import selectinload
        from app.models import VMSCamera

        try:
            query = select(VMSCamera).options(selectinload(VMSCamera.vms_config))
            try:
                cam_uuid = uuid.UUID(str(camera_id))
                query = query.where(or_(VMSCamera.id == cam_uuid, VMSCamera.provider_camera_id == str(camera_id)))
            except (ValueError, TypeError):
                query = query.where(VMSCamera.provider_camera_id == str(camera_id))

            result = await db.execute(query)
            cam = result.scalars().first()
            if not cam or not cam.is_selected or cam.status == "inactive":
                logger.warning("Camera %s is not currently selected/managed in C2", camera_id)
                return False

            if not cam.stream_url:
                logger.warning("No stream URL for camera %s", camera_id)
                return False

            payload = [{
                "id": str(cam.id),
                "provider_camera_id": cam.provider_camera_id,
                "stream_url": cam.stream_url,
            }]
            if cam.vms_config:
                if cam.vms_config.username:
                    payload[0]["username"] = cam.vms_config.username
                if cam.vms_config.encrypted_password:
                    try:
                        from app.core.encryption import decrypt_password
                        payload[0]["password"] = decrypt_password(cam.vms_config.encrypted_password)
                    except Exception:
                        pass
            if cam.extra_data:
                if "resource_username" in cam.extra_data and "username" not in payload[0]:
                    payload[0]["username"] = cam.extra_data["resource_username"]
                if "resource_password" in cam.extra_data and "password" not in payload[0]:
                    payload[0]["password"] = cam.extra_data["resource_password"]

            stats = await self.mediamtx.register_cameras(payload)
            if stats.get("registered", 0) > 0:
                self._registered_cameras.add(str(cam.id))
                if cam.provider_camera_id:
                    self._registered_cameras.add(str(cam.provider_camera_id))
                return True
            return False
        except Exception as exc:  # noqa: BLE001
            logger.error("Auto-register lookup failed for %s: %s", camera_id, exc)
            return False

    def _get_ice_servers(self) -> list[dict]:
        return [
            {"urls": "stun:stun.l.google.com:19302"},
            {"urls": "stun:stun1.l.google.com:19302"},
        ]


_stream_service: Optional[StreamService] = None


def get_stream_service() -> StreamService:
    """Process-wide :class:`StreamService` (MediaMTX-only state is global)."""
    global _stream_service
    if _stream_service is None:
        _stream_service = StreamService()
    return _stream_service

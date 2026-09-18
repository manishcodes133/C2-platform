"""
VMS Service
===========
Provider-agnostic orchestration layer for the Video Management System.

Responsibilities:
    - Resolve the active :class:`VMSProvider` for the configured default
      (or a specific configuration UUID), going through the database.
    - Expose camera, stream, event, PTZ, and health operations to the router
      so that the router never imports an adapter or talks to the factory
      directly.
    - Refresh cached metadata on the configuration row (camera count,
      last health check, last successful sync, server version).

Routers depend on this service. Services depend on the factory. The factory
never touches the database. That ordering is what allows a new provider to be
added by writing a single adapter class.
"""

from __future__ import annotations

import logging
import time
from datetime import datetime, timezone
from typing import Any, Optional
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from fastapi import HTTPException

from ..adapters.factory import VMSProviderError, VMSProviderFactory
from ..adapters.provider import VMSProvider
# from ..models.configuration import VMSConfiguration
from app.models import VMSConfiguration, VMSCamera

logger = logging.getLogger(__name__)


class VMSService:
    """High-level orchestration over the configured VMS provider."""

    def __init__(self, db: AsyncSession):
        self.db = db

    # ─── Provider resolution ──────────────────────────────────────────────────

    async def get_active_provider(self) -> VMSProvider:
        """Return the provider for the default enabled configuration.

        Raises :class:`VMSProviderError` if no enabled default exists. This is
        the entry point every router endpoint should use.
        """
        config = await self._load_default_config()
        # print("!!!!!!!!!!!$$$$", config.base_url)
        if config is None:
            raise VMSProviderError(
                "No default VMS configuration is enabled. "
                "Configure one in Admin → Assets → VMS."
            )
        # print("****",VMSProviderFactory.get_or_create(config))
        return VMSProviderFactory.get_or_create(config)

    async def get_provider_for(self, config_id: UUID) -> VMSProvider:
        """Return the provider for a specific configuration UUID."""
        config = await self._load_config(config_id)
        if config is None:
            raise VMSProviderError(f"VMS configuration not found: {config_id}")
        return VMSProviderFactory.get_or_create(config)

    async def get_active_configuration(self) -> Optional[VMSConfiguration]:
        """Return the currently active configuration row, if any."""
        return await self._load_default_config()

    def invalidate_cache(self, config_id: Optional[str] = None) -> None:
        """Force the next ``get_active_provider`` call to rebuild the provider."""
        VMSProviderFactory.reset(config_id)

    # ─── Camera operations ────────────────────────────────────────────────────

    async def list_cameras(self) -> list[dict]:
        """Return cameras from the active provider (no DB caching)."""
        provider = await self.get_active_provider()
        return await provider.get_cameras()

    async def list_cameras_with_details(self) -> list[dict]:
        """Return enriched camera records from the active provider (for sync)."""
        provider = await self.get_active_provider()
        return await provider.get_cameras_with_details()

    async def get_camera(self, camera_id: str) -> Optional[dict]:
        provider = await self.get_active_provider()
        return await provider.get_camera(camera_id)

    async def get_camera_status(self, camera_id: str) -> dict:
        provider = await self.get_active_provider()
        return await provider.get_camera_status(camera_id)

    # ─── Stream operations ────────────────────────────────────────────────────

    async def get_live_stream(self, camera_id: str, **kwargs: Any) -> dict:
        """Return a live-stream descriptor for the camera.

        Algorithm:
        1. Resolve the C2 UUID to the provider_camera_id.
        2. Ask the active provider for a fresh stream descriptor using that
           provider-native identifier.
        3. For providers that return a stream_url (i2V / RTSP), fall back to
           the cached value on the VMSCamera row if the provider call returns
           nothing.
        4. For providers that use WebRTC signalling (Milestone), step 3 is
           skipped — there is no stream_url and the fallback must not fire.

        ``camera_id`` is always the C2 UUID sent by the frontend.
        """
        provider = await self.get_active_provider()

        # Translate the C2 UUID → provider_camera_id before calling the
        # provider.  _resolve_provider_camera_id already handles both UUID
        # and native-ID inputs gracefully.
        provider_camera_id = await self._resolve_provider_camera_id(camera_id)

        try:
            stream = await provider.get_live_stream(provider_camera_id, **kwargs)
        except Exception as exc:  # noqa: BLE001 - fall back to cache for RTSP providers
            logger.warning("Provider get_live_stream failed: %s", exc)
            stream = {"camera_id": camera_id, "stream_url": None, "error": str(exc)}

        # If the provider returned a usable stream descriptor (WebRTC session
        # data, RTSP URL, HLS URL, …), return it immediately.
        if stream.get("stream_url") or stream.get("session_id") or stream.get("offer_sdp"):
            return stream

        # Fall back to the cached RTSP stream_url for providers that supply
        # one (i2V).  Milestone never stores a stream_url, so this path is
        # only reached if the provider call itself raised an exception above,
        # in which case the error is already in `stream`.  Re-raise it as a
        # VMSProviderError so the router surfaces it correctly.
        if stream.get("error"):
            raise VMSProviderError(stream["error"])

        cached = await self._cached_stream_url(camera_id)
        if cached is None:
            raise VMSProviderError(
                f"No stream URL available for camera {camera_id}"
            )
        return {
            "camera_id": camera_id,
            "camera_name": cached["name"],
            "stream_url": cached["stream_url"],
            "protocol": "RTSP",
            "source": "cached",
        }

    async def _cached_stream_url(self, camera_id: str) -> Optional[dict]:
        """Look up a stored stream URL by either local UUID or provider id."""
        from .camera_service import CameraService
        from ..models import VMSCamera

        cam_service = CameraService(self.db)

        # Try provider_camera_id first (matches what provider returns).
        config = await self._load_default_config()
        if config:
            cam = await cam_service.get_camera_by_provider_id(
                provider=config.provider,
                provider_camera_id=str(camera_id),
            )
            if cam and cam.stream_url:
                return {"name": cam.name, "stream_url": cam.stream_url}

        # Fall back to local UUID lookup.
        try:
            uuid_obj = UUID(str(camera_id))
        except (ValueError, TypeError):
            return None
        result = await self.db.execute(
            select(VMSCamera).where(VMSCamera.id == uuid_obj)
        )
        cam = result.scalar_one_or_none()
        if cam and cam.stream_url:
            return {"name": cam.name, "stream_url": cam.stream_url}
        return None

    async def get_snapshot(self, camera_id: str) -> bytes:
        provider_id = await self._resolve_provider_camera_id(camera_id)
        provider = await self.get_active_provider()
        return await provider.get_snapshot(provider_id)

    async def get_snapshot_base64(self, camera_id: str) -> str:
        provider_id = await self._resolve_provider_camera_id(camera_id)
        provider = await self.get_active_provider()
        return await provider.get_snapshot_base64(provider_id)

    # ─── Recordings & Playback ────────────────────────────────────────────────

    async def _resolve_provider_camera_id(self, camera_id: str) -> str:
        """Resolve a C2 camera UUID to the provider-specific identifier.

        The frontend always sends the database UUID. The provider (i2V) only
        understands its own ResourceId. This method performs the lookup.

        If ``camera_id`` is already a short provider ID (not a UUID), it is
        returned as-is for backward compatibility.

        Raises:
            HTTPException 404 if the camera does not exist.
            HTTPException 400 if provider_camera_id is not configured.
        """
        from fastapi import HTTPException

        # Short-circuit: if it's not a UUID (e.g., direct provider id), pass through
        try:
            camera_uuid = UUID(camera_id)
        except (ValueError, TypeError):
            # Not a UUID — assume it's already a provider camera id
            return camera_id

        result = await self.db.execute(
            select(VMSCamera.provider_camera_id).where(VMSCamera.id == camera_uuid)
        )
        provider_camera_id = result.scalar_one_or_none()

        if provider_camera_id is None:
            # Check if camera_id is already a provider_camera_id (e.g. Milestone camera GUID)
            res_by_provider = await self.db.execute(
                select(VMSCamera.provider_camera_id).where(VMSCamera.provider_camera_id == str(camera_id))
            )
            found_prov = res_by_provider.scalar_one_or_none()
            if found_prov:
                return found_prov
            raise HTTPException(status_code=404, detail="Camera not found")

        if not provider_camera_id.strip():
            raise HTTPException(
                status_code=400,
                detail="Provider camera identifier not configured",
            )

        logger.info(
            "[PLAYBACK] Resolved UUID %s → provider_camera_id %s",
            camera_id, provider_camera_id,
        )
        return provider_camera_id

    async def get_recordings(
        self,
        camera_id: str,
        start: datetime,
        end: datetime,
    ) -> list[dict]:
        provider = await self.get_active_provider()
        provider_id = await self._resolve_provider_camera_id(camera_id)
        return await provider.get_recordings(provider_id, start, end)

    async def get_playback_url(
        self,
        camera_id: str,
        start: datetime,
        end: datetime,
        playback_time: Optional[datetime] = None,
    ) -> Optional[dict]:
        """Get playback URL using direct provider for Milestone or RecordingResolver for i2V.
        """
        provider = await self.get_active_provider()
        provider_id = await self._resolve_provider_camera_id(camera_id)

        if getattr(provider, "provider_name", "") == "milestone":
            logger.info(
                "[PLAYBACK] Direct Milestone WebRTC playback session for camera UUID: %s (provider_id: %s)",
                camera_id, provider_id
            )
            start_time = playback_time or start
            return await provider.get_playback_url(provider_id, start_time, end)

        from .recording_resolver import RecordingResolver

        logger.info("[PLAYBACK] Incoming camera UUID: %s", camera_id)
        resolver = RecordingResolver(self.db)
        resolved = await resolver.resolve(camera_id, start, end)

        if not resolved.has_coverage:
            logger.info("[PLAYBACK] No pre-fetched chunks, attempting direct provider playback for range")
            provider_id = await self._resolve_provider_camera_id(camera_id)
            from .recording_resolver import RecordingChunk, ResolvedRecording
            resolved = ResolvedRecording(
                camera_id=camera_id,
                provider_camera_id=provider_id,
                start=start,
                end=end,
                chunks=[RecordingChunk(
                    id=f"{provider_id}_{start.timestamp()}_{end.timestamp()}",
                    camera_id=camera_id,
                    start=start,
                    end=end,
                )],
            )

        result = await resolver.get_playback_url(resolved)
        if result and isinstance(result, dict) and (result.get("playback_url") or result.get("session_id") or result.get("offer_sdp")):
            logger.info("[PLAYBACK] Playback URL/WebRTC session generated successfully")
        else:
            logger.warning("[PLAYBACK] No playback URL or session returned from provider")
        return result

    async def export_recording(
        self,
        camera_id: str,
        start: datetime,
        end: datetime,
        format: str,
    ) -> dict:
        """Export a recording using the shared RecordingResolver.

        Uses the exact same recording resolution pipeline as playback:
        same camera UUID → provider ID mapping, same chunk lookup,
        same time range. The provider handles chunk merging internally.
        """
        from .recording_resolver import RecordingResolver

        logger.info(
            "[EXPORT][Service] Export requested | camera_id=%s, start=%s, end=%s, format=%s",
            camera_id, start.isoformat(), end.isoformat(), format,
        )
        resolver = RecordingResolver(self.db)
        resolved = await resolver.resolve(camera_id, start, end)

        if not resolved.has_coverage:
            logger.info("[EXPORT][Service] No pre-fetched chunks, attempting direct provider export for range")
            provider_id = await self._resolve_provider_camera_id(camera_id)
            from .recording_resolver import RecordingChunk, ResolvedRecording
            resolved = ResolvedRecording(
                camera_id=camera_id,
                provider_camera_id=provider_id,
                start=start,
                end=end,
                chunks=[RecordingChunk(
                    id=f"{provider_id}_{start.timestamp()}_{end.timestamp()}",
                    camera_id=camera_id,
                    start=start,
                    end=end,
                )],
            )

        result = await resolver.get_export_url(resolved, format)
        logger.info("[EXPORT][Service] Provider response: %r", result)
        return result

    async def get_export_status(self, export_id: str) -> dict:
        provider = await self.get_active_provider()
        getter = getattr(provider, "get_export_status", None)
        if getter is None:
            return {"id": export_id, "status": "unknown"}
        return await getter(export_id)

    async def cancel_export(self, export_id: str) -> bool:
        provider = await self.get_active_provider()
        canceller = getattr(provider, "cancel_export", None)
        if canceller is None:
            return False
        return await canceller(export_id)

    # ─── Bookmarks ────────────────────────────────────────────────────────────

    async def get_bookmarks(
        self,
        hours: int = 24,
        camera_id: Optional[str] = None,
    ) -> list[dict]:
        """Search bookmarks from the active provider.

        For Milestone:
          1. Resolves camera_id (C2 UUID) -> Milestone GUID if provided.
          2. Calls provider.search_bookmarks.
          3. Maps Milestone GUID back to C2 camera UUID and populates camera_name.
        For i2V / others:
          Returns [] without error.
        """
        provider = await self.get_active_provider()
        if getattr(provider, "provider_name", "") != "milestone":
            logger.info(
                "[BOOKMARKS] Provider '%s' does not support bookmarks. Returning empty list.",
                getattr(provider, "provider_name", ""),
            )
            return []

        provider_camera_id: Optional[str] = None
        if camera_id:
            try:
                provider_camera_id = await self._resolve_provider_camera_id(camera_id)
            except Exception as exc:
                logger.warning("[BOOKMARKS] Failed to resolve camera_id %s: %s", camera_id, exc)
                return []

        bookmarks = await provider.search_bookmarks(hours=hours, camera_id=provider_camera_id)

        # Reverse map Milestone camera GUID -> C2 camera UUID and attach camera_name
        try:
            cam_result = await self.db.execute(select(VMSCamera))
            db_cameras = cam_result.scalars().all()
            by_provider_id = {str(c.provider_camera_id): c for c in db_cameras if c.provider_camera_id}

            for b in bookmarks:
                cam_guid = str(b.get("camera_id") or "")
                matched = by_provider_id.get(cam_guid)
                if matched:
                    b["camera_id"] = str(matched.id)
                    if not b.get("camera_name") or b.get("camera_name") == "Camera":
                        b["camera_name"] = matched.name
        except Exception as exc:
            logger.warning("[BOOKMARKS] Camera enrichment failed: %s", exc)

        return bookmarks

    async def create_bookmark(
        self,
        camera_id: str,
        header: str,
        description: str,
        time_begin: datetime,
        time_end: datetime,
        time_triggered: datetime,
        user: Optional[str] = None,
    ) -> dict:
        """Create a bookmark in the active Milestone provider."""
        provider = await self.get_active_provider()
        if getattr(provider, "provider_name", "") != "milestone":
            raise HTTPException(
                status_code=501,
                detail="Bookmarks are only supported on Milestone VMS.",
            )

        provider_camera_id = await self._resolve_provider_camera_id(camera_id)
        created = await provider.create_bookmark(
            camera_id=provider_camera_id,
            header=header,
            description=description,
            time_begin=time_begin,
            time_end=time_end,
            time_triggered=time_triggered,
            user=user,
        )
        created["camera_id"] = camera_id

        # Attach camera name
        try:
            cam_result = await self.db.execute(
                select(VMSCamera.name).where(VMSCamera.provider_camera_id == provider_camera_id)
            )
            name = cam_result.scalar_one_or_none()
            if name:
                created["camera_name"] = name
        except Exception:
            pass

        return created

    async def update_bookmark(
        self,
        bookmark_id: str,
        camera_id: str,
        header: str,
        description: str,
        time_begin: datetime,
        time_end: datetime,
        time_triggered: datetime,
    ) -> dict:
        """Update an existing bookmark in the active Milestone provider."""
        provider = await self.get_active_provider()
        if getattr(provider, "provider_name", "") != "milestone":
            raise HTTPException(
                status_code=501,
                detail="Bookmarks are only supported on Milestone VMS.",
            )

        provider_camera_id = await self._resolve_provider_camera_id(camera_id)
        updated = await provider.update_bookmark(
            bookmark_id=bookmark_id,
            camera_id=provider_camera_id,
            header=header,
            description=description,
            time_begin=time_begin,
            time_end=time_end,
            time_triggered=time_triggered,
        )
        updated["camera_id"] = camera_id
        return updated

    async def delete_bookmark(self, bookmark_id: str) -> None:
        """Delete a bookmark from the active Milestone provider."""
        provider = await self.get_active_provider()
        if getattr(provider, "provider_name", "") != "milestone":
            raise HTTPException(
                status_code=501,
                detail="Bookmarks are only supported on Milestone VMS.",
            )

        await provider.delete_bookmark(bookmark_id)


    # ─── Hierarchy ────────────────────────────────────────────────────────────

    async def get_management_servers(self) -> dict:
        provider = await self.get_active_provider()
        getter = getattr(provider, "get_cameras_by_management_server", None)
        if getter is None:
            return {}
        return await getter()

    async def get_recording_servers(self) -> dict:
        provider = await self.get_active_provider()
        getter = getattr(provider, "get_cameras_by_recording_server", None)
        if getter is None:
            return {}
        return await getter()

    # ─── PTZ ──────────────────────────────────────────────────────────────────

    async def ptz(self, camera_id: str, action: str, **kwargs: Any) -> dict:
        provider_id = await self._resolve_provider_camera_id(camera_id)
        provider = await self.get_active_provider()
        return await provider.ptz(provider_id, action, **kwargs)

    async def ptz_get_presets(self, camera_id: str) -> list[dict]:
        provider_id = await self._resolve_provider_camera_id(camera_id)
        provider = await self.get_active_provider()
        return await provider.ptz_get_presets(provider_id)

    async def ptz_save_preset(self, camera_id: str, preset_name: str) -> dict:
        provider_id = await self._resolve_provider_camera_id(camera_id)
        provider = await self.get_active_provider()
        return await provider.ptz_save_preset(provider_id, preset_name)

    async def ptz_get_status(self, camera_id: str) -> dict:
        provider_id = await self._resolve_provider_camera_id(camera_id)
        provider = await self.get_active_provider()
        getter = getattr(provider, "ptz_get_status", None)
        if getter is None:
            return {"camera_id": camera_id, "status": "unknown"}
        return await getter(provider_id)

    async def ptz_supported(self, camera_id: str) -> bool:
        """Check if camera supports PTZ by looking up the database record."""
        from uuid import UUID as _UUID
        try:
            cam_uuid = _UUID(camera_id)
        except (ValueError, TypeError):
            return False
        result = await self.db.execute(
            select(VMSCamera.is_ptz).where(VMSCamera.id == cam_uuid)
        )
        is_ptz = result.scalar_one_or_none()
        return bool(is_ptz)

    # ─── Events ───────────────────────────────────────────────────────────────

    async def get_events(self, limit: int = 50) -> list[dict]:
        provider = await self.get_active_provider()
        if provider.provider_name == "i2v":
            from app.modules.vms.services.event_service import EventService
            from app.modules.vms.schemas.event import EventFilter, EventLegacyResponse
            event_service = EventService(self.db)
            db_events = await event_service.get_events(EventFilter(limit=limit))
            return [EventLegacyResponse.from_event_response(e).model_dump() for e in db_events]

        events = await provider.get_events(limit=limit)

        # Enrich events with camera information from DB
        try:
            cam_result = await self.db.execute(select(VMSCamera))
            db_cameras = cam_result.scalars().all()

            by_provider_id = {str(c.provider_camera_id): c for c in db_cameras if c.provider_camera_id}
            by_uuid = {str(c.id): c for c in db_cameras}
            by_name = {c.name.strip().lower(): c for c in db_cameras if c.name}

            for ev in events:
                raw_id = str(ev.get("camera_id") or "")
                raw_name = str(ev.get("camera_name") or "").strip()

                matched = (
                    by_provider_id.get(raw_id)
                    or by_uuid.get(raw_id)
                    or (by_name.get(raw_name.lower()) if raw_name else None)
                )

                if matched:
                    ev["camera_id"] = str(matched.id)
                    ev["provider_camera_id"] = matched.provider_camera_id
                    if not ev.get("camera_name") or ev.get("camera_name") == "Unknown Camera":
                        ev["camera_name"] = matched.name
                    if not ev.get("location") and matched.location:
                        ev["location"] = matched.location
        except Exception as exc:
            logger.warning("[VMSService] get_events: camera enrichment failed: %s", exc)

        return events

    async def acknowledge_event(self, event_id: str, user_id: str) -> dict:
        provider = await self.get_active_provider()
        if provider.provider_name == "i2v":
            from app.modules.vms.services.event_service import EventService
            import uuid
            try:
                event_uuid = uuid.UUID(event_id)
                event_service = EventService(self.db)
                user_uuid = None
                try:
                    user_uuid = uuid.UUID(user_id)
                except (ValueError, TypeError):
                    pass
                db_event = await event_service.acknowledge_event(event_uuid, user_uuid)
                if db_event:
                    return {"id": event_id, "acknowledged": True, "by": user_id}
            except ValueError:
                pass
        return await provider.acknowledge_event(event_id, user_id)

    async def generate_event(
        self,
        camera_id: str,
        event_type: str,
        severity: str,
        title: str,
        message: Optional[str] = None,
    ) -> dict:
        provider = await self.get_active_provider()
        generator = getattr(provider, "generate_event", None)
        if generator is None:
            raise VMSProviderError("Provider does not support event generation")
        return await generator(
            camera_id=camera_id,
            event_type=event_type,
            severity=severity,
            title=title,
            message=message,
        )

    # ─── Health ───────────────────────────────────────────────────────────────

    async def health_check(self) -> dict:
        """Run the provider's health check and refresh cached metadata."""
        provider = await self.get_active_provider()
        result = await provider.health_check()
        await self._record_health(result)
        return result

    async def dashboard(self, event_limit: int = 10) -> dict:
        """Aggregate the data needed by the VMS dashboard."""
        provider = await self.get_active_provider()
        health = await provider.health_check()
        events = await self.get_events(event_limit)
        await self._record_health(health)
        return {**health, "recent_events": events}

    async def provider_info(self) -> dict:
        """Return non-sensitive info about the active provider for diagnostics."""
        config = await self._load_default_config()
        if config is None:
            return {
                "status": "no_configuration",
                "message": "No default VMS configuration is set",
                "connected": False,
            }
        info: dict = {
            "status": "ready",
            "config_id": str(config.id),
            "name": config.name,
            "provider": config.provider,
            "host": config.host,
            "protocol": config.protocol,
            "api_port": config.api_port,
            "is_enabled": config.is_enabled,
            "is_default": config.is_default,
            "last_connected_at": config.last_connected_at.isoformat() if config.last_connected_at else None,
            "last_health_check_at": config.last_health_check_at.isoformat() if config.last_health_check_at else None,
            "last_successful_sync_at": config.last_successful_sync_at.isoformat() if config.last_successful_sync_at else None,
            "camera_count": config.camera_count,
            "server_version": config.server_version,
        }
        try:
            provider = VMSProviderFactory.get_or_create(config)
            cameras = await provider.get_cameras()
            info["connected"] = True
            info["live_camera_count"] = len(cameras)
            info["sample_cameras"] = [
                {"id": c.get("id"), "name": c.get("name")} for c in cameras[:5]
            ]
        except Exception as exc:  # noqa: BLE001 - surfaced to caller
            info["connected"] = False
            info["connection_error"] = str(exc)
        return info

    # ─── Sync bookkeeping ─────────────────────────────────────────────────────

    async def record_successful_sync(self, camera_count: int, config_id: Optional[UUID] = None) -> None:
        """Persist ``last_successful_sync_at`` / ``camera_count`` on the config."""
        if config_id:
            config = await self._load_config(config_id)
        else:
            config = await self._load_default_config()
        if config is None:
            return
        config.last_successful_sync_at = datetime.now(timezone.utc)
        config.camera_count = camera_count
        config.last_connection_error = None
        await self.db.commit()

    # ─── Private helpers ──────────────────────────────────────────────────────

    async def _load_default_config(self) -> Optional[VMSConfiguration]:
        result = await self.db.execute(
            select(VMSConfiguration).where(
                VMSConfiguration.is_default.is_(True),
                VMSConfiguration.is_enabled.is_(True),
            )
        )
        return result.scalar_one_or_none()

    async def _load_config(self, config_id: UUID) -> Optional[VMSConfiguration]:
        result = await self.db.execute(
            select(VMSConfiguration).where(VMSConfiguration.id == config_id)
        )
        return result.scalar_one_or_none()

    async def _record_health(self, result: dict) -> None:
        """Best-effort persistence of the most recent health-check outcome."""
        config = await self._load_default_config()
        if config is None:
            return
        config.last_health_check_at = datetime.now(timezone.utc)
        camera_count = result.get("total_cameras")
        if isinstance(camera_count, int):
            config.camera_count = camera_count
        await self.db.commit()


def get_vms_service(db: AsyncSession) -> VMSService:
    """FastAPI dependency builder for :class:`VMSService`."""
    return VMSService(db)


# Measured helper for connection testing — used by ConfigurationService.
async def measure_provider_probe(provider: VMSProvider) -> dict:
    """Probe a provider in an isolated manner suitable for the test endpoint.

    Returns a dict with non-sensitive diagnostic data:
        - connection_status: 'ok' | 'failed' | 'timeout'
        - authentication_status: 'ok' | 'failed' | 'unknown'
        - camera_count: int
        - response_time_ms: int
        - server_info: dict
        - cameras_sample: list[dict]  (first 5 cameras, id/name only)
        - error: Optional[str]
    """
    start = time.perf_counter()
    error: Optional[str] = None
    cameras: list[dict] = []
    server_info: dict = {}

    try:
        cameras = await provider.get_cameras()
    except Exception as exc:  # noqa: BLE001 - propagated through 'error'
        error = str(exc) or exc.__class__.__name__

    try:
        server_info = await provider.get_server_info()
    except Exception as exc:  # noqa: BLE001
        # Non-fatal: a provider that can list cameras but not report version
        # still counts as a successful test.
        logger.debug("get_server_info failed: %s", exc)

    elapsed_ms = int((time.perf_counter() - start) * 1000)

    if error is None:
        connection_status = "ok"
        authentication_status = "ok"
    else:
        lowered = error.lower()
        if "auth" in lowered or "unauthor" in lowered or "401" in lowered or "403" in lowered:
            connection_status = "ok"
            authentication_status = "failed"
        elif "timeout" in lowered or "timed out" in lowered:
            connection_status = "timeout"
            authentication_status = "unknown"
        else:
            connection_status = "failed"
            authentication_status = "unknown"

    return {
        "connection_status": connection_status,
        "authentication_status": authentication_status,
        "camera_count": len(cameras),
        "response_time_ms": elapsed_ms,
        "server_info": server_info,
        "cameras_sample": [
            {"id": c.get("id"), "name": c.get("name")} for c in cameras[:5]
        ],
        "error": error,
    }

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
        """Return the provider for an enabled configuration."""
        config = await self._load_default_config()
        if config is None:
            raise VMSProviderError(
                "No enabled VMS configuration found. "
                "Configure one in Admin → Assets → VMS."
            )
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

    async def get_all_enabled_configurations(self) -> list[VMSConfiguration]:
        """Return all enabled VMS configuration rows."""
        res = await self.db.execute(
            select(VMSConfiguration)
            .where(VMSConfiguration.is_enabled.is_(True))
            .order_by(VMSConfiguration.created_at.asc())
        )
        return list(res.scalars().all())

    def invalidate_cache(self, config_id: Optional[str] = None) -> None:
        """Force the next ``get_active_provider`` call to rebuild the provider."""
        VMSProviderFactory.reset(config_id)

    async def get_provider_and_camera(
        self, camera_id: str
    ) -> tuple[VMSProvider, str, Optional[VMSCamera]]:
        """Resolve the specific VMSProvider, provider_camera_id, and VMSCamera model for a camera.

        Strictly routes by camera.vms_config_id without global default provider fallback.

        Returns:
            tuple of (provider: VMSProvider, provider_camera_id: str, camera_record: Optional[VMSCamera])
        """
        camera: Optional[VMSCamera] = None
        try:
            camera_uuid = UUID(str(camera_id))
            res = await self.db.execute(select(VMSCamera).where(VMSCamera.id == camera_uuid))
            camera = res.scalar_one_or_none()
        except (ValueError, TypeError):
            pass

        if camera is None:
            res = await self.db.execute(
                select(VMSCamera).where(VMSCamera.provider_camera_id == str(camera_id))
            )
            camera = res.scalars().first()

        if camera is None:
            raise VMSProviderError(f"Camera '{camera_id}' not found.")

        provider_camera_id = camera.provider_camera_id if camera.provider_camera_id else str(camera_id)

        if not camera.vms_config_id:
            raise VMSProviderError(
                f"Camera '{camera.name or camera_id}' has no assigned VMS configuration."
            )

        config = await self._load_config(camera.vms_config_id)
        if not config:
            raise VMSProviderError(
                f"Camera '{camera.name or camera_id}' references missing VMS configuration '{camera.vms_config_id}'."
            )
        if not config.is_enabled:
            raise VMSProviderError(
                f"VMS configuration '{config.name}' for camera '{camera.name or camera_id}' is disabled."
            )

        provider = VMSProviderFactory.get_or_create(config)
        return provider, provider_camera_id, camera

    # ─── Camera operations ────────────────────────────────────────────────────

    async def list_cameras(self, config_id: Optional[UUID] = None) -> list[dict]:
        """Return cameras from the specified or active provider (no DB caching)."""
        if config_id is not None:
            provider = await self.get_provider_for(config_id)
        else:
            provider = await self.get_active_provider()
        return await provider.get_cameras()

    async def list_cameras_with_details(self, config_id: Optional[UUID] = None) -> list[dict]:
        """Return enriched camera records from the specified or active provider (for sync)."""
        if config_id is not None:
            provider = await self.get_provider_for(config_id)
        else:
            provider = await self.get_active_provider()
        return await provider.get_cameras_with_details()

    async def get_camera(self, camera_id: str) -> Optional[dict]:
        provider, prov_cam_id, _ = await self.get_provider_and_camera(camera_id)
        return await provider.get_camera(prov_cam_id)

    async def get_camera_status(self, camera_id: str) -> dict:
        provider, prov_cam_id, _ = await self.get_provider_and_camera(camera_id)
        return await provider.get_camera_status(prov_cam_id)

    # ─── Stream operations ────────────────────────────────────────────────────

    async def get_live_stream(self, camera_id: str, **kwargs: Any) -> dict:
        """Return a live-stream descriptor for the camera.

        Algorithm:
        1. Resolve the specific provider and provider_camera_id for this camera.
        2. Ask the camera's provider for a fresh stream descriptor using that
           provider-native identifier.
        3. For providers that return a stream_url (i2V / RTSP), fall back to
           the cached value on the VMSCamera row if the provider call returns
           nothing.
        4. For providers that use WebRTC signalling (Milestone), step 3 is
           skipped — there is no stream_url and the fallback must not fire.

        ``camera_id`` is always the C2 UUID sent by the frontend (or native ID).
        """
        provider, provider_camera_id, camera_rec = await self.get_provider_and_camera(camera_id)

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
        # one (i2V). Milestone never stores a stream_url, so this path is
        # only reached if the provider call itself raised an exception above.
        if stream.get("error"):
            raise VMSProviderError(stream["error"])

        cached = await self._cached_stream_url(camera_id, camera=camera_rec)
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

    async def _cached_stream_url(
        self, camera_id: str, camera: Optional[VMSCamera] = None
    ) -> Optional[dict]:
        """Look up a stored stream URL by either local UUID or provider id."""
        if camera and camera.stream_url:
            return {"name": camera.name, "stream_url": camera.stream_url}

        # Try local UUID lookup.
        try:
            uuid_obj = UUID(str(camera_id))
            result = await self.db.execute(
                select(VMSCamera).where(VMSCamera.id == uuid_obj)
            )
            cam = result.scalar_one_or_none()
            if cam and cam.stream_url:
                return {"name": cam.name, "stream_url": cam.stream_url}
        except (ValueError, TypeError):
            pass

        # Try provider_camera_id.
        res_by_prov = await self.db.execute(
            select(VMSCamera).where(VMSCamera.provider_camera_id == str(camera_id))
        )
        cam = res_by_prov.scalars().first()
        if cam and cam.stream_url:
            return {"name": cam.name, "stream_url": cam.stream_url}

        return None

    async def get_snapshot(self, camera_id: str) -> bytes:
        provider, provider_id, _ = await self.get_provider_and_camera(camera_id)
        return await provider.get_snapshot(provider_id)

    async def get_snapshot_base64(self, camera_id: str) -> str:
        provider, provider_id, _ = await self.get_provider_and_camera(camera_id)
        return await provider.get_snapshot_base64(provider_id)

    # ─── Recordings & Playback ────────────────────────────────────────────────

    async def _resolve_provider_camera_id(self, camera_id: str) -> str:
        """Resolve a C2 camera UUID to the provider-specific identifier.

        The frontend always sends the database UUID. The provider (i2V) only
        understands its own ResourceId. This method performs the lookup.

        If ``camera_id`` is already a short provider ID (not a UUID), it is
        returned as-is for backward compatibility.
        """
        _, provider_camera_id, _ = await self.get_provider_and_camera(camera_id)
        return provider_camera_id

    async def get_recordings(
        self,
        camera_id: str,
        start: datetime,
        end: datetime,
    ) -> list[dict]:
        provider, provider_id, _ = await self.get_provider_and_camera(camera_id)
        return await provider.get_recordings(provider_id, start, end)

    async def get_playback_url(
        self,
        camera_id: str,
        start: datetime,
        end: datetime,
        playback_time: Optional[datetime] = None,
        speed: float = 1.0,
    ) -> Optional[dict]:
        """Get playback URL using direct provider for Milestone or RecordingResolver for i2V.
        """
        provider, provider_id, _ = await self.get_provider_and_camera(camera_id)

        if getattr(provider, "provider_name", "") == "milestone":
            logger.info(
                "[PLAYBACK] Direct Milestone WebRTC playback session for camera UUID: %s (provider_id: %s, speed: %s)",
                camera_id, provider_id, speed,
            )
            start_time = playback_time or start
            return await provider.get_playback_url(provider_id, start_time, end, speed=speed)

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
        """Search bookmarks from the active provider or camera-specific provider.

        For Milestone:
          1. Resolves camera_id (C2 UUID) -> Milestone GUID if provided.
          2. Calls provider.search_bookmarks.
          3. Maps Milestone GUID back to C2 camera UUID and populates camera_name.
        For i2V / others:
          Returns [] without error.
        """
        provider_camera_id: Optional[str] = None
        if camera_id:
            try:
                provider, provider_camera_id, _ = await self.get_provider_and_camera(camera_id)
            except Exception as exc:
                logger.warning("[BOOKMARKS] Failed to resolve provider for camera_id %s: %s", camera_id, exc)
                return []
        else:
            provider = await self.get_active_provider()

        if getattr(provider, "provider_name", "") != "milestone":
            logger.info(
                "[BOOKMARKS] Provider '%s' does not support bookmarks. Returning empty list.",
                getattr(provider, "provider_name", ""),
            )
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
        """Create a bookmark in the camera's Milestone provider."""
        provider, provider_camera_id, camera_rec = await self.get_provider_and_camera(camera_id)
        if getattr(provider, "provider_name", "") != "milestone":
            raise HTTPException(
                status_code=501,
                detail="Bookmarks are only supported on Milestone VMS.",
            )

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
        if camera_rec and camera_rec.name:
            created["camera_name"] = camera_rec.name
        else:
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
        """Update an existing bookmark in the camera's Milestone provider."""
        provider, provider_camera_id, _ = await self.get_provider_and_camera(camera_id)
        if getattr(provider, "provider_name", "") != "milestone":
            raise HTTPException(
                status_code=501,
                detail="Bookmarks are only supported on Milestone VMS.",
            )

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

    async def delete_bookmark(self, bookmark_id: str, camera_id: Optional[str] = None) -> None:
        """Delete a bookmark from the Milestone provider."""
        if camera_id:
            provider, _, _ = await self.get_provider_and_camera(camera_id)
        else:
            provider = await self.get_active_provider()

        if getattr(provider, "provider_name", "") != "milestone":
            raise HTTPException(
                status_code=501,
                detail="Bookmarks are only supported on Milestone VMS.",
            )

        await provider.delete_bookmark(bookmark_id)

    # ─── Hierarchy ────────────────────────────────────────────────────────────

    async def get_management_servers(self, config_id: Optional[UUID] = None) -> dict:
        if config_id is not None:
            provider = await self.get_provider_for(config_id)
        else:
            provider = await self.get_active_provider()
        getter = getattr(provider, "get_cameras_by_management_server", None)
        if getter is None:
            return {}
        return await getter()

    async def get_recording_servers(self, config_id: Optional[UUID] = None) -> dict:
        if config_id is not None:
            provider = await self.get_provider_for(config_id)
        else:
            provider = await self.get_active_provider()
        getter = getattr(provider, "get_cameras_by_recording_server", None)
        if getter is None:
            return {}
        return await getter()

    # ─── PTZ ──────────────────────────────────────────────────────────────────

    async def ptz(self, camera_id: str, action: str, **kwargs: Any) -> dict:
        provider, provider_id, _ = await self.get_provider_and_camera(camera_id)
        return await provider.ptz(provider_id, action, **kwargs)

    async def ptz_get_presets(self, camera_id: str) -> list[dict]:
        provider, provider_id, _ = await self.get_provider_and_camera(camera_id)
        return await provider.ptz_get_presets(provider_id)

    async def ptz_save_preset(self, camera_id: str, preset_name: str) -> dict:
        provider, provider_id, _ = await self.get_provider_and_camera(camera_id)
        return await provider.ptz_save_preset(provider_id, preset_name)

    async def ptz_get_status(self, camera_id: str) -> dict:
        provider, provider_id, _ = await self.get_provider_and_camera(camera_id)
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

    async def get_events(self, limit: int = 50, config_id: Optional[UUID] = None) -> list[dict]:
        """Return unified events from all VMS providers from the database."""
        from app.modules.vms.services.event_service import EventService
        from app.modules.vms.schemas.event import EventFilter, EventLegacyResponse

        # Pull fresh alarms from enabled pull-based providers (e.g. Milestone) before returning unified events
        try:
            await self.sync_events_from_provider(config_id=config_id, limit=limit)
        except Exception as exc:
            logger.warning("[VMSService] get_events sync_events_from_provider non-fatal error: %s", exc)

        event_service = EventService(self.db)
        db_events = await event_service.get_events(EventFilter(limit=limit, vms_config_id=config_id))
        return [EventLegacyResponse.from_event_response(e).model_dump() for e in db_events]

    async def sync_events_from_provider(
        self, config_id: Optional[UUID] = None, limit: int = 50
    ) -> list[dict]:
        """Poll and ingest fresh events/alarms from external VMS provider(s) into the unified DB store."""
        from app.modules.vms.services.event_service import EventService
        event_service = EventService(self.db)
        ingested = []

        if config_id:
            cfg = await self._load_config(config_id)
            configs = [cfg] if cfg else []
        else:
            res = await self.db.execute(
                select(VMSConfiguration).where(VMSConfiguration.is_enabled.is_(True))
            )
            configs = res.scalars().all()

        for cfg in configs:
            if not cfg or not cfg.is_enabled:
                continue
            try:
                prov = VMSProviderFactory.get_or_create(cfg)
                raw_events = await prov.get_events(limit=limit)
                for raw in raw_events:
                    resp = await event_service.ingest_event(
                        event_data=raw,
                        source_provider=cfg.provider,
                        config_id=cfg.id,
                    )
                    if resp:
                        ingested.append(resp)
            except Exception as exc:
                logger.warning(
                    "[VMSService] sync_events_from_provider failed for config %s: %s",
                    cfg.name, exc,
                )

        return [e.model_dump() for e in ingested]

    async def acknowledge_event(self, event_id: str, user_id: str) -> dict:
        """Acknowledge an event in the unified event service and underlying provider."""
        from app.modules.vms.services.event_service import EventService
        import uuid
        event_uuid = None
        user_uuid = None
        try:
            event_uuid = uuid.UUID(event_id)
        except (ValueError, TypeError):
            pass
        try:
            user_uuid = uuid.UUID(user_id)
        except (ValueError, TypeError):
            pass

        if event_uuid:
            event_service = EventService(self.db)
            db_event = await event_service.acknowledge_event(event_uuid, user_uuid)
            if db_event:
                if db_event.provider_event_id:
                    try:
                        if db_event.vms_config_id:
                            provider = await self.get_provider_for(db_event.vms_config_id)
                        else:
                            provider = await self.get_active_provider()
                        await provider.acknowledge_event(db_event.provider_event_id, user_id)
                    except Exception as exc:
                        logger.warning("[VMSService] Provider acknowledge failed (non-fatal): %s", exc)
                return {"id": event_id, "acknowledged": True, "by": user_id}

        # Fallback to active provider if not found in local DB by UUID
        provider = await self.get_active_provider()
        return await provider.acknowledge_event(event_id, user_id)

    async def generate_event(
        self,
        camera_id: str,
        event_type: str,
        severity: str,
        title: str,
        message: Optional[str] = None,
    ) -> dict:
        provider, prov_cam_id, camera = await self.get_provider_and_camera(camera_id)
        generator = getattr(provider, "generate_event", None)
        if generator is not None:
            return await generator(
                camera_id=prov_cam_id,
                event_type=event_type,
                severity=severity,
                title=title,
                message=message,
            )

        # Ingest directly into unified alert service
        from app.modules.vms.services.event_service import EventService
        event_service = EventService(self.db)
        resp = await event_service.ingest_event(
            event_data={
                "camera_id": camera_id,
                "event_type": event_type,
                "severity": severity,
                "title": title,
                "message": message,
            },
            source_provider=camera.provider if camera else None,
            config_id=camera.vms_config_id if camera else None,
        )
        return resp.model_dump() if resp else {"status": "skipped", "camera_id": camera_id}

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
                VMSConfiguration.is_enabled.is_(True),
            ).order_by(VMSConfiguration.created_at.asc())
        )
        return result.scalars().first()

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

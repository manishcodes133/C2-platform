"""
RecordingResolver — Shared Recording Chunk Resolution
=====================================================
Single source of truth for resolving recording data for a camera + time range.

Both Playback and Export consume this resolver so that they always operate on
the exact same recording data:

    Playback                       Export
        ↓                              ↓
    RecordingResolver              RecordingResolver
        ↓                              ↓
    Ordered Recording Chunks       Ordered Recording Chunks
        ↓                              ↓
    Stream (playback-stream)       Merge → Trim → File (download)

The resolver encapsulates:
    - Camera UUID → provider camera ID resolution
    - Provider recording chunk lookup
    - Overlap detection with the requested interval
    - Chronological ordering
    - Playback URL generation (via provider)
    - Export URL generation (via provider)

The underlying provider (e.g. i2V) handles the actual chunk merging internally.
When `GetExportVideoUrl` or `EventPlaybackUrl` is called with a time range,
the provider finds all overlapping chunks, merges them, trims to the requested
boundaries, and returns a single result.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..adapters.factory import VMSProviderFactory, VMSProviderError
from ..adapters.provider import VMSProvider

logger = logging.getLogger(__name__)


@dataclass
class RecordingChunk:
    """A single recording segment from the provider."""

    id: str
    camera_id: str
    start: datetime
    end: datetime
    has_motion: bool = True
    duration_seconds: Optional[float] = None
    size_mb: Optional[float] = None
    has_audio: Optional[bool] = None

    @property
    def duration(self) -> float:
        """Duration in seconds."""
        if self.duration_seconds is not None:
            return self.duration_seconds
        return (self.end - self.start).total_seconds()


@dataclass
class ResolvedRecording:
    """Result of recording resolution: the resolved provider ID + ordered chunks."""

    camera_id: str  # original C2 camera UUID
    provider_camera_id: str  # provider-native identifier
    start: datetime
    end: datetime
    chunks: list[RecordingChunk]
    provider: Optional[VMSProvider] = None

    @property
    def total_duration_seconds(self) -> float:
        return sum(c.duration for c in self.chunks)

    @property
    def has_coverage(self) -> bool:
        return len(self.chunks) > 0


class RecordingResolver:
    """Resolves recording chunks for a camera and time range.

    This is the **single shared component** used by both playback and export.
    It performs camera resolution and chunk lookup through the provider,
    ensuring both features always see the same data.
    """

    def __init__(self, db: AsyncSession):
        self.db = db

    # ─── Public API ───────────────────────────────────────────────────────────

    async def resolve(
        self,
        camera_id: str,
        start: datetime,
        end: datetime,
    ) -> ResolvedRecording:
        """Resolve recording chunks for the given camera and time range.

        Steps:
            1. Resolve camera UUID → provider camera ID and specific VMSProvider
            2. Get recording chunks from provider
            3. Filter for overlapping chunks
            4. Order chronologically
            5. Return ResolvedRecording
        """
        provider, provider_id = await self._resolve_provider_and_camera(camera_id)

        logger.info(
            "[RecordingResolver] Resolving recordings | camera=%s, provider_id=%s, "
            "start=%s, end=%s",
            camera_id, provider_id, start.isoformat(), end.isoformat(),
        )

        # Get chunks from provider
        raw_chunks = await provider.get_recordings(provider_id, start, end)

        # Parse and filter overlapping chunks
        chunks = self._parse_and_filter_chunks(raw_chunks, provider_id, start, end)

        # Sort chronologically
        chunks.sort(key=lambda c: c.start)

        logger.info(
            "[RecordingResolver] Resolved %d chunk(s) covering %s → %s",
            len(chunks), start.isoformat(), end.isoformat(),
        )

        return ResolvedRecording(
            camera_id=camera_id,
            provider_camera_id=provider_id,
            start=start,
            end=end,
            chunks=chunks,
            provider=provider,
        )

    async def get_playback_url(
        self,
        resolved: ResolvedRecording,
    ) -> Optional[dict]:
        """Get the playback stream URL for a resolved recording.

        The provider (e.g. i2V) internally handles chunk merging and returns
        a single streaming URL for the entire time range.
        """
        if not resolved.has_coverage:
            logger.warning(
                "[RecordingResolver] No coverage for playback | camera=%s",
                resolved.camera_id,
            )
            return None

        provider = resolved.provider or await self._get_active_provider()
        result = await provider.get_playback_url(
            resolved.provider_camera_id,
            resolved.start,
            resolved.end,
        )

        if result and isinstance(result, dict) and (result.get("playback_url") or result.get("session_id") or result.get("offer_sdp")):
            logger.info("[RecordingResolver] Playback URL/WebRTC session generated successfully")
        else:
            logger.warning("[RecordingResolver] No playback URL or session returned from provider")

        return result

    async def get_export_url(
        self,
        resolved: ResolvedRecording,
        file_format: str = "mp4",
    ) -> dict:
        """Get the export download for a resolved recording.

        The provider (e.g. i2V) internally handles chunk merging, trimming to
        the requested boundaries, and generates a single output file.

        This uses the same provider_camera_id and time range as playback,
        ensuring the exported file contains exactly what the operator saw.
        """
        if not resolved.has_coverage:
            logger.warning(
                "[RecordingResolver] No coverage for export | camera=%s",
                resolved.camera_id,
            )
            return {
                "id": f"export_{resolved.provider_camera_id}",
                "camera_id": resolved.camera_id,
                "status": "failed",
                "error": "No recording exists for the selected time range",
            }

        provider = resolved.provider or await self._get_active_provider()
        result = await provider.export_recording(
            resolved.provider_camera_id,
            resolved.start,
            resolved.end,
            file_format,
        )

        return result

    # ─── Private helpers ──────────────────────────────────────────────────────

    async def _resolve_provider_and_camera(
        self, camera_id: str
    ) -> tuple[VMSProvider, str]:
        """Resolve specific VMSProvider and provider_camera_id for a camera."""
        from fastapi import HTTPException
        from app.models import VMSCamera, VMSConfiguration

        camera: Optional[VMSCamera] = None
        provider_camera_id = camera_id

        try:
            camera_uuid = UUID(camera_id)
            cam_res = await self.db.execute(
                select(VMSCamera).where(VMSCamera.id == camera_uuid)
            )
            camera = cam_res.scalar_one_or_none()
        except (ValueError, TypeError):
            cam_res = await self.db.execute(
                select(VMSCamera).where(VMSCamera.provider_camera_id == str(camera_id))
            )
            camera = cam_res.scalars().first()

        if not camera:
            raise HTTPException(status_code=404, detail=f"Camera '{camera_id}' not found")

        provider_camera_id = camera.provider_camera_id
        if not provider_camera_id or not provider_camera_id.strip():
            raise HTTPException(status_code=400, detail="Provider camera identifier not configured")

        if not camera.vms_config_id:
            raise HTTPException(
                status_code=400,
                detail=f"Camera '{camera.name or camera_id}' has no assigned VMS configuration",
            )

        cfg_res = await self.db.execute(
            select(VMSConfiguration).where(VMSConfiguration.id == camera.vms_config_id)
        )
        cfg = cfg_res.scalar_one_or_none()
        if not cfg:
            raise HTTPException(
                status_code=404,
                detail=f"VMS configuration for camera '{camera_id}' not found",
            )
        if not cfg.is_enabled:
            raise HTTPException(
                status_code=400,
                detail=f"VMS configuration '{cfg.name}' is disabled",
            )

        return VMSProviderFactory.get_or_create(cfg), provider_camera_id

    async def _get_active_provider(self) -> VMSProvider:
        """Load an active enabled VMS provider."""
        from app.models import VMSConfiguration

        result = await self.db.execute(
            select(VMSConfiguration).where(
                VMSConfiguration.is_enabled.is_(True),
            ).order_by(VMSConfiguration.created_at.asc())
        )
        config = result.scalars().first()
        if config is None:
            raise VMSProviderError(
                "No enabled VMS configuration found."
            )
        return VMSProviderFactory.get_or_create(config)

    async def _resolve_provider_camera_id(self, camera_id: str) -> str:
        """Resolve a C2 camera UUID to the provider-specific identifier."""
        _, provider_id = await self._resolve_provider_and_camera(camera_id)
        return provider_id

    def _parse_and_filter_chunks(
        self,
        raw_chunks: list[dict],
        camera_id: str,
        start: datetime,
        end: datetime,
    ) -> list[RecordingChunk]:
        """Parse raw provider chunks and filter for those overlapping the range."""
        chunks: list[RecordingChunk] = []

        def _to_utc(dt: datetime) -> datetime:
            if dt.tzinfo is None:
                return dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(timezone.utc)

        norm_start = _to_utc(start) if isinstance(start, datetime) else start
        norm_end = _to_utc(end) if isinstance(end, datetime) else end

        for raw in raw_chunks:
            try:
                chunk_start_val = raw.get("start", "")
                chunk_end_val = raw.get("end", "")

                # Parse dates
                if isinstance(chunk_start_val, datetime):
                    chunk_start = chunk_start_val
                else:
                    s_clean = str(chunk_start_val).replace("Z", "+00:00")
                    chunk_start = datetime.fromisoformat(s_clean)

                if isinstance(chunk_end_val, datetime):
                    chunk_end = chunk_end_val
                else:
                    e_clean = str(chunk_end_val).replace("Z", "+00:00")
                    chunk_end = datetime.fromisoformat(e_clean)

                chunk_start_utc = _to_utc(chunk_start)
                chunk_end_utc = _to_utc(chunk_end)

                # Check overlap: chunk overlaps [start, end] if
                # chunk_start <= end AND chunk_end >= start
                if chunk_start_utc <= norm_end and chunk_end_utc >= norm_start:
                    chunks.append(RecordingChunk(
                        id=raw.get("id", f"{camera_id}_{chunk_start.timestamp()}"),
                        camera_id=camera_id,
                        start=chunk_start,
                        end=chunk_end,
                        has_motion=raw.get("has_motion", True),
                        duration_seconds=raw.get("duration_seconds"),
                        size_mb=raw.get("size_mb"),
                        has_audio=raw.get("has_audio"),
                    ))
            except (ValueError, TypeError) as e:
                logger.warning(
                    "[RecordingResolver] Skipping unparseable chunk: %r (%s)",
                    raw, e,
                )

        # Fallback for providers (like i2V) that return synthetic range chunk or when raw_chunks were returned
        if not chunks and raw_chunks:
            logger.info("[RecordingResolver] Using fallback synthetic chunk for camera=%s", camera_id)
            chunks.append(RecordingChunk(
                id=f"{camera_id}_{start.timestamp()}_{end.timestamp()}",
                camera_id=camera_id,
                start=start,
                end=end,
                has_motion=True,
            ))

        return chunks

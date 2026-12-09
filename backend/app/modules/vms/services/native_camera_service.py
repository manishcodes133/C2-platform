"""
Native Camera Service
=====================
C2-native ONVIF / RTSP cameras, stored in the existing ``assets`` and
``vms_cameras`` tables:

    vms_cameras.provider            "native_onvif" | "native_rtsp"
    vms_cameras.vms_config_id       NULL (no external VMS)
    vms_cameras.provider_camera_id  Camera ID entered by the administrator
    vms_cameras.stream_url(_secondary)  credential-free RTSP URLs
    vms_cameras.extra_data["native"]    non-secret connection metadata
    vms_cameras.source_username / source_password_encrypted
                                    credentials; table-only columns, read and
                                    written here with explicit Core statements

MediaMTX safety rules (enforced here, relied on by reconcile and restore):
    - A native path is only ever ADDED when absent. An existing path is a
      no-op; its source is compared (without credentials) to verify ownership
      and is never overwritten, except by an administrator's edit.
    - If credentials cannot be decrypted or the stored source is invalid or no
      longer permitted, nothing is sent to MediaMTX at all.
    - Native code never removes a path other than the one it just created in
      the same failed request. Deselect / delete use the existing flows.
"""

from __future__ import annotations

import asyncio
import logging
import uuid
from datetime import datetime, timezone
from typing import Optional
from urllib.parse import urlsplit
from uuid import UUID

from sqlalchemy import func, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Asset, VMSCamera

from ..schemas.native_camera import (
    NativeCameraCreate, NativeCameraResponse, NativeCameraTestResponse, NativeCameraUpdate,
)
from .mediamtx_manager import MediaMTXError, get_mediamtx_manager
from .native_network_policy import NativeTargetDenied, check_host, check_port, url_host
from .onvif_client import OnvifClient, OnvifError
from .rtsp_probe import RtspSource, RtspUrlError, normalize_path, parse_rtsp_url, probe_rtsp

logger = logging.getLogger(__name__)

NATIVE_PROVIDERS = frozenset({"native_onvif", "native_rtsp"})
PROVIDER_FOR = {"onvif": "native_onvif", "rtsp": "native_rtsp"}
CONNECTION_FOR = {v: k for k, v in PROVIDER_FOR.items()}
_T = VMSCamera.__table__


def is_native_provider(provider: Optional[str]) -> bool:
    return (provider or "").lower() in NATIVE_PROVIDERS


def path_name(camera_id) -> str:
    """Same naming as StreamService._camera_path, so playback needs no changes."""
    return f"camera_{camera_id}"


class NativeCameraError(Exception):
    """Safe-to-return failure: HTTP status, stable code, plain message."""

    def __init__(self, status_code: int, code: str, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


# ─── Schema readiness ─────────────────────────────────────────────────────────

_schema_ready = False


def reset_schema_cache() -> None:
    global _schema_ready
    _schema_ready = False


async def native_schema_ready(db: AsyncSession) -> bool:
    """True once vms_cameras has the native credential columns (cached once true)."""
    global _schema_ready
    if _schema_ready:
        return True
    rows = await db.execute(text(
        "SELECT count(*) FROM information_schema.columns "
        "WHERE table_schema = current_schema() AND table_name = 'vms_cameras' "
        "AND column_name IN ('source_username', 'source_password_encrypted')"
    ))
    _schema_ready = rows.scalar() == 2
    return _schema_ready


# ─── Small helpers ────────────────────────────────────────────────────────────

def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _public_source(native: dict, sub: bool = False) -> Optional[RtspSource]:
    """Credential-free source from stored metadata (raises on invalid data)."""
    host = native.get("ip_address")
    port = native.get("sub_rtsp_port" if sub else "rtsp_port")
    path = native.get("sub_stream_path" if sub else "rtsp_path")
    if sub and not path:
        return None
    address = check_host(host)
    return RtspSource(host=str(address), port=check_port(port, "RTSP port"), path=normalize_path(path))


def _strip_userinfo(source: Optional[str]) -> Optional[str]:
    """Normalize an RTSP URL for ownership comparison (no credentials)."""
    if not source or not isinstance(source, str):
        return None
    try:
        parts = urlsplit(source.replace("rtsptcp://", "rtsp://"))
        host = (parts.hostname or "").lower()
        port = parts.port or 554
    except ValueError:
        return None
    host = f"[{host}]" if ":" in host else host
    path = parts.path or "/"
    if parts.query:
        path = f"{path}?{parts.query}"
    return f"{parts.scheme.lower()}://{host}:{port}{path}"


def _denied(exc: NativeTargetDenied) -> NativeCameraError:
    return NativeCameraError(400, exc.code, exc.message)


def _probe_failed(result) -> NativeCameraError:
    return NativeCameraError(422, result.code, result.message)


def _onvif_failed(exc: OnvifError) -> NativeCameraError:
    status = 401 if exc.code == "auth_failed" else 422
    return NativeCameraError(status, f"onvif_{exc.code}", exc.message)


def _probe_timeout() -> float:
    from app.config import settings
    return float(getattr(settings, "NATIVE_CAMERA_PROBE_TIMEOUT_SECONDS", 5.0))


# ─── Service ──────────────────────────────────────────────────────────────────

class NativeCameraService:
    def __init__(self, db: AsyncSession, onvif_transport=None):
        self.db = db
        self._onvif_transport = onvif_transport  # tests inject an httpx transport

    @property
    def mediamtx(self):
        return get_mediamtx_manager()

    async def require_schema(self) -> None:
        if not await native_schema_ready(self.db):
            raise NativeCameraError(
                503, "migration_required",
                "Native camera support requires the database migration (see docs/native-camera-integration.md)",
            )

    # Credentials --------------------------------------------------------------

    async def _read_credentials(self, camera_id) -> tuple[Optional[str], Optional[str], bool]:
        """(username, password, has_password). Raises ValueError if decryption fails."""
        from app.core.encryption import decrypt_password

        row = (await self.db.execute(
            select(_T.c.source_username, _T.c.source_password_encrypted).where(_T.c.id == camera_id)
        )).one_or_none()
        if row is None:
            return None, None, False
        encrypted = row.source_password_encrypted
        password = decrypt_password(encrypted) if encrypted else None
        return row.source_username, password, bool(encrypted)

    async def _has_password(self, camera_id) -> tuple[Optional[str], bool]:
        row = (await self.db.execute(
            select(_T.c.source_username, _T.c.source_password_encrypted).where(_T.c.id == camera_id)
        )).one_or_none()
        if row is None:
            return None, False
        return row.source_username, bool(row.source_password_encrypted)

    async def _write_credentials(self, camera_id, username: Optional[str], password: Optional[str]) -> None:
        from app.core.encryption import encrypt_password

        await self.db.execute(
            update(_T).where(_T.c.id == camera_id).values(
                source_username=username or None,
                source_password_encrypted=encrypt_password(password) if password else None,
            )
        )

    # Registration sources (used by reconcile / restore / playback) ------------

    async def source_for_registration(self, camera: VMSCamera) -> Optional[str]:
        """Credential-bearing source for MediaMTX, or None if it must not be sent."""
        native = (camera.extra_data or {}).get("native") or {}
        try:
            source = _public_source(native)
        except (NativeTargetDenied, RtspUrlError, ValueError, TypeError) as exc:
            logger.warning("Native camera %s: stored source not usable (%s); MediaMTX left unchanged",
                           camera.id, getattr(exc, "code", type(exc).__name__))
            return None
        try:
            username, password, _has = await self._read_credentials(camera.id)
        except ValueError:
            logger.warning("Native camera %s: credentials cannot be decrypted; MediaMTX left unchanged", camera.id)
            return None
        return source.url(username, password)

    def _owned(self, existing_source: Optional[str], camera: VMSCamera) -> bool:
        try:
            expected = _public_source((camera.extra_data or {}).get("native") or {})
        except (NativeTargetDenied, RtspUrlError, ValueError, TypeError):
            return False
        return _strip_userinfo(existing_source) == _strip_userinfo(expected.public_url)

    async def ensure_path(self, camera: VMSCamera, known: Optional[dict] = None) -> str:
        """
        Make sure a selected native camera has its MediaMTX path. Never patches
        or removes. Returns "added" | "present" | "conflict" | "skipped" |
        "unavailable" | "not_applicable".
        """
        if not is_native_provider(camera.provider) or not camera.is_selected:
            return "not_applicable"
        name = path_name(camera.id)
        if known is not None:
            exists, existing_source = name in known, known.get(name)
        else:
            try:
                existing = await self.mediamtx.get_path_config(name)
            except MediaMTXError:
                return "unavailable"
            exists = existing is not None
            existing_source = existing.get("source") if existing else None
        if exists:
            return self._verify_existing(name, existing_source, camera)

        source = await self.source_for_registration(camera)
        if source is None:
            return "skipped"
        outcome = await self.mediamtx.add_path_if_absent(name, source)
        if outcome == "added":
            return "added"
        if outcome == "exists":  # created concurrently: verify, never overwrite
            try:
                existing = await self.mediamtx.get_path_config(name)
            except MediaMTXError:
                return "unavailable"
            return self._verify_existing(name, existing.get("source") if existing else None, camera)
        return "unavailable"

    def _verify_existing(self, name: str, existing_source: Optional[str], camera: VMSCamera) -> str:
        if self._owned(existing_source, camera):
            return "present"
        logger.warning("MediaMTX path %s exists with a different source; left unchanged", name)
        return "conflict"

    async def ensure_path_by_id(self, camera_id: UUID) -> str:
        if not await native_schema_ready(self.db):
            return "not_applicable"
        camera = (await self.db.execute(select(VMSCamera).where(VMSCamera.id == camera_id))).scalar_one_or_none()
        if camera is None:
            return "not_applicable"
        return await self.ensure_path(camera)

    async def restore_paths(self) -> dict:
        """Add missing native paths only. One list call; no patch, no delete."""
        stats = {"status": "ok", "native": 0, "added": 0, "present": 0, "conflict": 0,
                 "skipped": 0, "unavailable": 0, "streaming": 0}
        cameras = (await self.db.execute(
            select(VMSCamera).where(VMSCamera.provider.in_(NATIVE_PROVIDERS), VMSCamera.is_selected.is_(True))
        )).scalars().all()
        stats["native"] = len(cameras)
        if not cameras:
            return stats
        try:
            known = await self.mediamtx.list_path_configs()
        except MediaMTXError:
            stats["status"] = "mediamtx_unavailable"
            return stats
        for camera in cameras:
            try:
                outcome = await self.ensure_path(camera, known=known)
            except Exception:  # noqa: BLE001 - one camera never stops the others
                logger.warning("Native path restore failed for camera %s", camera.id, exc_info=True)
                outcome = "unavailable"
            stats[outcome] = stats.get(outcome, 0) + 1
        await self._refresh_streaming_state(cameras, stats)
        return stats

    async def _refresh_streaming_state(self, cameras, stats: dict) -> None:
        """Record which native paths MediaMTX reports ready (no camera connections)."""
        try:
            ready = {p.name for p in await self.mediamtx.list_paths() if p.ready}
        except Exception:  # noqa: BLE001
            return
        dirty = False
        for camera in cameras:
            extra = dict(camera.extra_data or {})
            native = dict(extra.get("native") or {})
            state = native.get("connection_state")
            changed = False
            if path_name(camera.id) in ready:
                stats["streaming"] += 1
                if state != "streaming":
                    native["connection_state"] = "streaming"
                    camera.status, camera.is_connected = "online", True
                    camera.last_seen = datetime.now(timezone.utc)
                    changed = True
            elif state == "streaming":
                native["connection_state"] = "connected"
                changed = True
            if changed:
                extra["native"] = native
                camera.extra_data = extra
                dirty = True
        if dirty:
            await self.db.commit()

    # Source resolution --------------------------------------------------------

    def _manual_source(self, address, rtsp_port, rtsp_url, rtsp_path):
        """(RtspSource, url_username, url_password) for manual RTSP input."""
        if rtsp_url:
            parsed = parse_rtsp_url(rtsp_url)
            if parsed.host.strip("[]") != str(address):
                url_address = check_host(parsed.host)
                if url_address != address:
                    raise RtspUrlError("rtsp_host_mismatch", "The RTSP URL host must match the camera IP address")
            port = check_port(parsed.port or rtsp_port or 554, "RTSP port")
            return RtspSource(str(address), port, parsed.path), parsed.username, parsed.password
        if rtsp_path is None:
            raise RtspUrlError("rtsp_source_required", "Enter a complete RTSP URL or an RTSP path")
        return RtspSource(str(address), check_port(rtsp_port or 554, "RTSP port"), normalize_path(rtsp_path)), None, None

    async def inspect_onvif(self, ip_address: str, onvif_port: int, username, password) -> dict:
        try:
            address = check_host(ip_address)
            client = OnvifClient(address, onvif_port, username, password, _probe_timeout(),
                                 transport=self._onvif_transport)
            info = await client.inspect()
        except NativeTargetDenied as exc:
            raise _denied(exc) from None
        except OnvifError as exc:
            raise _onvif_failed(exc) from None
        return info.public()

    async def discover_onvif(self, ip_address: str) -> dict:
        from .onvif_client import ws_discovery_probe

        try:
            address = check_host(ip_address)
        except NativeTargetDenied as exc:
            raise _denied(exc) from None
        try:
            found = await ws_discovery_probe(address, _probe_timeout())
        except OnvifError as exc:
            raise _onvif_failed(exc) from None
        except OSError:
            found = None
        if not found:
            return {"found": False, "onvif_ports": [], "scopes": [],
                    "message": "No WS-Discovery answer; enter the ONVIF port manually"}
        return {"found": True, **found}

    async def test_rtsp(self, ip_address, rtsp_port, rtsp_url, rtsp_path, username, password) -> dict:
        try:
            address = check_host(ip_address)
            source, url_user, url_pass = self._manual_source(address, rtsp_port, rtsp_url, rtsp_path)
        except NativeTargetDenied as exc:
            raise _denied(exc) from None
        except RtspUrlError as exc:
            raise NativeCameraError(400, exc.code, exc.message) from None
        result = await probe_rtsp(source, username or url_user, password if username else (password or url_pass))
        return {**result.public(), "stream_url": source.public_url}

    async def _resolve(self, connection_type: str, address, *, onvif_port, rtsp_port, rtsp_url, rtsp_path,
                       sub_url, sub_path, username, password, profile_token, sub_profile_token):
        """Resolve main/sub sources (+ONVIF info) without contacting MediaMTX."""
        info = None
        profile = sub_profile = None
        if connection_type == "rtsp":
            main, url_user, url_pass = self._manual_source(address, rtsp_port, rtsp_url, rtsp_path)
            if not username and url_user:
                username, password = url_user, url_pass
            sub = None
            if sub_url or sub_path:
                sub, _u, _p = self._manual_source(address, rtsp_port, sub_url, sub_path)
        else:
            if not profile_token:
                raise NativeCameraError(400, "onvif_profile_required", "Select an ONVIF stream profile")
            client = OnvifClient(address, onvif_port or 80, username, password, _probe_timeout(),
                                 transport=self._onvif_transport)
            try:
                info = await client.inspect()
            except OnvifError as exc:
                raise _onvif_failed(exc) from None
            by_token = {p.token: p for p in info.profiles}
            profile = by_token.get(profile_token)
            if profile is None:
                raise NativeCameraError(422, "onvif_profile_not_found", "The selected profile no longer exists")
            if not profile.rtsp_path:
                raise NativeCameraError(422, "onvif_stream_uri_unavailable",
                                        "The camera did not return a stream URI for this profile")
            main = RtspSource(str(address), profile.rtsp_port or 554, profile.rtsp_path)
            sub = None
            if sub_profile_token:
                sub_profile = by_token.get(sub_profile_token)
                if sub_profile and sub_profile.rtsp_path:
                    sub = RtspSource(str(address), sub_profile.rtsp_port or 554, sub_profile.rtsp_path)
        return main, sub, username, password, info, profile, sub_profile

    # Create -------------------------------------------------------------------

    async def create(self, data: NativeCameraCreate) -> NativeCameraResponse:
        await self.require_schema()
        try:
            address = check_host(data.ip_address)
            main, sub, username, password, info, profile, sub_profile = await self._resolve(
                data.connection_type, address, onvif_port=data.onvif_port, rtsp_port=data.rtsp_port,
                rtsp_url=data.rtsp_url, rtsp_path=data.rtsp_path, sub_url=data.sub_stream_url,
                sub_path=data.sub_stream_path, username=data.username, password=data.password,
                profile_token=data.onvif_profile_token, sub_profile_token=data.onvif_sub_profile_token,
            )
        except NativeTargetDenied as exc:
            raise _denied(exc) from None
        except RtspUrlError as exc:
            raise NativeCameraError(400, exc.code, exc.message) from None

        probe = await probe_rtsp(main, username, password)
        if not probe.ok:
            raise _probe_failed(probe)

        device = info.public() if info else {}
        native = {
            "connection_type": data.connection_type,
            "ip_address": str(address),
            "camera_port": data.camera_port,
            "onvif_port": (data.onvif_port or 80) if data.connection_type == "onvif" else data.onvif_port,
            "rtsp_port": main.port,
            "rtsp_path": main.path,
            "sub_rtsp_port": sub.port if sub else None,
            "sub_stream_path": sub.path if sub else None,
            "onvif_profile_token": profile.token if profile else None,
            "onvif_profile_name": profile.name if profile else None,
            "onvif_sub_profile_token": sub_profile.token if sub_profile else None,
            "media_service": device.get("media_service"),
            "manufacturer": data.manufacturer or device.get("manufacturer"),
            "model": data.model or device.get("model"),
            "serial_number": data.serial_number or device.get("serial_number"),
            "firmware_version": data.firmware_version or device.get("firmware_version"),
            "description": data.description,
            "connection_state": "connected",
            "last_check_at": _now_iso(),
            "last_error_code": None,
            "video_codec": probe.video_codec,
        }

        name = path_name("pending")
        added = False
        try:
            await self.db.execute(
                text("SELECT pg_advisory_xact_lock(hashtext(:key))"),
                {"key": f"native_camera:{data.camera_id}"},
            )
            duplicate = (await self.db.execute(
                select(VMSCamera.id).where(
                    VMSCamera.provider.in_(NATIVE_PROVIDERS),
                    VMSCamera.provider_camera_id == data.camera_id,
                )
            )).first()
            if duplicate:
                raise NativeCameraError(409, "camera_id_exists", "A native camera with this Camera ID already exists")

            asset = Asset(name=data.name, type="CAMERA", status="ACTIVE")
            if data.latitude is not None and data.longitude is not None:
                asset.location = func.ST_SetSRID(func.ST_MakePoint(data.longitude, data.latitude), 4326)
            self.db.add(asset)
            await self.db.flush()

            resolution = None
            if profile and profile.width and profile.height:
                resolution = f"{profile.width}x{profile.height}"
            camera = VMSCamera(
                id=uuid.uuid4(),
                asset_id=asset.id,
                vms_config_id=None,
                provider=PROVIDER_FOR[data.connection_type],
                provider_camera_id=data.camera_id,
                name=data.name,
                location=data.location,
                is_ptz=False,
                is_recording=False,
                has_audio=probe.has_audio,
                status="online",
                is_selected=True,
                stream_url=main.public_url,
                stream_url_secondary=sub.public_url if sub else None,
                resolution=resolution,
                codec=probe.video_codec,
                lat=data.latitude,
                lon=data.longitude,
                is_connected=True,
                last_seen=datetime.now(timezone.utc),
                extra_data={"native": native},
            )
            self.db.add(camera)
            await self.db.flush()
            await self._write_credentials(camera.id, username, password)

            name = path_name(camera.id)
            outcome = await self.mediamtx.add_path_if_absent(name, main.url(username, password))
            if outcome != "added":
                raise NativeCameraError(502, "mediamtx_registration_failed",
                                        "The stream could not be registered with the media server")
            added = True
            try:
                registered = await self.mediamtx.get_path_config(name)
            except MediaMTXError:
                registered = None
            if registered is None or not self._owned(registered.get("source"), camera):
                raise NativeCameraError(502, "mediamtx_registration_unverified",
                                        "The media server did not confirm the stream registration")
            await self.db.commit()
        except NativeCameraError:
            await self._abort_create(name, added)
            raise
        except Exception:
            await self._abort_create(name, added)
            logger.exception("Native camera creation failed (camera_id=%s)", data.camera_id)
            raise NativeCameraError(500, "create_failed", "The camera could not be saved") from None

        logger.info("Native camera created: id=%s provider=%s path=%s", camera.id, camera.provider, name)
        return await self.get(camera.id)

    async def _abort_create(self, name: str, added: bool) -> None:
        try:
            await self.db.rollback()
        finally:
            if added:
                # Only the path this request created; never a pre-existing one.
                try:
                    await self.mediamtx.remove_path(name)
                except Exception:  # noqa: BLE001
                    logger.warning("Could not remove MediaMTX path %s after failed create", name)

    # Read ---------------------------------------------------------------------

    async def _load(self, camera_id: UUID) -> VMSCamera:
        camera = (await self.db.execute(select(VMSCamera).where(VMSCamera.id == camera_id))).scalar_one_or_none()
        if camera is None or not is_native_provider(camera.provider):
            raise NativeCameraError(404, "not_found", "Native camera not found")
        return camera

    async def get(self, camera_id: UUID) -> NativeCameraResponse:
        await self.require_schema()
        camera = await self._load(camera_id)
        username, has_password = await self._has_password(camera.id)
        return self._to_response(camera, username, has_password)

    async def list(self) -> list[NativeCameraResponse]:
        """All native cameras (managed and unmanaged) with their event counts."""
        from ..models import VMSCameraEvent

        await self.require_schema()
        cameras = (await self.db.execute(
            select(VMSCamera).where(VMSCamera.provider.in_(NATIVE_PROVIDERS)).order_by(VMSCamera.name)
        )).scalars().all()
        if not cameras:
            return []
        ids = [c.id for c in cameras]
        secrets = {
            row.id: (row.source_username, bool(row.source_password_encrypted))
            for row in (await self.db.execute(
                select(_T.c.id, _T.c.source_username, _T.c.source_password_encrypted).where(_T.c.id.in_(ids))
            )).all()
        }
        counts = dict((await self.db.execute(
            select(VMSCameraEvent.camera_id, func.count(VMSCameraEvent.id))
            .where(VMSCameraEvent.camera_id.in_(ids)).group_by(VMSCameraEvent.camera_id)
        )).all())
        result = []
        for camera in cameras:
            username, has_password = secrets.get(camera.id, (None, False))
            response = self._to_response(camera, username, has_password)
            response.event_count = int(counts.get(camera.id, 0))
            result.append(response)
        return result

    @staticmethod
    def _to_response(camera: VMSCamera, username: Optional[str], has_password: bool) -> NativeCameraResponse:
        native = (camera.extra_data or {}).get("native") or {}
        return NativeCameraResponse(
            id=camera.id, asset_id=camera.asset_id, camera_id=camera.provider_camera_id,
            name=camera.name, provider=camera.provider,
            connection_type=native.get("connection_type") or CONNECTION_FOR.get(camera.provider, "rtsp"),
            ip_address=native.get("ip_address"), camera_port=native.get("camera_port"),
            onvif_port=native.get("onvif_port"), rtsp_port=native.get("rtsp_port"),
            rtsp_path=native.get("rtsp_path"), sub_stream_path=native.get("sub_stream_path"),
            stream_url=camera.stream_url, stream_url_secondary=camera.stream_url_secondary,
            username=username, has_password=has_password,
            onvif_profile_token=native.get("onvif_profile_token"),
            onvif_profile_name=native.get("onvif_profile_name"),
            onvif_sub_profile_token=native.get("onvif_sub_profile_token"),
            manufacturer=native.get("manufacturer"), model=native.get("model"),
            serial_number=native.get("serial_number"), firmware_version=native.get("firmware_version"),
            description=native.get("description"), location=camera.location,
            latitude=camera.lat, longitude=camera.lon, status=camera.status or "unknown",
            connection_state=native.get("connection_state") or "registered",
            is_connected=bool(camera.is_connected), is_selected=bool(camera.is_selected),
            video_codec=native.get("video_codec") or camera.codec,
            last_check_at=native.get("last_check_at"), last_error_code=native.get("last_error_code"),
            created_at=camera.created_at, updated_at=camera.updated_at,
        )

    # Update -------------------------------------------------------------------

    async def update(self, camera_id: UUID, data: NativeCameraUpdate) -> NativeCameraResponse:
        await self.require_schema()
        camera = await self._load(camera_id)
        native = dict((camera.extra_data or {}).get("native") or {})
        connection_type = native.get("connection_type") or CONNECTION_FOR[camera.provider]
        fields = data.model_fields_set

        try:
            old_user, old_password, _had = await self._read_credentials(camera.id)
            credentials_ok = True
        except ValueError:
            old_user, old_password, credentials_ok = None, None, False

        username = data.username if "username" in fields else old_user
        if "password" in fields and data.password is not None:
            password = data.password or None
        else:
            password = old_password
        connection_keys = {"ip_address", "rtsp_port", "rtsp_url", "rtsp_path", "sub_stream_url", "sub_stream_path",
                           "onvif_port", "onvif_profile_token", "onvif_sub_profile_token", "username", "password"}
        connection_changed = bool(fields & connection_keys)

        main = sub = None
        if connection_changed:
            if not credentials_ok and "password" not in fields and old_user:
                raise NativeCameraError(409, "credentials_unavailable",
                                        "Stored credentials cannot be read; enter the password again")
            try:
                address = check_host(data.ip_address if "ip_address" in fields else native.get("ip_address"))
                rtsp_url = data.rtsp_url if "rtsp_url" in fields else None
                rtsp_path = data.rtsp_path if "rtsp_path" in fields else (None if rtsp_url else native.get("rtsp_path"))
                sub_url = data.sub_stream_url if "sub_stream_url" in fields else None
                sub_path = (data.sub_stream_path if "sub_stream_path" in fields
                            else (None if sub_url else native.get("sub_stream_path")))
                main, sub, username, password, info, profile, sub_profile = await self._resolve(
                    connection_type, address,
                    onvif_port=data.onvif_port if "onvif_port" in fields else native.get("onvif_port"),
                    rtsp_port=data.rtsp_port if "rtsp_port" in fields else native.get("rtsp_port"),
                    rtsp_url=rtsp_url, rtsp_path=rtsp_path, sub_url=sub_url, sub_path=sub_path,
                    username=username, password=password,
                    profile_token=(data.onvif_profile_token if "onvif_profile_token" in fields
                                   else native.get("onvif_profile_token")),
                    sub_profile_token=(data.onvif_sub_profile_token if "onvif_sub_profile_token" in fields
                                       else native.get("onvif_sub_profile_token")),
                )
            except NativeTargetDenied as exc:
                raise _denied(exc) from None
            except RtspUrlError as exc:
                raise NativeCameraError(400, exc.code, exc.message) from None
            probe = await probe_rtsp(main, username, password)
            if not probe.ok:
                raise _probe_failed(probe)   # nothing changed yet
            native.update({
                "ip_address": main.host, "rtsp_port": main.port, "rtsp_path": main.path,
                "sub_rtsp_port": sub.port if sub else None, "sub_stream_path": sub.path if sub else None,
                "connection_state": "connected", "last_check_at": _now_iso(), "last_error_code": None,
                "video_codec": probe.video_codec,
            })
            if "onvif_port" in fields:
                native["onvif_port"] = data.onvif_port
            if profile is not None:
                native["onvif_profile_token"], native["onvif_profile_name"] = profile.token, profile.name
            if connection_type == "onvif":
                native["onvif_sub_profile_token"] = sub_profile.token if sub_profile else None
                device = info.public() if info else {}
                for key in ("manufacturer", "model", "serial_number", "firmware_version"):
                    native[key] = native.get(key) or device.get(key)

        for key in ("manufacturer", "model", "serial_number", "firmware_version", "description"):
            if key in fields:
                native[key] = getattr(data, key)
        if "camera_port" in fields:
            native["camera_port"] = data.camera_port

        old_source = None
        if connection_changed and credentials_ok:
            try:
                old_source = _public_source((camera.extra_data or {}).get("native") or {}).url(old_user, old_password)
            except (NativeTargetDenied, RtspUrlError, ValueError, TypeError):
                old_source = None

        patched = False
        name = path_name(camera.id)
        try:
            asset = (await self.db.execute(select(Asset).where(Asset.id == camera.asset_id))).scalar_one_or_none()
            if "name" in fields and data.name:
                camera.name = data.name
                if asset is not None:
                    asset.name = data.name
            if "location" in fields:
                camera.location = data.location
            if "latitude" in fields or "longitude" in fields:
                lat = data.latitude if "latitude" in fields else camera.lat
                lon = data.longitude if "longitude" in fields else camera.lon
                camera.lat, camera.lon = lat, lon
                if asset is not None:
                    asset.location = (func.ST_SetSRID(func.ST_MakePoint(lon, lat), 4326)
                                      if lat is not None and lon is not None else None)
            if main is not None:
                camera.stream_url = main.public_url
                camera.stream_url_secondary = sub.public_url if sub else None
                camera.status, camera.is_connected = "online", True
                camera.last_seen = datetime.now(timezone.utc)
            extra = dict(camera.extra_data or {})
            extra["native"] = native
            camera.extra_data = extra
            camera.updated_at = datetime.now(timezone.utc)
            await self.db.flush()
            if connection_changed:
                await self._write_credentials(camera.id, username, password)

            if main is not None and camera.is_selected:
                new_source = main.url(username, password)
                if await self.mediamtx.update_path(name, new_source):
                    patched = True
                else:
                    try:
                        existing = await self.mediamtx.get_path_config(name)
                    except MediaMTXError:
                        existing = {"unknown": True}
                    if existing is not None or await self.mediamtx.add_path_if_absent(name, new_source) != "added":
                        raise NativeCameraError(502, "mediamtx_update_failed",
                                                "The media server could not apply the new stream source")
            await self.db.commit()
        except NativeCameraError:
            await self.db.rollback()
            raise
        except Exception:
            await self.db.rollback()
            if patched and old_source:
                # Put the previous, known-good source back.
                if not await self.mediamtx.update_path(name, old_source):
                    logger.error("Could not restore previous MediaMTX source for %s", name)
            logger.exception("Native camera update failed (id=%s)", camera_id)
            raise NativeCameraError(500, "update_failed", "The camera could not be updated") from None

        return await self.get(camera_id)

    # Test ---------------------------------------------------------------------

    async def test_existing(self, camera_id: UUID) -> NativeCameraTestResponse:
        await self.require_schema()
        camera = await self._load(camera_id)
        native = dict((camera.extra_data or {}).get("native") or {})
        try:
            source = _public_source(native)
            username, password, _has = await self._read_credentials(camera.id)
            result = await probe_rtsp(source, username, password)
            code, ok, message = result.code, result.ok, result.message
        except ValueError as exc:
            result = None
            code = getattr(exc, "code", "credentials_unavailable")
            ok, message = False, getattr(exc, "message", "Stored credentials cannot be read")

        registered = ready = None
        try:
            registered = (await self.mediamtx.get_path_config(path_name(camera.id))) is not None
            path = await self.mediamtx.get_path(path_name(camera.id))
            ready = bool(path and path.ready)
        except MediaMTXError:
            pass

        state = "streaming" if (ok and ready) else ("connected" if ok else "offline")
        native.update({"connection_state": state, "last_check_at": _now_iso(),
                       "last_error_code": None if ok else code})
        if result is not None and result.video_codec:
            native["video_codec"] = result.video_codec
        extra = dict(camera.extra_data or {})
        extra["native"] = native
        camera.extra_data = extra
        camera.status = "online" if ok else "offline"
        camera.is_connected = ok
        if ok:
            camera.last_seen = datetime.now(timezone.utc)
        await self.db.commit()

        return NativeCameraTestResponse(
            camera_id=camera.id, ok=ok, code=code, message=message, connection_state=state,
            has_video=bool(result and result.has_video), has_audio=bool(result and result.has_audio),
            video_codec=result.video_codec if result else None,
            mediamtx_path_registered=registered, mediamtx_path_ready=ready,
        )


# ─── Background restore ───────────────────────────────────────────────────────

_restore_lock = asyncio.Lock()
RESTORE_INTERVAL_SECONDS = 60


async def restore_native_paths(session_factory=None) -> dict:
    """One restore pass. Serialized per process; safe to run repeatedly."""
    if session_factory is None:
        from app.database import AsyncSessionLocal as session_factory  # noqa: N813
    async with _restore_lock:
        async with session_factory() as db:
            if not await native_schema_ready(db):
                return {"status": "schema_not_ready"}
            return await NativeCameraService(db).restore_paths()


async def native_path_restore_loop(interval: float = RESTORE_INTERVAL_SECONDS, session_factory=None) -> None:
    """Background worker: restore once at start, then every ``interval`` seconds."""
    while True:
        try:
            stats = await restore_native_paths(session_factory)
            if stats.get("added") or stats.get("conflict") or stats.get("status") not in ("ok", "schema_not_ready"):
                logger.info("Native camera path restore: %s", stats)
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # noqa: BLE001 - keep the worker alive
            logger.warning("Native camera path restore failed: %s", type(exc).__name__)
        await asyncio.sleep(interval)

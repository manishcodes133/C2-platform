"""
FaceChk -> Postgres punch ingestion.

What this does
--------------
Polls ``/api/public/detailed`` one calendar day at a time across a rolling
window (the API refuses multi-day ranges), converts each punch into
an :class:`AccessEvent`, resolves it to a door via ``device_name``, and updates
that door's "last access" fields and online flag. Optionally acknowledges the
ingested rows back to FaceChk.

Set ``FACECHK_DEVICE_USAGE=ACCESS-CONTROL`` to pull only door-reader punches
and ignore canteen and attendance-only terminals. Leave it blank (the default)
to take every device — a customer whose readers are still registered with usage
ATTENDANCE would otherwise get an empty feed.

What it deliberately does not do
--------------------------------
``/api/public/detailed`` only returns *successful*, recognised punches —
every row from it is GRANTED. Denials of a *recognised* employee (wrong
shift, blacklisted, etc.) exist in the AMS portal ("Rejected Punch Logs")
but are not exposed by any public endpoint, so those still come from local
sources only — operator actions and door state transitions.

``/api/public/intruder`` (see :meth:`SyncService.sync_intruders`) covers the
other kind of denial: a face FaceChk could not recognise at all. Those are
pulled and stored as RESULT_DENIED, identified by the vendor's own
``intruder_id`` since there is no employee to name.

Idempotency
-----------
Events are keyed by ``(source='facechk', external_id=<FaceChk row id>)``. The
poll window is wider than the poll interval on purpose, so a restart or a
missed run backfills itself without creating duplicates.
"""

from __future__ import annotations

import base64
import logging
from datetime import date, datetime, timedelta, timezone
from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..client import (
    FaceChkClient,
    FaceChkError,
    FaceChkForbidden,
    FaceChkNotConfigured,
)
from ..config import settings
from ..models import (
    AccessDoor,
    AccessEmployee,
    AccessEvent,
    RESULT_GRANTED,
    RESULT_DENIED,
    SOURCE_FACECHK,
    SOURCE_FACECHK_INTRUDER,
)
from ..websocket import EVENT_SYNC_STATUS, broadcaster
from .serializers import zone_label

logger = logging.getLogger(__name__)

_LOCAL_TZ = datetime.now().astimezone().tzinfo


class SyncState:
    """Last-run facts, surfaced by the health and overview endpoints."""

    def __init__(self) -> None:
        self.last_run_at: Optional[datetime] = None
        self.last_success_at: Optional[datetime] = None
        self.last_error: Optional[str] = None
        self.events_ingested_last_run: int = 0
        self.events_ingested_total: int = 0
        self.employees_synced_at: Optional[datetime] = None
        self.running: bool = False
        # True when FaceChk accepted the token but refused the endpoint. This
        # is a permissions problem, not an outage, and needs a human — so it is
        # tracked separately and surfaced verbatim on the health endpoint.
        self.forbidden: bool = False
        # Literal body of the last rejected request, for debugging.
        self.last_request: Optional[dict] = None
        # Days FaceChk refused this run, keyed by ISO date.
        self.refused_days: dict[str, str] = {}

    @property
    def connected(self) -> bool:
        """True when the most recent run reached FaceChk without error."""
        return self.last_error is None and self.last_success_at is not None

    def as_dict(self) -> dict[str, Any]:
        return {
            "lastRunAt": self.last_run_at.isoformat() if self.last_run_at else None,
            "lastSuccessAt": (
                self.last_success_at.isoformat() if self.last_success_at else None
            ),
            "lastError": self.last_error,
            "eventsIngestedLastRun": self.events_ingested_last_run,
            "eventsIngestedTotal": self.events_ingested_total,
            "connected": self.connected,
            "running": self.running,
            "forbidden": self.forbidden,
            "lastRequest": self.last_request,
            "refusedDays": self.refused_days,
        }


state = SyncState()


def _sniff_image_mime(image_base64: str) -> str:
    """Detect the real image format from its magic bytes.

    FaceChk's ``image_mime_type`` field is not trustworthy: on this tenant it
    reports ``image/jpeg`` for punch photos that are actually Windows Bitmap
    (``BM`` header). Browsers refuse to render a data URI whose declared MIME
    type doesn't match its bytes, so the format is sniffed directly instead of
    trusting the vendor's label.
    """
    header = base64.b64decode(image_base64[:12] + "==", validate=False)
    if header.startswith(b"BM"):
        return "image/bmp"
    if header.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if header.startswith(b"\x89PNG"):
        return "image/png"
    if header.startswith(b"GIF8"):
        return "image/gif"
    return "image/jpeg"


def resolve_facechk_image_url(value: Optional[str]) -> Optional[str]:
    """Resolve an enrolled-photo reference from FaceChk to a fetchable URL.

    ``/api/public/employee/list`` and ``/api/public/employee/detail`` return
    the enrolled photo as a path relative to the API host (e.g.
    ``"/images/<tenant>/enrollment/<date>/<emp>_<id>.jpeg"``), not base64 and
    not an absolute URL. Storing that path verbatim made every enrolled
    picture render as a broken ``data:image/jpeg;base64,/images/...`` URI.
    """
    if not value:
        return None
    value = value.strip()
    if not value or value.startswith(("http://", "https://", "data:")):
        return value or None
    return settings.facechk_base_url.rstrip("/") + "/" + value.lstrip("/")


def _parse_punch_moment(row: dict[str, Any]) -> Optional[datetime]:
    """Combine FaceChk's ``date`` + ``time`` into an aware datetime.

    The vendor documents ``YYYY-MM-DD`` and ``HH:mm:ss`` in device-local time
    and provides no offset, so the server's local zone is applied and the
    result stored as UTC.
    """
    raw_date = (row.get("date") or "").strip()
    raw_time = (row.get("time") or "00:00:00").strip()
    if not raw_date:
        created = (row.get("createdAt") or "").strip()
        if not created:
            return None
        raw_date, _, raw_time = created.partition(" ")
        raw_time = raw_time or "00:00:00"

    for date_fmt in ("%Y-%m-%d", "%d-%m-%Y"):
        try:
            parsed_date = datetime.strptime(raw_date, date_fmt).date()
            break
        except ValueError:
            continue
    else:
        return None

    for time_fmt in ("%H:%M:%S", "%H:%M"):
        try:
            parsed_time = datetime.strptime(raw_time, time_fmt).time()
            break
        except ValueError:
            continue
    else:
        parsed_time = datetime.min.time()

    return datetime.combine(parsed_date, parsed_time, tzinfo=_LOCAL_TZ).astimezone(
        timezone.utc
    )


def _each_day(start: date, end: date) -> list[date]:
    """Every calendar day in ``[start, end]``, inclusive.

    FaceChk's /detailed endpoint rejects any request where ``start_date`` and
    ``end_date`` differ — with the same misleading
    "User Not Authorized For Such Actions!!" 403 it uses for every validation
    failure. Verified against a live tenant 2026-08-26: same-day succeeds,
    a two-day span does not. So the poller asks for one day at a time.
    """
    days: list[date] = []
    cursor = start
    while cursor <= end:
        days.append(cursor)
        cursor += timedelta(days=1)
    return days


def _infer_method(door: Optional[AccessDoor]) -> str:
    """Credential type for a FaceChk punch.

    FaceChk does not report which modality was used, so a per-door override in
    ``extra_data['default_auth_method']`` wins, and FACE is the fallback —
    FaceChk being a face-recognition platform.
    """
    if door is not None and isinstance(door.extra_data, dict):
        override = door.extra_data.get("default_auth_method")
        if override:
            return str(override).upper()
    return "FACE"


def _attendance_type(row: dict[str, Any]) -> Optional[str]:
    """IN / OUT / INOUT, tolerating the vendor's ``attendace_type`` spelling.

    INOUT comes from a bidirectional reader that logs entry and exit as one
    punch. For access control all three are equally a granted passage; the
    value is kept so the event detail and CSV export can show direction.
    """
    raw = row.get("attendace_type") or row.get("attendance_type")
    return str(raw).strip().upper() if raw else None


def _as_float(value: Any) -> Optional[float]:
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


# FaceChk spells this field differently across deployments and docs: the
# customer PDF says "temprature", a live tenant returned "temorature", and the
# correct spelling may appear on newer firmware. Try all three.
_TEMPERATURE_KEYS = ("temprature", "temorature", "temperature")


def _temperature(row: dict[str, Any]) -> Optional[float]:
    for key in _TEMPERATURE_KEYS:
        if key in row:
            value = _as_float(row.get(key))
            if value is not None:
                return value
    return None


class SyncService:
    """Owns one ingestion pass. Instantiate per run with a fresh session."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self._allotment_cache: dict[str, set[str]] = {}

    async def _verify_employee_allotment(
        self, client: FaceChkClient, employee_code: str, device_name: Optional[str]
    ) -> bool:
        """Verify that employee is allotted to this physical device in FaceChk."""
        if not device_name:
            return True

        if employee_code in self._allotment_cache:
            allowed = self._allotment_cache[employee_code]
            return not allowed or (device_name.strip().lower() in allowed)

        try:
            resp = await client._client.get(
                "/api/public/device/allotment",
                params={"employee_id": employee_code},
                headers=client._headers(),
            )
            if resp.status_code in (200, 201):
                payload = resp.json()
                devices = payload.get("devices") or []
                allotted_names = {
                    (d.get("device_name") or "").strip().lower()
                    for d in devices
                    if isinstance(d, dict) and d.get("device_name")
                }
                self._allotment_cache[employee_code] = allotted_names
                if allotted_names:
                    return device_name.strip().lower() in allotted_names
        except Exception as exc:
            logger.debug("access_control.sync.allotment_check_error emp=%s err=%s", employee_code, exc)

        return True

    async def _fetch_and_convert_cdn_image(self, image_url: str) -> Optional[str]:
        """Fetch image from FaceChk CDN or static server and convert to base64."""
        import base64
        import httpx
        try:
            async with httpx.AsyncClient(timeout=4.0) as client:
                r = await client.get(image_url)
                if r.status_code == 200 and len(r.content) > 500 and r.headers.get("content-type", "").startswith("image"):
                    return base64.b64encode(r.content).decode("utf-8")
        except Exception as exc:
            logger.debug("access_control.sync.cdn_fetch_error url=%s err=%s", image_url, exc)
        return None

    # ── Punch ingestion ──────────────────────────────────────────────────────
    async def sync_attendance(self) -> int:
        """Pull the lookback window and persist any punches not seen before.

        Returns the number of new events written.
        """
        if not settings.facechk_configured:
            raise FaceChkNotConfigured(
                "FACECHK_TOKEN is not set — skipping attendance sync."
            )

        end = date.today()
        start = (
            datetime.now(tz=_LOCAL_TZ) - timedelta(hours=settings.sync_lookback_hours)
        ).date()

        from .door_service import DoorService
        await DoorService(self.session).sync_orphaned_devices()
        doors = await self._door_index()
        seen_external_ids = await self._existing_external_ids(start, end)

        new_events = 0
        ingested_ids: list[int] = []
        touched: dict[str, datetime] = {}
        new_event_objs: list[AccessEvent] = []

        days_ok = 0
        refused: dict[str, str] = {}
        last_error: Optional[FaceChkError] = None
        async with FaceChkClient() as client:
            for day in _each_day(start, end):
                # One request per calendar day — see _each_day().
                try:
                    async for page in client.iter_detailed_attendance(day, day):
                        for row in page:
                            external_id = row.get("id")
                            if external_id is None:
                                continue
                            key = str(external_id)
                            if key in seen_external_ids:
                                continue

                            occurred_at = _parse_punch_moment(row)
                            if occurred_at is None:
                                logger.debug(
                                    "access_control.sync.unparseable_row id=%s", key
                                )
                                continue

                            device_name = (row.get("device_name") or "").strip() or None
                            door = (
                                (doors.get(device_name) or doors.get(device_name.lower()))
                                if device_name
                                else None
                            )

                            # Verify employee is allotted/enrolled for this device
                            emp_code = row.get("employee_id")
                            if emp_code and device_name:
                                is_allotted = await self._verify_employee_allotment(client, emp_code, device_name)
                                if not is_allotted:
                                    logger.warning(
                                        "access_control.sync.skipped_not_allotted emp=%s device=%s",
                                        emp_code,
                                        device_name,
                                    )
                                    continue

                            # Extract device picture from punch payload (NEVER fallback to enrolled photo).
                            # "image_base64" is what FaceChk returns when the request body
                            # carries page_size + include_image (see FaceChkClient.detailed_attendance);
                            # it is bare base64 with no data-URI prefix and an unreliable
                            # image_mime_type, so the real format is sniffed from the bytes.
                            image_b64 = row.get("image_base64")
                            if image_b64:
                                device_pic = f"data:{_sniff_image_mime(image_b64)};base64,{image_b64}"
                            else:
                                device_pic = (
                                    row.get("capture_image")
                                    or row.get("device_image")
                                    or row.get("device_picture")
                                    or row.get("captured_image")
                                    or row.get("punch_image")
                                    or row.get("image_url")
                                    or row.get("photo_url")
                                    or row.get("recognition_image")
                                    or row.get("photo")
                                )

                            # Extract enrolled picture
                            enrolled_pic = row.get("employee_image") or row.get("enrolled_picture")

                            # If candidate CDN image URL exists or can be constructed
                            if not device_pic and emp_code and row.get("date"):
                                date_slug = str(row.get("date")).replace("-", "_")
                                cdn_url = f"https://static1.facechk.io/recognition/{date_slug}/{emp_code}_{key}.jpg"
                                fetched_b64 = await self._fetch_and_convert_cdn_image(cdn_url)
                                if fetched_b64:
                                    device_pic = fetched_b64

                            event = AccessEvent(
                                source=SOURCE_FACECHK,
                                external_id=key,
                                occurred_at=occurred_at,
                                # FaceChk only publishes successful punches.
                                result=RESULT_GRANTED,
                                door_id=door.id if door else None,
                                door_name=door.name if door else device_name,
                                zone_name=zone_label(door.zone) if door else None,
                                device_name=device_name,
                                is_orphaned=door is None or not getattr(door, "is_active", True),
                                employee_code=emp_code,
                                employee_name=row.get("employee_name"),
                                method=_infer_method(door),
                                attendance_type=_attendance_type(row),
                                temperature=_temperature(row),
                                office_name=row.get("office_name"),
                                department_name=row.get("department_name"),
                                shift_name=row.get("shift_name"),
                                enrolled_picture_base64=enrolled_pic,
                                device_picture=device_pic,
                                device_picture_base64=device_pic,
                                device_picture_url=device_pic,
                                raw=row,
                            )
                            self.session.add(event)
                            new_event_objs.append(event)
                            seen_external_ids.add(key)
                            new_events += 1

                            if isinstance(external_id, int):
                                ingested_ids.append(external_id)

                            if door is not None:
                                previous = touched.get(door.code)
                                if previous is None or occurred_at > previous:
                                    touched[door.code] = occurred_at
                                    door.last_access_at = occurred_at
                                    door.last_user_name = row.get("employee_name")
                                    door.last_user_id = row.get("employee_id")
                                    door.last_auth_method = _infer_method(door)
                                    door.last_seen_at = occurred_at
                                    # A punch is the only liveness signal FaceChk gives
                                    # us, so a recent one promotes the door to online.
                                    door.online = True

                    days_ok += 1
                except FaceChkError as exc:
                    # A single day being refused must not blank the whole feed.
                    # FaceChk answers 403 for a date it will not serve (a range
                    # predating the tenant, for instance) rather than returning an
                    # empty list, so treat one bad day as 'no data' and carry on.
                    refused[day.isoformat()] = str(exc)
                    last_error = exc
                    logger.warning(
                        'access_control.sync.day_refused day=%s err=%s', day, exc
                    )
                    continue
        # Every day refused means this is not a data gap but a genuine problem
        # (bad token, revoked permission) — re-raise so the health endpoint and
        # the UI pill report it instead of quietly showing an empty feed.
        if refused and days_ok == 0 and last_error is not None:
            raise last_error
        if refused:
            logger.info(
                "access_control.sync.partial ok_days=%d refused_days=%s",
                days_ok, sorted(refused),
            )
        state.refused_days = refused

        if settings.door_auto_offline:
            await self._demote_stale_doors(list(doors.values()))

        await self.session.commit()

        if new_event_objs:
            await self._push_alerts(new_event_objs, doors)

        if ingested_ids and settings.sync_mark_synced:
            await self._mark_synced(ingested_ids)

        return new_events

    async def _push_alerts(
        self, events: list[AccessEvent], doors: dict[str, AccessDoor] | None = None
    ) -> None:
        """Best-effort: an alert-push failure must never fail the sync cycle.

        ``doors`` is the door index the caller already loaded for this sync
        cycle; it supplies each door's building/floor for the rule engine
        event without another query.
        """
        from .alert_bridge import push_access_event_alert

        door_places = {
            d.id: (d.building_id, d.floor_id) for d in (doors or {}).values()
        }

        for event in events:
            try:
                await push_access_event_alert(self.session, event)
            except Exception:                               # noqa: BLE001
                logger.exception(
                    "access_control.sync.alert_push_failed event_id=%s", event.id
                )

            # Rule engine dispatch — best-effort, must never break ingestion.
            # handle_event() is a non-blocking no-op while RULE_ENGINE_ENABLED
            # is false; this try/except is the required second layer, so a
            # rule-engine failure can never break ingestion.
            try:
                from app.modules.rule_engine.engine.dispatcher import handle_event
                from app.modules.rule_engine.engine.normalizers import normalize_access_event

                building_id, floor_id = door_places.get(event.door_id, (None, None))
                await handle_event(
                    normalize_access_event(event, building_id=building_id, floor_id=floor_id)
                )
            except Exception:                               # noqa: BLE001
                logger.exception(
                    "access_control.sync.rule_engine_dispatch_failed event_id=%s", event.id
                )

    # ── Intruder (unregistered face) ingestion ──────────────────────────────
    async def sync_intruders(self) -> int:
        """Pull the lookback window's intruder log and persist unseen rows.

        Mirrors :meth:`sync_attendance`, but against ``/api/public/intruder``
        instead of ``/api/public/detailed``: no ``employee_id`` — the whole
        point of this endpoint is faces FaceChk did not recognise — so every
        row becomes a ``RESULT_DENIED`` event with the vendor's ``intruder_id``
        standing in for an employee code (no name — nothing was enrolled to
        name). Kept under its own ``source`` so its ``id`` sequence can never
        collide with a punch id from the attendance endpoint.
        """
        if not settings.facechk_configured:
            raise FaceChkNotConfigured(
                "FACECHK_TOKEN is not set — skipping intruder sync."
            )

        end = date.today()
        start = (
            datetime.now(tz=_LOCAL_TZ) - timedelta(hours=settings.sync_lookback_hours)
        ).date()

        doors = await self._door_index()
        seen_external_ids = await self._existing_external_ids(
            start, end, source=SOURCE_FACECHK_INTRUDER
        )

        new_events = 0
        new_event_objs: list[AccessEvent] = []
        days_ok = 0
        refused: dict[str, str] = {}
        last_error: Optional[FaceChkError] = None
        async with FaceChkClient() as client:
            for day in _each_day(start, end):
                try:
                    async for page in client.iter_intruder_events(day, day):
                        for row in page:
                            external_id = row.get("id")
                            if external_id is None:
                                continue
                            key = str(external_id)
                            if key in seen_external_ids:
                                continue

                            occurred_at = _parse_punch_moment(row)
                            if occurred_at is None:
                                logger.debug(
                                    "access_control.sync.intruder_unparseable_row id=%s", key
                                )
                                continue

                            device_name = (row.get("device_name") or "").strip() or None
                            door = (
                                (doors.get(device_name) or doors.get(device_name.lower()))
                                if device_name
                                else None
                            )

                            image_b64 = row.get("image_base64")
                            device_pic = (
                                f"data:{_sniff_image_mime(image_b64)};base64,{image_b64}"
                                if image_b64
                                else None
                            )

                            # An intruder record carries no employee_id (FaceChk did not
                            # recognise the face), only its own "intruder_id" — surface
                            # that as the event's user id instead of a blank "—".
                            intruder_id = row.get("intruder_id")

                            event = AccessEvent(
                                source=SOURCE_FACECHK_INTRUDER,
                                external_id=key,
                                occurred_at=occurred_at,
                                # Reported as a denial: FaceChk did not recognise this
                                # face, so it was refused, same as any other DENIED entry.
                                result=RESULT_DENIED,
                                door_id=door.id if door else None,
                                door_name=door.name if door else device_name,
                                zone_name=zone_label(door.zone) if door else None,
                                device_name=device_name,
                                is_orphaned=door is None or not getattr(door, "is_active", True),
                                employee_code=str(intruder_id) if intruder_id else None,
                                method=_infer_method(door),
                                temperature=_temperature(row),
                                office_name=row.get("office_name"),
                                device_picture=device_pic,
                                device_picture_base64=device_pic,
                                device_picture_url=device_pic,
                                raw=row,
                            )
                            self.session.add(event)
                            new_event_objs.append(event)
                            seen_external_ids.add(key)
                            new_events += 1

                    days_ok += 1
                except FaceChkError as exc:
                    refused[day.isoformat()] = str(exc)
                    last_error = exc
                    logger.warning(
                        "access_control.sync.intruder_day_refused day=%s err=%s", day, exc
                    )
                    continue

        if refused and days_ok == 0 and last_error is not None:
            raise last_error

        await self.session.commit()

        if new_event_objs:
            await self._push_alerts(new_event_objs, doors)

        return new_events

    async def _door_index(self) -> dict[str, AccessDoor]:
        from sqlalchemy.orm import selectinload

        result = await self.session.execute(
            select(AccessDoor)
            .options(
                selectinload(AccessDoor.zone), selectinload(AccessDoor.building)
            )
            .where(AccessDoor.is_active.is_(True))
        )
        doors = result.scalars().unique().all()
        idx: dict[str, AccessDoor] = {}
        for door in doors:
            if door.facechk_device_name:
                key = door.facechk_device_name.strip()
                idx[key] = door
                idx[key.lower()] = door
            if door.name:
                key = door.name.strip()
                idx.setdefault(key, door)
                idx.setdefault(key.lower(), door)
            if door.building and door.building.facechk_office_name:
                key = door.building.facechk_office_name.strip()
                idx.setdefault(key, door)
                idx.setdefault(key.lower(), door)
        return idx

    async def _existing_external_ids(
        self, start: date, end: date, *, source: str = SOURCE_FACECHK
    ) -> set[str]:
        """External ids already stored for the window, to skip re-inserting."""
        window_start = datetime.combine(
            start, datetime.min.time(), tzinfo=_LOCAL_TZ
        ).astimezone(timezone.utc)
        window_end = datetime.combine(
            end + timedelta(days=1), datetime.min.time(), tzinfo=_LOCAL_TZ
        ).astimezone(timezone.utc)

        result = await self.session.execute(
            select(AccessEvent.external_id).where(
                AccessEvent.source == source,
                AccessEvent.external_id.is_not(None),
                AccessEvent.occurred_at >= window_start,
                AccessEvent.occurred_at < window_end,
            )
        )
        return {row for row in result.scalars().all() if row}

    async def _demote_stale_doors(self, doors: list[AccessDoor]) -> None:
        cutoff = datetime.now(timezone.utc) - timedelta(
            seconds=settings.door_online_grace_seconds
        )
        newly_offline: list[AccessDoor] = []
        for door in doors:
            if door.last_seen_at is not None and door.last_seen_at < cutoff:
                if door.online:
                    newly_offline.append(door)
                door.online = False

        if newly_offline:
            await self._dispatch_device_offline(newly_offline)

    async def _dispatch_device_offline(self, doors: list[AccessDoor]) -> None:
        """Fires once per online->offline transition, never on a repeat poll
        of an already-offline door. Best-effort, same two-layer protection
        as ``_push_alerts``: a rule-engine failure never breaks ingestion.
        """
        from app.modules.rule_engine.engine.dispatcher import handle_event
        from app.modules.rule_engine.engine.normalizers import normalize_device_offline_event

        for door in doors:
            try:
                await handle_event(normalize_device_offline_event(door))
            except Exception:                               # noqa: BLE001
                logger.exception(
                    "access_control.sync.rule_engine_dispatch_failed door=%s", door.code
                )

    async def _mark_synced(self, ids: list[int]) -> None:
        """Acknowledge rows to FaceChk, in batches, best-effort.

        A failure here is logged and swallowed: the rows are already safely in
        Postgres, and re-serving them on the next poll is harmless because
        ingestion is idempotent.
        """
        try:
            async with FaceChkClient() as client:
                for offset in range(0, len(ids), 500):
                    await client.mark_synced(ids[offset : offset + 500])
            now = datetime.now(timezone.utc)
            await self.session.execute(
                AccessEvent.__table__.update()
                .where(
                    AccessEvent.source == SOURCE_FACECHK,
                    AccessEvent.external_id.in_([str(i) for i in ids]),
                )
                .values(marked_synced_at=now)
            )
            await self.session.commit()
        except FaceChkError as exc:
            logger.warning("access_control.sync.mark_synced_failed err=%s", exc)

    # ── Employee roster ──────────────────────────────────────────────────────
    async def sync_employees(self) -> int:
        """Mirror the FaceChk roster. Returns the number of rows upserted."""
        if not settings.facechk_configured:
            raise FaceChkNotConfigured(
                "FACECHK_TOKEN is not set — skipping employee sync."
            )

        result = await self.session.execute(select(AccessEmployee))
        existing = {
            employee.employee_code: employee for employee in result.scalars().all()
        }

        now = datetime.now(timezone.utc)
        upserted = 0

        async with FaceChkClient() as client:
            async for page in client.iter_employees():
                for row in page:
                    code = (row.get("employee_id") or "").strip()
                    if not code:
                        continue

                    employee = existing.get(code)
                    if employee is None:
                        employee = AccessEmployee(employee_code=code, name="")
                        self.session.add(employee)
                        existing[code] = employee

                    employee.name = row.get("employee_name") or code
                    employee.email = row.get("employee_email")
                    employee.gender = row.get("employee_gender")
                    employee.designation = row.get("employee_designation")
                    employee.contact_number = row.get("employee_contact_number")
                    employee.office_name = row.get("office_name")
                    employee.department_name = row.get("department_name")
                    employee.shift_name = row.get("shift_name")
                    employee.contract_type = row.get("contract_type")
                    employee.status = row.get("status") or "ACTIVE"
                    employee.enrolled = bool(row.get("enrolled"))
                    employee.overtime = row.get("overtime")
                    employee.min_overtime = row.get("min_overtime")
                    employee.image_b64 = resolve_facechk_image_url(row.get("employee_image"))
                    employee.synced_at = now
                    upserted += 1

        await self.session.commit()
        state.employees_synced_at = now
        return upserted


async def run_sync_cycle(session: AsyncSession, *, include_employees: bool = False) -> None:
    """One full poll, updating :data:`state` and broadcasting the result."""
    state.running = True
    state.last_run_at = datetime.now(timezone.utc)
    service = SyncService(session)

    try:
        ingested = await service.sync_attendance()
        try:
            ingested += await service.sync_intruders()
        except Exception as intruder_exc:
            logger.warning("access_control.sync.intruders_failed err=%s", intruder_exc)
        if include_employees and settings.employee_sync_enabled:
            try:
                await service.sync_employees()
            except Exception as emp_exc:
                logger.warning("access_control.sync.employees_failed err=%s", emp_exc)

        state.events_ingested_last_run = ingested
        state.events_ingested_total += ingested
        state.last_success_at = datetime.now(timezone.utc)
        state.last_error = None

        if ingested:
            logger.info("access_control.sync.ok ingested=%d", ingested)
        state.forbidden = False
    except FaceChkNotConfigured as exc:
        state.last_error = str(exc)
        logger.debug("access_control.sync.skipped %s", exc)
    except FaceChkForbidden as exc:
        # Retrying will never help: the token is valid but the account lacks
        # public-API permission. Log loudly once per cycle so it is not mistaken
        # for "no punches today".
        state.forbidden = True
        state.last_error = f"FaceChk denied access: {exc}"
        state.last_request = {
            "endpoint": exc.endpoint,
            "body": exc.request_body,
        }
        logger.error(
            "access_control.sync.forbidden — token is valid but the FaceChk "
            "account is not authorised for the public API (%s). Ask your FaceChk "
            "administrator to enable public-API access for this account.", exc,
        )
    except FaceChkError as exc:
        state.last_error = str(exc)
        logger.warning("access_control.sync.failed err=%s", exc)
    except Exception as exc:                            # noqa: BLE001
        state.last_error = f"{type(exc).__name__}: {exc}"
        logger.exception("access_control.sync.unexpected_error")
    finally:
        state.running = False
        await broadcaster.broadcast(EVENT_SYNC_STATUS, state.as_dict())

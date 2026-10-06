"""Per-source Event normalizers — map a source's native payload into the
rule engine's normalized ``Event``. Nothing here touches the DB or the
event queue; see ``engine.dispatcher.handle_event`` for that.
"""

from __future__ import annotations

import hashlib
import re
import uuid as uuid_lib
from datetime import datetime, timezone
from typing import Any

from .events import Event

# Alert types produced by a module that already emits its own dedicated,
# normalized rule-engine event for the same real-world occurrence (see the
# other normalize_* functions in this file). Excluded here so alert.created
# can't double-fire alongside access.*/face.intruder_detected or vms.* for
# the same alert. Keep in sync with the call sites below.
ALERT_CREATED_EXCLUDED_ALERT_TYPES: frozenset[str] = frozenset(
    {
        "ACCESS_CONTROL",  # -> access.granted/denied/forced/tailgate, face.intruder_detected
    }
)
# VMS's alert_type varies per camera event (CROWD_DETECTED, MOTION_DETECTED,
# an arbitrary sanitized raw type, ...) so a fixed alert_type list can't
# reliably catch every VMS alert. event_service.py always stamps
# other["source"] = "VMS CAMERA" regardless of alert_type, so that's the
# exclusion signal used for this module instead.
ALERT_CREATED_EXCLUDED_OTHER_SOURCES: frozenset[str] = frozenset(
    {
        "VMS CAMERA",  # -> vms.event (MQTT only; see the transport check below)
    }
)
# Only VMS alerts that arrived over MQTT already produce a vms.event event
# (vms/mqtt/service.py). Alerts ingested over REST emit nothing else, so
# they flow through alert.created. event_service.py stamps
# other["transport"] = "API" for REST and "MQTT" for MQTT; a missing or
# unrecognized transport on a VMS alert is treated as MQTT (excluded) so a
# mislabelled alert can never double-fire.
ALERT_CREATED_VMS_REST_TRANSPORTS: frozenset[str] = frozenset({"API"})
# device.offline (access_control's door-offline detection) never creates an
# Alert row via create_module_alert at all — it only calls handle_event
# directly — so there is no alert_type to add here; noted so this list stays
# the complete picture if that ever changes.

# Keys copied from the caller's `other` bag onto the alert.created event
# payload. A short allowlist, not the full bag — `other` can carry large or
# sensitive per-module data (e.g. access control's captured photos) a rule
# must never see.
ALERT_CREATED_OTHER_ALLOWLIST: frozenset[str] = frozenset(
    {
        "site_id", "gateway_id", "light_id", "group_id",  # flood_light
        "pids_alarm_id", "sector",  # pids
    }
)


def _as_uuid(value: Any) -> uuid_lib.UUID | None:
    if not value:
        return None
    try:
        return uuid_lib.UUID(str(value))
    except (ValueError, TypeError):
        return None


def normalize_alert_created_event(alert_data: dict[str, Any], other: dict[str, Any] | None) -> Event | None:
    """Alert row (as returned by ``create_module_alert``) -> Event, or
    ``None`` when this alert must not re-enter the rule engine.

    Returns ``None`` (the caller must then skip emission) for:
    - an alert the rule engine itself created (its ``create_alert`` action)
      — identified by ``other.source == "rule_engine"`` /
      ``other.origin_rule_id`` — otherwise a rule's own create_alert action
      could retrigger alert.created and loop.
    - an alert type that already has its own dedicated event — see
      ``ALERT_CREATED_EXCLUDED_ALERT_TYPES`` / ``_OTHER_SOURCES`` above
      (VMS only when not REST-ingested) —
      otherwise the same real-world occurrence would fire two different
      event types into the engine.

    Only an allowlisted subset of ``other`` is copied onto the event
    payload — see ``ALERT_CREATED_OTHER_ALLOWLIST``.
    """
    other = other or {}

    if other.get("source") == "rule_engine" or other.get("origin_rule_id"):
        return None

    alert_type = (alert_data.get("alert_type") or "").upper()
    if alert_type in ALERT_CREATED_EXCLUDED_ALERT_TYPES:
        return None
    if other.get("source") in ALERT_CREATED_EXCLUDED_OTHER_SOURCES:
        transport = str(other.get("transport") or "").upper()
        if transport not in ALERT_CREATED_VMS_REST_TRANSPORTS:
            return None

    alert_id = alert_data.get("id")
    payload: dict[str, Any] = {
        "alert_id": alert_id,
        "alert_type": alert_data.get("alert_type"),
        "alert_name": alert_data.get("alert_name"),
        "severity": alert_data.get("severity"),
        "description": alert_data.get("description"),
        # The Alert model has no dedicated "module" column — alert_type is
        # the best available proxy (e.g. "PIDS", "GATEWAY_OFFLINE").
        "module": alert_data.get("alert_type"),
        "asset_id": alert_data.get("asset_id"),
        "latitude": alert_data.get("latitude"),
        "longitude": alert_data.get("longitude"),
    }
    for key in ALERT_CREATED_OTHER_ALLOWLIST:
        if key in other:
            payload[key] = other[key]

    return Event(
        id=f"alert-created-{alert_id}",
        type="alert.created",
        source="alert_service",
        building_id=_as_uuid(other.get("building_id")),
        floor_id=_as_uuid(other.get("floor_id")),
        device_id=_as_uuid(alert_data.get("asset_id")),
        payload=payload,
    )


def normalize_access_event(event: Any, building_id: Any = None, floor_id: Any = None) -> Event:
    """AccessEvent (facechk / facechk_intruder / operator / system) -> Event.

    Maps AccessEvent.result (+ source, for the intruder feed) onto the
    engine's access.*/face.* vocabulary (engine.fields.EVENT_TYPES). The
    intruder path sets payload.reason="unknown_face" to match the example
    rule graph exactly.

    ``building_id`` / ``floor_id`` come from the door the sync cycle already
    loaded (AccessEvent itself has neither), so building-scoped counters and
    building/floor context work for real access events.
    """
    from app.modules.access_control.models.event import (
        RESULT_DENIED,
        RESULT_FORCED,
        RESULT_GRANTED,
        RESULT_TAILGATE,
        SOURCE_FACECHK_INTRUDER,
    )

    payload: dict[str, Any] = {
        "result": event.result,
        "employee_name": event.employee_name,
        "employee_code": event.employee_code,
        "door_name": event.door_name,
        "zone_name": event.zone_name,
        "device_name": event.device_name,
        "method": event.method,
    }

    if event.source == SOURCE_FACECHK_INTRUDER:
        event_type = "face.intruder_detected"
        payload["reason"] = "unknown_face"
    elif event.result == RESULT_DENIED:
        event_type = "access.denied"
        payload["reason"] = "access_denied"
    elif event.result == RESULT_FORCED:
        event_type = "access.forced"
    elif event.result == RESULT_TAILGATE:
        event_type = "access.tailgate"
    elif event.result == RESULT_GRANTED:
        event_type = "access.granted"
    else:
        event_type = "face.intruder_detected"
        payload["reason"] = "unregistered"

    return Event(
        id=str(event.id),
        type=event_type,
        source="facechk",
        timestamp=event.occurred_at or datetime.now(timezone.utc),
        device_id=event.door_id,
        building_id=_as_uuid(building_id),
        floor_id=_as_uuid(floor_id),
        payload=payload,
    )


def normalize_device_offline_event(door: Any) -> Event:
    """A door's online flag flipping False (stale heartbeat) -> Event.

    Called only on the online->offline transition (see
    ``AccessControlSyncService._demote_stale_doors``), never on every poll
    cycle a door happens to already be offline — so this can't flood the
    engine with a repeat event every sync interval.
    """
    now = datetime.now(timezone.utc)
    return Event(
        id=f"door-offline-{door.id}-{int(now.timestamp())}",
        type="device.offline",
        source="access_control_sync",
        timestamp=now,
        device_id=door.id,
        building_id=getattr(door, "building_id", None),
        floor_id=getattr(door, "floor_id", None),
        payload={
            "door_name": door.name,
            "last_seen_at": door.last_seen_at.isoformat() if door.last_seen_at else None,
        },
    )


def vms_event_type(raw_type: str | None) -> str:
    """Camera alert type, exactly as the VMS ingestion names it (the same keyword
    mapping as ``EventService.ingest_event``), so a vms.event's ``event_type`` is
    the alert type operators see (ANPR_DETECTED, PERSON_FALLEN, ...). Keep in step
    with that mapping; tests/test_vms_event.py compares against real alert types."""
    raw = (raw_type or "").strip()
    upper = raw.upper()
    if "CROWD" in upper:
        return "CROWD_DETECTED"
    if "INTRUSION" in upper:
        return "INTRUSION_DETECTED"
    if "ANPR" in upper or "PLATE" in upper or "LPR" in upper:
        return "ANPR_DETECTED"
    if "LINE" in upper or "CROSS" in upper:
        return "LINE_CROSSING"
    if "MOTION" in upper:
        return "MOTION_DETECTED"
    if "OFFLINE" in upper:
        return "CAMERA_OFFLINE"
    if "ONLINE" in upper:
        return "CAMERA_ONLINE"
    if "FIRE" in upper or "SMOKE" in upper:
        return "FIRE_DETECTED"
    if "TAMPER" in upper:
        return "CAMERA_TAMPERING"
    if raw:
        return upper.replace(" ", "_").replace("-", "_")
    return "CAMERA_EVENT"


def _vms_severity(raw: Any) -> str:
    """LOW / MEDIUM / HIGH / CRITICAL, as the stored alert will carry it."""
    text = str(raw or "medium").lower()
    if "crit" in text:
        return "CRITICAL"
    if "high" in text:
        return "HIGH"
    if "low" in text or "info" in text:  # the alert pipeline stores INFO as LOW
        return "LOW"
    return "MEDIUM"


_URL_RE = re.compile(r"\b[A-Za-z][A-Za-z0-9+.\-]*://\S+")
_MAX_TEXT = 500


def _safe_text(value: Any) -> str:
    """Free text from a camera, with any link removed (stream/snapshot/playback
    addresses can carry credentials) and bounded in length."""
    if value is None:
        return ""
    return _URL_RE.sub("[link removed]", str(value))[:_MAX_TEXT]


def _as_bool(value: Any) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return value != 0
    if isinstance(value, str):
        return value.strip().lower() in ("true", "yes", "y", "1")
    return False


def _first(mapping: Any, *keys: str) -> Any:
    if not isinstance(mapping, dict):
        return None
    for key in keys:
        if mapping.get(key) not in (None, ""):
            return mapping[key]
    return None


def vms_event_id(camera_key: Any, payload: Any, plate: str) -> str:
    """Stable id for the 300 s dedup: the same camera message always gets the
    same id, two different events never share one. Built from the camera, the
    alert time (full precision), the event name, ``recNo`` and the plate.
    ``recNo`` alone is not unique (PERSON_FALLEN always sends 0), the full alert
    time is. With nothing to identify the message it is random, so distinct
    events are never merged."""
    raw = getattr(payload, "raw_data", None) or {}
    parts = [
        str(camera_key or ""),
        str(getattr(payload, "timestamp", None) or ""),
        str(getattr(payload, "event_name", None) or getattr(payload, "alert_type", None) or ""),
        str(_first(raw, "recNo", "rec_no") or ""),
        str(getattr(payload, "event_id", None) or ""),
        plate,
    ]
    if not any(parts[1:2] + parts[3:5]):
        return f"vms-{uuid_lib.uuid4()}"
    return "vms-" + hashlib.sha1("|".join(parts).encode("utf-8", "replace")).hexdigest()


def normalize_vms_event(payload: Any, camera: dict[str, Any] | None = None) -> Event:
    """MQTTAlertPayload (camera alert received over MQTT) -> a ``vms.event`` Event.

    ``camera`` is what the MQTT hook looked up for the camera the ingestion
    resolved: ``{"id": camera UUID, "asset_id": asset UUID, "name", "status",
    "lat", "lon"}``. ``device_id`` is the camera's **asset id** — the same id the
    alert stores as ``asset_id`` and ``alert.created`` events carry as
    ``device_id`` — so cooldowns and device-scope counters are per camera.

    Only an explicit allowlist of keys is copied onto the event: never the raw
    payload, stream/snapshot/playback addresses, the device IP, VMS server
    fields, client ids or any camera credential. Never raises: a payload that
    cannot be read still yields a (mostly empty) event.
    """
    camera = camera or {}
    try:
        meta = getattr(payload, "i2v_metadata", None)
        if not isinstance(meta, dict):
            meta = {}
        raw_name = getattr(payload, "event_name", None) or getattr(payload, "alert_type", None)
        plate = _safe_text(_first(meta, "PlateNumber"))
        event_name = getattr(payload, "event_name", None)
        camera_uuid = camera.get("id")

        event_payload = {
            "event_type": vms_event_type(raw_name),
            "severity": _vms_severity(getattr(payload, "severity", None)),
            "title": _safe_text(f"Camera Alert - {event_name}" if event_name else "Camera Alert"),
            "description": "" if getattr(payload, "description", None) == getattr(payload, "raw_payload", object())
            else _safe_text(getattr(payload, "description", None)),
            "camera_id": str(camera_uuid) if camera_uuid else None,
            "camera_name": _safe_text(camera.get("name") or getattr(payload, "camera_name", None)) or None,
            "status": camera.get("status"),
            "latitude": camera.get("lat"),
            "longitude": camera.get("lon"),
            "raw_event_name": _safe_text(event_name) or None,
            "task_name": _safe_text(getattr(payload, "task_name", None)) or None,
            "plate_number": plate,
            "speed_violated": _as_bool(meta.get("SpeedViolated")),
            "no_helmet": _as_bool(meta.get("NoHelmet")),
            "no_seat_belt": _as_bool(meta.get("NoSeatBelt")),
            "red_light_violated": _as_bool(meta.get("RedLightViolated")),
            "wrong_direction": _as_bool(meta.get("WrongDirectionDetected")),
            "tripple_riding": _as_bool(meta.get("TrippleRiding")),
        }
        return Event(
            id=vms_event_id(camera_uuid or getattr(payload, "camera_id", None), payload, plate),
            type="vms.event",
            source="vms_mqtt",
            device_id=_as_uuid(camera.get("asset_id")),
            payload=event_payload,
        )
    except Exception:
        # Defence in depth: an unreadable message must still never raise.
        return Event(
            id=f"vms-{uuid_lib.uuid4()}",
            type="vms.event",
            source="vms_mqtt",
            payload={"event_type": "CAMERA_EVENT", "severity": "MEDIUM", "title": "Camera Alert", "description": ""},
        )

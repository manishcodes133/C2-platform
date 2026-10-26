"""Registry of event types, context fields, operators and action types.

Two different jobs live here, deliberately kept apart:

* ``ALLOWED_FIELD_PREFIXES`` is the **security boundary** — the graph
  validator (and later, the sandboxed template renderer) rejects any
  ``field``/``template`` reference whose path does not start with one of
  these prefixes. This is authoritative and must never expose secrets
  (tokens, password hashes, raw settings).
* ``EVENT_TYPES`` / ``FIELDS_BY_EVENT_TYPE`` / ``ACTION_TYPES`` are UI
  convenience data for ``GET /api/rules/schema`` (the field/operator/action
  pickers) — additive, not a security control.
"""

from __future__ import annotations

import re

from ..schemas.graph import Operator

# ── Security boundary ───────────────────────────────────────────────────────

ALLOWED_FIELD_PREFIXES: tuple[str, ...] = (
    "event.",
    "payload.",
    "device.",
    "building.",
    "floor.",
    "camera.",
    "settings.public.",
    "stats.",
    "now.",
)


# Defence in depth: whatever a context builder or a payload ever holds, a path
# naming a credential, token, stream or URL is never a valid field reference.
# (The real protection is that the camera/device context and the event payload
# are built from explicit allowlists of safe keys and never contain these.)
_FORBIDDEN_PATH_PARTS: tuple[str, ...] = (
    "password", "username", "token", "rtsp", "stream", "url", "extra_data", "secret",
    "snapshot", "playback", "deviceip", "device_ip", "vmsserver", "clientid", "raw_payload",
)


def is_field_path_allowed(path: str) -> bool:
    lowered = path.lower()
    if any(part in lowered for part in _FORBIDDEN_PATH_PARTS):
        return False
    return any(path == p.rstrip(".") or path.startswith(p) for p in ALLOWED_FIELD_PREFIXES)


# ── Event types ────────────────────

EVENT_TYPES: tuple[str, ...] = (
    "access.granted",
    "access.denied",
    "access.forced",
    "access.tailgate",
    "face.intruder_detected",
    "device.offline",
    "vms.event",
    "alert.created",
)

# Event types with a real, verified source. Every type in EVENT_TYPES has one
# (access_control's _push_alerts / _demote_stale_doors, the MQTT camera hook in
# vms/mqtt/service.py, and the shared alert pipeline). Kept as its own set so
# a future type can be listed before its source is wired: GET /api/rules/schema
# reports it with live=false and validation refuses to enable a rule on it.
LIVE_EVENT_TYPES: frozenset[str] = frozenset(EVENT_TYPES)

# Human-readable notes surfaced on GET /api/rules/schema per event type —
# additive UI help, not a security control. alert.created's note lists which
# alert types are excluded (see engine.normalizers.normalize_alert_created_event)
# so an admin isn't surprised an access-control or MQTT VMS alert never reaches it.
EVENT_TYPE_DESCRIPTIONS: dict[str, str] = {
    "access.granted": "Fires when a door grants access to a person (face or card match).",
    "access.denied": "Fires when a door denies access, e.g. an unauthorized or out-of-schedule attempt.",
    "access.forced": "Fires when a door is forced open without a valid access grant.",
    "access.tailgate": "Fires when a tailgating event is detected at a door (more people pass than were granted).",
    "face.intruder_detected": (
        "Fires when a camera sees a face that is not registered, or that "
        "matches an intruder watchlist entry."
    ),
    "device.offline": (
        "Fires once when an access control door goes from online to offline "
        "(stale heartbeat). It does not repeat while the door stays offline. "
        "It only fires when door auto-offline detection is enabled on the server "
        "(ACCESS_DOOR_AUTO_OFFLINE=true, off by default)."
    ),
    "alert.created": (
        "Fires once for every alert created through the platform's shared "
        "alert pipeline (PIDS, flood light, electric fence, VMS alerts "
        "ingested over REST, and others). Excluded: access control alerts "
        "(use access.* / face.intruder_detected) and camera alerts received "
        "over MQTT (use vms.event) — they already have their own triggers and "
        "would fire twice. Alerts created by a rule's own \"Create Alert\" "
        "action never retrigger this event."
    ),
    "vms.event": (
        "Fires for each camera alert received over MQTT, for example ANPR and Person Fallen. "
        "Camera alerts from Milestone (REST) use alert.created instead."
    ),
}

# Curated, human-labelled fields per event type for the builder's picker.
# Not authoritative for security — see ALLOWED_FIELD_PREFIXES above.
_COMMON_FIELDS: list[tuple[str, str, str]] = [
    ("event.type", "Event type", "string"),
    ("event.source", "Event source", "string"),
    ("event.timestamp", "Event timestamp", "datetime"),
    ("device.id", "Device ID", "string"),
    ("device.name", "Device name", "string"),
    ("building.id", "Building ID", "string"),
    ("building.name", "Building name", "string"),
    ("floor.id", "Floor ID", "string"),
    ("floor.name", "Floor name", "string"),
    ("now.hour", "Current hour (0-23)", "number"),
    ("now.weekday", "Current weekday (0=Mon)", "number"),
    ("now.is_weekend", "Is weekend", "boolean"),
]

# Payload keys each source really puts on its event — keep in step with
# engine/normalizers.py (tests/test_fields_match_normalizers.py fails if they
# drift). Access events (granted/denied/forced/tailgate/intruder) all carry the
# same base keys; "reason" exists only on denied ("access_denied") and the
# intruder feed ("unknown_face" / "unregistered").
_ACCESS_FIELDS: list[tuple[str, str, str]] = [
    ("payload.result", "Result (GRANTED, DENIED, FORCED, TAILGATE, UNREGISTERED)", "string"),
    ("payload.employee_name", "Employee name", "string"),
    ("payload.employee_code", "Employee code", "string"),
    ("payload.door_name", "Door name", "string"),
    ("payload.zone_name", "Zone name", "string"),
    ("payload.device_name", "Reader / device name", "string"),
    ("payload.method", "Method (e.g. FACE, CARD)", "string"),
]
_ACCESS_REASON_DENIED: tuple[str, str, str] = ("payload.reason", "Reason (always access_denied)", "string")
_ACCESS_REASON_INTRUDER: tuple[str, str, str] = (
    "payload.reason",
    "Reason (unknown_face from the intruder feed, unregistered otherwise)",
    "string",
)
_VMS_FIELDS: list[tuple[str, str, str]] = [
    ("payload.event_type", "Camera alert type (ANPR_DETECTED, PERSON_FALLEN, ...)", "string"),
    ("payload.severity", "Severity (LOW, MEDIUM, HIGH, CRITICAL)", "string"),
    ("payload.title", "Title", "string"),
    ("payload.description", "Description", "string"),
    ("payload.camera_id", "Camera ID", "string"),
    ("payload.camera_name", "Camera name", "string"),
    ("payload.status", "Camera status (online, offline, ...)", "string"),
    ("payload.latitude", "Camera latitude", "number"),
    ("payload.longitude", "Camera longitude", "number"),
    ("payload.raw_event_name", "The camera's own event name", "string"),
    ("payload.task_name", "Camera task name", "string"),
    ("payload.plate_number", "Number plate (ANPR only, empty otherwise)", "string"),
    ("payload.speed_violated", "Speed violation (ANPR)", "boolean"),
    ("payload.no_helmet", "No helmet (ANPR)", "boolean"),
    ("payload.no_seat_belt", "No seat belt (ANPR)", "boolean"),
    ("payload.red_light_violated", "Red light violated (ANPR)", "boolean"),
    ("payload.wrong_direction", "Wrong direction (ANPR)", "boolean"),
    ("payload.tripple_riding", "Triple riding (ANPR)", "boolean"),
]
# Context section "camera": ONLY these keys, copied one by one from the event
# (engine/context.py). Never the camera row, never extra_data.
_CAMERA_CONTEXT_FIELDS: list[tuple[str, str, str]] = [
    ("camera.id", "Camera ID", "string"),
    ("camera.name", "Camera name", "string"),
    ("camera.status", "Camera status", "string"),
    ("camera.latitude", "Camera latitude", "number"),
    ("camera.longitude", "Camera longitude", "number"),
]

_EVENT_SPECIFIC_FIELDS: dict[str, list[tuple[str, str, str]]] = {
    "access.granted": list(_ACCESS_FIELDS),
    "access.denied": [*_ACCESS_FIELDS, _ACCESS_REASON_DENIED],
    "access.forced": list(_ACCESS_FIELDS),
    "access.tailgate": list(_ACCESS_FIELDS),
    "face.intruder_detected": [*_ACCESS_FIELDS, _ACCESS_REASON_INTRUDER],
    "device.offline": [
        ("payload.door_name", "Door name", "string"),
        ("payload.last_seen_at", "Last seen at", "datetime"),
    ],
    "vms.event": list(_VMS_FIELDS) + _CAMERA_CONTEXT_FIELDS,
    "alert.created": [
        ("payload.alert_id", "Alert ID", "string"),
        ("payload.alert_type", "Alert type", "string"),
        ("payload.alert_name", "Alert name", "string"),
        ("payload.severity", "Severity", "string"),
        ("payload.description", "Description", "string"),
        ("payload.module", "Source module (same as alert type)", "string"),
        ("payload.asset_id", "Asset ID", "string"),
        ("payload.latitude", "Latitude", "number"),
        ("payload.longitude", "Longitude", "number"),
        # Copied from the alert's own data; present only on these alert kinds.
        ("payload.site_id", "Site ID (flood light / PIDS alerts only)", "string"),
        ("payload.gateway_id", "Gateway ID (flood light alerts only)", "string"),
        ("payload.light_id", "Light ID (flood light alerts only)", "string"),
        ("payload.group_id", "Group ID (flood light alerts only)", "string"),
        ("payload.pids_alarm_id", "PIDS alarm ID (PIDS alerts only)", "string"),
        ("payload.sector", "Sector (PIDS alerts only)", "string"),
    ],
}


# ── Windowed counters (stats.*) ─────────────────────────────────────────────
# Field name: ``stats.<event_type with '.'->'_'>_<scope>_<window>``, e.g.
# ``stats.access_denied_device_5m`` = access.denied events for the same
# device in the last 5 minutes (the current event included).
COUNTER_SCOPES: tuple[str, ...] = ("device", "building", "global")
COUNTER_WINDOWS: dict[str, int] = {"1m": 60, "5m": 300, "15m": 900, "1h": 3600, "24h": 86400}
_SCOPE_DESCRIPTIONS = {
    "device": "for the same device",
    "building": "in the same building",
    "global": "across the whole site",
}
_EVENT_TYPE_BY_SLUG: dict[str, str] = {t.replace(".", "_"): t for t in EVENT_TYPES}

# Camera alert types a vms.event can carry (payload.event_type). Counters for
# vms.event carry the type in the name — stats.vms_event_<EVENT_TYPE>_<scope>_<window>
# (e.g. stats.vms_event_ANPR_DETECTED_device_1m) — so "5 ANPR in 1 minute" is
# possible. The first five are the types seen in real traffic; the rest are
# emitted by the same keyword mapping (engine.normalizers.vms_event_type) but
# have not occurred yet. The picker offers the first group; validation and
# counting accept both. Scopes: device (= the camera) and global — a camera has
# no building.
VMS_EVENT_TYPES_SEEN: tuple[str, ...] = (
    "ANPR_DETECTED",
    "PERSON_FALLEN",
    "INTRUSION_DETECTED",
    "RECORDING_ABORTED",
    "VA_APPLIED",
)
# CAMERA_OFFLINE / CAMERA_ONLINE are deliberately absent: the ingestion keyword
# mapping tests "LINE" before them and both words contain "LINE", so those
# types can never be produced ("Camera Offline" becomes LINE_CROSSING there).
VMS_EVENT_TYPES_HANDLED: tuple[str, ...] = (
    "CROWD_DETECTED",
    "LINE_CROSSING",
    "MOTION_DETECTED",
    "FIRE_DETECTED",
    "CAMERA_TAMPERING",
)
VMS_EVENT_TYPES: tuple[str, ...] = VMS_EVENT_TYPES_SEEN + VMS_EVENT_TYPES_HANDLED
VMS_COUNTER_SCOPES: tuple[str, ...] = ("device", "global")
VMS_COUNTER_KIND_PREFIX = "vms.event:"
_VMS_COUNTER_FIELD_RE = re.compile(
    r"stats\.vms_event_([A-Za-z0-9]+(?:_[A-Za-z0-9]+)*?)_(" + "|".join(COUNTER_SCOPES) + r")_("
    + "|".join(COUNTER_WINDOWS) + r")(?![A-Za-z0-9_])"
)
# "stats.vms_event_device_5m": a camera counter with no event type segment.
_VMS_COUNTER_NO_TYPE_RE = re.compile(
    r"stats\.vms_event_(" + "|".join(COUNTER_SCOPES) + r")_(" + "|".join(COUNTER_WINDOWS) + r")(?![A-Za-z0-9_])"
)
_COUNTER_FIELD_RE = re.compile(
    r"stats\.([a-z_]+?)_(" + "|".join(COUNTER_SCOPES) + r")_(" + "|".join(COUNTER_WINDOWS) + r")(?![A-Za-z0-9_])"
)


def counter_field_name(event_type: str, scope: str, window: str) -> str:
    """Name under context['stats'] (no 'stats.' prefix). ``event_type`` is an
    event type, or "vms.event:<TYPE>" for a camera counter."""
    return f"{event_type.replace('.', '_').replace(':', '_')}_{scope}_{window}"


def parse_counter_refs(text: str) -> set[tuple[str, str, str]]:
    """All (event_type, scope, window) counter references found in ``text``
    (a serialized graph). Unknown event-type slugs are ignored."""
    refs: set[tuple[str, str, str]] = set()
    for slug, scope, window in _COUNTER_FIELD_RE.findall(text):
        if slug == "vms_event":
            continue  # a camera counter needs its event type segment (handled below)
        event_type = _EVENT_TYPE_BY_SLUG.get(slug)
        if event_type:
            refs.add((event_type, scope, window))
    for vms_type, scope, window in _VMS_COUNTER_FIELD_RE.findall(text):
        if vms_type in VMS_EVENT_TYPES and scope in VMS_COUNTER_SCOPES:
            refs.add((VMS_COUNTER_KIND_PREFIX + vms_type, scope, window))
    return refs


# Event types whose normalized event carries building_id, so a building-scoped
# counter can work: access.* / face.intruder_detected get it from the door the
# sync cycle already loaded, device.offline from the door, alert.created from
# the alert's own building_id (best effort — only alerts that carry one). The
# vms.* events come from a camera with no building link, so the picker does
# not offer building counters for them.
BUILDING_SCOPE_EVENT_TYPES: frozenset[str] = frozenset(
    {
        "access.granted",
        "access.denied",
        "access.forced",
        "access.tailgate",
        "face.intruder_detected",
        "device.offline",
        "alert.created",
    }
)


def counter_fields_for_event(event_type: str) -> list[tuple[str, str, str]]:
    if event_type == "vms.event":
        out = []
        for vms_type in VMS_EVENT_TYPES_SEEN:
            for scope in VMS_COUNTER_SCOPES:
                where = "for the same camera" if scope == "device" else "across all cameras"
                for window in COUNTER_WINDOWS:
                    out.append(
                        (
                            f"stats.vms_event_{vms_type}_{scope}_{window}",
                            f"{vms_type} count, last {window} {where} (includes this event)",
                            "number",
                        )
                    )
        return out
    label_type = event_type.replace("_", " ")
    out = []
    for scope in COUNTER_SCOPES:
        if scope == "building" and event_type not in BUILDING_SCOPE_EVENT_TYPES:
            continue
        for window in COUNTER_WINDOWS:
            out.append(
                (
                    f"stats.{counter_field_name(event_type, scope, window)}",
                    f"{label_type} count, last {window} {_SCOPE_DESCRIPTIONS[scope]} (includes this event)",
                    "number",
                )
            )
    return out


def fields_for_event(event_type: str | None) -> list[tuple[str, str, str]]:
    fields = list(_COMMON_FIELDS)
    if event_type == "vms.event":
        # A camera has no building or floor: do not offer fields that are always empty.
        fields = [f for f in fields if not f[0].startswith(("building.", "floor."))]
    if event_type:
        fields.extend(_EVENT_SPECIFIC_FIELDS.get(event_type, []))
        if event_type in EVENT_TYPES:
            fields.extend(counter_fields_for_event(event_type))
    return fields


OPERATORS: tuple[Operator, ...] = (
    "eq", "ne", "gt", "gte", "lt", "lte",
    "in", "not_in", "contains", "starts_with", "ends_with",
    "exists", "between",
)

# (type, label, required param names) — action param validation
# checks these are present; this list drives the settings-panel form.
ACTION_TYPES: tuple[tuple[str, str, tuple[str, ...]], ...] = (
    ("create_alert", "Create Alert", ("severity", "title")),
    ("notify", "Notify (WebSocket)", ("message",)),
    ("attach_sop", "Attach SOP", ("sop_code",)),
)

# Help text shown under the action picker (GET /api/rules/schema). Additive UI
# help, not a security control.
ACTION_DESCRIPTIONS: dict[str, str] = {
    "create_alert": (
        "Creates a real alert (status NEW) that operators see in the alert list and, for HIGH/CRITICAL "
        "alerts with a location, on the map. The building's coordinates are attached automatically "
        "when the event carries a building, floor or device."
    ),
    "notify": (
        "Shows a toast to every logged-in operator. It does not create or change an alert; "
        "after a Create Alert it refers to that same alert."
    ),
    "attach_sop": (
        "Launches the SOP on the alert created by an earlier Create Alert. The SOP workflow only allows a launch "
        "on an ACKNOWLEDGED alert, so this action acknowledges the alert first (as the system, no person). "
        "The alert therefore leaves the map pop-up list, which shows only unacknowledged alerts."
    ),
}

ACTION_TYPE_NAMES: tuple[str, ...] = tuple(t for t, _, _ in ACTION_TYPES)

# (code, label) — the SOP catalog. There is currently exactly one SOP
# template in this platform (app.services.sop_service.DEFAULT_SOP_STEPS,
# always used as SopInstance.sop_code's column default); this list reflects
# that reality rather than fabricating a multi-SOP catalog the backend
# doesn't actually support yet.
SOP_OPTIONS: tuple[tuple[str, str], ...] = (
    ("SOP_ALERT_RESPONSE", "SOP Alert Response"),
)
SOP_CODES: frozenset[str] = frozenset(code for code, _ in SOP_OPTIONS)

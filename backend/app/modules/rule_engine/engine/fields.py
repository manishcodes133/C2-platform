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
    "settings.public.",
    "stats.",
    "now.",
)


def is_field_path_allowed(path: str) -> bool:
    return any(path == p.rstrip(".") or path.startswith(p) for p in ALLOWED_FIELD_PREFIXES)


# ── Event types (Phase 3 wires real ingestion to these) ────────────────────

EVENT_TYPES: tuple[str, ...] = (
    "access.granted",
    "access.denied",
    "access.forced",
    "access.tailgate",
    "face.intruder_detected",
    "device.offline",
    "device.online",
    "vms.motion_detected",
    "vms.camera_offline",
    "alert.created",
)

# Event types with a real, end-to-end-verified ingestion hook (Phase 3:
# access_control's _push_alerts / _demote_stale_doors). "device.online" has
# no hook at all yet; the vms.* types rely on an unverified event-name
# string-match heuristic (engine.normalizers.normalize_vms_event) against
# real i2V payloads, so they're excluded here until confirmed against a
# live camera feed. Drives the `live` flag on GET /api/rules/schema, which
# the builder UI uses to keep admins from wiring a rule to a trigger that
# can never fire.
LIVE_EVENT_TYPES: frozenset[str] = frozenset(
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
        "(stale heartbeat). It does not repeat while the door stays offline."
    ),
    "alert.created": (
        "Fires once for every alert created through the platform's shared "
        "alert pipeline (PIDS, flood light, electric fence, VMS alerts "
        "ingested over REST, and others). Excluded: access control alerts "
        "(use access.* / face.intruder_detected) and VMS alerts received "
        "over MQTT (use vms.*) — they already have their own triggers and "
        "would fire twice. Alerts created by a rule's own \"Create Alert\" "
        "action never retrigger this event."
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

_EVENT_SPECIFIC_FIELDS: dict[str, list[tuple[str, str, str]]] = {
    "access.denied": [
        ("payload.reason", "Denial reason", "string"),
        ("payload.user_id", "Attempted user ID", "string"),
    ],
    "access.forced": [
        ("payload.door_id", "Door ID", "string"),
    ],
    "access.tailgate": [
        ("payload.door_id", "Door ID", "string"),
    ],
    "face.intruder_detected": [
        ("payload.confidence", "Match confidence", "number"),
    ],
    "device.offline": [
        ("payload.last_seen_at", "Last seen at", "datetime"),
    ],
    "vms.motion_detected": [
        ("payload.camera_id", "Camera ID", "string"),
        ("payload.zone", "Motion zone", "string"),
    ],
    "alert.created": [
        ("payload.alert_id", "Alert ID", "string"),
        ("payload.alert_type", "Alert type", "string"),
        ("payload.alert_name", "Alert name", "string"),
        ("payload.severity", "Severity", "string"),
        ("payload.description", "Description", "string"),
        ("payload.module", "Source module", "string"),
        ("payload.asset_id", "Asset ID", "string"),
        ("payload.latitude", "Latitude", "number"),
        ("payload.longitude", "Longitude", "number"),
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
_COUNTER_FIELD_RE = re.compile(
    r"stats\.([a-z_]+?)_(" + "|".join(COUNTER_SCOPES) + r")_(" + "|".join(COUNTER_WINDOWS) + r")(?![A-Za-z0-9_])"
)


def counter_field_name(event_type: str, scope: str, window: str) -> str:
    """Name under context['stats'] (no 'stats.' prefix)."""
    return f"{event_type.replace('.', '_')}_{scope}_{window}"


def parse_counter_refs(text: str) -> set[tuple[str, str, str]]:
    """All (event_type, scope, window) counter references found in ``text``
    (a serialized graph). Unknown event-type slugs are ignored."""
    refs: set[tuple[str, str, str]] = set()
    for slug, scope, window in _COUNTER_FIELD_RE.findall(text):
        event_type = _EVENT_TYPE_BY_SLUG.get(slug)
        if event_type:
            refs.add((event_type, scope, window))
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

# (type, label, required param names) — action param validation in Phase 2
# checks these are present; this list drives the settings-panel form.
ACTION_TYPES: tuple[tuple[str, str, tuple[str, ...]], ...] = (
    ("create_alert", "Create Alert", ("severity", "title")),
    ("notify", "Notify (WebSocket)", ("message",)),
    ("attach_sop", "Attach SOP", ("sop_code",)),
)

ACTION_TYPE_NAMES: tuple[str, ...] = tuple(t for t, _, _ in ACTION_TYPES)

# (code, label) — the SOP catalog. There is currently exactly one SOP
# template in this platform (app.services.sop_service.DEFAULT_SOP_STEPS,
# always used as SopInstance.sop_code's column default); this list reflects
# that reality rather than fabricating a multi-SOP catalog the backend
# doesn't actually support yet.
SOP_OPTIONS: tuple[tuple[str, str], ...] = (
    ("SOP_ALERT_RESPONSE", "SOP Alert Response"),
)

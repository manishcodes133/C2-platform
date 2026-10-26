"""Sanitising audit ``details``: per-action allowlist, a global key redaction
filter, and truncation. Request bodies are never passed in here at all — this is
the second line of defence for whatever domain code chooses to attach.
"""

from __future__ import annotations

import re
from datetime import date, datetime
from typing import Any
from uuid import UUID

from .config import settings

REDACTED = "[REDACTED]"
_SENSITIVE_KEY = re.compile(
    r"pass(word|wd|phrase)?|token|secret|authorization|cookie|api[_-]?key|credential|jwt|session|bearer|private[_-]?key",
    re.IGNORECASE,
)
_MAX_DEPTH = 4
_MAX_ITEMS = 25

# Keys a given action may carry in ``details``; anything else is dropped.
# Actions not listed here keep all keys (still redacted and truncated) — those
# are the generic auto-captured entries, which only carry ``path_params``.
ACTION_DETAIL_ALLOWLIST: dict[str, frozenset[str]] = {
    "auth.login": frozenset({"method"}),
    "auth.login_failed": frozenset({"reason", "attempted_username"}),
    "auth.logout": frozenset(),
    "auth.register": frozenset({"method"}),
    "auth.password_reset_request": frozenset({"user_found"}),
    "auth.password_reset_confirm": frozenset({"reason"}),
    "auth.token_invalid": frozenset({"reason", "path"}),
    "alert.acknowledge": frozenset({"alert_id", "rule_id", "rule_version"}),
    "alert.clear": frozenset({"alert_id"}),
    "alert.progress": frozenset({"alert_id"}),
    "alert.create": frozenset({"alert_id", "rule_id", "rule_version", "severity"}),
    "sop.launch": frozenset({"alert_id", "rule_id", "rule_version", "sop_id"}),
    "sop.step_complete": frozenset({"step_id", "has_note"}),
    "sop.step_note": frozenset({"step_id"}),
    "vms.event_acknowledge": frozenset({"event_id"}),
    "rule.create": frozenset({"name", "enabled", "trigger_event", "node_count", "edge_count"}),
    "rule.update": frozenset({"changes", "version", "graph_changed"}),
    "rule.enable": frozenset({"enabled"}),
    "rule.disable": frozenset({"enabled"}),
    "rule.delete": frozenset({"name", "trigger_event", "version"}),
    "rule.restore": frozenset({"restored_version", "version"}),
    "user.create": frozenset({"username", "email", "role", "is_mobile_user"}),
    "user.update": frozenset({"changed_fields", "changes"}),
    "user.delete": frozenset({"username", "email", "role_id"}),
    "role.create": frozenset({"name", "level"}),
    "role.update": frozenset({"changed_fields", "changes"}),
    "role.delete": frozenset({"name", "level"}),
    "role.permission_grant": frozenset({"permission_id"}),
    "role.permission_revoke": frozenset({"permission_id"}),
    "role.inheritance_add": frozenset({"parent_role_id", "child_role_id"}),
    "role.workflow_apply": frozenset({"workflow", "target_role", "granted", "removed", "removed_write_assignments"}),
    "audit.view": frozenset({"filters", "page", "page_size", "returned", "total"}),
    "audit.export": frozenset({"filters", "rows", "truncated"}),
}


def _clean(value: Any, depth: int) -> Any:
    limit = settings.max_value_chars
    if isinstance(value, bool) or value is None or isinstance(value, (int, float)):
        return value
    if isinstance(value, (UUID,)):
        return str(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, bytes):
        return f"<{len(value)} bytes>"
    if isinstance(value, str):
        return value if len(value) <= limit else value[:limit] + "...[truncated]"
    if depth >= _MAX_DEPTH:
        return "[max depth]"
    if isinstance(value, dict):
        out: dict[str, Any] = {}
        for i, (k, v) in enumerate(value.items()):
            if i >= _MAX_ITEMS:
                out["..."] = f"{len(value) - _MAX_ITEMS} more keys truncated"
                break
            key = str(k)[:100]
            out[key] = REDACTED if _SENSITIVE_KEY.search(key) else _clean(v, depth + 1)
        return out
    if isinstance(value, (list, tuple, set, frozenset)):
        items = list(value)
        cleaned = [_clean(v, depth + 1) for v in items[:_MAX_ITEMS]]
        if len(items) > _MAX_ITEMS:
            cleaned.append(f"...{len(items) - _MAX_ITEMS} more truncated")
        return cleaned
    return _clean(str(value), depth)


def sanitize_details(action: str, details: Any) -> dict[str, Any]:
    """Apply the action's allowlist (if any), then redact and truncate."""
    if not isinstance(details, dict):
        return {} if details is None else {"value": _clean(details, 0)}
    allowed = ACTION_DETAIL_ALLOWLIST.get(action)
    if allowed is not None:
        details = {k: v for k, v in details.items() if k in allowed}
    cleaned = _clean(details, 0)
    return cleaned if isinstance(cleaned, dict) else {}

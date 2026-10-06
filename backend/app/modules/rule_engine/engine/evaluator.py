"""Condition evaluation: whitelisted operators + literal/field/template values.

Every function here is defensive by contract: a missing field, a type
mismatch, or a malformed value spec makes the condition evaluate to False
(with a reason attached for the execution log) — it never raises. One
broken condition must not be able to take down the whole rule walk.
"""

from __future__ import annotations

from typing import Any, Optional

from .templating import render_template


def get_field(context: dict[str, Any], path: str) -> tuple[bool, Any]:
    """Resolve a dotted path through nested dicts. Returns (found, value)."""
    if not path:
        return False, None
    current: Any = context
    for part in path.split("."):
        if isinstance(current, dict) and part in current:
            current = current[part]
        else:
            return False, None
    return True, current


_SCOPE_ID = {"device": "device_id", "building": "building_id"}


def _missing_hint(field: Optional[str]) -> str:
    """Plain-words fix for the two commonest 'not found' causes: a counter whose
    scope id the event lacks, and device/building/floor data for an event with
    no such id. Anything else gets no hint (the key is just not in the payload)."""
    path = field or ""
    if path.startswith("stats."):
        for scope, id_name in _SCOPE_ID.items():
            if f"_{scope}_" in path:
                return (
                    f". This counter counts per {scope} and the event carries no {id_name}. "
                    f'In the Test tab add a real "{id_name}" to the sample event (JSON view) '
                    f"or enter a value under Counter values."
                )
        return (
            ". No value for this counter. In the Test tab enter a value under Counter values; "
            "live, it only counts while an enabled rule uses it."
        )
    for prefix, id_name in (("device.", "device_id"), ("building.", "building_id"), ("floor.", "floor_id")):
        if path.startswith(prefix):
            return (
                f". The event has no {prefix[:-1]} data: it carries no {id_name}, or that id is not known. "
                f'In the Test tab add a real "{id_name}" to the sample event (JSON view).'
            )
    return ""


def resolve_dynamic_value(value_spec: Any, context: dict[str, Any]) -> Any:
    """Resolve a {"mode": "literal"|"field"|"template", ...} DynamicValue."""
    if not isinstance(value_spec, dict):
        return value_spec

    mode = value_spec.get("mode")
    if mode == "literal":
        return value_spec.get("value")
    if mode == "field":
        found, val = get_field(context, value_spec.get("ref") or "")
        return val if found else None
    if mode == "template":
        return render_template(value_spec.get("value") or "", context)
    return None


def evaluate_condition(
    context: dict[str, Any],
    field: Optional[str],
    op: Optional[str],
    value_spec: Any,
) -> tuple[bool, Optional[str]]:
    """Evaluate one condition node. Returns (result, error_reason_or_none).

    Never raises — any internal failure is reported as (False, reason).
    """
    try:
        found, field_val = get_field(context, field or "")

        if op == "exists":
            expected = bool(resolve_dynamic_value(value_spec, context))
            return found == expected, None

        if not found:
            return False, f"field '{field}' not found in context" + _missing_hint(field)

        resolved = resolve_dynamic_value(value_spec, context)
        result = _apply_operator(op, field_val, resolved)
        if result is None:
            return False, f"operator '{op}' not applicable to field '{field}' (type mismatch or unknown operator)"
        return result, None
    except Exception as exc:  # defense in depth — evaluation must never raise
        return False, f"evaluation error: {exc}"


def _numeric(value: Any) -> Optional[float]:
    """A number, or a string holding one ("5", " 5.0 "); None for anything else (bools included)."""
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        try:
            return float(value.strip())
        except ValueError:
            return None
    return None


def _same(a: Any, b: Any) -> bool:
    """Equal, or numerically equal when one side is a number and the other text
    digits — the Value box saves list items as text, event payloads hold numbers."""
    if a == b:
        return True
    if isinstance(a, str) == isinstance(b, str):
        return False  # two strings that differ, or two non-strings that differ
    na, nb = _numeric(a), _numeric(b)
    return na is not None and nb is not None and na == nb


def _is_in(field_val: Any, resolved: Any) -> bool:
    if isinstance(resolved, (list, tuple, set, frozenset)):
        return any(_same(field_val, item) for item in resolved)
    return field_val in resolved  # a string (substring test) or a mapping, as before


def _apply_operator(op: Optional[str], field_val: Any, resolved: Any) -> Optional[bool]:
    try:
        if op == "eq":
            return field_val == resolved
        if op == "ne":
            return field_val != resolved
        if op == "gt":
            return field_val > resolved
        if op == "gte":
            return field_val >= resolved
        if op == "lt":
            return field_val < resolved
        if op == "lte":
            return field_val <= resolved
        if op == "in":
            return _is_in(field_val, resolved)
        if op == "not_in":
            return not _is_in(field_val, resolved)
        if op == "contains":
            return resolved in field_val
        if op == "starts_with":
            return isinstance(field_val, str) and isinstance(resolved, str) and field_val.startswith(resolved)
        if op == "ends_with":
            return isinstance(field_val, str) and isinstance(resolved, str) and field_val.endswith(resolved)
        if op == "between":
            low, high = resolved
            return low <= field_val <= high
        return None
    except (TypeError, ValueError):
        return None

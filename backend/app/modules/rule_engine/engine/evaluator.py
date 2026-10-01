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
            return False, f"field '{field}' not found in context"

        resolved = resolve_dynamic_value(value_spec, context)
        result = _apply_operator(op, field_val, resolved)
        if result is None:
            return False, f"operator '{op}' not applicable to field '{field}' (type mismatch or unknown operator)"
        return result, None
    except Exception as exc:  # defense in depth — evaluation must never raise
        return False, f"evaluation error: {exc}"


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
            return field_val in resolved
        if op == "not_in":
            return field_val not in resolved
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

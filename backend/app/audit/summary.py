"""Before/after summaries for audit ``details`` (changed field names and values).

Only the fields a caller lists are read, so secrets and password hashes can
never leak in. Best-effort: a failure here returns an empty summary and never
affects the request.
"""

from __future__ import annotations

import logging
import uuid
from datetime import date, datetime
from typing import Any, Iterable

logger = logging.getLogger(__name__)


def _plain(value: Any) -> Any:
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    return value


async def snapshot(db: Any, model: Any, key: Any, fields: Iterable[str]) -> dict[str, Any]:
    """Current values of ``fields`` on ``model`` row ``key`` (empty if unavailable)."""
    try:
        row = await db.get(model, key)
        if row is None:
            return {}
        return {f: _plain(getattr(row, f, None)) for f in fields}
    except Exception:
        logger.debug("audit.snapshot_failed model=%s", getattr(model, "__name__", model), exc_info=True)
        return {}


def diff(before: dict[str, Any], after: Any, fields: Iterable[str]) -> dict[str, list[Any]]:
    """{field: [old, new]} for each listed field whose value changed. ``after``
    is an object or a dict; fields missing from ``before`` are skipped (the
    summary is unknown, not 'changed')."""
    changes: dict[str, list[Any]] = {}
    for f in fields:
        if f not in before:
            continue
        new = after.get(f) if isinstance(after, dict) else getattr(after, f, None)
        new = _plain(new)
        if new != before[f]:
            changes[f] = [before[f], new]
    return changes

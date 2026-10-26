"""Read-only queries over audit_logs for the admin API. No write paths."""

from __future__ import annotations

import csv
import io
import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Optional

from sqlalchemy import Select, String, cast, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AuditLog

MAX_PAGE_SIZE = 200


@dataclass
class AuditFilters:
    user_id: Optional[uuid.UUID] = None
    username: Optional[str] = None
    action: Optional[str] = None
    resource_type: Optional[str] = None
    resource_id: Optional[str] = None
    success: Optional[bool] = None
    actor_type: Optional[str] = None
    start: Optional[datetime] = None
    end: Optional[datetime] = None
    q: Optional[str] = None

    def as_summary(self) -> dict[str, Any]:
        """Which filters were applied (for the audit.view entry)."""
        return {k: (str(v) if v is not None else None) for k, v in self.__dict__.items() if v is not None}


def _like(value: str) -> str:
    escaped = value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def apply_filters(stmt: Select, f: AuditFilters) -> Select:
    if f.user_id is not None:
        stmt = stmt.where(AuditLog.user_id == f.user_id)
    if f.username:
        stmt = stmt.where(AuditLog.username.ilike(_like(f.username), escape="\\"))
    if f.action:
        stmt = stmt.where(AuditLog.action == f.action)
    if f.resource_type:
        stmt = stmt.where(AuditLog.resource_type == f.resource_type)
    if f.resource_id:
        stmt = stmt.where(AuditLog.resource_id == f.resource_id)
    if f.success is not None:
        stmt = stmt.where(AuditLog.success.is_(f.success))
    if f.actor_type:
        stmt = stmt.where(AuditLog.actor_type == f.actor_type)
    if f.start is not None:
        stmt = stmt.where(AuditLog.timestamp >= f.start)
    if f.end is not None:
        stmt = stmt.where(AuditLog.timestamp <= f.end)
    if f.q:
        pattern = _like(f.q)
        stmt = stmt.where(
            or_(
                AuditLog.username.ilike(pattern, escape="\\"),
                AuditLog.action.ilike(pattern, escape="\\"),
                AuditLog.resource_type.ilike(pattern, escape="\\"),
                AuditLog.resource_id.ilike(pattern, escape="\\"),
                AuditLog.path.ilike(pattern, escape="\\"),
                AuditLog.ip_address.ilike(pattern, escape="\\"),
                cast(AuditLog.details, String).ilike(pattern, escape="\\"),
            )
        )
    return stmt


def row_to_dict(row: AuditLog) -> dict[str, Any]:
    return {
        "id": row.id,
        "timestamp": row.timestamp,
        "user_id": row.user_id,
        "username": row.username,
        "role": row.role,
        "actor_type": row.actor_type,
        "action": row.action,
        "resource_type": row.resource_type,
        "resource_id": row.resource_id,
        "http_method": row.http_method,
        "path": row.path,
        "status_code": row.status_code,
        "success": row.success,
        "ip_address": row.ip_address,
        "user_agent": row.user_agent,
        "request_id": row.request_id,
        "details": row.details or {},
    }


async def list_entries(
    db: AsyncSession, f: AuditFilters, page: int, page_size: int
) -> tuple[list[dict[str, Any]], int]:
    page = max(1, page)
    page_size = max(1, min(page_size, MAX_PAGE_SIZE))
    base = apply_filters(select(AuditLog), f)
    total = (await db.execute(apply_filters(select(func.count()).select_from(AuditLog), f))).scalar_one()
    rows = (
        await db.execute(
            base.order_by(AuditLog.timestamp.desc(), AuditLog.id.desc()).limit(page_size).offset((page - 1) * page_size)
        )
    ).scalars().all()
    return [row_to_dict(r) for r in rows], int(total)


async def get_entry(db: AsyncSession, log_id: int) -> Optional[dict[str, Any]]:
    row = (await db.execute(select(AuditLog).where(AuditLog.id == log_id))).scalar_one_or_none()
    return row_to_dict(row) if row else None


async def distinct_filters(db: AsyncSession) -> dict[str, list[str]]:
    actions = (await db.execute(select(AuditLog.action).where(AuditLog.action.is_not(None)).distinct().order_by(AuditLog.action))).scalars().all()
    types = (await db.execute(select(AuditLog.resource_type).where(AuditLog.resource_type.is_not(None)).distinct().order_by(AuditLog.resource_type))).scalars().all()
    return {"actions": list(actions), "resource_types": list(types)}


# ── CSV ──────────────────────────────────────────────────────────────────────

CSV_COLUMNS = [
    "id", "timestamp", "user_id", "username", "role", "actor_type", "action", "resource_type",
    "resource_id", "http_method", "path", "status_code", "success", "ip_address", "user_agent",
    "request_id", "details",
]


def _csv_cell(value: Any) -> str:
    text = "" if value is None else (value.isoformat() if isinstance(value, datetime) else str(value))
    # Neutralise spreadsheet formula injection.
    return "'" + text if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


def to_csv(entries: list[dict[str, Any]]) -> str:
    import json

    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(CSV_COLUMNS)
    for e in entries:
        writer.writerow(
            [_csv_cell(json.dumps(e["details"], default=str) if c == "details" else e.get(c)) for c in CSV_COLUMNS]
        )
    return out.getvalue()


async def export_entries(db: AsyncSession, f: AuditFilters, max_rows: int) -> tuple[list[dict[str, Any]], bool]:
    """Newest first, capped. Returns (entries, truncated)."""
    rows = (
        await db.execute(
            apply_filters(select(AuditLog), f).order_by(AuditLog.timestamp.desc(), AuditLog.id.desc()).limit(max_rows + 1)
        )
    ).scalars().all()
    truncated = len(rows) > max_rows
    return [row_to_dict(r) for r in rows[:max_rows]], truncated

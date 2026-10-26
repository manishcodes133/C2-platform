"""Admin-only read API for the audit log. GET only — there is deliberately no
create/update/delete endpoint here."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Optional

import time

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.deps import require_admin_role

from . import recorder, service
from .config import settings

# Last time a plain audit.view was recorded, per user (per process).
_last_plain_view: dict[str, float] = {}
_MAX_TRACKED_USERS = 1000


def reset_view_throttle() -> None:
    """Test helper."""
    _last_plain_view.clear()


def _record_plain_view(user: str) -> bool:
    """True if a plain audit.view should be recorded for ``user`` now: at most
    once per AUDIT_LOG_VIEW_DEDUPE_SECONDS (default 5 minutes)."""
    window = settings.view_dedupe_window_seconds
    now = time.monotonic()
    last = _last_plain_view.get(user)
    if window and last is not None and now - last < window:
        return False
    if len(_last_plain_view) >= _MAX_TRACKED_USERS:
        for key in [k for k, t in _last_plain_view.items() if now - t >= window]:
            _last_plain_view.pop(key, None)
        if len(_last_plain_view) >= _MAX_TRACKED_USERS:
            _last_plain_view.clear()
    _last_plain_view[user] = now
    return True

router = APIRouter(prefix="/api/audit-logs", tags=["audit-logs"])


class AuditLogEntry(BaseModel):
    id: int
    timestamp: Optional[datetime] = None
    user_id: Optional[uuid.UUID] = None
    username: Optional[str] = None
    role: Optional[str] = None
    actor_type: str
    action: Optional[str] = None
    resource_type: Optional[str] = None
    resource_id: Optional[str] = None
    http_method: Optional[str] = None
    path: Optional[str] = None
    status_code: Optional[int] = None
    success: bool
    ip_address: Optional[str] = None
    user_agent: Optional[str] = None
    request_id: Optional[str] = None
    details: dict[str, Any] = {}


class AuditLogPage(BaseModel):
    items: list[AuditLogEntry]
    total: int
    page: int
    page_size: int


def _filters(
    user_id: Optional[uuid.UUID] = Query(default=None),
    username: Optional[str] = Query(default=None, max_length=255),
    action: Optional[str] = Query(default=None, max_length=255),
    resource_type: Optional[str] = Query(default=None, max_length=64),
    resource_id: Optional[str] = Query(default=None, max_length=128),
    success: Optional[bool] = Query(default=None),
    actor_type: Optional[str] = Query(default=None, pattern="^(user|system)$"),
    start: Optional[datetime] = Query(default=None, description="Earliest timestamp (inclusive)"),
    end: Optional[datetime] = Query(default=None, description="Latest timestamp (inclusive)"),
    q: Optional[str] = Query(default=None, max_length=200, description="Free-text search"),
) -> service.AuditFilters:
    return service.AuditFilters(
        user_id=user_id, username=username, action=action, resource_type=resource_type,
        resource_id=resource_id, success=success, actor_type=actor_type, start=start, end=end, q=q,
    )


# Static paths are declared before "/{log_id}" so they are not swallowed by it.


@router.get("/filters")
async def get_filters(db: AsyncSession = Depends(get_db), _claims: dict = Depends(require_admin_role)):
    """Distinct actions and resource types, for the filter dropdowns."""
    return await service.distinct_filters(db)


@router.get("/export")
async def export_audit_logs(
    filters: service.AuditFilters = Depends(_filters),
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_admin_role),
):
    entries, truncated = await service.export_entries(db, filters, settings.export_max_rows)
    recorder.log(
        "audit.export",
        "audit_log",
        None,
        {"filters": filters.as_summary(), "rows": len(entries), "truncated": truncated},
    )
    headers = {"Content-Disposition": 'attachment; filename="audit-log.csv"'}
    if truncated:
        headers["X-Audit-Export-Truncated"] = "true"
    return Response(content=service.to_csv(entries), media_type="text/csv; charset=utf-8", headers=headers)


@router.get("", response_model=AuditLogPage)
@router.get("/", response_model=AuditLogPage, include_in_schema=False)
async def list_audit_logs(
    filters: service.AuditFilters = Depends(_filters),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=service.MAX_PAGE_SIZE),
    db: AsyncSession = Depends(get_db),
    claims: dict = Depends(require_admin_role),
):
    items, total = await service.list_entries(db, filters, page, page_size)
    # Paging, refreshing and re-filtering the page would otherwise write one row
    # per click. A plain view is recorded at most once per user per window; a
    # search filtered by user (and exports, below) is always recorded.
    user_filtered = filters.user_id is not None or bool(filters.username)
    if user_filtered or _record_plain_view(str(claims.get("sub"))):
        recorder.log(
            "audit.view",
            "audit_log",
            None,
            {"filters": filters.as_summary(), "page": page, "page_size": page_size, "returned": len(items), "total": total},
        )
    else:
        recorder.suppress()  # the GET is on the include list: stop the automatic entry too
    return AuditLogPage(items=items, total=total, page=page, page_size=page_size)


@router.get("/{log_id}", response_model=AuditLogEntry)
async def get_audit_log(
    log_id: int,
    db: AsyncSession = Depends(get_db),
    _claims: dict = Depends(require_admin_role),
):
    entry = await service.get_entry(db, log_id)
    if entry is None:
        raise HTTPException(status_code=404, detail="Audit log entry not found")
    recorder.log("audit.view", "audit_log", log_id)
    return entry

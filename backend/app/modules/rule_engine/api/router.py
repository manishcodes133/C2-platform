"""Rule Engine API router — all endpoints under ``/api/rules``.

Router → RuleService → DB. All endpoints are admin-only, since rules are an
Admin-portal-only feature. ``/{rule_id}/test`` dry-runs
a rule against a sample event and executes nothing: actions are reported as
"would run".
"""

from __future__ import annotations

import uuid
from datetime import datetime
from types import SimpleNamespace

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.deps import require_admin_role

from ..engine.walker import evaluate_rule
from ..schemas.graph import GraphValidationResult, RuleGraph
from ..schemas.rule import (
    RuleCreate,
    RuleEnabledUpdate,
    RuleExecutionLogPage,
    RuleExecutionLogRead,
    RuleListItem,
    RuleRead,
    RuleSchemaResponse,
    RuleUpdate,
    RuleVersionRead,
)
from ..schemas.test import ActionRunResult, RuleTestRequest, RuleTestResponse
from ..service import RuleService, RuleValidationError

router = APIRouter(prefix="/api/rules", tags=["rule-engine"])


def _service(db: AsyncSession = Depends(get_db)) -> RuleService:
    return RuleService(db)


def _user_id(claims: dict) -> uuid.UUID | None:
    sub = claims.get("sub")
    try:
        return uuid.UUID(sub) if sub else None
    except (ValueError, TypeError):
        return None


def _validation_error_detail(exc: RuleValidationError) -> dict:
    return {
        "message": "Rule graph failed validation",
        "errors": [e.model_dump() for e in exc.result.errors],
    }


# ── Static paths first — must precede "/{rule_id}" so they aren't swallowed ──


@router.post("/validate", response_model=GraphValidationResult)
async def validate_rule_graph(
    graph: RuleGraph,
    service: RuleService = Depends(_service),
    _claims: dict = Depends(require_admin_role),
):
    return service.validate(graph)


@router.get("/schema", response_model=RuleSchemaResponse)
async def get_rule_schema(
    event: str | None = Query(default=None),
    service: RuleService = Depends(_service),
    _claims: dict = Depends(require_admin_role),
):
    return await service.get_schema(event)


# ── Collection ────────────────────────────────────────────────────────────


@router.get("", response_model=list[RuleListItem])
async def list_rules(
    enabled: bool | None = Query(default=None),
    trigger_event: str | None = Query(default=None),
    service: RuleService = Depends(_service),
    _claims: dict = Depends(require_admin_role),
):
    return await service.list_rules(enabled=enabled, trigger_event=trigger_event)


@router.post("", response_model=RuleRead, status_code=201)
async def create_rule(
    payload: RuleCreate,
    service: RuleService = Depends(_service),
    claims: dict = Depends(require_admin_role),
):
    try:
        return await service.create_rule(payload, _user_id(claims))
    except RuleValidationError as exc:
        raise HTTPException(status_code=400, detail=_validation_error_detail(exc))


# ── Single rule ──────────────────────────────────────────────────────────


@router.get("/{rule_id}", response_model=RuleRead)
async def get_rule(
    rule_id: uuid.UUID,
    service: RuleService = Depends(_service),
    _claims: dict = Depends(require_admin_role),
):
    rule = await service.get_rule(rule_id)
    if rule is None:
        raise HTTPException(status_code=404, detail="Rule not found")
    return rule


@router.put("/{rule_id}", response_model=RuleRead)
async def update_rule(
    rule_id: uuid.UUID,
    payload: RuleUpdate,
    service: RuleService = Depends(_service),
    claims: dict = Depends(require_admin_role),
):
    try:
        rule = await service.update_rule(rule_id, payload, _user_id(claims))
    except RuleValidationError as exc:
        raise HTTPException(status_code=400, detail=_validation_error_detail(exc))
    if rule is None:
        raise HTTPException(status_code=404, detail="Rule not found")
    return rule


@router.patch("/{rule_id}/enabled", response_model=RuleRead)
async def set_rule_enabled(
    rule_id: uuid.UUID,
    payload: RuleEnabledUpdate,
    service: RuleService = Depends(_service),
    claims: dict = Depends(require_admin_role),
):
    try:
        rule = await service.set_enabled(rule_id, payload.enabled, _user_id(claims))
    except RuleValidationError as exc:
        raise HTTPException(status_code=400, detail=_validation_error_detail(exc))
    if rule is None:
        raise HTTPException(status_code=404, detail="Rule not found")
    return rule


@router.delete("/{rule_id}", status_code=204)
async def delete_rule(
    rule_id: uuid.UUID,
    service: RuleService = Depends(_service),
    _claims: dict = Depends(require_admin_role),
):
    deleted = await service.delete_rule(rule_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Rule not found")


# ── Versions ─────────────────────────────────────────────────────────────


@router.get("/{rule_id}/versions", response_model=list[RuleVersionRead])
async def list_rule_versions(
    rule_id: uuid.UUID,
    service: RuleService = Depends(_service),
    _claims: dict = Depends(require_admin_role),
):
    return await service.list_versions(rule_id)


@router.post("/{rule_id}/versions/{version}/restore", response_model=RuleRead)
async def restore_rule_version(
    rule_id: uuid.UUID,
    version: int,
    service: RuleService = Depends(_service),
    claims: dict = Depends(require_admin_role),
):
    try:
        rule = await service.restore_version(rule_id, version, _user_id(claims))
    except RuleValidationError as exc:
        raise HTTPException(status_code=400, detail=_validation_error_detail(exc))
    if rule is None:
        raise HTTPException(status_code=404, detail="Rule or version not found")
    return rule


# ── Dry-run ──────────────────────────────────────────────────────────────


@router.post("/{rule_id}/test", response_model=RuleTestResponse)
async def test_rule(
    rule_id: uuid.UUID,
    payload: RuleTestRequest,
    db: AsyncSession = Depends(get_db),
    service: RuleService = Depends(_service),
    _claims: dict = Depends(require_admin_role),
):
    """Dry-run a rule against a sample event. Executes nothing — actions are
    reported as "would run" with their rendered params, never invoked.

    If ``payload.graph`` is given, that graph is tested instead of the
    persisted one — lets the builder's Test panel dry-run unsaved canvas
    edits without forcing a Save first.
    """
    rule = await service.get_rule(rule_id)
    if rule is None:
        raise HTTPException(status_code=404, detail="Rule not found")

    effective_rule = rule
    if payload.graph is not None:
        # A lightweight stand-in, not the ORM object — evaluate_rule only
        # reads .id/.version/.graph, and mutating the real `rule` in place
        # would risk persisting the unsaved graph on the session's next flush.
        effective_rule = SimpleNamespace(
            id=rule.id, version=rule.version, graph=payload.graph.model_dump(mode="json")
        )

    result = await evaluate_rule(
        db, effective_rule, payload.event, dry_run=True, counter_overrides=payload.counters
    )
    return RuleTestResponse(
        matched=result.matched,
        path_taken=result.path_taken,
        edges_taken=result.edges_taken,
        node_results=result.node_results,
        actions_would_run=[ActionRunResult(**a.model_dump()) for a in result.actions_run],
        error=result.error,
    )


# ── Execution logs ───────────────────────────────────────────────────────


@router.get("/{rule_id}/logs", response_model=RuleExecutionLogPage)
async def list_rule_logs(
    rule_id: uuid.UUID,
    limit: int = Query(default=100, le=500),
    offset: int = Query(default=0, ge=0),
    matched: bool | None = Query(default=None),
    has_error: bool | None = Query(default=None),
    start: datetime | None = Query(default=None, description="ISO 8601 — executed_at >= start"),
    end: datetime | None = Query(default=None, description="ISO 8601 — executed_at <= end"),
    service: RuleService = Depends(_service),
    _claims: dict = Depends(require_admin_role),
):
    rows, total = await service.list_logs(
        rule_id, limit=limit, offset=offset, matched=matched, has_error=has_error, start=start, end=end
    )
    return RuleExecutionLogPage(
        items=[RuleExecutionLogRead.model_validate(r) for r in rows],
        total=total,
        limit=limit,
        offset=offset,
    )

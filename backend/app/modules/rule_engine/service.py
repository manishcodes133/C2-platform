"""RuleService — CRUD, versioning, enable/disable, validation, and schema data.

Follows the platform's ``*Service`` pattern (see ``access_control``): wraps an
``AsyncSession``, commits inside the service, router never touches the DB.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.access_control.models.building import AccessBuilding
from app.modules.access_control.models.door import AccessDoor

from app import audit

from .engine.cache import invalidate_cache
from .engine.fields import (
    ACTION_DESCRIPTIONS,
    ACTION_TYPES,
    EVENT_TYPE_DESCRIPTIONS,
    EVENT_TYPES,
    LIVE_EVENT_TYPES,
    OPERATORS,
    SOP_OPTIONS,
    fields_for_event,
)
from .engine.validation import validate_graph
from .models.rule import Rule
from .models.rule_execution_log import RuleExecutionLog
from .models.rule_version import RuleVersion
from .schemas.graph import GraphValidationResult, NodeValidationError, RuleGraph
from .schemas.rule import (
    ActionSchemaEntry,
    BuildingOption,
    DeviceOption,
    EventTypeSchemaEntry,
    FieldSchemaEntry,
    RuleCreate,
    RuleSchemaResponse,
    RuleUpdate,
    SopOption,
)

# Value pickers (buildings/devices) are capped, not fully paginated — see
# RuleService.get_schema. Plenty for a dropdown; a searchable/paginated
# picker is a larger UI change than this "keep it small" schema addition
# calls for.
_PICKER_CAP = 200


def _graph_size(graph) -> list[int]:
    try:
        return [len(graph.get("nodes", [])), len(graph.get("edges", []))]
    except Exception:
        return [0, 0]


class RuleValidationError(Exception):
    """Raised when a graph fails validation and the caller required it to pass."""

    def __init__(self, result: GraphValidationResult):
        self.result = result
        super().__init__("Rule graph failed validation")


class RuleService:
    def __init__(self, session: AsyncSession):
        self.session = session

    # ── Validation / schema ─────────────────────────────────────────────────

    def validate(self, graph: RuleGraph) -> GraphValidationResult:
        return validate_graph(graph)

    async def get_schema(self, event_type: Optional[str] = None) -> RuleSchemaResponse:
        buildings_result = await self.session.execute(
            select(AccessBuilding.id, AccessBuilding.name).order_by(AccessBuilding.name).limit(_PICKER_CAP)
        )
        devices_result = await self.session.execute(
            select(AccessDoor.id, AccessDoor.name)
            .where(AccessDoor.is_active.is_(True))
            .order_by(AccessDoor.name)
            .limit(_PICKER_CAP)
        )

        return RuleSchemaResponse(
            event_types=[
                EventTypeSchemaEntry(type=t, live=t in LIVE_EVENT_TYPES, description=EVENT_TYPE_DESCRIPTIONS.get(t))
                for t in EVENT_TYPES
            ],
            fields=[
                FieldSchemaEntry(path=path, label=label, type=type_)
                for path, label, type_ in fields_for_event(event_type)
            ],
            operators=list(OPERATORS),
            actions=[
                ActionSchemaEntry(type=t, label=label, params=list(params), description=ACTION_DESCRIPTIONS.get(t))
                for t, label, params in ACTION_TYPES
            ],
            buildings=[BuildingOption(id=str(row.id), name=row.name) for row in buildings_result.all()],
            # "device" here means access-control doors — the only device
            # inventory engine.context.py actually resolves (VMS cameras
            # and other Asset-typed devices aren't wired into the rule
            # context yet).
            devices=[DeviceOption(id=str(row.id), name=row.name) for row in devices_result.all()],
            sops=[SopOption(code=code, name=name) for code, name in SOP_OPTIONS],
        )

    # ── CRUD ─────────────────────────────────────────────────────────────────

    async def list_rules(
        self,
        enabled: Optional[bool] = None,
        trigger_event: Optional[str] = None,
    ) -> list[Rule]:
        stmt = select(Rule).order_by(Rule.priority.asc(), Rule.name.asc())
        if enabled is not None:
            stmt = stmt.where(Rule.enabled == enabled)
        if trigger_event:
            stmt = stmt.where(Rule.trigger_event == trigger_event)
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def get_rule(self, rule_id: uuid.UUID) -> Optional[Rule]:
        result = await self.session.execute(select(Rule).where(Rule.id == rule_id))
        return result.scalar_one_or_none()

    async def create_rule(self, payload: RuleCreate, user_id: Optional[uuid.UUID]) -> Rule:
        validation = validate_graph(payload.graph)
        if payload.enabled and not validation.valid:
            raise RuleValidationError(validation)

        rule = Rule(
            name=payload.name,
            description=payload.description,
            enabled=payload.enabled,
            # Empty when the graph has no single valid trigger yet — draft
            # rules (enabled=False) are allowed to be incomplete.
            trigger_event=validation.trigger_event or "",
            graph=payload.graph.model_dump(mode="json"),
            priority=payload.priority,
            cooldown_seconds=payload.cooldown_seconds,
            version=1,
            created_by=user_id,
            updated_by=user_id,
        )
        # No RuleVersion row yet — that table holds *past* versions, once
        # superseded by an edit (see update_rule below). A rule that has
        # never been edited has no history to show, only its current live
        # graph/version on the Rule row itself. Writing one here caused a
        # guaranteed unique-constraint collision on every rule's first edit,
        # since update_rule snapshots the same (rule_id, version) pair
        # before bumping.
        self.session.add(rule)
        await self.session.commit()
        await self.session.refresh(rule)
        await invalidate_cache()
        audit.log(
            "rule.create",
            "rule",
            rule.id,
            {
                "name": rule.name,
                "enabled": rule.enabled,
                "trigger_event": rule.trigger_event,
                "node_count": len(payload.graph.nodes),
                "edge_count": len(payload.graph.edges),
            },
        )
        return rule

    async def update_rule(
        self,
        rule_id: uuid.UUID,
        payload: RuleUpdate,
        user_id: Optional[uuid.UUID],
    ) -> Optional[Rule]:
        rule = await self.get_rule(rule_id)
        if rule is None:
            return None

        # Before/after summary for the audit log (scalar fields only; the graph
        # is summarised by size, never stored).
        before = {
            "name": rule.name,
            "description": rule.description,
            "priority": rule.priority,
            "cooldown_seconds": rule.cooldown_seconds,
        }
        old_version = rule.version
        old_graph_size = _graph_size(rule.graph)

        if payload.graph is not None:
            validation = validate_graph(payload.graph)
            if rule.enabled and not validation.valid:
                raise RuleValidationError(validation)

            # Snapshot pre-update state before mutating.
            self.session.add(
                RuleVersion(rule_id=rule.id, version=rule.version, graph=rule.graph, changed_by=user_id)
            )
            rule.graph = payload.graph.model_dump(mode="json")
            rule.trigger_event = validation.trigger_event or rule.trigger_event
            rule.version += 1

        if payload.name is not None:
            rule.name = payload.name
        # description: a field that was sent (even empty) is applied, so the
        # builder can clear it; one that was not sent leaves it untouched.
        if "description" in payload.model_fields_set:
            rule.description = payload.description or None
        if payload.priority is not None:
            rule.priority = payload.priority
        if payload.cooldown_seconds is not None:
            rule.cooldown_seconds = payload.cooldown_seconds

        rule.updated_by = user_id
        await self.session.commit()
        await self.session.refresh(rule)
        await invalidate_cache()
        changes = {
            key: [old, getattr(rule, key)] for key, old in before.items() if getattr(rule, key) != old
        }
        graph_changed = rule.version != old_version
        if graph_changed:
            changes["graph"] = {"nodes_edges": [old_graph_size, _graph_size(rule.graph)]}
        audit.log(
            "rule.update",
            "rule",
            rule.id,
            {"changes": changes, "version": [old_version, rule.version], "graph_changed": graph_changed},
        )
        return rule

    async def set_enabled(
        self,
        rule_id: uuid.UUID,
        enabled: bool,
        user_id: Optional[uuid.UUID],
    ) -> Optional[Rule]:
        rule = await self.get_rule(rule_id)
        if rule is None:
            return None

        if enabled:
            validation = validate_graph(RuleGraph.model_validate(rule.graph))
            if not validation.valid:
                raise RuleValidationError(validation)

        rule.enabled = enabled
        rule.updated_by = user_id
        await self.session.commit()
        await self.session.refresh(rule)
        await invalidate_cache()
        audit.log("rule.enable" if enabled else "rule.disable", "rule", rule.id, {"enabled": enabled})
        return rule

    async def delete_rule(self, rule_id: uuid.UUID) -> bool:
        rule = await self.get_rule(rule_id)
        if rule is None:
            return False
        summary = {"name": rule.name, "trigger_event": rule.trigger_event, "version": rule.version}
        await self.session.delete(rule)
        await self.session.commit()
        await invalidate_cache()
        audit.log("rule.delete", "rule", rule_id, summary)
        return True

    # ── Versions ────────────────────────────────────────────────────────────

    async def list_versions(self, rule_id: uuid.UUID) -> list[RuleVersion]:
        result = await self.session.execute(
            select(RuleVersion).where(RuleVersion.rule_id == rule_id).order_by(RuleVersion.version.desc())
        )
        return list(result.scalars().all())

    async def restore_version(
        self,
        rule_id: uuid.UUID,
        version: int,
        user_id: Optional[uuid.UUID],
    ) -> Optional[Rule]:
        rule = await self.get_rule(rule_id)
        if rule is None:
            return None

        result = await self.session.execute(
            select(RuleVersion).where(RuleVersion.rule_id == rule_id, RuleVersion.version == version)
        )
        snapshot = result.scalar_one_or_none()
        if snapshot is None:
            return None

        # An enabled rule is live: never swap in a graph that would not pass the
        # same validation Save / enable apply. Check BEFORE touching anything so a
        # rejection leaves the live rule (graph, version, history) unchanged.
        # A disabled rule is a draft, and drafts may hold invalid graphs.
        try:
            validation = validate_graph(RuleGraph.model_validate(snapshot.graph))
        except Exception:
            validation = GraphValidationResult(
                valid=False,
                errors=[NodeValidationError(message="Version could not be read as a rule graph")],
            )
        if rule.enabled and not validation.valid:
            raise RuleValidationError(validation)

        self.session.add(
            RuleVersion(rule_id=rule.id, version=rule.version, graph=rule.graph, changed_by=user_id)
        )
        rule.graph = snapshot.graph
        rule.trigger_event = validation.trigger_event or rule.trigger_event
        old_version = rule.version
        rule.version += 1
        rule.updated_by = user_id
        await self.session.commit()
        await self.session.refresh(rule)
        await invalidate_cache()
        audit.log(
            "rule.restore", "rule", rule.id, {"restored_version": version, "version": [old_version, rule.version]}
        )
        return rule

    # ── Execution logs ─────────────────────────────────────────────────────

    async def list_logs(
        self,
        rule_id: uuid.UUID,
        limit: int = 100,
        offset: int = 0,
        matched: Optional[bool] = None,
        has_error: Optional[bool] = None,
        start: Optional[datetime] = None,
        end: Optional[datetime] = None,
    ) -> tuple[list[RuleExecutionLog], int]:
        stmt = select(RuleExecutionLog).where(RuleExecutionLog.rule_id == rule_id)
        if matched is not None:
            stmt = stmt.where(RuleExecutionLog.matched == matched)
        if has_error is not None:
            stmt = stmt.where(RuleExecutionLog.error.is_not(None) if has_error else RuleExecutionLog.error.is_(None))
        if start is not None:
            stmt = stmt.where(RuleExecutionLog.executed_at >= start)
        if end is not None:
            stmt = stmt.where(RuleExecutionLog.executed_at <= end)

        total = (
            await self.session.execute(select(func.count()).select_from(stmt.subquery()))
        ).scalar_one()

        page_stmt = stmt.order_by(RuleExecutionLog.executed_at.desc()).limit(limit).offset(offset)
        rows = (await self.session.execute(page_stmt)).scalars().all()
        return list(rows), total

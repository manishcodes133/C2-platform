"""Graph walker — executes (or dry-runs) a validated rule graph against a context.

Guards (CLAUDE.md section 6): ``MAX_NODES_PER_RUN`` node visits per walk,
runtime cycle detection (belt-and-braces on top of save-time validation),
and a per-rule timeout enforced in ``evaluate_rule``. Every action handler
invocation is wrapped so one throwing action never aborts the walk — the
error lands on that action's ``NodeExecutionResult`` instead. Similarly,
``evaluate_rules_for_event`` wraps each rule's evaluation so one broken rule
(bad graph, context failure, timeout) never blocks the rest of the batch.
"""

from __future__ import annotations

import asyncio
import logging
import time
from typing import Any, Awaitable, Callable

from ..actions.registry import run_action
from ..schemas.graph import RuleGraph
from ..schemas.test import ActionRunResult, NodeExecutionResult, RuleRunResult, WalkResult
from .context import build_context, required_context_sections
from .evaluator import evaluate_condition, get_field, resolve_dynamic_value
from .events import Event
from .templating import render_template

logger = logging.getLogger(__name__)

MAX_NODES_PER_RUN = 50
RULE_EVAL_TIMEOUT_SECONDS = 5.0

ActionExecutor = Callable[[str, dict[str, Any], dict[str, Any]], Awaitable[Any]]


async def walk_graph(graph: RuleGraph, context: dict[str, Any], execute_action: ActionExecutor) -> WalkResult:
    nodes_by_id = {n.id: n for n in graph.nodes}
    adjacency: dict[str, list] = {}
    for edge in graph.edges:
        adjacency.setdefault(edge.source, []).append(edge)

    triggers = [n for n in graph.nodes if n.type == "trigger"]
    if len(triggers) != 1:
        return WalkResult(
            matched=False,
            path_taken=[],
            node_results=[],
            actions_run=[],
            error="Graph must contain exactly one trigger node",
        )

    path_taken: list[str] = []
    edges_taken: list[str] = []
    node_results: list[NodeExecutionResult] = []
    actions_run: list[ActionRunResult] = []
    visited: set[str] = set()
    # (incoming_edge_id, node_id) — the edge id is recorded once the node it
    # leads to actually gets visited, so edges_taken only ever contains
    # edges that were really followed, not every candidate edge considered.
    queue: list[tuple[Any, str]] = [(None, triggers[0].id)]
    truncated = False

    while queue:
        incoming_edge_id, node_id = queue.pop(0)
        node = nodes_by_id.get(node_id)

        if node_id in visited:
            node_results.append(
                NodeExecutionResult(
                    node_id=node_id,
                    node_type=node.type if node else "unknown",
                    error="cycle detected — node already visited in this run, stopped following it",
                )
            )
            continue

        if len(visited) >= MAX_NODES_PER_RUN:
            truncated = True
            break

        if node is None:
            continue

        visited.add(node.id)
        path_taken.append(node.id)
        if incoming_edge_id is not None:
            edges_taken.append(incoming_edge_id)
        next_edges: list[Any] = []

        if node.type == "trigger":
            node_results.append(NodeExecutionResult(node_id=node.id, node_type="trigger"))
            next_edges = adjacency.get(node.id, [])

        elif node.type == "condition":
            field = getattr(node.data, "field", None)
            op = getattr(node.data, "op", None)
            value_spec = getattr(node.data, "value", None)
            result, err = evaluate_condition(context, field, op, value_spec)
            found, field_value = get_field(context, field or "")
            resolved_value = None if op == "exists" else resolve_dynamic_value(value_spec, context)
            reason = err or _describe_condition(field, op, field_value, resolved_value, found, result)
            node_results.append(
                NodeExecutionResult(
                    node_id=node.id,
                    node_type="condition",
                    result=result,
                    error=err,
                    reason=reason,
                    field_value=field_value if found else None,
                    resolved_value=resolved_value,
                )
            )
            wanted = "true" if result else "false"
            next_edges = [e for e in adjacency.get(node.id, []) if e.sourceHandle == wanted]

        elif node.type == "action":
            action_type = getattr(node.data, "type", None) or ""
            raw_params = {k: v for k, v in node.data.model_dump().items() if k != "type"}
            rendered_params = {
                key: (render_template(val, context) if isinstance(val, str) else val)
                for key, val in raw_params.items()
            }
            try:
                action_result = await execute_action(action_type, rendered_params, context)
                node_results.append(NodeExecutionResult(node_id=node.id, node_type="action", result=action_result))
                actions_run.append(
                    ActionRunResult(node_id=node.id, type=action_type, params=rendered_params, result=action_result)
                )
            except Exception as exc:
                logger.warning("rule_engine.walker.action_failed node=%s type=%s error=%s", node.id, action_type, exc)
                node_results.append(NodeExecutionResult(node_id=node.id, node_type="action", error=str(exc)))
            next_edges = adjacency.get(node.id, [])

        else:
            # logic / delay nodes ship in Phase 6 — record and stop this branch.
            node_results.append(
                NodeExecutionResult(
                    node_id=node.id,
                    node_type=node.type,
                    error=f"'{node.type}' nodes are not evaluated until Phase 6",
                )
            )
            next_edges = []

        queue.extend((e.id, e.target) for e in next_edges)

    matched = any(r.node_type == "action" for r in node_results)
    error = f"max node guard ({MAX_NODES_PER_RUN}) exceeded; walk truncated" if truncated else None
    return WalkResult(
        matched=matched,
        path_taken=path_taken,
        edges_taken=edges_taken,
        node_results=node_results,
        actions_run=actions_run,
        error=error,
    )


def _describe_condition(
    field: Any,
    op: Any,
    field_value: Any,
    resolved_value: Any,
    found: bool,
    result: bool,
) -> str:
    if op == "exists":
        return f"{field} {'exists' if found else 'does not exist'} -> {result}"
    if not found:
        return f"field '{field}' not found in context -> {result}"
    return f"{field} ({field_value!r}) {op} {resolved_value!r} -> {result}"


async def evaluate_rule(db: Any, rule: Any, event: Event, dry_run: bool = False) -> RuleRunResult:
    """Evaluate one rule against one event. Never raises — every failure mode
    (bad graph, context build error, timeout, internal exception) is reported
    on the returned ``RuleRunResult.error`` instead.
    """
    rule_version = getattr(rule, "version", 1) or 1
    started = time.monotonic()

    def _error(message: str) -> RuleRunResult:
        return RuleRunResult(
            rule_id=str(rule.id),
            rule_version=rule_version,
            matched=False,
            path_taken=[],
            node_results=[],
            actions_run=[],
            error=message,
            duration_ms=int((time.monotonic() - started) * 1000),
        )

    try:
        graph = RuleGraph.model_validate(rule.graph)
    except Exception as exc:
        return _error(f"invalid graph: {exc}")

    try:
        needed = required_context_sections(rule.graph)
        context = await build_context(db, event, needed)
    except Exception as exc:
        return _error(f"context build failed: {exc}")

    # Available to action handlers for tagging (e.g. create_alert's
    # origin_rule_id/depth — see CLAUDE.md Phase 3 step 7). Not reachable by
    # user-authored field/template refs: engine.fields.ALLOWED_FIELD_PREFIXES
    # has no "_"-prefixed entry, so save-time validation rejects any attempt
    # to read it from a condition or template.
    context["_rule_id"] = str(rule.id)
    context["_rule_version"] = rule_version

    if dry_run:

        async def execute(action_type: str, params: dict[str, Any], ctx: dict[str, Any]) -> Any:
            return {"would_run": True, "type": action_type}

    else:

        async def execute(action_type: str, params: dict[str, Any], ctx: dict[str, Any]) -> Any:
            return await run_action(action_type, params, ctx, db)

    try:
        result = await asyncio.wait_for(walk_graph(graph, context, execute), timeout=RULE_EVAL_TIMEOUT_SECONDS)
    except asyncio.TimeoutError:
        return _error("rule evaluation timed out")
    except Exception as exc:
        return _error(str(exc))

    duration_ms = int((time.monotonic() - started) * 1000)
    return RuleRunResult(rule_id=str(rule.id), rule_version=rule_version, duration_ms=duration_ms, **result.model_dump(exclude={"duration_ms"}))


async def evaluate_rules_for_event(db: Any, event: Event, rules: list) -> list[RuleRunResult]:
    """Evaluate every rule against one event, isolating failures per rule.

    ``evaluate_rule`` already catches internally; the try/except here is a
    last-resort guarantee that one rule's unexpected failure can never stop
    the rest of the batch from evaluating.
    """
    results: list[RuleRunResult] = []
    for rule in rules:
        try:
            results.append(await evaluate_rule(db, rule, event))
        except Exception as exc:
            results.append(
                RuleRunResult(
                    rule_id=str(rule.id),
                    rule_version=getattr(rule, "version", 1) or 1,
                    matched=False,
                    path_taken=[],
                    node_results=[],
                    actions_run=[],
                    error=str(exc),
                )
            )
    return results

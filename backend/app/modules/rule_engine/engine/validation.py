"""Server-side, authoritative graph validation.

Checked here: exactly one trigger with a known
event type; no cycles; no orphan (unreachable) nodes; every condition has a
field + whitelisted operator + value, and 'true'/'false' outgoing handles;
every action type exists with its required params present; every field
reference is within the allowlist; size limits are respected. Errors are
returned keyed by node id so the UI can highlight the offending node.
"""

from __future__ import annotations

import json
from typing import Any

from .fields import (
    ACTION_TYPES,
    ACTION_TYPE_NAMES,
    EVENT_TYPES,
    LIVE_EVENT_TYPES,
    OPERATORS,
    SOP_CODES,
    VMS_COUNTER_SCOPES,
    VMS_EVENT_TYPES,
    _VMS_COUNTER_FIELD_RE,
    _VMS_COUNTER_NO_TYPE_RE,
    is_field_path_allowed,
)
from ..schemas.graph import GraphValidationResult, NodeValidationError, RuleGraph

MAX_NODES = 100
MAX_EDGES = 200
MAX_STRING_LEN = 2000
MAX_GRAPH_CHARS = 500_000

_ACTION_REQUIRED_PARAMS: dict[str, tuple[str, ...]] = {t: params for t, _, params in ACTION_TYPES}


def validate_graph(graph: RuleGraph) -> GraphValidationResult:
    errors: list[NodeValidationError] = []

    if len(json.dumps(graph.model_dump(mode="json"))) > MAX_GRAPH_CHARS:
        errors.append(NodeValidationError(message="Graph payload exceeds maximum allowed size"))
        return GraphValidationResult(valid=False, errors=errors)

    if len(graph.nodes) > MAX_NODES:
        errors.append(NodeValidationError(message=f"Graph exceeds max node count ({MAX_NODES})"))
    if len(graph.edges) > MAX_EDGES:
        errors.append(NodeValidationError(message=f"Graph exceeds max edge count ({MAX_EDGES})"))

    nodes_by_id: dict[str, Any] = {}
    for node in graph.nodes:
        if node.id in nodes_by_id:
            errors.append(NodeValidationError(node_id=node.id, message="Duplicate node ID"))
        nodes_by_id[node.id] = node

    triggers = [n for n in graph.nodes if n.type == "trigger"]
    trigger_event: str | None = None
    if len(triggers) != 1:
        errors.append(
            NodeValidationError(message=f"Graph must contain exactly one trigger node (found {len(triggers)})")
        )
    else:
        trigger = triggers[0]
        event = getattr(trigger.data, "event", None)
        if not event:
            errors.append(NodeValidationError(node_id=trigger.id, message="Trigger node is missing 'event'"))
        elif event not in EVENT_TYPES:
            errors.append(NodeValidationError(node_id=trigger.id, message=f"Unknown event type: {event}"))
        else:
            trigger_event = event
            if event not in LIVE_EVENT_TYPES:
                errors.append(
                    NodeValidationError(
                        node_id=trigger.id,
                        message=(
                            f"Event '{event}' is not active yet: nothing in the platform fires it, "
                            "so a rule using it would never run. Pick an event that is not marked 'not active yet'."
                        ),
                    )
                )

    adjacency: dict[str, list] = {}
    in_edges: dict[str, list] = {}
    seen_edge_ids: set[str] = set()
    for edge in graph.edges:
        if edge.id in seen_edge_ids:
            errors.append(NodeValidationError(message=f"Duplicate edge ID: {edge.id}"))
        seen_edge_ids.add(edge.id)

        source_ok = edge.source in nodes_by_id
        target_ok = edge.target in nodes_by_id
        if not source_ok:
            errors.append(NodeValidationError(message=f"Edge {edge.id} references unknown source node '{edge.source}'"))
        if not target_ok:
            errors.append(NodeValidationError(message=f"Edge {edge.id} references unknown target node '{edge.target}'"))
        if source_ok and target_ok:
            adjacency.setdefault(edge.source, []).append(edge)
            in_edges.setdefault(edge.target, []).append(edge)

    reachable: set[str] = set()
    cyclic = False
    if triggers:
        visited: set[str] = set()
        path_stack: set[str] = set()

        def dfs(node_id: str) -> None:
            nonlocal cyclic
            if node_id in path_stack:
                cyclic = True
                return
            if node_id in visited:
                return
            visited.add(node_id)
            path_stack.add(node_id)
            reachable.add(node_id)
            for edge in adjacency.get(node_id, []):
                dfs(edge.target)
            path_stack.discard(node_id)

        dfs(triggers[0].id)
        if cyclic:
            errors.append(NodeValidationError(message="Graph contains a cycle"))

    for node in graph.nodes:
        if node.type != "trigger" and node.id not in reachable:
            errors.append(NodeValidationError(node_id=node.id, message="Node is not reachable from the trigger"))

    for node in graph.nodes:
        data = node.data
        if node.type == "condition":
            field = getattr(data, "field", None)
            op = getattr(data, "op", None)
            value = getattr(data, "value", None)

            if not field:
                errors.append(NodeValidationError(node_id=node.id, message="Condition is missing 'field'"))
            elif not is_field_path_allowed(field):
                errors.append(NodeValidationError(node_id=node.id, message=f"Field '{field}' is not in the allowed list"))

            if op not in OPERATORS:
                errors.append(NodeValidationError(node_id=node.id, message=f"Unknown or missing operator: {op}"))

            if value is None:
                errors.append(NodeValidationError(node_id=node.id, message="Condition is missing 'value'"))
            else:
                _validate_dynamic_value(node.id, value, errors)

            out_handles = {e.sourceHandle for e in adjacency.get(node.id, [])}
            if adjacency.get(node.id) and not out_handles & {"true", "false"}:
                errors.append(
                    NodeValidationError(node_id=node.id, message="Condition outgoing edges must use 'true'/'false' handles")
                )

        elif node.type == "logic":
            op = getattr(data, "op", None)
            if op not in ("and", "or", "not"):
                errors.append(NodeValidationError(node_id=node.id, message=f"Unknown or missing logic operator: {op}"))
            _validate_logic_node(node, op, in_edges.get(node.id, []), adjacency.get(node.id, []), nodes_by_id, reachable, errors)

        elif node.type == "delay":
            seconds = getattr(data, "seconds", None)
            if not isinstance(seconds, (int, float)) or seconds < 0:
                errors.append(NodeValidationError(node_id=node.id, message="Delay node requires a non-negative 'seconds'"))

        elif node.type == "action":
            action_type = getattr(data, "type", None)
            if not action_type:
                errors.append(NodeValidationError(node_id=node.id, message="Action is missing 'type'"))
            elif action_type not in ACTION_TYPE_NAMES:
                errors.append(NodeValidationError(node_id=node.id, message=f"Unknown action type: {action_type}"))
            else:
                for param in _ACTION_REQUIRED_PARAMS.get(action_type, ()):
                    if not getattr(data, param, None):
                        errors.append(
                            NodeValidationError(
                                node_id=node.id,
                                message=f"Action '{action_type}' is missing required param '{param}'",
                            )
                        )
                if action_type == "attach_sop":
                    sop_code = getattr(data, "sop_code", None)
                    if sop_code and sop_code not in SOP_CODES:
                        errors.append(
                            NodeValidationError(
                                node_id=node.id,
                                message=(
                                    f"Unknown SOP '{sop_code}'. Available SOPs: "
                                    + ", ".join(sorted(SOP_CODES))
                                ),
                            )
                        )

    _check_attach_sop_has_alert(graph, triggers, adjacency, errors)
    _check_camera_counters(graph, errors)

    for node in graph.nodes:
        _check_string_lengths(node.id, node.data.model_dump(), errors)

    return GraphValidationResult(valid=len(errors) == 0, errors=errors, trigger_event=trigger_event)


def _check_camera_counters(graph: RuleGraph, errors: list[NodeValidationError]) -> None:
    """A camera counter is ``stats.vms_event_<EVENT_TYPE>_<device|global>_<window>``.
    Reject, with a message that says what is available: a counter with no event
    type, an unknown event type, and the building scope (a camera has none)."""
    available = ", ".join(VMS_EVENT_TYPES)
    for node in graph.nodes:
        blob = json.dumps(node.data.model_dump(mode="json"))
        for scope, window in _VMS_COUNTER_NO_TYPE_RE.findall(blob):
            errors.append(
                NodeValidationError(
                    node_id=node.id,
                    message=(
                        f"Camera counter 'stats.vms_event_{scope}_{window}' needs an event type, e.g. "
                        f"stats.vms_event_ANPR_DETECTED_{scope}_{window}. Available: {available}"
                    ),
                )
            )
        for vms_type, scope, window in _VMS_COUNTER_FIELD_RE.findall(blob):
            name = f"stats.vms_event_{vms_type}_{scope}_{window}"
            if vms_type not in VMS_EVENT_TYPES:
                errors.append(
                    NodeValidationError(
                        node_id=node.id,
                        message=f"Unknown camera event type '{vms_type}' in counter '{name}'. Available: {available}",
                    )
                )
            elif scope not in VMS_COUNTER_SCOPES:
                errors.append(
                    NodeValidationError(
                        node_id=node.id,
                        message=f"Camera counter '{name}' is not available: a camera has no {scope}. Use device (the camera) or global.",
                    )
                )


def _check_attach_sop_has_alert(graph: RuleGraph, triggers: list, adjacency: dict, errors: list) -> None:
    """Every path from the trigger to an attach_sop node must pass a create_alert
    first (the SOP is launched on that alert; at run time it fails without one).
    Walks from the trigger without ever passing through a create_alert node, so
    any attach_sop still reached has a path with no alert before it."""
    if len(triggers) != 1:
        return
    by_id = {n.id: n for n in graph.nodes}
    seen: set[str] = set()
    stack = [triggers[0].id]
    while stack:
        node_id = stack.pop()
        if node_id in seen:
            continue
        seen.add(node_id)
        node = by_id.get(node_id)
        if node is None:
            continue
        if node.type == "action":
            kind = getattr(node.data, "type", None)
            if kind == "create_alert":
                continue
            if kind == "attach_sop":
                errors.append(
                    NodeValidationError(
                        node_id=node.id,
                        message=(
                            "Attach SOP needs a Create Alert before it on every path from the trigger "
                            "(it launches the SOP on the alert that Create Alert makes)"
                        ),
                    )
                )
        for edge in adjacency.get(node_id, []):
            stack.append(edge.target)


def _validate_logic_node(
    node: Any,
    op: Any,
    incoming: list,
    outgoing: list,
    nodes_by_id: dict[str, Any],
    reachable: set[str],
    errors: list[NodeValidationError],
) -> None:
    """AND/OR need >=2 inputs, NOT exactly 1; inputs must come from condition or
    logic nodes (via 'true'/'false') that are reachable from the trigger, so the
    node's inputs can always resolve; outputs must use 'true'/'false' handles."""
    if op in ("and", "or") and len(incoming) < 2:
        errors.append(
            NodeValidationError(node_id=node.id, message=f"{op.upper()} needs at least 2 inputs (found {len(incoming)})")
        )
    elif op == "not" and len(incoming) != 1:
        errors.append(NodeValidationError(node_id=node.id, message=f"NOT needs exactly 1 input (found {len(incoming)})"))

    for edge in incoming:
        source = nodes_by_id.get(edge.source)
        if source is None:
            continue
        if source.type not in ("condition", "logic"):
            errors.append(
                NodeValidationError(
                    node_id=node.id,
                    message=f"Logic inputs must come from condition or logic nodes (got a {source.type} node '{edge.source}')",
                )
            )
        elif edge.sourceHandle not in ("true", "false"):
            errors.append(
                NodeValidationError(
                    node_id=node.id,
                    message=f"Input from '{edge.source}' must use its 'true' or 'false' handle",
                )
            )
        if edge.source not in reachable:
            errors.append(
                NodeValidationError(
                    node_id=node.id, message=f"Input from '{edge.source}' can never resolve (not reachable from the trigger)"
                )
            )

    if not outgoing:
        errors.append(NodeValidationError(node_id=node.id, message="Logic node has no outgoing connection (true/false handles unused)"))
    elif any(e.sourceHandle not in ("true", "false") for e in outgoing):
        errors.append(NodeValidationError(node_id=node.id, message="Logic outgoing edges must use 'true'/'false' handles"))


def _validate_dynamic_value(node_id: str, value: Any, errors: list[NodeValidationError]) -> None:
    if not isinstance(value, dict):
        errors.append(NodeValidationError(node_id=node_id, message="'value' must be an object with a 'mode'"))
        return

    mode = value.get("mode")
    if mode == "literal":
        return
    if mode == "field":
        ref = value.get("ref")
        if not ref or not is_field_path_allowed(ref):
            errors.append(NodeValidationError(node_id=node_id, message=f"Field reference '{ref}' is not in the allowed list"))
        return
    if mode == "template":
        if not isinstance(value.get("value"), str):
            errors.append(NodeValidationError(node_id=node_id, message="Template value must be a string"))
        return
    errors.append(NodeValidationError(node_id=node_id, message=f"Unknown value mode: {mode}"))


def _check_string_lengths(node_id: str, obj: Any, errors: list[NodeValidationError]) -> None:
    if isinstance(obj, str):
        if len(obj) > MAX_STRING_LEN:
            errors.append(NodeValidationError(node_id=node_id, message="A field exceeds the maximum allowed string length"))
    elif isinstance(obj, dict):
        for v in obj.values():
            _check_string_lengths(node_id, v, errors)
    elif isinstance(obj, list):
        for v in obj:
            _check_string_lengths(node_id, v, errors)

"""Result types for the graph walker, and the request/response schemas for
``POST /api/rules/{id}/test``.
"""

from __future__ import annotations

from typing import Any, Optional

from pydantic import BaseModel, Field

from ..engine.events import Event
from .graph import RuleGraph


class NodeExecutionResult(BaseModel):
    node_id: str
    node_type: str
    visited: bool = True
    result: Any = None
    error: Optional[str] = None
    # Condition nodes only — a human-readable summary of the comparison
    # ("payload.reason ('unknown_face') eq 'unknown_face' -> True"), plus
    # the raw values behind it, for the test panel's results drawer.
    reason: Optional[str] = None
    field_value: Any = None
    resolved_value: Any = None


class ActionRunResult(BaseModel):
    node_id: str
    type: str
    params: dict[str, Any] = Field(default_factory=dict)
    result: Any = None


class WalkResult(BaseModel):
    """Outcome of one ``walk_graph`` call."""

    matched: bool
    path_taken: list[str] = Field(default_factory=list)
    # Edge ids actually traversed to reach each visited node, in order —
    # e.g. the true/false edge a condition's outcome selected. Drives the
    # test panel's edge highlighting.
    edges_taken: list[str] = Field(default_factory=list)
    node_results: list[NodeExecutionResult] = Field(default_factory=list)
    actions_run: list[ActionRunResult] = Field(default_factory=list)
    error: Optional[str] = None
    duration_ms: Optional[int] = None


class RuleRunResult(WalkResult):
    """A WalkResult tagged with the rule it belongs to — used when evaluating
    many rules for one event (see ``engine.walker.evaluate_rules_for_event``).
    """

    rule_id: str
    rule_version: int = 1


class RuleTestRequest(BaseModel):
    event: Event
    # Optional: test this graph instead of the saved one, so the builder's
    # Test panel can dry-run unsaved canvas edits without forcing a Save
    # first. Falls back to the persisted rule.graph when omitted.
    graph: Optional[RuleGraph] = None


class RuleTestResponse(BaseModel):
    matched: bool
    path_taken: list[str]
    edges_taken: list[str]
    node_results: list[NodeExecutionResult]
    actions_would_run: list[ActionRunResult]
    error: Optional[str] = None

"""Pydantic models for the React Flow graph stored in ``Rule.graph``.

These mirror the JSON shape the frontend builder saves verbatim (see
CLAUDE.md section 5) — the engine and validator work directly off this
shape, there is no separate compiled representation.
"""

from __future__ import annotations

from typing import Any, Literal, Optional, Union

from pydantic import BaseModel, ConfigDict, Field

NodeType = Literal["trigger", "condition", "logic", "delay", "action"]

# Whitelisted comparison operators — the evaluator (Phase 2) must never
# accept an operator outside this set.
Operator = Literal[
    "eq", "ne", "gt", "gte", "lt", "lte",
    "in", "not_in", "contains", "starts_with", "ends_with",
    "exists", "between",
]


class LiteralValue(BaseModel):
    mode: Literal["literal"] = "literal"
    value: Any = None


class FieldValue(BaseModel):
    mode: Literal["field"] = "field"
    ref: str = Field(description="Dotted path into the evaluation context, e.g. 'device.max_temp'")


class TemplateValue(BaseModel):
    mode: Literal["template"] = "template"
    value: str = Field(description="Sandboxed Jinja2 template, e.g. '{{ building.name }}'")


DynamicValue = Union[LiteralValue, FieldValue, TemplateValue]


class NodeData(BaseModel):
    """Free-form per-node payload; shape depends on ``Node.type``.

    Kept loose here (validated separately by ``engine.validation``) so the
    schema doesn't need a change every time a new action type ships.
    """

    model_config = ConfigDict(extra="allow")


class Position(BaseModel):
    x: float
    y: float


class Node(BaseModel):
    id: str
    type: NodeType
    position: Position
    data: NodeData = Field(default_factory=NodeData)


class Edge(BaseModel):
    id: str
    source: str
    target: str
    sourceHandle: Optional[str] = None
    targetHandle: Optional[str] = None


class RuleGraph(BaseModel):
    nodes: list[Node] = Field(default_factory=list)
    edges: list[Edge] = Field(default_factory=list)


class NodeValidationError(BaseModel):
    node_id: Optional[str] = None
    message: str


class GraphValidationResult(BaseModel):
    valid: bool
    errors: list[NodeValidationError] = Field(default_factory=list)
    trigger_event: Optional[str] = None

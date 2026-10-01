import type { Edge, Node } from "@xyflow/react";
import type {
  ActionNodeData,
  ConditionNodeData,
  DelayNodeData,
  LogicNodeData,
  RuleEdge,
  RuleGraph,
  RuleNode,
  RuleNodeData,
  TriggerNodeData,
} from "../../../types/ruleEngine";

/**
 * Converts between the backend's RuleGraph wire format and @xyflow/react's
 * own Node<T>/Edge shapes used by the canvas.
 *
 * `_validationError` is a transient, canvas-only annotation (Validate button
 * results) injected into a node's `data` purely so the custom node
 * components can render a red border/tooltip. It is never part of
 * RuleNodeData and is always excluded by flowToGraph's per-type field list
 * before anything is sent back to the API — see item 6 in the Phase 4 spec.
 */
export type TestHighlight = "visited" | "dimmed";

export interface FlowMeta {
  _validationError?: string;
  // Test panel result overlay (Phase 5) — never persisted, same treatment
  // as _validationError below.
  _testHighlight?: TestHighlight;
  _testReason?: string;
}

export type FlowNodeData = RuleNodeData & FlowMeta;
export type FlowNode = Node<FlowNodeData>;
export type FlowEdge = Edge;

export function graphToFlow(graph: RuleGraph): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const nodes: FlowNode[] = graph.nodes.map((n) => ({
    id: n.id,
    type: n.type,
    position: { x: n.position.x, y: n.position.y },
    data: n.data,
  }));

  const edges: FlowEdge[] = graph.edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle ?? undefined,
    targetHandle: e.targetHandle ?? undefined,
  }));

  return { nodes, edges };
}

export function flowToGraph(nodes: FlowNode[], edges: FlowEdge[]): RuleGraph {
  const ruleNodes: RuleNode[] = nodes.map(toRuleNode);
  const ruleEdges: RuleEdge[] = edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle ?? null,
    targetHandle: e.targetHandle ?? null,
  }));

  return { nodes: ruleNodes, edges: ruleEdges };
}

/**
 * Reconstructs a clean RuleNode from a FlowNode, deliberately NOT spreading
 * `...data` — only the fields each node type actually has get copied, which
 * is what keeps `_validationError` (and anything else the canvas might
 * annotate a node with later) from ever reaching the saved payload.
 */
function toRuleNode(n: FlowNode): RuleNode {
  const position = { x: n.position.x, y: n.position.y };

  switch (n.type) {
    case "trigger": {
      const data = n.data as TriggerNodeData;
      return { id: n.id, type: "trigger", position, data: { event: data.event } };
    }
    case "condition": {
      const data = n.data as ConditionNodeData;
      return { id: n.id, type: "condition", position, data: { field: data.field, op: data.op, value: data.value } };
    }
    case "logic": {
      const data = n.data as LogicNodeData;
      return { id: n.id, type: "logic", position, data: { op: data.op } };
    }
    case "delay": {
      const data = n.data as DelayNodeData;
      return { id: n.id, type: "delay", position, data: { seconds: data.seconds } };
    }
    case "action":
    default: {
      const data = n.data as ActionNodeData;
      // Action data shape varies by data.type (create_alert/notify/attach_sop/
      // unknown-forward-compat) — copy every own field except the transient
      // meta rather than hand-listing each action type's params here, so a
      // new action type's params round-trip without this file changing too.
      const { _validationError, _testHighlight, _testReason, ...clean } = data as ActionNodeData & FlowMeta;
      void _validationError;
      void _testHighlight;
      void _testReason;
      return { id: n.id, type: "action", position, data: clean as ActionNodeData };
    }
  }
}

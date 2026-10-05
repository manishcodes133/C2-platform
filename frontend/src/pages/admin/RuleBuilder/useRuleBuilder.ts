import { addEdge, useEdgesState, useNodesState, type Connection, type Edge, type NodeChange } from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createRule,
  getRule,
  getRuleSchema,
  setRuleEnabled,
  testRule as testRuleApi,
  updateRule,
  validateRuleGraph,
} from "../../../api/ruleEngine";
import type {
  GraphValidationResult,
  NodeValidationError,
  RuleNodeType,
  RuleRead,
  RuleSchemaResponse,
  RuleTestRequest,
  RuleTestResponse,
  TriggerNodeData,
} from "../../../types/ruleEngine";
import { flowToGraph, graphToFlow, type FlowEdge, type FlowNode, type FlowNodeData } from "./graphConvert";
import { defaultActionData, defaultConditionData, defaultDelayData, defaultLogicData, defaultTriggerData } from "./nodeDefaults";

export interface RuleMeta {
  name: string;
  description: string;
  priority: number;
  cooldownSeconds: number;
  enabled: boolean;
}

const EMPTY_META: RuleMeta = { name: "", description: "", priority: 100, cooldownSeconds: 0, enabled: false };

function extractErrorMessage(err: unknown, fallback: string): string {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (detail && typeof detail === "object" && "message" in detail) {
    const m = (detail as { message?: unknown }).message;
    if (typeof m === "string") return m;
  }
  return (err as { message?: string })?.message || fallback;
}

function extractValidationErrors(err: unknown): NodeValidationError[] | null {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  if (detail && typeof detail === "object" && "errors" in detail) {
    const errors = (detail as { errors?: unknown }).errors;
    if (Array.isArray(errors)) return errors as NodeValidationError[];
  }
  return null;
}

let nodeIdCounter = 0;
function nextNodeId(prefix: string): string {
  nodeIdCounter += 1;
  return `${prefix}-${Date.now()}-${nodeIdCounter}`;
}

export function useRuleBuilder(ruleId: string | undefined) {
  const [nodes, setNodes, onNodesChangeRaw] = useNodesState<FlowNode>([]);
  const [edges, setEdges, onEdgesChangeRaw] = useEdgesState<FlowEdge>([]);
  const [meta, setMeta] = useState<RuleMeta>(EMPTY_META);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [validating, setValidating] = useState(false);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [ruleVersion, setRuleVersion] = useState<number | null>(null);

  const [schema, setSchema] = useState<RuleSchemaResponse | null>(null);
  const [schemaLoading, setSchemaLoading] = useState(true);

  const [testResult, setTestResult] = useState<RuleTestResponse | null>(null);
  const [testing, setTesting] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  const savedSnapshotRef = useRef<string>("");
  const currentRuleIdRef = useRef<string | undefined>(ruleId);
  const testResultSnapshotRef = useRef<string | null>(null);

  const triggerNode = useMemo(() => nodes.find((n) => n.type === "trigger"), [nodes]);
  const triggerEvent = (triggerNode?.data as TriggerNodeData | undefined)?.event || "";

  // ── Load rule (or start a blank one) ────────────────────────────────────

  useEffect(() => {
    let cancelled = false;
    currentRuleIdRef.current = ruleId;

    async function load() {
      setLoading(true);
      setLoadError(null);
      if (!ruleId) {
        setNodes([]);
        setEdges([]);
        setMeta(EMPTY_META);
        setRuleVersion(null);
        savedSnapshotRef.current = snapshotOf([], [], EMPTY_META);
        setLoading(false);
        return;
      }
      try {
        const res = await getRule(ruleId);
        if (cancelled) return;
        const rule: RuleRead = res.data;
        const { nodes: flowNodes, edges: flowEdges } = graphToFlow(rule.graph);
        const nextMeta: RuleMeta = {
          name: rule.name,
          description: rule.description ?? "",
          priority: rule.priority,
          cooldownSeconds: rule.cooldown_seconds,
          enabled: rule.enabled,
        };
        setNodes(flowNodes);
        setEdges(flowEdges);
        setMeta(nextMeta);
        setRuleVersion(rule.version);
        setValidationErrors({});
        savedSnapshotRef.current = snapshotOf(flowNodes, flowEdges, nextMeta);
      } catch (err) {
        if (!cancelled) setLoadError(extractErrorMessage(err, "Failed to load rule."));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ruleId, reloadToken]);

  const reloadRule = useCallback(() => setReloadToken((t) => t + 1), []);

  // ── Schema (refetched when the trigger event changes, since fields depend on it) ─

  useEffect(() => {
    let cancelled = false;
    setSchemaLoading(true);
    getRuleSchema(triggerEvent || undefined)
      .then((res) => {
        if (!cancelled) setSchema(res.data);
      })
      .catch(() => {
        if (!cancelled) setSchema(null);
      })
      .finally(() => {
        if (!cancelled) setSchemaLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [triggerEvent]);

  // ── Dirty tracking ───────────────────────────────────────────────────────

  const isDirty = useMemo(() => snapshotOf(nodes, edges, meta) !== savedSnapshotRef.current, [nodes, edges, meta]);

  // ── Clear test highlighting on any canvas edit (item 5) ─────────────────
  // React Flow fires onNodesChange for its own internal bookkeeping (node
  // "dimensions" once a highlighted condition node's extra reason line
  // changes its measured height, "select" on click) — those give nodes/edges
  // a new array reference without being a real edit. Comparing content
  // (via graphSignature, which strips highlight-only fields) instead of
  // array identity avoids clearing the just-set result on that same render.
  useEffect(() => {
    if (testResultSnapshotRef.current === null) return;
    if (graphSignature(nodes, edges) !== testResultSnapshotRef.current) {
      setTestResult(null);
      testResultSnapshotRef.current = null;
    }
  }, [nodes, edges]);

  // ── Canvas mutation helpers ──────────────────────────────────────────────

  const canAddTrigger = !triggerNode;

  const onNodesChange = useCallback(
    (changes: NodeChange<FlowNode>[]) => {
      onNodesChangeRaw(changes);
    },
    [onNodesChangeRaw]
  );

  const onEdgesChange = onEdgesChangeRaw;

  const onConnect = useCallback(
    (connection: Connection) => {
      setEdges((eds) => addEdge({ ...connection, id: nextNodeId("edge") }, eds));
    },
    [setEdges]
  );

  const onNodesDelete = useCallback(
    (deleted: FlowNode[]) => {
      const deletedIds = new Set(deleted.map((d) => d.id));
      setEdges((eds) => eds.filter((e) => !deletedIds.has(e.source) && !deletedIds.has(e.target)));
      setValidationErrors((prev) => {
        const next = { ...prev };
        deletedIds.forEach((id) => delete next[id]);
        return next;
      });
    },
    [setEdges]
  );

  const addNode = useCallback(
    (type: RuleNodeType, position: { x: number; y: number }) => {
      if (type === "trigger" && !canAddTrigger) return;
      if (type === "delay") return; // not buildable yet

      const id = nextNodeId(type);
      const data: FlowNodeData =
        type === "trigger"
          ? defaultTriggerData()
          : type === "condition"
            ? defaultConditionData()
            : type === "action"
              ? defaultActionData("")
              : type === "logic"
                ? defaultLogicData()
                : defaultDelayData();

      const newNode: FlowNode = { id, type, position, data };
      setNodes((nds) => [...nds, newNode]);
      return id;
    },
    [canAddTrigger, setNodes]
  );

  const updateNodeData = useCallback(
    (nodeId: string, data: FlowNodeData) => {
      setNodes((nds) => nds.map((n) => (n.id === nodeId ? { ...n, data } : n)));
    },
    [setNodes]
  );

  const deleteNode = useCallback(
    (nodeId: string) => {
      setNodes((nds) => {
        const deleted = nds.filter((n) => n.id === nodeId);
        onNodesDelete(deleted);
        return nds.filter((n) => n.id !== nodeId);
      });
    },
    [setNodes, onNodesDelete]
  );

  // ── Test panel (item 5) ──────────────────────────────────────────────────
  // Dry-runs the CURRENT canvas graph (via the backend's optional graph
  // override), not the last-saved one, so testing unsaved edits doesn't
  // require a Save first.

  const runTest = useCallback(
    async (event: RuleTestRequest["event"]): Promise<{ ok: boolean; error?: string }> => {
      const currentId = currentRuleIdRef.current;
      if (!currentId) return { ok: false, error: "Save the rule at least once before testing it." };

      setTesting(true);
      try {
        const graph = flowToGraph(nodes, edges);
        const res = await testRuleApi(currentId, { event, graph });
        testResultSnapshotRef.current = graphSignature(nodes, edges);
        setTestResult(res.data);
        return { ok: true };
      } catch (err) {
        testResultSnapshotRef.current = null;
        setTestResult(null);
        return { ok: false, error: extractErrorMessage(err, "Test run failed.") };
      } finally {
        setTesting(false);
      }
    },
    [nodes, edges]
  );

  const clearTestResult = useCallback(() => setTestResult(null), []);

  // ── Validate ─────────────────────────────────────────────────────────────

  const applyValidationResult = useCallback((result: GraphValidationResult) => {
    const byNode: Record<string, string> = {};
    result.errors.forEach((e) => {
      const key = e.node_id ?? "__graph__";
      byNode[key] = byNode[key] ? `${byNode[key]}; ${e.message}` : e.message;
    });
    setValidationErrors(byNode);
    return byNode;
  }, []);

  const applyValidationErrorList = useCallback((errors: NodeValidationError[]) => {
    const byNode: Record<string, string> = {};
    errors.forEach((e) => {
      const key = e.node_id ?? "__graph__";
      byNode[key] = byNode[key] ? `${byNode[key]}; ${e.message}` : e.message;
    });
    setValidationErrors(byNode);
    return byNode;
  }, []);

  const validate = useCallback(async (): Promise<GraphValidationResult> => {
    setValidating(true);
    try {
      const graph = flowToGraph(nodes, edges);
      const res = await validateRuleGraph(graph);
      applyValidationResult(res.data);
      return res.data;
    } finally {
      setValidating(false);
    }
  }, [nodes, edges, applyValidationResult]);

  // ── Save ─────────────────────────────────────────────────────────────────

  const save = useCallback(async (): Promise<{ ok: boolean; ruleId?: string; error?: string }> => {
    setSaving(true);
    setValidationErrors({});
    try {
      const graph = flowToGraph(nodes, edges);
      const currentId = currentRuleIdRef.current;

      if (!currentId) {
        const res = await createRule({
          name: meta.name,
          description: meta.description || undefined,
          graph,
          priority: meta.priority,
          cooldown_seconds: meta.cooldownSeconds,
          enabled: meta.enabled,
        });
        const rule = res.data;
        setRuleVersion(rule.version);
        savedSnapshotRef.current = snapshotOf(nodes, edges, meta);
        currentRuleIdRef.current = rule.id;
        return { ok: true, ruleId: rule.id };
      }

      const res = await updateRule(currentId, {
        name: meta.name,
        description: meta.description || undefined,
        graph,
        priority: meta.priority,
        cooldown_seconds: meta.cooldownSeconds,
      });
      const rule = res.data;
      setRuleVersion(rule.version);
      savedSnapshotRef.current = snapshotOf(nodes, edges, meta);
      return { ok: true, ruleId: rule.id };
    } catch (err) {
      const errors = extractValidationErrors(err);
      if (errors) applyValidationErrorList(errors);
      return { ok: false, error: extractErrorMessage(err, "Failed to save rule.") };
    } finally {
      setSaving(false);
    }
  }, [nodes, edges, meta, applyValidationErrorList]);

  const toggleEnabled = useCallback(
    async (next: boolean): Promise<{ ok: boolean; error?: string }> => {
      const currentId = currentRuleIdRef.current;
      if (!currentId) {
        // Not saved yet — just track locally; it's sent on the next create.
        setMeta((m) => ({ ...m, enabled: next }));
        return { ok: true };
      }
      try {
        const res = await setRuleEnabled(currentId, { enabled: next });
        setMeta((m) => ({ ...m, enabled: res.data.enabled }));
        savedSnapshotRef.current = snapshotOf(nodes, edges, { ...meta, enabled: res.data.enabled });
        return { ok: true };
      } catch (err) {
        const errors = extractValidationErrors(err);
        if (errors) applyValidationErrorList(errors);
        return { ok: false, error: extractErrorMessage(err, "Failed to update rule.") };
      }
    },
    [nodes, edges, meta, applyValidationErrorList]
  );

  // ── Display nodes/edges (validation + test-result overlays, canvas-only) ─

  const displayNodes: FlowNode[] = useMemo(
    () =>
      nodes.map((n) => {
        const testNodeResult = testResult?.node_results.find((r) => r.node_id === n.id);
        const highlight = testResult
          ? testNodeResult && testNodeResult.visited !== false
            ? ("visited" as const)
            : ("dimmed" as const)
          : undefined;
        return {
          ...n,
          data: {
            ...n.data,
            _validationError: validationErrors[n.id],
            _testHighlight: highlight,
            _testReason: testNodeResult?.reason ?? undefined,
          } as FlowNodeData,
        };
      }),
    [nodes, validationErrors, testResult]
  );

  const displayEdges: Edge[] = useMemo(
    () =>
      edges.map((e) => {
        if (!testResult) return e;
        const isTaken = testResult.edges_taken.includes(e.id);
        return {
          ...e,
          animated: isTaken,
          style: isTaken
            ? { stroke: "#00E5FF", strokeWidth: 2.5 }
            : { stroke: "#3D5470", strokeWidth: 1, opacity: 0.35 },
        };
      }),
    [edges, testResult]
  );

  const graphLevelError = validationErrors.__graph__;

  return {
    nodes: displayNodes,
    edges: displayEdges,
    rawNodes: nodes,
    rawEdges: edges,
    meta,
    setMeta,
    loading,
    loadError,
    saving,
    validating,
    schema,
    schemaLoading,
    isDirty,
    canAddTrigger,
    ruleVersion,
    ruleId: currentRuleIdRef.current,
    graphLevelError,
    onNodesChange,
    onEdgesChange,
    onConnect,
    onNodesDelete,
    addNode,
    updateNodeData,
    deleteNode,
    validate,
    save,
    toggleEnabled,
    testResult,
    testing,
    runTest,
    clearTestResult,
    reloadRule,
    extractErrorMessage,
  };
}

function snapshotOf(nodes: FlowNode[], edges: FlowEdge[], meta: RuleMeta): string {
  return JSON.stringify({ ...graphContent(nodes, edges), meta });
}

// Structural content only — excludes React Flow's own bookkeeping (measured
// "dimensions", "selected") so identity-changing internal events don't read
// as edits. Used both for dirty-tracking (via snapshotOf) and for deciding
// whether a canvas change invalidates the current test result.
function graphSignature(nodes: FlowNode[], edges: FlowEdge[]): string {
  return JSON.stringify(graphContent(nodes, edges));
}

function graphContent(nodes: FlowNode[], edges: FlowEdge[]) {
  return {
    nodes: nodes.map((n) => ({ id: n.id, type: n.type, position: n.position, data: stripMeta(n.data) })),
    edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle, targetHandle: e.targetHandle })),
  };
}

function stripMeta(data: FlowNodeData): Omit<FlowNodeData, "_validationError" | "_testHighlight" | "_testReason"> {
  const { _validationError, _testHighlight, _testReason, ...clean } = data;
  void _validationError;
  void _testHighlight;
  void _testReason;
  return clean;
}

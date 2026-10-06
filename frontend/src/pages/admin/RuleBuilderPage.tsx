import { Background, Controls, MiniMap, ReactFlow, ReactFlowProvider, useReactFlow } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { ArrowLeft, CheckCircle2, Loader2, Save } from "lucide-react";
import { useCallback, useEffect, useState, type DragEvent as FlowDragEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import toast from "react-hot-toast";
import { useTheme } from "../../context/ThemeContext";
import type { ThemeType } from "../../theme";
import type { RuleNodeType, RuleTestRequest } from "../../types/ruleEngine";
import ActionNodeView from "./RuleBuilder/nodes/ActionNodeView";
import ConditionNodeView from "./RuleBuilder/nodes/ConditionNodeView";
import LogicNodeView from "./RuleBuilder/nodes/LogicNodeView";
import TriggerNodeView from "./RuleBuilder/nodes/TriggerNodeView";
import NodePalette from "./RuleBuilder/NodePalette";
import SettingsPanel from "./RuleBuilder/SettingsPanel";
import TestPanel from "./RuleBuilder/TestPanel";
import LogsView from "./RuleBuilder/LogsView";
import HistoryView from "./RuleBuilder/HistoryView";
import { useRuleBuilder } from "./RuleBuilder/useRuleBuilder";
import type { FlowNode } from "./RuleBuilder/graphConvert";
import { inputStyle, labelStyle } from "./RuleBuilder/formStyles";

type BuilderTab = "build" | "test" | "logs" | "history";

const NODE_TYPES = {
  trigger: TriggerNodeView,
  condition: ConditionNodeView,
  logic: LogicNodeView,
  action: ActionNodeView,
};

export default function RuleBuilderPage() {
  return (
    <ReactFlowProvider>
      <RuleBuilderInner />
    </ReactFlowProvider>
  );
}

function RuleBuilderInner() {
  const { theme } = useTheme();
  const navigate = useNavigate();
  const { ruleId } = useParams<{ ruleId?: string }>();
  const { screenToFlowPosition } = useReactFlow();

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<BuilderTab>("build");

  const {
    nodes,
    rawNodes,
    edges,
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
    ruleId: currentRuleId,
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
  } = useRuleBuilder(ruleId);

  // ── Unsaved-changes guard: browser tab close / refresh ──────────────────
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!isDirty) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  const confirmLeaveIfDirty = useCallback(() => {
    if (!isDirty) return true;
    return window.confirm("You have unsaved changes. Leave without saving?");
  }, [isDirty]);

  const handleBack = () => {
    if (!confirmLeaveIfDirty()) return;
    navigate("/admin/rules");
  };

  const handleDragOver = (event: FlowDragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  };

  const handleDrop = (event: FlowDragEvent) => {
    event.preventDefault();
    const nodeType = event.dataTransfer.getData("application/x-rule-node-type") as RuleNodeType | "";
    if (!nodeType) return;
    if (nodeType === "trigger" && !canAddTrigger) {
      toast.error("Only one trigger node is allowed per rule.");
      return;
    }
    const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    const newId = addNode(nodeType, position);
    if (newId) setSelectedNodeId(newId);
  };

  const handleValidate = async () => {
    try {
      const result = await validate();
      if (result.valid) {
        toast.success("Graph is valid.");
      } else {
        toast.error(`Validation failed: ${result.errors.length} issue(s) — see highlighted nodes.`);
      }
    } catch (err) {
      toast.error(extractErrorMessage(err, "Validation request failed."));
    }
  };

  const handleSave = async () => {
    if (!meta.name.trim()) {
      toast.error("Give the rule a name before saving.");
      return;
    }
    const result = await save();
    if (result.ok) {
      toast.success("Rule saved.");
      if (result.ruleId && !ruleId) {
        navigate(`/admin/rule-builder/${result.ruleId}`, { replace: true });
      }
    } else {
      toast.error(result.error || "Failed to save rule.");
    }
  };

  const handleToggleEnabled = async () => {
    const result = await toggleEnabled(!meta.enabled);
    if (result.ok) {
      toast.success(!meta.enabled ? "Rule enabled." : "Rule disabled.");
    } else {
      toast.error(result.error || "Failed to update rule.");
    }
  };

  const handleRunTest = async (event: RuleTestRequest["event"], counters?: Record<string, number>) => {
    const result = await runTest(event, counters);
    if (!result.ok) {
      toast.error(result.error || "Test run failed.");
    }
  };

  const handleRestored = () => {
    reloadRule();
    setActiveTab("build");
  };

  const selectedNode: FlowNode | null = nodes.find((n) => n.id === selectedNodeId) ?? null;
  const triggerEvent = (rawNodes.find((n) => n.type === "trigger")?.data as { event?: string } | undefined)?.event || "";

  if (loading) {
    return (
      <div style={{ padding: 40, textAlign: "center", color: theme.colors.textSecondary }}>Loading rule…</div>
    );
  }

  if (loadError) {
    return (
      <div style={{ padding: 40, textAlign: "center", color: theme.colors.danger }}>{loadError}</div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: "100vh" }}>
      <TopBar
        theme={theme}
        meta={meta}
        setMeta={setMeta}
        saving={saving}
        validating={validating}
        graphLevelError={graphLevelError}
        onBack={handleBack}
        onValidate={handleValidate}
        onSave={handleSave}
        onToggleEnabled={handleToggleEnabled}
        hasRuleId={Boolean(ruleId)}
      />

      <TabBar theme={theme} activeTab={activeTab} onChange={setActiveTab} hasRuleId={Boolean(currentRuleId)} />

      {(activeTab === "build" || activeTab === "test") && (
        <div style={{ display: "flex", flex: 1, minHeight: 0 }}>
          <NodePalette theme={theme} triggerAlreadyPlaced={!canAddTrigger} />

          <div style={{ flex: 1, minWidth: 0 }} onDragOver={handleDragOver} onDrop={handleDrop}>
            <ReactFlow
              nodes={nodes}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodesDelete={onNodesDelete}
              onSelectionChange={({ nodes: sel }) => setSelectedNodeId(sel[0]?.id ?? null)}
              nodeTypes={NODE_TYPES}
              deleteKeyCode={["Delete", "Backspace"]}
              fitView
              colorMode={theme.mode}
            >
              <Background />
              <Controls />
              <MiniMap pannable zoomable />
            </ReactFlow>
          </div>

          {activeTab === "build" && (
            <SettingsPanel
              theme={theme}
              node={selectedNode}
              schema={schema}
              schemaLoading={schemaLoading}
              onChange={updateNodeData}
              onDeleteNode={(id) => {
                deleteNode(id);
                if (id === selectedNodeId) setSelectedNodeId(null);
              }}
            />
          )}

          {activeTab === "test" && (
            <TestPanel
              theme={theme}
              triggerEvent={triggerEvent}
              fields={schema?.fields ?? []}
              testResult={testResult}
              testing={testing}
              onRun={handleRunTest}
              onClear={clearTestResult}
            />
          )}
        </div>
      )}

      {activeTab === "logs" && currentRuleId && <LogsView theme={theme} ruleId={currentRuleId} />}

      {activeTab === "history" && currentRuleId && (
        <HistoryView theme={theme} ruleId={currentRuleId} currentVersion={ruleVersion} onRestored={handleRestored} />
      )}
    </div>
  );
}

interface TabBarProps {
  theme: ThemeType;
  activeTab: BuilderTab;
  onChange: (tab: BuilderTab) => void;
  hasRuleId: boolean;
}

function TabBar({ theme, activeTab, onChange, hasRuleId }: TabBarProps) {
  const tabs: { id: BuilderTab; label: string; disabled?: boolean }[] = [
    { id: "build", label: "Build" },
    { id: "test", label: "Test" },
    { id: "logs", label: "Logs", disabled: !hasRuleId },
    { id: "history", label: "History", disabled: !hasRuleId },
  ];

  return (
    <div
      style={{
        display: "flex",
        gap: 4,
        padding: "0 16px",
        borderBottom: `1px solid ${theme.colors.border}`,
        background: theme.colors.surface,
      }}
    >
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          disabled={tab.disabled}
          onClick={() => onChange(tab.id)}
          title={tab.disabled ? "Save the rule first" : undefined}
          style={{
            padding: "10px 14px",
            fontSize: 13,
            fontWeight: 600,
            background: "transparent",
            border: "none",
            borderBottom: `2px solid ${activeTab === tab.id ? theme.colors.primary : "transparent"}`,
            color: tab.disabled
              ? theme.colors.textMuted
              : activeTab === tab.id
                ? theme.colors.primary
                : theme.colors.textSecondary,
            cursor: tab.disabled ? "not-allowed" : "pointer",
          }}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

interface TopBarProps {
  theme: ThemeType;
  meta: ReturnType<typeof useRuleBuilder>["meta"];
  setMeta: ReturnType<typeof useRuleBuilder>["setMeta"];
  saving: boolean;
  validating: boolean;
  graphLevelError?: string;
  onBack: () => void;
  onValidate: () => void;
  onSave: () => void;
  onToggleEnabled: () => void;
  hasRuleId: boolean;
}

function TopBar({
  theme,
  meta,
  setMeta,
  saving,
  validating,
  graphLevelError,
  onBack,
  onValidate,
  onSave,
  onToggleEnabled,
  hasRuleId,
}: TopBarProps) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "flex-end",
        flexWrap: "wrap",
        gap: 12,
        padding: "12px 16px",
        borderBottom: `1px solid ${theme.colors.border}`,
        background: theme.colors.surface,
      }}
    >
      <button
        type="button"
        onClick={onBack}
        title="Back to rules list"
        style={{ background: "transparent", border: "none", cursor: "pointer", padding: 6, color: theme.colors.textSecondary }}
      >
        <ArrowLeft size={18} />
      </button>

      <div style={{ minWidth: 200 }}>
        <label style={labelStyle(theme)}>Name</label>
        <input
          type="text"
          value={meta.name}
          onChange={(e) => setMeta({ ...meta, name: e.target.value })}
          placeholder="Rule name"
          style={inputStyle(theme)}
        />
      </div>

      <div style={{ flex: 1, minWidth: 220 }}>
        <label style={labelStyle(theme)}>Description</label>
        <input
          type="text"
          value={meta.description}
          onChange={(e) => setMeta({ ...meta, description: e.target.value })}
          placeholder="Optional description"
          style={inputStyle(theme)}
        />
      </div>

      <div style={{ width: 90 }}>
        <label style={labelStyle(theme)}>Priority</label>
        <input
          type="number"
          value={meta.priority}
          onChange={(e) => setMeta({ ...meta, priority: Number(e.target.value) })}
          style={inputStyle(theme)}
        />
      </div>

      <div style={{ width: 110 }}>
        <label style={labelStyle(theme)}>Cooldown (s)</label>
        <input
          type="number"
          min={0}
          value={meta.cooldownSeconds}
          onChange={(e) => setMeta({ ...meta, cooldownSeconds: Number(e.target.value) })}
          style={inputStyle(theme)}
        />
      </div>

      <button
        type="button"
        onClick={onToggleEnabled}
        title={hasRuleId ? "Toggle enabled" : "Will be applied when the rule is first saved"}
        style={{
          padding: "8px 12px",
          borderRadius: theme.radius.sm,
          border: `1px solid ${meta.enabled ? theme.colors.success : theme.colors.border}`,
          background: meta.enabled ? "rgba(0,255,156,0.1)" : "transparent",
          color: meta.enabled ? theme.colors.success : theme.colors.textSecondary,
          cursor: "pointer",
          fontSize: 12,
          fontWeight: 600,
        }}
      >
        {meta.enabled ? "Enabled" : "Disabled"}
      </button>

      <button
        type="button"
        onClick={onValidate}
        disabled={validating}
        style={{
          padding: "8px 14px",
          borderRadius: theme.radius.sm,
          border: `1px solid ${theme.colors.border}`,
          background: "transparent",
          color: theme.colors.textPrimary,
          cursor: validating ? "wait" : "pointer",
          fontSize: 13,
          display: "flex",
          alignItems: "center",
          gap: 6,
        }}
      >
        {validating ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />} Validate
      </button>

      <button
        type="button"
        onClick={onSave}
        disabled={saving}
        style={{
          padding: "8px 16px",
          borderRadius: theme.radius.sm,
          border: `1px solid ${theme.colors.primary}`,
          background: "rgba(0,229,255,0.1)",
          color: theme.colors.primary,
          cursor: saving ? "wait" : "pointer",
          fontSize: 13,
          fontWeight: 600,
          display: "flex",
          alignItems: "center",
          gap: 6,
        }}
      >
        {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save
      </button>

      {graphLevelError && (
        <div style={{ width: "100%", fontSize: 12, color: theme.colors.danger }}>{graphLevelError}</div>
      )}
    </div>
  );
}

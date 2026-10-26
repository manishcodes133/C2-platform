import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { PlayCircle } from "lucide-react";
import { useTheme } from "../../../../context/ThemeContext";
import type { ActionNodeData } from "../../../../types/ruleEngine";
import type { FlowMeta } from "../graphConvert";
import { nodeVisualState } from "./nodeHighlight";

type ActionFlowNode = Node<ActionNodeData & FlowMeta, "action">;

// GenericActionData's `type` field is a plain `string`, so it overlaps every
// specific literal structurally — TS can't exclude it from `data.type === "..."`
// narrowing alone. The Extract<> casts are safe: nodeDefaults.ts guarantees the
// shape always matches `type` at construction time.
function summarize(data: ActionNodeData): string {
  if (data.type === "create_alert") return (data as Extract<ActionNodeData, { type: "create_alert" }>).title || "(no title)";
  if (data.type === "notify") return (data as Extract<ActionNodeData, { type: "notify" }>).message || "(no message)";
  if (data.type === "attach_sop") return (data as Extract<ActionNodeData, { type: "attach_sop" }>).sop_code || "(no SOP)";
  return data.type || "(select action)";
}

export default function ActionNodeView({ data, selected }: NodeProps<ActionFlowNode>) {
  const { theme } = useTheme();
  const hasError = Boolean(data._validationError);
  const visual = nodeVisualState(theme, hasError, selected, data._testHighlight);

  return (
    <div
      title={data._validationError}
      style={{
        minWidth: 220,
        borderRadius: theme.radius.md,
        background: theme.colors.surface,
        overflow: "hidden",
        transition: "opacity 0.15s ease",
        ...visual,
      }}
    >
      <Handle type="target" position={Position.Left} style={{ background: theme.colors.textSecondary }} />
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          padding: "6px 10px",
          background: "rgba(0,255,156,0.1)",
          borderBottom: `1px solid ${theme.colors.border}`,
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: "0.6px",
          textTransform: "uppercase",
          color: theme.colors.success,
        }}
      >
        <PlayCircle size={13} /> Action — {data.type || "?"}
      </div>
      <div style={{ padding: "10px 12px", fontSize: 12, color: theme.colors.textPrimary }}>
        {data.type ? (
          summarize(data)
        ) : (
          <span style={{ color: theme.colors.textMuted }}>Select an action…</span>
        )}
      </div>
      <Handle type="source" position={Position.Right} style={{ background: theme.colors.success }} />
    </div>
  );
}

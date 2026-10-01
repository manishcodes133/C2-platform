import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { GitCompare } from "lucide-react";
import { useTheme } from "../../../../context/ThemeContext";
import type { ConditionNodeData } from "../../../../types/ruleEngine";
import type { FlowMeta } from "../graphConvert";
import { nodeVisualState } from "./nodeHighlight";

type ConditionFlowNode = Node<ConditionNodeData & FlowMeta, "condition">;

function summarizeValue(value: ConditionNodeData["value"]): string {
  if (value.mode === "literal") return JSON.stringify(value.value);
  if (value.mode === "field") return value.ref || "(field)";
  return value.value || "(template)";
}

export default function ConditionNodeView({ data, selected }: NodeProps<ConditionFlowNode>) {
  const { theme } = useTheme();
  const hasError = Boolean(data._validationError);
  const visual = nodeVisualState(theme, hasError, selected, data._testHighlight);

  return (
    <div
      title={data._validationError || data._testReason}
      style={{
        minWidth: 220,
        borderRadius: theme.radius.md,
        background: theme.colors.surface,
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
          background: "rgba(255,176,32,0.1)",
          borderTopLeftRadius: theme.radius.md,
          borderTopRightRadius: theme.radius.md,
          borderBottom: `1px solid ${theme.colors.border}`,
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: "0.6px",
          textTransform: "uppercase",
          color: theme.colors.warning,
        }}
      >
        <GitCompare size={13} /> Condition
      </div>
      <div style={{ padding: "10px 12px", fontSize: 12, color: theme.colors.textPrimary }}>
        {data.field ? (
          <code style={{ fontSize: 12 }}>
            {data.field} {data.op || "?"} {summarizeValue(data.value)}
          </code>
        ) : (
          <span style={{ color: theme.colors.textMuted }}>Configure condition…</span>
        )}
        {data._testHighlight === "visited" && data._testReason && (
          <div style={{ marginTop: 6, fontSize: 10, color: theme.colors.success }}>{data._testReason}</div>
        )}
      </div>

      {/* One row per output so each label sits level with its own handle,
          inside the node box (no negative offsets to clip or overlap). */}
      {(
        [
          { id: "true", label: "TRUE", color: theme.colors.success },
          { id: "false", label: "FALSE", color: theme.colors.danger },
        ] as const
      ).map((out) => (
        <div
          key={out.id}
          style={{
            position: "relative",
            height: 22,
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            padding: "0 14px 0 12px",
            borderTop: `1px solid ${theme.colors.border}`,
            fontSize: 10,
            fontWeight: 700,
            letterSpacing: "0.4px",
            color: out.color,
          }}
        >
          {out.label}
          <Handle
            type="source"
            position={Position.Right}
            id={out.id}
            style={{ top: "50%", background: out.color }}
          />
        </div>
      ))}
    </div>
  );
}

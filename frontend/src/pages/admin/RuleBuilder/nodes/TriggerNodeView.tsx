import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { Zap } from "lucide-react";
import { useTheme } from "../../../../context/ThemeContext";
import type { TriggerNodeData } from "../../../../types/ruleEngine";
import type { FlowMeta } from "../graphConvert";
import { nodeVisualState } from "./nodeHighlight";

type TriggerFlowNode = Node<TriggerNodeData & FlowMeta, "trigger">;

export default function TriggerNodeView({ data, selected }: NodeProps<TriggerFlowNode>) {
  const { theme } = useTheme();
  const hasError = Boolean(data._validationError);
  const visual = nodeVisualState(theme, hasError, selected, data._testHighlight);

  return (
    <div
      title={data._validationError || data._testReason}
      style={{
        minWidth: 200,
        borderRadius: theme.radius.md,
        background: theme.colors.surface,
        overflow: "hidden",
        transition: "opacity 0.15s ease",
        ...visual,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          padding: "6px 10px",
          background: "rgba(0,229,255,0.1)",
          borderBottom: `1px solid ${theme.colors.border}`,
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: "0.6px",
          textTransform: "uppercase",
          color: theme.colors.primary,
        }}
      >
        <Zap size={13} /> Trigger
      </div>
      <div style={{ padding: "10px 12px", fontSize: 13, color: theme.colors.textPrimary }}>
        {data.event || <span style={{ color: theme.colors.textMuted }}>Select an event…</span>}
      </div>
      <Handle type="source" position={Position.Right} style={{ background: theme.colors.primary }} />
    </div>
  );
}

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { GitBranch } from "lucide-react";
import { useTheme } from "../../../../context/ThemeContext";
import type { LogicNodeData } from "../../../../types/ruleEngine";
import type { FlowMeta } from "../graphConvert";
import OutputHandles from "./OutputHandles";
import { nodeVisualState } from "./nodeHighlight";

type LogicFlowNode = Node<LogicNodeData & FlowMeta, "logic">;

const OP_HINT: Record<string, string> = {
  and: "True when every input is true",
  or: "True when any input is true",
  not: "Inverts its single input",
};

export default function LogicNodeView({ data, selected }: NodeProps<LogicFlowNode>) {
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
          background: "rgba(127,179,213,0.12)",
          borderTopLeftRadius: theme.radius.md,
          borderTopRightRadius: theme.radius.md,
          borderBottom: `1px solid ${theme.colors.border}`,
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: "0.6px",
          textTransform: "uppercase",
          color: "#7FB3D5",
        }}
      >
        <GitBranch size={13} /> Logic{data.op ? ` · ${data.op.toUpperCase()}` : ""}
      </div>
      <div style={{ padding: "10px 12px", fontSize: 12, color: theme.colors.textPrimary }}>
        {data.op ? (
          <span style={{ color: theme.colors.textSecondary }}>{OP_HINT[data.op]}</span>
        ) : (
          <span style={{ color: theme.colors.textMuted }}>Choose AND / OR / NOT…</span>
        )}
        {data._testHighlight === "visited" && data._testReason && (
          <div style={{ marginTop: 6, fontSize: 10, color: theme.colors.success }}>{data._testReason}</div>
        )}
      </div>
      <OutputHandles theme={theme} />
    </div>
  );
}

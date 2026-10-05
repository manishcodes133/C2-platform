import { GitCompare, GitBranch, Hourglass, PlayCircle, Zap, type LucideIcon } from "lucide-react";
import type { DragEvent } from "react";
import type { ThemeType } from "../../../theme";
import type { RuleNodeType } from "../../../types/ruleEngine";

interface PaletteItem {
  nodeType: RuleNodeType;
  label: string;
  icon: LucideIcon;
  accent: string;
  disabled?: boolean;
  disabledLabel?: string;
}

const ITEMS: PaletteItem[] = [
  { nodeType: "trigger", label: "Trigger", icon: Zap, accent: "#00E5FF" },
  { nodeType: "condition", label: "Condition", icon: GitCompare, accent: "#FFB020" },
  { nodeType: "action", label: "Action", icon: PlayCircle, accent: "#00FF9C" },
  { nodeType: "logic", label: "Logic (AND/OR/NOT)", icon: GitBranch, accent: "#7FB3D5" },
  { nodeType: "delay", label: "Delay", icon: Hourglass, accent: "#7FB3D5", disabled: true, disabledLabel: "coming later" },
];

interface NodePaletteProps {
  theme: ThemeType;
  triggerAlreadyPlaced: boolean;
}

export default function NodePalette({ theme, triggerAlreadyPlaced }: NodePaletteProps) {
  const handleDragStart = (event: DragEvent, nodeType: RuleNodeType) => {
    event.dataTransfer.setData("application/x-rule-node-type", nodeType);
    event.dataTransfer.effectAllowed = "move";
  };

  return (
    <div
      style={{
        width: 220,
        flexShrink: 0,
        borderRight: `1px solid ${theme.colors.border}`,
        background: theme.colors.surface,
        padding: theme.spacing.md,
        overflowY: "auto",
      }}
    >
      <h3
        style={{
          ...theme.typography.h3,
          color: theme.colors.textSecondary,
          margin: "0 0 12px 0",
        }}
      >
        Nodes
      </h3>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {ITEMS.map((item) => {
          const isTriggerBlocked = item.nodeType === "trigger" && triggerAlreadyPlaced;
          const disabled = item.disabled || isTriggerBlocked;
          const Icon = item.icon;
          return (
            <div
              key={item.nodeType}
              draggable={!disabled}
              onDragStart={(e) => !disabled && handleDragStart(e, item.nodeType)}
              title={
                item.disabled
                  ? `${item.label} — ${item.disabledLabel}`
                  : isTriggerBlocked
                    ? "Only one trigger node is allowed per rule"
                    : `Drag onto the canvas to add a ${item.label} node`
              }
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "10px 12px",
                borderRadius: theme.radius.md,
                border: `1px solid ${theme.colors.border}`,
                background: theme.colors.surfaceAlt,
                cursor: disabled ? "not-allowed" : "grab",
                opacity: disabled ? 0.45 : 1,
                userSelect: "none",
              }}
            >
              <Icon size={15} />
              <span style={{ fontSize: 13, color: theme.colors.textPrimary, flex: 1 }}>{item.label}</span>
              {item.disabled && (
                <span
                  style={{
                    fontSize: 9,
                    fontWeight: 700,
                    letterSpacing: "0.4px",
                    textTransform: "uppercase",
                    color: theme.colors.textMuted,
                    border: `1px solid ${theme.colors.border}`,
                    borderRadius: 4,
                    padding: "2px 5px",
                  }}
                >
                  {item.disabledLabel}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <p style={{ marginTop: 16, fontSize: 11, color: theme.colors.textMuted, lineHeight: 1.5 }}>
        Drag a node onto the canvas, then connect it. Condition and Logic nodes have separate
        "true"/"false" outputs — connect each to whatever should run for that branch. A Logic
        node combines several conditions: connect each condition's true/false output into it.
      </p>
    </div>
  );
}

import React from "react";
import {
  CheckCircle2,
  AlertTriangle,
  Clock,
  HelpCircle,
  Lock,
  XCircle,
  Radio,
  Sparkles,
} from "lucide-react";
import {
  DFEventStatus,
  DFCorrelationQuality,
} from "../services/dfIntelligenceApi";

interface DFEventStatusBadgeProps {
  status: DFEventStatus;
  size?: "sm" | "md";
  showLabel?: boolean;
}

export const DFEventStatusBadge: React.FC<DFEventStatusBadgeProps> = ({
  status,
  size = "md",
  showLabel = true,
}) => {
  let bg = "rgba(100, 116, 139, 0.15)";
  let border = "rgba(100, 116, 139, 0.4)";
  let text = "#94a3b8";
  let Icon = HelpCircle;
  let label: string = status;

  switch (status) {
    case "CONFIRMED":
      bg = "rgba(34, 197, 94, 0.15)";
      border = "rgba(34, 197, 94, 0.45)";
      text = "#4ade80";
      Icon = CheckCircle2;
      label = "CONFIRMED (>=2 Rx)";
      break;
    case "CANDIDATE":
      bg = "rgba(56, 189, 248, 0.15)";
      border = "rgba(56, 189, 248, 0.45)";
      text = "#38bdf8";
      Icon = Radio;
      label = "CANDIDATE";
      break;
    case "PARTIAL":
      bg = "rgba(245, 158, 11, 0.15)";
      border = "rgba(245, 158, 11, 0.45)";
      text = "#fbbf24";
      Icon = Clock;
      label = "PARTIAL";
      break;
    case "AMBIGUOUS":
      bg = "rgba(239, 68, 68, 0.18)";
      border = "rgba(239, 68, 68, 0.55)";
      text = "#f87171";
      Icon = AlertTriangle;
      label = "AMBIGUOUS";
      break;
    case "CLOSED":
      bg = "rgba(148, 163, 184, 0.15)";
      border = "rgba(148, 163, 184, 0.35)";
      text = "#94a3b8";
      Icon = Lock;
      label = "CLOSED";
      break;
    case "INVALID":
      bg = "rgba(244, 63, 94, 0.18)";
      border = "rgba(244, 63, 94, 0.55)";
      text = "#fb7185";
      Icon = XCircle;
      label = "INVALID";
      break;
  }

  const isSmall = size === "sm";

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: isSmall ? 3 : 5,
        padding: isSmall ? "2px 6px" : "3px 8px",
        borderRadius: 4,
        background: bg,
        border: `1px solid ${border}`,
        color: text,
        fontSize: isSmall ? 9 : 10,
        fontWeight: 700,
        fontFamily: "monospace",
        letterSpacing: "0.04em",
        textTransform: "uppercase",
        boxShadow: "0 1px 4px rgba(0,0,0,0.2)",
      }}
      title={`RF Event Lifecycle Status: ${status}`}
    >
      <Icon size={isSmall ? 10 : 12} />
      {showLabel && <span>{label}</span>}
    </span>
  );
};

interface DFCorrelationQualityBadgeProps {
  quality: DFCorrelationQuality;
  score?: number;
  size?: "sm" | "md";
}

export const DFCorrelationQualityBadge: React.FC<DFCorrelationQualityBadgeProps> = ({
  quality,
  score,
  size = "md",
}) => {
  let bg = "rgba(100, 116, 139, 0.15)";
  let border = "rgba(100, 116, 139, 0.4)";
  let text = "#94a3b8";

  switch (quality) {
    case "EXCELLENT":
      bg = "rgba(34, 197, 94, 0.15)";
      border = "rgba(34, 197, 94, 0.45)";
      text = "#4ade80";
      break;
    case "GOOD":
      bg = "rgba(14, 165, 233, 0.15)";
      border = "rgba(14, 165, 233, 0.45)";
      text = "#38bdf8";
      break;
    case "FAIR":
      bg = "rgba(234, 179, 8, 0.15)";
      border = "rgba(234, 179, 8, 0.45)";
      text = "#facc15";
      break;
    case "LOW":
      bg = "rgba(249, 115, 22, 0.15)";
      border = "rgba(249, 115, 22, 0.45)";
      text = "#fb923c";
      break;
    case "POOR":
    case "INVALID":
      bg = "rgba(239, 68, 68, 0.15)";
      border = "rgba(239, 68, 68, 0.45)";
      text = "#f87171";
      break;
  }

  const isSmall = size === "sm";

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: isSmall ? "2px 6px" : "3px 8px",
        borderRadius: 4,
        background: bg,
        border: `1px solid ${border}`,
        color: text,
        fontSize: isSmall ? 9 : 10,
        fontWeight: 700,
        fontFamily: "monospace",
        letterSpacing: "0.03em",
      }}
      title={`Correlation Quality: ${quality} (${score !== undefined ? `${score.toFixed(1)}/100` : ""})`}
    >
      <Sparkles size={isSmall ? 9 : 11} />
      <span>{quality}</span>
      {score !== undefined && (
        <span style={{ opacity: 0.85, fontWeight: 500 }}>
          ({score.toFixed(0)})
        </span>
      )}
    </span>
  );
};

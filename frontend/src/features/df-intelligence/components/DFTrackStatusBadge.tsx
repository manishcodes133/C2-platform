import React from "react";
import {
  CheckCircle2,
  AlertTriangle,
  Clock,
  Radio,
  Lock,
  Compass,
  Activity,
  ShieldCheck,
  ShieldAlert,
  Shield,
} from "lucide-react";

interface DFTrackStatusBadgeProps {
  status: string;
  size?: "sm" | "md";
  showLabel?: boolean;
}

export const DFTrackStatusBadge: React.FC<DFTrackStatusBadgeProps> = ({
  status,
  size = "md",
  showLabel = true,
}) => {
  let bg = "rgba(100, 116, 139, 0.15)";
  let border = "rgba(100, 116, 139, 0.4)";
  let text = "#94a3b8";
  let Icon = Radio;
  let label = status;

  switch (status?.toUpperCase()) {
    case "CONFIRMED":
      bg = "rgba(34, 197, 94, 0.18)";
      border = "rgba(34, 197, 94, 0.5)";
      text = "#4ade80";
      Icon = CheckCircle2;
      label = "CONFIRMED";
      break;
    case "TENTATIVE":
      bg = "rgba(56, 189, 248, 0.18)";
      border = "rgba(56, 189, 248, 0.5)";
      text = "#38bdf8";
      Icon = Compass;
      label = "TENTATIVE";
      break;
    case "COASTING":
      bg = "rgba(245, 158, 11, 0.2)";
      border = "rgba(245, 158, 11, 0.55)";
      text = "#fbbf24";
      Icon = Clock;
      label = "COASTING";
      break;
    case "LOST":
      bg = "rgba(239, 68, 68, 0.2)";
      border = "rgba(239, 68, 68, 0.6)";
      text = "#f87171";
      Icon = AlertTriangle;
      label = "LOST";
      break;
    case "CLOSED":
      bg = "rgba(148, 163, 184, 0.15)";
      border = "rgba(148, 163, 184, 0.35)";
      text = "#94a3b8";
      Icon = Lock;
      label = "CLOSED";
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
      title={`Track Lifecycle State: ${status}`}
    >
      <Icon size={isSmall ? 10 : 12} />
      {showLabel && <span>{label}</span>}
    </span>
  );
};

interface DFTrackQualityBadgeProps {
  level: string;
  score?: number;
  size?: "sm" | "md";
}

export const DFTrackQualityBadge: React.FC<DFTrackQualityBadgeProps> = ({
  level,
  score,
  size = "md",
}) => {
  let bg = "rgba(100, 116, 139, 0.15)";
  let border = "rgba(100, 116, 139, 0.4)";
  let text = "#94a3b8";
  let Icon = Shield;

  switch (level?.toUpperCase()) {
    case "HIGH":
      bg = "rgba(34, 197, 94, 0.18)";
      border = "rgba(34, 197, 94, 0.5)";
      text = "#4ade80";
      Icon = ShieldCheck;
      break;
    case "MEDIUM":
      bg = "rgba(56, 189, 248, 0.18)";
      border = "rgba(56, 189, 248, 0.5)";
      text = "#38bdf8";
      Icon = Shield;
      break;
    case "LOW":
      bg = "rgba(245, 158, 11, 0.2)";
      border = "rgba(245, 158, 11, 0.55)";
      text = "#fbbf24";
      Icon = ShieldAlert;
      break;
    case "DEGRADED":
      bg = "rgba(249, 115, 22, 0.2)";
      border = "rgba(249, 115, 22, 0.6)";
      text = "#fb923c";
      Icon = AlertTriangle;
      break;
    case "INVALID":
      bg = "rgba(239, 68, 68, 0.2)";
      border = "rgba(239, 68, 68, 0.6)";
      text = "#f87171";
      Icon = AlertTriangle;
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
        boxShadow: "0 1px 4px rgba(0,0,0,0.2)",
      }}
      title={`Track Quality: ${level} (${score !== undefined ? `${score}%` : ""})`}
    >
      <Icon size={isSmall ? 10 : 12} />
      <span>{level}</span>
      {score !== undefined && (
        <span style={{ opacity: 0.85, fontSize: isSmall ? 8 : 9 }}>({Math.round(score)}%)</span>
      )}
    </span>
  );
};

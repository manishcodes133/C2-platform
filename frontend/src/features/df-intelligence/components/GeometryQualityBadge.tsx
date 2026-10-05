import React from "react";

export interface GeometryQualityBadgeProps {
  quality?: string | null;
  score?: number | null;
  onClick?: () => void;
  showScore?: boolean;
  prefix?: string;
  size?: "sm" | "md" | "lg";
}

export const getGeometryBadgeTheme = (quality?: string | null) => {
  const q = (quality || "UNKNOWN").toUpperCase();
  switch (q) {
    case "EXCELLENT":
      return {
        bg: "rgba(16, 185, 129, 0.18)",
        border: "rgba(16, 185, 129, 0.45)",
        text: "#10b981",
        glow: "rgba(16, 185, 129, 0.25)",
      };
    case "GOOD":
      return {
        bg: "rgba(6, 182, 212, 0.18)",
        border: "rgba(6, 182, 212, 0.45)",
        text: "#06b6d4",
        glow: "rgba(6, 182, 212, 0.25)",
      };
    case "FAIR":
      return {
        bg: "rgba(245, 158, 11, 0.18)",
        border: "rgba(245, 158, 11, 0.45)",
        text: "#f59e0b",
        glow: "rgba(245, 158, 11, 0.25)",
      };
    case "WEAK":
    case "DEGRADED":
      return {
        bg: "rgba(239, 68, 68, 0.18)",
        border: "rgba(239, 68, 68, 0.45)",
        text: "#ef4444",
        glow: "rgba(239, 68, 68, 0.25)",
      };
    case "INSUFFICIENT":
    case "INVALID":
    default:
      return {
        bg: "rgba(107, 114, 128, 0.18)",
        border: "rgba(107, 114, 128, 0.45)",
        text: "#9ca3af",
        glow: "none",
      };
  }
};

export const GeometryQualityBadge: React.FC<GeometryQualityBadgeProps> = ({
  quality = "UNKNOWN",
  score,
  onClick,
  showScore = true,
  prefix = "Geometry: ",
  size = "md",
}) => {
  const theme = getGeometryBadgeTheme(quality);
  const qStr = (quality || "UNKNOWN").toUpperCase();

  const fontSizes = {
    sm: { font: 9.5, pad: "2px 6px" },
    md: { font: 10.5, pad: "3px 8px" },
    lg: { font: 12, pad: "4px 10px" },
  };
  const { font, pad } = fontSizes[size] || fontSizes.md;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: pad,
        borderRadius: 4,
        background: theme.bg,
        border: `1px solid ${theme.border}`,
        color: theme.text,
        fontSize: font,
        fontWeight: 700,
        letterSpacing: "0.4px",
        cursor: onClick ? "pointer" : "default",
        boxShadow: theme.glow !== "none" ? `0 0 8px ${theme.glow}` : "none",
        transition: "all 0.15s ease",
        fontFamily: "inherit",
      }}
      title={onClick ? "Click to inspect detailed sensor geometry metrics" : undefined}
    >
      <span>
        {prefix}
        {qStr}
      </span>
      {showScore && score != null && score > 0 && (
        <span
          style={{
            padding: "0 4px",
            borderRadius: 3,
            background: "rgba(0, 0, 0, 0.3)",
            fontSize: font - 1,
            color: "#e2e8f0",
          }}
        >
          {score.toFixed(0)}/100
        </span>
      )}
    </button>
  );
};

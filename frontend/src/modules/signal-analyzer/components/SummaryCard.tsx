import { useState } from "react";
import { useTheme } from "../../../context/ThemeContext";
import type { SignalSummaryItem } from "../types/signalAnalyzer.types";

export default function SummaryCard({
  icon: Icon,
  label,
  value,
  trend,
  trendPositive,
  accent,
  gradient,
  glowColor,
}: SignalSummaryItem) {
  const { theme } = useTheme();
  const [hovered, setHovered] = useState(false);

  return (
    <div
      style={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        gap: theme.spacing.sm,
        padding: theme.spacing.lg,
        borderRadius: 18,
        background: gradient,
        border: `1px solid ${hovered ? accent + "cc" : "rgba(255,255,255,0.08)"}`,
        boxShadow: hovered
          ? `0 12px 30px ${glowColor}, 0 2px 8px rgba(0,0,0,0.15)`
          : `0 8px 22px ${glowColor}33, 0 1px 4px rgba(0,0,0,0.1)`,
        transform: hovered ? "translateY(-2px)" : "translateY(0)",
        transition: "all 0.2s ease",
        overflow: "hidden",
        minHeight: 132,
        color: theme.colors.textPrimary,
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div
          style={{
            width: 42,
            height: 42,
            borderRadius: 12,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            background: accent + "22",
            border: `1px solid ${accent}55`,
            color: accent,
            boxShadow: `0 0 18px ${accent}22`,
          }}
        >
          <Icon size={20} />
        </div>
        <div
          style={{
            fontSize: "0.82rem",
            color: theme.colors.textSecondary,
            fontWeight: 700,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
          }}
        >
          {label}
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: theme.spacing.sm }}>
        <div style={{ fontSize: "2rem", fontWeight: 800, lineHeight: 1, color: theme.colors.textPrimary }}>
          {value}
        </div>
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "6px 10px",
            borderRadius: 999,
            background: trendPositive ? "rgba(34,197,94,0.12)" : "rgba(239,68,68,0.12)",
            color: trendPositive ? "#22C55E" : "#EF4444",
            fontSize: "0.82rem",
            fontWeight: 700,
            minWidth: 80,
            textAlign: "center",
          }}
        >
          {trend}
        </div>
      </div>

      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          height: 4,
          background: `linear-gradient(90deg, ${accent}, ${accent}80)`,
          opacity: 0.95,
        }}
      />
    </div>
  );
}

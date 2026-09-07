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
  const isDark = theme.mode === "dark";

  return (
    <div
      className="osa-summary-card"
      style={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        gap: theme.spacing.sm,
        padding: theme.spacing.lg,
        borderRadius: 10,
        background: isDark
          ? "rgba(255, 255, 255, 0.05)"
          : "rgba(255, 255, 255, 0.65)",
        backdropFilter: "blur(12px)",
        WebkitBackdropFilter: "blur(12px)",
        border: `1px solid ${hovered ? accent : "rgba(17, 193, 202, 0.4)"}`,
        boxShadow: hovered
          ? `0 6px 18px ${glowColor}, 0 0 0 1px rgba(17,193,202,0.3)`
          : isDark
            ? "0 4px 20px rgba(0,0,0,0.4), 0 0 0 1px rgba(17,193,202,0.15)"
            : "0 4px 20px rgba(0,0,0,0.06), 0 0 0 1px rgba(17,193,202,0.1)",
        transform: hovered ? "translateY(-2px)" : "translateY(0)",
        transition: "all 0.25s ease",
        overflow: "hidden",
        minHeight: 120,
        color: theme.colors.textPrimary,
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="osa-summary-top-row" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div
          className="osa-summary-icon"
          style={{
            width: 36,
            height: 36,
            borderRadius: 8,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            background: accent + "22",
            border: `1px solid ${accent}55`,
            color: accent,
            boxShadow: `0 0 10px ${accent}22`,
          }}
        >
          <Icon size={18} />
        </div>
        <div
          className="osa-summary-label"
          style={{
            fontSize: "11px",
            color: theme.colors.textSecondary,
            fontWeight: 500,
            letterSpacing: "0.3px",
            textTransform: "uppercase",
            fontFamily: theme.typography.fontFamily,
          }}
        >
          {label}
        </div>
      </div>

      <div className="osa-summary-bottom-row" style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: theme.spacing.sm }}>
        <div className="osa-summary-value" style={{
          fontSize: "26px",
          fontWeight: 700,
          lineHeight: 1.2,
          color: theme.colors.textPrimary,
          fontFamily: theme.typography.fontFamily,
        }}>
          {value}
        </div>
        {trend && (
          <div
            className="osa-summary-trend"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "4px 8px",
              borderRadius: 4,
              background: trendPositive ? "rgba(0,255,156,0.12)" : "rgba(255,59,59,0.12)",
              color: trendPositive ? theme.colors.success : theme.colors.danger,
              fontSize: "11px",
              fontWeight: 700,
              minWidth: 64,
              textAlign: "center",
              fontFamily: theme.typography.fontFamily,
            }}
          >
            {trend}
          </div>
        )}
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

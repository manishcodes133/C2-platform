import { useState } from "react";
import { useTheme } from "../../../context/ThemeContext";
import type { SignalSummaryItem } from "../types/signalAnalyzer.types";

/**
 * The card is its own size container, so padding, icon, label and value scale with the width the
 * grid gives it (cqw units resolve against the card) instead of fixed pixel sizes.
 */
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
        containerType: "inline-size",
        minWidth: 0,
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
        color: theme.colors.textPrimary,
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div
        style={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          gap: "clamp(0.125rem, 5cqw, 0.5rem)",
          padding: "clamp(0.25rem, 8cqw, 1rem) clamp(0.1875rem, 6cqw, 1rem) calc(clamp(0.25rem, 8cqw, 1rem) + 4px)",
        }}
      >
        <div className="osa-summary-top-row" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "clamp(0.25rem, 4cqw, 0.5rem)", minWidth: 0 }}>
          <div
            className="osa-summary-icon"
            style={{
              width: "clamp(1.25rem, 24cqw, 2.25rem)",
              aspectRatio: "1",
              flexShrink: 0,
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
            <Icon style={{ width: "52%", height: "52%" }} />
          </div>
          <div
            className="osa-summary-label"
            title={label}
            style={{
              minWidth: 0,
              overflowWrap: "anywhere",
              textAlign: "right",
              lineHeight: 1.2,
              fontSize: "clamp(0.5rem, 9.5cqw, 0.6875rem)",
              color: theme.colors.textSecondary,
              fontWeight: 500,
              letterSpacing: "clamp(0px, 0.5cqw, 0.3px)",
              textTransform: "uppercase",
              fontFamily: theme.typography.fontFamily,
            }}
          >
            {label}
          </div>
        </div>

        <div className="osa-summary-bottom-row" style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: "clamp(0.25rem, 4cqw, 0.5rem)", minWidth: 0 }}>
          <div className="osa-summary-value" style={{
            fontSize: "clamp(1rem, 16cqw, 1.625rem)",
            fontWeight: 700,
            lineHeight: 1.2,
            minWidth: 0,
            overflowWrap: "anywhere",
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
                padding: "0.25em 0.5em",
                borderRadius: 4,
                background: trendPositive ? "rgba(0,255,156,0.12)" : "rgba(255,59,59,0.12)",
                color: trendPositive ? theme.colors.success : theme.colors.danger,
                fontSize: "clamp(0.5625rem, 7.5cqw, 0.6875rem)",
                fontWeight: 700,
                textAlign: "center",
                fontFamily: theme.typography.fontFamily,
              }}
            >
              {trend}
            </div>
          )}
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

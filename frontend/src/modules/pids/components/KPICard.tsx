/**
 * Compact KPI card used across the Dashboard.
 * Matches the platform's dark C4ISR surface style.
 */
import { useTheme } from "../../../context/ThemeContext";
import type { PIDSKPIStat } from "../api";

const TONE_COLOR: Record<string, string> = {
  healthy: "#4dd884",
  warning: "#ffc74a",
  critical: "#ff5a5a",
  neutral: "#8fc7ff",
};

export default function KPICard({ stat }: { stat: PIDSKPIStat }) {
  const { theme } = useTheme();
  const accent = TONE_COLOR[stat.tone] ?? TONE_COLOR.neutral;

  return (
    <div
      title={stat.tooltip}
      style={{
        background: theme.colors.surface,
        border: `1px solid ${theme.colors.border}`,
        borderRadius: 8,
        padding: "14px 16px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        minHeight: 96,
        position: "relative",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          bottom: 0,
          width: 3,
          background: accent,
          opacity: 0.9,
        }}
      />
      <div
        style={{
          fontSize: 10,
          letterSpacing: 1.4,
          fontWeight: 600,
          color: theme.colors.textSecondary ?? "#8fa0b8",
          textTransform: "uppercase",
        }}
      >
        {stat.label}
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
        <div
          style={{
            fontSize: 26,
            lineHeight: 1,
            fontWeight: 700,
            color: accent,
            fontFamily: "'IBM Plex Mono', 'JetBrains Mono', monospace",
          }}
        >
          {typeof stat.value === "number" ? stat.value.toLocaleString() : stat.value}
        </div>
        {stat.delta !== null && stat.delta !== undefined && (
          <div
            style={{
              fontSize: 11,
              color: accent,
              opacity: 0.8,
            }}
          >
            {stat.delta > 0 ? "+" : ""}
            {stat.delta}
          </div>
        )}
      </div>
    </div>
  );
}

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
        borderRadius: 6,
        padding: "5px 8px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: 2,
        minHeight: 42,
        height: "100%",
        boxSizing: "border-box",
        position: "relative",
        overflow: "hidden",
        transition: "all 150ms ease",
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
          fontSize: 9,
          letterSpacing: "0.08em",
          fontWeight: 600,
          color: theme.colors.textSecondary ?? "#8fa0b8",
          textTransform: "uppercase",
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
          paddingLeft: 2,
        }}
      >
        {stat.label}
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 6, paddingLeft: 2 }}>
        <div
          style={{
            fontSize: typeof stat.value === "string" ? 12 : 18,
            lineHeight: 1.1,
            fontWeight: 700,
            color: accent,
            fontFamily: "'IBM Plex Mono', 'JetBrains Mono', monospace",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {typeof stat.value === "number" ? stat.value.toLocaleString() : stat.value}
        </div>
        {stat.delta !== null && stat.delta !== undefined && (
          <div
            style={{
              fontSize: 10,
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

/**
 * Colored status pill.
 * Operational palette: healthy → green, warning → yellow,
 * alarm → red, offline → gray.
 */
import type { PIDSHealthStatus } from "../api";

const COLORS: Record<string, { bg: string; fg: string; dot: string }> = {
  healthy:     { bg: "rgba(50,200,110,0.10)", fg: "#4dd884", dot: "#4dd884" },
  connected:   { bg: "rgba(50,200,110,0.10)", fg: "#4dd884", dot: "#4dd884" },
  warning:     { bg: "rgba(255,180,0,0.10)",  fg: "#ffc74a", dot: "#ffc74a" },
  reconnecting:{ bg: "rgba(255,180,0,0.10)",  fg: "#ffc74a", dot: "#ffc74a" },
  connecting:  { bg: "rgba(255,180,0,0.10)",  fg: "#ffc74a", dot: "#ffc74a" },
  alarm:       { bg: "rgba(255,72,72,0.12)",  fg: "#ff6a6a", dot: "#ff6a6a" },
  disconnected:{ bg: "rgba(255,72,72,0.12)",  fg: "#ff6a6a", dot: "#ff6a6a" },
  offline:     { bg: "rgba(120,120,140,0.12)", fg: "#8f97a8", dot: "#8f97a8" },
  maintenance: { bg: "rgba(180,120,255,0.12)", fg: "#c9a5ff", dot: "#c9a5ff" },
  active:      { bg: "rgba(255,72,72,0.12)",  fg: "#ff6a6a", dot: "#ff6a6a" },
  acknowledged:{ bg: "rgba(255,180,0,0.10)",  fg: "#ffc74a", dot: "#ffc74a" },
  cleared:     { bg: "rgba(50,200,110,0.10)", fg: "#4dd884", dot: "#4dd884" },
};

export default function StatusPill({
  status,
  label,
}: {
  status: PIDSHealthStatus | string;
  label?: string;
}) {
  const key = String(status).toLowerCase();
  const c = COLORS[key] ?? COLORS.offline;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "2px 8px",
        fontSize: 10,
        fontWeight: 600,
        letterSpacing: 0.5,
        borderRadius: 999,
        background: c.bg,
        color: c.fg,
        textTransform: "uppercase",
        whiteSpace: "nowrap",
        flexShrink: 0,
      }}
    >
      <span
        style={{
          width: 6,
          height: 6,
          borderRadius: 999,
          background: c.dot,
          boxShadow: `0 0 6px ${c.dot}`,
        }}
      />
      {label ?? key}
    </span>
  );
}

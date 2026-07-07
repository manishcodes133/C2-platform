/**
 * Colored severity chip matching the operational palette
 * (Green / Yellow / Orange / Red / Gray).
 */
import type { PIDSAlarmSeverity } from "../api";

const COLORS: Record<PIDSAlarmSeverity, { bg: string; fg: string; border: string }> = {
  CRITICAL: { bg: "rgba(255,64,64,0.15)", fg: "#ff5a5a", border: "rgba(255,64,64,0.5)" },
  MAJOR:    { bg: "rgba(255,140,0,0.15)", fg: "#ffb03a", border: "rgba(255,140,0,0.5)" },
  MINOR:    { bg: "rgba(255,204,0,0.12)", fg: "#ffd54a", border: "rgba(255,204,0,0.45)" },
  WARNING:  { bg: "rgba(255,204,0,0.10)", fg: "#f0c14b", border: "rgba(255,204,0,0.35)" },
  INFORMATION: { bg: "rgba(120,200,255,0.10)", fg: "#8fc7ff", border: "rgba(120,200,255,0.4)" },
};

export default function SeverityBadge({ severity }: { severity: PIDSAlarmSeverity }) {
  const c = COLORS[severity] ?? COLORS.INFORMATION;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        padding: "2px 8px",
        fontSize: 11,
        fontWeight: 600,
        letterSpacing: 0.6,
        borderRadius: 4,
        background: c.bg,
        color: c.fg,
        border: `1px solid ${c.border}`,
        textTransform: "uppercase",
      }}
    >
      {severity}
    </span>
  );
}

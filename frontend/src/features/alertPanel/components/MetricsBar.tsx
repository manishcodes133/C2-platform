import { useContext, useMemo } from "react";
import { ThemeContext } from "../../../context/ThemeContext";
import { useAlertStore } from "../store/alertStore";

function getUI(isDark: boolean) {
  return {
    isDark,

    bg: isDark ? "#020617" : "#ffffff",

    cardBg: isDark
      ? "linear-gradient(180deg, rgba(15,23,42,0.92), rgba(2,6,23,0.96))"
      : "linear-gradient(180deg, #ffffff, #f8fafc)",

    border: isDark
      ? "1px solid rgba(56,189,248,0.14)"
      : "1px solid rgba(15,23,42,0.08)",

    shadow: isDark
      ? "0 0 24px rgba(14,165,233,0.08)"
      : "0 8px 24px rgba(15,23,42,0.08)",

    text: isDark ? "#e5eefc" : "#0f172a",

    muted: isDark ? "#94a3b8" : "#475569",

    innerGlow: isDark
      ? "inset 0 1px 0 rgba(255,255,255,0.03)"
      : "inset 0 1px 0 rgba(255,255,255,0.8)",
  };
}

export default function MetricsBar() {
  const theme = useContext(ThemeContext);
  const isDark = theme?.mode !== "light";

  const ui = getUI(isDark);

  const alerts = useAlertStore((s) => s.alerts);

  const metrics = useMemo(() => {
    const total = alerts.length;

    const critical = alerts.filter((a) => a.severity?.toLowerCase() === "critical").length;
    const high = alerts.filter((a) => a.severity?.toLowerCase() === "high").length;
    const medium = alerts.filter((a) => a.severity?.toLowerCase() === "medium").length;
    const low = alerts.filter((a) => a.severity?.toLowerCase() === "low").length;

    return { total, critical, high, medium, low };
  }, [alerts]);

  const metricBox = (
    label: string,
    value: string,
    color: string,
    glow: string
  ) => (
    <div
      style={{
        flex: 1,
        minWidth: 0,

        background: ui.cardBg,

        border: ui.border,

        borderRadius: 14,

        padding: "14px 16px",

        position: "relative",

        overflow: "hidden",

        boxShadow: `${ui.shadow}, ${ui.innerGlow}`,

        transition: "all 0.25s ease",
      }}
    >
      {/* TOP GLOW LINE */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 2,
          background: glow,
          opacity: 0.9,
        }}
      />

      {/* BACKGROUND GLOW */}
      <div
        style={{
          position: "absolute",
          right: -25,
          top: -25,
          width: 90,
          height: 90,
          borderRadius: "50%",
          background: glow,
          opacity: isDark ? 0.08 : 0.06,
          filter: "blur(22px)",
        }}
      />

      <div
        style={{
          position: "relative",
          zIndex: 1,
        }}
      >
        <div
          style={{
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: "0.8px",
            color: ui.muted,
            marginBottom: 10,
          }}
        >
          {label}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div
            style={{
              fontSize: 26,
              fontWeight: 900,
              color,
              lineHeight: 1,
            }}
          >
            {value}
          </div>

          <div
            style={{
              width: 10,
              height: 10,
              borderRadius: "50%",
              background: color,
              boxShadow: `0 0 14px ${color}`,
              flexShrink: 0,
            }}
          />
        </div>
      </div>
    </div>
  );

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
        gap: 14,
        width: "100%",
      }}
    >
      {metricBox(
        "TOTAL ALERTS",
        String(metrics.total),
        "#38bdf8",
        "linear-gradient(90deg, #0284c7, #38bdf8)"
      )}

      {metricBox(
        "CRITICAL",
        String(metrics.critical),
        "#ef4444",
        "linear-gradient(90deg, #b91c1c, #ef4444)"
      )}

      {metricBox(
        "HIGH",
        String(metrics.high),
        "#f59e0b",
        "linear-gradient(90deg, #d97706, #f59e0b)"
      )}

      {metricBox(
        "MEDIUM",
        String(metrics.medium),
        "#eab308",
        "linear-gradient(90deg, #ca8a04, #eab308)"
      )}

      {metricBox(
        "LOW",
        String(metrics.low),
        "#22c55e",
        "linear-gradient(90deg, #15803d, #22c55e)"
      )}
    </div>
  );
}
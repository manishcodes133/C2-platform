import { useAlertStore } from "../store/alertStore";
import { useMemo } from "react";

export default function MetricsBar() {
  const alerts = useAlertStore((s) => s.alerts);

  const metrics = useMemo(() => {
    const total = alerts.length;

    const critical = alerts.filter((a) => a.severity === "critical").length;
    const high = alerts.filter((a) => a.severity === "high").length;
    const medium = alerts.filter((a) => a.severity === "medium").length;
    const low = alerts.filter((a) => a.severity === "low").length;

    return { total, critical, high, medium, low };
  }, [alerts]);

  const box = (label: string, value: string, color: string) => (
    <div
      style={{
        flex: 1,
        background: "rgba(255,255,255,0.04)",
        padding: 12,
        borderRadius: 12,
        border: "1px solid rgba(255,255,255,0.05)",
      }}
    >
      <div style={{ fontSize: 12, color: "#aaa" }}>{label}</div>
      <div style={{ fontSize: 18, color }}>{value}</div>
    </div>
  );

  return (
    <div style={{ display: "flex", gap: 12 }}>
      {box("TOTAL", String(metrics.total), "#0af")}
      {box("CRITICAL", String(metrics.critical), "red")}
      {box("HIGH", String(metrics.high), "orange")}
      {box("MEDIUM", String(metrics.medium), "yellow")}
      {box("LOW", String(metrics.low), "green")}
    </div>
  );
}
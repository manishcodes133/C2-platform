import React from "react";
import type { Asset, Vehicle, Person, TrackingAlert } from "../useTrackingData";

const C = { bg: "#04080f", border: "#0e2a45", muted: "#8ba3c0", cyan: "#00e5ff" };

interface Props { assets: Asset[]; vehicles: Vehicle[]; people: Person[]; alerts: TrackingAlert[] }

export default function TrackingAnalytics({ assets, vehicles, people, alerts }: Props) {
  const stats = [
    { label: "TOTAL ASSETS",    value: assets.length,                                          color: "#facc15" },
    { label: "ACTIVE ASSETS",   value: assets.filter((a) => a.status === "ACTIVE").length,     color: "#4ade80" },
    { label: "LOST ASSETS",     value: assets.filter((a) => a.status === "LOST").length,       color: "#ef4444" },
    { label: "VEHICLES",        value: vehicles.length,                                         color: "#4ade80" },
    { label: "MOVING",          value: vehicles.filter((v) => v.status === "MOVING").length,   color: "#4ade80" },
    { label: "OVERSPEED",       value: vehicles.filter((v) => v.status === "OVERSPEED").length,color: "#ef4444" },
    { label: "PERSONNEL",       value: people.length,                                           color: "#60a5fa" },
    { label: "SAFE",            value: people.filter((p) => p.status === "SAFE").length,       color: "#4ade80" },
    { label: "SOS ACTIVE",      value: people.filter((p) => p.sosActive).length,               color: "#ef4444" },
    { label: "TOTAL ALERTS",    value: alerts.length,                                           color: "#fbbf24" },
    { label: "CRITICAL",        value: alerts.filter((a) => a.severity === "CRITICAL").length, color: "#ef4444" },
    { label: "AVG VEHICLE SPD", value: vehicles.length ? Math.round(vehicles.reduce((s, v) => s + v.speed, 0) / vehicles.length) + " km/h" : "—", color: "#4ade80" },
  ];

  // AI insights
  const insights: string[] = [];
  const overspeedVeh = vehicles.filter((v) => v.status === "OVERSPEED");
  if (overspeedVeh.length) insights.push(`${overspeedVeh.map((v) => v.id).join(", ")} exceeding speed limit`);
  const lowBattPeople = people.filter((p) => p.battery < 20);
  if (lowBattPeople.length) insights.push(`${lowBattPeople.map((p) => p.id).join(", ")} critical battery`);
  const sosP = people.filter((p) => p.sosActive);
  if (sosP.length) insights.push(`SOS active: ${sosP.map((p) => p.name).join(", ")}`);
  const lostAssets = assets.filter((a) => a.status === "LOST");
  if (lostAssets.length) insights.push(`Asset lost: ${lostAssets.map((a) => a.id).join(", ")}`);

  return (
    <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ padding: "8px 14px", borderBottom: `1px solid ${C.border}`, background: "rgba(0,229,255,0.04)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: C.cyan, boxShadow: `0 0 6px ${C.cyan}` }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: "#e0f7ff", letterSpacing: "1px", fontFamily: "'Inter', system-ui" }}>ANALYTICS + AI INSIGHTS</span>
      </div>

      {/* Stats grid */}
      <div style={{ padding: "10px 12px", borderBottom: `1px solid ${C.border}`, display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
        {stats.map(({ label, value, color }) => (
          <div key={label} style={{ background: "rgba(11,26,46,0.5)", borderRadius: 6, padding: "6px 8px", border: `1px solid ${C.border}` }}>
            <div style={{ fontSize: 16, fontWeight: 700, color, lineHeight: 1 }}>{value}</div>
            <div style={{ fontSize: 8, color: C.muted, marginTop: 2, letterSpacing: "0.4px" }}>{label}</div>
          </div>
        ))}
      </div>

      {/* AI insights */}
      <div style={{ flex: 1, overflowY: "auto", padding: "8px 12px" }}>
        <div style={{ fontSize: 9, fontWeight: 700, color: C.muted, letterSpacing: "0.8px", marginBottom: 6 }}>AI ANOMALY DETECTION</div>
        {insights.length === 0 && <div style={{ fontSize: 11, color: "#4ade80" }}>All systems nominal</div>}
        {insights.map((ins, i) => (
          <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 6, padding: "5px 8px", borderRadius: 5, marginBottom: 4, background: "rgba(239,68,68,0.06)", border: "1px solid rgba(239,68,68,0.2)" }}>
            <span style={{ color: "#ef4444", fontSize: 11, flexShrink: 0 }}>⚠</span>
            <span style={{ fontSize: 11, color: "#fca5a5" }}>{ins}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

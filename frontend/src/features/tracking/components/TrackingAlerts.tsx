import React from "react";
import type { TrackingAlert } from "../useTrackingData";

const C = { bg: "#04080f", border: "#0e2a45", muted: "#8ba3c0" };
const SEV_COLOR: Record<string, string> = { LOW: "#4ade80", MEDIUM: "#fbbf24", HIGH: "#f97316", CRITICAL: "#ef4444" };
const TYPE_ICON: Record<string, string> = { OVERSPEED: "🚨", GEOFENCE_BREACH: "🔴", SOS: "🆘", ASSET_MOVED: "📦", OFFLINE: "📵", BATTERY_LOW: "🔋" };

interface Props { alerts: TrackingAlert[] }

export default function TrackingAlerts({ alerts }: Props) {
  return (
    <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ padding: "8px 14px", borderBottom: `1px solid ${C.border}`, background: "rgba(239,68,68,0.04)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: "#ef4444", boxShadow: "0 0 6px #ef4444", animation: alerts.some((a) => a.severity === "CRITICAL") ? "adBlink 0.6s ease-in-out infinite" : "none" }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: "#e0f7ff", letterSpacing: "1px", fontFamily: "'Inter', system-ui" }}>REAL-TIME ALERTS</span>
        <span style={{ marginLeft: "auto", fontSize: 10, color: C.muted }}>{alerts.length} events</span>
      </div>
      <div style={{ flex: 1, overflowY: "auto" }}>
        {alerts.length === 0 && <div style={{ padding: 16, textAlign: "center", color: C.muted, fontSize: 11 }}>No alerts</div>}
        {alerts.map((a) => {
          const sc = SEV_COLOR[a.severity];
          return (
            <div key={a.id} style={{ display: "flex", alignItems: "flex-start", gap: 8, padding: "6px 12px", borderBottom: `1px solid rgba(14,42,69,0.4)`, background: a.severity === "CRITICAL" ? "rgba(239,68,68,0.04)" : "transparent" }}>
              <span style={{ fontSize: 13, flexShrink: 0, marginTop: 1 }}>{TYPE_ICON[a.type] ?? "⚠"}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 2 }}>
                  <span style={{ fontSize: 9, fontWeight: 700, color: sc, background: `${sc}18`, border: `1px solid ${sc}30`, padding: "0 5px", borderRadius: 3 }}>{a.severity}</span>
                  <span style={{ fontSize: 9, color: C.muted, fontFamily: "monospace" }}>{a.time}</span>
                  <span style={{ fontSize: 9, color: "#7dd3fc" }}>{a.entityId}</span>
                </div>
                <div style={{ fontSize: 11, color: "#d0e8f8", lineHeight: 1.4 }}>{a.message}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

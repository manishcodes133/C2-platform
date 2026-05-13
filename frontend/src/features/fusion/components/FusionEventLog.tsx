import React from "react";
import type { FusionEvent } from "../fusionEngine";

const C = { bg: "#04080f", border: "#0e2a45", muted: "#8ba3c0" };
const SEV_COLOR: Record<string, string> = { LOW: "#4ade80", MEDIUM: "#fbbf24", HIGH: "#f97316", CRITICAL: "#ef4444" };
const EVT_ICON: Record<string, string>  = { DETECTION: "📡", UPGRADE: "⬆", LOCK: "🔒", JAMMER: "⚡", LOST: "📵", FRIENDLY_CLEAR: "✅" };

interface Props { events: FusionEvent[] }

export default function FusionEventLog({ events }: Props) {
  return (
    <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ padding: "8px 14px", borderBottom: `1px solid ${C.border}`, background: "rgba(0,229,255,0.04)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: "#a78bfa", boxShadow: "0 0 6px #a78bfa" }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: "#e0f7ff", letterSpacing: "1px", fontFamily: "'Inter', system-ui" }}>FUSION EVENT LOG</span>
        <span style={{ marginLeft: "auto", fontSize: 9, color: C.muted }}>{events.length} events</span>
      </div>
      <div style={{ flex: 1, overflowY: "auto" }}>
        {events.length === 0 && <div style={{ padding: 16, textAlign: "center", color: C.muted, fontSize: 11 }}>Awaiting fusion events…</div>}
        {events.map((e) => {
          const sc = SEV_COLOR[e.severity];
          return (
            <div key={e.id} style={{ display: "flex", alignItems: "flex-start", gap: 7, padding: "5px 12px", borderBottom: `1px solid rgba(14,42,69,0.4)`, background: e.severity === "CRITICAL" ? "rgba(239,68,68,0.04)" : "transparent" }}>
              <span style={{ fontSize: 12, flexShrink: 0, marginTop: 1 }}>{EVT_ICON[e.eventType] ?? "•"}</span>
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", gap: 6, marginBottom: 1 }}>
                  <span style={{ fontSize: 9, fontWeight: 700, color: sc, background: `${sc}18`, border: `1px solid ${sc}30`, padding: "0 5px", borderRadius: 3 }}>{e.severity}</span>
                  <span style={{ fontSize: 9, color: C.muted, fontFamily: "monospace" }}>{e.time}</span>
                  <span style={{ fontSize: 9, color: "#7dd3fc" }}>{e.targetId}</span>
                </div>
                <div style={{ fontSize: 11, color: "#d0e8f8" }}>{e.message}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

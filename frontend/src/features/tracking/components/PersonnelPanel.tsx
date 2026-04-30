import React from "react";
import type { Person } from "../useTrackingData";

const C = { bg: "#04080f", border: "#0e2a45", muted: "#8ba3c0" };
const STATUS_COLOR: Record<string, string> = { SAFE: "#4ade80", IN_DANGER: "#f97316", SOS: "#ef4444", OFFLINE: "#8ba3c0" };
const ROLE_ICON: Record<string, string> = { soldier: "🪖", officer: "⭐", medic: "🏥", engineer: "🔧" };

interface Props { people: Person[]; onSOS: (id: string) => void; onClearSOS: (id: string) => void }

export default function PersonnelPanel({ people, onSOS, onClearSOS }: Props) {
  const safe    = people.filter((p) => p.status === "SAFE").length;
  const danger  = people.filter((p) => p.status === "IN_DANGER" || p.status === "SOS").length;
  const sosActive = people.filter((p) => p.sosActive).length;

  return (
    <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ padding: "8px 14px", borderBottom: `1px solid ${C.border}`, background: "rgba(96,165,250,0.04)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: "#60a5fa", boxShadow: "0 0 6px #60a5fa" }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: "#e0f7ff", letterSpacing: "1px", fontFamily: "'Inter', system-ui" }}>PERSONNEL TRACKING</span>
        <div style={{ marginLeft: "auto", display: "flex", gap: 10 }}>
          <span style={{ fontSize: 10, color: "#4ade80" }}>{safe} SAFE</span>
          {danger > 0 && <span style={{ fontSize: 10, color: "#f97316" }}>{danger} DANGER</span>}
          {sosActive > 0 && <span style={{ fontSize: 10, color: "#ef4444", fontWeight: 700, animation: "adBlink 0.5s ease-in-out infinite" }}>SOS x{sosActive}</span>}
        </div>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: 8 }}>
        {people.map((p) => {
          const sc = STATUS_COLOR[p.status];
          return (
            <div key={p.id} style={{ padding: "8px 10px", borderRadius: 7, marginBottom: 6, border: `1px solid ${p.sosActive ? "#ef444460" : sc + "30"}`, background: p.sosActive ? "rgba(239,68,68,0.08)" : `${sc}08`, boxShadow: p.sosActive ? "0 0 12px rgba(239,68,68,0.2)" : "none" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                <span style={{ fontSize: 14 }}>{ROLE_ICON[p.role]}</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: "#60a5fa", fontFamily: "monospace" }}>{p.id}</span>
                {p.sosActive && <span style={{ fontSize: 9, fontWeight: 700, color: "#ef4444", background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.4)", padding: "1px 6px", borderRadius: 4, animation: "adBlink 0.5s ease-in-out infinite" }}>SOS</span>}
                <span style={{ marginLeft: "auto", fontSize: 9, fontWeight: 700, color: sc, background: `${sc}18`, border: `1px solid ${sc}40`, padding: "1px 6px", borderRadius: 4 }}>{p.status}</span>
              </div>
              <div style={{ fontSize: 11, color: "#d0e8f8", marginBottom: 4 }}>{p.name} · <span style={{ color: C.muted }}>{p.role}</span></div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "2px 8px", fontSize: 10, color: C.muted, marginBottom: 5 }}>
                <span>Lat: <b style={{ color: "#d0e8f8" }}>{p.lat.toFixed(4)}</b></span>
                <span>Lon: <b style={{ color: "#d0e8f8" }}>{p.lon.toFixed(4)}</b></span>
                <span>Batt: <b style={{ color: p.battery < 20 ? "#ef4444" : "#4ade80" }}>{p.battery.toFixed(0)}%</b></span>
                <span>Last: <b style={{ color: "#d0e8f8" }}>{p.lastActivity}</b></span>
              </div>
              {/* Battery bar */}
              <div style={{ height: 3, borderRadius: 2, background: "rgba(255,255,255,0.06)", marginBottom: 6 }}>
                <div style={{ height: "100%", width: `${p.battery}%`, background: p.battery < 20 ? "#ef4444" : "#60a5fa", borderRadius: 2 }} />
              </div>
              {/* SOS buttons */}
              <div style={{ display: "flex", gap: 5 }}>
                {!p.sosActive ? (
                  <button onClick={() => onSOS(p.id)} style={{ flex: 1, padding: "4px 0", borderRadius: 5, border: "1px solid rgba(239,68,68,0.4)", background: "rgba(239,68,68,0.1)", color: "#ef4444", fontSize: 9, fontWeight: 700, cursor: "pointer" }}>TRIGGER SOS</button>
                ) : (
                  <button onClick={() => onClearSOS(p.id)} style={{ flex: 1, padding: "4px 0", borderRadius: 5, border: "1px solid rgba(74,222,128,0.4)", background: "rgba(74,222,128,0.1)", color: "#4ade80", fontSize: 9, fontWeight: 700, cursor: "pointer" }}>CLEAR SOS</button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

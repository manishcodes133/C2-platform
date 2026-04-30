import React from "react";
import type { Asset } from "../useTrackingData";

const C = { bg: "#04080f", border: "#0e2a45", muted: "#8ba3c0" };
const STATUS_COLOR: Record<string, string> = { ACTIVE: "#4ade80", IDLE: "#fbbf24", LOST: "#ef4444" };
const TYPE_ICON: Record<string, string> = { equipment: "⚙", container: "📦", device: "📡" };

interface Props { assets: Asset[] }

export default function AssetPanel({ assets }: Props) {
  const active = assets.filter((a) => a.status === "ACTIVE").length;
  const lost   = assets.filter((a) => a.status === "LOST").length;

  return (
    <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ padding: "8px 14px", borderBottom: `1px solid ${C.border}`, background: "rgba(250,204,21,0.04)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: "#facc15", boxShadow: "0 0 6px #facc15" }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: "#e0f7ff", letterSpacing: "1px", fontFamily: "'Inter', system-ui" }}>ASSET TRACKING</span>
        <div style={{ marginLeft: "auto", display: "flex", gap: 10 }}>
          <span style={{ fontSize: 10, color: "#4ade80" }}>{active} ACTIVE</span>
          {lost > 0 && <span style={{ fontSize: 10, color: "#ef4444", animation: "adBlink 1s ease-in-out infinite" }}>{lost} LOST</span>}
        </div>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: 8 }}>
        {assets.map((a) => {
          const sc = STATUS_COLOR[a.status];
          return (
            <div key={a.id} style={{ padding: "8px 10px", borderRadius: 7, marginBottom: 6, border: `1px solid ${sc}30`, background: `${sc}08` }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                <span style={{ fontSize: 14 }}>{TYPE_ICON[a.type]}</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: "#facc15", fontFamily: "monospace" }}>{a.id}</span>
                <span style={{ marginLeft: "auto", fontSize: 9, fontWeight: 700, color: sc, background: `${sc}18`, border: `1px solid ${sc}40`, padding: "1px 6px", borderRadius: 4 }}>{a.status}</span>
              </div>
              <div style={{ fontSize: 11, color: "#d0e8f8", marginBottom: 3 }}>{a.name}</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "2px 8px", fontSize: 10, color: C.muted }}>
                <span>Lat: <b style={{ color: "#d0e8f8" }}>{a.lat.toFixed(4)}</b></span>
                <span>Lon: <b style={{ color: "#d0e8f8" }}>{a.lon.toFixed(4)}</b></span>
                {a.battery !== undefined && <span>Batt: <b style={{ color: a.battery < 20 ? "#ef4444" : "#4ade80" }}>{a.battery}%</b></span>}
                <span>Seen: <b style={{ color: "#d0e8f8" }}>{a.lastSeen}</b></span>
              </div>
              {a.battery !== undefined && (
                <div style={{ marginTop: 5, height: 3, borderRadius: 2, background: "rgba(255,255,255,0.06)" }}>
                  <div style={{ height: "100%", width: `${a.battery}%`, background: a.battery < 20 ? "#ef4444" : "#4ade80", borderRadius: 2 }} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

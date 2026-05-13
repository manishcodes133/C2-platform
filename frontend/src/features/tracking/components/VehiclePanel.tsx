import React from "react";
import type { Vehicle } from "../useTrackingData";

const C = { bg: "#04080f", border: "#0e2a45", muted: "#8ba3c0" };
const STATUS_COLOR: Record<string, string> = { MOVING: "#4ade80", STOPPED: "#fbbf24", OVERSPEED: "#ef4444", OFFLINE: "#8ba3c0" };
const TYPE_ICON: Record<string, string> = { truck: "🚛", jeep: "🚙", drone_carrier: "🚐", ambulance: "🚑" };

interface Props { vehicles: Vehicle[] }

export default function VehiclePanel({ vehicles }: Props) {
  const moving    = vehicles.filter((v) => v.status === "MOVING").length;
  const overspeed = vehicles.filter((v) => v.status === "OVERSPEED").length;

  return (
    <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ padding: "8px 14px", borderBottom: `1px solid ${C.border}`, background: "rgba(74,222,128,0.04)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: "#4ade80", boxShadow: "0 0 6px #4ade80" }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: "#e0f7ff", letterSpacing: "1px", fontFamily: "'Inter', system-ui" }}>VEHICLE TRACKING</span>
        <div style={{ marginLeft: "auto", display: "flex", gap: 10 }}>
          <span style={{ fontSize: 10, color: "#4ade80" }}>{moving} MOVING</span>
          {overspeed > 0 && <span style={{ fontSize: 10, color: "#ef4444", animation: "adBlink 0.6s ease-in-out infinite" }}>{overspeed} OVERSPEED</span>}
        </div>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: 8 }}>
        {vehicles.map((v) => {
          const sc = STATUS_COLOR[v.status];
          return (
            <div key={v.id} style={{ padding: "8px 10px", borderRadius: 7, marginBottom: 6, border: `1px solid ${sc}30`, background: `${sc}08` }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                <span style={{ fontSize: 14 }}>{TYPE_ICON[v.type]}</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: "#4ade80", fontFamily: "monospace" }}>{v.id}</span>
                <span style={{ marginLeft: "auto", fontSize: 9, fontWeight: 700, color: sc, background: `${sc}18`, border: `1px solid ${sc}40`, padding: "1px 6px", borderRadius: 4 }}>{v.status}</span>
              </div>
              <div style={{ fontSize: 11, color: "#d0e8f8", marginBottom: 4 }}>{v.name}</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "2px 8px", fontSize: 10, color: C.muted }}>
                <span>Speed: <b style={{ color: v.speed > 100 ? "#ef4444" : "#4ade80" }}>{v.speed.toFixed(0)} km/h</b></span>
                <span>Hdg: <b style={{ color: "#d0e8f8" }}>{v.heading}°</b></span>
                <span>Lat: <b style={{ color: "#d0e8f8" }}>{v.lat.toFixed(4)}</b></span>
                <span>Lon: <b style={{ color: "#d0e8f8" }}>{v.lon.toFixed(4)}</b></span>
              </div>
              {/* Fuel bar */}
              <div style={{ marginTop: 5 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: C.muted, marginBottom: 2 }}>
                  <span>FUEL</span><span style={{ color: v.fuel < 20 ? "#ef4444" : "#d0e8f8" }}>{v.fuel.toFixed(0)}%</span>
                </div>
                <div style={{ height: 3, borderRadius: 2, background: "rgba(255,255,255,0.06)" }}>
                  <div style={{ height: "100%", width: `${v.fuel}%`, background: v.fuel < 20 ? "#ef4444" : v.fuel < 40 ? "#fbbf24" : "#4ade80", borderRadius: 2, transition: "width 0.5s" }} />
                </div>
              </div>
              {/* Speed bar */}
              <div style={{ marginTop: 4 }}>
                <div style={{ height: 3, borderRadius: 2, background: "rgba(255,255,255,0.06)" }}>
                  <div style={{ height: "100%", width: `${Math.min(100, v.speed / 1.3)}%`, background: v.speed > 100 ? "#ef4444" : "#4ade80", borderRadius: 2, transition: "width 0.4s" }} />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

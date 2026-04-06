import React from "react";
import { useDFContext } from "../context/DFContext";
import { systemColor } from "../utils/triangulation";

const C = {
  bg: "#060d1a", card: "#0b1a2e", border: "#0e2a45",
  text: "#e2f0ff", muted: "#8ba3c0",
};

export default function DFDevicePanel() {
  const { systemIds, selectedSystems, toggleSystem, selectAll, rfData, wsStatus, latestBySystem } = useDFContext();

  const wsColor = wsStatus === "live" ? "#4ade80" : wsStatus === "connecting" ? "#fbbf24" : "#f87171";
  const wsLabel = wsStatus === "live" ? "LIVE" : wsStatus === "connecting" ? "CONNECTING" : "OFFLINE";

  return (
    <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 10, display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>

      {/* Header */}
      <div style={{ padding: "10px 14px", borderBottom: `1px solid ${C.border}`, background: "rgba(0,229,255,0.04)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 6, height: 6, borderRadius: "50%", background: wsColor, boxShadow: `0 0 6px ${wsColor}` }} />
        <span style={{ fontSize: 11, fontWeight: 600, color: "#e0f7ff", letterSpacing: "0.8px", fontFamily: "'Inter', system-ui, sans-serif" }}>
          DF DEVICES
        </span>
        <span style={{ marginLeft: "auto", fontSize: 9, fontWeight: 700, color: wsColor, fontFamily: "monospace" }}>{wsLabel}</span>
      </div>

      {/* Select All / Clear */}
      <div style={{ padding: "6px 10px", borderBottom: `1px solid ${C.border}`, display: "flex", gap: 6 }}>
        <button
          onClick={selectAll}
          style={{
            flex: 1, padding: "4px 0", borderRadius: 5, fontSize: 10, fontWeight: 600, cursor: "pointer",
            border: `1px solid ${selectedSystems.length === 0 ? "rgba(0,229,255,0.5)" : C.border}`,
            background: selectedSystems.length === 0 ? "rgba(0,229,255,0.12)" : "transparent",
            color: selectedSystems.length === 0 ? "#00e5ff" : C.muted,
            fontFamily: "'Inter', system-ui, sans-serif",
          }}
        >
          ALL
        </button>
        {systemIds.map((sid) => {
          const isSelected = selectedSystems.includes(sid);
          const color = systemColor(sid, systemIds);
          const latest = latestBySystem[sid];
          return (
            <button
              key={sid}
              onClick={() => toggleSystem(sid)}
              style={{
                flex: 1, padding: "4px 0", borderRadius: 5, fontSize: 10, fontWeight: 600, cursor: "pointer",
                border: `1px solid ${isSelected ? color : C.border}`,
                background: isSelected ? `${color}18` : "transparent",
                color: isSelected ? color : C.muted,
                fontFamily: "monospace",
                transition: "all 0.15s ease",
              }}
            >
              {sid}
            </button>
          );
        })}
      </div>

      {/* Device list */}
      <div style={{ flex: 1, overflowY: "auto", padding: "8px" }}>
        {systemIds.length === 0 && (
          <div style={{ textAlign: "center", color: C.muted, fontSize: 11, padding: 20, fontFamily: "'Inter', system-ui, sans-serif" }}>
            Waiting for data…
          </div>
        )}
        {systemIds.map((sid) => {
          const isSelected = selectedSystems.length === 0 || selectedSystems.includes(sid);
          const color = systemColor(sid, systemIds);
          const latest = latestBySystem[sid];
          const records = rfData[sid] ?? [];

          return (
            <div
              key={sid}
              onClick={() => toggleSystem(sid)}
              style={{
                padding: "10px 12px", borderRadius: 8, marginBottom: 6, cursor: "pointer",
                border: `1px solid ${isSelected ? color + "60" : C.border}`,
                background: isSelected ? `${color}0d` : C.card,
                opacity: isSelected ? 1 : 0.45,
                transition: "all 0.18s ease",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 5 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: isSelected ? color : C.text, fontFamily: "monospace" }}>
                  {sid}
                </span>
                <span style={{
                  fontSize: 9, fontWeight: 700, color: isSelected ? color : C.muted,
                  background: isSelected ? `${color}18` : "transparent",
                  border: `1px solid ${isSelected ? color + "40" : "transparent"}`,
                  padding: "1px 6px", borderRadius: 8,
                }}>
                  {records.length} REC
                </span>
              </div>

              {latest && (
                <div style={{ fontSize: 10, color: C.muted, display: "flex", flexDirection: "column", gap: 2, fontFamily: "'Inter', system-ui, sans-serif" }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span>FREQ</span>
                    <span style={{ color: isSelected ? "#d0e8f8" : C.muted, fontWeight: 600 }}>{latest.freq.toFixed(1)} MHz</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span>PWR</span>
                    <span style={{ color: latest.power > -75 ? "#4ade80" : latest.power > -85 ? "#fbbf24" : "#f87171", fontWeight: 600 }}>
                      {latest.power.toFixed(0)} dBm
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span>DOA</span>
                    <span style={{ color: isSelected ? "#d0e8f8" : C.muted, fontWeight: 600 }}>{isNaN(latest.doa) ? "—" : `${latest.doa.toFixed(0)}°`}</span>
                  </div>
                  {/* Signal bar */}
                  <div style={{ height: 3, borderRadius: 2, background: "rgba(255,255,255,0.08)", marginTop: 3 }}>
                    <div style={{
                      height: "100%", borderRadius: 2,
                      width: `${Math.max(4, Math.min(100, (latest.power + 110) / 50 * 100))}%`,
                      background: color,
                      transition: "width 0.4s ease",
                    }} />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

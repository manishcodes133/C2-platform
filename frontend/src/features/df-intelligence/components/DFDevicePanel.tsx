import React from "react";
import { useDFContext } from "../context/DFContext";
import { systemColor } from "../utils/triangulation";
import { useTheme } from "../../../context/ThemeContext";

export interface DFRemote {
  id: string;
  label: string;
  location: string;
  clientId: string;
  online: boolean;
}

export const DF_REMOTES: DFRemote[] = [
  { id: "df1", label: "DF1", location: "Bangalore", clientId: "MQBjAHBvc3RncmVzcWw=", online: true  },
  { id: "df2", label: "DF2", location: "Delhi",     clientId: "MQBjAHBvc3RncmVzcWw=", online: true  },
  { id: "df3", label: "DF3", location: "Border",    clientId: "MQBjAHBvc3RncmVzcWw=", online: false },
];

interface Props {
  activeDFs: string[];
  onToggleDF: (id: string) => void;
}

export default function DFDevicePanel({ activeDFs, onToggleDF }: Props) {
  const { systemIds, selectedSystems, toggleSystem, selectAll, rfData, wsStatus, latestBySystem } = useDFContext();
  const { theme } = useTheme();

  const wsColor = wsStatus === "live" ? "#4ade80" : wsStatus === "connecting" ? "#fbbf24" : "#f87171";
  const wsLabel = wsStatus === "live" ? "LIVE" : wsStatus === "connecting" ? "CONNECTING" : "OFFLINE";
  const accentColor = theme.colors.primary;
  const subtleAccent = theme.mode === "dark" ? "rgba(0,229,255,0.04)" : "rgba(37,99,235,0.08)";

  return (
    <div style={{ background: theme.colors.surface, border: `1px solid ${theme.colors.border}`, borderRadius: 10, display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", boxShadow: theme.shadows.sm }}>

      {/* Header */}
      <div style={{ padding: "10px 14px", borderBottom: `1px solid ${theme.colors.border}`, background: subtleAccent, display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 6, height: 6, borderRadius: "50%", background: wsColor, boxShadow: `0 0 6px ${wsColor}` }} />
        <span style={{ fontSize: 11, fontWeight: 600, color: theme.colors.textPrimary, letterSpacing: "0.8px", fontFamily: theme.typography.fontFamily }}>
          DF DEVICES
        </span>
        <span style={{ marginLeft: "auto", fontSize: 9, fontWeight: 700, color: wsColor, fontFamily: "monospace" }}>{wsLabel}</span>
      </div>

      {/* Select All / Clear */}
      <div style={{ padding: "6px 10px", borderBottom: `1px solid ${theme.colors.border}`, display: "flex", gap: 6 }}>
        <button
          onClick={selectAll}
          style={{
            flex: 1, padding: "4px 0", borderRadius: 5, fontSize: 10, fontWeight: 600, cursor: "pointer",
            border: `1px solid ${selectedSystems.length === 0 ? accentColor : theme.colors.border}`,
            background: selectedSystems.length === 0 ? `${accentColor}18` : "transparent",
            color: selectedSystems.length === 0 ? accentColor : theme.colors.textSecondary,
            fontFamily: theme.typography.fontFamily,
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
                border: `1px solid ${isSelected ? color : theme.colors.border}`,
                background: isSelected ? `${color}18` : "transparent",
                color: isSelected ? color : theme.colors.textSecondary,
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
          <div style={{ textAlign: "center", color: theme.colors.textSecondary, fontSize: 11, padding: 20, fontFamily: theme.typography.fontFamily }}>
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
                border: `1px solid ${isSelected ? color + "60" : theme.colors.border}`,
                background: isSelected ? `${color}0d` : theme.colors.surfaceAlt,
                opacity: isSelected ? 1 : 0.45,
                transition: "all 0.18s ease",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 5 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: isSelected ? color : theme.colors.textPrimary, fontFamily: "monospace" }}>
                  {sid}
                </span>
                <span style={{
                  fontSize: 9, fontWeight: 700, color: isSelected ? color : theme.colors.textSecondary,
                  background: isSelected ? `${color}18` : "transparent",
                  border: `1px solid ${isSelected ? color + "40" : "transparent"}`,
                  padding: "1px 6px", borderRadius: 8,
                }}>
                  {records.length} REC
                </span>
              </div>

              {latest && (
                <div style={{ fontSize: 10, color: theme.colors.textSecondary, display: "flex", flexDirection: "column", gap: 2, fontFamily: theme.typography.fontFamily }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span>FREQ</span>
                    <span style={{ color: isSelected ? theme.colors.textPrimary : theme.colors.textSecondary, fontWeight: 600 }}>{latest.freq.toFixed(1)} MHz</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span>PWR</span>
                    <span style={{ color: latest.power > -75 ? "#4ade80" : latest.power > -85 ? "#fbbf24" : "#f87171", fontWeight: 600 }}>
                      {latest.power.toFixed(0)} dBm
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span>DOA</span>
                    <span style={{ color: isSelected ? theme.colors.textPrimary : theme.colors.textSecondary, fontWeight: 600 }}>{isNaN(latest.doa) ? "—" : `${latest.doa.toFixed(0)}°`}</span>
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

      {/* ── DF Systems card ─────────────────────────────────────────────── */}
      <div style={{ flexShrink: 0, borderTop: `1px solid ${C.border}`, padding: 8 }}>
        <div style={{ fontSize: 9, fontWeight: 700, color: C.muted, letterSpacing: "0.8px", marginBottom: 6, paddingLeft: 2, fontFamily: "'Inter', system-ui, sans-serif" }}>
          DF SYSTEMS
        </div>
        {DF_REMOTES.map((sys) => {
          const isActive = activeDFs.includes(sys.id);
          const statusColor = sys.online ? "#4ade80" : "#f87171";
          return (
            <button
              key={sys.id}
              onClick={() => sys.online && onToggleDF(sys.id)}
              title={sys.online ? undefined : "System offline"}
              style={{
                width: "100%", padding: "7px 10px", borderRadius: 6, marginBottom: 4,
                border: `1px solid ${isActive ? "#00e5ff66" : C.border}`,
                background: isActive ? "rgba(0,229,255,0.12)" : C.card,
                color: sys.online ? (isActive ? "#00e5ff" : "#d0e8f8") : C.muted,
                fontSize: 11, fontWeight: 600, cursor: sys.online ? "pointer" : "not-allowed",
                textAlign: "left", fontFamily: "'Inter', system-ui, sans-serif",
                display: "flex", alignItems: "center", gap: 7,
                opacity: sys.online ? 1 : 0.5,
                transition: "all 0.15s ease",
              }}
            >
              {/* Status dot */}
              <div style={{ width: 7, height: 7, borderRadius: "50%", background: statusColor, boxShadow: sys.online ? `0 0 5px ${statusColor}` : "none", flexShrink: 0 }} />
              <span style={{ flex: 1 }}>{sys.label} {sys.location}</span>
              {isActive && (
                <span style={{ fontSize: 8, fontWeight: 700, color: "#00e5ff", background: "rgba(0,229,255,0.15)", border: "1px solid rgba(0,229,255,0.3)", padding: "1px 5px", borderRadius: 4 }}>
                  OPEN
                </span>
              )}
              {!sys.online && (
                <span style={{ fontSize: 8, fontWeight: 700, color: "#f87171" }}>OFFLINE</span>
              )}
            </button>
          );
        })}
        {/* View mode hint */}
        {activeDFs.length > 1 && (
          <div style={{ fontSize: 9, color: C.muted, textAlign: "center", marginTop: 4, fontFamily: "'Inter', system-ui, sans-serif" }}>
            {activeDFs.length} systems · grid view
          </div>
        )}
      </div>
    </div>
  );
}

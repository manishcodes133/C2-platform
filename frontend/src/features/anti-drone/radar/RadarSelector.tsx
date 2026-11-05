/**
 * RadarSelector — checkbox-based multi-radar selection panel
 * Sits inside the left control panel, above the signal sliders.
 */
import React from "react";
import type { RadarNode, SelectionMode } from "./useMultiRadar";
import { getRadarDisplayName } from "./useMultiRadar";

import { useAdTheme } from "../AntiDroneThemeContext";

const C = {
  panel:  "var(--ad-panel)",
  border: "var(--ad-border)",
  cyan:   "var(--ad-accent)",
  text:   "var(--ad-text)",
  muted:  "var(--ad-text-muted)",
};

interface Props {
  radars:      RadarNode[];
  selectedIds: Set<string>;
  selMode:     SelectionMode;
  onToggle:    (id: string) => void;
  onSelectAll: () => void;
  onClearAll:  () => void;
  onSetMode:   (m: SelectionMode) => void;
  radarData?:  Record<string, unknown[]>;
}

export default function RadarSelector({
  radars, selectedIds, selMode, onToggle, onSelectAll, onClearAll, onSetMode, radarData,
}: Props) {
  const { isDark } = useAdTheme();

  const getStatusColor = (status: string) => {
    switch (status) {
      case "LIVE":
      case "CONNECTED":
        return isDark ? "#00FF9C" : "#16a34a";
      case "LISTENING":
      case "CONNECTING":
        return isDark ? "#00E5FF" : "#0284c7";
      case "STANDBY":
        return isDark ? "#FFD700" : "#d97706";
      case "OFFLINE":
      case "DISCONNECTED":
      default:
        return isDark ? "#FF3B3B" : "#dc2626";
    }
  };
  return (
    <div style={{
      background: C.panel, border: `1px solid ${C.border}`, borderRadius: 8,
      overflow: "hidden", flexShrink: 0,
    }}>
      {/* Header */}
      <div style={{
        padding: "8px 12px", borderBottom: `1px solid ${C.border}`,
        background: "rgba(0,229,255,0.06)",
        display: "flex", alignItems: "center", gap: 8,
      }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: C.cyan, boxShadow: `0 0 6px ${C.cyan}` }} />
        <span style={{ fontSize: 12, fontWeight: 700, color: C.text, letterSpacing: "1px" }}>RADAR SYSTEMS</span>
      </div>

      {/* Mode selector */}
      <div style={{ display: "flex", gap: 4, padding: "8px 10px", borderBottom: `1px solid ${C.border}` }}>
        {(["SINGLE", "MULTI", "ALL"] as SelectionMode[]).map((m) => (
          <button key={m} onClick={() => onSetMode(m)} style={{
            flex: 1, padding: "5px 0", borderRadius: 4, fontSize: 10, fontWeight: 700,
            cursor: "pointer", letterSpacing: "0.5px",
            border: `1px solid ${selMode === m ? C.cyan + "90" : C.border}`,
            background: selMode === m ? "rgba(0,229,255,0.15)" : "transparent",
            color: selMode === m ? C.cyan : C.muted,
          }}>{m}</button>
        ))}
      </div>

      {/* Radar list */}
      <div style={{ padding: "8px 10px", display: "flex", flexDirection: "column", gap: 4 }}>
        {radars.map((r) => {
          const isSelected = selectedIds.has(r.id);
          const isOffline  = r.status === "OFFLINE";
          const statusBadgeColor = getStatusColor(r.status);
          return (
            <div
              key={r.id}
              onClick={() => !isOffline && onToggle(r.id)}
              style={{
                display: "flex", alignItems: "center", gap: 8,
                padding: "6px 8px", borderRadius: 6,
                cursor: isOffline ? "not-allowed" : "pointer",
                background: isSelected
                  ? `${r.color}15`
                  : isDark
                    ? "rgba(255,255,255,0.02)"
                    : "rgba(0,0,0,0.02)",
                border: `1px solid ${isSelected ? r.color + "60" : "var(--ad-border-soft, transparent)"}`,
                opacity: isOffline ? 0.45 : 1,
                transition: "all 0.15s ease",
              }}
            >
              {/* Checkbox */}
              <div style={{
                width: 15, height: 15, borderRadius: 3, flexShrink: 0,
                border: `1.5px solid ${isSelected ? r.color : C.muted}`,
                background: isSelected ? r.color : "transparent",
                display: "flex", alignItems: "center", justifyContent: "center",
                boxShadow: isSelected ? `0 0 6px ${r.color}` : "none",
              }}>
                {isSelected && <span style={{ fontSize: 10, color: "#061726", fontWeight: 900, lineHeight: 1 }}>✓</span>}
              </div>

              {/* Name and Port */}
              <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
                <span
                  title={getRadarDisplayName(r.name)}
                  style={{ fontSize: 12, color: isSelected ? r.color : C.text, fontWeight: isSelected ? 800 : 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                >
                  {getRadarDisplayName(r.name)}
                </span>
                {r.port && (
                  <span style={{ fontSize: 10, color: C.muted, fontFamily: "'Roboto Mono', monospace", fontWeight: 600 }}>
                    Port {r.port}
                  </span>
                )}
              </div>

              {/* Target count */}
              {radarData && (
                <span style={{ fontSize: 11, color: isSelected ? r.color : C.muted, fontFamily: "'Roboto Mono', monospace", fontWeight: 800, marginRight: 4 }}>
                  {radarData[r.id]?.length ?? 0}
                </span>
              )}

              {/* Status badge */}
              <span style={{
                fontSize: 9, fontWeight: 800, letterSpacing: "0.5px",
                color: statusBadgeColor,
                background: statusBadgeColor + "18",
                border: `1px solid ${statusBadgeColor}50`,
                padding: "2px 6px", borderRadius: 3,
                fontFamily: "'Roboto Mono', monospace",
                textTransform: "uppercase",
              }}>● {r.status}</span>
            </div>
          );
        })}
      </div>

      {/* Select All / Clear All */}
      <div style={{ display: "flex", gap: 6, padding: "6px 10px 10px" }}>
        <button onClick={onSelectAll} style={{
          flex: 1, padding: "6px 0", borderRadius: 4, fontSize: 10, fontWeight: 700,
          cursor: "pointer", border: `1px solid ${C.cyan}50`,
          background: "rgba(0,229,255,0.08)", color: C.cyan,
        }}>SELECT ALL</button>
        <button onClick={onClearAll} style={{
          flex: 1, padding: "6px 0", borderRadius: 4, fontSize: 10, fontWeight: 700,
          cursor: "pointer", border: `1px solid ${C.border}`,
          background: "transparent", color: C.muted,
        }}>CLEAR</button>
      </div>
    </div>
  );
}

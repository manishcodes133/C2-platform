/**
 * RadarSelector — checkbox-based multi-radar selection panel
 * Sits inside the left control panel, above the signal sliders.
 */
import React from "react";
import type { RadarNode, SelectionMode } from "./useMultiRadar";

const C = {
  panel:  "var(--ad-panel)",
  border: "var(--ad-border)",
  cyan:   "var(--ad-accent)",
  text:   "var(--ad-text)",
  muted:  "var(--ad-text-muted)",
};

const STATUS_COLOR: Record<string, string> = {
  LIVE:         "#00FF9C",
  CONNECTED:    "#00FF9C",
  LISTENING:    "#00E5FF",
  STANDBY:      "#FFD700",
  OFFLINE:      "#FF3B3B",
  DISCONNECTED: "#FF3B3B",
  CONNECTING:   "#00E5FF",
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
  return (
    <div style={{
      background: C.panel, border: `1px solid ${C.border}`, borderRadius: 8,
      overflow: "hidden", flexShrink: 0,
    }}>
      {/* Header */}
      <div style={{
        padding: "6px 12px", borderBottom: `1px solid ${C.border}`,
        background: "rgba(0,229,255,0.04)",
        display: "flex", alignItems: "center", gap: 8,
      }}>
        <div style={{ width: 6, height: 6, borderRadius: "50%", background: C.cyan, boxShadow: `0 0 6px ${C.cyan}` }} />
        <span style={{ fontSize: 10, fontWeight: 700, color: C.text, letterSpacing: "1.2px" }}>RADAR SYSTEMS</span>
      </div>

      {/* Mode selector */}
      <div style={{ display: "flex", gap: 4, padding: "6px 10px", borderBottom: `1px solid ${C.border}` }}>
        {(["SINGLE", "MULTI", "ALL"] as SelectionMode[]).map((m) => (
          <button key={m} onClick={() => onSetMode(m)} style={{
            flex: 1, padding: "3px 0", borderRadius: 4, fontSize: 8, fontWeight: 700,
            cursor: "pointer", letterSpacing: "0.5px",
            border: `1px solid ${selMode === m ? C.cyan + "80" : C.border}`,
            background: selMode === m ? "rgba(0,229,255,0.12)" : "transparent",
            color: selMode === m ? C.cyan : C.muted,
          }}>{m}</button>
        ))}
      </div>

      {/* Radar list */}
      <div style={{ padding: "6px 10px" }}>
        {radars.map((r) => {
          const isSelected = selectedIds.has(r.id);
          const isOffline  = r.status === "OFFLINE";
          const statusBadgeColor = STATUS_COLOR[r.status] ?? STATUS_COLOR.STANDBY;
          return (
            <div
              key={r.id}
              onClick={() => !isOffline && onToggle(r.id)}
              style={{
                display: "flex", alignItems: "center", gap: 8,
                padding: "5px 4px", borderRadius: 5, marginBottom: 2,
                cursor: isOffline ? "not-allowed" : "pointer",
                background: isSelected ? `${r.color}12` : "transparent",
                border: `1px solid ${isSelected ? r.color + "40" : "transparent"}`,
                opacity: isOffline ? 0.45 : 1,
              }}
            >
              {/* Checkbox */}
              <div style={{
                width: 14, height: 14, borderRadius: 3, flexShrink: 0,
                border: `1.5px solid ${isSelected ? r.color : C.muted}`,
                background: isSelected ? r.color : "transparent",
                display: "flex", alignItems: "center", justifyContent: "center",
                boxShadow: isSelected ? `0 0 6px ${r.color}` : "none",
              }}>
                {isSelected && <span style={{ fontSize: 9, color: "#061726", fontWeight: 900, lineHeight: 1 }}>✓</span>}
              </div>

              {/* Name and Port */}
              <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
                <span style={{ fontSize: 10, color: isSelected ? r.color : C.muted, fontWeight: isSelected ? 700 : 400, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {r.name}
                </span>
                {r.port && (
                  <span style={{ fontSize: 8, color: C.muted, fontFamily: "monospace", opacity: 0.8 }}>
                    Port {r.port}
                  </span>
                )}
              </div>

              {/* Target count */}
              {radarData && (
                <span style={{ fontSize: 8, color: isSelected ? r.color : C.muted, fontFamily: "monospace", marginRight: 4 }}>
                  {radarData[r.id]?.length ?? 0}
                </span>
              )}

              {/* Status badge */}
              <span style={{
                fontSize: 7, fontWeight: 700, letterSpacing: "0.5px",
                color: statusBadgeColor,
                background: statusBadgeColor + "18",
                border: `1px solid ${statusBadgeColor}40`,
                padding: "1px 5px", borderRadius: 3,
              }}>{r.status}</span>
            </div>
          );
        })}
      </div>

      {/* Select All / Clear All */}
      <div style={{ display: "flex", gap: 4, padding: "4px 10px 8px" }}>
        <button onClick={onSelectAll} style={{
          flex: 1, padding: "4px 0", borderRadius: 4, fontSize: 8, fontWeight: 700,
          cursor: "pointer", border: `1px solid ${C.cyan}40`,
          background: "rgba(0,229,255,0.06)", color: C.cyan,
        }}>SELECT ALL</button>
        <button onClick={onClearAll} style={{
          flex: 1, padding: "4px 0", borderRadius: 4, fontSize: 8, fontWeight: 700,
          cursor: "pointer", border: `1px solid ${C.border}`,
          background: "transparent", color: C.muted,
        }}>CLEAR</button>
      </div>
    </div>
  );
}

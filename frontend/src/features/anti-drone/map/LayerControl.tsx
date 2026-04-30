/**
 * LayerControl — tactical layer toggle panel
 * Floating overlay on the map, C4I style.
 */
import React from "react";

export interface LayerState {
  tracks:   boolean;
  trails:   boolean;
  alerts:   boolean;
  zones:    boolean;
  base:     boolean;
  grid:     boolean;
}

interface Props {
  layers:   LayerState;
  onChange: (layers: LayerState) => void;
  isDark:   boolean;
}

const LAYERS: { key: keyof LayerState; label: string; color: string }[] = [
  { key: "tracks",  label: "RADAR TRACKS",    color: "#00e5ff" },
  { key: "trails",  label: "TRACK TRAILS",    color: "#4ade80" },
  { key: "alerts",  label: "CRITICAL ALERTS", color: "#ef4444" },
  { key: "zones",   label: "RESTRICTED ZONES",color: "#fbbf24" },
  { key: "base",    label: "BASE MARKER",     color: "#a78bfa" },
  { key: "grid",    label: "GRID OVERLAY",    color: "#8ba3c0" },
];

export default function LayerControl({ layers, onChange, isDark }: Props) {
  const bg     = isDark ? "rgba(5,11,20,0.92)"  : "rgba(240,246,252,0.95)";
  const border = isDark ? "#12344d"              : "#c8d8e8";
  const text   = isDark ? "#d0e8f8"              : "#0b1e2d";
  const muted  = isDark ? "#5a7a94"              : "#4a657a";

  return (
    <div style={{
      position: "absolute", top: 12, right: 12, zIndex: 1000,
      background: bg, border: `1px solid ${border}`,
      borderRadius: 8, padding: "10px 14px",
      minWidth: 170, backdropFilter: "blur(8px)",
      boxShadow: "0 4px 20px rgba(0,0,0,0.4)",
    }}>
      <div style={{ fontSize: 9, fontWeight: 700, color: muted, letterSpacing: "1px", marginBottom: 8 }}>
        LAYER CONTROL
      </div>
      {LAYERS.map(({ key, label, color }) => (
        <label key={key} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, cursor: "pointer" }}>
          <div
            onClick={() => onChange({ ...layers, [key]: !layers[key] })}
            style={{
              width: 14, height: 14, borderRadius: 3, flexShrink: 0,
              border: `1.5px solid ${layers[key] ? color : border}`,
              background: layers[key] ? color + "30" : "transparent",
              display: "flex", alignItems: "center", justifyContent: "center",
              cursor: "pointer",
            }}
          >
            {layers[key] && (
              <div style={{ width: 7, height: 7, borderRadius: 1, background: color }} />
            )}
          </div>
          <span style={{ fontSize: 9, fontWeight: 600, color: layers[key] ? text : muted, letterSpacing: "0.4px" }}>
            {label}
          </span>
        </label>
      ))}
    </div>
  );
}

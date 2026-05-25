/**
 * SystemHealthPanel.tsx
 * Tactical system health monitor with fallback data and animated status rows.
 * Fully theme-aware — no hardcoded colors.
 */

import React from "react";
import type { SystemHealthModule } from "../../services/jammer/jammerApi";
import { useJammerTheme } from "../../context/JammerThemeContext";

const FALLBACK: SystemHealthModule[] = [
  { id: 1, module_name: "RF Module",       health_status: "OK",      temperature: 44.2, voltage: 12.1, updated_at: "" },
  { id: 2, module_name: "Power Amplifier", health_status: "OK",      temperature: 51.8, voltage: 11.9, updated_at: "" },
  { id: 3, module_name: "Cooling System",  health_status: "OK",      temperature: 38.5, voltage: null, updated_at: "" },
  { id: 4, module_name: "Antenna Array",   health_status: "OK",      temperature: 42.0, voltage: 12.0, updated_at: "" },
  { id: 5, module_name: "DSP Processor",   health_status: "WARNING", temperature: 67.3, voltage: 11.7, updated_at: "" },
  { id: 6, module_name: "Memory Module",   health_status: "OK",      temperature: 39.1, voltage: 12.2, updated_at: "" },
];

interface Props { health: SystemHealthModule[]; }

export default function SystemHealthPanel({ health }: Props) {
  const { t } = useJammerTheme();
  const modules  = Array.isArray(health) && health.length > 0 ? health : FALLBACK;
  const okCount  = modules.filter((m) => m.health_status === "OK").length;
  const warnCount = modules.filter((m) => m.health_status === "WARNING").length;
  const errCount  = modules.filter((m) => m.health_status === "ERROR").length;

  const statusColor = (s: string) => {
    if (s === "OK")      return t.green;
    if (s === "WARNING") return t.orange;
    return t.red;
  };

  return (
    <div style={{
      background: t.panel,
      border: `1px solid ${t.border}`,
      borderRadius: t.panelRadius,
      padding: "10px 12px",
      display: "flex", flexDirection: "column", gap: 7,
      boxShadow: t.cardShadow,
      transition: "background 0.3s, border-color 0.3s",
    }}>
      <style>{`
        @keyframes j-health-pulse { 0%,100%{opacity:1;transform:scale(1)} 50%{opacity:0.5;transform:scale(0.8)} }
        @keyframes j-health-warn  { 0%,100%{opacity:1} 50%{opacity:0.4} }
      `}</style>

      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{
          fontSize: 9, color: t.accent,
          letterSpacing: "2px", textTransform: "uppercase", fontWeight: 800,
        }}>
          System Health
        </span>
        <div style={{ display: "flex", gap: 6 }}>
          <span style={{ fontSize: 8, color: t.green,  fontWeight: 700 }}>{okCount} OK</span>
          {warnCount > 0 && <span style={{ fontSize: 8, color: t.orange, fontWeight: 700 }}>{warnCount} WARN</span>}
          {errCount  > 0 && <span style={{ fontSize: 8, color: t.red,    fontWeight: 700 }}>{errCount} ERR</span>}
        </div>
      </div>

      {/* Divider */}
      <div style={{ height: 1, background: `linear-gradient(90deg, transparent, ${t.border}, transparent)` }} />

      {/* Module rows */}
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {modules.map((mod) => {
          const col  = statusColor(mod.health_status);
          const anim = mod.health_status === "WARNING" ? "j-health-warn 1.2s infinite"
                     : mod.health_status === "ERROR"   ? "j-health-warn 0.6s infinite"
                     : "j-health-pulse 3s infinite";
          return (
            <div
              key={mod.id}
              style={{
                display: "flex", alignItems: "center", gap: 8,
                padding: "5px 8px",
                background: t.overlayLight,
                borderRadius: 5,
                border: `1px solid ${col}18`,
                transition: "border-color 0.3s, background 0.3s",
              }}
            >
              <span style={{
                width: 7, height: 7, borderRadius: "50%",
                background: col,
                boxShadow: `0 0 6px ${col}`,
                flexShrink: 0,
                animation: anim,
                display: "inline-block",
              }} />
              <span style={{ flex: 1, fontSize: 10, color: t.text, letterSpacing: "0.3px" }}>
                {mod.module_name}
              </span>
              {mod.temperature != null && (
                <span style={{ fontSize: 8, color: t.muted, fontFamily: "monospace" }}>
                  {mod.temperature.toFixed(1)}°
                </span>
              )}
              <span style={{
                fontSize: 8, fontWeight: 800, color: col,
                letterSpacing: "0.8px",
                background: `${col}14`,
                padding: "1px 5px", borderRadius: 3,
                border: `1px solid ${col}30`,
              }}>
                {mod.health_status}
              </span>
            </div>
          );
        })}
      </div>

      {/* Overall health bar */}
      <div style={{
        height: 3,
        background: t.overlayDark,
        borderRadius: 2, overflow: "hidden",
      }}>
        <div style={{
          height: "100%",
          width: `${(okCount / modules.length) * 100}%`,
          background: `linear-gradient(90deg, ${t.accent}, ${t.green})`,
          borderRadius: 2,
          transition: "width 0.5s ease",
          boxShadow: `0 0 4px ${t.green}80`,
        }} />
      </div>
    </div>
  );
}

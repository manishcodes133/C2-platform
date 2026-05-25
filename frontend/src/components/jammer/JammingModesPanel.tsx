/**
 * JammingModesPanel.tsx
 * Tactical jamming mode control cards.
 * Fully theme-aware — no hardcoded colors.
 */

import React from "react";
import type { JammerMode } from "../../services/jammer/jammerApi";
import type { JammerTheme } from "../../context/JammerThemeContext";
import { useJammerTheme } from "../../context/JammerThemeContext";

const FALLBACK_MODES: JammerMode[] = [
  { id: 1, mode_name: "Wide Band Jamming", description: "Broadband noise injection across full spectrum. Max coverage.", is_active: true,  updated_at: "" },
  { id: 2, mode_name: "Smart Jam",         description: "Adaptive targeting of specific threat frequencies.",           is_active: true,  updated_at: "" },
  { id: 3, mode_name: "DRFM",              description: "Digital RF Memory — coherent repeater for radar deception.",  is_active: false, updated_at: "" },
  { id: 4, mode_name: "Pulse Jam",         description: "High-power pulsed jamming synced to threat radar PRF.",       is_active: false, updated_at: "" },
];

const MODE_POWER: Record<string, number> = {
  "Wide Band Jamming": 75,
  "Smart Jam":         65,
  "DRFM":              80,
  "Pulse Jam":          0,
};

function ModeIcon({ name, color }: { name: string; color: string }) {
  if (name.includes("Wide"))
    return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2"><path d="M2 12 Q5 4 8 12 Q11 20 14 12 Q17 4 20 12" /><circle cx="22" cy="12" r="1.5" fill={color} /></svg>;
  if (name.includes("Smart"))
    return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2"><circle cx="12" cy="12" r="3" /><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83" /></svg>;
  if (name.includes("DRFM"))
    return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2"><rect x="2" y="7" width="20" height="10" rx="2" /><path d="M7 12h10M12 7v10" /></svg>;
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" /></svg>;
}

interface Props {
  modes: JammerMode[];
  onToggle: (id: number, active: boolean) => void;
  theme?: JammerTheme;
}

export default function JammingModesPanel({ modes, onToggle, theme }: Props) {
  const { t: ctx, mode } = useJammerTheme();
  const t       = theme ?? ctx;
  const isLight = mode === "light";

  const panelRadius = t.panelRadius ?? "12px";
  const panelShadow = t.cardShadow  ?? "var(--j-shadow-card)";
  const safeModes   = Array.isArray(modes) && modes.length > 0 ? modes : FALLBACK_MODES;
  const activeCount = safeModes.filter((m) => m.is_active).length;

  return (
    <div style={{
      background: t.panel,
      border: `1px solid ${t.border}`,
      borderRadius: panelRadius,
      padding: "10px 12px",
      display: "flex", flexDirection: "column", gap: 8,
      boxShadow: panelShadow,
      transition: "background 0.3s, border-color 0.3s",
    }}>
      <style>{`
        @keyframes j-mode-pulse { 0%,100%{opacity:1;transform:scale(1)} 50%{opacity:0.45;transform:scale(0.7)} }
        @keyframes j-mode-strip { 0%,100%{opacity:1} 50%{opacity:0.55} }
      `}</style>

      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <div style={{
            width: 20, height: 20, borderRadius: 4,
            background: `${t.accent}18`,
            border: `1px solid ${t.accent}50`,
            display: "flex", alignItems: "center", justifyContent: "center",
          }}>
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke={t.accent} strokeWidth="2.5">
              <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
            </svg>
          </div>
          <span style={{
            fontSize: 9, color: t.accent,
            letterSpacing: "2px", textTransform: "uppercase", fontWeight: 800,
          }}>
            Jamming Modes
          </span>
        </div>
        <div style={{
          display: "flex", alignItems: "center", gap: 5,
          padding: "2px 7px", borderRadius: 4,
          background: `${t.green}15`,
          border: `1px solid ${t.green}40`,
        }}>
          <span style={{
            width: 5, height: 5, borderRadius: "50%",
            background: t.green, display: "inline-block",
            animation: "j-mode-pulse 1.5s infinite",
            boxShadow: `0 0 5px ${t.green}`,
          }} />
          <span style={{ fontSize: 8, color: t.green, fontWeight: 700 }}>
            {activeCount}/{safeModes.length} ACTIVE
          </span>
        </div>
      </div>

      {/* Divider */}
      <div style={{ height: 1, background: `linear-gradient(90deg, transparent, ${t.border}, transparent)` }} />

      {/* Mode cards */}
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {safeModes.map((m) => {
          const pwr       = MODE_POWER[m.mode_name] ?? 0;
          const iconColor = m.is_active ? t.accent : t.muted;
          const cardBg    = isLight
            ? (m.is_active ? `${t.accent}08` : "rgba(15,35,55,0.03)")
            : (m.is_active ? `${t.accent}08` : "rgba(0,0,0,0.25)");
          const cardBorder = m.is_active
            ? `${t.accent}40`
            : isLight ? "rgba(15,35,55,0.08)" : "rgba(255,255,255,0.05)";

          return (
            <div
              key={m.id}
              style={{
                background: cardBg,
                border: `1px solid ${cardBorder}`,
                borderRadius: 7, padding: "9px 10px",
                transition: "all 0.3s",
                boxShadow: m.is_active ? `0 0 8px ${t.accent}15` : "none",
                position: "relative", overflow: "hidden",
              }}
            >
              {/* Active left accent strip */}
              {m.is_active && (
                <div style={{
                  position: "absolute", left: 0, top: 0, bottom: 0, width: 3,
                  background: t.accent,
                  boxShadow: `0 0 6px ${t.accent}`,
                  borderRadius: "4px 0 0 4px",
                  animation: "j-mode-strip 2s infinite",
                }} />
              )}

              <div style={{
                display: "flex", alignItems: "center", gap: 8,
                paddingLeft: m.is_active ? 6 : 0,
              }}>
                {/* Icon box */}
                <div style={{
                  width: 28, height: 28, borderRadius: 6,
                  background: m.is_active ? `${t.accent}18` : `${t.muted}12`,
                  border: `1px solid ${m.is_active ? t.accent + "40" : t.muted + "20"}`,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  flexShrink: 0, transition: "all 0.3s",
                }}>
                  <ModeIcon name={m.mode_name} color={iconColor} />
                </div>

                {/* Name + description */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 2 }}>
                    {m.is_active && (
                      <span style={{
                        width: 5, height: 5, borderRadius: "50%",
                        background: t.accent, display: "inline-block",
                        boxShadow: `0 0 5px ${t.accent}`,
                        animation: "j-mode-pulse 1.5s infinite",
                        flexShrink: 0,
                      }} />
                    )}
                    <span style={{
                      fontSize: 11, fontWeight: 800,
                      color: m.is_active ? t.accent : t.muted,
                      letterSpacing: "0.3px", transition: "color 0.3s",
                    }}>
                      {m.mode_name}
                    </span>
                  </div>
                  <div style={{
                    fontSize: 8, color: t.muted, lineHeight: 1.3,
                    overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                  }}>
                    {m.description}
                  </div>
                </div>

                {/* Power % + status badge */}
                <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 3, flexShrink: 0 }}>
                  {m.is_active && pwr > 0 && (
                    <span style={{
                      fontSize: 13, fontWeight: 900, color: t.orange, lineHeight: 1,
                      textShadow: `0 0 8px ${t.orange}60`,
                    }}>
                      {pwr}<span style={{ fontSize: 8, color: t.muted, marginLeft: 1 }}>%</span>
                    </span>
                  )}
                  <span style={{
                    fontSize: 7, fontWeight: 700,
                    color: m.is_active ? t.green : t.muted,
                    letterSpacing: "1px",
                    background: m.is_active ? `${t.green}15` : `${t.muted}10`,
                    padding: "1px 5px", borderRadius: 3,
                    border: `1px solid ${m.is_active ? t.green + "30" : t.muted + "20"}`,
                  }}>
                    {m.is_active ? "ACTIVE" : "STANDBY"}
                  </span>
                </div>

                {/* Toggle switch */}
                <button
                  onClick={() => onToggle(m.id, !m.is_active)}
                  style={{
                    width: 34, height: 18, borderRadius: 9,
                    border: `1px solid ${m.is_active ? t.accent + "60" : t.muted + "30"}`,
                    cursor: "pointer",
                    background: m.is_active
                      ? `${t.accent}25`
                      : isLight ? "rgba(15,35,55,0.08)" : "rgba(255,255,255,0.08)",
                    position: "relative",
                    transition: "all 0.3s",
                    flexShrink: 0,
                    boxShadow: m.is_active ? `0 0 8px ${t.accent}40` : "none",
                  }}
                >
                  <span style={{
                    position: "absolute", top: 2,
                    left: m.is_active ? 17 : 2,
                    width: 12, height: 12, borderRadius: "50%",
                    background: m.is_active ? "#fff" : t.muted,
                    transition: "left 0.3s, background 0.3s",
                    display: "block",
                  }} />
                </button>
              </div>

              {/* Power bar */}
              {m.is_active && pwr > 0 && (
                <div style={{ marginTop: 7, paddingLeft: 6 }}>
                  <div style={{
                    height: 3,
                    background: isLight ? "rgba(15,35,55,0.08)" : "rgba(0,0,0,0.4)",
                    borderRadius: 2, overflow: "hidden",
                  }}>
                    <div style={{
                      height: "100%", width: `${pwr}%`,
                      background: `linear-gradient(90deg, ${t.accent}80, ${t.orange})`,
                      borderRadius: 2,
                      boxShadow: `0 0 4px ${t.orange}60`,
                      transition: "width 0.5s ease",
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

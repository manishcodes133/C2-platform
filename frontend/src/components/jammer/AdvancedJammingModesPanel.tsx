/**
 * AdvancedJammingModesPanel.tsx
 * All 10 advanced jamming modes with description, tactical usage,
 * power level, frequency range, status, enable/disable toggle.
 */
import React, { useState } from "react";
import { useJammerTheme } from "../../context/JammerThemeContext";

interface JamMode {
  id: string;
  name: string;
  abbr: string;
  description: string;
  tacticalUsage: string;
  powerLevel: "LOW" | "MEDIUM" | "HIGH" | "MAXIMUM";
  freqRange: string;
  enabled: boolean;
  color: string;
  icon: string;
}

const INITIAL_MODES: JamMode[] = [
  {
    id: "wideband", name: "Wideband Jam", abbr: "WBJ",
    description: "Broadband noise jamming across the full RF spectrum. Maximum coverage with high power consumption.",
    tacticalUsage: "Area denial, swarm suppression, unknown threat environments.",
    powerLevel: "MAXIMUM", freqRange: "20 MHz – 18 GHz", enabled: false, color: "#ff3b3b", icon: "📡",
  },
  {
    id: "smartjam", name: "Smart Jam", abbr: "SMJ",
    description: "Adaptive jamming that targets specific threat frequencies. Efficient power use with high precision.",
    tacticalUsage: "Single target engagement, frequency-specific suppression.",
    powerLevel: "MEDIUM", freqRange: "Adaptive", enabled: true, color: "#00d5ff", icon: "🎯",
  },
  {
    id: "drfm", name: "DRFM", abbr: "DRFM",
    description: "Digital Radio Frequency Memory — coherent repeater jamming for radar deception and spoofing.",
    tacticalUsage: "Radar deception, false target generation, ECM against pulse radars.",
    powerLevel: "HIGH", freqRange: "1 GHz – 18 GHz", enabled: false, color: "#a78bfa", icon: "🔄",
  },
  {
    id: "pulse", name: "Pulse Jam", abbr: "PLJ",
    description: "High-power pulsed jamming synchronized to threat radar pulse repetition frequency.",
    tacticalUsage: "Anti-radar, synchronized pulse suppression, PRF-matched jamming.",
    powerLevel: "HIGH", freqRange: "1 GHz – 12 GHz", enabled: false, color: "#ff8a00", icon: "⚡",
  },
  {
    id: "barrage", name: "Barrage Jam", abbr: "BRJ",
    description: "Continuous high-power noise injection across a wide frequency band.",
    tacticalUsage: "Communications denial, area saturation, multi-frequency suppression.",
    powerLevel: "MAXIMUM", freqRange: "30 MHz – 3 GHz", enabled: false, color: "#ff3b3b", icon: "💥",
  },
  {
    id: "sweep", name: "Sweep Jam", abbr: "SWJ",
    description: "Frequency sweep jamming across a defined band. Covers multiple frequencies sequentially.",
    tacticalUsage: "Frequency-hopping countermeasure, band scanning suppression.",
    powerLevel: "MEDIUM", freqRange: "Configurable", enabled: false, color: "#10b981", icon: "〜",
  },
  {
    id: "spot", name: "Spot Jam", abbr: "SPJ",
    description: "Narrow-band precision jamming targeting a single specific frequency.",
    tacticalUsage: "Precision frequency denial, single-channel suppression.",
    powerLevel: "LOW", freqRange: "Single frequency", enabled: false, color: "#f59e0b", icon: "◎",
  },
  {
    id: "hopping", name: "Frequency Hopping", abbr: "FHJ",
    description: "Rapid frequency hopping anti-intercept jamming. Follows threat frequency changes.",
    tacticalUsage: "Anti-FHSS, adaptive countermeasure, spread-spectrum suppression.",
    powerLevel: "MEDIUM", freqRange: "Adaptive", enabled: false, color: "#06b6d4", icon: "↕",
  },
  {
    id: "gnss", name: "GNSS Jam", abbr: "GPS",
    description: "GPS/GNSS signal jamming targeting L1/L2/L5 bands. Disrupts navigation systems.",
    tacticalUsage: "Drone navigation denial, GPS-guided munition countermeasure.",
    powerLevel: "LOW", freqRange: "1.176 – 1.602 GHz", enabled: false, color: "#00ff88", icon: "🛰",
  },
  {
    id: "protocol", name: "Protocol-Specific", abbr: "PSJ",
    description: "Targeted jamming against specific drone protocols: DJI OcuSync, ELRS, MAVLink, etc.",
    tacticalUsage: "Precision drone countermeasure, protocol-aware suppression.",
    powerLevel: "LOW", freqRange: "Protocol-dependent", enabled: true, color: "#ff8a00", icon: "🔌",
  },
];

const POWER_COLOR: Record<string, string> = {
  LOW: "#00ff88", MEDIUM: "#00d5ff", HIGH: "#ff8a00", MAXIMUM: "#ff3b3b",
};

const POWER_BARS: Record<string, number> = {
  LOW: 1, MEDIUM: 2, HIGH: 3, MAXIMUM: 4,
};

export default function AdvancedJammingModesPanel() {
  const { t } = useJammerTheme();
  const [modes, setModes] = useState<JamMode[]>(INITIAL_MODES);
  const [expanded, setExpanded] = useState<string | null>("smartjam");

  const toggleMode = (id: string) => {
    setModes(prev => prev.map(m => m.id === id ? { ...m, enabled: !m.enabled } : m));
  };

  const activeCount = modes.filter(m => m.enabled).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0, height: "100%" }}>
      {/* Header */}
      <div style={{
        padding: "8px 12px", borderBottom: `1px solid ${t.border}`,
        display: "flex", alignItems: "center", gap: 8, flexShrink: 0,
        background: `${t.orange}06`,
      }}>
        <span style={{ fontSize: 10, color: t.orange, fontWeight: 800, letterSpacing: "2px" }}>⚡ ADVANCED JAMMING MODES</span>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 8, color: t.orange, padding: "2px 7px", borderRadius: 3, background: `${t.orange}15`, border: `1px solid ${t.orange}30`, fontWeight: 700 }}>
          {activeCount} ACTIVE
        </span>
      </div>

      {/* Mode list */}
      <div style={{ flex: 1, overflowY: "auto" }}>
        {modes.map(mode => {
          const isExpanded = expanded === mode.id;
          const pc = POWER_COLOR[mode.powerLevel];
          const bars = POWER_BARS[mode.powerLevel];

          return (
            <div key={mode.id} style={{
              borderBottom: `1px solid ${t.border}`,
              background: mode.enabled ? `${mode.color}05` : "transparent",
              transition: "background 0.2s",
            }}>
              {/* Mode header row */}
              <div
                onClick={() => setExpanded(isExpanded ? null : mode.id)}
                style={{
                  padding: "9px 12px", cursor: "pointer",
                  display: "flex", alignItems: "center", gap: 8,
                  borderLeft: `3px solid ${mode.enabled ? mode.color : "transparent"}`,
                }}
              >
                <span style={{ fontSize: 14 }}>{mode.icon}</span>
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ fontSize: 10, fontWeight: 800, color: mode.enabled ? mode.color : t.text }}>{mode.name}</span>
                    <span style={{
                      fontSize: 7, fontWeight: 700, padding: "1px 4px", borderRadius: 2,
                      color: t.muted, background: `${t.accent}10`,
                    }}>{mode.abbr}</span>
                  </div>
                  <div style={{ fontSize: 8, color: t.muted, marginTop: 1 }}>{mode.freqRange}</div>
                </div>

                {/* Power level bars */}
                <div style={{ display: "flex", gap: 2, alignItems: "flex-end" }}>
                  {[1, 2, 3, 4].map(b => (
                    <div key={b} style={{
                      width: 4, height: 4 + b * 3,
                      borderRadius: 1,
                      background: b <= bars ? pc : `${t.accent}20`,
                    }} />
                  ))}
                </div>
                <span style={{
                  fontSize: 7, fontWeight: 700, padding: "1px 5px", borderRadius: 3,
                  color: pc, background: `${pc}15`, border: `1px solid ${pc}30`,
                }}>{mode.powerLevel}</span>

                {/* Toggle */}
                <button
                  onClick={e => { e.stopPropagation(); toggleMode(mode.id); }}
                  style={{
                    width: 32, height: 16, borderRadius: 8, cursor: "pointer",
                    border: `1px solid ${mode.enabled ? mode.color + "60" : t.muted + "30"}`,
                    background: mode.enabled ? `${mode.color}25` : "transparent",
                    position: "relative", flexShrink: 0,
                  }}
                >
                  <span style={{
                    position: "absolute", top: 2, left: mode.enabled ? 16 : 2,
                    width: 10, height: 10, borderRadius: "50%",
                    background: mode.enabled ? "#fff" : t.muted,
                    transition: "left 0.2s",
                  }} />
                </button>

                <span style={{ fontSize: 8, color: t.muted, transform: isExpanded ? "rotate(180deg)" : "none", transition: "transform 0.2s" }}>▾</span>
              </div>

              {/* Expanded details */}
              {isExpanded && (
                <div style={{
                  padding: "0 12px 10px 12px",
                  borderTop: `1px solid ${t.darkBorder}`,
                  display: "flex", flexDirection: "column", gap: 6,
                }}>
                  <div style={{ paddingTop: 8 }}>
                    <div style={{ fontSize: 8, color: t.muted, letterSpacing: "0.5px", marginBottom: 3 }}>DESCRIPTION</div>
                    <div style={{ fontSize: 9, color: t.text, lineHeight: 1.5 }}>{mode.description}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 8, color: t.muted, letterSpacing: "0.5px", marginBottom: 3 }}>TACTICAL USAGE</div>
                    <div style={{ fontSize: 9, color: mode.color, lineHeight: 1.5 }}>{mode.tacticalUsage}</div>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <div style={{
                      flex: 1, padding: "5px 8px", borderRadius: 5,
                      background: `${pc}10`, border: `1px solid ${pc}25`,
                    }}>
                      <div style={{ fontSize: 7, color: t.muted, marginBottom: 2 }}>POWER LEVEL</div>
                      <div style={{ fontSize: 10, fontWeight: 700, color: pc }}>{mode.powerLevel}</div>
                    </div>
                    <div style={{
                      flex: 2, padding: "5px 8px", borderRadius: 5,
                      background: `${mode.color}08`, border: `1px solid ${mode.color}20`,
                    }}>
                      <div style={{ fontSize: 7, color: t.muted, marginBottom: 2 }}>FREQUENCY RANGE</div>
                      <div style={{ fontSize: 10, fontWeight: 700, color: mode.color, fontFamily: "monospace" }}>{mode.freqRange}</div>
                    </div>
                    <div style={{
                      padding: "5px 8px", borderRadius: 5,
                      background: mode.enabled ? `${mode.color}15` : `${t.muted}10`,
                      border: `1px solid ${mode.enabled ? mode.color + "40" : t.muted + "20"}`,
                    }}>
                      <div style={{ fontSize: 7, color: t.muted, marginBottom: 2 }}>STATUS</div>
                      <div style={{ fontSize: 10, fontWeight: 700, color: mode.enabled ? mode.color : t.muted }}>
                        {mode.enabled ? "ACTIVE" : "STANDBY"}
                      </div>
                    </div>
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

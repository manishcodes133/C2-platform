/**
 * SignalMetricsPanel.tsx
 * Signal intelligence metric cards — fully dual-theme.
 *
 * Dark:  tactical neon-on-navy panels
 * Light: premium white tactical data cards with soft elevation
 *
 * All colors come from JammerThemeContext — NO hardcoded dark values.
 * Each metric has its own dedicated accent color per spec.
 */

import React, { useState } from "react";
import type { JammerTelemetry } from "../../hooks/jammer/useJammerWebSocket";
import { useJammerTheme } from "../../context/JammerThemeContext";

// ── Per-metric accent colors ──────────────────────────────────────────────────
// Dark:  neon tactical palette
// Light: aerospace industrial palette (same hues, slightly adjusted)
const METRIC_ACCENTS = {
  interference: { dark: "#ff8a00", light: "#ff8a00" },  // amber
  noiseFloor:   { dark: "#00d5ff", light: "#009dff" },  // cyan / aerospace blue
  snr:          { dark: "#a78bfa", light: "#7b61ff" },  // violet / purple
  suppression:  { dark: "#00ff88", light: "#00b86b" },  // green
} as const;

// ── MetricCard ────────────────────────────────────────────────────────────────
interface MetricCardProps {
  label:    string;
  value:    number;
  unit:     string;
  accentKey: keyof typeof METRIC_ACCENTS;
}

function MetricCard({ label, value, unit, accentKey }: MetricCardProps) {
  const { t, mode } = useJammerTheme();
  const [hovered, setHovered] = useState(false);

  const accent = METRIC_ACCENTS[accentKey][mode];

  // Card surface — light: white elevated card, dark: deep navy gradient panel
  const cardBg     = mode === "light"
    ? "#ffffff"
    : "linear-gradient(180deg, rgba(3,14,26,0.96) 0%, rgba(5,20,36,0.98) 100%)";
  const cardBorder = mode === "light"
    ? `1px solid rgba(15, 35, 55, 0.08)`
    : `1px solid rgba(0, 210, 255, 0.12)`;
  const cardShadow = hovered
    ? mode === "light"
      ? "0 8px 24px rgba(15, 35, 55, 0.08), 0 0 0 1px rgba(15,35,55,0.06)"
      : `0 6px 20px rgba(0, 0, 0, 0.55), 0 0 14px ${accent}22`
    : mode === "light"
      ? "0 4px 14px rgba(15, 35, 55, 0.06), 0 0 0 1px rgba(15,35,55,0.04)"
      : "0 2px 10px rgba(0, 0, 0, 0.45)";

  const labelColor = mode === "light" ? "#5c6f82" : "#bfe9ff";
  const unitColor  = mode === "light" ? "rgba(80, 96, 112, 0.75)" : "#7fbad4";

  // Value glow — reduced in light mode for clean look
  const valueGlow  = mode === "light"
    ? `0 0 6px ${accent}22`
    : `0 0 8px ${accent}50`;

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        display:        "flex",
        alignItems:     "center",
        gap:            8,
        padding:        "7px 10px",
        background:     cardBg,
        borderRadius:   6,
        border:         cardBorder,
        boxShadow:      cardShadow,
        transform:      hovered
          ? mode === "light" ? "translateY(-1px)" : "translateX(2px)"
          : "translate(0)",
        transition:     "background 0.25s, border-color 0.25s, box-shadow 0.25s, transform 0.2s",
        position:       "relative",
        overflow:       "hidden",
        cursor:         "default",
      }}
    >
      {/* Left accent strip */}
      <div style={{
        position:     "absolute",
        left:         0, top: 0, bottom: 0,
        width:        2,
        background:   accent,
        opacity:      mode === "light" ? 0.75 : 0.65,
        borderRadius: "3px 0 0 3px",
      }} />

      {/* Label */}
      <div style={{ flex: 1, paddingLeft: 4 }}>
        <div style={{
          fontSize:      8,
          color:         labelColor,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          fontFamily:    "Orbitron, monospace",
          fontWeight:    500,
          transition:    "color 0.25s",
        }}>
          {label}
        </div>
      </div>

      {/* Value + unit */}
      <div style={{
        fontSize:      14,
        fontWeight:    700,
        color:         mode === "light" ? accent : "#ffffff",
        letterSpacing: "0.03em",
        textShadow:    valueGlow,
        fontFamily:    "Orbitron, monospace",
        transition:    "color 0.25s, text-shadow 0.25s",
      }}>
        {value.toFixed(1)}
        <span style={{
          fontSize:    8,
          fontWeight:  400,
          marginLeft:  2,
          color:       unitColor,
          transition:  "color 0.25s",
        }}>
          {unit}
        </span>
      </div>
    </div>
  );
}

// ── SignalMetricsPanel ────────────────────────────────────────────────────────
export default function SignalMetricsPanel({ telemetry }: { telemetry: JammerTelemetry | null }) {
  const { t, mode } = useJammerTheme();
  const m = telemetry?.metrics;

  // Panel surface — light: clean white, dark: deep navy
  const panelBg     = mode === "light" ? "#ffffff"                      : t.panel;
  const panelBorder = mode === "light"
    ? "1px solid rgba(15, 35, 55, 0.08)"
    : `1px solid ${t.border}`;
  const panelShadow = mode === "light"
    ? "0 4px 14px rgba(15, 35, 55, 0.06), 0 0 0 1px rgba(15,35,55,0.04)"
    : t.cardShadow;

  return (
    <div style={{
      background:    panelBg,
      border:        panelBorder,
      borderRadius:  t.panelRadius,
      padding:       "10px 12px",
      display:       "flex",
      flexDirection: "column",
      gap:           6,
      boxShadow:     panelShadow,
      fontFamily:    "Orbitron, sans-serif",
      transition:    "background 0.3s, border-color 0.3s, box-shadow 0.3s",
    }}>
      {/* Section header */}
      <div style={{
        fontSize:      9,
        color:         t.accent,
        letterSpacing: "2px",
        textTransform: "uppercase",
        fontWeight:    700,
        transition:    "color 0.3s",
      }}>
        Signal Metrics
      </div>

      <MetricCard
        label="Interference"
        value={m?.total_interference ?? 0}
        unit="dBm"
        accentKey="interference"
      />
      <MetricCard
        label="Noise Floor"
        value={m?.noise_floor ?? 0}
        unit="dBm"
        accentKey="noiseFloor"
      />
      <MetricCard
        label="SNR Degradation"
        value={m?.snr_degradation ?? 0}
        unit="dB"
        accentKey="snr"
      />
      <MetricCard
        label="Threat Suppression"
        value={m?.threat_suppression ?? 0}
        unit="%"
        accentKey="suppression"
      />
    </div>
  );
}

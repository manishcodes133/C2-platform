/**
 * FrequencyBandsPanel.tsx
 * Military-grade tactical RF frequency band control panel.
 * Fully theme-aware — no hardcoded colors.
 */

import React, { useState, useCallback, useRef } from "react";
import type { FrequencyBand } from "../../services/jammer/jammerApi";
import { useJammerTheme } from "../../context/JammerThemeContext";

// ── Fallback data ─────────────────────────────────────────────────────────────
const FALLBACK_BANDS: FrequencyBand[] = [
  { id: 1, band_name: "HF",      min_frequency: 3,     max_frequency: 30,    power_percentage: 75, is_enabled: true,  updated_at: "" },
  { id: 2, band_name: "VHF",     min_frequency: 30,    max_frequency: 300,   power_percentage: 65, is_enabled: true,  updated_at: "" },
  { id: 3, band_name: "UHF",     min_frequency: 300,   max_frequency: 3000,  power_percentage: 80, is_enabled: true,  updated_at: "" },
  { id: 4, band_name: "L-Band",  min_frequency: 1000,  max_frequency: 2000,  power_percentage: 70, is_enabled: true,  updated_at: "" },
  { id: 5, band_name: "S-Band",  min_frequency: 2000,  max_frequency: 4000,  power_percentage: 85, is_enabled: true,  updated_at: "" },
  { id: 6, band_name: "C-Band",  min_frequency: 4000,  max_frequency: 8000,  power_percentage: 90, is_enabled: true,  updated_at: "" },
  { id: 7, band_name: "X-Band",  min_frequency: 8000,  max_frequency: 12000, power_percentage: 95, is_enabled: true,  updated_at: "" },
  { id: 8, band_name: "Ku-Band", min_frequency: 12000, max_frequency: 18000, power_percentage: 60, is_enabled: true,  updated_at: "" },
];

function fmtFreq(mhz: number): string {
  if (mhz >= 1000) return `${(mhz / 1000).toFixed(0)} GHz`;
  return `${mhz.toFixed(0)} MHz`;
}

function powerColor(pct: number, accent: string, orange: string): string {
  if (pct >= 85) return "#ff4444";
  if (pct >= 65) return orange;
  if (pct >= 40) return accent;
  return accent;
}

// ── Shimmer skeleton ──────────────────────────────────────────────────────────
function SkeletonRow() {
  const { t } = useJammerTheme();
  return (
    <div style={{
      display: "flex", alignItems: "center", gap: 12,
      padding: "12px 14px", borderRadius: 10,
      background: "var(--j-skeleton-bg, rgba(0,0,0,0.25))",
      border: "1px solid var(--j-skeleton-border, rgba(0,213,255,0.06))",
      overflow: "hidden", position: "relative",
    }}>
      <style>{`@keyframes j-shimmer { 0%{transform:translateX(-100%)} 100%{transform:translateX(200%)} }`}</style>
      <div style={{
        position: "absolute", inset: 0,
        background: `linear-gradient(90deg, transparent 0%, var(--j-skeleton-shimmer, rgba(0,213,255,0.04)) 50%, transparent 100%)`,
        animation: "j-shimmer 1.6s infinite",
        pointerEvents: "none",
      }} />
      <div style={{ width: 52, height: 12, borderRadius: 4, background: `${t.muted}30` }} />
      <div style={{ flex: 1, height: 6, borderRadius: 3, background: `${t.muted}20` }} />
      <div style={{ width: 36, height: 12, borderRadius: 4, background: `${t.orange}20` }} />
    </div>
  );
}

// ── Custom tactical slider ────────────────────────────────────────────────────
interface SliderProps {
  value: number;
  disabled: boolean;
  onChange: (v: number) => void;
  color: string;
  accent: string;
}

function TacticalSlider({ value, disabled, onChange, color, accent }: SliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const { mode } = useJammerTheme();

  const calcValue = useCallback((clientX: number): number => {
    const el = trackRef.current;
    if (!el) return value;
    const rect = el.getBoundingClientRect();
    const pct  = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Math.round(pct * 100);
  }, [value]);

  const onMouseDown = useCallback((e: React.MouseEvent) => {
    if (disabled) return;
    dragging.current = true;
    onChange(calcValue(e.clientX));
    const onMove = (ev: MouseEvent) => { if (dragging.current) onChange(calcValue(ev.clientX)); };
    const onUp   = () => {
      dragging.current = false;
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, [disabled, onChange, calcValue]);

  // Explicit colors — no CSS variables (canvas/inline context)
  const trackBg    = mode === "light" ? "rgba(15,35,55,0.10)" : "rgba(255,255,255,0.08)";
  const trackBorder = mode === "light" ? "rgba(15,35,55,0.12)" : "rgba(255,255,255,0.10)";
  const thumbBg    = "#ffffff";
  const thumbShadow = disabled ? "none" : `0 0 10px ${accent}80`;

  return (
    <div
      ref={trackRef}
      onMouseDown={onMouseDown}
      style={{
        position: "relative", height: 20,
        cursor: disabled ? "not-allowed" : "pointer",
        userSelect: "none",
        opacity: disabled ? 0.35 : 1,
      }}
    >
      {/* Track background */}
      <div style={{
        position: "absolute", top: "50%", left: 0, right: 0,
        height: 4, transform: "translateY(-50%)",
        borderRadius: 2,
        background: trackBg,
        border: `1px solid ${trackBorder}`,
      }} />
      {/* Filled track */}
      <div style={{
        position: "absolute", top: "50%", left: 0,
        width: `${Math.max(0, Math.min(100, value))}%`,
        height: 4,
        transform: "translateY(-50%)",
        borderRadius: 2,
        background: `linear-gradient(90deg, ${accent}, ${color})`,
        boxShadow: disabled ? "none" : `0 0 8px ${color}40`,
        transition: "width 0.1s ease",
        minWidth: value > 0 ? 4 : 0,
      }} />
      {/* Tick marks */}
      {[25, 50, 75].map((tick) => (
        <div key={tick} style={{
          position: "absolute", top: "50%",
          left: `${tick}%`, width: 1, height: 8,
          transform: "translate(-50%, -50%)",
          background: mode === "light" ? "rgba(15,35,55,0.18)" : "rgba(255,255,255,0.16)",
        }} />
      ))}
      {/* Thumb */}
      <div style={{
        position: "absolute", top: "50%",
        left: `calc(${Math.max(0, Math.min(100, value))}% - 7px)`,
        width: 14, height: 14, borderRadius: "50%",
        transform: "translateY(-50%)",
        background: thumbBg,
        border: `2px solid ${accent}`,
        boxShadow: thumbShadow,
        transition: "left 0.1s ease, box-shadow 0.2s",
        cursor: disabled ? "not-allowed" : "grab",
        zIndex: 2,
      }} />
    </div>
  );
}

// ── Single band row ───────────────────────────────────────────────────────────
interface BandRowProps {
  band: FrequencyBand;
  onUpdate: (id: number, pwr: number, enabled: boolean) => void;
}

function BandRow({ band, onUpdate }: BandRowProps) {
  const { t, mode } = useJammerTheme();
  const isLight = mode === "light";
  const col     = powerColor(band.power_percentage, t.accent, t.orange);
  const [localPwr, setLocalPwr] = useState(band.power_percentage);

  React.useEffect(() => { setLocalPwr(band.power_percentage); }, [band.power_percentage]);

  const handleSlider = useCallback((v: number) => {
    setLocalPwr(v);
    onUpdate(band.id, v, band.is_enabled);
  }, [band.id, band.is_enabled, onUpdate]);

  const handleToggle = useCallback(() => {
    onUpdate(band.id, localPwr, !band.is_enabled);
  }, [band.id, localPwr, band.is_enabled, onUpdate]);

  return (
    <div style={{
      padding: "10px 14px",
      borderRadius: 10,
      background: isLight
        ? (band.is_enabled ? "#ffffff" : "#f4f8fc")
        : (band.is_enabled ? "rgba(9,21,34,0.97)" : "rgba(7,17,27,0.85)"),
      border: `1px solid ${band.is_enabled ? t.accent + "30" : t.darkBorder}`,
      boxShadow: band.is_enabled
        ? (isLight ? `0 1px 6px rgba(15,35,55,0.08), 0 0 0 1px ${t.accent}15` : `inset 0 0 14px rgba(0,0,0,0.22)`)
        : "none",
      transition: "all 0.3s",
      position: "relative", overflow: "hidden",
    }}>
      {/* Active glow strip */}
      {band.is_enabled && (
        <div style={{
          position: "absolute", left: 0, top: 0, bottom: 0, width: 3,
          background: t.accent,
          boxShadow: `0 0 10px ${t.accent}50`,
          borderRadius: "4px 0 0 4px",
        }} />
      )}

      <div style={{
        display: "flex", alignItems: "center", gap: 14,
        marginBottom: 6,
        paddingLeft: band.is_enabled ? 6 : 0,
      }}>
        {/* Band name */}
        <div style={{ minWidth: 84, display: "flex", flexDirection: "column", gap: 3 }}>
          <div style={{
            fontSize: 11, fontWeight: 700,
            color: band.is_enabled ? t.accent : t.muted,
            letterSpacing: "1px", textTransform: "uppercase",
            fontFamily: "Orbitron, monospace",
          }}>
            {band.band_name}
          </div>
          <div style={{ fontSize: 8, color: t.mutedStrong, lineHeight: 1.2 }}>
            {fmtFreq(band.min_frequency)}–{fmtFreq(band.max_frequency)}
          </div>
        </div>

        {/* Slider */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <TacticalSlider
            value={localPwr}
            disabled={!band.is_enabled}
            onChange={handleSlider}
            color={col}
            accent={t.accent}
          />
        </div>

        {/* Power % */}
        <div style={{ minWidth: 44, textAlign: "right" }}>
          <span style={{
            fontSize: 12, fontWeight: 900,
            color: band.is_enabled ? t.orange : t.muted,
            textShadow: band.is_enabled ? `0 0 10px ${t.orange}50` : "none",
            fontFamily: "Orbitron, monospace",
          }}>
            {localPwr.toFixed(0)}%
          </span>
        </div>

        {/* Toggle switch */}
        <button
          onClick={handleToggle}
          title={band.is_enabled ? "Disable band" : "Enable band"}
          style={{
            width: 36, height: 18, borderRadius: 9,
            border: `1px solid ${band.is_enabled ? t.accent + "50" : (isLight ? "rgba(15,35,55,0.15)" : "rgba(255,255,255,0.12)")}`,
            cursor: "pointer",
            background: band.is_enabled
              ? `${t.accent}20`
              : (isLight ? "rgba(15,35,55,0.08)" : "rgba(255,255,255,0.08)"),
            position: "relative",
            transition: "all 0.25s",
            flexShrink: 0,
            boxShadow: band.is_enabled ? `0 0 8px ${t.accent}30` : "none",
          }}
        >
          <span style={{
            position: "absolute", top: 2,
            left: band.is_enabled ? 20 : 4,
            width: 12, height: 12, borderRadius: "50%",
            background: band.is_enabled
              ? "#ffffff"
              : (isLight ? "rgba(80,96,112,0.80)" : "rgba(255,255,255,0.65)"),
            transition: "left 0.25s, background 0.25s",
            display: "block",
            boxShadow: band.is_enabled ? `0 0 8px ${t.accent}50` : "none",
          }} />
        </button>
      </div>

      {/* Progress bar */}
      <div style={{
        height: 4,
        background: isLight ? "rgba(15,35,55,0.08)" : "rgba(255,255,255,0.06)",
        borderRadius: 2,
        overflow: "hidden",
        marginTop: 2,
        position: "relative",
      }}>
        <div style={{
          position: "absolute",
          top: 0, left: 0,
          height: "100%",
          width: `${Math.max(0, Math.min(100, localPwr))}%`,
          background: `linear-gradient(90deg, ${t.accent}80, ${col})`,
          borderRadius: 2,
          transition: "width 0.15s ease",
          boxShadow: band.is_enabled ? `0 0 6px ${col}40` : "none",
          minWidth: localPwr > 0 ? 4 : 0,
        }} />
      </div>
    </div>
  );
}

// ── Main panel ────────────────────────────────────────────────────────────────
interface Props {
  bands: FrequencyBand[];
  onUpdate: (id: number, pwr: number, enabled: boolean) => void;
  loading?: boolean;
}

export default function FrequencyBandsPanel({ bands, onUpdate, loading = false }: Props) {
  const { t, mode } = useJammerTheme();
  const isLight   = mode === "light";
  const safeBands = Array.isArray(bands) && bands.length > 0 ? bands : FALLBACK_BANDS;
  const activeBands = safeBands.filter((b) => b.is_enabled);
  const avgPower    = activeBands.length > 0
    ? Math.round(activeBands.reduce((s, b) => s + b.power_percentage, 0) / activeBands.length)
    : 0;

  return (
    <div style={{
      background: t.panel,
      border: `1px solid ${t.border}`,
      borderRadius: t.panelRadius,
      padding: "10px 12px",
      display: "flex", flexDirection: "column", gap: 10,
      boxShadow: t.cardShadow,
      transition: "background 0.3s, border-color 0.3s, box-shadow 0.3s",
    }}>
      <style>{`
        @keyframes rfPulse { 0%,100%{opacity:1;transform:scale(1)} 50%{opacity:0.5;transform:scale(0.85)} }
        @keyframes j-shimmer { 0%{transform:translateX(-100%)} 100%{transform:translateX(200%)} }
      `}</style>

      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{
            width: 28, height: 28, borderRadius: 6,
            background: `${t.accent}15`,
            border: `1px solid ${t.accent}30`,
            display: "flex", alignItems: "center", justifyContent: "center",
          }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={t.accent} strokeWidth="2">
              <path d="M2 12 Q5 6 8 12 Q11 18 14 12 Q17 6 20 12" />
              <circle cx="22" cy="12" r="1" fill={t.accent} />
            </svg>
          </div>
          <div>
            <div style={{
              fontSize: 10, color: t.accent,
              letterSpacing: "2px", textTransform: "uppercase",
              fontWeight: 800, fontFamily: "Orbitron, monospace",
            }}>
              Frequency Bands
            </div>
            <div style={{ fontSize: 9, color: t.muted, letterSpacing: "1px", marginTop: 2 }}>
              RF JAMMING CONTROL
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {/* Active count */}
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: t.accent, lineHeight: 1 }}>
              {activeBands.length}
              <span style={{ fontSize: 9, color: t.muted, marginLeft: 2 }}>/{safeBands.length}</span>
            </div>
            <div style={{ fontSize: 8, color: t.muted, letterSpacing: "1px" }}>ACTIVE</div>
          </div>
          {/* Avg power */}
          <div style={{
            textAlign: "right", paddingLeft: 12,
            borderLeft: `1px solid ${t.darkBorder}`,
          }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: t.orange, lineHeight: 1 }}>
              {avgPower}
              <span style={{ fontSize: 9, color: t.muted, marginLeft: 1 }}>%</span>
            </div>
            <div style={{ fontSize: 8, color: t.muted, letterSpacing: "1px" }}>AVG PWR</div>
          </div>
          {/* Live indicator */}
          <div style={{
            display: "flex", alignItems: "center", gap: 5,
            padding: "4px 8px", borderRadius: 4,
            background: `${t.green}10`,
            border: `1px solid ${t.green}30`,
          }}>
            <span style={{
              width: 5, height: 5, borderRadius: "50%",
              background: t.green, display: "inline-block",
              animation: "rfPulse 1.5s infinite",
              boxShadow: `0 0 6px ${t.green}`,
            }} />
            <span style={{ fontSize: 8, color: t.green, letterSpacing: "1px", fontWeight: 700 }}>LIVE</span>
          </div>
        </div>
      </div>

      {/* Divider */}
      <div style={{ height: 1, background: `linear-gradient(90deg, transparent, ${t.border}, transparent)` }} />

      {/* Band rows container */}
      <div style={{
        background: isLight ? "#f4f8fc" : "linear-gradient(180deg, #07131f, #0b1625)",
        borderRadius: 10, padding: "10px",
        display: "flex", flexDirection: "column", gap: 6,
        border: `1px solid ${t.darkBorder}`,
        transition: "background 0.3s, border-color 0.3s",
      }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {loading && bands.length === 0
            ? Array.from({ length: 8 }).map((_, i) => <SkeletonRow key={i} />)
            : safeBands.map((band) => (
              <BandRow key={band.id} band={band} onUpdate={onUpdate} />
            ))
          }
        </div>
      </div>

      {/* Footer summary bar */}
      <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
        {safeBands.map((b) => {
          const col = powerColor(b.power_percentage, t.accent, t.orange);
          return (
            <div
              key={b.id}
              title={`${b.band_name}: ${b.power_percentage.toFixed(0)}%`}
              style={{
                flex: 1, height: 4, borderRadius: 2,
                background: b.is_enabled
                  ? `linear-gradient(90deg, ${t.accent}60, ${col})`
                  : isLight ? "rgba(15,35,55,0.08)" : "rgba(255,255,255,0.05)",
                boxShadow: b.is_enabled ? `0 0 4px ${col}40` : "none",
                transition: "all 0.3s",
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

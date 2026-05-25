/**
 * JammerHeader.tsx
 * Top command bar — fully dual-theme.
 *
 * Dark:  tactical military HUD — deep navy, cyan accents, neon glow
 * Light: aerospace defense console — white elevated bar, blue accents, soft shadows
 *
 * All colors come from JammerThemeContext tokens.
 * headerBg / chipBg / liveGreen* tokens drive the light-mode redesign.
 * NO hardcoded dark colors.
 */

import React, { useEffect, useState } from "react";
import type { JammerTelemetry } from "../../hooks/jammer/useJammerWebSocket";
import type { JammerThemeMode } from "../../context/JammerThemeContext";
import { useJammerTheme } from "../../context/JammerThemeContext";

// ── Status chip ───────────────────────────────────────────────────────────────
function Chip({
  label,
  value,
  valueColor,
}: {
  label: string;
  value: string;
  valueColor: string;
}) {
  const { t, mode } = useJammerTheme();
  const [hovered, setHovered] = useState(false);

  const bg = hovered && mode === "light"
    ? "rgba(0, 157, 255, 0.05)"
    : t.chipBg;

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        display:       "flex",
        flexDirection: "column",
        alignItems:    "center",
        gap:           1,
        padding:       "4px 10px",
        background:    bg,
        border:        `1px solid ${t.chipBorder}`,
        borderRadius:  5,
        boxShadow:     t.chipShadow,
        transition:    "background 0.2s, border-color 0.2s, box-shadow 0.2s",
        cursor:        "default",
        flexShrink:    0,
      }}
    >
      <span style={{
        fontSize:      8,
        color:         t.chipMuted,
        letterSpacing: "1.5px",
        textTransform: "uppercase",
        fontWeight:    600,
        transition:    "color 0.3s",
      }}>
        {label}
      </span>
      <span style={{
        fontSize:      11,
        fontWeight:    700,
        color:         valueColor,
        letterSpacing: "0.5px",
        transition:    "color 0.3s",
      }}>
        {value}
      </span>
    </div>
  );
}

// ── Live / Offline indicator ──────────────────────────────────────────────────
function LiveIndicator({ connected }: { connected: boolean }) {
  const { t, mode } = useJammerTheme();

  const dotColor  = connected
    ? t.liveGreen
    : t.red;
  const dotGlow   = connected
    ? t.liveGreenGlow
    : mode === "light"
      ? `0 0 6px ${t.red}40`
      : `0 0 8px ${t.red}`;
  const textColor = connected
    ? t.liveGreenText
    : t.red;

  return (
    <div style={{
      display:    "flex",
      alignItems: "center",
      gap:        6,
      fontSize:   11,
      fontWeight: 700,
      color:      textColor,
      transition: "color 0.3s",
    }}>
      <span style={{
        display:      "inline-block",
        width:        8,
        height:       8,
        borderRadius: "50%",
        background:   dotColor,
        boxShadow:    dotGlow,
        animation:    connected ? "j-header-blink 1.5s infinite" : "none",
        transition:   "background 0.3s, box-shadow 0.3s",
        flexShrink:   0,
      }} />
      {connected ? "LIVE" : "OFFLINE"}
    </div>
  );
}

// ── Theme toggle button ───────────────────────────────────────────────────────
function ThemeToggle({
  themeMode,
  onToggle,
}: {
  themeMode: JammerThemeMode;
  onToggle: () => void;
}) {
  const { t } = useJammerTheme();
  const [hovered, setHovered] = useState(false);

  return (
    <button
      onClick={onToggle}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      title={`Switch to ${themeMode === "dark" ? "light" : "dark"} mode`}
      style={{
        width:      28,
        height:     28,
        borderRadius: 6,
        border:     `1px solid ${t.chipBorder}`,
        background: hovered ? t.chipBg : "transparent",
        cursor:     "pointer",
        display:    "flex",
        alignItems: "center",
        justifyContent: "center",
        color:      t.accent,
        flexShrink: 0,
        transition: "background 0.2s, border-color 0.2s",
      }}
    >
      {themeMode === "dark"
        ? (
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="5" />
            <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
          </svg>
        ) : (
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
          </svg>
        )
      }
    </button>
  );
}

// ── Uptime formatter ──────────────────────────────────────────────────────────
function fmtUptime(s: number) {
  const h   = Math.floor(s / 3600);
  const m   = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

// ── JammerHeader ──────────────────────────────────────────────────────────────
export default function JammerHeader({
  telemetry,
  connected,
  themeMode,
  onThemeToggle,
}: {
  telemetry:      JammerTelemetry | null;
  connected:      boolean;
  themeMode?:     JammerThemeMode;
  onThemeToggle?: () => void;
}) {
  const { t, mode } = useJammerTheme();
  const [utc, setUtc] = useState(new Date().toUTCString().slice(0, -4));

  useEffect(() => {
    const tmr = setInterval(() => setUtc(new Date().toUTCString().slice(0, -4)), 1000);
    return () => clearInterval(tmr);
  }, []);

  return (
    <header style={{
      height:       46,
      background:   t.headerBg,
      borderBottom: `1px solid ${t.headerBorder}`,
      display:      "flex",
      alignItems:   "center",
      padding:      "0 14px",
      gap:          10,
      flexShrink:   0,
      boxShadow:    t.headerShadow,
      transition:   "background 0.3s, border-color 0.3s, box-shadow 0.3s",
      overflow:     "hidden",
    }}>
      <style>{`
        @keyframes j-header-blink { 0%,100%{opacity:1} 50%{opacity:0.35} }
      `}</style>

      {/* ── Branding ─────────────────────────────────────────────────── */}
      <div style={{
        display:    "flex",
        alignItems: "center",
        gap:        10,
        marginRight: 4,
        flexShrink: 0,
      }}>
        {/* Logo icon */}
        <div style={{
          width:           26,
          height:          26,
          borderRadius:    6,
          background:      t.headerLogoIconBg,
          border:          `1px solid ${t.headerLogoBorder}`,
          display:         "flex",
          alignItems:      "center",
          justifyContent:  "center",
          boxShadow:       t.headerLogoGlow,
          transition:      "background 0.3s, border-color 0.3s, box-shadow 0.3s",
          flexShrink:      0,
        }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={t.accent} strokeWidth="2">
            <circle cx="12" cy="12" r="3" />
            <path d="M12 2v4M12 18v4M2 12h4M18 12h4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
          </svg>
        </div>

        {/* Brand text */}
        <div>
          <div style={{
            fontSize:      11,
            fontWeight:    800,
            color:         t.headerBrandPrimary,
            letterSpacing: "2px",
            textTransform: "uppercase",
            transition:    "color 0.3s",
          }}>
            JAMMER EW
          </div>
          <div style={{
            fontSize:      8,
            color:         t.headerBrandSecondary,
            letterSpacing: "1px",
            transition:    "color 0.3s",
          }}>
            CONTROL SYSTEM
          </div>
        </div>
      </div>

      {/* ── Divider ──────────────────────────────────────────────────── */}
      <div style={{
        width:      1,
        height:     30,
        background: t.headerDivider,
        flexShrink: 0,
        transition: "background 0.3s",
      }} />

      {/* ── Status chips ─────────────────────────────────────────────── */}
      <div style={{
        display:  "flex",
        gap:      6,
        flex:     1,
        flexWrap: "wrap",
        minWidth: 0,
      }}>
        <Chip label="System"  value="OPERATIONAL"                                      valueColor={t.green}  />
        <Chip label="Jammer"  value="ACTIVE"                                           valueColor={t.accent} />
        <Chip label="Power"   value={`${telemetry?.power_output?.toFixed(1) ?? "—"}%`} valueColor={t.orange} />
        <Chip label="Temp"    value={`${telemetry?.system_temp?.toFixed(1) ?? "—"}°C`} valueColor={t.accent} />
        <Chip label="Uptime"  value={fmtUptime(telemetry?.uptime_seconds ?? 0)}        valueColor={t.accent} />
        <Chip label="UTC"     value={utc}                                               valueColor={mode === "light" ? "#102132" : t.accent} />
      </div>

      {/* ── Live indicator ───────────────────────────────────────────── */}
      <LiveIndicator connected={connected} />

      {/* ── Theme toggle ─────────────────────────────────────────────── */}
      {onThemeToggle && (
        <ThemeToggle
          themeMode={themeMode ?? mode}
          onToggle={onThemeToggle}
        />
      )}
    </header>
  );
}

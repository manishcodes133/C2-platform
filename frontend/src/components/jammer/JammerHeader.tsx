/**
 * JammerHeader.tsx
 * Top command bar with integrated horizontal Jammer navigation.
 */

import React from "react";
import type { JammerTelemetry } from "../../hooks/jammer/useJammerWebSocket";
import { useJammerTheme } from "../../context/JammerThemeContext";
import type { NavSection } from "./JammerDashboard";
import JammerSideNav from "./JammerSideNav";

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
      flexShrink: 0,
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

// ── JammerHeader ──────────────────────────────────────────────────────────────
export default function JammerHeader({
  telemetry,
  connected,
  activeSection,
  onSelectSection,
}: {
  telemetry?:     JammerTelemetry | null;
  connected?:     boolean;
  activeSection?: NavSection;
  onSelectSection?: (s: NavSection) => void;
}) {
  const { t } = useJammerTheme();

  return (
    <header style={{
      height:       48,
      background:   t.headerBg,
      borderBottom: `1px solid ${t.headerBorder}`,
      display:      "flex",
      alignItems:   "center",
      padding:      "0 14px",
      gap:          12,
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
        height:     28,
        background: t.headerDivider,
        flexShrink: 0,
        transition: "background 0.3s",
      }} />

      {/* ── Horizontal Navigation Tabs ────────────────────────────────── */}
      {activeSection && onSelectSection && (
        <JammerSideNav active={activeSection} onSelect={onSelectSection} />
      )}

      {/* ── Live indicator ───────────────────────────────────────────── */}
      {connected !== undefined && <LiveIndicator connected={connected} />}
    </header>
  );
}

/**
 * JammerSideNav.tsx
 * Sidebar navigation — fully dual-theme.
 *
 * Dark:  tactical military HUD — deep navy, cyan accents, neon active state
 * Light: aerospace defense console — clean white, blue accents, left-border active
 *
 * Uses sideNav* tokens from JammerThemeContext.
 * Hover state managed via local React state (no CSS :hover needed).
 * NO hardcoded dark colors.
 */

import React, { useState } from "react";
import type { NavSection } from "./JammerDashboard";
import { useJammerTheme } from "../../context/JammerThemeContext";

const NAV_ITEMS: { id: NavSection; label: string; icon: React.ReactNode }[] = [
  { id: "dashboard",        label: "Dashboard",           icon: <GridIcon /> },
  { id: "jammer-control",   label: "Jammer Control",      icon: <ZapIcon /> },
  { id: "spectrum",         label: "Spectrum Analyzer",   icon: <WaveIcon /> },
  { id: "threat-detection", label: "Threat Detection",    icon: <RadarIcon /> },
  { id: "signal-intel",     label: "Signal Intelligence", icon: <SignalIcon /> },
  { id: "ew-operations",    label: "EW Operations",       icon: <EWIcon /> },
  { id: "settings",         label: "System Settings",     icon: <SettingsIcon /> },
  { id: "logs",             label: "Logs & Reports",      icon: <LogIcon /> },
];

export default function JammerSideNav({
  active,
  onSelect,
}: {
  active: NavSection;
  onSelect: (s: NavSection) => void;
  /** @deprecated pass nothing — component reads theme directly */
  theme?: unknown;
}) {
  const { t, mode } = useJammerTheme();
  const [hoveredId, setHoveredId] = useState<NavSection | null>(null);

  // ── Sidebar surface ───────────────────────────────────────────────────────
  const sideNavBg = mode === "light"
    ? "linear-gradient(180deg, #ffffff 0%, #f3f8fc 100%)"
    : "linear-gradient(180deg, #06111f 0%, #081a2f 100%)";

  return (
    <nav
      style={{
        width:         160,
        background:    sideNavBg,
        borderRight:   `1px solid ${t.sideNavBorder}`,
        display:       "flex",
        flexDirection: "column",
        padding:       "8px 6px",
        gap:           2,
        flexShrink:    0,
        transition:    "background 0.3s, border-color 0.3s",
      }}
    >
      {/* Section label */}
      <div style={{
        fontSize:      8,
        color:         t.sideNavMuted,
        letterSpacing: "0.18em",
        padding:       "3px 8px 6px",
        textTransform: "uppercase",
        fontWeight:    500,
        transition:    "color 0.3s",
      }}>
        Navigation
      </div>

      {NAV_ITEMS.map(({ id, label, icon }) => {
        const isActive  = active === id;
        const isHovered = hoveredId === id && !isActive;

        // ── Per-item styling ────────────────────────────────────────────
        let itemBg: string;
        let itemBorder: string;
        let itemColor: string;
        let itemShadow: string;
        let itemBorderLeft: string;

        if (isActive) {
          if (mode === "light") {
            itemBg         = "linear-gradient(90deg, rgba(0,157,255,0.12), rgba(0,157,255,0.04))";
            itemBorder     = "1px solid transparent";
            itemBorderLeft = `4px solid ${t.sideNavActiveBorder}`;
            itemColor      = t.sideNavActiveText;
            itemShadow     = "none";
          } else {
            // Dark: gradient fill + left accent border + subtle outer glow
            itemBg         = t.sideNavActiveBg;
            itemBorder     = "1px solid transparent";
            itemBorderLeft = `3px solid ${t.sideNavActiveBorder}`;
            itemColor      = t.sideNavActiveText;
            itemShadow     = `0 0 12px rgba(0, 217, 255, 0.12)`;
          }
        } else if (isHovered) {
          itemBg         = t.sideNavHoverBg;
          itemBorder     = "1px solid transparent";
          itemBorderLeft = mode === "light" ? "4px solid transparent" : "3px solid transparent";
          itemColor      = mode === "light" ? t.sideNavText : t.sideNavText;
          itemShadow     = mode === "dark" ? "0 0 12px rgba(0, 217, 255, 0.08)" : "none";
        } else {
          itemBg         = "transparent";
          itemBorder     = "1px solid transparent";
          itemBorderLeft = mode === "light" ? "4px solid transparent" : "3px solid transparent";
          itemColor      = t.sideNavMuted;
          itemShadow     = "none";
        }

        const iconColor = isActive ? t.sideNavIconActive : t.sideNavIconNormal;

        return (
          <button
            key={id}
            onClick={() => onSelect(id)}
            onMouseEnter={() => setHoveredId(id)}
            onMouseLeave={() => setHoveredId(null)}
            style={{
              display:        "flex",
              alignItems:     "center",
              gap:            8,
              padding:        mode === "light"
                ? "7px 10px 7px 6px"
                : "7px 10px 7px 7px",
              borderRadius:   5,
              border:         itemBorder,
              borderLeft:     itemBorderLeft,
              background:     itemBg,
              color:          itemColor,
              fontSize:       11,
              fontWeight:     isActive ? 600 : 400,
              cursor:         "pointer",
              textAlign:      "left",
              transition:     "background 0.2s ease, border-color 0.2s ease, color 0.2s ease, box-shadow 0.2s ease, transform 0.15s ease",
              boxShadow:      itemShadow,
              width:          "100%",
              boxSizing:      "border-box",
              letterSpacing:  "0.02em",
            }}
          >
            {/* Icon — colored independently */}
            <span style={{
              color:      iconColor,
              opacity:    isActive ? 1 : (isHovered ? 1 : 0.75),
              flexShrink: 0,
              transition: "color 0.2s, opacity 0.2s",
              display:    "flex",
              alignItems: "center",
            }}>
              {icon}
            </span>
            {label}
          </button>
        );
      })}
    </nav>
  );
}

// ── Icon components ───────────────────────────────────────────────────────────
function GridIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="3" width="7" height="7"/>
      <rect x="14" y="3" width="7" height="7"/>
      <rect x="3" y="14" width="7" height="7"/>
      <rect x="14" y="14" width="7" height="7"/>
    </svg>
  );
}
function ZapIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
    </svg>
  );
}
function WaveIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M2 12 Q5 6 8 12 Q11 18 14 12 Q17 6 20 12 Q22 15 24 12"/>
    </svg>
  );
}
function RadarIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="10"/>
      <circle cx="12" cy="12" r="6"/>
      <circle cx="12" cy="12" r="2"/>
      <line x1="12" y1="12" x2="20" y2="4"/>
    </svg>
  );
}
function SignalIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M2 20h.01M7 20v-4M12 20v-8M17 20V8M22 4v16"/>
    </svg>
  );
}
function SettingsIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="3"/>
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
    </svg>
  );
}
function LogIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
      <polyline points="14 2 14 8 20 8"/>
      <line x1="16" y1="13" x2="8" y2="13"/>
      <line x1="16" y1="17" x2="8" y2="17"/>
      <polyline points="10 9 9 9 8 9"/>
    </svg>
  );
}

function EWIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="3"/>
      <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
    </svg>
  );
}

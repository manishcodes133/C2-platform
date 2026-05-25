/**
 * JammerFooter.tsx
 * Operational status bar — fully dual-theme.
 *
 * Dark:  tactical military HUD — deep navy, cyan accents
 * Light: aerospace defense console — white elevated bar, readable text, soft shadow
 *
 * All colors come from JammerThemeContext tokens.
 * footerBg / footerText / footerMuted tokens drive the light-mode redesign.
 * NO hardcoded dark colors.
 */

import React from "react";
import { useAuth } from "../../context/AuthContext";
import type { JammerTheme } from "../../context/JammerThemeContext";
import { useJammerTheme } from "../../context/JammerThemeContext";

// ── Status dot ────────────────────────────────────────────────────────────────
function StatusDot({ color, glow }: { color: string; glow: string }) {
  return (
    <span style={{
      display:      "inline-block",
      width:        5,
      height:       5,
      borderRadius: "50%",
      background:   color,
      boxShadow:    glow,
      flexShrink:   0,
      transition:   "background 0.3s, box-shadow 0.3s",
    }} />
  );
}

// ── Footer item ───────────────────────────────────────────────────────────────
function FooterItem({
  label,
  value,
  valueColor,
  dot,
  dotGlow,
}: {
  label:      string;
  value:      string;
  valueColor: string;
  dot?:       string;   // optional status dot color
  dotGlow?:   string;
}) {
  const { t } = useJammerTheme();

  return (
    <div style={{
      display:    "flex",
      gap:        5,
      alignItems: "center",
      flexShrink: 0,
    }}>
      {dot && dotGlow && <StatusDot color={dot} glow={dotGlow} />}
      <span style={{
        fontSize:      9,
        color:         t.footerMuted,
        letterSpacing: "1px",
        textTransform: "uppercase",
        fontWeight:    500,
        transition:    "color 0.3s",
      }}>
        {label}:
      </span>
      <span style={{
        fontSize:   10,
        color:      valueColor,
        fontWeight: 600,
        transition: "color 0.3s",
      }}>
        {value}
      </span>
    </div>
  );
}

// ── Divider ───────────────────────────────────────────────────────────────────
function FooterDivider() {
  const { t } = useJammerTheme();
  return (
    <div style={{
      width:      1,
      height:     18,
      background: t.footerBorder,
      flexShrink: 0,
      transition: "background 0.3s",
    }} />
  );
}

// ── JammerFooter ──────────────────────────────────────────────────────────────
export default function JammerFooter({
  /** @deprecated — component reads theme directly via useJammerTheme */
  theme: _ignored,
}: {
  theme?: JammerTheme;
}) {
  const { user }    = useAuth();
  const { t, mode } = useJammerTheme();

  // Status indicator colors — same hues, glow scaled by mode
  const onlineColor = t.green;
  const onlineGlow  = mode === "light"
    ? `0 0 5px ${t.green}40`
    : `0 0 6px ${t.green}`;
  const secureColor = t.accent;
  const secureGlow  = mode === "light"
    ? `0 0 5px ${t.accent}30`
    : `0 0 6px ${t.accent}`;

  return (
    <footer style={{
      height:     32,
      background: t.footerBg,
      borderTop:  `1px solid ${t.footerBorder}`,
      display:    "flex",
      alignItems: "center",
      padding:    "0 16px",
      gap:        16,
      flexShrink: 0,
      boxShadow:  t.footerShadow,
      transition: "background 0.3s, border-color 0.3s, box-shadow 0.3s",
      overflow:   "hidden",
    }}>
      <FooterItem
        label="Operator"
        value={user?.username ?? "UNKNOWN"}
        valueColor={t.footerText}
      />
      <FooterDivider />
      <FooterItem
        label="Clearance"
        value={user?.role ?? "OPERATOR"}
        valueColor={t.footerText}
      />
      <FooterDivider />
      <FooterItem
        label="System ID"
        value="EW-JAMMER-01"
        valueColor={t.accent}
      />
      <FooterDivider />
      <FooterItem
        label="Platform"
        value="C2-PLATFORM"
        valueColor={t.footerText}
      />
      <FooterDivider />
      <FooterItem
        label="Data Link"
        value="ONLINE"
        valueColor={onlineColor}
        dot={onlineColor}
        dotGlow={onlineGlow}
      />
      <FooterDivider />
      <FooterItem
        label="GPS"
        value="LOCKED"
        valueColor={secureColor}
        dot={secureColor}
        dotGlow={secureGlow}
      />

      {/* Right-aligned classification badge */}
      <div style={{ flex: 1 }} />
      <div style={{
        fontSize:      8,
        fontWeight:    700,
        letterSpacing: "2px",
        color:         mode === "light" ? "#607284" : t.muted,
        padding:       "2px 8px",
        borderRadius:  3,
        border:        `1px solid ${t.footerBorder}`,
        background:    mode === "light" ? "rgba(15,35,55,0.03)" : "rgba(255,255,255,0.03)",
        transition:    "all 0.3s",
        flexShrink:    0,
      }}>
        UNCLASSIFIED // EXERCISE
      </div>
    </footer>
  );
}

/**
 * JammerThemeContext.tsx
 * Isolated dark/light theme for the Jammer EW module only.
 * Does NOT touch the existing Radar/Tactical Map ThemeContext.
 *
 * All tokens map to CSS variables defined in styles/jammer-theme.css.
 * Canvas-based components (radar, waveform, spectrum) read tokens directly
 * from this context since CSS variables are not accessible inside canvas.
 */

import React, { createContext, useContext, useState, ReactNode } from "react";

export type JammerThemeMode = "dark" | "light";

// ── Full token shape ──────────────────────────────────────────────────────────
const DARK = {
  mode: "dark" as JammerThemeMode,

  // Backgrounds
  bg:              "#06111f",
  surface:         "rgba(5, 13, 22, 0.97)",
  panel:           "rgba(5, 13, 22, 0.97)",
  panelElevated:   "rgba(13, 24, 37, 0.98)",
  panelSecondary:  "rgba(0, 0, 0, 0.30)",
  overlayLight:    "rgba(0, 213, 255, 0.06)",
  overlayDark:     "rgba(0, 0, 0, 0.50)",

  // Borders
  border:          "rgba(0, 213, 255, 0.18)",
  panelBorder:     "rgba(0, 213, 255, 0.22)",
  darkBorder:      "rgba(0, 213, 255, 0.10)",

  // Text
  text:            "#c8e6f5",
  muted:           "#6a9ab8",
  mutedStrong:     "#8abcd4",

  // Accents
  accent:          "#00d5ff",
  orange:          "#ff8a00",
  green:           "#00ff88",
  red:             "#ff3b3b",

  // Navigation strips
  header:          "#040c16",
  nav:             "#040c16",
  footer:          "#040c16",

  // Header tokens
  headerBg:            "#040c16",
  headerBorder:        "rgba(0, 213, 255, 0.18)",
  headerShadow:        "0 1px 0 rgba(255,255,255,0.04)",
  headerLogoGlow:      "0 0 18px rgba(0, 213, 255, 0.35)",
  headerLogoIconBg:    "rgba(0, 0, 0, 0.30)",
  headerLogoBorder:    "rgba(0, 213, 255, 0.22)",
  headerBrandPrimary:  "#00d5ff",
  headerBrandSecondary:"#6a9ab8",
  headerDivider:       "rgba(0, 213, 255, 0.18)",

  // Status chip tokens (header pills)
  chipBg:          "rgba(0, 0, 0, 0.30)",
  chipBorder:      "rgba(0, 213, 255, 0.10)",
  chipShadow:      "none",
  chipText:        "#c8e6f5",
  chipMuted:       "#6a9ab8",

  // Live indicator
  liveGreen:       "#00ff88",
  liveGreenGlow:   "0 0 8px rgba(0, 255, 136, 0.80)",
  liveGreenText:   "#00ff88",

  // Footer tokens
  footerBg:        "#040c16",
  footerBorder:    "rgba(0, 213, 255, 0.18)",
  footerShadow:    "inset 0 1px 0 rgba(255,255,255,0.04)",
  footerText:      "#c8e6f5",
  footerMuted:     "#6a9ab8",

  // Power Control panel tokens
  powerPanelBg:        "linear-gradient(180deg, rgba(3,14,26,0.96) 0%, rgba(5,20,36,0.98) 100%)",
  powerPanelBorder:    "rgba(0, 210, 255, 0.14)",
  powerPanelShadow:    "0 0 24px rgba(0,180,255,0.08), inset 0 0 20px rgba(0,180,255,0.03)",
  powerTrackBg:        "rgba(255, 255, 255, 0.05)",
  powerTrackBorder:    "rgba(0, 217, 255, 0.12)",
  powerTickColor:      "rgba(180, 220, 255, 0.42)",
  powerTickLabel:      "#9fd8ff",
  powerBarFill0:       "#00d9ff",
  powerBarFill100:     "#ff9f1a",
  powerGaugeFill0:     "#00d9ff",
  powerGaugeFill100:   "#ff9f1a",
  powerGaugeTrack:     "rgba(0, 217, 255, 0.12)",
  powerGaugeGlow:      "0 0 14px rgba(0,217,255,0.12)",
  powerGaugeCenterBg:  "rgba(2, 10, 18, 0.92)",
  powerLabelPrimary:   "#dffcff",
  powerLabelSecondary: "#8fb7c9",
  powerValueWhite:     "#ffffff",
  powerDistJammer:     "#ff9f1a",
  powerDistSystem:     "#00b8ff",
  powerDistLabel:      "#bfe9ff",

  // Charts — always dark tactical RF core
  chartBg:         "linear-gradient(180deg, #030a12, #050d18)",
  chartBgSolid:    "#030a12",
  chartGrid:       "rgba(0, 213, 255, 0.08)",
  chartAxis:       "rgba(0, 213, 255, 0.18)",
  chartLabel:      "#9fd8ff",

  // Graph canvas tokens — waveform + FFT spectrum (theme-adaptive)
  graphBg0:        "#030a12",
  graphBg100:      "#050d18",
  graphGrid:       "rgba(0, 213, 255, 0.10)",
  graphAxis:       "rgba(0, 213, 255, 0.22)",
  graphLabel:      "#9fd8ff",
  graphLabelShadow:"rgba(0, 200, 255, 0.15)",
  graphBorder:     "rgba(0, 213, 255, 0.18)",
  graphScanRgb:    "0, 213, 255",
  graphGlowMult:   1.0,

  // Sidebar navigation tokens
  sideNavBg:           "#06111f",
  sideNavBorder:       "rgba(0, 213, 255, 0.15)",
  sideNavText:         "#a8dfff",
  sideNavMuted:        "#6f9fbb",
  sideNavHoverBg:      "rgba(0, 217, 255, 0.08)",
  sideNavActiveBg:     "linear-gradient(90deg, rgba(0,217,255,0.18), rgba(0,217,255,0.05))",
  sideNavActiveBorder: "#00d9ff",
  sideNavActiveText:   "#00d9ff",
  sideNavIconNormal:   "#7fcfff",
  sideNavIconActive:   "#00d9ff",

  // Radar canvas tokens (used directly in Canvas 2D API)
  radarBg0:        "rgba(0, 40, 60, 0.95)",
  radarBg65:       "rgba(0, 20, 35, 0.97)",
  radarBg100:      "rgba(2, 8, 18, 0.99)",
  radarCanvasBg:   "radial-gradient(circle at center, #071b29 0%, #020a12 100%)",
  radarRing:       "rgba(0, 213, 255, 0.12)",
  radarRingStrong: "rgba(0, 213, 255, 0.25)",
  radarCrosshair:  "rgba(0, 213, 255, 0.15)",
  radarDiag:       "rgba(0, 213, 255, 0.08)",
  radarSweep:      "#00d5ff",
  radarSweepRgb:   "0, 213, 255",
  radarSweepShadow:"#00d5ff",
  radarCenter:     "#00d5ff",
  radarCenterShadow:"#00d5ff",
  radarLabel:      "#8ccfff",
  radarBorder:     "rgba(0, 213, 255, 0.12)",
  radarLegendBg:   "rgba(4, 18, 32, 0.90)",
  radarLegendBorder:"rgba(0, 213, 255, 0.08)",
  radarIconBg:     "rgba(0, 213, 255, 0.12)",
  radarIconBorder: "rgba(0, 213, 255, 0.22)",
  radarTitle:      "#00d5ff",
  radarScanning:   "rgba(0, 213, 255, 0.90)",

  // Threat pulse rings
  threatPulseLow:    "rgba(0, 255, 136, 0.55)",
  threatPulseMedium: "rgba(255, 138, 0, 0.55)",
  threatPulseHigh:   "rgba(255, 59, 59, 0.65)",

  // Shadows
  cardShadow:      "0 4px 20px rgba(0, 0, 0, 0.65), inset 0 0 0 1px rgba(255,255,255,0.02)",
  glowCyan:        "rgba(0, 213, 255, 0.25)",
  glowOrange:      "rgba(255, 138, 0, 0.18)",
  glowGreen:       "rgba(0, 255, 136, 0.15)",
  glowRed:         "rgba(255, 59, 59, 0.15)",

  // Panel radius
  panelRadius:     "12px",
};

const LIGHT = {
  mode: "light" as JammerThemeMode,

  // Backgrounds — clean aerospace surfaces
  bg:              "#edf3f9",
  surface:         "#ffffff",
  panel:           "#ffffff",
  panelElevated:   "#f9fcff",
  panelSecondary:  "rgba(0, 157, 255, 0.06)",
  overlayLight:    "rgba(0, 157, 255, 0.05)",
  overlayDark:     "rgba(15, 35, 55, 0.06)",

  // Borders — subtle industrial
  border:          "rgba(15, 35, 55, 0.10)",
  panelBorder:     "rgba(15, 35, 55, 0.12)",
  darkBorder:      "rgba(15, 35, 55, 0.06)",

  // Text — high contrast, not harsh
  text:            "#102132",
  muted:           "#7a9ab0",
  mutedStrong:     "#506070",

  // Accents — aerospace blue palette
  accent:          "#009dff",
  orange:          "#ff8a00",
  green:           "#00b86b",
  red:             "#ff4d5a",

  // Navigation strips — stay tactical dark
  header:          "linear-gradient(90deg, #0c1e30, #0f2540)",
  nav:             "linear-gradient(180deg, #0c1e30, #0f2540)",
  footer:          "linear-gradient(90deg, #0c1e30, #0f2540)",

  // Header tokens — LIGHT MODE: premium white aerospace command bar
  headerBg:            "linear-gradient(180deg, #ffffff 0%, #f4f8fc 100%)",
  headerBorder:        "rgba(15, 35, 55, 0.08)",
  headerShadow:        "0 4px 16px rgba(15, 35, 55, 0.05)",
  headerLogoGlow:      "0 2px 8px rgba(0, 157, 255, 0.12)",
  headerLogoIconBg:    "rgba(0, 157, 255, 0.08)",
  headerLogoBorder:    "rgba(0, 157, 255, 0.20)",
  headerBrandPrimary:  "#102132",
  headerBrandSecondary:"#607284",
  headerDivider:       "rgba(15, 35, 55, 0.08)",

  // Status chip tokens — LIGHT MODE: clean white elevated chips
  chipBg:          "#ffffff",
  chipBorder:      "rgba(15, 35, 55, 0.08)",
  chipShadow:      "0 2px 8px rgba(15, 35, 55, 0.04)",
  chipText:        "#102132",
  chipMuted:       "#607284",

  // Live indicator — LIGHT MODE: reduced glow
  liveGreen:       "#00c16a",
  liveGreenGlow:   "0 0 8px rgba(0, 193, 106, 0.18)",
  liveGreenText:   "#00a15a",

  // Footer tokens — LIGHT MODE: clean operational status bar
  footerBg:        "linear-gradient(180deg, #ffffff 0%, #f3f8fc 100%)",
  footerBorder:    "rgba(15, 35, 55, 0.08)",
  footerShadow:    "0 -2px 10px rgba(15, 35, 55, 0.04)",
  footerText:      "#33475b",
  footerMuted:     "#6c7f92",

  // Power Control panel tokens — LIGHT MODE: clean aerospace power console
  powerPanelBg:        "#ffffff",
  powerPanelBorder:    "rgba(15, 35, 55, 0.08)",
  powerPanelShadow:    "0 4px 14px rgba(15,35,55,0.06), 0 0 0 1px rgba(15,35,55,0.04)",
  powerTrackBg:        "rgba(15, 35, 55, 0.06)",
  powerTrackBorder:    "rgba(15, 35, 55, 0.10)",
  powerTickColor:      "rgba(15, 35, 55, 0.20)",
  powerTickLabel:      "#5c6f82",
  powerBarFill0:       "#009dff",
  powerBarFill100:     "#ff8a00",
  powerGaugeFill0:     "#009dff",
  powerGaugeFill100:   "#ff8a00",
  powerGaugeTrack:     "rgba(15, 35, 55, 0.08)",
  powerGaugeGlow:      "0 2px 8px rgba(0,157,255,0.10)",
  powerGaugeCenterBg:  "#f4f8fc",
  powerLabelPrimary:   "#102132",
  powerLabelSecondary: "#607284",
  powerValueWhite:     "#102132",
  powerDistJammer:     "#ff8a00",
  powerDistSystem:     "#009dff",
  powerDistLabel:      "#33475b",

  // Charts — always dark tactical RF core even in light mode
  chartBg:         "linear-gradient(180deg, #06111a, #0b1625)",
  chartBgSolid:    "#06111a",
  chartGrid:       "rgba(0, 157, 255, 0.10)",
  chartAxis:       "rgba(0, 157, 255, 0.22)",
  chartLabel:      "rgba(100, 160, 200, 0.9)",

  // Graph canvas tokens — LIGHT MODE: clean aerospace pale-blue surface
  graphBg0:        "#f8fbff",
  graphBg100:      "#eef5fb",
  graphGrid:       "rgba(0, 120, 200, 0.08)",
  graphAxis:       "rgba(0, 120, 200, 0.14)",
  graphLabel:      "#5c6f82",
  graphLabelShadow:"rgba(0, 120, 200, 0.00)",
  graphBorder:     "rgba(15, 35, 55, 0.08)",
  graphScanRgb:    "0, 157, 255",
  graphGlowMult:   0.3,

  // Sidebar navigation tokens — LIGHT MODE: clean white aerospace nav
  sideNavBg:           "#ffffff",
  sideNavBorder:       "rgba(15, 35, 55, 0.08)",
  sideNavText:         "#33475b",
  sideNavMuted:        "#6c7f92",
  sideNavHoverBg:      "rgba(0, 157, 255, 0.06)",
  sideNavActiveBg:     "rgba(0, 157, 255, 0.10)",
  sideNavActiveBorder: "#009dff",
  sideNavActiveText:   "#009dff",
  sideNavIconNormal:   "#607284",
  sideNavIconActive:   "#009dff",

  // Radar canvas tokens — LIGHT MODE: clean aerospace radar on pale blue-white
  radarBg0:        "rgba(247, 251, 255, 1.0)",
  radarBg65:       "rgba(237, 245, 251, 1.0)",
  radarBg100:      "rgba(224, 236, 248, 1.0)",
  radarCanvasBg:   "radial-gradient(circle at center, #f7fbff 0%, #edf5fb 100%)",
  radarRing:       "rgba(0, 140, 255, 0.12)",
  radarRingStrong: "rgba(0, 140, 255, 0.22)",
  radarCrosshair:  "rgba(0, 140, 255, 0.14)",
  radarDiag:       "rgba(0, 140, 255, 0.08)",
  radarSweep:      "rgba(0, 170, 255, 0.85)",
  radarSweepRgb:   "0, 170, 255",
  radarSweepShadow:"rgba(0, 170, 255, 0.40)",
  radarCenter:     "#009dff",
  radarCenterShadow:"rgba(0, 157, 255, 0.50)",
  radarLabel:      "#5c6f82",
  radarBorder:     "rgba(0, 140, 255, 0.12)",
  radarLegendBg:   "#ffffff",
  radarLegendBorder:"rgba(15, 35, 55, 0.10)",
  radarIconBg:     "rgba(0, 157, 255, 0.10)",
  radarIconBorder: "rgba(0, 157, 255, 0.22)",
  radarTitle:      "#009dff",
  radarScanning:   "#009dff",

  // Threat pulse rings — light mode: slightly more opaque for visibility on pale bg
  threatPulseLow:    "rgba(0, 184, 107, 0.70)",
  threatPulseMedium: "rgba(255, 138, 0, 0.70)",
  threatPulseHigh:   "rgba(255, 77, 90, 0.80)",

  // Shadows — clean aerospace depth
  cardShadow:      "0 2px 12px rgba(15, 35, 55, 0.08), 0 0 0 1px rgba(15,35,55,0.06)",
  glowCyan:        "rgba(0, 157, 255, 0.15)",
  glowOrange:      "rgba(255, 138, 0, 0.12)",
  glowGreen:       "rgba(0, 184, 107, 0.12)",
  glowRed:         "rgba(255, 77, 90, 0.12)",

  // Panel radius
  panelRadius:     "12px",
};

export type JammerTheme = typeof DARK;

interface JammerThemeCtx {
  mode: JammerThemeMode;
  toggle: () => void;
  t: JammerTheme;
}

const Ctx = createContext<JammerThemeCtx>({ mode: "dark", toggle: () => {}, t: DARK });

const LS_KEY = "jammer_theme";

export function JammerThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<JammerThemeMode>(() => {
    try { return (localStorage.getItem(LS_KEY) as JammerThemeMode) ?? "dark"; }
    catch { return "dark"; }
  });

  const toggle = () => setMode((m: JammerThemeMode) => {
    const next: JammerThemeMode = m === "dark" ? "light" : "dark";
    try { localStorage.setItem(LS_KEY, next); } catch {}
    return next;
  });

  const t = mode === "dark" ? DARK : LIGHT;

  React.useEffect(() => {
    try {
      document.documentElement.dataset.theme = mode;
    } catch {}
  }, [mode]);

  return <Ctx.Provider value={{ mode, toggle, t }}>{children}</Ctx.Provider>;
}

export function useJammerTheme() { return useContext(Ctx); }

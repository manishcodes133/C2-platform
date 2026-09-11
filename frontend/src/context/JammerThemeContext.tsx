/**
 * JammerThemeContext.tsx
 * Integrated Theme Provider for the Jammer EW module.
 *
 * Bridges the central application ThemeContext to all Jammer panels,
 * controls, and Canvas-based components (radar, waveform, spectrum).
 *
 * Automatically synchronizes with global application dark/light theme tokens.
 */

import React, { createContext, useContext, ReactNode, useMemo } from "react";
import { useTheme } from "./ThemeContext";

export type JammerThemeMode = "dark" | "light";

export function getJammerThemeTokens(mode: JammerThemeMode, colors: Record<string, string>) {
  const isDark = mode === "dark";

  return {
    mode,

    // Backgrounds - matching main application design tokens
    bg: colors.background,
    surface: colors.surface,
    panel: colors.surface,
    panelElevated: colors.surfaceAlt,
    panelSecondary: isDark ? "rgba(11, 30, 51, 0.40)" : "rgba(0, 159, 227, 0.05)",
    overlayLight: isDark ? "rgba(0, 229, 255, 0.06)" : "rgba(0, 159, 227, 0.05)",
    overlayDark: isDark ? "rgba(0, 0, 0, 0.50)" : "rgba(11, 26, 43, 0.06)",

    // Borders - matching main application border tokens
    border: colors.border,
    panelBorder: colors.border,
    darkBorder: isDark ? "rgba(22, 50, 79, 0.60)" : "rgba(201, 216, 232, 0.60)",

    // Text - matching application typography hierarchy
    text: colors.textPrimary,
    muted: colors.textSecondary,
    mutedStrong: colors.textPrimary,

    // Accents
    accent: colors.primary,
    orange: colors.warning,
    green: colors.success,
    red: colors.danger,

    // Navigation strips
    header: colors.surface,
    nav: colors.surface,
    footer: colors.surface,

    // Header tokens
    headerBg: colors.surface,
    headerBorder: colors.border,
    headerShadow: isDark ? "0 1px 0 rgba(255,255,255,0.04)" : "0 2px 8px rgba(15, 35, 55, 0.04)",
    headerLogoGlow: isDark ? "0 0 14px rgba(0, 229, 255, 0.3)" : "0 2px 6px rgba(0, 159, 227, 0.12)",
    headerLogoIconBg: isDark ? "rgba(0, 0, 0, 0.30)" : "rgba(0, 159, 227, 0.08)",
    headerLogoBorder: colors.border,
    headerBrandPrimary: colors.textPrimary,
    headerBrandSecondary: colors.textSecondary,
    headerDivider: colors.border,

    // Status chip tokens (header pills)
    chipBg: colors.surfaceAlt,
    chipBorder: colors.border,
    chipShadow: "none",
    chipText: colors.textPrimary,
    chipMuted: colors.textSecondary,

    // Live indicator
    liveGreen: colors.success,
    liveGreenGlow: isDark ? "0 0 8px rgba(0, 255, 156, 0.6)" : "0 0 8px rgba(22, 163, 74, 0.3)",
    liveGreenText: colors.success,

    // Footer tokens
    footerBg: colors.surface,
    footerBorder: colors.border,
    footerShadow: isDark ? "inset 0 1px 0 rgba(255,255,255,0.04)" : "0 -2px 10px rgba(15, 35, 55, 0.04)",
    footerText: colors.textPrimary,
    footerMuted: colors.textSecondary,

    // Power Control panel tokens
    powerPanelBg: colors.surface,
    powerPanelBorder: colors.border,
    powerPanelShadow: isDark
      ? "0 0 20px rgba(0,229,255,0.06), inset 0 0 16px rgba(0,229,255,0.02)"
      : "0 4px 14px rgba(15,35,55,0.06)",
    powerTrackBg: isDark ? "rgba(255, 255, 255, 0.05)" : "rgba(15, 35, 55, 0.06)",
    powerTrackBorder: colors.border,
    powerTickColor: colors.textMuted,
    powerTickLabel: colors.textSecondary,
    powerBarFill0: colors.primary,
    powerBarFill100: colors.warning,
    powerGaugeFill0: colors.primary,
    powerGaugeFill100: colors.warning,
    powerGaugeTrack: isDark ? "rgba(0, 229, 255, 0.12)" : "rgba(15, 35, 55, 0.08)",
    powerGaugeGlow: isDark ? "0 0 14px rgba(0,229,255,0.15)" : "0 2px 8px rgba(0,159,227,0.10)",
    powerGaugeCenterBg: colors.surfaceAlt,
    powerLabelPrimary: colors.textPrimary,
    powerLabelSecondary: colors.textSecondary,
    powerValueWhite: colors.textPrimary,
    powerDistJammer: colors.warning,
    powerDistSystem: colors.primary,
    powerDistLabel: colors.textSecondary,

    // Charts
    chartBg: isDark ? "linear-gradient(180deg, #050B17, #081426)" : "linear-gradient(180deg, #F4F9FF, #E6F0FA)",
    chartBgSolid: colors.surface,
    chartGrid: isDark ? "rgba(0, 229, 255, 0.08)" : "rgba(0, 159, 227, 0.08)",
    chartAxis: colors.border,
    chartLabel: colors.textSecondary,

    // Graph canvas tokens
    graphBg0: colors.surface,
    graphBg100: colors.surfaceAlt,
    graphGrid: isDark ? "rgba(0, 229, 255, 0.08)" : "rgba(0, 159, 227, 0.08)",
    graphAxis: colors.border,
    graphLabel: colors.textSecondary,
    graphLabelShadow: "none",
    graphBorder: colors.border,
    graphScanRgb: isDark ? "0, 229, 255" : "0, 159, 227",
    graphGlowMult: isDark ? 1.0 : 0.3,

    // Sidebar navigation tokens
    sideNavBg: colors.surface,
    sideNavBorder: colors.border,
    sideNavText: colors.textSecondary,
    sideNavMuted: colors.textMuted,
    sideNavHoverBg: isDark ? "rgba(0, 229, 255, 0.08)" : "rgba(0, 159, 227, 0.08)",
    sideNavActiveBg: isDark
      ? "linear-gradient(90deg, rgba(0,229,255,0.15), rgba(0,229,255,0.03))"
      : "linear-gradient(90deg, rgba(0,159,227,0.12), rgba(0,159,227,0.03))",
    sideNavActiveBorder: colors.primary,
    sideNavActiveText: colors.primary,
    sideNavIconNormal: colors.textSecondary,
    sideNavIconActive: colors.primary,

    // Radar canvas tokens
    radarBg0: isDark ? "rgba(8, 20, 38, 0.95)" : "rgba(244, 249, 255, 1.0)",
    radarBg65: isDark ? "rgba(5, 11, 23, 0.97)" : "rgba(230, 240, 250, 1.0)",
    radarBg100: isDark ? "rgba(5, 11, 23, 0.99)" : "rgba(218, 232, 245, 1.0)",
    radarCanvasBg: isDark
      ? "radial-gradient(circle at center, #081426 0%, #050B17 100%)"
      : "radial-gradient(circle at center, #f4f9ff 0%, #e6f0fa 100%)",
    radarRing: isDark ? "rgba(0, 229, 255, 0.12)" : "rgba(0, 159, 227, 0.12)",
    radarRingStrong: isDark ? "rgba(0, 229, 255, 0.25)" : "rgba(0, 159, 227, 0.22)",
    radarCrosshair: isDark ? "rgba(0, 229, 255, 0.15)" : "rgba(0, 159, 227, 0.14)",
    radarDiag: isDark ? "rgba(0, 229, 255, 0.08)" : "rgba(0, 159, 227, 0.08)",
    radarSweep: colors.primary,
    radarSweepRgb: isDark ? "0, 229, 255" : "0, 159, 227",
    radarSweepShadow: colors.primary,
    radarCenter: colors.primary,
    radarCenterShadow: colors.primary,
    radarLabel: colors.textSecondary,
    radarBorder: colors.border,
    radarLegendBg: colors.surface,
    radarLegendBorder: colors.border,
    radarIconBg: isDark ? "rgba(0, 229, 255, 0.12)" : "rgba(0, 159, 227, 0.10)",
    radarIconBorder: colors.border,
    radarTitle: colors.primary,
    radarScanning: colors.primary,

    // Threat pulse rings
    threatPulseLow: colors.success,
    threatPulseMedium: colors.warning,
    threatPulseHigh: colors.danger,

    // Shadows
    cardShadow: isDark
      ? "0 4px 20px rgba(0, 0, 0, 0.45), inset 0 0 0 1px rgba(255,255,255,0.03)"
      : "0 2px 12px rgba(15, 35, 55, 0.06), 0 0 0 1px rgba(15,35,55,0.06)",
    glowCyan: isDark ? "rgba(0, 229, 255, 0.25)" : "rgba(0, 159, 227, 0.15)",
    glowOrange: isDark ? "rgba(255, 176, 32, 0.18)" : "rgba(217, 119, 6, 0.12)",
    glowGreen: isDark ? "rgba(0, 255, 156, 0.15)" : "rgba(22, 163, 74, 0.12)",
    glowRed: isDark ? "rgba(255, 59, 59, 0.15)" : "rgba(220, 38, 38, 0.12)",

    // Panel radius
    panelRadius: "10px",
  };
}

export type JammerTheme = ReturnType<typeof getJammerThemeTokens>;

interface JammerThemeCtx {
  mode: JammerThemeMode;
  toggle: () => void;
  t: JammerTheme;
}

const Ctx = createContext<JammerThemeCtx>({
  mode: "dark",
  toggle: () => {},
  t: getJammerThemeTokens("dark", {
    background: "#050B17",
    surface: "#081426",
    surfaceAlt: "#0B1E33",
    border: "#16324F",
    textPrimary: "#E6F1FF",
    textSecondary: "#7FB3D5",
    textMuted: "#4F6B85",
    primary: "#00E5FF",
    success: "#00FF9C",
    warning: "#FFB020",
    danger: "#FF3B3B",
  }),
});

export function JammerThemeProvider({ children }: { children: ReactNode }) {
  const { mode, theme, toggleTheme } = useTheme();

  const jammerThemeMode: JammerThemeMode = (mode as JammerThemeMode) || "dark";

  const t = useMemo(() => {
    return getJammerThemeTokens(jammerThemeMode, theme.colors as unknown as Record<string, string>);
  }, [jammerThemeMode, theme.colors]);

  return (
    <Ctx.Provider value={{ mode: jammerThemeMode, toggle: toggleTheme, t }}>
      {children}
    </Ctx.Provider>
  );
}

export function useJammerTheme() {
  return useContext(Ctx);
}

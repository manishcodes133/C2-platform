/**
 * radarThemeTokens.ts — Authoritative Semantic Theme Tokens for Radar PPI Scope Rendering
 *
 * Provides dedicated, high-contrast, military-grade color palettes for both
 * LIGHT (daylight tactical console) and DARK (night ops / blackout console) modes.
 */

export interface RadarPpiTheme {
  isDark: boolean;
  background: string;
  backgroundOuter: string;
  gridMinor: string;
  gridMajor: string;
  axis: string;
  label: string;
  labelBg: string;
  degreeLabel: string;
  degreeLabelBg: string;
  degreeLabelBorder: string;
  tickMajor: string;
  tickMinor: string;
  sweepTrailStart: string;
  sweepTrailEnd: string;
  sweepLine: string;
  sweepGlow: string;
  outerRing: string;
  centerOrigin: string;
  northMarker: string;
  northLabel: string;
  fovFill: string;
  fovRadial: string;
  fovArc: string;
  fovAxis: string;
  fovLabel: string;
  weatherColor: string;
  targetColors: {
    LOW: string;
    MEDIUM: string;
    HIGH: string;
    CRITICAL: string;
    JAMMED: string;
  };
  targetLabelText: string;
  targetLabelSubtext: string;
  trailColor: string;
}

/**
 * Converts a hex color + alpha float (0-1) to an rgba() string.
 */
export function hexToRgba(hex: string, alpha: number): string {
  if (!hex || !hex.startsWith("#")) return hex;
  const clean = hex.replace("#", "");
  let r = 0, g = 0, b = 0;
  if (clean.length === 3) {
    r = parseInt(clean[0] + clean[0], 16);
    g = parseInt(clean[1] + clean[1], 16);
    b = parseInt(clean[2] + clean[2], 16);
  } else if (clean.length >= 6) {
    r = parseInt(clean.slice(0, 2), 16);
    g = parseInt(clean.slice(2, 4), 16);
    b = parseInt(clean.slice(4, 6), 16);
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Returns the complete semantic theme token palette for the radar PPI canvas.
 *
 * @param isDark - True for dark mode, False for light mode
 * @param accent - Radar unit identity color (e.g. #00E5FF, #FFD700, #00FF9C, #F43F5E, #A855F7)
 */
export function getRadarPpiTheme(isDark: boolean, accent: string = "#00e5ff"): RadarPpiTheme {
  if (isDark) {
    return {
      isDark: true,
      background: "#020810",
      backgroundOuter: "#040d18",
      gridMinor: hexToRgba(accent, 0.12),
      gridMajor: hexToRgba(accent, 0.22),
      axis: hexToRgba(accent, 0.16),
      label: hexToRgba(accent, 0.75),
      labelBg: "rgba(2, 8, 16, 0.75)",
      degreeLabel: hexToRgba(accent, 0.95),
      degreeLabelBg: "rgba(3, 10, 20, 0.85)",
      degreeLabelBorder: hexToRgba(accent, 0.22),
      tickMajor: hexToRgba(accent, 0.90),
      tickMinor: hexToRgba(accent, 0.32),
      sweepTrailStart: "transparent",
      sweepTrailEnd: hexToRgba(accent, 0.24),
      sweepLine: hexToRgba(accent, 0.95),
      sweepGlow: accent,
      outerRing: hexToRgba(accent, 0.45),
      centerOrigin: accent,
      northMarker: hexToRgba(accent, 0.85),
      northLabel: hexToRgba(accent, 0.95),
      fovFill: hexToRgba(accent, 0.08),
      fovRadial: hexToRgba(accent, 0.55),
      fovArc: hexToRgba(accent, 0.80),
      fovAxis: hexToRgba(accent, 0.40),
      fovLabel: hexToRgba(accent, 0.85),
      weatherColor: "rgba(0, 229, 255, ",
      targetColors: {
        LOW: "#4ade80",
        MEDIUM: "#fbbf24",
        HIGH: "#f97316",
        CRITICAL: "#ef4444",
        JAMMED: "#8ba3c0",
      },
      targetLabelText: "#ffffff",
      targetLabelSubtext: "rgba(255, 255, 255, 0.7)",
      trailColor: "#ff4444",
    };
  }

  // ── Light Mode Tactical Palette ──────────────────────────────────────────
  // Non-glare cool neutral aviation surface with crisp high-contrast grid lines
  return {
    isDark: false,
    background: "#f4f8fa",
    backgroundOuter: "#e8eff4",
    gridMinor: "#c5d3de",
    gridMajor: "#8ea3b5",
    axis: "#9aaebd",
    label: "#334b5c",
    labelBg: "rgba(244, 248, 250, 0.88)",
    degreeLabel: "#0f172a",
    degreeLabelBg: "rgba(244, 248, 250, 0.92)",
    degreeLabelBorder: hexToRgba(accent, 0.35),
    tickMajor: accent,
    tickMinor: hexToRgba(accent, 0.40),
    sweepTrailStart: "transparent",
    sweepTrailEnd: hexToRgba(accent, 0.28),
    sweepLine: accent,
    sweepGlow: hexToRgba(accent, 0.5),
    outerRing: "#7d97a9",
    centerOrigin: accent,
    northMarker: "#1e3a52",
    northLabel: "#1e3a52",
    fovFill: hexToRgba(accent, 0.12),
    fovRadial: hexToRgba(accent, 0.65),
    fovArc: hexToRgba(accent, 0.90),
    fovAxis: hexToRgba(accent, 0.45),
    fovLabel: "#1e3a52",
    weatherColor: "rgba(70, 130, 180, ",
    targetColors: {
      LOW: "#15803d",
      MEDIUM: "#b45309",
      HIGH: "#c2410c",
      CRITICAL: "#b91c1c",
      JAMMED: "#64748b",
    },
    targetLabelText: "#0f172a",
    targetLabelSubtext: "#334155",
    trailColor: "#dc2626",
  };
}

/** Shared types for canvas radar scope rendering */

export interface ScopeTarget {
  id: string;
  distKm: number;
  azimuthDeg: number;
  speedKmh: number;
  heading: number;
  altitude: number;
  confidence: number;
  threatLevel: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  status: string;
  signalDbm: number;
  sources: string[];
  trail: [number, number][];
  jammed: boolean;
}

import type { RadarPpiTheme } from "./radarThemeTokens";

export interface ScopeConfig {
  maxRangeKm: number;
  rings: number[];
  sweepDeg: number;
  isDark: boolean;
  lockedId: string | null;
  showGrid: boolean;
  showRings: boolean;
  showTracks: boolean;
  showWeather: boolean;
  accentColor?: string;
  bearingDeg?: number;
  fovDeg?: number;
  theme?: RadarPpiTheme;
  azimuthIntervalDeg?: number;
}

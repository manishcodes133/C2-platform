/**
 * RadarSweepLayer.ts — Military C2 radar scope layer rendering:
 * - Background fill with non-glare surface & circular clip
 * - FOV coverage wedge & bearing axes
 * - Phosphor sweep trail with controlled gradient
 * - Concentric range rings & high-contrast distance labels
 * - 30° azimuth spokes & bearing labels
 * - High-intensity rotating sweep line with subtle glow
 * - Weather / clutter simulation overlay
 * - Radar chrome: outer ring, center dot, and North tick & label
 *
 * Theme-aware (consumes RadarPpiTheme for Light & Dark modes).
 */

import type { ScopeConfig } from "./radarScopeTypes";
import { getRadarPpiTheme, type RadarPpiTheme } from "./radarThemeTokens";

/** Military azimuth (CW from North) → canvas angle (CCW from East) */
export function azToCanvas(azDeg: number): number {
  return (azDeg - 90) * (Math.PI / 180);
}

export function polarToXY(
  cx: number, cy: number, R: number,
  azDeg: number, distFrac: number,
): [number, number] {
  const a = azToCanvas(azDeg);
  return [
    cx + R * distFrac * Math.cos(a),
    cy + R * distFrac * Math.sin(a),
  ];
}

export interface SweepLayerContext {
  cx: number;
  cy: number;
  R: number;
  dark: boolean;
  accent: string;
  theme: RadarPpiTheme;
}

function resolveAccent(cfg: ScopeConfig): string {
  return cfg.accentColor ?? "#00e5ff";
}

function safeRadius(value: number): number {
  const radius = Number(value);
  if (!Number.isFinite(radius)) return 1;
  return Math.max(1, radius);
}

function safeFraction(value: number): number {
  const fraction = Number(value);
  if (!Number.isFinite(fraction) || fraction <= 0) return 0;
  return Math.min(1, fraction);
}

/**
 * Layer 1: Background fill + circular clip (caller must ctx.restore after targets).
 */
export function drawRadarBackground(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  cfg: ScopeConfig,
): SweepLayerContext {
  const cx = W / 2;
  const cy = H / 2;
  const R = safeRadius(Math.min(cx, cy) - 15);
  const dark = cfg.isDark;
  const accent = resolveAccent(cfg);
  const theme = cfg.theme ?? getRadarPpiTheme(dark, accent);

  // Outer fill (matches card/panel background)
  ctx.fillStyle = theme.backgroundOuter;
  ctx.fillRect(0, 0, W, H);

  // Inner circular PPI background
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R + 2, 0, 2 * Math.PI);
  ctx.fillStyle = theme.background;
  ctx.fill();

  // Clip all subsequent sweep/grid rendering strictly inside the circular scope
  ctx.clip();

  return { cx, cy, R, dark, accent, theme };
}

/**
 * Layer 2: Phosphor sweep trail sector
 */
export function drawSweepTrail(
  ctx: CanvasRenderingContext2D,
  { cx, cy, R, theme }: SweepLayerContext,
  sweepDeg: number,
): void {
  const safeR = safeRadius(R);
  if (safeR <= 0) return;
  const sweepRad = azToCanvas(sweepDeg);
  const trailSpan = 55 * (Math.PI / 180);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(sweepRad);
  const sg = ctx.createLinearGradient(0, 0, safeR, 0);
  sg.addColorStop(0, theme.sweepTrailStart);
  sg.addColorStop(0.3, theme.isDark ? "rgba(0, 229, 255, 0.04)" : "rgba(2, 132, 199, 0.06)");
  sg.addColorStop(1, theme.sweepTrailEnd);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, safeR, -trailSpan, 0);
  ctx.closePath();
  ctx.fillStyle = sg;
  ctx.fill();
  ctx.restore();
}

/**
 * Layer 3: Concentric range rings with km labels
 */
/**
 * Layer 3: Concentric range rings
 */
export function drawRangeRings(
  ctx: CanvasRenderingContext2D,
  layer: SweepLayerContext,
  cfg: ScopeConfig,
): void {
  if (!cfg.showRings) return;

  const { cx, cy, R, theme } = layer;
  if (cfg.maxRangeKm <= 0 || !Number.isFinite(cfg.maxRangeKm)) return;

  const numRings = cfg.rings.length;
  cfg.rings.forEach((km, idx) => {
    const frac = safeFraction(km / cfg.maxRangeKm);
    if (frac <= 0) return;
    const ringRadius = safeRadius(R * frac);
    const isOutermost = idx === numRings - 1;

    ctx.beginPath();
    ctx.arc(cx, cy, ringRadius, 0, 2 * Math.PI);
    ctx.strokeStyle = isOutermost ? theme.gridMajor : theme.gridMinor;
    ctx.lineWidth = isOutermost ? 1.2 : 0.8;
    ctx.stroke();
  });
}

/**
 * Layer 3: Azimuth spokes every 30° with perimeter angular tick marks
 */
export function drawAzimuthGrid(
  ctx: CanvasRenderingContext2D,
  layer: SweepLayerContext,
  cfg: ScopeConfig,
): void {
  if (!cfg.showGrid) return;

  const { cx, cy, R, theme } = layer;
  const safeR = safeRadius(R);
  if (safeR <= 0) return;

  const interval = cfg.azimuthIntervalDeg ?? 30;

  // 1. Radial spokes from center to perimeter
  for (let az = 0; az < 360; az += interval) {
    const a = azToCanvas(az);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + safeR * Math.cos(a), cy + safeR * Math.sin(a));
    ctx.strokeStyle = (az % 90 === 0) ? theme.axis : theme.gridMinor;
    ctx.lineWidth = (az % 90 === 0) ? 1.0 : 0.5;
    ctx.stroke();
  }

  // 2. High-precision angular tick marks on circular perimeter
  // Major ticks every 30° (matching degree labels), Minor ticks every 10°
  const majorTickLen = Math.max(5, Math.min(8, safeR * 0.055));
  const minorTickLen = Math.max(2.5, Math.min(4.5, safeR * 0.03));

  for (let az = 0; az < 360; az += 10) {
    const a = azToCanvas(az);
    const isMajor = az % interval === 0;
    const tickLen = isMajor ? majorTickLen : minorTickLen;
    const rInner = safeR - tickLen;

    ctx.beginPath();
    ctx.moveTo(cx + rInner * Math.cos(a), cy + rInner * Math.sin(a));
    ctx.lineTo(cx + safeR * Math.cos(a), cy + safeR * Math.sin(a));
    ctx.strokeStyle = isMajor ? theme.tickMajor : theme.tickMinor;
    ctx.lineWidth = isMajor ? 1.4 : 0.8;
    ctx.stroke();
  }
}

/**
 * Layer 5: Range labels at 45° azimuth with contrast backing
 */
export function drawRangeLabels(
  ctx: CanvasRenderingContext2D,
  layer: SweepLayerContext,
  cfg: ScopeConfig,
): void {
  if (!cfg.showRings) return;
  const { cx, cy, R, theme } = layer;
  if (cfg.maxRangeKm <= 0 || !Number.isFinite(cfg.maxRangeKm)) return;

  const fontSize = Math.max(8.5, Math.min(12, Math.round(R * 0.035 + 5)));
  ctx.save();
  ctx.font = `600 ${fontSize}px 'Roboto Mono', 'SF Mono', monospace`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  cfg.rings.forEach((km) => {
    const frac = safeFraction(km / cfg.maxRangeKm);
    if (frac <= 0) return;
    const ringRadius = safeRadius(R * frac);

    const lx = cx + ringRadius * Math.cos(azToCanvas(45)) + 4;
    const ly = cy + ringRadius * Math.sin(azToCanvas(45));
    const text = `${km}km`;
    const metrics = ctx.measureText(text);

    const padX = 3;
    const padY = 2;
    const pillW = metrics.width + padX * 2;
    const pillH = fontSize + padY * 2;
    const px = lx - padX;
    const py = ly - pillH / 2;

    ctx.fillStyle = theme.labelBg;
    if (typeof ctx.roundRect === "function") {
      ctx.beginPath();
      ctx.roundRect(px, py, pillW, pillH, 2);
      ctx.fill();
    } else {
      ctx.fillRect(px, py, pillW, pillH);
    }

    ctx.fillStyle = theme.label;
    ctx.fillText(text, lx, ly);
  });
  ctx.restore();
}

/**
 * Layer 5: Military-grade Angular Degree Labels (0°, 30°, 60°, ..., 330°)
 *
 * Implements high-contrast, non-glare, responsive degree labels positioned
 * consistently near the circular perimeter, with backing pill to eliminate
 * radial grid / sweep phosphor collision.
 */
export function drawDegreeLabels(
  ctx: CanvasRenderingContext2D,
  layer: SweepLayerContext,
  cfg: ScopeConfig,
): void {
  if (!cfg.showGrid) return;

  const { cx, cy, R, theme } = layer;
  const safeR = safeRadius(R);
  if (safeR < 25) return;

  const interval = cfg.azimuthIntervalDeg ?? 30;
  const fontSize = Math.max(8.5, Math.min(12.5, Math.round(safeR * 0.035 + 5.5)));
  const majorTickLen = Math.max(5, Math.min(8, safeR * 0.055));

  // Position degree labels in the outer scope zone just inside the perimeter ticks,
  // guaranteeing they remain fully inside circular clipping threshold (R + 2).
  const labelRadius = Math.max(safeR * 0.80, Math.min(safeR * 0.88, safeR - majorTickLen - (fontSize * 0.55) - 3));

  ctx.save();
  ctx.font = `600 ${fontSize}px 'Roboto Mono', 'SF Mono', -apple-system, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (let az = 0; az < 360; az += interval) {
    // Military bearing (North-up clockwise) to canvas coordinates
    const a = azToCanvas(az);
    const lx = cx + labelRadius * Math.cos(a);
    const ly = cy + labelRadius * Math.sin(a);

    const text = `${az}°`;
    const metrics = ctx.measureText(text);
    const textW = metrics.width;
    const padX = 3;
    const padY = 2;
    const pillW = textW + padX * 2;
    const pillH = fontSize + padY * 2;
    const px = lx - pillW / 2;
    const py = ly - pillH / 2;

    // Subtle contrast backing pill to prevent radial spokes and sweep line interference
    ctx.fillStyle = theme.degreeLabelBg;
    if (typeof ctx.roundRect === "function") {
      ctx.beginPath();
      ctx.roundRect(px, py, pillW, pillH, 2.5);
      ctx.fill();
      ctx.strokeStyle = theme.degreeLabelBorder;
      ctx.lineWidth = 0.6;
      ctx.stroke();
    } else {
      ctx.fillRect(px, py, pillW, pillH);
    }

    // High-contrast degree label
    ctx.fillStyle = theme.degreeLabel;
    ctx.fillText(text, lx, ly);
  }

  ctx.restore();
}

/**
 * Layer 5: High-contrast rotating sweep line
 */
export function drawSweepLine(
  ctx: CanvasRenderingContext2D,
  layer: SweepLayerContext,
  sweepDeg: number,
): void {
  const { cx, cy, R, theme } = layer;
  const safeR = safeRadius(R);
  if (safeR <= 0) return;
  const sweepRad = azToCanvas(sweepDeg);

  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + safeR * Math.cos(sweepRad), cy + safeR * Math.sin(sweepRad));
  ctx.strokeStyle = theme.sweepLine;
  ctx.lineWidth = 1.6;
  ctx.shadowColor = theme.sweepGlow;
  ctx.shadowBlur = theme.isDark ? 8 : 4;
  ctx.stroke();
  ctx.shadowBlur = 0;
}

/**
 * Layer 6: Weather / clutter overlay
 */
export function drawWeatherOverlay(
  ctx: CanvasRenderingContext2D,
  layer: SweepLayerContext,
  cfg: ScopeConfig,
): void {
  if (!cfg.showWeather) return;

  const { cx, cy, R, theme } = layer;
  const safeR = safeRadius(R);
  if (safeR <= 0) return;
  const phase = (cfg.sweepDeg / 360) * Math.PI * 2;
  const blobs = [
    { az: 40, d: 0.45, r: R * 0.18, a: 0.08 },
    { az: 110, d: 0.65, r: R * 0.22, a: 0.06 },
    { az: 200, d: 0.35, r: R * 0.15, a: 0.09 },
    { az: 290, d: 0.55, r: R * 0.20, a: 0.07 },
    { az: 155, d: 0.80, r: R * 0.14, a: 0.05 },
  ];
  blobs.forEach(({ az, d, r, a }) => {
    const driftAz = az + Math.sin(phase + az * 0.05) * 8;
    const driftD = d + Math.cos(phase + az * 0.03) * 0.05;
    const [bx, by] = polarToXY(cx, cy, R, driftAz, Math.min(driftD, 0.95));
    const safeRBlob = safeRadius(r);
    const grad = ctx.createRadialGradient(bx, by, 0, bx, by, safeRBlob);
    grad.addColorStop(0, theme.weatherColor + (a * 1.5) + ")");
    grad.addColorStop(0.5, theme.weatherColor + a + ")");
    grad.addColorStop(1, theme.weatherColor + "0)");
    ctx.beginPath();
    ctx.arc(bx, by, safeRBlob, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
  });
}

/**
 * Layer 7: Outer ring, center dot, North tick & label (call after ctx.restore())
 */
export function drawRadarChrome(
  ctx: CanvasRenderingContext2D,
  layer: SweepLayerContext,
  _cfg: ScopeConfig,
): void {
  const { cx, cy, R, theme } = layer;
  const safeR = safeRadius(R);

  // Outer boundary ring
  ctx.beginPath();
  ctx.arc(cx, cy, safeR, 0, 2 * Math.PI);
  ctx.strokeStyle = theme.outerRing;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Center radar origin dot
  ctx.beginPath();
  ctx.arc(cx, cy, 3.5, 0, 2 * Math.PI);
  ctx.fillStyle = theme.centerOrigin;
  ctx.shadowColor = theme.sweepGlow;
  ctx.shadowBlur = theme.isDark ? 8 : 3;
  ctx.fill();
  ctx.shadowBlur = 0;

  // North cardinal tick & letter on outer bezel (exterior reference datum)
  ctx.beginPath();
  ctx.moveTo(cx, cy - safeR - 3);
  ctx.lineTo(cx, cy - safeR + 4);
  ctx.strokeStyle = theme.northMarker;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = theme.northLabel;
  ctx.font = "bold 10px 'Roboto Mono', 'SF Mono', monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("N", cx, cy - safeR - 8);
}

/**
 * Layer 8: Directional FOV sector visualization: active coverage wedge, radials, and bearing axis
 */
export function drawFovSector(
  ctx: CanvasRenderingContext2D,
  layer: SweepLayerContext,
  cfg: ScopeConfig,
): void {
  const fov = cfg.fovDeg;
  if (fov === undefined || fov <= 0 || fov >= 360) return;

  const { cx, cy, R, theme } = layer;
  const safeR = safeRadius(R);
  if (safeR <= 0) return;

  const bearing = ((cfg.bearingDeg ?? 0) % 360 + 360) % 360;
  const halfFov = fov / 2;
  const startDeg = (bearing - halfFov + 360) % 360;
  const endDeg = (bearing + halfFov + 360) % 360;

  const startRad = azToCanvas(startDeg);
  const endRad = azToCanvas(endDeg);
  const bearingRad = azToCanvas(bearing);

  ctx.save();

  // 1. Highlight fill for active sector
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, safeR, startRad, endRad, false);
  ctx.closePath();
  ctx.fillStyle = theme.fovFill;
  ctx.fill();

  // 2. Boundary radials
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + safeR * Math.cos(startRad), cy + safeR * Math.sin(startRad));
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + safeR * Math.cos(endRad), cy + safeR * Math.sin(endRad));
  ctx.strokeStyle = theme.fovRadial;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // 3. Outer sector arc
  ctx.beginPath();
  ctx.arc(cx, cy, safeR, startRad, endRad, false);
  ctx.strokeStyle = theme.fovArc;
  ctx.lineWidth = 2;
  ctx.stroke();

  // 4. Centerline bearing axis (dashed)
  ctx.beginPath();
  ctx.setLineDash([3, 3]);
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + safeR * Math.cos(bearingRad), cy + safeR * Math.sin(bearingRad));
  ctx.strokeStyle = theme.fovAxis;
  ctx.lineWidth = 1;
  ctx.stroke();

  // 5. Bearing & FOV label with background pill
  ctx.setLineDash([]);
  const labelDist = Math.max(15, safeR * 0.4);
  const lx = cx + labelDist * Math.cos(bearingRad);
  const ly = cy + labelDist * Math.sin(bearingRad);
  const labelText = `${bearing.toFixed(0)}° / ${fov.toFixed(0)}°`;

  ctx.font = "bold 8px 'Roboto Mono', monospace";
  ctx.textAlign = "center";
  const metrics = ctx.measureText(labelText);
  ctx.fillStyle = theme.labelBg;
  ctx.fillRect(lx - metrics.width / 2 - 2, ly - 7, metrics.width + 4, 10);

  ctx.fillStyle = theme.fovLabel;
  ctx.fillText(labelText, lx, ly);

  ctx.restore();
}

/**
 * RadarSweepLayer — grid, range rings, sweep trail, sweep line, weather overlay.
 * Pure canvas; no React. Used by RadarCanvas.drawRadarScope.
 */
import type { ScopeConfig } from "./radarScopeTypes";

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
}

function resolveAccent(cfg: ScopeConfig): string {
  return cfg.accentColor ?? (cfg.isDark ? "#00e5ff" : "#0066cc");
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

/** Background fill + circular clip (caller must ctx.restore after targets). */
export function drawRadarBackground(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  cfg: ScopeConfig,
): SweepLayerContext {
  const cx = W / 2;
  const cy = H / 2;
  const R = safeRadius(Math.min(cx, cy) - 18);
  const dark = cfg.isDark;
  const accent = resolveAccent(cfg);

  ctx.fillStyle = dark ? "#020810" : "#e8f2fa";
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R + 2, 0, 2 * Math.PI);
  ctx.clip();

  return { cx, cy, R, dark, accent };
}

/** Phosphor sweep trail sector */
export function drawSweepTrail(
  ctx: CanvasRenderingContext2D,
  { cx, cy, R, dark }: SweepLayerContext,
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
  sg.addColorStop(0, "transparent");
  sg.addColorStop(0.3, dark ? "rgba(0,229,255,0.03)" : "rgba(0,100,200,0.04)");
  sg.addColorStop(1, dark ? "rgba(0,229,255,0.18)" : "rgba(0,100,200,0.14)");
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, safeR, -trailSpan, 0);  // use safeR — R can be negative when canvas is tiny
  ctx.closePath();
  ctx.fillStyle = sg;
  ctx.fill();
  ctx.restore();
}

/** Concentric range rings with km labels */
export function drawRangeRings(
  ctx: CanvasRenderingContext2D,
  layer: SweepLayerContext,
  cfg: ScopeConfig,
): void {
  if (!cfg.showRings) return;

  const { cx, cy, R, dark } = layer;
  const GRID = dark ? "rgba(0,229,255,0.10)" : "rgba(0,80,160,0.12)";
  const GRID_LABEL = dark ? "rgba(0,229,255,0.45)" : "rgba(0,60,120,0.6)";

  ctx.font = "9px monospace";
  ctx.textAlign = "left";
  if (cfg.maxRangeKm <= 0 || !Number.isFinite(cfg.maxRangeKm)) return;
  cfg.rings.forEach((km) => {
    const frac = safeFraction(km / cfg.maxRangeKm);
    if (frac <= 0) return;
    const ringRadius = safeRadius(R * frac);
    ctx.beginPath();
    ctx.arc(cx, cy, ringRadius, 0, 2 * Math.PI);
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    ctx.stroke();
    const lx = cx + R * frac * Math.cos(azToCanvas(45)) + 3;
    const ly = cy + R * frac * Math.sin(azToCanvas(45)) - 2;
    ctx.fillStyle = GRID_LABEL;
    ctx.fillText(`${km}km`, lx, ly);
  });
}

/** Azimuth spokes every 30° */
export function drawAzimuthGrid(
  ctx: CanvasRenderingContext2D,
  layer: SweepLayerContext,
  cfg: ScopeConfig,
): void {
  if (!cfg.showGrid) return;

  const { cx, cy, R, dark } = layer;
  const safeR = safeRadius(R);
  if (safeR <= 0) return;
  const GRID = dark ? "rgba(0,229,255,0.10)" : "rgba(0,80,160,0.12)";
  const GRID_LABEL = dark ? "rgba(0,229,255,0.45)" : "rgba(0,60,120,0.6)";

  for (let az = 0; az < 360; az += 30) {
    const a = azToCanvas(az);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + R * Math.cos(a), cy + R * Math.sin(a));
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 0.5;
    ctx.stroke();
    const lx = cx + (R + 10) * Math.cos(a);
    const ly = cy + (R + 10) * Math.sin(a);
    ctx.fillStyle = GRID_LABEL;
    ctx.font = "8px monospace";
    ctx.textAlign = "center";
    ctx.fillText(`${az}°`, lx, ly + 3);
  }
}

/** Rotating sweep line */
export function drawSweepLine(
  ctx: CanvasRenderingContext2D,
  layer: SweepLayerContext,
  sweepDeg: number,
): void {
  const { cx, cy, R, dark, accent } = layer;
  const safeR = safeRadius(R);
  if (safeR <= 0) return;
  const sweepRad = azToCanvas(sweepDeg);

  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + safeR * Math.cos(sweepRad), cy + safeR * Math.sin(sweepRad));
  ctx.strokeStyle = dark ? `${accent}f2` : "rgba(0,100,200,0.9)";
  ctx.lineWidth = 1.5;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 6;
  ctx.stroke();
  ctx.shadowBlur = 0;
}

/** Weather / clutter overlay */
export function drawWeatherOverlay(
  ctx: CanvasRenderingContext2D,
  layer: SweepLayerContext,
  cfg: ScopeConfig,
): void {
  if (!cfg.showWeather) return;

  const { cx, cy, R, dark } = layer;
  const safeR = safeRadius(R);
  if (safeR <= 0) return;
  const phase = (cfg.sweepDeg / 360) * Math.PI * 2;
  const blobs = [
    { az: 40, d: 0.45, r: R * 0.18, a: 0.10 },
    { az: 110, d: 0.65, r: R * 0.22, a: 0.08 },
    { az: 200, d: 0.35, r: R * 0.15, a: 0.12 },
    { az: 290, d: 0.55, r: R * 0.20, a: 0.09 },
    { az: 155, d: 0.80, r: R * 0.14, a: 0.07 },
  ];
  blobs.forEach(({ az, d, r, a }) => {
    const driftAz = az + Math.sin(phase + az * 0.05) * 8;
    const driftD = d + Math.cos(phase + az * 0.03) * 0.05;
    const [bx, by] = polarToXY(cx, cy, R, driftAz, Math.min(driftD, 0.95));
    const safeR = safeRadius(r);
    const grad = ctx.createRadialGradient(bx, by, 0, bx, by, safeR);
    const col = dark ? "rgba(0,229,255," : "rgba(0,100,200,";
    grad.addColorStop(0, col + (a * 1.5) + ")");
    grad.addColorStop(0.5, col + a + ")");
    grad.addColorStop(1, col + "0)");
    ctx.beginPath();
    ctx.arc(bx, by, safeR, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
  });
  const fogGrad = ctx.createRadialGradient(cx, cy, R * 0.3, cx, cy, R);
  fogGrad.addColorStop(0, "transparent");
  fogGrad.addColorStop(1, dark ? "rgba(0,229,255,0.04)" : "rgba(0,100,200,0.05)");
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = fogGrad;
  ctx.fill();
}

/** Outer ring, centre dot, north tick — call after ctx.restore() from clip */
export function drawRadarChrome(
  ctx: CanvasRenderingContext2D,
  layer: SweepLayerContext,
  cfg: ScopeConfig,
): void {
  const { cx, cy, R, dark, accent } = layer;

  const safeR = safeRadius(R);
  ctx.beginPath();
  ctx.arc(cx, cy, safeR, 0, 2 * Math.PI);
  ctx.strokeStyle = dark ? `${accent}40` : "rgba(0,80,160,0.3)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, 2 * Math.PI);
  ctx.fillStyle = accent;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 10;
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.beginPath();
  ctx.moveTo(cx, cy - R - 2);
  ctx.lineTo(cx, cy - R + 6);
  ctx.strokeStyle = dark ? `${accent}99` : "rgba(0,80,160,0.6)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = dark ? `${accent}b3` : "rgba(0,80,160,0.7)";
  ctx.font = "9px monospace";
  ctx.textAlign = "center";
  ctx.fillText("N", cx, cy - R - 5);
}

/** Directional FOV sector visualization: active coverage wedge, radials, and bearing axis */
export function drawFovSector(
  ctx: CanvasRenderingContext2D,
  layer: SweepLayerContext,
  cfg: ScopeConfig,
): void {
  const fov = cfg.fovDeg;
  if (fov === undefined || fov <= 0 || fov >= 360) return;

  const { cx, cy, R, dark, accent } = layer;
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

  // 1. Subtle highlight for active sector
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, safeR, startRad, endRad, false);
  ctx.closePath();
  ctx.fillStyle = dark ? `${accent}0e` : "rgba(0,100,200,0.06)";
  ctx.fill();

  // 2. Boundary radials
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + safeR * Math.cos(startRad), cy + safeR * Math.sin(startRad));
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + safeR * Math.cos(endRad), cy + safeR * Math.sin(endRad));
  ctx.strokeStyle = dark ? `${accent}70` : "rgba(0,100,200,0.6)";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // 3. Outer sector arc
  ctx.beginPath();
  ctx.arc(cx, cy, safeR, startRad, endRad, false);
  ctx.strokeStyle = dark ? `${accent}cc` : "rgba(0,100,200,0.85)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // 4. Centerline bearing axis (dashed)
  ctx.beginPath();
  ctx.setLineDash([3, 3]);
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + safeR * Math.cos(bearingRad), cy + safeR * Math.sin(bearingRad));
  ctx.strokeStyle = dark ? `${accent}50` : "rgba(0,100,200,0.4)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // 5. Bearing & FOV label
  ctx.setLineDash([]);
  const labelDist = Math.max(15, safeR * 0.4);
  const lx = cx + labelDist * Math.cos(bearingRad);
  const ly = cy + labelDist * Math.sin(bearingRad);
  ctx.fillStyle = dark ? `${accent}99` : "rgba(0,80,160,0.8)";
  ctx.font = "8px monospace";
  ctx.textAlign = "center";
  ctx.fillText(`${bearing.toFixed(0)}° / ${fov.toFixed(0)}°`, lx, ly);

  ctx.restore();
}


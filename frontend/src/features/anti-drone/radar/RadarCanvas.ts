/**
 * RadarCanvas — pure canvas drawing engine for the military radar scope.
 * No React dependencies — called from a rAF loop.
 *
 * Coordinate system:
 *   North = up (−π/2 in canvas terms)
 *   Angles measured clockwise from North (military convention)
 *   r = distance / maxRange, clamped to [0, 1]
 *
 * Features:
 *   - Concentric range rings with km labels
 *   - Azimuth spokes (every 30°) with degree labels
 *   - Rotating sweep with phosphor trail (conical gradient)
 *   - Per-target: glow blip, heading tick, lock reticle, label
 *   - Sweep-pass brightening: target glows when sweep crosses it
 *   - Fading ghost trail (last N positions)
 *   - Theme-aware (dark / light)
 */

export interface ScopeTarget {
  id:           string;
  distKm:       number;    // distance from base in km
  azimuthDeg:   number;    // clockwise from North, 0–360
  speedKmh:     number;
  heading:      number;    // 0–360, clockwise from North
  altitude:     number;
  confidence:   number;    // 0–1
  threatLevel:  "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  status:       string;
  signalDbm:    number;
  sources:      string[];
  trail:        [number, number][];  // [azDeg, distKm][]
  jammed:       boolean;
}

export interface ScopeConfig {
  maxRangeKm:  number;
  rings:       number[];   // km values for rings, e.g. [2, 5, 10, 15]
  sweepDeg:    number;     // current sweep angle (0–360, clockwise from North)
  isDark:      boolean;
  lockedId:    string | null;
  // ── Display toggles (wired to bottom bar) ─────────────────────────────────
  showGrid:    boolean;    // azimuth spokes + range ring labels
  showRings:   boolean;    // concentric distance circles
  showTracks:  boolean;    // target blips + trails
  showWeather: boolean;    // interference / clutter overlay
}

// ── Color palette ─────────────────────────────────────────────────────────────
const THREAT_COLOR: Record<string, string> = {
  LOW:      "#4ade80",
  MEDIUM:   "#fbbf24",
  HIGH:     "#f97316",
  CRITICAL: "#ef4444",
};

function hexAlpha(hex: string, a: number): string {
  // Convert #rrggbb to rgba
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${a})`;
}

// ── Coordinate helpers ────────────────────────────────────────────────────────
/** Military azimuth (CW from North) → canvas angle (CCW from East) */
function azToCanvas(azDeg: number): number {
  return (azDeg - 90) * (Math.PI / 180);
}

function polarToXY(
  cx: number, cy: number, R: number,
  azDeg: number, distFrac: number,
): [number, number] {
  const a = azToCanvas(azDeg);
  return [
    cx + R * distFrac * Math.cos(a),
    cy + R * distFrac * Math.sin(a),
  ];
}

// ── Main draw function ────────────────────────────────────────────────────────
export function drawRadarScope(
  ctx:     CanvasRenderingContext2D,
  W:       number,
  H:       number,
  targets: ScopeTarget[],
  cfg:     ScopeConfig,
): void {
  const cx = W / 2;
  const cy = H / 2;
  const R  = Math.min(cx, cy) - 18;

  const dark = cfg.isDark;
  const BG   = dark ? "#020810" : "#e8f2fa";
  const GRID = dark ? "rgba(0,229,255,0.10)" : "rgba(0,80,160,0.12)";
  const GRID_LABEL = dark ? "rgba(0,229,255,0.45)" : "rgba(0,60,120,0.6)";
  const SWEEP_COLOR = dark ? "#00e5ff" : "#0066cc";
  const CENTER_COLOR = dark ? "#00e5ff" : "#0055aa";

  // ── Background ────────────────────────────────────────────────────────────
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  // Clip to circle
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R + 2, 0, 2 * Math.PI);
  ctx.clip();

  // ── Phosphor sweep trail ──────────────────────────────────────────────────
  const sweepRad = azToCanvas(cfg.sweepDeg);
  const trailSpan = 55 * (Math.PI / 180); // 55° trail

  const trailGrad = ctx.createConicalGradient
    ? null  // not standard — use arc sector fallback
    : null;

  // Fallback: filled arc sector with radial gradient
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(sweepRad);
  const sg = ctx.createLinearGradient(0, 0, R, 0);
  sg.addColorStop(0, "transparent");
  sg.addColorStop(0.3, dark ? "rgba(0,229,255,0.03)" : "rgba(0,100,200,0.04)");
  sg.addColorStop(1,   dark ? "rgba(0,229,255,0.18)" : "rgba(0,100,200,0.14)");
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, R, -trailSpan, 0);
  ctx.closePath();
  ctx.fillStyle = sg;
  ctx.fill();
  ctx.restore();

  // ── Range rings ───────────────────────────────────────────────────────────
  if (cfg.showRings) {
    ctx.font = "9px monospace";
    ctx.textAlign = "left";
    cfg.rings.forEach((km) => {
      const frac = km / cfg.maxRangeKm;
      if (frac > 1) return;
      ctx.beginPath();
      ctx.arc(cx, cy, R * frac, 0, 2 * Math.PI);
      ctx.strokeStyle = GRID;
      ctx.lineWidth = 1;
      ctx.stroke();
      // Label at NE position
      const lx = cx + R * frac * Math.cos(azToCanvas(45)) + 3;
      const ly = cy + R * frac * Math.sin(azToCanvas(45)) - 2;
      ctx.fillStyle = GRID_LABEL;
      ctx.fillText(`${km}km`, lx, ly);
    });
  }

  // ── Azimuth spokes (every 30°) ────────────────────────────────────────────
  if (cfg.showGrid) {
    for (let az = 0; az < 360; az += 30) {
      const a = azToCanvas(az);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + R * Math.cos(a), cy + R * Math.sin(a));
      ctx.strokeStyle = GRID;
      ctx.lineWidth = 0.5;
      ctx.stroke();
      // Degree label at rim
      const lx = cx + (R + 10) * Math.cos(a);
      const ly = cy + (R + 10) * Math.sin(a);
      ctx.fillStyle = GRID_LABEL;
      ctx.font = "8px monospace";
      ctx.textAlign = "center";
      ctx.fillText(`${az}°`, lx, ly + 3);
    }
  }

  // ── Sweep line ────────────────────────────────────────────────────────────
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + R * Math.cos(sweepRad), cy + R * Math.sin(sweepRad));
  ctx.strokeStyle = dark ? "rgba(0,229,255,0.95)" : "rgba(0,100,200,0.9)";
  ctx.lineWidth = 1.5;
  ctx.shadowColor = SWEEP_COLOR;
  ctx.shadowBlur = 6;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // ── Targets ───────────────────────────────────────────────────────────────
  if (cfg.showTracks) {
    targets.forEach((t) => {
      const distFrac = Math.min(t.distKm / cfg.maxRangeKm, 0.97);
      const [bx, by] = polarToXY(cx, cy, R, t.azimuthDeg, distFrac);
      const color     = THREAT_COLOR[t.threatLevel] ?? "#4ade80";
      const isLocked  = t.id === cfg.lockedId;
      const isCrit    = t.threatLevel === "CRITICAL" || t.threatLevel === "HIGH";

      // Sweep-pass glow: brighten if sweep is within 15° of target
      const sweepDiff = Math.abs(((cfg.sweepDeg - t.azimuthDeg + 540) % 360) - 180);
      const sweepBoost = sweepDiff < 15 ? (1 - sweepDiff / 15) : 0;

      // ── Ghost trail ───────────────────────────────────────────────────────
      if (t.trail.length > 1) {
        const n = t.trail.length;
        for (let i = 1; i < n; i++) {
          const [az0, d0] = t.trail[i - 1];
          const [az1, d1] = t.trail[i];
          const [x0, y0] = polarToXY(cx, cy, R, az0, Math.min(d0 / cfg.maxRangeKm, 0.97));
          const [x1, y1] = polarToXY(cx, cy, R, az1, Math.min(d1 / cfg.maxRangeKm, 0.97));
          const alpha = (i / n) * 0.35;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.strokeStyle = hexAlpha(color, alpha);
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      // ── Outer glow ring ───────────────────────────────────────────────────
      const glowR = isLocked ? 12 : isCrit ? 9 : 6;
      const glowA = 0.12 + sweepBoost * 0.25;
      ctx.beginPath();
      ctx.arc(bx, by, glowR, 0, 2 * Math.PI);
      ctx.fillStyle = hexAlpha(color, glowA);
      ctx.fill();

      // ── Core blip ─────────────────────────────────────────────────────────
      const blipR = isLocked ? 5 : isCrit ? 4 : 3;
      ctx.beginPath();
      ctx.arc(bx, by, blipR, 0, 2 * Math.PI);
      ctx.fillStyle = t.jammed ? "#8ba3c0" : color;
      ctx.shadowColor = t.jammed ? "#8ba3c0" : color;
      ctx.shadowBlur  = 8 + sweepBoost * 12;
      ctx.fill();
      ctx.shadowBlur = 0;

      // ── Heading tick ──────────────────────────────────────────────────────
      const hRad = azToCanvas(t.heading);
      const tickLen = blipR + 8;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + tickLen * Math.cos(hRad), by + tickLen * Math.sin(hRad));
      ctx.strokeStyle = hexAlpha(color, 0.7);
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // ── Lock reticle ──────────────────────────────────────────────────────
      if (isLocked) {
        const s = 11;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.shadowColor = color;
        ctx.shadowBlur = 6;
        const corners: [number, number, number, number][] = [
          [bx - s, by - s, bx - s + 5, by - s],
          [bx + s - 5, by - s, bx + s, by - s],
          [bx - s, by + s, bx - s + 5, by + s],
          [bx + s - 5, by + s, bx + s, by + s],
          [bx - s, by - s, bx - s, by - s + 5],
          [bx + s, by - s, bx + s, by - s + 5],
          [bx - s, by + s - 5, bx - s, by + s],
          [bx + s, by + s - 5, bx + s, by + s],
        ];
        corners.forEach(([x1, y1, x2, y2]) => {
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        });
        ctx.shadowBlur = 0;
      }

      // ── Label ─────────────────────────────────────────────────────────────
      ctx.fillStyle = color;
      ctx.font = "8px monospace";
      ctx.textAlign = "left";
      const shortId = t.id.length > 8 ? t.id.slice(-6) : t.id;
      ctx.fillText(shortId, bx + blipR + 4, by - 3);
      // Speed below label
      ctx.fillStyle = hexAlpha(color, 0.6);
      ctx.font = "7px monospace";
      ctx.fillText(`${t.speedKmh.toFixed(0)}km/h`, bx + blipR + 4, by + 7);
    });
  }

  // ── Weather / clutter overlay ─────────────────────────────────────────────
  if (cfg.showWeather) {
    // Seed-based deterministic noise blobs (move with sweep angle for animation)
    const phase = (cfg.sweepDeg / 360) * Math.PI * 2;
    const blobs = [
      { az: 40,  d: 0.45, r: R * 0.18, a: 0.10 },
      { az: 110, d: 0.65, r: R * 0.22, a: 0.08 },
      { az: 200, d: 0.35, r: R * 0.15, a: 0.12 },
      { az: 290, d: 0.55, r: R * 0.20, a: 0.09 },
      { az: 155, d: 0.80, r: R * 0.14, a: 0.07 },
    ];
    blobs.forEach(({ az, d, r, a }) => {
      // Slowly drift blobs using sweep phase
      const driftAz = az + Math.sin(phase + az * 0.05) * 8;
      const driftD  = d  + Math.cos(phase + az * 0.03) * 0.05;
      const [bx, by] = polarToXY(cx, cy, R, driftAz, Math.min(driftD, 0.95));
      const grad = ctx.createRadialGradient(bx, by, 0, bx, by, r);
      const col = dark ? "rgba(0,229,255," : "rgba(0,100,200,";
      grad.addColorStop(0,   col + (a * 1.5) + ")");
      grad.addColorStop(0.5, col + a + ")");
      grad.addColorStop(1,   col + "0)");
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
    });
    // Radial gradient fog from centre
    const fogGrad = ctx.createRadialGradient(cx, cy, R * 0.3, cx, cy, R);
    fogGrad.addColorStop(0, "transparent");
    fogGrad.addColorStop(1, dark ? "rgba(0,229,255,0.04)" : "rgba(0,100,200,0.05)");
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = fogGrad;
    ctx.fill();
  }

  ctx.restore(); // end clip

  // ── Outer ring border ─────────────────────────────────────────────────────
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, 2 * Math.PI);
  ctx.strokeStyle = dark ? "rgba(0,229,255,0.25)" : "rgba(0,80,160,0.3)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // ── Centre dot ────────────────────────────────────────────────────────────
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, 2 * Math.PI);
  ctx.fillStyle = CENTER_COLOR;
  ctx.shadowColor = CENTER_COLOR;
  ctx.shadowBlur = 10;
  ctx.fill();
  ctx.shadowBlur = 0;

  // ── North tick ────────────────────────────────────────────────────────────
  ctx.beginPath();
  ctx.moveTo(cx, cy - R - 2);
  ctx.lineTo(cx, cy - R + 6);
  ctx.strokeStyle = dark ? "rgba(0,229,255,0.6)" : "rgba(0,80,160,0.6)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = dark ? "rgba(0,229,255,0.7)" : "rgba(0,80,160,0.7)";
  ctx.font = "9px monospace";
  ctx.textAlign = "center";
  ctx.fillText("N", cx, cy - R - 5);
}

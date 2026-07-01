/**
 * RadarTargetLayer — blips, trails, heading ticks, lock reticles, labels.
 * Pure canvas; no React.
 */
import type { ScopeConfig, ScopeTarget } from "./radarScopeTypes";
import { azToCanvas, polarToXY, type SweepLayerContext } from "./RadarSweepLayer";

const THREAT_COLOR: Record<string, string> = {
  LOW: "#4ade80",
  MEDIUM: "#fbbf24",
  HIGH: "#f97316",
  CRITICAL: "#ef4444",
};z

function hexAlpha(hex: string, a: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${a})`;
}

/** All target symbology for one radar scope frame */
export function drawRadarTargets(
  ctx: CanvasRenderingContext2D,
  layer: SweepLayerContext,
  targets: ScopeTarget[],
  cfg: ScopeConfig,
): void {
  if (!cfg.showTracks) return;

  const { cx, cy, R } = layer;

  const maxRange = cfg.maxRangeKm > 0 ? cfg.maxRangeKm : 1;
  targets.forEach((t) => {
    const distFrac = Math.min((t.distKm ?? 0) / maxRange, 0.97);
    const [bx, by] = polarToXY(cx, cy, R, t.azimuthDeg, distFrac);
    const color = THREAT_COLOR[t.threatLevel] ?? "#4ade80";
    const isLocked = t.id === cfg.lockedId;
    const isCrit = t.threatLevel === "CRITICAL" || t.threatLevel === "HIGH";

    const sweepDiff = Math.abs(((cfg.sweepDeg - t.azimuthDeg + 540) % 360) - 180);
    const sweepBoost = sweepDiff < 15 ? 1 - sweepDiff / 15 : 0;

    // if (t.trail.length > 1) {
    //   const n = t.trail.length;
    //   for (let i = 1; i < n; i++) {
    //     const [az0, d0] = t.trail[i - 1];
    //     const [az1, d1] = t.trail[i];
    //     const [x0, y0] = polarToXY(cx, cy, R, az0, Math.min(d0 / cfg.maxRangeKm, 0.97));
    //     const [x1, y1] = polarToXY(cx, cy, R, az1, Math.min(d1 / cfg.maxRangeKm, 0.97));
    //     const alpha = (i / n) * 0.35;
    //     ctx.beginPath();
    //     ctx.moveTo(x0, y0);
    //     ctx.lineTo(x1, y1);
    //     ctx.strokeStyle = hexAlpha(color, alpha);
    //     ctx.lineWidth = 1;
    //     ctx.stroke();
    //   }
    // }

    console.log("[RADAR TRAIL]", t.id, "trail points:", t.trail.length, "maxRange:", cfg.maxRangeKm, "first point:", t.trail[0], "last point:", t.trail[t.trail.length-1]);
    if (t.trail.length > 1) {
      const n = t.trail.length;
      ctx.save();
      ctx.setLineDash([4, 3]);
      for (let i = 1; i < n; i++) {
        const [az0, d0] = t.trail[i - 1];
        const [az1, d1] = t.trail[i];
        const [x0, y0] = polarToXY(cx, cy, R, az0, Math.min(d0 / cfg.maxRangeKm, 0.97));
        const [x1, y1] = polarToXY(cx, cy, R, az1, Math.min(d1 / cfg.maxRangeKm, 0.97));
        const alpha = (i / n) * 0.9;
        console.log("[TRAIL XY]", t.id, i, "from", x0, y0, "to", x1, y1);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.strokeStyle = hexAlpha("#ff4444", alpha);
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.restore();
    }

    const glowR = isLocked ? 12 : isCrit ? 9 : 6;
    const glowA = 0.12 + sweepBoost * 0.25;
    ctx.beginPath();
    ctx.arc(bx, by, glowR, 0, 2 * Math.PI);
    ctx.fillStyle = hexAlpha(color, glowA);
    ctx.fill();

    const blipR = isLocked ? 5 : isCrit ? 4 : 3;
    ctx.beginPath();
    ctx.arc(bx, by, blipR, 0, 2 * Math.PI);
    ctx.fillStyle = t.jammed ? "#8ba3c0" : color;
    ctx.shadowColor = t.jammed ? "#8ba3c0" : color;
    ctx.shadowBlur = 8 + sweepBoost * 12;
    ctx.fill();
    ctx.shadowBlur = 0;

    // const hRad = azToCanvas(t.heading);
    // const tickLen = blipR + 8;
    // ctx.beginPath();
    // ctx.moveTo(bx, by);
    // ctx.lineTo(bx + tickLen * Math.cos(hRad), by + tickLen * Math.sin(hRad));
    // ctx.strokeStyle = hexAlpha(color, 0.7);
    // ctx.lineWidth = 1.5;
    // ctx.stroke();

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
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      });
      ctx.shadowBlur = 0;
    }

    ctx.fillStyle = color;
    ctx.font = "8px monospace";
    ctx.textAlign = "left";
    const shortId = t.id.length > 8 ? t.id.slice(-6) : t.id;
    ctx.fillText(shortId, bx + blipR + 4, by - 3);
    ctx.fillStyle = hexAlpha(color, 0.6);
    ctx.font = "7px monospace";
    ctx.fillText(`${t.speedKmh.toFixed(0)}km/h`, bx + blipR + 4, by + 7);
  });
}

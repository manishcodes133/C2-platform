/**
 * RadarTargetLayer.ts — Tactical Radar Target Symbology
 * - Blips with phosphor glow & sweep-pass brightening
 * - Multi-point historical track trails
 * - Target Lock reticle brackets
 * - High-contrast target IDs and telemetry labels
 * - Jammed / neutralized target indicators
 *
 * Fully theme-aware across Light Mode & Dark Mode.
 */

import type { ScopeConfig, ScopeTarget } from "./radarScopeTypes";
import { polarToXY, type SweepLayerContext } from "./RadarSweepLayer";
import { hexToRgba } from "./radarThemeTokens";

/** All target symbology for one radar scope frame */
export function drawRadarTargets(
  ctx: CanvasRenderingContext2D,
  layer: SweepLayerContext,
  targets: ScopeTarget[],
  cfg: ScopeConfig,
): void {
  if (!cfg.showTracks) return;

  const { cx, cy, R, theme } = layer;
  const maxRange = cfg.maxRangeKm > 0 ? cfg.maxRangeKm : 1;

  targets.forEach((t) => {
    const distFrac = Math.min((t.distKm ?? 0) / maxRange, 0.97);
    const [bx, by] = polarToXY(cx, cy, R, t.azimuthDeg, distFrac);
    const color = t.jammed
      ? theme.targetColors.JAMMED
      : (theme.targetColors[t.threatLevel] ?? theme.targetColors.LOW);

    const isLocked = t.id === cfg.lockedId;
    const isCrit = t.threatLevel === "CRITICAL" || t.threatLevel === "HIGH";

    const sweepDiff = Math.abs(((cfg.sweepDeg - t.azimuthDeg + 540) % 360) - 180);
    const sweepBoost = sweepDiff < 15 ? 1 - sweepDiff / 15 : 0;

    // 1. Historical track trail
    if (t.trail && t.trail.length > 1) {
      const n = t.trail.length;
      ctx.save();
      ctx.setLineDash([3, 3]);
      for (let i = 1; i < n; i++) {
        const [az0, d0] = t.trail[i - 1];
        const [az1, d1] = t.trail[i];
        const [x0, y0] = polarToXY(cx, cy, R, az0, Math.min(d0 / maxRange, 0.97));
        const [x1, y1] = polarToXY(cx, cy, R, az1, Math.min(d1 / maxRange, 0.97));
        const alpha = Math.min(0.85, (i / n) * 0.9);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.strokeStyle = hexToRgba(theme.trailColor, alpha);
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Target halo / glow
    const glowR = isLocked ? 12 : isCrit ? 9 : 6;
    const glowA = theme.isDark ? (0.15 + sweepBoost * 0.3) : (0.2 + sweepBoost * 0.25);
    ctx.beginPath();
    ctx.arc(bx, by, glowR, 0, 2 * Math.PI);
    ctx.fillStyle = hexToRgba(color, glowA);
    ctx.fill();

    // 3. Central Target Blip
    const blipR = isLocked ? 5 : isCrit ? 4 : 3.5;
    ctx.beginPath();
    ctx.arc(bx, by, blipR, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = theme.isDark ? (8 + sweepBoost * 10) : (3 + sweepBoost * 4);
    ctx.fill();
    ctx.shadowBlur = 0;

    // 4. Locked Target Reticle
    if (isLocked) {
      const s = 11;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.shadowColor = color;
      ctx.shadowBlur = theme.isDark ? 6 : 2;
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

    // 5. Target ID & Speed Labels with scalable high-contrast badge background
    const shortId = t.id.length > 8 ? t.id.slice(-6) : t.id;
    const speedText = `${(t.speedKmh ?? 0).toFixed(0)}km/h`;
    const lx = bx + blipR + 5;
    const ly = by - 3;

    const idFontSize = Math.max(8, Math.min(11, Math.round(R * 0.02 + 6)));
    const subFontSize = Math.max(7, Math.min(9.5, Math.round(R * 0.015 + 5.5)));

    ctx.font = `bold ${idFontSize}px 'Roboto Mono', monospace`;
    const idWidth = ctx.measureText(shortId).width;
    ctx.font = `${subFontSize}px 'Roboto Mono', monospace`;
    const speedWidth = ctx.measureText(speedText).width;
    const badgeW = Math.max(idWidth, speedWidth) + 6;
    const badgeH = idFontSize + subFontSize + 6;

    // Badge pill background
    ctx.fillStyle = theme.labelBg;
    ctx.fillRect(lx - 2, ly - idFontSize, badgeW, badgeH);

    // Short ID text
    ctx.font = `bold ${idFontSize}px 'Roboto Mono', monospace`;
    ctx.fillStyle = color;
    ctx.textAlign = "left";
    ctx.fillText(shortId, lx, ly);

    // Speed / altitude metric text
    ctx.font = `${subFontSize}px 'Roboto Mono', monospace`;
    ctx.fillStyle = theme.targetLabelSubtext;
    ctx.fillText(speedText, lx, ly + subFontSize + 2);
  });
}

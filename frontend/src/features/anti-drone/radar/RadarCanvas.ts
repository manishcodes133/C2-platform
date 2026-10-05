/**
 * RadarCanvas — pure canvas drawing engine for the military radar scope.
 * Orchestrates RadarSweepLayer + RadarTargetLayer (no React).
 */
import { drawRadarTargets } from "./RadarTargetLayer";
import {
  drawAzimuthGrid,
  drawFovSector,
  drawRadarBackground,
  drawRadarChrome,
  drawRangeRings,
  drawSweepLine,
  drawSweepTrail,
  drawWeatherOverlay,
} from "./RadarSweepLayer";

export type { ScopeTarget, ScopeConfig } from "./radarScopeTypes";
import type { ScopeConfig, ScopeTarget } from "./radarScopeTypes";

export function drawRadarScope(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  targets: ScopeTarget[],
  cfg: ScopeConfig,
): void {
  const layer = drawRadarBackground(ctx, W, H, cfg);

  drawFovSector(ctx, layer, cfg);
  drawSweepTrail(ctx, layer, cfg.sweepDeg);
  drawRangeRings(ctx, layer, cfg);
  drawAzimuthGrid(ctx, layer, cfg);
  drawSweepLine(ctx, layer, cfg.sweepDeg);
  drawRadarTargets(ctx, layer, targets, cfg);
  drawWeatherOverlay(ctx, layer, cfg);

  ctx.restore();
  drawRadarChrome(ctx, layer, cfg);
}

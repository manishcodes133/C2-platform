/**
 * RadarCanvas — pure canvas drawing engine for the military radar scope.
 * Orchestrates RadarSweepLayer + RadarTargetLayer (no React).
 */
import { drawRadarTargets } from "./RadarTargetLayer";
import {
  drawAzimuthGrid,
  drawDegreeLabels,
  drawFovSector,
  drawRadarBackground,
  drawRadarChrome,
  drawRangeLabels,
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
  // Layer 1: Background & circular clip
  const layer = drawRadarBackground(ctx, W, H, cfg);

  // Layer 2: Directional FOV coverage wedge (if applicable)
  drawFovSector(ctx, layer, cfg);

  // Layer 3: Concentric range rings (grid lines)
  drawRangeRings(ctx, layer, cfg);

  // Layer 3: Radial azimuth grid & perimeter angular tick marks
  drawAzimuthGrid(ctx, layer, cfg);

  // Layer 4: Sweep phosphor trail & high-contrast sweep line
  drawSweepTrail(ctx, layer, cfg.sweepDeg);
  drawSweepLine(ctx, layer, cfg.sweepDeg);

  // Layer 4: Atmospheric clutter simulation
  drawWeatherOverlay(ctx, layer, cfg);

  // Layer 5: Range labels & military-grade degree labels (rendered on top of sweep)
  drawRangeLabels(ctx, layer, cfg);
  drawDegreeLabels(ctx, layer, cfg);

  // Layer 6 & 7: Target blips, historical tracks, lock reticles, IDs & speeds
  drawRadarTargets(ctx, layer, targets, cfg);

  // Restore canvas clipping region
  ctx.restore();

  // Layer 8: Outer bezel chrome (outer ring, center origin dot, North reference)
  drawRadarChrome(ctx, layer, cfg);
}

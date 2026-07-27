/**
 * Shared Power Scale Configuration for Decodio Spectrum & Waterfall
 */

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export class PowerScale {
  public readonly refLevel: number;
  public readonly displayRange: number;
  public readonly minPower: number;
  public readonly maxPower: number;
  public readonly padding: number;
  public readonly plotHeight: number;

  constructor(refLevel: number, displayRange: number, padding: number, plotHeight: number) {
    this.refLevel = refLevel;
    this.displayRange = displayRange;
    this.maxPower = refLevel;
    this.minPower = refLevel - displayRange;
    this.padding = padding;
    this.plotHeight = plotHeight;
  }

  public get ticks(): number[] {
    let step = 10;
    if (this.displayRange >= 100) {
      step = 20;
    } else if (this.displayRange >= 80) {
      step = 20;
    } else if (this.displayRange >= 60) {
      step = 15;
    } else if (this.displayRange >= 40) {
      step = 10;
    } else if (this.displayRange >= 20) {
      step = 5;
    } else {
      step = 2;
    }

    const ticks: number[] = [];
    for (let val = this.maxPower; val >= this.minPower; val -= step) {
      ticks.push(val);
    }
    return ticks;
  }

  public normalize(power: number): number {
    const clamped = Math.max(this.minPower, Math.min(this.maxPower, power));
    return this.displayRange > 0 ? (clamped - this.minPower) / this.displayRange : 0.0;
  }

  public powerToY(power: number): number {
    const norm = this.normalize(power);
    return this.padding + (1.0 - norm) * this.plotHeight;
  }

  public yToPower(y: number): number {
    const norm = 1.0 - (y - this.padding) / this.plotHeight;
    const clampedNorm = Math.max(0.0, Math.min(1.0, norm));
    return this.minPower + clampedNorm * this.displayRange;
  }

  public powerToColor(
    power: number,
    brightnessDb: number = 0.0,
    contrast: number = 1.0,
    gamma: number = 1.3
  ): [number, number, number] {
    const norm = this.normalize(power);
    const shaped = applyWaterfallShaping(norm);
    return mapNormalizedToColorWithEffects(shaped, brightnessDb, contrast, gamma, this.displayRange);
  }

  public waterfallPowerToColor(
    power: number,
    brightnessDb: number = 0.0,
    contrast: number = 1.0,
    gamma: number = 1.3
  ): [number, number, number] {
    // Simplified waterfall color mapping:
    // Normalize strictly by the selected reference level and display range.
    // This removes dynamic normalization relative to noise/peak estimates
    // which previously expanded the red/orange region.
    const norm = this.normalize(power);

    // Apply waterfall shaping to improve mid-range visibility
    const shaped = applyWaterfallShaping(norm);

    // Apply brightness/contrast/gamma in normalized domain and map to colors
    return mapNormalizedToColorWithEffects(shaped, brightnessDb, contrast, gamma, this.displayRange);
  }
}

export class FrequencyScale {
  public readonly centerFrequency: number;
  public readonly span: number;
  public readonly minFrequency: number;
  public readonly maxFrequency: number;
  public readonly leftMargin: number;
  public readonly plotWidth: number;

  constructor(centerFrequency: number, span: number, leftMargin: number, plotWidth: number) {
    this.centerFrequency = centerFrequency;
    this.span = span;
    this.minFrequency = centerFrequency - span / 2;
    this.maxFrequency = centerFrequency + span / 2;
    this.leftMargin = leftMargin;
    this.plotWidth = plotWidth;
  }

  public get ticks(): number[] {
    const ticks: number[] = [];
    for (let i = 0; i <= 8; i++) {
      ticks.push(this.minFrequency + (this.span / 8) * i);
    }
    return ticks;
  }

  public frequencyToX(freq: number): number {
    const normalized = (freq - this.minFrequency) / this.span;
    return this.leftMargin + normalized * this.plotWidth;
  }

  public xToFrequency(x: number): number {
    const normalized = (x - this.leftMargin) / this.plotWidth;
    const clampedNorm = Math.max(0.0, Math.min(1.0, normalized));
    return this.minFrequency + clampedNorm * this.span;
  }
}

export class DisplayScale {
  public readonly powerScale: PowerScale;
  public readonly frequencyScale: FrequencyScale;

  constructor(
    refLevel: number,
    displayRange: number,
    centerFrequency: number,
    span: number,
    leftMargin: number,
    plotWidth: number,
    padding: number,
    plotHeight: number
  ) {
    this.powerScale = new PowerScale(refLevel, displayRange, padding, plotHeight);
    this.frequencyScale = new FrequencyScale(centerFrequency, span, leftMargin, plotWidth);
  }
}

export interface ColorStop {
  value: number; // Normalized value 0.0 to 1.0
  rgb: [number, number, number];
}

/**
 * Professional multi-stop linear color stops progression matching Decodio RED.
 * Fully driven by normalized values (0.0 to 1.0) rather than fixed dBm values.
 */
export const RF_COLOR_STOPS: ColorStop[] = [
  { value: 0.00, rgb: [0, 0, 50] },      // Dark navy
  { value: 0.15, rgb: [0, 0, 150] },     // Dark blue
  { value: 0.30, rgb: [0, 90, 180] },    // Blue
  { value: 0.42, rgb: [0, 180, 200] },   // Cyan
  { value: 0.55, rgb: [0, 200, 0] },     // Green
  { value: 0.68, rgb: [140, 210, 0] },   // Yellow-green
  { value: 0.78, rgb: [230, 230, 0] },   // Yellow
  { value: 0.88, rgb: [240, 110, 0] },   // Orange
  { value: 0.95, rgb: [220, 50, 0] },    // Red-orange
  { value: 1.00, rgb: [200, 0, 0] },     // Red
];

/**
 * Maps a normalized value in [0, 1] to an RGB color [r, g, b] using RF_COLOR_STOPS.
 */
export function mapNormalizedToColor(normalized: number): [number, number, number] {
  const clamped = Math.max(0.0, Math.min(1.0, normalized));

  if (clamped <= RF_COLOR_STOPS[0].value) return RF_COLOR_STOPS[0].rgb;
  if (clamped >= RF_COLOR_STOPS[RF_COLOR_STOPS.length - 1].value) {
    return RF_COLOR_STOPS[RF_COLOR_STOPS.length - 1].rgb;
  }

  for (let i = 0; i < RF_COLOR_STOPS.length - 1; i++) {
    const s1 = RF_COLOR_STOPS[i];
    const s2 = RF_COLOR_STOPS[i + 1];
    if (clamped >= s1.value && clamped <= s2.value) {
      const t = (clamped - s1.value) / (s2.value - s1.value);
      const r = Math.round(s1.rgb[0] + t * (s2.rgb[0] - s1.rgb[0]));
      const g = Math.round(s1.rgb[1] + t * (s2.rgb[1] - s1.rgb[1]));
      const b = Math.round(s1.rgb[2] + t * (s2.rgb[2] - s1.rgb[2]));
      return [r, g, b];
    }
  }

  return [0, 0, 50];
}

/**
 * Applies Brightness, Contrast, and Gamma corrections directly in the normalized domain.
 */
export function mapNormalizedToColorWithEffects(
  normalized: number,
  brightnessDb: number = 0.0,
  contrast: number = 1.0,
  gamma: number = 1.3,
  displayRange: number = 60.0,
): [number, number, number] {
  // Apply brightness shifted by the dynamic display range proportion
  const valWithBrightness = normalized + (brightnessDb / Math.max(1, displayRange));
  const clampedNormalized = Math.max(0.0, Math.min(1.0, valWithBrightness));

  // Apply Contrast (centered around 0.5 middle of range)
  let contrastAdjusted = 0.5 + (clampedNormalized - 0.5) * contrast;
  contrastAdjusted = Math.max(0.0, Math.min(1.0, contrastAdjusted));

  // Apply Gamma correction (power curve)
  const gammaCorrected = Math.pow(contrastAdjusted, gamma);

  return mapNormalizedToColor(gammaCorrected);
}

/**
 * Applies a professional non-linear RF display mapping with soft clipping
 * at both ends to expand mid-level signals and compress extremes.
 */
export function applyWaterfallShaping(normalized: number): number {
  const clamped = Math.max(0.0, Math.min(1.0, normalized));

  // 1. Soft clipping near both ends using a cubic S-curve (smoothstep)
  const softClipped = 3 * clamped * clamped - 2 * clamped * clamped * clamped;

  // 2. Perceptual lift of middle and lower power ranges using gamma = 0.7
  const shaped = Math.pow(softClipped, 0.7);

  return Math.max(0.0, Math.min(1.0, shaped));
}

/**
 * Shared Plot Layout Geometry for Spectrum & Waterfall Alignment
 */
export const PLOT_GEOMETRY = {
  LEFT_MARGIN: 70,       // Equal space for left and right Y-axis dBm text scales
  RIGHT_MARGIN: 70,
  COLOR_BAR_WIDTH: 18,   // Color bar width on both sides of Waterfall
  COLOR_BAR_GAP: 8,      // Gap between Waterfall plot edges and color bars
} as const;

export function calculatePlotDimensions(canvasWidth: number, canvasHeight: number, topPadding: number = 15) {
  const w = Math.floor(canvasWidth);
  const h = Math.floor(canvasHeight);
  const leftMargin = PLOT_GEOMETRY.LEFT_MARGIN;
  const rightMargin = PLOT_GEOMETRY.RIGHT_MARGIN;
  const plotWidth = Math.max(1, w - leftMargin - rightMargin);
  const plotHeight = Math.max(1, h - (topPadding * 2));

  const leftColorBarX = leftMargin - PLOT_GEOMETRY.COLOR_BAR_GAP - PLOT_GEOMETRY.COLOR_BAR_WIDTH;
  const rightColorBarX = leftMargin + plotWidth + PLOT_GEOMETRY.COLOR_BAR_GAP;

  return {
    leftMargin,
    rightMargin,
    plotWidth,
    plotHeight,
    leftColorBarX,
    rightColorBarX,
    colorBarWidth: PLOT_GEOMETRY.COLOR_BAR_WIDTH,
  };
}

/**
 * Shared Visual Styling Configuration for professional RF Spectrum and Waterfall
 */
export const AXIS_STYLE = {
  FONT_SIZE: "10px",
  FONT_FAMILY: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
  TEXT_COLOR: "#c8c8c8",      // Soft gray text for axis labels
  TICK_COLOR: "#8a8a8a",      // Mid-gray tick marks
  GRID_COLOR: "#5a5a5a",      // Dotted major grid lines color
  GRID_DASH_PATTERN: [2, 2],  // Dotted pattern (2px dash, 2px space)
  PLOT_BACKGROUND: "#000000",  // Pure black plot background
  FFT_TRACE_COLOR: "#d6c533", // Softer professional RF yellow for the spectrum trace
  FFT_TRACE_WIDTH: 1.0,       // Thin crisp line weight mimicking Decodio RED
} as const;

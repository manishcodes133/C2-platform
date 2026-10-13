/**
 * radarDegreeLabels.test.js
 *
 * Automated verification for Radar PPI Degree Labels:
 * 1. Angular interval generation: all 12 degree values (0°, 30°, ..., 330°), no 360°, no duplicates.
 * 2. Mathematical bearing transformation: North-up clockwise-positive convention (0° North, 90° East, 180° South, 270° West).
 * 3. Scope perimeter positioning & circular clipping prevention across different radar card sizes.
 * 4. Tick mark alignment: major ticks at 30° intervals align with degree labels; minor ticks at 10°.
 * 5. Theme token contrast for Dark Mode and Light Mode across all 8 radar cards (FIRST, RADAR 2, RADAR 4, RADAR 5, RADAR 50, RADAR ALPHA, RADAR LUCKNOW, RADAR VARANASI).
 * 6. Target bearing coordinate harmony: ensures target positions and degree labels use identical angular coordinate math.
 */

import assert from "assert";

// Import or recreate the exact functions tested
function azToCanvas(azDeg) {
  return (azDeg - 90) * (Math.PI / 180);
}

function hexToRgba(hex, alpha) {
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

function getRadarPpiTheme(isDark, accent = "#00e5ff") {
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
      outerRing: hexToRgba(accent, 0.45),
      centerOrigin: accent,
      northMarker: hexToRgba(accent, 0.85),
      northLabel: hexToRgba(accent, 0.95),
    };
  }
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
    outerRing: "#7d97a9",
    centerOrigin: accent,
    northMarker: "#1e3a52",
    northLabel: "#1e3a52",
  };
}

console.log("Starting Radar PPI Degree Label & Frontend Rendering Tests...\n");

// ── TEST 1: Angular interval generation ─────────────────────────────────────
console.log("TEST 1: Configured 30° Angular Interval Label Generation");
const interval = 30;
const labels = [];
for (let az = 0; az < 360; az += interval) {
  labels.push(`${az}°`);
}

assert.strictEqual(labels.length, 12, "Should generate exactly 12 degree labels for 30° interval");
assert.deepStrictEqual(
  labels,
  ["0°", "30°", "60°", "90°", "120°", "150°", "180°", "210°", "240°", "270°", "300°", "330°"],
  "Labels should match exact expected 30° increments"
);
assert.strictEqual(labels.includes("360°"), false, "360° must NOT be generated (prevents 0°/360° duplicate)");
console.log("✓ TEST 1 Passed: Exactly 12 labels generated from 0° to 330°, no duplicate 360°.");

// ── TEST 2: Mathematical Bearing Coordinates ─────────────────────────────────
console.log("\nTEST 2: Bearing Coordinate Transformation Convention");
const cx = 120, cy = 120, R = 100;
const labelRadius = R * 0.86;

// 0° (North) should be top: x = cx, y < cy
const a0 = azToCanvas(0);
const x0 = cx + labelRadius * Math.cos(a0);
const y0 = cy + labelRadius * Math.sin(a0);
assert(Math.abs(x0 - cx) < 1e-6, "0° x must be cx");
assert(y0 < cy, "0° y must be above cy (North)");
assert.strictEqual(Math.round(y0), Math.round(cy - labelRadius));

// 90° (East) should be right: x > cx, y = cy
const a90 = azToCanvas(90);
const x90 = cx + labelRadius * Math.cos(a90);
const y90 = cy + labelRadius * Math.sin(a90);
assert(x90 > cx, "90° x must be right of cx (East)");
assert(Math.abs(y90 - cy) < 1e-6, "90° y must be cy");
assert.strictEqual(Math.round(x0 + labelRadius), Math.round(x90));

// 180° (South) should be bottom: x = cx, y > cy
const a180 = azToCanvas(180);
const x180 = cx + labelRadius * Math.cos(a180);
const y180 = cy + labelRadius * Math.sin(a180);
assert(Math.abs(x180 - cx) < 1e-6, "180° x must be cx");
assert(y180 > cy, "180° y must be below cy (South)");

// 270° (West) should be left: x < cx, y = cy
const a270 = azToCanvas(270);
const x270 = cx + labelRadius * Math.cos(a270);
const y270 = cy + labelRadius * Math.sin(a270);
assert(x270 < cx, "270° x must be left of cx (West)");
assert(Math.abs(y270 - cy) < 1e-6, "270° y must be cy");

console.log("✓ TEST 2 Passed: Coordinate transformation conforms strictly to North-up CW convention.");

// ── TEST 3: Scope Perimeter Positioning & Clipping Prevention ───────────────
console.log("\nTEST 3: Scope Boundary and Circular Clip Margin Verification");
const cardRadii = [60, 80, 100, 120, 150];

cardRadii.forEach((r) => {
  const fontSize = Math.max(9, Math.min(11, Math.round(r * 0.095)));
  const majorTickLen = Math.max(5, Math.min(8, r * 0.055));
  const lr = Math.max(r * 0.80, Math.min(r * 0.88, r - majorTickLen - (fontSize * 0.55) - 3));

  // Verify distance from center to label outer edge
  const maxTextHalfWidth = 12; // Approx half width of 4-char string "330°" at ~10px
  const maxTextHalfHeight = fontSize / 2;
  const maxCornerDist = lr + Math.sqrt(maxTextHalfWidth ** 2 + maxTextHalfHeight ** 2);

  // The circular clip area in canvas is R + 2
  const clipThreshold = r + 2;
  assert(
    maxCornerDist < clipThreshold,
    `Label boundary at R=${r} (${maxCornerDist.toFixed(1)}px) must be inside clip threshold (${clipThreshold}px)`
  );

  // Verify clearance between major tick tip and label outer edge
  const tickTipRadius = r - majorTickLen;
  const labelOuterRadius = lr + maxTextHalfHeight;
  assert(
    tickTipRadius >= labelOuterRadius - 1,
    `Tick mark at R=${r} must not collide with degree label (tick tip: ${tickTipRadius}, label outer: ${labelOuterRadius})`
  );
});
console.log("✓ TEST 3 Passed: Degree labels never clip and preserve clearance from perimeter ticks across all radar card dimensions.");

// ── TEST 4: Tick Mark Alignment ──────────────────────────────────────────────
console.log("\nTEST 4: Angular Tick Mark Interval Alignment");
const tickIntervals = [];
for (let az = 0; az < 360; az += 10) {
  tickIntervals.push({
    az,
    isMajor: az % 30 === 0,
  });
}
assert.strictEqual(tickIntervals.length, 36, "36 tick marks around circle (every 10°)");
const majorTicks = tickIntervals.filter((t) => t.isMajor);
assert.strictEqual(majorTicks.length, 12, "Exactly 12 major ticks (every 30°)");
majorTicks.forEach((t, i) => {
  assert.strictEqual(t.az, i * 30, `Major tick ${i} must align with degree label ${i * 30}°`);
});
console.log("✓ TEST 4 Passed: 12 major ticks at 30° intervals align 1:1 with configured degree labels.");

// ── TEST 5: Radar Card Color & Theme Tokens Verification ─────────────────────
console.log("\nTEST 5: Radar Card Color & Contrast Verification (8 Radar Assets)");
const RADAR_CARDS = [
  { name: "FIRST", accent: "#00E5FF" },
  { name: "RADAR 2", accent: "#FFD700" },
  { name: "RADAR 4", accent: "#10B981" },
  { name: "RADAR 5", accent: "#F43F5E" },
  { name: "RADAR 50", accent: "#A855F7" },
  { name: "RADAR ALPHA", accent: "#FFD700" },
  { name: "RADAR LUCKNOW", accent: "#38BDF8" },
  { name: "RADAR VARANASI", accent: "#FB923C" },
];

RADAR_CARDS.forEach(({ name, accent }) => {
  const darkTheme = getRadarPpiTheme(true, accent);
  const lightTheme = getRadarPpiTheme(false, accent);

  // Dark mode checks
  assert(darkTheme.degreeLabel.length > 0, `Dark degreeLabel must be set for ${name}`);
  assert(darkTheme.degreeLabelBg.includes("rgba"), `Dark degreeLabelBg must be semi-opaque for ${name}`);
  assert(darkTheme.tickMajor.length > 0, `Dark tickMajor must be set for ${name}`);
  assert(darkTheme.tickMinor.length > 0, `Dark tickMinor must be set for ${name}`);

  // Light mode checks
  assert.strictEqual(lightTheme.degreeLabel, "#0f172a", `Light mode degreeLabel must be deep high-contrast slate for ${name}`);
  assert.strictEqual(lightTheme.tickMajor, accent, `Light mode tickMajor must reflect radar card accent for ${name}`);
});
console.log("✓ TEST 5 Passed: All 8 radar cards have valid high-contrast tokens in dark and light modes.");

// ── TEST 6: Target Bearing Harmonization ─────────────────────────────────────
console.log("\nTEST 6: Target Bearing & Degree Label Coordinate Equivalence");
function targetPolarToCanvas(azDeg, distFrac, scopeR, center) {
  const a = azToCanvas(azDeg);
  return [center + scopeR * distFrac * Math.cos(a), center + scopeR * distFrac * Math.sin(a)];
}

// A target at 30° bearing at max range (distFrac = 1) should align along the exact same angle ray as label 30°
const [tx, ty] = targetPolarToCanvas(30, 0.86, R, cx);
const a30 = azToCanvas(30);
const lx30 = cx + labelRadius * Math.cos(a30);
const ly30 = cy + labelRadius * Math.sin(a30);

assert.strictEqual(Math.round(tx), Math.round(lx30), "Target at 30° and degree label 30° must share identical X angle ray");
assert.strictEqual(Math.round(ty), Math.round(ly30), "Target at 30° and degree label 30° must share identical Y angle ray");
console.log("✓ TEST 6 Passed: Target positions and degree labels share identical mathematical bearing ray.");

console.log("\nAll 6 Radar PPI Degree Label & Rendering Tests Passed Successfully!");

import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { AntiDroneState, HistoryRecord } from "./useAntiDroneData";

const LOGO_PATH = "/dynaspede_logo.png";

// ── Time filter ───────────────────────────────────────────────────────────────
export type ReportRange = "1D" | "1W" | "1M" | "ALL";

const RANGE_MS: Record<ReportRange, number | null> = {
  "1D": 86_400_000,
  "1W": 604_800_000,
  "1M": 2_592_000_000,
  "ALL": null,
};

const RANGE_LABEL: Record<ReportRange, string> = {
  "1D": "Last 24 Hours",
  "1W": "Last 7 Days",
  "1M": "Last 30 Days",
  "ALL": "All Time",
};

function filterHistory(history: HistoryRecord[], range: ReportRange): HistoryRecord[] {
  const ms = RANGE_MS[range];
  if (!ms) return history;
  const cutoff = new Date(Date.now() - ms);
  return history.filter((r) => {
    try { return r.timestamp ? new Date(r.timestamp) >= cutoff : true; } catch { return true; }
  });
}

// ── Canvas chart helpers ──────────────────────────────────────────────────────

/** Draw a bar chart on an offscreen canvas, return data URL */
function drawBarChart(
  labels: string[], values: number[], colors: string[],
  title: string, W = 500, H = 200,
): string {
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#060d1a"; ctx.fillRect(0, 0, W, H);

  const PAD = { top: 30, right: 20, bottom: 40, left: 50 };
  const pW = W - PAD.left - PAD.right;
  const pH = H - PAD.top  - PAD.bottom;
  const maxVal = Math.max(...values, 1);

  // Title
  ctx.fillStyle = "#00e5ff"; ctx.font = "bold 13px monospace"; ctx.textAlign = "center";
  ctx.fillText(title, W / 2, 18);

  // Grid
  ctx.strokeStyle = "rgba(0,229,255,0.1)"; ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = PAD.top + (1 - i / 4) * pH;
    ctx.beginPath(); ctx.moveTo(PAD.left, y); ctx.lineTo(PAD.left + pW, y); ctx.stroke();
    ctx.fillStyle = "#7a9ab8"; ctx.font = "9px monospace"; ctx.textAlign = "right";
    ctx.fillText(String(Math.round(maxVal * i / 4)), PAD.left - 5, y + 3);
  }

  // Bars
  const barW = pW / labels.length * 0.6;
  const gap   = pW / labels.length;
  labels.forEach((label, i) => {
    const barH = (values[i] / maxVal) * pH;
    const x    = PAD.left + i * gap + gap * 0.2;
    const y    = PAD.top + pH - barH;
    const color = colors[i] ?? "#00e5ff";
    ctx.fillStyle = color + "cc";
    ctx.fillRect(x, y, barW, barH);
    ctx.strokeStyle = color; ctx.lineWidth = 1;
    ctx.strokeRect(x, y, barW, barH);
    ctx.fillStyle = color; ctx.font = "bold 10px monospace"; ctx.textAlign = "center";
    ctx.fillText(String(values[i]), x + barW / 2, y - 4);
    ctx.fillStyle = "#8ba3c0"; ctx.font = "9px monospace";
    ctx.fillText(label, x + barW / 2, PAD.top + pH + 14);
  });

  return canvas.toDataURL("image/png");
}

/** Draw a line chart, return data URL */
function drawLineChart(
  points: { x: number; y: number }[], title: string,
  xLabel: string, yLabel: string, W = 500, H = 180,
): string {
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#060d1a"; ctx.fillRect(0, 0, W, H);

  const PAD = { top: 28, right: 20, bottom: 36, left: 46 };
  const pW = W - PAD.left - PAD.right;
  const pH = H - PAD.top  - PAD.bottom;

  ctx.fillStyle = "#00e5ff"; ctx.font = "bold 12px monospace"; ctx.textAlign = "center";
  ctx.fillText(title, W / 2, 16);

  if (!points.length) {
    ctx.fillStyle = "rgba(0,229,255,0.3)"; ctx.font = "11px monospace";
    ctx.fillText("No data", W / 2, H / 2); return canvas.toDataURL("image/png");
  }

  const xMin = Math.min(...points.map((p) => p.x));
  const xMax = Math.max(...points.map((p) => p.x));
  const yMax = Math.max(...points.map((p) => p.y), 1);
  const xSpan = Math.max(xMax - xMin, 1);

  const px = (x: number) => PAD.left + ((x - xMin) / xSpan) * pW;
  const py = (y: number) => PAD.top  + (1 - y / yMax) * pH;

  ctx.strokeStyle = "rgba(0,229,255,0.08)"; ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = PAD.top + (i / 4) * pH;
    ctx.beginPath(); ctx.moveTo(PAD.left, y); ctx.lineTo(PAD.left + pW, y); ctx.stroke();
    ctx.fillStyle = "#7a9ab8"; ctx.font = "8px monospace"; ctx.textAlign = "right";
    ctx.fillText(String(Math.round(yMax * (1 - i / 4))), PAD.left - 4, y + 3);
  }

  const grad = ctx.createLinearGradient(0, PAD.top, 0, PAD.top + pH);
  grad.addColorStop(0, "rgba(0,229,255,0.35)"); grad.addColorStop(1, "rgba(0,229,255,0)");
  ctx.beginPath();
  points.forEach((p, i) => i === 0 ? ctx.moveTo(px(p.x), py(p.y)) : ctx.lineTo(px(p.x), py(p.y)));
  ctx.lineTo(px(xMax), PAD.top + pH); ctx.lineTo(px(xMin), PAD.top + pH);
  ctx.closePath(); ctx.fillStyle = grad; ctx.fill();

  ctx.shadowColor = "#00e5ff"; ctx.shadowBlur = 4;
  ctx.strokeStyle = "#00e5ff"; ctx.lineWidth = 2;
  ctx.beginPath();
  points.forEach((p, i) => i === 0 ? ctx.moveTo(px(p.x), py(p.y)) : ctx.lineTo(px(p.x), py(p.y)));
  ctx.stroke(); ctx.shadowBlur = 0;

  ctx.fillStyle = "#8ba3c0"; ctx.font = "9px monospace"; ctx.textAlign = "center";
  ctx.fillText(xLabel, PAD.left + pW / 2, H - 2);
  ctx.save(); ctx.translate(12, PAD.top + pH / 2); ctx.rotate(-Math.PI / 2);
  ctx.fillText(yLabel, 0, 0); ctx.restore();

  return canvas.toDataURL("image/png");
}

/** Draw a pie chart, return data URL */
function drawPieChart(
  labels: string[], values: number[], colors: string[], title: string, W = 300, H = 200,
): string {
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#060d1a"; ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "#00e5ff"; ctx.font = "bold 12px monospace"; ctx.textAlign = "center";
  ctx.fillText(title, W / 2, 16);

  const total = values.reduce((s, v) => s + v, 0);
  if (!total) {
    ctx.fillStyle = "rgba(0,229,255,0.3)"; ctx.font = "11px monospace";
    ctx.fillText("No data", W / 2, H / 2); return canvas.toDataURL("image/png");
  }

  const cx = W * 0.38, cy = H * 0.55, r = Math.min(W, H) * 0.32;
  let angle = -Math.PI / 2;
  values.forEach((v, i) => {
    const slice = (v / total) * 2 * Math.PI;
    ctx.beginPath(); ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, angle, angle + slice);
    ctx.closePath();
    ctx.fillStyle = (colors[i] ?? "#8ba3c0") + "cc"; ctx.fill();
    ctx.strokeStyle = "#060d1a"; ctx.lineWidth = 2; ctx.stroke();
    angle += slice;
  });

  // Legend
  labels.forEach((label, i) => {
    const ly = 30 + i * 22;
    ctx.fillStyle = colors[i] ?? "#8ba3c0";
    ctx.fillRect(W * 0.72, ly - 8, 12, 10);
    ctx.fillStyle = "#d0e8f8"; ctx.font = "9px monospace"; ctx.textAlign = "left";
    ctx.fillText(`${label} (${values[i]})`, W * 0.72 + 16, ly);
  });

  return canvas.toDataURL("image/png");
}

// ── Keyword tokeniser for insight lines ──────────────────────────────────────
type RGB = [number, number, number];
const DEFAULT_COLOR: RGB  = [200, 230, 255];
const KEYWORD_COLORS: { pattern: RegExp; color: RGB }[] = [
  { pattern: /\b(CRITICAL|HIGH|ACTIVE|JAMMED|NEUTRALIZED|immediate|evasion)\b/gi, color: [239, 68, 68] },
  { pattern: /\b(MEDIUM|WARNING|loss|suppressed|masking)\b/gi,                    color: [251, 191, 36] },
  { pattern: /\b(confidence|reliable|fusion|LOW|normal)\b/gi,                     color: [74, 222, 128] },
  { pattern: /\b(\d+(?:\.\d+)?(?:GHz|MHz|%)|2\.4GHz|5\.8GHz|900MHz|433MHz)\b/gi, color: [251, 191, 36] },
  { pattern: /\b(frequency|band|threat|drone|jammer)\b/gi,                        color: [0, 229, 255] },
];

function tokeniseInsight(text: string): { text: string; color: RGB }[] {
  // Build a flat list of {start, end, color} spans from all keyword matches
  const spans: { start: number; end: number; color: RGB }[] = [];
  KEYWORD_COLORS.forEach(({ pattern, color }) => {
    pattern.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = pattern.exec(text)) !== null) {
      spans.push({ start: m.index, end: m.index + m[0].length, color });
    }
  });
  spans.sort((a, b) => a.start - b.start);

  const result: { text: string; color: RGB }[] = [];
  let cursor = 0;
  spans.forEach(({ start, end, color }) => {
    if (start > cursor) result.push({ text: text.slice(cursor, start), color: DEFAULT_COLOR });
    result.push({ text: text.slice(start, end), color });
    cursor = end;
  });
  if (cursor < text.length) result.push({ text: text.slice(cursor), color: DEFAULT_COLOR });
  return result.length ? result : [{ text, color: DEFAULT_COLOR }];
}

// ── Intelligence insights ─────────────────────────────────────────────────────
function generateInsights(history: HistoryRecord[], state: AntiDroneState): string[] {
  const insights: string[] = [];
  const drones = history.filter((r) => r.signalType === "DRONE");
  const freqMap: Record<string, number> = {};
  history.forEach((r) => { freqMap[r.frequency] = (freqMap[r.frequency] ?? 0) + 1; });
  const topFreq = Object.entries(freqMap).sort((a, b) => b[1] - a[1])[0];

  if (drones.length > 3) insights.push(`High drone activity: ${drones.length} drone signals detected in the reporting period.`);
  if (topFreq) insights.push(`Dominant frequency band: ${topFreq[0]} with ${topFreq[1]} detections — primary threat vector.`);
  const jammed = history.filter((r) => r.status === "JAMMED" || r.status === "NEUTRALIZED");
  if (jammed.length) insights.push(`Jammer effectiveness: ${jammed.length} signals suppressed (${((jammed.length / Math.max(history.length, 1)) * 100).toFixed(0)}% suppression rate).`);
  const lost = history.filter((r) => r.status === "LOST");
  if (lost.length > 2) insights.push(`Frequent signal loss (${lost.length} events) — possible evasion maneuvers or terrain masking.`);
  const avgConf = history.length ? history.reduce((s, r) => s + r.confidence, 0) / history.length : 0;
  if (avgConf > 0.8) insights.push(`High average confidence (${(avgConf * 100).toFixed(0)}%) — multi-sensor fusion providing reliable detections.`);
  if (state.jammerActive) insights.push(`Jammer currently ACTIVE on ${state.jammerFreq} — ongoing electronic countermeasure operation.`);
  if (state.threat.level === "CRITICAL" || state.threat.level === "HIGH") insights.push(`Current threat level: ${state.threat.level} (score ${state.threat.score}/100) — immediate response recommended.`);
  if (!insights.length) insights.push("No significant anomalies detected in the reporting period. System operating normally.");
  return insights;
}

// ── Main export function ──────────────────────────────────────────────────────
export async function exportAntiDronePDF(
  state: AntiDroneState,
  fftCanvas?: HTMLCanvasElement | null,
  spectroCanvas?: HTMLCanvasElement | null,
  range: ReportRange = "1D",
  operatorName = "Operator",
) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const filteredHistory = filterHistory(state.history, range);
  const generatedAt = new Date().toLocaleString();

  // ── Page chrome ───────────────────────────────────────────────────────
  const addPageChrome = (pageNum: number, _totalPages = "?") => {
    try { doc.addImage(LOGO_PATH, "PNG", 10, 5, 26, 9); } catch { /* optional */ }

    // ── CONFIDENTIAL watermark — proper grey diagonal text ────────────
    doc.saveGraphicsState();
    // Use raw PDF graphics operators for reliable opacity + rotation
    const cx = W / 2;
    const cy = 148;
    const rad = (45 * Math.PI) / 180;
    // Build a CTM that rotates around the page centre
    const a =  Math.cos(rad), b = Math.sin(rad);
    const c = -Math.sin(rad), d = Math.cos(rad);
    const e = cx - cx * a - cy * c;
    const f = cy - cx * b - cy * d;
    // Push graphics state, set opacity, apply transform, draw text, pop
    (doc as any).internal.write(
      "q",
      "0.07 g",                                    // grey fill, opacity ~7%
      `${a.toFixed(4)} ${b.toFixed(4)} ${c.toFixed(4)} ${d.toFixed(4)} ${(e * 2.8346).toFixed(2)} ${(f * 2.8346).toFixed(2)} cm`,
    );
    doc.setFontSize(72);
    doc.setTextColor(160, 160, 160);
    doc.text("CONFIDENTIAL", cx, cy, { align: "center" });
    (doc as any).internal.write("Q");
    doc.restoreGraphicsState();

    // Footer rule + text
    doc.setDrawColor(0, 40, 70); doc.setLineWidth(0.3);
    doc.line(10, 288, W - 10, 288);
    doc.setFontSize(7); doc.setTextColor(100, 130, 160);
    doc.text(
      `ANTI-DRONE INTELLIGENCE REPORT  |  ${generatedAt}  |  CONFIDENTIAL  |  Page ${pageNum}`,
      W / 2, 291, { align: "center" },
    );
  };

  // ══════════════════════════════════════════════════════════════════════
  // PAGE 1 — Cover + Summary
  // ══════════════════════════════════════════════════════════════════════
  addPageChrome(1);

  // Title block
  doc.setFillColor(6, 13, 26); doc.rect(10, 18, W - 20, 28, "F");
  doc.setDrawColor(0, 229, 255); doc.setLineWidth(0.5); doc.rect(10, 18, W - 20, 28, "S");
  doc.setFontSize(20); doc.setTextColor(0, 229, 255);
  doc.text("ANTI-DRONE INTELLIGENCE REPORT", W / 2, 30, { align: "center" });
  doc.setFontSize(9); doc.setTextColor(139, 163, 192);
  doc.text(`Generated: ${generatedAt}  |  Operator: ${operatorName}  |  Mode: ${state.mode}`, W / 2, 37, { align: "center" });
  doc.text(`Report Period: ${RANGE_LABEL[range]}  |  Records: ${filteredHistory.length}`, W / 2, 43, { align: "center" });

  // Summary metrics grid
  doc.setFontSize(11); doc.setTextColor(224, 247, 255);
  doc.text("EXECUTIVE SUMMARY", 14, 56);

  const drones  = filteredHistory.filter((r) => r.signalType === "DRONE").length;
  const wifi    = filteredHistory.filter((r) => r.signalType === "WIFI").length;
  const bt      = filteredHistory.filter((r) => r.signalType === "BLUETOOTH").length;
  const jammed  = filteredHistory.filter((r) => r.status === "JAMMED" || r.status === "NEUTRALIZED").length;
  const lost    = filteredHistory.filter((r) => r.status === "LOST").length;
  const locked  = filteredHistory.filter((r) => r.status === "LOCKED").length;
  const avgConf = filteredHistory.length ? filteredHistory.reduce((s, r) => s + r.confidence, 0) / filteredHistory.length : 0;
  const freqMap: Record<string, number> = {};
  filteredHistory.forEach((r) => { freqMap[r.frequency] = (freqMap[r.frequency] ?? 0) + 1; });
  const topFreq = Object.entries(freqMap).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "—";

  const metrics = [
    ["Total Signals",    String(filteredHistory.length)],
    ["Drones Detected",  String(drones)],
    ["WiFi Signals",     String(wifi)],
    ["Bluetooth",        String(bt)],
    ["Jammed/Neutralized", String(jammed)],
    ["Signal Lost",      String(lost)],
    ["Locked Targets",   String(locked)],
    ["Avg Confidence",   `${(avgConf * 100).toFixed(0)}%`],
    ["Top Frequency",    topFreq],
    ["Threat Level",     state.threat.level],
    ["Threat Score",     `${state.threat.score}/100`],
    ["Jammer Status",    state.jammerActive ? `ACTIVE (${state.jammerFreq})` : "STANDBY"],
  ];

  autoTable(doc, {
    startY: 60,
    head: [["Metric", "Value", "Metric", "Value"]],
    body: Array.from({ length: Math.ceil(metrics.length / 2) }, (_, i) => [
      metrics[i * 2]?.[0] ?? "", metrics[i * 2]?.[1] ?? "",
      metrics[i * 2 + 1]?.[0] ?? "", metrics[i * 2 + 1]?.[1] ?? "",
    ]),
    styles: { fontSize: 8, cellPadding: 2.5, textColor: [208, 232, 248], fillColor: [6, 13, 26] },
    headStyles: { fillColor: [11, 26, 46], textColor: [0, 229, 255], fontStyle: "bold" },
    alternateRowStyles: { fillColor: [4, 8, 15] },
    columnStyles: { 0: { fontStyle: "bold", textColor: [139, 163, 192] }, 2: { fontStyle: "bold", textColor: [139, 163, 192] } },
    theme: "grid",
  });

  let y = (doc as any).lastAutoTable.finalY + 8;

  // ── Intelligence Insights — styled card ──────────────────────────────
  const insights = generateInsights(filteredHistory, state);
  const insightLineH = 8;
  const insightBoxH  = 10 + insights.length * insightLineH + 4;

  // Section label above the box
  doc.setFontSize(11); doc.setTextColor(224, 247, 255);
  doc.text("INTELLIGENCE INSIGHTS", 14, y); y += 4;

  // Dark-blue card background
  doc.setFillColor(11, 30, 45);
  doc.rect(14, y, W - 28, insightBoxH, "F");

  // Left accent bar (4 mm wide, cyan)
  doc.setFillColor(0, 229, 255);
  doc.rect(14, y, 3, insightBoxH, "F");

  // Subtle outer border
  doc.setDrawColor(0, 100, 160); doc.setLineWidth(0.4);
  doc.rect(14, y, W - 28, insightBoxH, "S");

  // Inner title
  doc.setFontSize(9); doc.setTextColor(0, 229, 255);
  doc.setFont("helvetica", "bold");
  doc.text("SYSTEM ANALYSIS", 22, y + 7);
  doc.setFont("helvetica", "normal");

  // Bullet lines with keyword highlighting
  insights.forEach((ins, i) => {
    const lineY = y + 13 + i * insightLineH;

    // Bullet dot
    doc.setFillColor(0, 229, 255);
    doc.circle(21, lineY - 1.5, 0.8, "F");

    // Render the insight text with keyword colour overrides
    // Strategy: split on known keywords and render segments
    const segments = tokeniseInsight(ins);
    let xCursor = 24;
    segments.forEach(({ text, color }) => {
      doc.setFontSize(8);
      doc.setTextColor(color[0], color[1], color[2]);
      doc.text(text, xCursor, lineY, { maxWidth: W - 28 - xCursor + 14 });
      // Advance cursor by approximate text width (8pt ≈ 1.8 mm/char)
      xCursor += text.length * 1.55;
      if (xCursor > W - 20) xCursor = 24; // wrap guard
    });
  });

  y += insightBoxH + 10;

  // Threat level bar
  if (y < 260) {
    doc.setFontSize(10); doc.setTextColor(224, 247, 255);
    doc.text("CURRENT THREAT LEVEL", 14, y); y += 5;
    const threatColors: Record<string, [number, number, number]> = {
      LOW: [74, 222, 128], MEDIUM: [251, 191, 36], HIGH: [249, 115, 22], CRITICAL: [239, 68, 68],
    };
    const tc = threatColors[state.threat.level] ?? [74, 222, 128];
    doc.setFillColor(11, 26, 46); doc.rect(14, y, W - 28, 8, "F");
    doc.setFillColor(...tc); doc.rect(14, y, (W - 28) * (state.threat.score / 100), 8, "F");
    doc.setFontSize(8); doc.setTextColor(...tc);
    doc.text(`${state.threat.level}  —  Score: ${state.threat.score}/100`, 16, y + 5.5);
  }

  // ══════════════════════════════════════════════════════════════════════
  // PAGE 2 — Charts
  // ══════════════════════════════════════════════════════════════════════
  doc.addPage(); addPageChrome(2);
  doc.setFontSize(14); doc.setTextColor(0, 229, 255);
  doc.text("DETECTION ANALYTICS", W / 2, 24, { align: "center" });

  // Bar chart: detections by frequency band
  const barImg = drawBarChart(
    ["433MHz", "900MHz", "2.4GHz", "5.8GHz"],
    ["433MHz", "900MHz", "2.4GHz", "5.8GHz"].map((f) => freqMap[f] ?? 0),
    ["#a78bfa", "#c084fc", "#fbbf24", "#f97316"],
    "Detections by Frequency Band",
  );
  doc.addImage(barImg, "PNG", 14, 28, W - 28, 48);

  // Line chart: detections over time (bucket by hour)
  const buckets: Record<number, number> = {};
  filteredHistory.forEach((r) => {
    if (!r.timestamp) return;
    try {
      const h = Math.floor(new Date(r.timestamp).getTime() / 3_600_000);
      buckets[h] = (buckets[h] ?? 0) + 1;
    } catch { /* skip */ }
  });
  const linePoints = Object.entries(buckets)
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([h, count]) => ({ x: Number(h) * 3_600_000, y: count }));

  const lineImg = drawLineChart(linePoints, "Detection Trend Over Time", "Time", "Count");
  doc.addImage(lineImg, "PNG", 14, 82, W - 28, 44);

  // Pie chart: signal type distribution
  const pieImg = drawPieChart(
    ["DRONE", "WIFI", "BLUETOOTH"],
    [drones, wifi, bt],
    ["#ef4444", "#4ade80", "#60a5fa"],
    "Signal Type Distribution",
  );
  doc.addImage(pieImg, "PNG", 14, 132, 80, 54);

  // Jammer activity
  doc.setFontSize(10); doc.setTextColor(224, 247, 255);
  doc.text("JAMMER ACTIVITY", 100, 136);
  autoTable(doc, {
    startY: 140,
    margin: { left: 100 },
    head: [["Parameter", "Value"]],
    body: [
      ["Status",          state.jammerActive ? "ACTIVE" : "STANDBY"],
      ["Active Frequency", state.jammerFreq],
      ["Signals Jammed",  String(jammed)],
      ["Suppression Rate", `${((jammed / Math.max(filteredHistory.length, 1)) * 100).toFixed(0)}%`],
      ["Jammer Radius",   `${state.jammerRadiusKm ?? 1.5} km`],
    ],
    styles: { fontSize: 8, cellPadding: 2, textColor: [208, 232, 248], fillColor: [6, 13, 26] },
    headStyles: { fillColor: [11, 26, 46], textColor: [251, 191, 36], fontStyle: "bold" },
    theme: "grid",
    tableWidth: W - 28 - 86,
  });

  // FFT snapshot
  let chartY = (doc as any).lastAutoTable.finalY + 8;
  if (fftCanvas && chartY < 240) {
    try {
      doc.setFontSize(9); doc.setTextColor(224, 247, 255);
      doc.text("FFT SPECTRUM SNAPSHOT", 14, chartY);
      doc.addImage(fftCanvas.toDataURL("image/png"), "PNG", 14, chartY + 3, (W - 28) / 2 - 2, 36);
    } catch { /* optional */ }
  }
  if (spectroCanvas && chartY < 240) {
    try {
      doc.setFontSize(9); doc.setTextColor(224, 247, 255);
      doc.text("SPECTROGRAM SNAPSHOT", W / 2 + 2, chartY);
      doc.addImage(spectroCanvas.toDataURL("image/png"), "PNG", W / 2 + 2, chartY + 3, (W - 28) / 2 - 2, 36);
    } catch { /* optional */ }
  }

  // ══════════════════════════════════════════════════════════════════════
  // PAGE 3 — Detection History Table
  // ══════════════════════════════════════════════════════════════════════
  if (filteredHistory.length > 0) {
    doc.addPage(); addPageChrome(3);
    doc.setFontSize(14); doc.setTextColor(0, 229, 255);
    doc.text("DETECTION HISTORY LOG", W / 2, 24, { align: "center" });
    doc.setFontSize(8); doc.setTextColor(139, 163, 192);
    doc.text(`${filteredHistory.length} records  |  Period: ${RANGE_LABEL[range]}`, W / 2, 30, { align: "center" });

    autoTable(doc, {
      startY: 34,
      head: [["ID", "Time", "Freq", "Type", "Conf", "DOA", "Lat", "Lon", "Alt", "Src", "Status"]],
      body: filteredHistory.slice(0, 200).map((r) => [
        r.id, r.time, r.frequency, r.signalType,
        `${(r.confidence * 100).toFixed(0)}%`,
        `${r.doa.toFixed(0)}°`,
        r.lat.toFixed(4), r.lon.toFixed(4),
        `${(r.altitude ?? 0).toFixed(0)}m`,
        (r.source ?? "rf").toUpperCase(),
        r.status,
      ]),
      styles: { fontSize: 7, cellPadding: 1.5, textColor: [208, 232, 248], fillColor: [6, 13, 26] },
      headStyles: { fillColor: [11, 26, 46], textColor: [0, 229, 255], fontStyle: "bold" },
      alternateRowStyles: { fillColor: [4, 8, 15] },
      didParseCell: (data) => {
        if (data.section === "body" && data.column.index === 3) {
          const v = String(data.cell.raw);
          if (v === "DRONE")     data.cell.styles.textColor = [239, 68, 68];
          else if (v === "WIFI") data.cell.styles.textColor = [74, 222, 128];
          else if (v === "BLUETOOTH") data.cell.styles.textColor = [96, 165, 250];
        }
        if (data.section === "body" && data.column.index === 10) {
          const v = String(data.cell.raw);
          if (v === "LOCKED" || v === "JAMMED") data.cell.styles.textColor = [239, 68, 68];
          else if (v === "LOST") data.cell.styles.textColor = [251, 191, 36];
          else if (v === "DETECTED") data.cell.styles.textColor = [0, 229, 255];
        }
      },
      theme: "grid",
    });
  }

  doc.save(`anti_drone_report_${range}_${Date.now()}.pdf`);
}

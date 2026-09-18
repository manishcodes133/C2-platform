/**
 * FFT Spectrum Analyzer — consumes shared useRFSpectrum hook.
 * Realistic Gaussian peaks, pink-noise floor, jammer noise, peak detection.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import type { DroneTarget } from "../useAntiDroneData";
import { useRFSpectrum, N_BINS, F_MIN, F_MAX } from "../useRFSpectrum";

const C = { bg: "var(--ad-panel)", border: "var(--ad-border)", cyan: "var(--ad-accent)", muted: "var(--ad-text-muted)" };

// Read theme from CSS variable at draw time (avoids prop drilling)
function isLightMode(el: HTMLElement): boolean {
  return el.closest(".ad-light") !== null;
}

// Theme-aware canvas palette
function palette(light: boolean) {
  return {
    bg:        light ? "#f5f9fc" : "#020810",
    gridLine:  light ? "rgba(0,40,80,0.1)"  : "rgba(0,229,255,0.06)",
    axisText:  light ? "#3a5a78"             : "#7a9ab8",
    noiseLine: light ? "rgba(0,80,160,0.25)" : "rgba(0,229,255,0.2)",
    noActivity:light ? "rgba(0,80,160,0.4)"  : "rgba(0,229,255,0.2)",
    shadow:    light ? 0                     : 5,
  };
}

const BANDS = [
  { label: "433 MHz", center: 433,  bw: 10,  color: "#a78bfa" },
  { label: "900 MHz", center: 915,  bw: 26,  color: "#c084fc" },
  { label: "2.4 GHz", center: 2440, bw: 80,  color: "#fbbf24" },
  { label: "5.8 GHz", center: 5800, bw: 100, color: "#f97316" },
];

const TYPE_COLOR: Record<string, string> = {
  DRONE: "#ef4444", WIFI: "#4ade80", BLUETOOTH: "#60a5fa", UNKNOWN: "#8ba3c0",
};

const DBM_MIN = -115;
const DBM_MAX = -30;

interface Props {
  targets: DroneTarget[];
  active: boolean;
  jammerActive?: boolean;
  jammerFreq?: string;
  canvasRef?: React.RefObject<HTMLCanvasElement>;
}

export default function FFTSpectrumPanel({ targets, active, jammerActive = false, jammerFreq = "", canvasRef: externalRef }: Props) {
  const internalRef = useRef<HTMLCanvasElement>(null);
  const canvasRef   = externalRef ?? internalRef;
  const wrapRef     = useRef<HTMLDivElement>(null);
  const [autoZoom, setAutoZoom] = useState(false);

  // Shared spectrum computation
  const frame = useRFSpectrum(targets, jammerActive, jammerFreq, 120);

  const syncSize = useCallback(() => {
    const c = canvasRef.current, w = wrapRef.current;
    if (!c || !w) return false;
    const W = w.clientWidth, H = w.clientHeight;
    if (W < 10 || H < 10) return false;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    return true;
  }, [canvasRef]);

  const draw = useCallback(() => {
    if (!syncSize()) return;
    const canvas = canvasRef.current!;
    const ctx    = canvas.getContext("2d")!;
    const W = canvas.width, H = canvas.height;
    const PAD = { top: 22, right: 16, bottom: 34, left: 52 };
    const pW = W - PAD.left - PAD.right;
    const pH = H - PAD.top  - PAD.bottom;
    if (pW < 10 || pH < 10) return;

    // View range
    let viewMin = F_MIN, viewMax = F_MAX;
    if (autoZoom && targets.length) {
      const threat = targets.find((t) => t.classification?.isThreat) ?? targets[0];
      const FREQ_MHZ: Record<string, number> = { "900MHz": 915, "2.4GHz": 2440, "5.8GHz": 5800 };
      const center = FREQ_MHZ[threat.frequency] ?? 2440;
      viewMin = Math.max(0, center - 300);
      viewMax = Math.min(F_MAX, center + 300);
    }

    const fx = (mhz: number) => PAD.left + ((mhz - viewMin) / (viewMax - viewMin)) * pW;
    const fy = (dbm: number) => PAD.top  + ((DBM_MAX - dbm) / (DBM_MAX - DBM_MIN)) * pH;

    const light = isLightMode(canvas);
    const P     = palette(light);

    canvas.width = W;
    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, W, H);

    // Band overlays
    BANDS.forEach((b) => {
      const x1 = fx(b.center - b.bw / 2), x2 = fx(b.center + b.bw / 2);
      if (x2 < PAD.left || x1 > PAD.left + pW) return;
      ctx.fillStyle = b.color + "10";
      ctx.fillRect(Math.max(x1, PAD.left), PAD.top, Math.min(x2, PAD.left + pW) - Math.max(x1, PAD.left), pH);
      ctx.strokeStyle = b.color + "30"; ctx.lineWidth = 1; ctx.setLineDash([3, 4]);
      if (x1 >= PAD.left) { ctx.beginPath(); ctx.moveTo(x1, PAD.top); ctx.lineTo(x1, PAD.top + pH); ctx.stroke(); }
      if (x2 <= PAD.left + pW) { ctx.beginPath(); ctx.moveTo(x2, PAD.top); ctx.lineTo(x2, PAD.top + pH); ctx.stroke(); }
      ctx.setLineDash([]);
      const lx = Math.max(x1, PAD.left) + 4;
      if (lx < PAD.left + pW - 20) { ctx.fillStyle = b.color + "bb"; ctx.font = "8px monospace"; ctx.textAlign = "left"; ctx.fillText(b.label, lx, PAD.top + 11); }
    });

    // Grid
    ctx.strokeStyle = P.gridLine; ctx.lineWidth = 1;
    for (let db = -110; db <= -30; db += 10) {
      const y = fy(db);
      ctx.beginPath(); ctx.moveTo(PAD.left, y); ctx.lineTo(PAD.left + pW, y); ctx.stroke();
      ctx.fillStyle = P.axisText; ctx.font = "9px monospace"; ctx.textAlign = "right";
      ctx.fillText(db + "", PAD.left - 5, y + 3);
    }
    const span = viewMax - viewMin;
    const step = span > 3000 ? 500 : span > 1000 ? 200 : span > 400 ? 100 : 50;
    const start = Math.ceil(viewMin / step) * step;
    for (let f = start; f <= viewMax; f += step) {
      const x = fx(f);
      ctx.strokeStyle = P.gridLine;
      ctx.beginPath(); ctx.moveTo(x, PAD.top); ctx.lineTo(x, PAD.top + pH); ctx.stroke();
      ctx.fillStyle = P.axisText; ctx.font = "9px monospace"; ctx.textAlign = "center";
      ctx.fillText(f >= 1000 ? (f / 1000).toFixed(1) + "G" : f + "M", x, PAD.top + pH + 16);
    }
    ctx.fillStyle = P.axisText; ctx.font = "9px monospace"; ctx.textAlign = "center";
    ctx.fillText("FREQUENCY", PAD.left + pW / 2, H - 2);
    ctx.save(); ctx.translate(12, PAD.top + pH / 2); ctx.rotate(-Math.PI / 2);
    ctx.fillText("POWER (dBm)", 0, 0); ctx.restore();

    if (!active || !targets.length) {
      ctx.fillStyle = P.noActivity; ctx.font = "12px monospace"; ctx.textAlign = "center";
      ctx.fillText("NO RF ACTIVITY", PAD.left + pW / 2, PAD.top + pH / 2);
      return;
    }

    const bins = frame.bins;

    // Noise floor line
    ctx.strokeStyle = P.noiseLine; ctx.lineWidth = 1;
    ctx.beginPath(); let nfStarted = false;
    for (let i = 0; i < N_BINS; i++) {
      const mhz = F_MIN + (i / N_BINS) * (F_MAX - F_MIN);
      if (mhz < viewMin || mhz > viewMax) continue;
      const x = fx(mhz), y = fy(bins[i]);
      nfStarted ? ctx.lineTo(x, y) : (ctx.moveTo(x, y), nfStarted = true);
    }
    ctx.stroke();

    // Per-type colored fills
    const typeGroups: Record<string, DroneTarget[]> = {};
    targets.forEach((t) => { const tp = t.classification?.signalType ?? "UNKNOWN"; (typeGroups[tp] = typeGroups[tp] ?? []).push(t); });

    Object.entries(typeGroups).forEach(([tp, tgts]) => {
      const color = TYPE_COLOR[tp] ?? "#8ba3c0";
      const FREQ_MHZ: Record<string, number> = { "900MHz": 915, "2.4GHz": 2440, "5.8GHz": 5800 };
      const BW: Record<string, number> = { "900MHz": 12, "2.4GHz": 22, "5.8GHz": 38 };
      const TYPE_BW: Record<string, number> = { DRONE: 1.0, WIFI: 2.2, BLUETOOTH: 0.15, UNKNOWN: 1.0 };

      // Build sub-spectrum for this type
      const sub = new Float32Array(N_BINS).fill(-115);
      tgts.forEach((t) => {
        const baseMhz = FREQ_MHZ[t.frequency] ?? 2440;
        const bwMhz   = (BW[t.frequency] ?? 22) * (TYPE_BW[tp] ?? 1.0);
        const sigma   = bwMhz / 2.35;
        for (let i = 0; i < N_BINS; i++) {
          const mhz = F_MIN + (i / N_BINS) * (F_MAX - F_MIN);
          const g   = Math.exp(-((mhz - baseMhz) ** 2) / (2 * sigma * sigma));
          const val = t.signalDbm + g * 40;
          if (val > sub[i]) sub[i] = val;
        }
      });

      // Gradient fill
      const grad = ctx.createLinearGradient(0, PAD.top, 0, PAD.top + pH);
      grad.addColorStop(0, color + "55"); grad.addColorStop(1, color + "00");
      ctx.beginPath(); let started = false;
      for (let i = 0; i < N_BINS; i++) {
        const mhz = F_MIN + (i / N_BINS) * (F_MAX - F_MIN);
        if (mhz < viewMin || mhz > viewMax) continue;
        const x = fx(mhz), y = fy(sub[i]);
        if (!started) { ctx.moveTo(x, PAD.top + pH); ctx.lineTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      ctx.lineTo(fx(viewMax), PAD.top + pH); ctx.closePath();
      ctx.fillStyle = grad; ctx.fill();

      // Glowing line
      ctx.shadowColor = color; ctx.shadowBlur = P.shadow;
      ctx.strokeStyle = color; ctx.lineWidth = 1.6;
      ctx.beginPath(); started = false;
      for (let i = 0; i < N_BINS; i++) {
        const mhz = F_MIN + (i / N_BINS) * (F_MAX - F_MIN);
        if (mhz < viewMin || mhz > viewMax) continue;
        const x = fx(mhz), y = fy(sub[i]);
        started ? ctx.lineTo(x, y) : (ctx.moveTo(x, y), started = true);
      }
      ctx.stroke(); ctx.shadowBlur = 0;
    });

    // Peak markers
    const FREQ_MHZ: Record<string, number> = { "900MHz": 915, "2.4GHz": 2440, "5.8GHz": 5800 };
    targets.forEach((t) => {
      const centerMhz = FREQ_MHZ[t.frequency] ?? 2440;
      if (centerMhz < viewMin || centerMhz > viewMax) return;
      const peakDbm = t.signalDbm + 40;
      const px = fx(centerMhz), py = fy(peakDbm);
      const sigType = t.classification?.signalType ?? "UNKNOWN";
      const pc = TYPE_COLOR[sigType];

      ctx.strokeStyle = pc + "bb"; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, PAD.top + pH); ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath(); ctx.arc(px, py, 4, 0, 2 * Math.PI);
      ctx.fillStyle = pc; ctx.shadowColor = pc; ctx.shadowBlur = 10; ctx.fill(); ctx.shadowBlur = 0;

      const lw = 100, lh = 24;
      const lx = Math.min(Math.max(px - lw / 2, PAD.left), PAD.left + pW - lw);
      const ly = Math.max(PAD.top + 2, py - lh - 4);
      ctx.fillStyle = "rgba(4,8,15,0.92)"; ctx.strokeStyle = pc + "55"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(lx, ly, lw, lh, 3) : ctx.rect(lx, ly, lw, lh);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = pc; ctx.font = "bold 8px monospace"; ctx.textAlign = "center";
      ctx.fillText(t.id + "  " + t.frequency, lx + lw / 2, ly + 9);
      ctx.fillStyle = pc + "cc"; ctx.font = "8px monospace";
ctx.fillText(
  sigType +
    "  " +
    ((t.classification?.confidence ?? 0) * 100).toFixed(0) +
    "%",
  lx + lw / 2,
  ly + 19,
);    });

    // Jammer band overlay
    if (jammerActive) {
      const JAMMER_BANDS: Record<string, [number, number]> = { "2.4GHz": [2400, 2483], "5.8GHz": [5725, 5875], "900MHz": [900, 930], "ALL BANDS": [400, 6000] };
      const range = JAMMER_BANDS[jammerFreq];
      if (range) {
        const x1 = fx(range[0]), x2 = fx(range[1]);
        ctx.fillStyle = "rgba(239,68,68,0.08)";
        ctx.fillRect(Math.max(x1, PAD.left), PAD.top, Math.min(x2, PAD.left + pW) - Math.max(x1, PAD.left), pH);
        ctx.fillStyle = "rgba(239,68,68,0.7)"; ctx.font = "8px monospace"; ctx.textAlign = "center";
        ctx.fillText("JAMMING", (Math.max(x1, PAD.left) + Math.min(x2, PAD.left + pW)) / 2, PAD.top + 20);
      }
    }

    if (autoZoom) {
      ctx.fillStyle = "rgba(239,68,68,0.6)"; ctx.font = "8px monospace"; ctx.textAlign = "right";
      ctx.fillText("ZOOM: " + (viewMin / 1000).toFixed(1) + "-" + (viewMax / 1000).toFixed(1) + " GHz", PAD.left + pW - 2, PAD.top + 11);
    }
  }, [frame, active, targets, jammerActive, jammerFreq, autoZoom, syncSize, canvasRef]);

  useEffect(() => { draw(); }, [draw]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(() => { syncSize(); draw(); });
    ro.observe(wrap); syncSize();
    return () => ro.disconnect();
  }, [syncSize, draw]);

  return (
    <div style={{ background: C.bg, border: "1px solid " + (jammerActive ? "#ef444440" : C.border), borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ padding: "8px 14px", borderBottom: "1px solid " + C.border, background: "rgba(0,229,255,0.04)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0, flexWrap: "wrap" }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: active ? C.cyan : "#8ba3c0", boxShadow: active ? "0 0 6px " + C.cyan : "none" }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: "#e0f7ff", letterSpacing: "1px", fontFamily: "'Inter', system-ui" }}>FFT SPECTRUM ANALYZER</span>
        <div style={{ display: "flex", gap: 8, marginLeft: "auto", alignItems: "center", flexWrap: "wrap" }}>
          {Object.entries(TYPE_COLOR).map(([t, c]) => (
            <div key={t} style={{ display: "flex", alignItems: "center", gap: 3 }}>
              <div style={{ width: 6, height: 6, borderRadius: "50%", background: c }} />
              <span style={{ fontSize: 8, color: c, fontFamily: "monospace" }}>{t}</span>
            </div>
          ))}
          <button onClick={() => setAutoZoom((v) => !v)} style={{ padding: "2px 7px", borderRadius: 4, fontSize: 8, fontWeight: 700, cursor: "pointer", border: "1px solid " + (autoZoom ? "#ef444460" : "#0e2a45"), background: autoZoom ? "rgba(239,68,68,0.12)" : "transparent", color: autoZoom ? "#ef4444" : "#8ba3c0" }}>
            {autoZoom ? "ZOOM ON" : "FULL BAND"}
          </button>
          {jammerActive && <span style={{ fontSize: 9, fontWeight: 700, color: "#ef4444", animation: "adBlink 0.6s ease-in-out infinite" }}>JAMMING</span>}
          <span style={{ fontSize: 9, color: active ? C.cyan : "#8ba3c0", fontWeight: 700 }}>{active ? "LIVE" : "IDLE"}</span>
        </div>
      </div>
      <div ref={wrapRef} style={{ flex: 1, position: "relative", minHeight: 0 }}>
        <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block" }} />
      </div>
    </div>
  );
}
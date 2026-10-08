/**
 * RF Heatmap Panel — frequency vs intensity visualization.
 * When jammer is active, injects noise on the jammed band and highlights it red.
 */
import React, { useCallback, useEffect, useRef } from "react";
import type { DroneTarget } from "../../useAntiDroneData";

const C = { bg: "#04080f", border: "#0e2a45", muted: "#7a9ab8" };

const FREQ_MHZ: Record<string, number> = { "900MHz": 915, "2.4GHz": 2440, "5.8GHz": 5800, "433MHz": 433 };
const BAND_RANGES: Record<string, [number, number]> = {
  "900MHz":  [900,  930],
  "2.4GHz":  [2400, 2483],
  "5.8GHz":  [5725, 5875],
  "433MHz":  [430,  440],
};

const N_BINS = 300;
const F_MIN  = 400;
const F_MAX  = 6100;

function heatColor(v: number, jammed: boolean): string {
  const t = Math.min(1, Math.max(0, v));
  if (jammed) {
    // Red-hot for jammed band
    if (t < 0.3) return `rgb(40,0,0)`;
    if (t < 0.6) return `rgb(${Math.round(180 * t)},0,0)`;
    return `rgb(255,${Math.round(80 * t)},0)`;
  }
  if (t < 0.2) return `rgb(2,8,40)`;
  if (t < 0.45) return `rgb(0,${Math.round(t * 200)},${Math.round(80 + t * 180)})`;
  if (t < 0.7)  return `rgb(0,${Math.round(180 + t * 60)},255)`;
  if (t < 0.88) return `rgb(${Math.round((t - 0.7) * 5 * 255)},220,0)`;
  return `rgb(255,${Math.round(80 * (1 - t))},0)`;
}

interface Props { targets: DroneTarget[]; jammerActive: boolean; jammerFreq: string }

export default function RFHeatmapPanel({ targets, jammerActive, jammerFreq }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef   = useRef<HTMLDivElement>(null);
  const noiseRef  = useRef<Float32Array | null>(null);
  const frameRef  = useRef(0);

  const syncSize = useCallback(() => {
    const c = canvasRef.current, w = wrapRef.current;
    if (!c || !w) return false;
    const W = w.clientWidth, H = w.clientHeight;
    if (W < 10 || H < 10) return false;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    return true;
  }, []);

  const draw = useCallback(() => {
    if (!syncSize()) return;
    const canvas = canvasRef.current!;
    const ctx    = canvas.getContext("2d")!;
    const W = canvas.width, H = canvas.height;
    const PAD = { top: 16, right: 10, bottom: 24, left: 44 };
    const pW = W - PAD.left - PAD.right;
    const pH = H - PAD.top  - PAD.bottom;
    if (pW < 10 || pH < 10) return;

    frameRef.current += 1;
    canvas.width = W;
    ctx.fillStyle = "#020810";
    ctx.fillRect(0, 0, W, H);

    // Init noise floor
    if (!noiseRef.current || noiseRef.current.length !== N_BINS) {
      noiseRef.current = new Float32Array(N_BINS);
      for (let i = 0; i < N_BINS; i++) noiseRef.current[i] = 0.05 + Math.random() * 0.08;
    }
    // Drift noise
    for (let i = 0; i < N_BINS; i++) {
      noiseRef.current[i] = Math.max(0.02, Math.min(0.15, noiseRef.current[i] + (Math.random() - 0.5) * 0.01));
    }

    const spectrum = new Float32Array(noiseRef.current);

    // Add target signals
    targets.forEach((t) => {
      const centerMhz = FREQ_MHZ[t.frequency] ?? 2440;
      const peakVal   = Math.max(0.3, Math.min(1.0, (t.signalDbm + 115) / 65));
      const bwBins    = Math.round((t.frequency === "5.8GHz" ? 40 : 20) / (F_MAX - F_MIN) * N_BINS);
      const centerBin = Math.round((centerMhz - F_MIN) / (F_MAX - F_MIN) * N_BINS);
      for (let i = Math.max(0, centerBin - bwBins * 2); i < Math.min(N_BINS, centerBin + bwBins * 2); i++) {
        const dist = Math.abs(i - centerBin) / bwBins;
        const gauss = Math.exp(-dist * dist * 2);
        spectrum[i] = Math.max(spectrum[i], peakVal * gauss);
      }
    });

    // Inject jammer noise on jammed band
    if (jammerActive && BAND_RANGES[jammerFreq]) {
      const [flo, fhi] = BAND_RANGES[jammerFreq];
      const binLo = Math.round((flo - F_MIN) / (F_MAX - F_MIN) * N_BINS);
      const binHi = Math.round((fhi - F_MIN) / (F_MAX - F_MIN) * N_BINS);
      for (let i = binLo; i <= binHi && i < N_BINS; i++) {
        // Chaotic noise pattern
        const noise = 0.6 + Math.random() * 0.4 + Math.sin(frameRef.current * 0.3 + i * 0.1) * 0.15;
        spectrum[i] = Math.min(1.0, Math.max(spectrum[i], noise));
      }
    }

    // Draw heatmap bars
    const barW = pW / N_BINS;
    for (let i = 0; i < N_BINS; i++) {
      const freqMhz = F_MIN + (i / N_BINS) * (F_MAX - F_MIN);
      const isJammedBin = jammerActive && BAND_RANGES[jammerFreq] && freqMhz >= BAND_RANGES[jammerFreq][0] && freqMhz <= BAND_RANGES[jammerFreq][1];
      const barH = spectrum[i] * pH;
      ctx.fillStyle = heatColor(spectrum[i], isJammedBin);
      ctx.fillRect(PAD.left + i * barW, PAD.top + pH - barH, Math.ceil(barW) + 0.5, barH);
    }

    // Band labels
    Object.entries(BAND_RANGES).forEach(([band, [flo, fhi]]) => {
      const x1 = PAD.left + ((flo - F_MIN) / (F_MAX - F_MIN)) * pW;
      const x2 = PAD.left + ((fhi - F_MIN) / (F_MAX - F_MIN)) * pW;
      const isJammed = jammerActive && jammerFreq === band;
      ctx.strokeStyle = isJammed ? "rgba(239,68,68,0.6)" : "rgba(0,229,255,0.2)";
      ctx.lineWidth = 1; ctx.setLineDash([3, 4]);
      ctx.beginPath(); ctx.moveTo(x1, PAD.top); ctx.lineTo(x1, PAD.top + pH); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x2, PAD.top); ctx.lineTo(x2, PAD.top + pH); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = isJammed ? "rgba(239,68,68,0.8)" : "rgba(0,229,255,0.5)";
      ctx.font = "8px monospace"; ctx.textAlign = "center";
      ctx.fillText(band + (isJammed ? " JAM" : ""), (x1 + x2) / 2, PAD.top + 10);
    });

    // X-axis
    ctx.fillStyle = C.muted; ctx.font = "9px monospace"; ctx.textAlign = "center";
    [500, 1000, 2000, 2440, 3000, 4000, 5000, 5800, 6000].forEach((f) => {
      const x = PAD.left + ((f - F_MIN) / (F_MAX - F_MIN)) * pW;
      ctx.fillText(f >= 1000 ? (f / 1000).toFixed(1) + "G" : f + "M", x, PAD.top + pH + 16);
    });
    ctx.fillText("FREQUENCY", PAD.left + pW / 2, H - 2);

    // Y-axis
    ctx.textAlign = "right";
    for (let v = 0; v <= 1; v += 0.25) {
      const y = PAD.top + pH - v * pH;
      ctx.fillStyle = C.muted; ctx.font = "8px monospace";
      ctx.fillText((v * 100).toFixed(0) + "%", PAD.left - 4, y + 3);
      ctx.strokeStyle = "rgba(0,229,255,0.05)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(PAD.left, y); ctx.lineTo(PAD.left + pW, y); ctx.stroke();
    }
    ctx.save(); ctx.translate(12, PAD.top + pH / 2); ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = C.muted; ctx.font = "9px monospace"; ctx.textAlign = "center";
    ctx.fillText("INTENSITY", 0, 0); ctx.restore();
  }, [targets, jammerActive, jammerFreq, syncSize]);

  useEffect(() => {
    const id = setInterval(draw, 150);
    return () => clearInterval(id);
  }, [draw]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(() => { syncSize(); draw(); });
    ro.observe(wrap);
    syncSize();
    return () => ro.disconnect();
  }, [syncSize, draw]);

  return (
    <div style={{ background: C.bg, border: `1px solid ${jammerActive ? "#ef444440" : C.border}`, borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%", boxShadow: jammerActive ? "0 0 16px rgba(239,68,68,0.12)" : "none" }}>
      <div style={{ padding: "8px 14px", borderBottom: `1px solid ${C.border}`, background: jammerActive ? "rgba(239,68,68,0.04)" : "rgba(0,229,255,0.04)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: jammerActive ? "#ef4444" : "#22c55e", boxShadow: `0 0 6px ${jammerActive ? "#ef4444" : "#22c55e"}` }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: "#e0f7ff", letterSpacing: "1px", fontFamily: "'Inter', system-ui" }}>RF HEATMAP</span>
        {jammerActive && (
          <span style={{ fontSize: 9, fontWeight: 700, color: "#ef4444", background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.4)", padding: "1px 7px", borderRadius: 4, animation: "adBlink 0.6s ease-in-out infinite" }}>
            JAMMING {jammerFreq}
          </span>
        )}
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 5, fontSize: 9, color: C.muted }}>
          <span>LOW</span>
          <div style={{ width: 60, height: 6, borderRadius: 2, background: "linear-gradient(90deg,rgb(2,8,40),rgb(0,80,200),rgb(0,220,100),rgb(255,200,0),rgb(255,0,0))", border: "1px solid rgba(0,229,255,0.2)" }} />
          <span>HIGH</span>
        </div>
      </div>
      <div ref={wrapRef} style={{ flex: 1, position: "relative", minHeight: 0 }}>
        <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block" }} />
      </div>
    </div>
  );
}

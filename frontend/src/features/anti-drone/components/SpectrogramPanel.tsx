/**
 * Spectrogram Panel — consumes shared useRFSpectrum hook.
 * Guaranteed sync with FFT: same bins, same timestamp.
 * Rolling buffer: newest row at top, old rows shift down.
 * Color: dark-blue (-115) -> blue -> green -> yellow -> red (-30).
 */
import React, { useCallback, useEffect, useRef } from "react";
import type { DroneTarget } from "../useAntiDroneData";
import { useRFSpectrum, N_BINS, F_MIN, F_MAX } from "../useRFSpectrum";

const C = { bg: "var(--ad-panel)", border: "var(--ad-border)", muted: "var(--ad-text-muted)" };
const MAX_ROWS = 80;
const DBM_MIN  = -115;
const DBM_MAX  = -30;

function isLightMode(el: HTMLElement): boolean {
  return el.closest(".ad-light") !== null;
}

// Light mode uses a desaturated, readable heatmap
function powerToRgbLight(dbm: number): [number, number, number] {
  const t = Math.min(1, Math.max(0, (dbm - DBM_MIN) / (DBM_MAX - DBM_MIN)));
  if (t < 0.15) return [235, 242, 248];
  if (t < 0.35) return [180, 210, 235];
  if (t < 0.55) return [80,  180, 120];
  if (t < 0.72) return [200, 200, 0];
  if (t < 0.88) return [230, 100, 0];
  return [200, 30, 30];
}

function powerToRgb(dbm: number): [number, number, number] {
  const t = Math.min(1, Math.max(0, (dbm - DBM_MIN) / (DBM_MAX - DBM_MIN)));
  if (t < 0.15) return [2,   8,  40];
  if (t < 0.35) return [0,  Math.round(t * 220), Math.round(80 + t * 200)];
  if (t < 0.55) return [0,  Math.round(180 + t * 60), 255];
  if (t < 0.72) return [Math.round((t - 0.55) * 5 * 200), 220, 0];
  if (t < 0.88) return [255, Math.round(220 * (1 - (t - 0.72) * 4)), 0];
  return [255, Math.round(40 * (1 - t)), 0];
}

interface Props {
  targets: DroneTarget[];
  active: boolean;
  jammerActive?: boolean;
  jammerFreq?: string;
  canvasRef?: React.RefObject<HTMLCanvasElement>;
}

export default function SpectrogramPanel({ targets, active, jammerActive = false, jammerFreq = "", canvasRef: externalRef }: Props) {
  const internalRef = useRef<HTMLCanvasElement>(null);
  const canvasRef   = externalRef ?? internalRef;
  const wrapRef     = useRef<HTMLDivElement>(null);

  // Rolling history: each entry is a snapshot of the bins array
  const historyRef = useRef<Float32Array[]>([]);

  // Shared spectrum — same source as FFT
  const frame = useRFSpectrum(targets, jammerActive, jammerFreq, 120);

  // Push new row whenever frame updates
  useEffect(() => {
    if (!active) return;
    // Clone bins so history is immutable
    const snapshot = new Float32Array(frame.bins);
    historyRef.current = [snapshot, ...historyRef.current].slice(0, MAX_ROWS);
  }, [frame.timestamp, active]); // eslint-disable-line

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
    const canvas  = canvasRef.current!;
    const ctx     = canvas.getContext("2d")!;
    const W = canvas.width, H = canvas.height;
    const PAD = { top: 4, right: 8, bottom: 26, left: 46 };
    const pW = W - PAD.left - PAD.right;
    const pH = H - PAD.top  - PAD.bottom;
    if (pW < 10 || pH < 10) return;

    canvas.width = W; // reset pixel buffer
    const light = isLightMode(canvas);
    ctx.fillStyle = light ? "#f5f9fc" : "#020810";
    ctx.fillRect(0, 0, W, H);

    const history = historyRef.current;
    const rows    = Math.min(history.length, MAX_ROWS);

    if (!rows || !active) {
      ctx.fillStyle = light ? "rgba(0,80,160,0.35)" : "rgba(0,229,255,0.2)";
      ctx.font = "12px monospace"; ctx.textAlign = "center";
      ctx.fillText("NO RF ACTIVITY", PAD.left + pW / 2, PAD.top + pH / 2);
    } else {
      const cellW = pW / N_BINS;
      const cellH = pH / rows;

      // Draw heatmap — newest row at top
      for (let r = 0; r < rows; r++) {
        const bins = history[r];
        for (let c = 0; c < N_BINS; c++) {
          const [red, g, b] = light ? powerToRgbLight(bins[c]) : powerToRgb(bins[c]);
          ctx.fillStyle = "rgb(" + red + "," + g + "," + b + ")";
          ctx.fillRect(
            PAD.left + Math.round(c * cellW),
            PAD.top  + Math.round(r * cellH),
            Math.ceil(cellW) + 1,
            Math.ceil(cellH) + 1,
          );
        }
      }

      // Scan-line glow at top (dark only)
      if (cellH > 0 && !light) {
        const sg = ctx.createLinearGradient(0, PAD.top, 0, PAD.top + cellH * 3);
        sg.addColorStop(0, "rgba(0,229,255,0.35)");
        sg.addColorStop(1, "rgba(0,229,255,0)");
        ctx.fillStyle = sg;
        ctx.fillRect(PAD.left, PAD.top, pW, cellH * 3);
      }

      // Jammer band overlay
      if (jammerActive) {
        const JAMMER_BANDS: Record<string, [number, number]> = {
          "2.4GHz": [2400, 2483], "5.8GHz": [5725, 5875],
          "900MHz": [900, 930], "ALL BANDS": [400, 6000],
        };
        const range = JAMMER_BANDS[jammerFreq];
        if (range) {
          const x1 = PAD.left + ((range[0] - F_MIN) / (F_MAX - F_MIN)) * pW;
          const x2 = PAD.left + ((range[1] - F_MIN) / (F_MAX - F_MIN)) * pW;
          ctx.strokeStyle = "rgba(239,68,68,0.5)"; ctx.lineWidth = 1; ctx.setLineDash([3, 4]);
          ctx.beginPath(); ctx.moveTo(x1, PAD.top); ctx.lineTo(x1, PAD.top + pH); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(x2, PAD.top); ctx.lineTo(x2, PAD.top + pH); ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = "rgba(239,68,68,0.6)"; ctx.font = "8px monospace"; ctx.textAlign = "center";
          ctx.fillText("JAM", (x1 + x2) / 2, PAD.top + 10);
        }
      }
    }

    // Y-axis time labels
    const axisColor = light ? "#3a5a78" : "#7a9ab8";
    const gridColor = light ? "rgba(0,40,80,0.1)" : "rgba(0,229,255,0.08)";
    ctx.fillStyle = axisColor; ctx.font = "8px monospace"; ctx.textAlign = "right";
    const now = Date.now();
    const rowsForLabel = Math.min(historyRef.current.length, MAX_ROWS);
    for (let r = 0; r < rowsForLabel; r += 10) {
      const label = new Date(now - r * 120).toLocaleTimeString();
      const y = PAD.top + (r / Math.max(rowsForLabel, 1)) * pH + 4;
      ctx.fillText(label, PAD.left - 4, y);
    }

    // X-axis freq labels
    const freqTicks = [500, 1000, 2000, 2440, 3000, 4000, 5000, 5800, 6000];
    ctx.textAlign = "center";
    freqTicks.forEach((f) => {
      const x = PAD.left + ((f - F_MIN) / (F_MAX - F_MIN)) * pW;
      ctx.fillStyle = axisColor; ctx.font = "9px monospace";
      ctx.fillText(f >= 1000 ? (f / 1000).toFixed(1) + "G" : f + "M", x, PAD.top + pH + 18);
      ctx.strokeStyle = gridColor; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, PAD.top); ctx.lineTo(x, PAD.top + pH); ctx.stroke();
    });

    ctx.fillStyle = axisColor; ctx.font = "9px monospace"; ctx.textAlign = "center";
    ctx.fillText("FREQUENCY", PAD.left + pW / 2, H - 2);
    ctx.save(); ctx.translate(10, PAD.top + pH / 2); ctx.rotate(-Math.PI / 2);
    ctx.fillText("TIME", 0, 0); ctx.restore();
  }, [active, jammerActive, jammerFreq, syncSize, canvasRef]);

  // Redraw whenever frame updates (same tick as FFT)
  useEffect(() => { draw(); }, [frame.timestamp, draw]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(() => { syncSize(); draw(); });
    ro.observe(wrap); syncSize();
    return () => ro.disconnect();
  }, [syncSize, draw]);

  return (
    <div style={{ background: C.bg, border: "1px solid " + (jammerActive ? "#ef444440" : C.border), borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ padding: "8px 14px", borderBottom: "1px solid " + C.border, background: jammerActive ? "rgba(239,68,68,0.04)" : "rgba(0,229,255,0.04)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: active ? "#22c55e" : "#8ba3c0", boxShadow: active ? "0 0 6px #22c55e" : "none" }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: "#e0f7ff", letterSpacing: "1px", fontFamily: "'Inter', system-ui" }}>SPECTROGRAM</span>
        {jammerActive && <span style={{ fontSize: 9, fontWeight: 700, color: "#ef4444", animation: "adBlink 0.6s ease-in-out infinite" }}>JAMMING {jammerFreq}</span>}
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 5 }}>
          <span style={{ fontSize: 9, color: C.muted }}>LOW</span>
          <div style={{ width: 70, height: 7, borderRadius: 2, background: "linear-gradient(90deg,rgb(2,8,40),rgb(0,40,120),rgb(0,180,200),rgb(0,220,100),rgb(220,200,0),rgb(255,80,0),rgb(255,0,0))", border: "1px solid rgba(0,229,255,0.2)" }} />
          <span style={{ fontSize: 9, color: C.muted }}>HIGH</span>
          <span style={{ fontSize: 9, color: active ? "#22c55e" : "#8ba3c0", fontWeight: 700, marginLeft: 6 }}>{active ? "LIVE" : "IDLE"}</span>
        </div>
      </div>
      <div ref={wrapRef} style={{ flex: 1, position: "relative", minHeight: 0 }}>
        <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block" }} />
      </div>
    </div>
  );
}
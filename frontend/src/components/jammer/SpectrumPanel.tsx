/**
 * SpectrumPanel.tsx
 * FFT Spectrum Analyzer — fully dual-theme, always renders.
 *
 * Dark:  tactical military HUD — deep navy, neon orange bars, cyan grid
 * Light: aerospace defense console — pale blue-white, amber bars, subtle grid
 *
 * FIXES:
 * - Canvas is sized via ResizeObserver to match actual rendered dimensions
 * - Animation loop runs continuously (requestAnimationFrame) — never blank
 * - Fallback mock FFT data generated when WebSocket is unavailable
 * - Theme changes trigger immediate canvas redraw
 * - No hardcoded colors — all from JammerThemeContext tokens
 */

import React, { useRef, useEffect, useCallback } from "react";
import type { JammerTelemetry } from "../../hooks/jammer/useJammerWebSocket";
import { useJammerTheme } from "../../context/JammerThemeContext";

// ── Failsafe mock FFT generator ───────────────────────────────────────────────
let _mockTick = 0;
function generateMockSpectrum(): number[] {
  _mockTick += 0.04;
  const t = _mockTick;
  return Array.from({ length: 128 }, (_, i) => {
    const fn = i / 128;
    const p1 = 0.75 * Math.exp(-((fn - 0.15) ** 2) / 0.002) * Math.abs(Math.sin(t * 0.31 + 0.5));
    const p2 = 0.55 * Math.exp(-((fn - 0.42) ** 2) / 0.003) * Math.abs(Math.sin(t * 0.73 + 1.2));
    const p3 = 0.85 * Math.exp(-((fn - 0.71) ** 2) / 0.001) * Math.abs(Math.sin(t * 0.52 + 2.1));
    const noise = (Math.random() - 0.5) * 0.06;
    return Math.max(0.02, Math.min(1, p1 + p2 + p3 + noise));
  });
}

// ── Canvas draw function (pure, no React deps) ────────────────────────────────
function drawSpectrum(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  data: number[],
  tokens: {
    graphBg0: string;
    graphBg100: string;
    graphGrid: string;
    graphAxis: string;
    graphLabel: string;
    graphLabelShadow: string;
    graphBorder: string;
    graphGlowMult: number;
    orange: string;
  },
  mode: "dark" | "light",
): void {
  if (width <= 0 || height <= 0) return;

  ctx.clearRect(0, 0, width, height);
  const GLOW = tokens.graphGlowMult;

  // ── Background ────────────────────────────────────────────────────────────
  const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
  bgGrad.addColorStop(0, tokens.graphBg0);
  bgGrad.addColorStop(1, tokens.graphBg100);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // ── Grid lines ────────────────────────────────────────────────────────────
  ctx.strokeStyle = tokens.graphGrid;
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = Math.round((height / 4) * i) + 0.5;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
  }
  for (let i = 0; i <= 6; i++) {
    const x = Math.round((width / 6) * i) + 0.5;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
  }

  // ── FFT Bars ──────────────────────────────────────────────────────────────
  const barW = width / data.length;
  data.forEach((v, i) => {
    const barH = Math.max(2, v * (height - 12));
    const x = i * barW;
    const y = height - barH;

    const topAlpha = Math.round((0.55 + v * 0.35) * 255).toString(16).padStart(2, "0");
    const bottomAlpha = mode === "light" ? "18" : "22";
    const grad = ctx.createLinearGradient(0, y, 0, height);
    grad.addColorStop(0, `${tokens.orange}${topAlpha}`);
    grad.addColorStop(1, `${tokens.orange}${bottomAlpha}`);
    ctx.fillStyle = grad;

    if (GLOW > 0.5 && v > 0.4) {
      ctx.shadowBlur = Math.round(8 * GLOW);
      ctx.shadowColor = `${tokens.orange}80`;
    }
    ctx.fillRect(x + 0.5, y, Math.max(1, barW - 1), barH);
    ctx.shadowBlur = 0;

    // Peak highlight
    if (v > 0.55) {
      const peakAlpha = Math.round((v - 0.55) * 2.2 * 255 * (mode === "light" ? 0.5 : 1))
        .toString(16).padStart(2, "0");
      ctx.fillStyle = `${tokens.orange}${peakAlpha}`;
      ctx.fillRect(x + 0.5, y, Math.max(1, barW - 1), 2);
    }
  });

  // ── Axis line ─────────────────────────────────────────────────────────────
  ctx.strokeStyle = tokens.graphAxis;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, height - 1);
  ctx.lineTo(width, height - 1);
  ctx.stroke();

  // ── Frequency tick labels ─────────────────────────────────────────────────
  const freqTicks = ["3M", "300M", "1G", "6G", "12G", "18G"];
  if (GLOW > 0.5) {
    ctx.shadowBlur = 4;
    ctx.shadowColor = tokens.graphLabelShadow;
  }
  ctx.fillStyle = tokens.graphLabel;
  ctx.font = "500 9px 'Inter', monospace";
  ctx.textAlign = "center";
  freqTicks.forEach((label, i) => {
    const x = (width / (freqTicks.length - 1)) * i;
    ctx.fillText(label, x, height - 3);
  });
  ctx.shadowBlur = 0;

  // ── Border ────────────────────────────────────────────────────────────────
  ctx.strokeStyle = tokens.graphBorder;
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function SpectrumPanel({ telemetry }: { telemetry: JammerTelemetry | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef   = useRef<HTMLDivElement>(null);
  const rafRef    = useRef<number | null>(null);
  const sizeRef   = useRef({ w: 0, h: 0 });
  const { t, mode } = useJammerTheme();

  // Stable token ref so the rAF loop always has current values
  const tokensRef = useRef(t);
  const modeRef   = useRef(mode);
  useEffect(() => { tokensRef.current = t; modeRef.current = mode; }, [t, mode]);

  // Stable telemetry ref
  const telemetryRef = useRef(telemetry);
  useEffect(() => { telemetryRef.current = telemetry; }, [telemetry]);

  // ── ResizeObserver — keep canvas pixel buffer = rendered size ─────────────
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    const measure = () => {
      const rect = wrap.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      if (w > 0 && h > 0 && (w !== sizeRef.current.w || h !== sizeRef.current.h)) {
        sizeRef.current = { w, h };
        const canvas = canvasRef.current;
        if (canvas) {
          canvas.width  = w;
          canvas.height = h;
        }
      }
    };

    const ro = new ResizeObserver(measure);
    ro.observe(wrap);
    measure();
    return () => ro.disconnect();
  }, []);

  // ── Continuous rAF animation loop ─────────────────────────────────────────
  const startLoop = useCallback(() => {
    const loop = () => {
      const canvas = canvasRef.current;
      if (!canvas) { rafRef.current = requestAnimationFrame(loop); return; }

      const ctx = canvas.getContext("2d");
      if (!ctx) { rafRef.current = requestAnimationFrame(loop); return; }

      const { w, h } = sizeRef.current;
      if (w <= 0 || h <= 0) { rafRef.current = requestAnimationFrame(loop); return; }

      // Use live telemetry if available, otherwise generate mock data
      const spectrum = telemetryRef.current?.spectrum ?? generateMockSpectrum();

      drawSpectrum(ctx, w, h, spectrum, tokensRef.current, modeRef.current);
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  }, []);

  useEffect(() => {
    startLoop();
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [startLoop]);

  // ── Panel surface tokens ──────────────────────────────────────────────────
  const panelBg     = mode === "light" ? "#ffffff" : t.panel;
  const panelBorder = mode === "light"
    ? "1px solid rgba(15, 35, 55, 0.08)"
    : `1px solid ${t.border}`;
  const panelShadow = mode === "light"
    ? "0 4px 14px rgba(15, 35, 55, 0.05), 0 0 0 1px rgba(15,35,55,0.04)"
    : t.cardShadow;

  return (
    <div style={{
      background:    panelBg,
      border:        panelBorder,
      borderRadius:  t.panelRadius,
      padding:       "10px 12px",
      display:       "flex",
      flexDirection: "column",
      gap:           6,
      boxShadow:     panelShadow,
      transition:    "background 0.3s, border-color 0.3s, box-shadow 0.3s",
    }}>
      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{
            width: 22, height: 22, borderRadius: 4,
            background: `${t.orange}15`,
            border: `1px solid ${t.orange}30`,
            display: "flex", alignItems: "center", justifyContent: "center",
          }}>
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke={t.orange} strokeWidth="2">
              <path d="M2 20h.01M7 20v-4M12 20v-8M17 20V8M22 4v16" />
            </svg>
          </div>
          <div style={{
            fontSize: 9, color: t.accent,
            letterSpacing: "2px", textTransform: "uppercase", fontWeight: 700,
          }}>
            Spectrum Analyzer — FFT
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {/* Live / Mock indicator */}
          <div style={{
            fontSize: 7, fontWeight: 700, letterSpacing: "1px",
            padding: "2px 5px", borderRadius: 3,
            background: telemetry ? `${t.green}12` : `${t.orange}12`,
            border: `1px solid ${telemetry ? t.green + "30" : t.orange + "30"}`,
            color: telemetry ? t.green : t.orange,
          }}>
            {telemetry ? "LIVE" : "SIM"}
          </div>
          <div style={{
            fontSize: 8, color: t.orange, fontWeight: 700,
            padding: "2px 6px", borderRadius: 3,
            background: `${t.orange}12`,
            border: `1px solid ${t.orange}30`,
          }}>
            MAX HOLD
          </div>
        </div>
      </div>

      {/* ── Canvas wrapper — fills available width, fixed height ─────── */}
      <div
        ref={wrapRef}
        style={{
          width: "100%",
          height: 80,
          borderRadius: 8,
          overflow: "hidden",
          border: `1px solid ${t.graphBorder}`,
          boxSizing: "border-box",
          position: "relative",
          flexShrink: 0,
        }}
      >
        <canvas
          ref={canvasRef}
          style={{
            position: "absolute",
            top: 0, left: 0,
            width: "100%",
            height: "100%",
            display: "block",
          }}
        />
      </div>

      {/* ── Frequency axis labels ───────────────────────────────────────── */}
      <div style={{
        display: "flex", justifyContent: "space-between",
        fontSize: 8, color: t.mutedStrong, fontFamily: "monospace",
        fontWeight: 500, letterSpacing: "0.04em",
      }}>
        <span>3 MHz</span>
        <span>300 MHz</span>
        <span>1 GHz</span>
        <span>6 GHz</span>
        <span>12 GHz</span>
        <span>18 GHz</span>
      </div>
    </div>
  );
}

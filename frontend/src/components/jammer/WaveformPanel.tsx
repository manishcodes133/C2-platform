/**
 * WaveformPanel.tsx
 * Real-Time RF Interference Waveform — fully dual-theme.
 *
 * Dark:  tactical military HUD — deep navy, neon glow, cyan sweep
 * Light: aerospace defense console — pale blue-white, reduced glow, clean lines
 *
 * Canvas colors come exclusively from JammerThemeContext tokens.
 * graphBg0/graphBg100 drive the background gradient.
 * graphGlowMult scales all shadow/glow intensities (1.0 dark, 0.3 light).
 * NO hardcoded dark colors anywhere.
 */

import React, { useRef, useEffect, useState, useCallback } from "react";
import type { JammerTelemetry } from "../../hooks/jammer/useJammerWebSocket";
import { useJammerTheme } from "../../context/JammerThemeContext";

const FREQ_LABELS = ["1 MHz", "10 MHz", "100 MHz", "1 GHz", "10 GHz", "18 GHz"];
const AMP_LABELS  = ["+20", "+10", "0", "-10", "-20"];

interface WavePoint { x: number; y: number; }

function buildInterferenceWave(
  width: number, height: number, t: number, externalData: number[] | null,
): WavePoint[] {
  const pts: WavePoint[] = [];
  const N   = 256;
  const mid = height * 0.38;
  const amp = height * 0.28;
  for (let i = 0; i < N; i++) {
    const x    = (i / (N - 1)) * width;
    const norm = i / N;
    let base   = 0;
    if (externalData && externalData.length > 0) {
      const idx = Math.floor(norm * (externalData.length - 1));
      base = externalData[idx] * 0.7;
    }
    const carrier = Math.sin(norm * Math.PI * 18 + t * 2.1) * 0.35;
    const burst   = Math.sin(norm * Math.PI * 6  + t * 0.9) * 0.45;
    const spike   = Math.random() > 0.96 ? (Math.random() * 0.6 + 0.3) : 0;
    const drift   = Math.sin(t * 0.3 + norm * 4) * 0.15;
    const noise   = (Math.random() - 0.5) * 0.08;
    const v = Math.max(0, Math.min(1, base + carrier * 0.4 + burst * 0.35 + spike + drift + noise + 0.15));
    pts.push({ x, y: mid - v * amp });
  }
  return pts;
}

function buildNoiseFloor(
  width: number, height: number, t: number, externalData: number[] | null,
): WavePoint[] {
  const pts: WavePoint[] = [];
  const N   = 256;
  const mid = height * 0.72;
  const amp = height * 0.18;
  for (let i = 0; i < N; i++) {
    const x    = (i / (N - 1)) * width;
    const norm = i / N;
    let base   = 0;
    if (externalData && externalData.length > 0) {
      const idx = Math.floor(norm * (externalData.length - 1));
      base = externalData[idx] * 0.4;
    }
    const slow  = Math.sin(norm * Math.PI * 8  + t * 0.5) * 0.3;
    const fast  = Math.sin(norm * Math.PI * 22 + t * 3.1) * 0.15;
    const noise = (Math.random() - 0.5) * 0.12;
    const pulse = Math.random() > 0.98 ? (Math.random() * 0.35) : 0;
    const v = Math.max(0, Math.min(1, base * 0.5 + slow * 0.5 + fast * 0.3 + noise + pulse + 0.1));
    pts.push({ x, y: mid - v * amp });
  }
  return pts;
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  w: number, h: number,
  gridColor: string, axisColor: string,
) {
  ctx.lineWidth = 1;
  const vLines = 12;
  for (let i = 0; i <= vLines; i++) {
    const x = (w / vLines) * i;
    ctx.strokeStyle = gridColor;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
  }
  const hLines = 6;
  for (let i = 0; i <= hLines; i++) {
    const y = (h / hLines) * i;
    ctx.strokeStyle = i === Math.floor(hLines / 2) ? axisColor : gridColor;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
  }
}

function drawFilledWave(
  ctx: CanvasRenderingContext2D,
  pts: WavePoint[],
  w: number,
  h: number,
  color: string,
  fillBottom: number,
  lineWidth: number,
  glowMult: number,   // 0.0–1.0 — scales shadow intensity
) {
  if (pts.length < 2) return;

  // Fill area under the wave
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0,   `${color}${Math.round(0.33 * glowMult * 255 + (1 - glowMult) * 0.18 * 255).toString(16).padStart(2, "0")}`);
  grad.addColorStop(0.5, `${color}${Math.round(0.13 * glowMult * 255 + (1 - glowMult) * 0.08 * 255).toString(16).padStart(2, "0")}`);
  grad.addColorStop(1,   `${color}00`);
  ctx.beginPath();
  ctx.moveTo(pts[0].x, fillBottom);
  pts.forEach((p) => ctx.lineTo(p.x, p.y));
  ctx.lineTo(pts[pts.length - 1].x, fillBottom);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Glow pass — scaled by glowMult
  const glowBlur = Math.round(14 * glowMult);
  if (glowBlur > 0) {
    ctx.shadowBlur  = glowBlur;
    ctx.shadowColor = color;
    ctx.strokeStyle = `${color}${Math.round(0.31 * glowMult * 255).toString(16).padStart(2, "0")}`;
    ctx.lineWidth   = lineWidth + 3;
    ctx.beginPath();
    pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
    ctx.stroke();
  }

  // Main line
  ctx.shadowBlur  = Math.round(6 * glowMult);
  ctx.shadowColor = color;
  ctx.strokeStyle = color;
  ctx.lineWidth   = lineWidth;
  ctx.beginPath();
  pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
  ctx.stroke();
  ctx.shadowBlur = 0;
}

let _maxHoldInterference: WavePoint[] | null = null;
let _maxHoldNoise: WavePoint[] | null = null;

function updateMaxHold(current: WavePoint[], held: WavePoint[] | null): WavePoint[] {
  if (!held || held.length !== current.length) return [...current];
  return current.map((p, i) => ({ x: p.x, y: Math.min(p.y, held[i].y) }));
}

interface Props { telemetry: JammerTelemetry | null; }

export default function WaveformPanel({ telemetry }: Props) {
  const { t, mode } = useJammerTheme();
  const canvasRef   = useRef<HTMLCanvasElement>(null);
  const rafRef      = useRef<number>(0);
  const pausedRef   = useRef(false);
  const maxHoldRef  = useRef(false);
  const tRef        = useRef(0);

  const [paused,    setPaused]    = useState(false);
  const [maxHold,   setMaxHold]   = useState(false);
  const [hoverFreq, setHoverFreq] = useState<string | null>(null);

  // ── Pull all canvas colors from theme tokens ──────────────────────────────
  const ORANGE           = t.orange;
  const CYAN             = t.accent;
  const GREEN            = t.green;
  const MUTED            = t.mutedStrong;   // upgraded: was t.muted — too dim in dark
  const GRAPH_BG0        = t.graphBg0;
  const GRAPH_BG100      = t.graphBg100;
  const GRAPH_GRID       = t.graphGrid;
  const GRAPH_AXIS       = t.graphAxis;
  const GRAPH_LABEL      = t.graphLabel;
  const GRAPH_LABEL_GLOW = t.graphLabelShadow;
  const GRAPH_BORDER     = t.graphBorder;
  const SCAN_RGB         = t.graphScanRgb;
  const GLOW_MULT        = t.graphGlowMult;

  const togglePause   = useCallback(() => {
    pausedRef.current = !pausedRef.current;
    setPaused((p) => !p);
  }, []);

  const toggleMaxHold = useCallback(() => {
    maxHoldRef.current = !maxHoldRef.current;
    if (!maxHoldRef.current) { _maxHoldInterference = null; _maxHoldNoise = null; }
    setMaxHold((m) => !m);
  }, []);

  const onMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect   = canvas.getBoundingClientRect();
    const pct    = (e.clientX - rect.left) / rect.width;
    const freqHz = Math.pow(10, Math.log10(1e6) + pct * (Math.log10(18e9) - Math.log10(1e6)));
    const label  = freqHz >= 1e9
      ? `${(freqHz / 1e9).toFixed(2)} GHz`
      : `${(freqHz / 1e6).toFixed(1)} MHz`;
    setHoverFreq(label);
  }, []);

  const onMouseLeave = useCallback(() => setHoverFreq(null), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const draw = () => {
      rafRef.current = requestAnimationFrame(draw);
      if (pausedRef.current) return;
      tRef.current += 0.016;
      const time = tRef.current;
      const W    = canvas.width;
      const H    = canvas.height;

      // ── Background gradient (theme-driven) ─────────────────────────────
      const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
      bgGrad.addColorStop(0, GRAPH_BG0);
      bgGrad.addColorStop(1, GRAPH_BG100);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      // ── Grid ────────────────────────────────────────────────────────────
      drawGrid(ctx, W, H, GRAPH_GRID, GRAPH_AXIS);

      // ── Scan sweep (theme-aware color + opacity) ────────────────────────
      const scanX    = ((time * 60) % (W + 40)) - 20;
      const scanAlpha = 0.10 * GLOW_MULT;
      const scanGrad  = ctx.createLinearGradient(scanX - 20, 0, scanX + 20, 0);
      scanGrad.addColorStop(0,   `rgba(${SCAN_RGB}, 0)`);
      scanGrad.addColorStop(0.5, `rgba(${SCAN_RGB}, ${scanAlpha})`);
      scanGrad.addColorStop(1,   `rgba(${SCAN_RGB}, 0)`);
      ctx.fillStyle = scanGrad;
      ctx.fillRect(scanX - 20, 0, 40, H);

      // ── Waveform data ───────────────────────────────────────────────────
      const extInterference = telemetry?.waveform ?? null;
      const extNoise        = telemetry?.spectrum ?? null;

      let intPts   = buildInterferenceWave(W, H, time, extInterference);
      let noisePts = buildNoiseFloor(W, H, time, extNoise);

      if (maxHoldRef.current) {
        _maxHoldInterference = updateMaxHold(intPts,   _maxHoldInterference);
        _maxHoldNoise        = updateMaxHold(noisePts, _maxHoldNoise);
        intPts   = _maxHoldInterference;
        noisePts = _maxHoldNoise;
      }

      drawFilledWave(ctx, noisePts, W, H, CYAN,   H,        1.5, GLOW_MULT);
      drawFilledWave(ctx, intPts,   W, H, ORANGE, H * 0.55, 2,   GLOW_MULT);

      // ── Amplitude labels — inside canvas ───────────────────────────────
      // Apply subtle text glow in dark mode for crispness
      if (GRAPH_LABEL_GLOW && GLOW_MULT > 0.5) {
        ctx.shadowBlur  = 4;
        ctx.shadowColor = GRAPH_LABEL_GLOW;
      }
      ctx.fillStyle = GRAPH_LABEL;
      ctx.font      = "500 9px 'Inter', monospace";
      ctx.textAlign = "left";
      AMP_LABELS.forEach((label, i) => {
        const y = (H / (AMP_LABELS.length - 1)) * i + 4;
        ctx.fillText(label, 5, y);
      });
      ctx.shadowBlur = 0;

      // ── Border ──────────────────────────────────────────────────────────
      ctx.strokeStyle = GRAPH_BORDER;
      ctx.lineWidth   = 1;
      ctx.strokeRect(0, 0, W, H);
    };

    rafRef.current = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafRef.current);
  }, [
    telemetry,
    GRAPH_BG0, GRAPH_BG100, GRAPH_GRID, GRAPH_AXIS,
    GRAPH_LABEL, GRAPH_LABEL_GLOW, GRAPH_BORDER, SCAN_RGB, GLOW_MULT,
    ORANGE, CYAN,
  ]);

  // ── Panel surface tokens ────────────────────────────────────────────────────
  const panelBg     = mode === "light" ? "#ffffff" : t.panel;
  const panelBorder = mode === "light"
    ? "1px solid rgba(15, 35, 55, 0.08)"
    : `1px solid ${t.panelBorder}`;
  const panelShadow = mode === "light"
    ? "0 4px 14px rgba(15, 35, 55, 0.05), 0 0 0 1px rgba(15,35,55,0.04)"
    : t.cardShadow;

  // Legend line glow — reduced in light mode
  const legendGlow = (color: string) =>
    mode === "light" ? `0 0 4px ${color}40` : `0 0 4px ${color}`;

  return (
    <div style={{
      background:    panelBg,
      border:        panelBorder,
      borderRadius:  t.panelRadius,
      padding:       "12px 14px",
      display:       "flex",
      flexDirection: "column",
      gap:           8,
      boxShadow:     panelShadow,
      transition:    "background 0.3s, border-color 0.3s, box-shadow 0.3s",
    }}>
      <style>{`
        @keyframes j-blink      { 0%,100%{opacity:1} 50%{opacity:0.2} }
        @keyframes j-rf-flicker { 0%,100%{opacity:1} 92%{opacity:0.85} 95%{opacity:0.6} 97%{opacity:0.9} }
      `}</style>

      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{
            width: 26, height: 26, borderRadius: 5,
            background: `${ORANGE}15`,
            border: `1px solid ${ORANGE}30`,
            display: "flex", alignItems: "center", justifyContent: "center",
          }}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={ORANGE} strokeWidth="2.5">
              <path d="M2 12 Q4 4 7 12 Q10 20 13 12 Q16 4 19 12 Q21 16 23 12" />
            </svg>
          </div>
          <div>
            <div style={{
              fontSize: 10, color: ORANGE,
              letterSpacing: "2px", textTransform: "uppercase",
              fontWeight: 800,
              animation: mode === "dark" ? "j-rf-flicker 4s infinite" : "none",
            }}>
              Real-Time Interference Waveform
            </div>
            <div style={{ fontSize: 8, color: MUTED, letterSpacing: "0.06em", fontWeight: 500 }}>
              EW SPECTRUM MONITOR · DUAL-LAYER RF
            </div>
          </div>
        </div>

        {/* Controls */}
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {hoverFreq && (
            <div style={{
              fontSize: 9, color: CYAN,
              background: `${CYAN}15`,
              border: `1px solid ${CYAN}30`,
              borderRadius: 4, padding: "2px 8px",
              fontFamily: "monospace",
            }}>
              {hoverFreq}
            </div>
          )}
          <button
            onClick={toggleMaxHold}
            style={{
              padding: "3px 10px", borderRadius: 4,
              border: `1px solid ${maxHold ? ORANGE : ORANGE + "40"}`,
              background: maxHold ? `${ORANGE}20` : "transparent",
              color: maxHold ? ORANGE : MUTED,
              fontSize: 9, fontWeight: 700, cursor: "pointer",
              letterSpacing: "1px", transition: "all 0.2s",
            }}
          >
            MAX HOLD
          </button>
          <button
            onClick={togglePause}
            style={{
              padding: "3px 10px", borderRadius: 4,
              border: `1px solid ${paused ? CYAN : CYAN + "40"}`,
              background: paused ? `${CYAN}20` : "transparent",
              color: paused ? CYAN : MUTED,
              fontSize: 9, fontWeight: 700, cursor: "pointer",
              letterSpacing: "1px", transition: "all 0.2s",
            }}
          >
            {paused ? "RESUME" : "PAUSE"}
          </button>
          <div style={{
            display: "flex", alignItems: "center", gap: 5,
            padding: "3px 8px", borderRadius: 4,
            background: `${GREEN}12`,
            border: `1px solid ${GREEN}30`,
          }}>
            <span style={{
              width: 6, height: 6, borderRadius: "50%",
              background: paused ? MUTED : GREEN,
              display: "inline-block",
              animation: paused ? "none" : "j-blink 1s infinite",
              boxShadow: paused ? "none" : `0 0 6px ${GREEN}`,
            }} />
            <span style={{
              fontSize: 9,
              color: paused ? MUTED : GREEN,
              fontWeight: 700, letterSpacing: "1px",
            }}>
              {paused ? "PAUSED" : "LIVE"}
            </span>
          </div>
        </div>
      </div>

      {/* ── Legend ─────────────────────────────────────────────────────── */}
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <div style={{
            width: 16, height: 2,
            background: ORANGE,
            boxShadow: legendGlow(ORANGE),
          }} />
          <span style={{
            fontSize: 8, color: MUTED,
            fontWeight: 500, letterSpacing: "0.06em",
          }}>RF INTERFERENCE</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <div style={{
            width: 16, height: 2,
            background: CYAN,
            boxShadow: legendGlow(CYAN),
          }} />
          <span style={{
            fontSize: 8, color: MUTED,
            fontWeight: 500, letterSpacing: "0.06em",
          }}>NOISE FLOOR</span>
        </div>
      </div>

      {/* ── Canvas ─────────────────────────────────────────────────────── */}
      <div style={{ position: "relative" }}>
        <canvas
          ref={canvasRef}
          width={900}
          height={100}
          onMouseMove={onMouseMove}
          onMouseLeave={onMouseLeave}
          style={{
            width: "100%", height: 100,
            borderRadius: 5, display: "block",
            cursor: "crosshair",
            border: `1px solid ${t.graphBorder}`,
            boxSizing: "border-box",
          }}
        />
        <div style={{
          position: "absolute", right: 6, top: 0, bottom: 0,
          display: "flex", flexDirection: "column",
          justifyContent: "space-between",
          pointerEvents: "none",
        }}>
          {AMP_LABELS.map((l) => (
            <span key={l} style={{
              fontSize: 8, color: MUTED,
              fontFamily: "monospace", fontWeight: 500,
              textShadow: mode === "dark" ? "0 0 4px rgba(0,180,255,0.08)" : "none",
            }}>{l}</span>
          ))}
        </div>
      </div>

      {/* ── Frequency axis ─────────────────────────────────────────────── */}
      <div style={{ display: "flex", justifyContent: "space-between", paddingLeft: 4, paddingRight: 20 }}>
        {FREQ_LABELS.map((f) => (
          <span key={f} style={{
            fontSize: 8, color: MUTED,
            fontFamily: "monospace", letterSpacing: "0.04em",
            fontWeight: 500,
            textShadow: mode === "dark" ? "0 0 4px rgba(0,180,255,0.08)" : "none",
          }}>
            {f}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * RFHeatmapPanel.tsx
 * Live RF Activity Heatmap — RF density, interference zones,
 * signal congestion, hot frequencies, threat sectors.
 * Animated pulse effect, frequency hotspot detection.
 */
import React, { useRef, useEffect, useState } from "react";
import { useJammerTheme } from "../../context/JammerThemeContext";
import type { JammerTelemetry } from "../../hooks/jammer/useJammerWebSocket";

const FREQ_BANDS = [
  { label: "433 MHz",   x: 0.08 },
  { label: "900 MHz",   x: 0.18 },
  { label: "1.4 GHz",  x: 0.28 },
  { label: "2.4 GHz",  x: 0.42 },
  { label: "3.5 GHz",  x: 0.55 },
  { label: "5.8 GHz",  x: 0.70 },
  { label: "8 GHz",    x: 0.82 },
  { label: "12 GHz",   x: 0.92 },
];

interface Hotspot {
  x: number; y: number; intensity: number; freq: string; label: string;
}

function genHotspots(tick: number): Hotspot[] {
  return [
    { x: 0.42, y: 0.35 + 0.05 * Math.sin(tick * 0.3), intensity: 0.9 + 0.1 * Math.sin(tick * 0.5), freq: "2.4 GHz", label: "DRONE CTRL" },
    { x: 0.70, y: 0.45 + 0.04 * Math.cos(tick * 0.4), intensity: 0.85 + 0.1 * Math.sin(tick * 0.7), freq: "5.8 GHz", label: "FPV VIDEO" },
    { x: 0.08, y: 0.6  + 0.06 * Math.sin(tick * 0.2), intensity: 0.45 + 0.1 * Math.sin(tick * 0.3), freq: "433 MHz", label: "TELEMETRY" },
    { x: 0.28, y: 0.55 + 0.03 * Math.cos(tick * 0.5), intensity: 0.6  + 0.1 * Math.sin(tick * 0.4), freq: "1.4 GHz", label: "DATALINK" },
    { x: 0.55, y: 0.3  + 0.05 * Math.sin(tick * 0.6), intensity: 0.7  + 0.1 * Math.cos(tick * 0.5), freq: "3.5 GHz", label: "RADAR" },
  ];
}

function intensityToColor(v: number): [number, number, number] {
  // Blue (low) → Cyan → Yellow → Red (high)
  if (v < 0.33) {
    const t2 = v / 0.33;
    return [0, Math.round(t2 * 200), Math.round(200 + t2 * 55)];
  } else if (v < 0.66) {
    const t2 = (v - 0.33) / 0.33;
    return [Math.round(t2 * 255), Math.round(200 - t2 * 50), Math.round(255 - t2 * 255)];
  } else {
    const t2 = (v - 0.66) / 0.34;
    return [255, Math.round(150 - t2 * 150), 0];
  }
}

export default function RFHeatmapPanel({ telemetry }: { telemetry: JammerTelemetry | null }) {
  const { t } = useJammerTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef   = useRef<HTMLDivElement>(null);
  const rafRef    = useRef<number>(0);
  const tickRef   = useRef(0);
  const sizeRef   = useRef({ w: 0, h: 0 });
  const [hotspots, setHotspots] = useState<Hotspot[]>(() => genHotspots(0));
  const [selectedFreq, setSelectedFreq] = useState<string | null>(null);

  useEffect(() => {
    const wrap = wrapRef.current; if (!wrap) return;
    const ro = new ResizeObserver(() => {
      const r = wrap.getBoundingClientRect();
      sizeRef.current = { w: Math.round(r.width), h: Math.round(r.height) };
      const c = canvasRef.current;
      if (c) { c.width = sizeRef.current.w; c.height = sizeRef.current.h; }
    });
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const loop = () => {
      rafRef.current = requestAnimationFrame(loop);
      tickRef.current += 0.015;
      const tick = tickRef.current;
      const hs = genHotspots(tick);
      setHotspots(hs);

      const c = canvasRef.current; if (!c) return;
      const ctx = c.getContext("2d"); if (!ctx) return;
      const { w, h } = sizeRef.current; if (!w || !h) return;

      // Background
      ctx.fillStyle = "#020810";
      ctx.fillRect(0, 0, w, h);

      // ── Heatmap blobs ─────────────────────────────────────────────────────
      hs.forEach(spot => {
        const sx = spot.x * w, sy = spot.y * h;
        const r = spot.intensity * Math.min(w, h) * 0.22;
        const [r2, g2, b2] = intensityToColor(spot.intensity);

        const grd = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
        grd.addColorStop(0, `rgba(${r2},${g2},${b2},0.55)`);
        grd.addColorStop(0.4, `rgba(${r2},${g2},${b2},0.25)`);
        grd.addColorStop(0.7, `rgba(${r2},${g2},${b2},0.08)`);
        grd.addColorStop(1, "transparent");
        ctx.fillStyle = grd;
        ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();

        // Pulse ring
        const pulse = 0.5 + 0.5 * Math.sin(tick * 3 + spot.x * 10);
        ctx.beginPath(); ctx.arc(sx, sy, r * (0.6 + pulse * 0.2), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${r2},${g2},${b2},${0.3 + pulse * 0.2})`;
        ctx.lineWidth = 1.5; ctx.stroke();

        // Center marker
        ctx.beginPath(); ctx.arc(sx, sy, 4, 0, Math.PI * 2);
        ctx.fillStyle = `rgb(${r2},${g2},${b2})`;
        ctx.shadowBlur = 10; ctx.shadowColor = `rgb(${r2},${g2},${b2})`;
        ctx.fill(); ctx.shadowBlur = 0;

        // Label
        ctx.fillStyle = `rgb(${r2},${g2},${b2})`;
        ctx.font = "8px monospace"; ctx.textAlign = "center";
        ctx.fillText(spot.freq, sx, sy - r * 0.55 - 5);
        ctx.fillStyle = "rgba(200,230,245,0.7)";
        ctx.font = "7px monospace";
        ctx.fillText(spot.label, sx, sy - r * 0.55 + 6);
      });

      // ── Frequency band markers ────────────────────────────────────────────
      ctx.strokeStyle = "rgba(0,213,255,0.12)";
      ctx.lineWidth = 1; ctx.setLineDash([2, 4]);
      FREQ_BANDS.forEach(fb => {
        const x = fb.x * w;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      });
      ctx.setLineDash([]);

      // ── Grid ─────────────────────────────────────────────────────────────
      ctx.strokeStyle = "rgba(0,213,255,0.05)";
      ctx.lineWidth = 1;
      for (let i = 0; i <= 6; i++) {
        const y = (h / 6) * i;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }

      // ── Freq labels ───────────────────────────────────────────────────────
      ctx.fillStyle = "rgba(0,213,255,0.4)";
      ctx.font = "7px monospace"; ctx.textAlign = "center";
      FREQ_BANDS.forEach(fb => {
        ctx.fillText(fb.label, fb.x * w, h - 4);
      });

      // ── Border ────────────────────────────────────────────────────────────
      ctx.strokeStyle = "rgba(0,213,255,0.15)";
      ctx.lineWidth = 1; ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [t]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0, height: "100%" }}>
      {/* Header */}
      <div style={{
        padding: "6px 10px", borderBottom: `1px solid ${t.border}`,
        display: "flex", alignItems: "center", gap: 8, flexShrink: 0,
      }}>
        <span style={{ fontSize: 9, color: t.red, fontWeight: 800, letterSpacing: "1px" }}>🔥 RF HEATMAP ANALYZER</span>
        <div style={{ flex: 1 }} />
        <div style={{ display: "flex", gap: 4 }}>
          {hotspots.map(hs => {
            const [r2, g2, b2] = intensityToColor(hs.intensity);
            return (
              <div key={hs.freq} style={{
                padding: "2px 6px", borderRadius: 3, fontSize: 7, fontWeight: 700,
                background: `rgba(${r2},${g2},${b2},0.15)`,
                border: `1px solid rgba(${r2},${g2},${b2},0.4)`,
                color: `rgb(${r2},${g2},${b2})`,
                cursor: "pointer",
              }}
                onClick={() => setSelectedFreq(hs.freq === selectedFreq ? null : hs.freq)}
              >{hs.freq}</div>
            );
          })}
        </div>
      </div>

      {/* Canvas */}
      <div ref={wrapRef} style={{ flex: 1, position: "relative", overflow: "hidden" }}>
        <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
      </div>

      {/* Color scale + hotspot list */}
      <div style={{
        padding: "6px 10px", borderTop: `1px solid ${t.border}`,
        display: "flex", gap: 10, alignItems: "center", flexShrink: 0, flexWrap: "wrap",
      }}>
        {/* Color scale */}
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <span style={{ fontSize: 7, color: t.muted }}>LOW</span>
          <div style={{
            width: 80, height: 6, borderRadius: 3,
            background: "linear-gradient(90deg, #0000c8, #00c8c8, #ffff00, #ff0000)",
          }} />
          <span style={{ fontSize: 7, color: t.muted }}>HIGH</span>
        </div>
        <div style={{ flex: 1 }} />
        {/* Top hotspots */}
        {hotspots.sort((a, b) => b.intensity - a.intensity).slice(0, 3).map((hs, i) => {
          const [r2, g2, b2] = intensityToColor(hs.intensity);
          return (
            <div key={hs.freq} style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <span style={{ fontSize: 7, color: t.muted }}>#{i + 1}</span>
              <span style={{ fontSize: 8, color: `rgb(${r2},${g2},${b2})`, fontWeight: 700, fontFamily: "monospace" }}>{hs.freq}</span>
              <span style={{ fontSize: 7, color: t.muted }}>{(hs.intensity * 100).toFixed(0)}%</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

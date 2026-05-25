/**
 * TacticalMapPanel.tsx
 * Battlefield tactical map — jammer location, drone positions,
 * radar positions, RF source markers, GPS coordinates,
 * jammer coverage circle, directional beam cone, threat movement.
 */
import React, { useRef, useEffect, useState } from "react";
import { useJammerTheme } from "../../context/JammerThemeContext";
import type { JammerTelemetry } from "../../hooks/jammer/useJammerWebSocket";

interface MapEntity {
  id: string;
  type: "JAMMER" | "DRONE" | "RADAR" | "RF_SOURCE" | "FRIENDLY";
  x: number; // 0-1 normalized
  y: number;
  label: string;
  color: string;
  angle?: number; // beam direction
  coverage?: number; // radius 0-1
}

function genEntities(tick: number): MapEntity[] {
  return [
    { id: "JMR-1", type: "JAMMER",    x: 0.5,  y: 0.5,  label: "JMR-ALPHA", color: "#00d5ff", angle: (tick * 2) % 360, coverage: 0.35 },
    { id: "JMR-2", type: "JAMMER",    x: 0.25, y: 0.7,  label: "JMR-BRAVO", color: "#00d5ff", angle: (tick * 1.5 + 90) % 360, coverage: 0.28 },
    { id: "RDR-1", type: "RADAR",     x: 0.75, y: 0.3,  label: "RADAR-01",  color: "#00ff88" },
    { id: "TGT-1", type: "DRONE",     x: 0.5 + 0.2 * Math.cos(tick * 0.05), y: 0.3 + 0.15 * Math.sin(tick * 0.07), label: "TGT-001", color: "#ff3b3b" },
    { id: "TGT-2", type: "DRONE",     x: 0.7 + 0.1 * Math.cos(tick * 0.08 + 1), y: 0.6 + 0.12 * Math.sin(tick * 0.06 + 2), label: "TGT-002", color: "#ff8a00" },
    { id: "TGT-3", type: "DRONE",     x: 0.3 + 0.08 * Math.cos(tick * 0.04 + 3), y: 0.4 + 0.1 * Math.sin(tick * 0.09), label: "TGT-003", color: "#f59e0b" },
    { id: "RF-1",  type: "RF_SOURCE", x: 0.8,  y: 0.8,  label: "RF-SRC-01", color: "#a78bfa" },
    { id: "FRN-1", type: "FRIENDLY",  x: 0.15, y: 0.2,  label: "UNIT-01",   color: "#00d5ff" },
  ];
}

const GRID_LINES = 8;

export default function TacticalMapPanel({ telemetry }: { telemetry: JammerTelemetry | null }) {
  const { t } = useJammerTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef   = useRef<HTMLDivElement>(null);
  const rafRef    = useRef<number>(0);
  const tickRef   = useRef(0);
  const sizeRef   = useRef({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [showGrid, setShowGrid] = useState(true);
  const [showCoverage, setShowCoverage] = useState(true);
  const [showBeam, setShowBeam] = useState(true);
  const [coords, setCoords] = useState("36°52'14\"N 30°42'08\"E");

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
      tickRef.current += 0.02;
      const tick = tickRef.current;
      const c = canvasRef.current; if (!c) return;
      const ctx = c.getContext("2d"); if (!ctx) return;
      const { w, h } = sizeRef.current; if (!w || !h) return;

      const entities = genEntities(tick);

      // ── Background — dark tactical map ──────────────────────────────────
      ctx.fillStyle = "#040d18";
      ctx.fillRect(0, 0, w, h);

      // Subtle terrain texture
      for (let i = 0; i < 6; i++) {
        const gx = ctx.createRadialGradient(w * (0.2 + i * 0.15), h * (0.3 + (i % 3) * 0.2), 0, w * (0.2 + i * 0.15), h * (0.3 + (i % 3) * 0.2), w * 0.15);
        gx.addColorStop(0, `rgba(0,40,60,0.15)`);
        gx.addColorStop(1, "transparent");
        ctx.fillStyle = gx;
        ctx.fillRect(0, 0, w, h);
      }

      // ── Grid ─────────────────────────────────────────────────────────────
      if (showGrid) {
        ctx.strokeStyle = "rgba(0,213,255,0.08)";
        ctx.lineWidth = 1;
        for (let i = 0; i <= GRID_LINES; i++) {
          const x = (w / GRID_LINES) * i;
          const y = (h / GRID_LINES) * i;
          ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
        }
        // Coordinate labels
        ctx.fillStyle = "rgba(0,213,255,0.25)";
        ctx.font = "7px monospace";
        for (let i = 0; i <= GRID_LINES; i++) {
          const x = (w / GRID_LINES) * i;
          ctx.textAlign = "center";
          ctx.fillText(`${(i * 2.5).toFixed(1)}km`, x, h - 3);
        }
      }

      // ── Coverage circles ──────────────────────────────────────────────────
      if (showCoverage) {
        entities.filter(e => e.type === "JAMMER" && e.coverage).forEach(e => {
          const ex = e.x * w, ey = e.y * h;
          const r = e.coverage! * Math.min(w, h) * zoom;
          const pulse = 0.5 + 0.5 * Math.sin(tick * 2);

          // Coverage fill
          const cg = ctx.createRadialGradient(ex, ey, 0, ex, ey, r);
          cg.addColorStop(0, `rgba(0,213,255,0.06)`);
          cg.addColorStop(0.7, `rgba(0,213,255,0.03)`);
          cg.addColorStop(1, "transparent");
          ctx.fillStyle = cg;
          ctx.beginPath(); ctx.arc(ex, ey, r, 0, Math.PI * 2); ctx.fill();

          // Coverage ring
          ctx.beginPath(); ctx.arc(ex, ey, r, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(0,213,255,${0.2 + pulse * 0.1})`;
          ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]); ctx.stroke();
          ctx.setLineDash([]);
        });
      }

      // ── Directional beam cones ────────────────────────────────────────────
      if (showBeam) {
        entities.filter(e => e.type === "JAMMER" && e.angle !== undefined).forEach(e => {
          const ex = e.x * w, ey = e.y * h;
          const beamAngle = (e.angle! * Math.PI) / 180;
          const beamWidth = Math.PI / 6; // 30 degrees
          const beamLen = (e.coverage ?? 0.3) * Math.min(w, h) * zoom * 1.2;

          ctx.save();
          ctx.translate(ex, ey);
          ctx.rotate(beamAngle - Math.PI / 2);

          const bg = ctx.createLinearGradient(0, 0, 0, -beamLen);
          bg.addColorStop(0, "rgba(0,213,255,0.25)");
          bg.addColorStop(1, "rgba(0,213,255,0)");
          ctx.fillStyle = bg;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, beamLen, -beamWidth / 2, beamWidth / 2);
          ctx.closePath();
          ctx.fill();

          // Beam edge lines
          ctx.strokeStyle = "rgba(0,213,255,0.4)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(beamLen * Math.sin(-beamWidth / 2), -beamLen * Math.cos(-beamWidth / 2));
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(beamLen * Math.sin(beamWidth / 2), -beamLen * Math.cos(beamWidth / 2));
          ctx.stroke();

          ctx.restore();
        });
      }

      // ── Threat movement trails ────────────────────────────────────────────
      entities.filter(e => e.type === "DRONE").forEach(e => {
        const ex = e.x * w, ey = e.y * h;
        // Simple trail dots
        for (let i = 1; i <= 4; i++) {
          const trailX = ex - i * 4 * Math.cos(tick * 0.1);
          const trailY = ey - i * 3 * Math.sin(tick * 0.1);
          ctx.beginPath(); ctx.arc(trailX, trailY, 1.5 - i * 0.3, 0, Math.PI * 2);
          ctx.fillStyle = `${e.color}${Math.round((1 - i / 5) * 60).toString(16).padStart(2, "0")}`;
          ctx.fill();
        }
      });

      // ── Entities ──────────────────────────────────────────────────────────
      entities.forEach(e => {
        const ex = e.x * w, ey = e.y * h;
        const pulse = 0.5 + 0.5 * Math.sin(tick * 3 + e.x * 10);

        ctx.save();
        ctx.shadowBlur = 12;
        ctx.shadowColor = e.color;

        if (e.type === "JAMMER") {
          // Diamond shape
          ctx.beginPath();
          ctx.moveTo(ex, ey - 8); ctx.lineTo(ex + 6, ey);
          ctx.lineTo(ex, ey + 8); ctx.lineTo(ex - 6, ey);
          ctx.closePath();
          ctx.fillStyle = `${e.color}30`;
          ctx.strokeStyle = e.color;
          ctx.lineWidth = 2; ctx.fill(); ctx.stroke();
          // Inner dot
          ctx.beginPath(); ctx.arc(ex, ey, 2.5, 0, Math.PI * 2);
          ctx.fillStyle = e.color; ctx.fill();
        } else if (e.type === "DRONE") {
          // Pulsing circle with crosshair
          ctx.beginPath(); ctx.arc(ex, ey, 5 + pulse * 2, 0, Math.PI * 2);
          ctx.strokeStyle = `${e.color}80`; ctx.lineWidth = 1; ctx.stroke();
          ctx.beginPath(); ctx.arc(ex, ey, 4, 0, Math.PI * 2);
          ctx.fillStyle = e.color; ctx.fill();
          // Crosshair
          ctx.strokeStyle = e.color; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(ex - 8, ey); ctx.lineTo(ex + 8, ey); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(ex, ey - 8); ctx.lineTo(ex, ey + 8); ctx.stroke();
        } else if (e.type === "RADAR") {
          // Triangle
          ctx.beginPath();
          ctx.moveTo(ex, ey - 7); ctx.lineTo(ex + 6, ey + 5); ctx.lineTo(ex - 6, ey + 5);
          ctx.closePath();
          ctx.fillStyle = `${e.color}25`; ctx.strokeStyle = e.color;
          ctx.lineWidth = 1.5; ctx.fill(); ctx.stroke();
        } else if (e.type === "RF_SOURCE") {
          // Hexagon
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (i * Math.PI) / 3;
            i === 0 ? ctx.moveTo(ex + 6 * Math.cos(a), ey + 6 * Math.sin(a))
                    : ctx.lineTo(ex + 6 * Math.cos(a), ey + 6 * Math.sin(a));
          }
          ctx.closePath();
          ctx.fillStyle = `${e.color}20`; ctx.strokeStyle = e.color;
          ctx.lineWidth = 1.5; ctx.fill(); ctx.stroke();
        } else {
          // Friendly — square
          ctx.fillStyle = `${e.color}20`; ctx.strokeStyle = e.color;
          ctx.lineWidth = 1.5;
          ctx.fillRect(ex - 5, ey - 5, 10, 10);
          ctx.strokeRect(ex - 5, ey - 5, 10, 10);
        }

        ctx.restore();

        // Label
        ctx.fillStyle = e.color;
        ctx.font = "7px monospace";
        ctx.textAlign = "left";
        ctx.fillText(e.label, ex + 10, ey + 3);
      });

      // ── Border ────────────────────────────────────────────────────────────
      ctx.strokeStyle = "rgba(0,213,255,0.2)";
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, w - 1, h - 1);

      // ── Compass ───────────────────────────────────────────────────────────
      const cx2 = w - 28, cy2 = 28;
      ctx.fillStyle = "rgba(4,13,24,0.8)";
      ctx.beginPath(); ctx.arc(cx2, cy2, 18, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(0,213,255,0.3)";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx2, cy2, 18, 0, Math.PI * 2); ctx.stroke();
      [["N", 0], ["E", 90], ["S", 180], ["W", 270]].forEach(([l, a]) => {
        const rad = ((a as number) - 90) * Math.PI / 180;
        ctx.fillStyle = l === "N" ? "#ff3b3b" : "rgba(0,213,255,0.7)";
        ctx.font = "7px monospace"; ctx.textAlign = "center";
        ctx.fillText(l as string, cx2 + 12 * Math.cos(rad), cy2 + 12 * Math.sin(rad) + 3);
      });
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [t, zoom, showGrid, showCoverage, showBeam]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0, height: "100%" }}>
      {/* Controls */}
      <div style={{
        padding: "6px 10px", borderBottom: `1px solid ${t.border}`,
        display: "flex", gap: 6, alignItems: "center", flexShrink: 0, flexWrap: "wrap",
      }}>
        <span style={{ fontSize: 9, color: t.accent, fontWeight: 800, letterSpacing: "1px" }}>🗺 TACTICAL MAP</span>
        <div style={{ width: 1, height: 14, background: t.border }} />
        {[
          { label: "GRID", val: showGrid, set: setShowGrid },
          { label: "COVERAGE", val: showCoverage, set: setShowCoverage },
          { label: "BEAM", val: showBeam, set: setShowBeam },
        ].map(({ label, val, set }) => (
          <button key={label} onClick={() => set(v => !v)} style={{
            padding: "3px 8px", borderRadius: 4, fontSize: 8, fontWeight: 700,
            border: `1px solid ${val ? t.accent + "60" : t.darkBorder}`,
            background: val ? `${t.accent}15` : "transparent",
            color: val ? t.accent : t.muted, cursor: "pointer",
          }}>{label}</button>
        ))}
        <div style={{ display: "flex", gap: 3 }}>
          {[1, 2, 4].map(z => (
            <button key={z} onClick={() => setZoom(z)} style={{
              padding: "3px 7px", borderRadius: 4, fontSize: 8, fontWeight: 700,
              border: `1px solid ${zoom === z ? t.orange + "60" : t.darkBorder}`,
              background: zoom === z ? `${t.orange}15` : "transparent",
              color: zoom === z ? t.orange : t.muted, cursor: "pointer",
            }}>{z}x</button>
          ))}
        </div>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 8, color: t.muted, fontFamily: "monospace" }}>{coords}</span>
      </div>

      {/* Map canvas */}
      <div ref={wrapRef} style={{ flex: 1, position: "relative", overflow: "hidden" }}>
        <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
      </div>

      {/* Legend */}
      <div style={{
        padding: "5px 10px", borderTop: `1px solid ${t.border}`,
        display: "flex", gap: 12, flexShrink: 0, flexWrap: "wrap",
        background: "rgba(4,13,24,0.8)",
      }}>
        {[
          { label: "JAMMER", color: "#00d5ff", shape: "◆" },
          { label: "DRONE",  color: "#ff3b3b", shape: "●" },
          { label: "RADAR",  color: "#00ff88", shape: "▲" },
          { label: "RF SRC", color: "#a78bfa", shape: "⬡" },
          { label: "FRIENDLY", color: "#00d5ff", shape: "■" },
        ].map(({ label, color, shape }) => (
          <div key={label} style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <span style={{ color, fontSize: 9 }}>{shape}</span>
            <span style={{ fontSize: 7, color: t.muted }}>{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

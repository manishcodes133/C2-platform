/**
 * JammerCoveragePanel.tsx
 * Advanced RF Coverage Visualization — RF radius, directional beam,
 * effective range, dead zones, interference spread, tactical sectors.
 * 2D + 3D-style visualization, beam animation, rotating sweep.
 */
import React, { useRef, useEffect, useState } from "react";
import { useJammerTheme } from "../../context/JammerThemeContext";
import type { JammerTelemetry } from "../../hooks/jammer/useJammerWebSocket";

export default function JammerCoveragePanel({ telemetry }: { telemetry: JammerTelemetry | null }) {
  const { t } = useJammerTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef   = useRef<HTMLDivElement>(null);
  const rafRef    = useRef<number>(0);
  const tickRef   = useRef(0);
  const sizeRef   = useRef({ w: 0, h: 0 });

  const [rfRadius,   setRfRadius]   = useState(75);
  const [beamAngle,  setBeamAngle]  = useState(45);
  const [beamWidth,  setBeamWidth]  = useState(30);
  const [showSectors, setShowSectors] = useState(true);
  const [showDeadZones, setShowDeadZones] = useState(true);
  const [mode3D, setMode3D] = useState(false);

  const rfRadiusRef   = useRef(rfRadius);
  const beamAngleRef  = useRef(beamAngle);
  const beamWidthRef  = useRef(beamWidth);
  const showSectorsRef = useRef(showSectors);
  const showDeadRef   = useRef(showDeadZones);
  const mode3DRef     = useRef(mode3D);

  useEffect(() => { rfRadiusRef.current = rfRadius; }, [rfRadius]);
  useEffect(() => { beamAngleRef.current = beamAngle; }, [beamAngle]);
  useEffect(() => { beamWidthRef.current = beamWidth; }, [beamWidth]);
  useEffect(() => { showSectorsRef.current = showSectors; }, [showSectors]);
  useEffect(() => { showDeadRef.current = showDeadZones; }, [showDeadZones]);
  useEffect(() => { mode3DRef.current = mode3D; }, [mode3D]);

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
      const c = canvasRef.current; if (!c) return;
      const ctx = c.getContext("2d"); if (!ctx) return;
      const { w, h } = sizeRef.current; if (!w || !h) return;

      const cx = w / 2, cy = h / 2;
      const maxR = Math.min(w, h) * 0.44;
      const rfR = (rfRadiusRef.current / 100) * maxR;
      const bAngle = (beamAngleRef.current * Math.PI) / 180;
      const bWidth = (beamWidthRef.current * Math.PI) / 180;
      const pulse = 0.5 + 0.5 * Math.sin(tick * 1.5);

      // ── Background ────────────────────────────────────────────────────────
      ctx.fillStyle = "#030a14"; ctx.fillRect(0, 0, w, h);

      // 3D perspective effect
      if (mode3DRef.current) {
        const ellipseRy = rfR * 0.35;
        const grad3d = ctx.createRadialGradient(cx, cy + ellipseRy * 0.5, 0, cx, cy, rfR);
        grad3d.addColorStop(0, "rgba(0,213,255,0.04)");
        grad3d.addColorStop(1, "transparent");
        ctx.fillStyle = grad3d;
        ctx.beginPath();
        ctx.ellipse(cx, cy + ellipseRy, rfR, ellipseRy, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // ── Tactical sectors ──────────────────────────────────────────────────
      if (showSectorsRef.current) {
        const sectors = [
          { start: 0,           end: Math.PI / 2,     label: "NORTH-EAST", color: "#00d5ff" },
          { start: Math.PI / 2, end: Math.PI,          label: "SOUTH-EAST", color: "#00ff88" },
          { start: Math.PI,     end: 3 * Math.PI / 2,  label: "SOUTH-WEST", color: "#ff8a00" },
          { start: 3 * Math.PI / 2, end: 2 * Math.PI, label: "NORTH-WEST", color: "#a78bfa" },
        ];
        sectors.forEach(s => {
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, rfR * 0.95, s.start - Math.PI / 2, s.end - Math.PI / 2);
          ctx.closePath();
          ctx.fillStyle = `${s.color}06`;
          ctx.strokeStyle = `${s.color}20`;
          ctx.lineWidth = 1;
          ctx.fill(); ctx.stroke();
        });
      }

      // ── Coverage rings ────────────────────────────────────────────────────
      [0.25, 0.5, 0.75, 1.0].forEach((f, i) => {
        const r = rfR * f;
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = i === 3 ? "rgba(0,213,255,0.35)" : "rgba(0,213,255,0.12)";
        ctx.lineWidth = i === 3 ? 1.5 : 1;
        ctx.setLineDash(i === 3 ? [] : [3, 5]);
        ctx.stroke(); ctx.setLineDash([]);

        // Range label
        const km = ((f * rfRadiusRef.current) / 100 * 20).toFixed(1);
        ctx.fillStyle = "rgba(0,213,255,0.4)";
        ctx.font = "7px monospace"; ctx.textAlign = "center";
        ctx.fillText(`${km}km`, cx + 4, cy - r - 3);
      });

      // ── Coverage fill ─────────────────────────────────────────────────────
      const covGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rfR);
      covGrad.addColorStop(0, "rgba(0,213,255,0.12)");
      covGrad.addColorStop(0.6, "rgba(0,213,255,0.05)");
      covGrad.addColorStop(1, "rgba(0,213,255,0.01)");
      ctx.fillStyle = covGrad;
      ctx.beginPath(); ctx.arc(cx, cy, rfR, 0, Math.PI * 2); ctx.fill();

      // ── Dead zones ────────────────────────────────────────────────────────
      if (showDeadRef.current) {
        const deadZones = [
          { angle: Math.PI * 0.3, size: 0.15 },
          { angle: Math.PI * 1.1, size: 0.12 },
          { angle: Math.PI * 1.7, size: 0.18 },
        ];
        deadZones.forEach(dz => {
          const dzx = cx + rfR * 0.6 * Math.cos(dz.angle);
          const dzy = cy + rfR * 0.6 * Math.sin(dz.angle);
          const dzr = rfR * dz.size;
          const dzGrad = ctx.createRadialGradient(dzx, dzy, 0, dzx, dzy, dzr);
          dzGrad.addColorStop(0, "rgba(255,59,59,0.15)");
          dzGrad.addColorStop(1, "transparent");
          ctx.fillStyle = dzGrad;
          ctx.beginPath(); ctx.arc(dzx, dzy, dzr, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = "rgba(255,59,59,0.3)"; ctx.lineWidth = 1;
          ctx.setLineDash([2, 3]);
          ctx.beginPath(); ctx.arc(dzx, dzy, dzr, 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = "rgba(255,59,59,0.6)"; ctx.font = "7px monospace"; ctx.textAlign = "center";
          ctx.fillText("DEAD", dzx, dzy + 3);
        });
      }

      // ── Directional beam ──────────────────────────────────────────────────
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(bAngle - Math.PI / 2);
      const beamGrad = ctx.createLinearGradient(0, 0, 0, -rfR * 1.1);
      beamGrad.addColorStop(0, "rgba(0,213,255,0.45)");
      beamGrad.addColorStop(0.5, "rgba(0,213,255,0.15)");
      beamGrad.addColorStop(1, "rgba(0,213,255,0)");
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, rfR * 1.1, -bWidth / 2, bWidth / 2);
      ctx.closePath(); ctx.fill();

      // Beam edges
      ctx.strokeStyle = "rgba(0,213,255,0.6)"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.lineTo(rfR * 1.1 * Math.sin(-bWidth / 2), -rfR * 1.1 * Math.cos(-bWidth / 2)); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.lineTo(rfR * 1.1 * Math.sin(bWidth / 2), -rfR * 1.1 * Math.cos(bWidth / 2)); ctx.stroke();

      // Animated beam sweep
      const sweepOff = (tick * 0.3) % (bWidth * 0.8) - bWidth * 0.4;
      ctx.strokeStyle = `rgba(0,213,255,${0.3 + pulse * 0.3})`; ctx.lineWidth = 2;
      ctx.shadowBlur = 8; ctx.shadowColor = "#00d5ff";
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.lineTo(rfR * 1.05 * Math.sin(sweepOff), -rfR * 1.05 * Math.cos(sweepOff)); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.restore();

      // ── Crosshair ─────────────────────────────────────────────────────────
      ctx.strokeStyle = "rgba(0,213,255,0.15)"; ctx.lineWidth = 1; ctx.setLineDash([3, 6]);
      ctx.beginPath(); ctx.moveTo(cx - maxR, cy); ctx.lineTo(cx + maxR, cy); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx, cy - maxR); ctx.lineTo(cx, cy + maxR); ctx.stroke();
      ctx.setLineDash([]);

      // ── Center jammer ─────────────────────────────────────────────────────
      ctx.beginPath(); ctx.arc(cx, cy, 6 + pulse * 2, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(0,213,255,${0.3 + pulse * 0.2})`; ctx.lineWidth = 1; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.fillStyle = "#00d5ff"; ctx.shadowBlur = 12; ctx.shadowColor = "#00d5ff"; ctx.fill(); ctx.shadowBlur = 0;

      // Diamond
      ctx.beginPath();
      ctx.moveTo(cx, cy - 10); ctx.lineTo(cx + 7, cy);
      ctx.lineTo(cx, cy + 10); ctx.lineTo(cx - 7, cy);
      ctx.closePath();
      ctx.strokeStyle = "#00d5ff"; ctx.lineWidth = 1.5; ctx.stroke();

      // ── N/S/E/W labels ────────────────────────────────────────────────────
      ctx.fillStyle = "rgba(0,213,255,0.5)"; ctx.font = "8px monospace"; ctx.textAlign = "center";
      ctx.fillText("N", cx, cy - maxR + 10);
      ctx.fillText("S", cx, cy + maxR - 3);
      ctx.fillText("E", cx + maxR - 5, cy + 4);
      ctx.fillText("W", cx - maxR + 5, cy + 4);

      // ── Border ────────────────────────────────────────────────────────────
      ctx.strokeStyle = "rgba(0,213,255,0.15)"; ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [t]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0, height: "100%" }}>
      {/* Controls */}
      <div style={{
        padding: "6px 10px", borderBottom: `1px solid ${t.border}`,
        display: "flex", gap: 6, alignItems: "center", flexShrink: 0, flexWrap: "wrap",
      }}>
        <span style={{ fontSize: 9, color: t.accent, fontWeight: 800, letterSpacing: "1px" }}>📡 COVERAGE VISUALIZATION</span>
        <div style={{ width: 1, height: 14, background: t.border }} />
        {[
          { label: "SECTORS",   val: showSectors,  set: setShowSectors  },
          { label: "DEAD ZONES", val: showDeadZones, set: setShowDeadZones },
          { label: "3D VIEW",   val: mode3D,        set: setMode3D       },
        ].map(({ label, val, set }) => (
          <button key={label} onClick={() => set(v => !v)} style={{
            padding: "3px 8px", borderRadius: 4, fontSize: 8, fontWeight: 700,
            border: `1px solid ${val ? t.accent + "60" : t.darkBorder}`,
            background: val ? `${t.accent}15` : "transparent",
            color: val ? t.accent : t.muted, cursor: "pointer",
          }}>{label}</button>
        ))}
      </div>

      {/* Canvas */}
      <div ref={wrapRef} style={{ flex: 1, position: "relative", overflow: "hidden" }}>
        <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
      </div>

      {/* Sliders */}
      <div style={{
        padding: "8px 12px", borderTop: `1px solid ${t.border}`,
        display: "flex", flexDirection: "column", gap: 6, flexShrink: 0,
        background: "rgba(3,10,20,0.9)",
      }}>
        {[
          { label: "RF RADIUS", value: rfRadius, set: setRfRadius, color: t.accent, unit: "%" },
          { label: "BEAM ANGLE", value: beamAngle, set: setBeamAngle, color: "#a78bfa", unit: "°", max: 360 },
          { label: "BEAM WIDTH", value: beamWidth, set: setBeamWidth, color: t.orange, unit: "°", max: 90 },
        ].map(({ label, value, set, color, unit, max = 100 }) => (
          <div key={label} style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 7, color: t.muted, minWidth: 70 }}>{label}</span>
            <input type="range" min={0} max={max} value={value}
              onChange={e => set(Number(e.target.value))}
              style={{ flex: 1, accentColor: color, cursor: "pointer", height: 3 }}
            />
            <span style={{ fontSize: 9, color, fontFamily: "monospace", minWidth: 36, textAlign: "right" }}>{value}{unit}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

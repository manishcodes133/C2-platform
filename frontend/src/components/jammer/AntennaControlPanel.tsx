/**
 * AntennaControlPanel.tsx
 * Advanced Antenna Controller — azimuth, elevation, polarization,
 * beam width, gain control, tracking mode, direction lock.
 * Animated antenna movement visualization.
 */
import React, { useState, useEffect, useRef, useCallback } from "react";
import { useJammerTheme } from "../../context/JammerThemeContext";

interface AntennaState {
  azimuth: number;
  elevation: number;
  polarization: "LINEAR" | "CIRCULAR" | "ELLIPTICAL";
  beamWidth: number;
  gain: number;
  trackingMode: "MANUAL" | "AUTO" | "LOCKED";
  directionLock: boolean;
}

// ── Azimuth Compass ───────────────────────────────────────────────────────────
function AzimuthCompass({ azimuth, beamWidth, color }: { azimuth: number; beamWidth: number; color: string }) {
  const { t } = useJammerTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef    = useRef<number>(0);
  const azRef     = useRef(azimuth);
  const bwRef     = useRef(beamWidth);
  const tickRef   = useRef(0);

  useEffect(() => { azRef.current = azimuth; }, [azimuth]);
  useEffect(() => { bwRef.current = beamWidth; }, [beamWidth]);

  useEffect(() => {
    const loop = () => {
      rafRef.current = requestAnimationFrame(loop);
      tickRef.current += 0.02;
      const tick = tickRef.current;
      const c = canvasRef.current; if (!c) return;
      const ctx = c.getContext("2d"); if (!ctx) return;
      const W = c.width, H = c.height, cx = W / 2, cy = H / 2;
      const r = Math.min(W, H) * 0.42;
      const az = (azRef.current * Math.PI) / 180;
      const bw = (bwRef.current * Math.PI) / 180;
      const pulse = 0.5 + 0.5 * Math.sin(tick * 2);

      // BG
      const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      bg.addColorStop(0, "rgba(0,30,50,0.95)");
      bg.addColorStop(1, "rgba(2,8,18,0.98)");
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

      // Rings
      [0.3, 0.6, 0.85, 1.0].forEach((f, i) => {
        ctx.beginPath(); ctx.arc(cx, cy, r * f, 0, Math.PI * 2);
        ctx.strokeStyle = i === 3 ? "rgba(0,213,255,0.3)" : "rgba(0,213,255,0.1)";
        ctx.lineWidth = i === 3 ? 1.5 : 1; ctx.stroke();
      });

      // Degree marks
      for (let deg = 0; deg < 360; deg += 10) {
        const rad = (deg - 90) * Math.PI / 180;
        const inner = deg % 30 === 0 ? r * 0.88 : r * 0.93;
        ctx.beginPath();
        ctx.moveTo(cx + inner * Math.cos(rad), cy + inner * Math.sin(rad));
        ctx.lineTo(cx + r * Math.cos(rad), cy + r * Math.sin(rad));
        ctx.strokeStyle = deg % 30 === 0 ? "rgba(0,213,255,0.4)" : "rgba(0,213,255,0.15)";
        ctx.lineWidth = deg % 30 === 0 ? 1.5 : 0.5; ctx.stroke();
        if (deg % 30 === 0) {
          ctx.fillStyle = "rgba(0,213,255,0.6)"; ctx.font = "7px monospace"; ctx.textAlign = "center";
          ctx.fillText(`${deg}`, cx + r * 0.78 * Math.cos(rad), cy + r * 0.78 * Math.sin(rad) + 3);
        }
      }

      // N/S/E/W
      [["N", 0], ["E", 90], ["S", 180], ["W", 270]].forEach(([l, d]) => {
        const rad = ((d as number) - 90) * Math.PI / 180;
        ctx.fillStyle = l === "N" ? "#ff3b3b" : "rgba(0,213,255,0.8)";
        ctx.font = "bold 9px monospace"; ctx.textAlign = "center";
        ctx.fillText(l as string, cx + r * 0.65 * Math.cos(rad), cy + r * 0.65 * Math.sin(rad) + 3);
      });

      // Beam cone
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(az - Math.PI / 2);
      const beamGrad = ctx.createLinearGradient(0, 0, 0, -r);
      beamGrad.addColorStop(0, `${color}50`);
      beamGrad.addColorStop(1, `${color}08`);
      ctx.fillStyle = beamGrad;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.arc(0, 0, r * 0.95, -bw / 2, bw / 2);
      ctx.closePath(); ctx.fill();

      // Beam edges
      ctx.strokeStyle = `${color}80`; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.lineTo(r * 0.95 * Math.sin(-bw / 2), -r * 0.95 * Math.cos(-bw / 2)); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.lineTo(r * 0.95 * Math.sin(bw / 2), -r * 0.95 * Math.cos(bw / 2)); ctx.stroke();

      // Animated sweep within beam
      const sweepOff = (tick * 0.5) % bw - bw / 2;
      ctx.strokeStyle = `${color}${Math.round((0.4 + pulse * 0.3) * 255).toString(16).padStart(2, "0")}`;
      ctx.lineWidth = 2; ctx.shadowBlur = 8; ctx.shadowColor = color;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.lineTo(r * 0.9 * Math.sin(sweepOff), -r * 0.9 * Math.cos(sweepOff)); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.restore();

      // Center
      ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.fillStyle = color; ctx.shadowBlur = 10; ctx.shadowColor = color; ctx.fill(); ctx.shadowBlur = 0;

      // Azimuth readout
      ctx.fillStyle = color; ctx.font = "bold 11px monospace"; ctx.textAlign = "center";
      ctx.fillText(`${azRef.current.toFixed(0)}°`, cx, cy + r * 0.5);

      ctx.strokeStyle = "rgba(0,213,255,0.15)"; ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, W - 1, H - 1);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [t, color]);

  return (
    <canvas ref={canvasRef} width={200} height={200}
      style={{ width: "100%", height: 200, borderRadius: 8, display: "block" }}
    />
  );
}

// ── Elevation Arc ─────────────────────────────────────────────────────────────
function ElevationArc({ elevation, color }: { elevation: number; color: string }) {
  const { t } = useJammerTheme();
  const W = 200, H = 80, cx = W / 2, cy = H - 10, r = 60;
  const elRad = (elevation * Math.PI) / 180;
  const nx = cx + r * Math.cos(Math.PI - elRad);
  const ny = cy - r * Math.sin(elRad);

  return (
    <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} style={{ display: "block" }}>
      {/* Arc background */}
      <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
        fill="none" stroke="rgba(0,213,255,0.1)" strokeWidth="1" />
      {/* Degree marks */}
      {[-90, -60, -30, 0, 30, 60, 90].map(d => {
        const rad = (d * Math.PI) / 180;
        const x1 = cx + (r - 4) * Math.cos(Math.PI - rad);
        const y1 = cy - (r - 4) * Math.sin(rad);
        const x2 = cx + (r + 4) * Math.cos(Math.PI - rad);
        const y2 = cy - (r + 4) * Math.sin(rad);
        return (
          <g key={d}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="rgba(0,213,255,0.3)" strokeWidth="1" />
            <text x={cx + (r + 14) * Math.cos(Math.PI - rad)} y={cy - (r + 14) * Math.sin(rad) + 3}
              fill="rgba(0,213,255,0.5)" fontSize="6" textAnchor="middle" fontFamily="monospace">{d}°</text>
          </g>
        );
      })}
      {/* Active arc */}
      <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${nx} ${ny}`}
        fill="none" stroke={`${color}60`} strokeWidth="2" />
      {/* Needle */}
      <line x1={cx} y1={cy} x2={nx} y2={ny} stroke={color} strokeWidth="2"
        style={{ filter: `drop-shadow(0 0 4px ${color})` }} />
      {/* Center */}
      <circle cx={cx} cy={cy} r="4" fill={color} />
      {/* Tip */}
      <circle cx={nx} cy={ny} r="3" fill={color} style={{ filter: `drop-shadow(0 0 6px ${color})` }} />
      {/* Label */}
      <text x={cx} y={cy - r - 8} fill={color} fontSize="10" textAnchor="middle" fontFamily="monospace" fontWeight="bold">
        {elevation}°
      </text>
    </svg>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function AntennaControlPanel() {
  const { t } = useJammerTheme();
  const [ant, setAnt] = useState<AntennaState>({
    azimuth: 180, elevation: 45,
    polarization: "LINEAR", beamWidth: 30, gain: 75,
    trackingMode: "MANUAL", directionLock: false,
  });
  const [cmdLog, setCmdLog] = useState<string[]>([
    "ANTENNA SYSTEM ONLINE",
    "CALIBRATION COMPLETE",
    "AZIMUTH: 180° | ELEVATION: 45°",
  ]);

  const log = useCallback((msg: string) => {
    setCmdLog(prev => [msg, ...prev].slice(0, 20));
  }, []);

  const update = useCallback((key: keyof AntennaState, value: any) => {
    setAnt(prev => ({ ...prev, [key]: value }));
    log(`${key.toUpperCase()}: ${value}`);
  }, [log]);

  const beamColor = ant.trackingMode === "LOCKED" ? t.red : ant.trackingMode === "AUTO" ? t.green : "#a78bfa";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0, height: "100%" }}>
      {/* Header */}
      <div style={{
        padding: "8px 12px", borderBottom: `1px solid ${t.border}`,
        display: "flex", alignItems: "center", gap: 8, flexShrink: 0,
        background: `${beamColor}06`,
      }}>
        <span style={{ fontSize: 10, color: beamColor, fontWeight: 800, letterSpacing: "2px" }}>↑ ANTENNA CONTROL SYSTEM</span>
        <div style={{ flex: 1 }} />
        <span style={{
          fontSize: 8, fontWeight: 700, padding: "2px 8px", borderRadius: 3,
          color: beamColor, background: `${beamColor}15`, border: `1px solid ${beamColor}30`,
        }}>{ant.trackingMode}</span>
        {ant.directionLock && (
          <span style={{ fontSize: 8, color: t.red, fontWeight: 700 }}>🔒 LOCKED</span>
        )}
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "8px 10px", display: "flex", flexDirection: "column", gap: 8 }}>

        {/* Visualizations */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <div style={{
            padding: "8px", borderRadius: 8,
            background: t.panel, border: `1px solid ${t.border}`,
          }}>
            <div style={{ fontSize: 8, color: beamColor, letterSpacing: "1px", fontWeight: 800, marginBottom: 4 }}>AZIMUTH VIEW</div>
            <AzimuthCompass azimuth={ant.azimuth} beamWidth={ant.beamWidth} color={beamColor} />
          </div>
          <div style={{
            padding: "8px", borderRadius: 8,
            background: t.panel, border: `1px solid ${t.border}`,
          }}>
            <div style={{ fontSize: 8, color: beamColor, letterSpacing: "1px", fontWeight: 800, marginBottom: 4 }}>ELEVATION VIEW</div>
            <ElevationArc elevation={ant.elevation} color={beamColor} />
          </div>
        </div>

        {/* Controls */}
        <div style={{
          padding: "10px 12px", borderRadius: 8,
          background: t.panel, border: `1px solid ${t.border}`,
          display: "flex", flexDirection: "column", gap: 8,
        }}>
          {/* Sliders */}
          {[
            { label: "AZIMUTH",    key: "azimuth",   value: ant.azimuth,   min: 0,   max: 360, unit: "°",  color: beamColor },
            { label: "ELEVATION",  key: "elevation",  value: ant.elevation, min: -90, max: 90,  unit: "°",  color: t.orange  },
            { label: "BEAM WIDTH", key: "beamWidth",  value: ant.beamWidth, min: 5,   max: 90,  unit: "°",  color: "#a78bfa" },
            { label: "GAIN",       key: "gain",       value: ant.gain,      min: 0,   max: 100, unit: "%",  color: t.green   },
          ].map(({ label, key, value, min, max, unit, color }) => (
            <div key={key}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3 }}>
                <span style={{ fontSize: 8, color: t.muted, letterSpacing: "0.5px" }}>{label}</span>
                <span style={{ fontSize: 10, color, fontFamily: "monospace", fontWeight: 700 }}>{value}{unit}</span>
              </div>
              <input
                type="range" min={min} max={max} value={value}
                onChange={e => update(key as keyof AntennaState, Number(e.target.value))}
                disabled={ant.directionLock}
                style={{ width: "100%", accentColor: color, cursor: ant.directionLock ? "not-allowed" : "pointer", height: 4 }}
              />
            </div>
          ))}

          {/* Polarization */}
          <div>
            <div style={{ fontSize: 8, color: t.muted, marginBottom: 5 }}>POLARIZATION</div>
            <div style={{ display: "flex", gap: 5 }}>
              {(["LINEAR", "CIRCULAR", "ELLIPTICAL"] as const).map(p => (
                <button key={p} onClick={() => update("polarization", p)} style={{
                  flex: 1, padding: "5px 0", borderRadius: 5, fontSize: 8, fontWeight: 700,
                  border: `1px solid ${ant.polarization === p ? "#a78bfa60" : t.darkBorder}`,
                  background: ant.polarization === p ? "#a78bfa20" : "transparent",
                  color: ant.polarization === p ? "#a78bfa" : t.muted, cursor: "pointer",
                }}>{p.slice(0, 4)}</button>
              ))}
            </div>
          </div>

          {/* Tracking mode + direction lock */}
          <div style={{ display: "flex", gap: 6 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 8, color: t.muted, marginBottom: 5 }}>TRACKING MODE</div>
              <div style={{ display: "flex", gap: 4 }}>
                {(["MANUAL", "AUTO", "LOCKED"] as const).map(m => {
                  const mc = m === "LOCKED" ? t.red : m === "AUTO" ? t.green : "#a78bfa";
                  return (
                    <button key={m} onClick={() => update("trackingMode", m)} style={{
                      flex: 1, padding: "5px 0", borderRadius: 5, fontSize: 8, fontWeight: 700,
                      border: `1px solid ${ant.trackingMode === m ? mc + "60" : t.darkBorder}`,
                      background: ant.trackingMode === m ? `${mc}20` : "transparent",
                      color: ant.trackingMode === m ? mc : t.muted, cursor: "pointer",
                    }}>{m}</button>
                  );
                })}
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ fontSize: 8, color: t.muted }}>DIR LOCK</div>
              <button onClick={() => update("directionLock", !ant.directionLock)} style={{
                width: 36, height: 18, borderRadius: 9, cursor: "pointer",
                border: `1px solid ${ant.directionLock ? t.red + "60" : t.muted + "30"}`,
                background: ant.directionLock ? `${t.red}25` : "transparent",
                position: "relative",
              }}>
                <span style={{
                  position: "absolute", top: 3, left: ant.directionLock ? 19 : 3,
                  width: 10, height: 10, borderRadius: "50%",
                  background: ant.directionLock ? t.red : t.muted,
                  transition: "left 0.2s",
                }} />
              </button>
            </div>
          </div>
        </div>

        {/* Command log */}
        <div style={{
          padding: "8px 10px", borderRadius: 8,
          background: t.panel, border: `1px solid ${t.border}`,
        }}>
          <div style={{ fontSize: 8, color: t.accent, letterSpacing: "1px", fontWeight: 800, marginBottom: 5 }}>ANTENNA LOG</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 2, maxHeight: 80, overflowY: "auto" }}>
            {cmdLog.map((msg, i) => (
              <div key={i} style={{ fontSize: 8, color: i === 0 ? t.text : t.muted, fontFamily: "monospace" }}>
                <span style={{ color: t.accent }}>▸</span> {msg}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

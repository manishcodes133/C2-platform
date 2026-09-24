/**
 * ThreatDetectionSection.tsx
 * Military threat detection — radar, tracking table, heatmap, prediction.
 */
import React, { useRef, useEffect, useState } from "react";
import { useJammerTheme } from "../../../context/JammerThemeContext";
import type { JammerTelemetry, ThreatBlip } from "../../../hooks/jammer/useJammerWebSocket";

interface TrackedThreat extends ThreatBlip {
  type: string; speed: number; heading: number; distance: number; locked: boolean;
}


function genThreats(tick: number): TrackedThreat[] {
  return [
    {
      id: "TGT-001",
      angle: (tick * 12 + 30) % 360,
      distance: 0.45,
      threat_level: "CRITICAL",
      type: "FPV DRONE",
      speed: 85,
      heading: 220,
      locked: true,
    },
    {
      id: "TGT-002",
      angle: (tick * 8 + 120) % 360,
      distance: 0.65,
      threat_level: "HIGH",
      type: "QUAD DRONE",
      speed: 42,
      heading: 135,
      locked: false,
    },
    {
      id: "TGT-003",
      angle: (tick * 5 + 200) % 360,
      distance: 0.78,
      threat_level: "MEDIUM",
      type: "FIXED WING",
      speed: 120,
      heading: 310,
      locked: false,
    },
    {
      id: "TGT-004",
      angle: (tick * 3 + 280) % 360,
      distance: 0.88,
      threat_level: "LOW",
      type: "RF EMITTER",
      speed: 0,
      heading: 0,
      locked: false,
    },
  ];
}


function Panel({ children, title, accent, style }: {
  children: React.ReactNode; title: string; accent?: string; style?: React.CSSProperties;
}) {
  const { t } = useJammerTheme();
  const a = accent ?? t.accent;
  return (
    <div style={{ background: t.panel, border: `1px solid ${t.border}`, borderRadius: 10, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 8, boxShadow: t.cardShadow, ...style }}>
      <div style={{ fontSize: 9, color: a, letterSpacing: "2px", textTransform: "uppercase", fontWeight: 800 }}>{title}</div>
      <div style={{ height: 1, background: `linear-gradient(90deg,transparent,${a}40,transparent)` }} />
      {children}
    </div>
  );
}

// ── Tactical Radar ────────────────────────────────────────────────────────────
function TacticalRadar({ threats }: { threats: TrackedThreat[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef    = useRef<number>(0);
  const elRef     = useRef(0);
  const { t }     = useJammerTheme();
  const tRef      = useRef(threats);
  useEffect(() => { tRef.current = threats; }, [threats]);

  useEffect(() => {
    const c = canvasRef.current; if (!c) return;
    const ctx = c.getContext("2d"); if (!ctx) return;
    const draw = () => {
      rafRef.current = requestAnimationFrame(draw);
      elRef.current += 0.016;
      const el = elRef.current;
      const W = c.width, H = c.height, cx = W / 2, cy = H / 2, r = Math.min(W, H) * 0.44;

      // BG
      const bg = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
      bg.addColorStop(0, t.radarBg0); bg.addColorStop(0.65, t.radarBg65); bg.addColorStop(1, t.radarBg100);
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

      // Rings
      [0.25, 0.5, 0.75, 1].forEach((f, i) => {
        ctx.beginPath(); ctx.arc(cx, cy, r * f, 0, Math.PI * 2);
        ctx.strokeStyle = i === 3 ? t.radarRingStrong : t.radarRing;
        ctx.lineWidth = i === 3 ? 1.5 : 1; ctx.stroke();
      });

      // Crosshair
      ctx.strokeStyle = t.radarCrosshair; ctx.lineWidth = 1; ctx.setLineDash([3, 6]);
      ctx.beginPath(); ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r); ctx.stroke();
      ctx.setLineDash([]);

      // Sweep
      const sweep = (el * 0.785) % (Math.PI * 2);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(sweep);
      for (let i = 0; i < 12; i++) {
        const alpha = (1 - i / 12) * 0.07;
        ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.arc(0, 0, r, -(0.75 * i / 12), -(0.75 * (i + 1) / 12));
        ctx.closePath(); ctx.fillStyle = `rgba(${t.radarSweepRgb}, ${alpha})`; ctx.fill();
      }
      ctx.restore();
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(sweep);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r, 0);
      ctx.strokeStyle = t.radarSweep; ctx.lineWidth = 2;
      ctx.shadowBlur = 10; ctx.shadowColor = t.radarSweepShadow; ctx.stroke();
      ctx.shadowBlur = 0; ctx.restore();

      // Center
      ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2);
      ctx.fillStyle = t.radarCenter; ctx.shadowBlur = 8; ctx.shadowColor = t.radarCenterShadow;
      ctx.fill(); ctx.shadowBlur = 0;

      // Range labels
      ctx.fillStyle = t.radarLabel; ctx.font = "8px monospace"; ctx.textAlign = "center";
      ["5km","10km","15km","20km"].forEach((l, i) => ctx.fillText(l, cx + 4, cy - r * (i + 1) * 0.25 - 3));

      // Threats
      const COLS: Record<string, string> = { LOW: t.green, MEDIUM: t.orange, HIGH: t.red, CRITICAL: "#ff00ff" };
      tRef.current.forEach(th => {
        const ang = (th.angle * Math.PI) / 180;
        const dist = th.distance * r;
        const bx = cx + Math.cos(ang) * dist, by = cy + Math.sin(ang) * dist;
        const col = COLS[th.threat_level] ?? t.orange;
        const pulse = 0.5 + 0.5 * Math.sin(el * 4 + th.angle);

        // Pulse ring
        ctx.beginPath(); ctx.arc(bx, by, 8 + pulse * 4, 0, Math.PI * 2);
        ctx.strokeStyle = `${col}80`; ctx.lineWidth = 1.5; ctx.stroke();

        // Blip
        ctx.beginPath(); ctx.arc(bx, by, th.locked ? 6 : 4, 0, Math.PI * 2);
        ctx.fillStyle = col; ctx.shadowBlur = 14; ctx.shadowColor = col; ctx.fill(); ctx.shadowBlur = 0;

        // Lock reticle
        if (th.locked) {
          const s = 12;
          ctx.strokeStyle = col; ctx.lineWidth = 1.5;
          [[-1,-1],[1,-1],[1,1],[-1,1]].forEach(([dx, dy]) => {
            ctx.beginPath();
            ctx.moveTo(bx + dx * s, by + dy * s);
            ctx.lineTo(bx + dx * s, by + dy * (s - 5));
            ctx.moveTo(bx + dx * s, by + dy * s);
            ctx.lineTo(bx + (dx * (s - 5)), by + dy * s);
            ctx.stroke();
          });
        }

        // Label
        ctx.fillStyle = col; ctx.font = "7px monospace"; ctx.textAlign = "left";
        ctx.fillText(th.id, bx + 8, by - 4);
      });

      ctx.strokeStyle = t.radarBorder; ctx.lineWidth = 1; ctx.strokeRect(0, 0, W, H);
    };
    rafRef.current = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafRef.current);
  }, [t]);

  return (
    <canvas ref={canvasRef} width={280} height={280}
      style={{ width: "100%", height: 280, borderRadius: 8, display: "block", border: `1px solid ${t.radarBorder}` }}
    />
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function ThreatDetectionSection({ telemetry }: { telemetry: JammerTelemetry | null }) {
  const { t } = useJammerTheme();
  const tickRef = useRef(0);
  const [threats, setThreats] = useState<TrackedThreat[]>(() => genThreats(0));
  const [locked,  setLocked]  = useState<string | null>("TGT-001");

  useEffect(() => {
    const id = setInterval(() => {
      tickRef.current += 0.1;
      const live = telemetry?.threats;
      if (live && live.length > 0) {
        setThreats(live.map((th, i) => ({
          ...th, type: "DRONE", speed: 60 + i * 15, heading: (th.angle + 90) % 360,
          distance: th.distance * 20, locked: th.id === locked,
        })));
      } else {
        setThreats(genThreats(tickRef.current).map(th => ({ ...th, locked: th.id === locked })));
      }
    }, 200);
    return () => clearInterval(id);
  }, [telemetry, locked]);

 const THREAT_C: Record<string, string> = {
  LOW: t.green,
  MEDIUM: t.orange,
  HIGH: t.red,
  CRITICAL: "#ff00ff",
};

const critCount = threats.filter(
  (th) => th.threat_level === "CRITICAL"
).length;

const highCount = threats.filter(
  (th) => th.threat_level === "HIGH"
).length;



type TrackedThreat = {
  id: string;
  angle: number;
  distance: number;
  threat_level: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  type: string;
  speed: number;
  heading: number;
  locked: boolean;
};

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, height: "100%", overflowY: "auto" }}>
      <style>{`@keyframes td-blink{0%,100%{opacity:1}50%{opacity:0.2}}`}</style>

      {/* Alert banner */}
      {critCount > 0 && (
        <div style={{
          padding: "8px 14px", borderRadius: 8, display: "flex", alignItems: "center", gap: 10,
          background: "#ff00ff15", border: "1px solid #ff00ff50",
          animation: "td-blink 0.8s infinite",
        }}>
          <span style={{ fontSize: 14 }}>⚠</span>
          <span style={{ fontSize: 10, color: "#ff00ff", fontWeight: 700, letterSpacing: "1px" }}>
            {critCount} CRITICAL THREAT{critCount > 1 ? "S" : ""} DETECTED — IMMEDIATE ACTION REQUIRED
          </span>
        </div>
      )}

      {/* Main grid */}
      <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: 8 }}>

        {/* Radar */}
        <Panel title="Tactical Radar" accent={t.accent} style={{ width: 300 }}>
          <TacticalRadar threats={threats} />
          <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
            {[["CRIT","#ff00ff",critCount],["HIGH",t.red,highCount],["MED",t.orange,threats.filter(th=>th.threat_level==="MEDIUM").length],["LOW",t.green,threats.filter(th=>th.threat_level==="LOW").length]].map(([l,c,n]) => (
              <div key={l as string} style={{ textAlign: "center" }}>
                <div style={{ fontSize: 14, fontWeight: 800, color: c as string }}>{n as number}</div>
                <div style={{ fontSize: 7, color: t.muted }}>{l}</div>
              </div>
            ))}
          </div>
        </Panel>

        {/* Right column */}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>

          {/* Threat table */}
          <Panel title="Active Threat Tracks" accent={t.red}>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 9 }}>
                <thead>
                  <tr>
                    {["ID","TYPE","THREAT","BEARING","DIST","SPEED","HDG","STATUS","ACTION"].map(h => (
                      <th key={h} style={{ padding: "4px 8px", textAlign: "left", color: t.muted, fontWeight: 700, letterSpacing: "0.5px", borderBottom: `1px solid ${t.border}`, whiteSpace: "nowrap" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {threats.map((th, i) => {
                    const col = THREAT_C[th.threat_level] ?? t.orange;
                    return (
                      <tr key={th.id} style={{ background: th.locked ? `${col}08` : i % 2 === 0 ? `${t.accent}04` : "transparent" }}>
                        <td style={{ padding: "5px 8px", color: col, fontFamily: "monospace", fontWeight: 700 }}>{th.id}</td>
                        <td style={{ padding: "5px 8px", color: t.text }}>{th.type}</td>
                        <td style={{ padding: "5px 8px" }}>
                          <span style={{ fontSize: 8, fontWeight: 700, padding: "2px 5px", borderRadius: 3, color: col, background: `${col}18`, border: `1px solid ${col}40` }}>{th.threat_level}</span>
                        </td>
                        <td style={{ padding: "5px 8px", color: t.muted, fontFamily: "monospace" }}>{th.angle.toFixed(0)}°</td>
                        <td style={{ padding: "5px 8px", color: t.muted, fontFamily: "monospace" }}>{(th.distance).toFixed(1)} km</td>
                        <td style={{ padding: "5px 8px", color: t.orange, fontFamily: "monospace" }}>{th.speed} km/h</td>
                        <td style={{ padding: "5px 8px", color: t.muted, fontFamily: "monospace" }}>{th.heading}°</td>
                        <td style={{ padding: "5px 8px" }}>
                          <span style={{ fontSize: 8, color: th.locked ? col : t.muted, fontWeight: 700 }}>{th.locked ? "🔒 LOCKED" : "TRACKING"}</span>
                        </td>
                        <td style={{ padding: "5px 8px" }}>
                          <button onClick={() => setLocked(th.id === locked ? null : th.id)} style={{
                            padding: "2px 8px", borderRadius: 4, fontSize: 8, fontWeight: 700,
                            border: `1px solid ${th.locked ? col + "60" : t.accent + "40"}`,
                            background: th.locked ? `${col}20` : `${t.accent}10`,
                            color: th.locked ? col : t.accent, cursor: "pointer",
                          }}>{th.locked ? "UNLOCK" : "LOCK"}</button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>

          {/* Threat metrics */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
            {[
              { label: "ACTIVE TRACKS", value: threats.length, color: t.accent, unit: "" },
              { label: "LOCKED",        value: threats.filter(th => th.locked).length, color: t.red, unit: "" },
              { label: "AVG DISTANCE",  value: (threats.reduce((s, th) => s + th.distance, 0) / Math.max(1, threats.length)).toFixed(1), color: t.orange, unit: "km" },
              { label: "MAX SPEED",     value: Math.max(...threats.map(th => th.speed)), color: t.green, unit: "km/h" },
            ].map(({ label, value, color, unit }) => (
              <div key={label} style={{
                background: t.panel, border: `1px solid ${color}30`,
                borderRadius: 8, padding: "10px 12px", textAlign: "center",
                boxShadow: t.cardShadow,
              }}>
                <div style={{ fontSize: 20, fontWeight: 900, color, lineHeight: 1, textShadow: `0 0 10px ${color}50` }}>
                  {value}<span style={{ fontSize: 9, color: t.muted, marginLeft: 2 }}>{unit}</span>
                </div>
                <div style={{ fontSize: 7, color: t.muted, letterSpacing: "1px", marginTop: 4 }}>{label}</div>
              </div>
            ))}
          </div>

          {/* Threat prediction */}
          <Panel title="Threat Prediction — ETA" accent="#a78bfa">
            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              {threats.filter(th => th.threat_level !== "LOW").map(th => {
                const col = THREAT_C[th.threat_level];
                const eta = th.speed > 0 ? ((th.distance / th.speed) * 60).toFixed(0) : "—";
                const pct = Math.max(5, Math.min(95, 100 - th.distance * 100));
                return (
                  <div key={th.id} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 9, color: col, fontFamily: "monospace", fontWeight: 700, minWidth: 60 }}>{th.id}</span>
                    <div style={{ flex: 1, height: 6, background: `${col}15`, borderRadius: 3, overflow: "hidden" }}>
                      <div style={{ height: "100%", width: `${pct}%`, background: col, borderRadius: 3, transition: "width 0.5s", boxShadow: `0 0 4px ${col}60` }} />
                    </div>
                    <span style={{ fontSize: 9, color: t.muted, fontFamily: "monospace", minWidth: 50, textAlign: "right" }}>ETA: {eta}s</span>
                    <span style={{ fontSize: 8, color: col, fontWeight: 700, minWidth: 50, textAlign: "right" }}>{th.threat_level}</span>
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

/**
 * EWAnalyticsPanel.tsx
 * Military-grade EW Analytics — threats detected/neutralized,
 * jam success rate, RF suppression, response time, efficiency score,
 * charts, trend analysis, historical statistics.
 */
import React, { useRef, useEffect, useState } from "react";
import { useJammerTheme } from "../../context/JammerThemeContext";
import type { JammerTelemetry } from "../../hooks/jammer/useJammerWebSocket";

interface AnalyticMetric {
  label: string;
  value: number | string;
  unit: string;
  color: string;
  trend: "UP" | "DOWN" | "STABLE";
  trendGood: boolean; // is UP good or bad for this metric?
}

function genMetrics(tick: number): AnalyticMetric[] {
  return [
    { label: "THREATS DETECTED",    value: 47 + Math.floor(tick * 0.02), unit: "",    color: "#ff3b3b", trend: "UP",     trendGood: false },
    { label: "THREATS NEUTRALIZED", value: 41 + Math.floor(tick * 0.018), unit: "",   color: "#00ff88", trend: "UP",     trendGood: true  },
    { label: "JAM SUCCESS RATE",    value: (87 + 3 * Math.sin(tick * 0.1)).toFixed(1), unit: "%", color: "#00d5ff", trend: "STABLE", trendGood: true  },
    { label: "RF SUPPRESSION",      value: (92 + 4 * Math.sin(tick * 0.15)).toFixed(1), unit: "%", color: "#00ff88", trend: "UP",   trendGood: true  },
    { label: "ACTIVE ENGAGEMENTS",  value: 3 + Math.floor(Math.sin(tick * 0.05) + 1), unit: "",  color: "#ff8a00", trend: "STABLE", trendGood: false },
    { label: "AVG RESPONSE TIME",   value: (1.2 + 0.3 * Math.sin(tick * 0.2)).toFixed(1), unit: "s", color: "#a78bfa", trend: "DOWN", trendGood: true },
    { label: "EW EFFICIENCY",       value: (94 + 2 * Math.sin(tick * 0.08)).toFixed(1), unit: "%", color: "#00d5ff", trend: "UP",   trendGood: true  },
    { label: "SIGINT SCORE",        value: (88 + 5 * Math.sin(tick * 0.12)).toFixed(0), unit: "/100", color: "#f59e0b", trend: "UP", trendGood: true },
    { label: "RF OCCUPANCY",        value: (67 + 8 * Math.sin(tick * 0.18)).toFixed(1), unit: "%", color: "#ff8a00", trend: "UP",   trendGood: false },
    { label: "THREAT DENSITY",      value: (2.3 + 0.5 * Math.sin(tick * 0.1)).toFixed(1), unit: "/km²", color: "#ff3b3b", trend: "STABLE", trendGood: false },
  ];
}

// ── Sparkline Canvas ──────────────────────────────────────────────────────────
function Sparkline({ data, color, height = 28 }: { data: number[]; color: string; height?: number }) {
  const { t } = useJammerTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef   = useRef<HTMLDivElement>(null);
  const sizeRef   = useRef({ w: 0, h: 0 });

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
    const c = canvasRef.current; if (!c) return;
    const ctx = c.getContext("2d"); if (!ctx) return;
    const { w, h } = sizeRef.current; if (!w || !h) return;
    if (data.length < 2) return;

    ctx.clearRect(0, 0, w, h);
    const min = Math.min(...data), max = Math.max(...data);
    const range = max - min || 1;
    const pts = data.map((v, i) => ({
      x: (i / (data.length - 1)) * w,
      y: h - ((v - min) / range) * (h - 4) - 2,
    }));

    // Fill
    const fill = ctx.createLinearGradient(0, 0, 0, h);
    fill.addColorStop(0, `${color}30`);
    fill.addColorStop(1, `${color}05`);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, h);
    pts.forEach(p => ctx.lineTo(p.x, p.y));
    ctx.lineTo(pts[pts.length - 1].x, h);
    ctx.closePath(); ctx.fill();

    // Line
    ctx.strokeStyle = color; ctx.lineWidth = 1.5;
    ctx.beginPath();
    pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
    ctx.stroke();
  }, [data, color]);

  return (
    <div ref={wrapRef} style={{ width: "100%", height }}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%" }} />
    </div>
  );
}

// ── Bar Chart ─────────────────────────────────────────────────────────────────
function BarChart({ data, labels, color }: { data: number[]; labels: string[]; color: string }) {
  const { t } = useJammerTheme();
  const max = Math.max(...data, 1);
  return (
    <div style={{ display: "flex", gap: 3, alignItems: "flex-end", height: 60 }}>
      {data.map((v, i) => (
        <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
          <div style={{
            width: "100%", height: `${(v / max) * 50}px`,
            background: `linear-gradient(180deg, ${color}, ${color}40)`,
            borderRadius: "2px 2px 0 0",
            boxShadow: `0 0 4px ${color}40`,
            transition: "height 0.5s",
            minHeight: 2,
          }} />
          <span style={{ fontSize: 6, color: t.muted, textAlign: "center" }}>{labels[i]}</span>
        </div>
      ))}
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function EWAnalyticsPanel({ telemetry }: { telemetry: JammerTelemetry | null }) {
  const { t } = useJammerTheme();
  const tickRef = useRef(0);
  const [metrics, setMetrics] = useState<AnalyticMetric[]>(() => genMetrics(0));
  const [history, setHistory] = useState<number[]>(() => Array.from({ length: 30 }, (_, i) => 80 + 10 * Math.sin(i * 0.5)));
  const [responseHistory, setResponseHistory] = useState<number[]>(() => Array.from({ length: 30 }, (_, i) => 1.2 + 0.3 * Math.sin(i * 0.4)));

  useEffect(() => {
    const id = setInterval(() => {
      tickRef.current += 0.1;
      setMetrics(genMetrics(tickRef.current));
      setHistory(prev => [...prev.slice(1), 80 + 10 * Math.sin(tickRef.current * 0.3) + Math.random() * 5]);
      setResponseHistory(prev => [...prev.slice(1), 1.2 + 0.3 * Math.sin(tickRef.current * 0.2) + Math.random() * 0.1]);
    }, 500);
    return () => clearInterval(id);
  }, []);

  const trendIcon = (m: AnalyticMetric) => {
    if (m.trend === "STABLE") return <span style={{ color: t.muted }}>→</span>;
    const up = m.trend === "UP";
    const good = up === m.trendGood;
    return <span style={{ color: good ? t.green : t.red }}>{up ? "↑" : "↓"}</span>;
  };

  // Hourly threat data
  const hourlyThreats = [3, 5, 2, 8, 12, 7, 4, 9, 11, 6, 3, 7];
  const hourLabels = ["00","02","04","06","08","10","12","14","16","18","20","22"];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0, height: "100%" }}>
      {/* Header */}
      <div style={{
        padding: "8px 12px", borderBottom: `1px solid ${t.border}`,
        display: "flex", alignItems: "center", gap: 8, flexShrink: 0,
        background: `${t.accent}06`,
      }}>
        <span style={{ fontSize: 10, color: t.accent, fontWeight: 800, letterSpacing: "2px" }}>📊 EW ANALYTICS</span>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 8, color: t.muted }}>MISSION T+{Math.floor(tickRef.current / 2).toString().padStart(4, "0")}s</span>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "8px 10px", display: "flex", flexDirection: "column", gap: 8 }}>

        {/* Metric grid */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 5 }}>
          {metrics.slice(0, 10).map(m => (
            <div key={m.label} style={{
              padding: "8px 8px", borderRadius: 7,
              background: `${m.color}08`, border: `1px solid ${m.color}25`,
              display: "flex", flexDirection: "column", gap: 3,
            }}>
              <div style={{ fontSize: 7, color: t.muted, letterSpacing: "0.5px", lineHeight: 1.2 }}>{m.label}</div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 3 }}>
                <span style={{ fontSize: 16, fontWeight: 900, color: m.color, lineHeight: 1, textShadow: `0 0 8px ${m.color}50` }}>
                  {m.value}
                </span>
                <span style={{ fontSize: 7, color: t.muted }}>{m.unit}</span>
                <span style={{ fontSize: 9, marginLeft: "auto" }}>{trendIcon(m)}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Charts row */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>

          {/* EW Efficiency trend */}
          <div style={{
            padding: "8px 10px", borderRadius: 8,
            background: t.panel, border: `1px solid ${t.border}`,
          }}>
            <div style={{ fontSize: 8, color: t.accent, letterSpacing: "1px", fontWeight: 800, marginBottom: 6 }}>EW EFFICIENCY TREND</div>
            <Sparkline data={history} color={t.accent} height={50} />
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 3 }}>
              <span style={{ fontSize: 7, color: t.muted }}>-30s</span>
              <span style={{ fontSize: 7, color: t.muted }}>NOW</span>
            </div>
          </div>

          {/* Response time trend */}
          <div style={{
            padding: "8px 10px", borderRadius: 8,
            background: t.panel, border: `1px solid ${t.border}`,
          }}>
            <div style={{ fontSize: 8, color: "#a78bfa", letterSpacing: "1px", fontWeight: 800, marginBottom: 6 }}>RESPONSE TIME TREND</div>
            <Sparkline data={responseHistory} color="#a78bfa" height={50} />
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 3 }}>
              <span style={{ fontSize: 7, color: t.muted }}>-30s</span>
              <span style={{ fontSize: 7, color: t.muted }}>NOW</span>
            </div>
          </div>
        </div>

        {/* Hourly threat chart */}
        <div style={{
          padding: "8px 10px", borderRadius: 8,
          background: t.panel, border: `1px solid ${t.border}`,
        }}>
          <div style={{ fontSize: 8, color: t.red, letterSpacing: "1px", fontWeight: 800, marginBottom: 8 }}>HOURLY THREAT ACTIVITY</div>
          <BarChart data={hourlyThreats} labels={hourLabels} color={t.red} />
        </div>

        {/* Jam success breakdown */}
        <div style={{
          padding: "8px 10px", borderRadius: 8,
          background: t.panel, border: `1px solid ${t.border}`,
        }}>
          <div style={{ fontSize: 8, color: t.green, letterSpacing: "1px", fontWeight: 800, marginBottom: 8 }}>JAM SUCCESS BY PROTOCOL</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            {[
              { label: "DJI OcuSync",  pct: 94, color: t.green  },
              { label: "ELRS 2.4GHz",  pct: 88, color: t.accent },
              { label: "MAVLink",      pct: 91, color: "#a78bfa" },
              { label: "FHSS 900MHz",  pct: 76, color: t.orange  },
              { label: "Unknown",      pct: 62, color: t.muted   },
            ].map(({ label, pct, color }) => (
              <div key={label} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 8, color: t.muted, minWidth: 90 }}>{label}</span>
                <div style={{ flex: 1, height: 6, background: `${color}15`, borderRadius: 3, overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${pct}%`, background: color, borderRadius: 3, boxShadow: `0 0 4px ${color}50` }} />
                </div>
                <span style={{ fontSize: 9, color, fontWeight: 700, fontFamily: "monospace", minWidth: 32 }}>{pct}%</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

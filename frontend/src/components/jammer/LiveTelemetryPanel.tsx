/**
 * LiveTelemetryPanel.tsx
 * Defence Telemetry Console — WebSocket status, packets/sec,
 * latency, throughput, active streams, device health,
 * RF scan rate, CPU/DSP/FPGA/Amplifier metrics.
 */
import React, { useState, useEffect, useRef } from "react";
import { useJammerTheme } from "../../context/JammerThemeContext";
import type { JammerTelemetry } from "../../hooks/jammer/useJammerWebSocket";

interface TelemetryMetric {
  id: string;
  label: string;
  value: number | string;
  unit: string;
  color: string;
  status: "GREEN" | "YELLOW" | "RED";
  min?: number;
  max?: number;
  current?: number;
}

function genMetrics(tick: number, connected: boolean): TelemetryMetric[] {
  const pps = connected ? 120 + 20 * Math.sin(tick * 0.3) + Math.random() * 10 : 0;
  const lat  = connected ? 12 + 5 * Math.sin(tick * 0.5) + Math.random() * 3 : 999;
  const tput = connected ? 2.4 + 0.5 * Math.sin(tick * 0.2) : 0;
  const cpu  = 34 + 12 * Math.sin(tick * 0.15) + Math.random() * 5;
  const dsp  = 67 + 8 * Math.sin(tick * 0.25) + Math.random() * 4;
  const fpga = 42 + 5 * Math.sin(tick * 0.1);
  const amp  = 12.1 + 0.3 * Math.sin(tick * 0.08);
  const rfScan = 1200 + 100 * Math.sin(tick * 0.3);
  const streams = connected ? 4 : 0;

  return [
    { id: "ws",      label: "WEBSOCKET",      value: connected ? "CONNECTED" : "DISCONNECTED", unit: "", color: connected ? "#00ff88" : "#ff3b3b", status: connected ? "GREEN" : "RED" },
    { id: "pps",     label: "PACKETS/SEC",    value: pps.toFixed(0),  unit: "pkt/s", color: "#00d5ff", status: pps > 100 ? "GREEN" : pps > 50 ? "YELLOW" : "RED", current: pps, min: 0, max: 200 },
    { id: "lat",     label: "LATENCY",        value: lat.toFixed(0),  unit: "ms",    color: lat < 20 ? "#00ff88" : lat < 50 ? "#ff8a00" : "#ff3b3b", status: lat < 20 ? "GREEN" : lat < 50 ? "YELLOW" : "RED", current: lat, min: 0, max: 100 },
    { id: "tput",    label: "THROUGHPUT",     value: tput.toFixed(1), unit: "MB/s",  color: "#00d5ff", status: "GREEN", current: tput, min: 0, max: 5 },
    { id: "streams", label: "ACTIVE STREAMS", value: streams,         unit: "",      color: "#a78bfa", status: streams > 0 ? "GREEN" : "RED" },
    { id: "rfscan",  label: "RF SCAN RATE",   value: rfScan.toFixed(0), unit: "MHz/s", color: "#ff8a00", status: "GREEN", current: rfScan, min: 0, max: 2000 },
    { id: "cpu",     label: "CPU USAGE",      value: cpu.toFixed(1),  unit: "%",     color: cpu > 80 ? "#ff3b3b" : cpu > 60 ? "#ff8a00" : "#00ff88", status: cpu > 80 ? "RED" : cpu > 60 ? "YELLOW" : "GREEN", current: cpu, min: 0, max: 100 },
    { id: "dsp",     label: "DSP LOAD",       value: dsp.toFixed(1),  unit: "%",     color: dsp > 85 ? "#ff3b3b" : dsp > 70 ? "#ff8a00" : "#00d5ff", status: dsp > 85 ? "RED" : dsp > 70 ? "YELLOW" : "GREEN", current: dsp, min: 0, max: 100 },
    { id: "fpga",    label: "FPGA TEMP",      value: fpga.toFixed(1), unit: "°C",    color: fpga > 70 ? "#ff3b3b" : fpga > 55 ? "#ff8a00" : "#00ff88", status: fpga > 70 ? "RED" : fpga > 55 ? "YELLOW" : "GREEN", current: fpga, min: 0, max: 100 },
    { id: "amp",     label: "AMP VOLTAGE",    value: amp.toFixed(2),  unit: "V",     color: Math.abs(amp - 12) > 0.5 ? "#ff8a00" : "#00ff88", status: Math.abs(amp - 12) > 0.5 ? "YELLOW" : "GREEN", current: amp, min: 11, max: 13 },
  ];
}

// ── Metric Card ───────────────────────────────────────────────────────────────
function MetricCard({ m }: { m: TelemetryMetric }) {
  const { t } = useJammerTheme();
  const statusDot = m.status === "GREEN" ? t.green : m.status === "YELLOW" ? t.orange : t.red;

  return (
    <div style={{
      padding: "8px 9px", borderRadius: 7,
      background: `${m.color}06`, border: `1px solid ${m.color}25`,
      display: "flex", flexDirection: "column", gap: 4,
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
        <div style={{
          width: 6, height: 6, borderRadius: "50%", background: statusDot,
          boxShadow: `0 0 5px ${statusDot}`,
          animation: m.status === "GREEN" ? "tlm-pulse 2s infinite" : m.status === "RED" ? "tlm-blink 0.8s infinite" : "none",
        }} />
        <span style={{ fontSize: 7, color: t.muted, letterSpacing: "0.5px" }}>{m.label}</span>
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 3 }}>
        <span style={{ fontSize: 14, fontWeight: 900, color: m.color, lineHeight: 1, fontFamily: "monospace" }}>
          {m.value}
        </span>
        <span style={{ fontSize: 7, color: t.muted }}>{m.unit}</span>
      </div>
      {m.current !== undefined && m.max !== undefined && (
        <div style={{ height: 3, background: `${m.color}15`, borderRadius: 2, overflow: "hidden" }}>
          <div style={{
            height: "100%",
            width: `${Math.max(0, Math.min(100, ((m.current - (m.min ?? 0)) / ((m.max - (m.min ?? 0)) || 1)) * 100))}%`,
            background: m.color, borderRadius: 2, transition: "width 0.3s",
          }} />
        </div>
      )}
    </div>
  );
}

// ── Packet Rate Sparkline ─────────────────────────────────────────────────────
function PacketSparkline({ data, color }: { data: number[]; color: string }) {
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
    const { w, h } = sizeRef.current; if (!w || !h || data.length < 2) return;

    ctx.clearRect(0, 0, w, h);
    const max = Math.max(...data, 1);
    const pts = data.map((v, i) => ({ x: (i / (data.length - 1)) * w, y: h - (v / max) * (h - 4) - 2 }));

    const fill = ctx.createLinearGradient(0, 0, 0, h);
    fill.addColorStop(0, `${color}30`); fill.addColorStop(1, `${color}05`);
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.moveTo(pts[0].x, h);
    pts.forEach(p => ctx.lineTo(p.x, p.y));
    ctx.lineTo(pts[pts.length - 1].x, h); ctx.closePath(); ctx.fill();

    ctx.strokeStyle = color; ctx.lineWidth = 1.5;
    ctx.beginPath(); pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)); ctx.stroke();
  }, [data, color]);

  return (
    <div ref={wrapRef} style={{ width: "100%", height: 40 }}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%" }} />
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function LiveTelemetryPanel({
  telemetry, connected,
}: {
  telemetry: JammerTelemetry | null;
  connected?: boolean;
}) {
  const { t } = useJammerTheme();
  const tickRef = useRef(0);
  const [metrics, setMetrics] = useState<TelemetryMetric[]>(() => genMetrics(0, connected ?? false));
  const [ppsHistory, setPpsHistory] = useState<number[]>(() => Array.from({ length: 40 }, () => 100 + Math.random() * 40));
  const [latHistory, setLatHistory] = useState<number[]>(() => Array.from({ length: 40 }, () => 12 + Math.random() * 8));

  useEffect(() => {
    const id = setInterval(() => {
      tickRef.current += 0.1;
      const m = genMetrics(tickRef.current, connected ?? false);
      setMetrics(m);
      const pps = Number(m.find(x => x.id === "pps")?.value ?? 0);
      const lat = Number(m.find(x => x.id === "lat")?.value ?? 0);
      setPpsHistory(prev => [...prev.slice(1), pps]);
      setLatHistory(prev => [...prev.slice(1), lat]);
    }, 300);
    return () => clearInterval(id);
  }, [connected]);

  const overallHealth = metrics.filter(m => m.status === "GREEN").length;
  const totalMetrics = metrics.length;
  const healthPct = Math.round((overallHealth / totalMetrics) * 100);
  const healthColor = healthPct > 80 ? t.green : healthPct > 60 ? t.orange : t.red;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0, height: "100%" }}>
      <style>{`
        @keyframes tlm-pulse { 0%,100%{opacity:0.7;transform:scale(1)} 50%{opacity:1;transform:scale(1.2)} }
        @keyframes tlm-blink { 0%,100%{opacity:1} 50%{opacity:0.2} }
      `}</style>

      {/* Header */}
      <div style={{
        padding: "8px 12px", borderBottom: `1px solid ${t.border}`,
        display: "flex", alignItems: "center", gap: 8, flexShrink: 0,
        background: `${t.green}06`,
      }}>
        <span style={{ fontSize: 10, color: t.green, fontWeight: 800, letterSpacing: "2px" }}>📡 LIVE TELEMETRY MONITOR</span>
        <div style={{ flex: 1 }} />
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ fontSize: 8, color: t.muted }}>SYSTEM HEALTH</span>
          <span style={{ fontSize: 11, fontWeight: 900, color: healthColor, fontFamily: "monospace" }}>{healthPct}%</span>
          <div style={{ width: 40, height: 4, background: `${healthColor}20`, borderRadius: 2, overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${healthPct}%`, background: healthColor, borderRadius: 2 }} />
          </div>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "8px 10px", display: "flex", flexDirection: "column", gap: 8 }}>

        {/* Metric grid */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 5 }}>
          {metrics.map(m => <MetricCard key={m.id} m={m} />)}
        </div>

        {/* Charts */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <div style={{ padding: "8px 10px", borderRadius: 8, background: t.panel, border: `1px solid ${t.border}` }}>
            <div style={{ fontSize: 8, color: t.accent, letterSpacing: "1px", fontWeight: 800, marginBottom: 4 }}>PACKETS/SEC</div>
            <PacketSparkline data={ppsHistory} color={t.accent} />
          </div>
          <div style={{ padding: "8px 10px", borderRadius: 8, background: t.panel, border: `1px solid ${t.border}` }}>
            <div style={{ fontSize: 8, color: "#a78bfa", letterSpacing: "1px", fontWeight: 800, marginBottom: 4 }}>LATENCY (ms)</div>
            <PacketSparkline data={latHistory} color="#a78bfa" />
          </div>
        </div>

        {/* Device health table */}
        <div style={{ padding: "8px 10px", borderRadius: 8, background: t.panel, border: `1px solid ${t.border}` }}>
          <div style={{ fontSize: 8, color: t.accent, letterSpacing: "1px", fontWeight: 800, marginBottom: 6 }}>DEVICE HEALTH STATUS</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            {[
              { device: "RF MODULE",       status: "GREEN",  temp: 42.5, volt: 12.1 },
              { device: "POWER AMPLIFIER", status: "GREEN",  temp: 58.3, volt: 12.0 },
              { device: "COOLING SYSTEM",  status: "GREEN",  temp: 38.1, volt: null  },
              { device: "ANTENNA ARRAY",   status: "YELLOW", temp: 51.2, volt: 5.0  },
              { device: "DSP PROCESSOR",   status: "GREEN",  temp: 67.4, volt: 3.3  },
              { device: "FPGA",            status: "GREEN",  temp: 44.8, volt: 1.8  },
            ].map(d => {
              const sc = d.status === "GREEN" ? t.green : d.status === "YELLOW" ? t.orange : t.red;
              return (
                <div key={d.device} style={{
                  display: "flex", alignItems: "center", gap: 8,
                  padding: "4px 6px", borderRadius: 4,
                  background: `${sc}06`, border: `1px solid ${sc}20`,
                }}>
                  <div style={{ width: 6, height: 6, borderRadius: "50%", background: sc, boxShadow: `0 0 4px ${sc}` }} />
                  <span style={{ fontSize: 9, color: t.text, flex: 1 }}>{d.device}</span>
                  <span style={{ fontSize: 8, color: t.orange, fontFamily: "monospace" }}>{d.temp}°C</span>
                  {d.volt !== null && <span style={{ fontSize: 8, color: "#a78bfa", fontFamily: "monospace" }}>{d.volt}V</span>}
                  <span style={{ fontSize: 7, fontWeight: 700, color: sc, padding: "1px 4px", borderRadius: 2, background: `${sc}15` }}>{d.status}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live telemetry from WS */}
        {telemetry && (
          <div style={{ padding: "8px 10px", borderRadius: 8, background: t.panel, border: `1px solid ${t.border}` }}>
            <div style={{ fontSize: 8, color: t.green, letterSpacing: "1px", fontWeight: 800, marginBottom: 6 }}>LIVE WS TELEMETRY</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
              {[
                { label: "TICK",     value: telemetry.tick,                    color: t.accent  },
                { label: "POWER",    value: `${telemetry.power_output.toFixed(1)}%`, color: t.orange },
                { label: "TEMP",     value: `${telemetry.system_temp.toFixed(1)}°C`, color: t.red    },
                { label: "UPTIME",   value: `${telemetry.uptime_seconds}s`,    color: t.green   },
              ].map(({ label, value, color }) => (
                <div key={label} style={{ textAlign: "center" }}>
                  <div style={{ fontSize: 12, fontWeight: 800, color, fontFamily: "monospace" }}>{value}</div>
                  <div style={{ fontSize: 7, color: t.muted, marginTop: 2 }}>{label}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

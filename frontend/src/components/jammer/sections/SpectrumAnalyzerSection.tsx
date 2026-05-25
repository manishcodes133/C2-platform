/**
 * SpectrumAnalyzerSection.tsx
 * Full military-grade RF Spectrum Analyzer with:
 * - Live FFT spectrum (canvas)
 * - Waterfall display (canvas)
 * - Signal classification table
 * - Frequency occupancy bars
 * - Peak detection + noise floor
 * - Bandwidth analyzer
 */
import React, { useRef, useEffect, useState, useCallback } from "react";
import { useJammerTheme } from "../../../context/JammerThemeContext";
import type { JammerTelemetry } from "../../../hooks/jammer/useJammerWebSocket";

// ── Waterfall history ─────────────────────────────────────────────────────────
const WATERFALL_ROWS = 60;
const SPECTRUM_BINS  = 128;
let _waterfallBuf: number[][] = [];

function pushWaterfall(row: number[]) {
  _waterfallBuf = [row, ..._waterfallBuf].slice(0, WATERFALL_ROWS);
}

function genMockSpectrum(tick: number): number[] {
  return Array.from({ length: SPECTRUM_BINS }, (_, i) => {
    const f = i / SPECTRUM_BINS;
    const p1 = 0.8 * Math.exp(-((f - 0.15) ** 2) / 0.002) * Math.abs(Math.sin(tick * 0.3 + 0.5));
    const p2 = 0.6 * Math.exp(-((f - 0.42) ** 2) / 0.003) * Math.abs(Math.sin(tick * 0.7 + 1.2));
    const p3 = 0.9 * Math.exp(-((f - 0.71) ** 2) / 0.001) * Math.abs(Math.sin(tick * 0.5 + 2.1));
    return Math.max(0.02, Math.min(1, p1 + p2 + p3 + (Math.random() - 0.5) * 0.06));
  });
}

// ── Detected signals ──────────────────────────────────────────────────────────
interface DetectedSignal {
  id: string; freq: string; power: string; bw: string;
  mod: string; type: string; threat: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
}

const MOCK_SIGNALS: DetectedSignal[] = [
  { id: "SIG-001", freq: "433.9 MHz", power: "-62 dBm", bw: "12 kHz",  mod: "FSK",  type: "DRONE CTRL",  threat: "HIGH"     },
  { id: "SIG-002", freq: "2.4 GHz",   power: "-71 dBm", bw: "22 MHz",  mod: "OFDM", type: "WIFI/DRONE",  threat: "MEDIUM"   },
  { id: "SIG-003", freq: "5.8 GHz",   power: "-68 dBm", bw: "38 MHz",  mod: "OFDM", type: "FPV DRONE",   threat: "CRITICAL" },
  { id: "SIG-004", freq: "900 MHz",   power: "-85 dBm", bw: "8 kHz",   mod: "GFSK", type: "TELEMETRY",   threat: "LOW"      },
  { id: "SIG-005", freq: "1.575 GHz", power: "-130 dBm",bw: "2 MHz",   mod: "BPSK", type: "GPS L1",      threat: "LOW"      },
];

function Panel({ children, title, accent, style }: {
  children: React.ReactNode; title: string; accent?: string; style?: React.CSSProperties;
}) {
  const { t } = useJammerTheme();
  const a = accent ?? t.accent;
  return (
    <div style={{
      background: t.panel, border: `1px solid ${t.border}`,
      borderRadius: 10, padding: "10px 12px",
      display: "flex", flexDirection: "column", gap: 8,
      boxShadow: t.cardShadow, ...style,
    }}>
      <div style={{ fontSize: 9, color: a, letterSpacing: "2px", textTransform: "uppercase", fontWeight: 800 }}>{title}</div>
      <div style={{ height: 1, background: `linear-gradient(90deg,transparent,${a}40,transparent)` }} />
      {children}
    </div>
  );
}

// ── FFT Canvas ────────────────────────────────────────────────────────────────
function FFTCanvas({ data, peakHold }: { data: number[]; peakHold: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef   = useRef<HTMLDivElement>(null);
  const rafRef    = useRef<number>(0);
  const sizeRef   = useRef({ w: 0, h: 0 });
  const peakRef   = useRef<number[]>([]);
  const { t }     = useJammerTheme();
  const dataRef   = useRef(data);
  useEffect(() => { dataRef.current = data; }, [data]);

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
      const c = canvasRef.current; if (!c) return;
      const ctx = c.getContext("2d"); if (!ctx) return;
      const { w, h } = sizeRef.current; if (!w || !h) return;
      const d = dataRef.current;

      // Background
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, t.graphBg0); bg.addColorStop(1, t.graphBg100);
      ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

      // Grid
      ctx.strokeStyle = t.graphGrid; ctx.lineWidth = 1;
      for (let i = 0; i <= 4; i++) { const y = (h / 4) * i; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
      for (let i = 0; i <= 8; i++) { const x = (w / 8) * i; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }

      // Bars
      const bw = w / d.length;
      d.forEach((v, i) => {
        const bh = Math.max(2, v * (h - 14));
        const x = i * bw; const y = h - bh;
        const grad = ctx.createLinearGradient(0, y, 0, h);
        grad.addColorStop(0, `${t.orange}cc`); grad.addColorStop(1, `${t.orange}18`);
        ctx.fillStyle = grad;
        if (v > 0.5) { ctx.shadowBlur = 6; ctx.shadowColor = t.orange; }
        ctx.fillRect(x + 0.5, y, Math.max(1, bw - 1), bh);
        ctx.shadowBlur = 0;
      });

      // Peak hold
      if (peakHold) {
        if (peakRef.current.length !== d.length) peakRef.current = [...d];
        else peakRef.current = peakRef.current.map((p, i) => Math.max(p, d[i]));
        ctx.strokeStyle = `${t.red}cc`; ctx.lineWidth = 1.5;
        ctx.beginPath();
        peakRef.current.forEach((v, i) => {
          const x = i * bw + bw / 2; const y = h - v * (h - 14);
          i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        });
        ctx.stroke();
      } else { peakRef.current = []; }

      // Noise floor line
      ctx.strokeStyle = `${t.accent}60`; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(0, h * 0.85); ctx.lineTo(w, h * 0.85); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = t.accent; ctx.font = "8px monospace"; ctx.textAlign = "left";
      ctx.fillText("NOISE FLOOR", 4, h * 0.85 - 3);

      // Axis
      ctx.strokeStyle = t.graphAxis; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, h - 1); ctx.lineTo(w, h - 1); ctx.stroke();

      // Freq labels
      const freqs = ["3M","100M","300M","1G","3G","6G","12G","18G"];
      ctx.fillStyle = t.graphLabel; ctx.font = "8px monospace"; ctx.textAlign = "center";
      freqs.forEach((f, i) => ctx.fillText(f, (w / (freqs.length - 1)) * i, h - 3));

      ctx.strokeStyle = t.graphBorder; ctx.lineWidth = 1; ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [t, peakHold]);

  return (
    <div ref={wrapRef} style={{ width: "100%", height: 100, position: "relative", borderRadius: 6, overflow: "hidden", border: `1px solid ${t.graphBorder}` }}>
      <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
    </div>
  );
}

// ── Waterfall Canvas ──────────────────────────────────────────────────────────
function WaterfallCanvas({ data }: { data: number[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef   = useRef<HTMLDivElement>(null);
  const rafRef    = useRef<number>(0);
  const sizeRef   = useRef({ w: 0, h: 0 });
  const { t }     = useJammerTheme();
  const dataRef   = useRef(data);
  useEffect(() => { dataRef.current = data; pushWaterfall(data); }, [data]);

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
      const c = canvasRef.current; if (!c) return;
      const ctx = c.getContext("2d"); if (!ctx) return;
      const { w, h } = sizeRef.current; if (!w || !h) return;

      ctx.fillStyle = "#020810"; ctx.fillRect(0, 0, w, h);
      const rowH = h / WATERFALL_ROWS;
      _waterfallBuf.forEach((row, ri) => {
        const y = ri * rowH;
        row.forEach((v, bi) => {
          const x = (bi / SPECTRUM_BINS) * w;
          const bw2 = w / SPECTRUM_BINS;
          // Color map: low=dark blue, mid=cyan, high=yellow, peak=red
          const r2 = Math.round(Math.min(255, v * 3 * 255));
          const g2 = Math.round(Math.min(255, v * 2 * 200));
          const b2 = Math.round(Math.max(0, (1 - v * 2) * 200));
          ctx.fillStyle = `rgb(${r2},${g2},${b2})`;
          ctx.fillRect(x, y, bw2 + 1, rowH + 1);
        });
      });
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, []);

  return (
    <div ref={wrapRef} style={{ width: "100%", height: 120, position: "relative", borderRadius: 6, overflow: "hidden", border: `1px solid ${t.graphBorder}` }}>
      <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function SpectrumAnalyzerSection({ telemetry }: { telemetry: JammerTelemetry | null }) {
  const { t } = useJammerTheme();
  const [peakHold,  setPeakHold]  = useState(false);
  const [maxHold,   setMaxHold]   = useState(false);
  const [recording, setRecording] = useState(false);
  const [zoom,      setZoom]      = useState(1);
  const tickRef = useRef(0);
  const [specData, setSpecData]   = useState<number[]>(() => genMockSpectrum(0));

  useEffect(() => {
    const id = setInterval(() => {
      tickRef.current += 0.05;
      setSpecData(telemetry?.spectrum ?? genMockSpectrum(tickRef.current));
    }, 100);
    return () => clearInterval(id);
  }, [telemetry]);

  const THREAT_C: Record<string, string> = { LOW: t.green, MEDIUM: t.orange, HIGH: t.red, CRITICAL: "#ff00ff" };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, height: "100%", overflowY: "auto" }}>

      {/* Controls bar */}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        {[
          { label: "PEAK HOLD", val: peakHold, set: setPeakHold, color: t.red    },
          { label: "MAX HOLD",  val: maxHold,  set: setMaxHold,  color: t.orange },
          { label: recording ? "⏹ STOP REC" : "⏺ RECORD", val: recording, set: setRecording, color: "#ff4444" },
        ].map(({ label, val, set, color }) => (
          <button key={label} onClick={() => set((v: boolean) => !v)} style={{
            padding: "5px 12px", borderRadius: 5, fontSize: 9, fontWeight: 700,
            border: `1px solid ${val ? color + "80" : color + "40"}`,
            background: val ? `${color}20` : "transparent",
            color: val ? color : t.muted, cursor: "pointer",
          }}>{label}</button>
        ))}
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ fontSize: 8, color: t.muted }}>ZOOM</span>
          {[1, 2, 4, 8].map(z => (
            <button key={z} onClick={() => setZoom(z)} style={{
              padding: "3px 8px", borderRadius: 4, fontSize: 8, fontWeight: 700,
              border: `1px solid ${zoom === z ? t.accent + "80" : t.darkBorder}`,
              background: zoom === z ? `${t.accent}20` : "transparent",
              color: zoom === z ? t.accent : t.muted, cursor: "pointer",
            }}>{z}x</button>
          ))}
        </div>
        <div style={{ flex: 1 }} />
        {recording && (
          <div style={{ display: "flex", alignItems: "center", gap: 5, padding: "3px 8px", borderRadius: 4, background: "#ff444420", border: "1px solid #ff444440" }}>
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#ff4444", display: "inline-block", animation: "jc-blink 0.8s infinite" }} />
            <span style={{ fontSize: 8, color: "#ff4444", fontWeight: 700 }}>RECORDING</span>
          </div>
        )}
      </div>

      {/* FFT + Waterfall */}
      <Panel title="Live FFT Spectrum" accent={t.orange}>
        <FFTCanvas data={specData} peakHold={peakHold} />
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 8, color: t.muted, fontFamily: "monospace" }}>
          <span>3 MHz</span><span>300 MHz</span><span>1 GHz</span><span>6 GHz</span><span>12 GHz</span><span>18 GHz</span>
        </div>
      </Panel>

      <Panel title="Waterfall Display" accent={t.accent}>
        <WaterfallCanvas data={specData} />
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 8, color: t.muted, fontFamily: "monospace" }}>
          <span>3 MHz</span><span>300 MHz</span><span>1 GHz</span><span>6 GHz</span><span>12 GHz</span><span>18 GHz</span>
        </div>
        <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
          <span style={{ fontSize: 7, color: t.muted }}>POWER:</span>
          {["#020810","#003366","#006699","#00cccc","#ffff00","#ff6600","#ff0000"].map((c, i) => (
            <div key={i} style={{ flex: 1, height: 6, background: c, borderRadius: 1 }} />
          ))}
          <span style={{ fontSize: 7, color: t.muted }}>HIGH</span>
        </div>
      </Panel>

      {/* Frequency Occupancy */}
      <Panel title="Frequency Occupancy" accent={t.green}>
        <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
          {[
            { band: "HF (3–30 MHz)",      occ: 12, color: t.green  },
            { band: "VHF (30–300 MHz)",   occ: 34, color: t.accent },
            { band: "UHF (300–3000 MHz)", occ: 67, color: t.orange },
            { band: "L-Band (1–2 GHz)",   occ: 45, color: "#a78bfa"},
            { band: "S-Band (2–4 GHz)",   occ: 78, color: t.red    },
            { band: "C-Band (4–8 GHz)",   occ: 23, color: t.green  },
            { band: "X-Band (8–12 GHz)",  occ: 56, color: t.orange },
          ].map(({ band, occ, color }) => (
            <div key={band} style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 8, color: t.muted, minWidth: 140 }}>{band}</span>
              <div style={{ flex: 1, height: 6, background: `${t.accent}15`, borderRadius: 3, overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${occ}%`, background: color, borderRadius: 3, transition: "width 0.5s", boxShadow: `0 0 4px ${color}60` }} />
              </div>
              <span style={{ fontSize: 9, color, fontWeight: 700, minWidth: 30, textAlign: "right", fontFamily: "monospace" }}>{occ}%</span>
            </div>
          ))}
        </div>
      </Panel>

      {/* Signal Classification Table */}
      <Panel title="Detected Signals — Classification" accent={t.red}>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 9 }}>
            <thead>
              <tr>
                {["ID","FREQUENCY","POWER","BW","MODULATION","TYPE","THREAT"].map(h => (
                  <th key={h} style={{ padding: "4px 8px", textAlign: "left", color: t.muted, fontWeight: 700, letterSpacing: "0.5px", borderBottom: `1px solid ${t.border}`, whiteSpace: "nowrap" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MOCK_SIGNALS.map((s, i) => (
                <tr key={s.id} style={{ background: i % 2 === 0 ? `${t.accent}04` : "transparent" }}>
                  <td style={{ padding: "5px 8px", color: t.accent, fontFamily: "monospace", fontWeight: 700 }}>{s.id}</td>
                  <td style={{ padding: "5px 8px", color: t.text, fontFamily: "monospace" }}>{s.freq}</td>
                  <td style={{ padding: "5px 8px", color: t.orange, fontFamily: "monospace" }}>{s.power}</td>
                  <td style={{ padding: "5px 8px", color: t.muted, fontFamily: "monospace" }}>{s.bw}</td>
                  <td style={{ padding: "5px 8px", color: "#a78bfa", fontFamily: "monospace" }}>{s.mod}</td>
                  <td style={{ padding: "5px 8px", color: t.text }}>{s.type}</td>
                  <td style={{ padding: "5px 8px" }}>
                    <span style={{
                      fontSize: 8, fontWeight: 700, padding: "2px 6px", borderRadius: 3,
                      color: THREAT_C[s.threat], background: `${THREAT_C[s.threat]}18`,
                      border: `1px solid ${THREAT_C[s.threat]}40`,
                    }}>{s.threat}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

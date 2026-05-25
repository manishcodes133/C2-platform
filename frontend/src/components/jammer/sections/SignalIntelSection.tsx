/**
 * SignalIntelSection.tsx
 * SIGINT — Signal Intelligence module.
 * Signal capture, classification, modulation detection, protocol analysis,
 * RF fingerprinting, communication mapping, signal timeline.
 */
import React, { useState, useRef, useEffect } from "react";
import { useJammerTheme } from "../../../context/JammerThemeContext";
import type { JammerTelemetry } from "../../../hooks/jammer/useJammerWebSocket";

interface CapturedSignal {
  id: string; time: string; freq: string; power: string; mod: string;
  protocol: string; origin: string; confidence: number; classified: boolean;
  fingerprint: string; threat: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
}

const MOCK_CAPTURES: CapturedSignal[] = [
  { id: "INT-001", time: "14:23:11", freq: "5.8 GHz",   power: "-68 dBm", mod: "OFDM",  protocol: "DJI OcuSync",  origin: "28.6°N 77.2°E", confidence: 94, classified: true,  fingerprint: "FP-DJI-001", threat: "CRITICAL" },
  { id: "INT-002", time: "14:23:08", freq: "2.4 GHz",   power: "-71 dBm", mod: "DSSS",  protocol: "WiFi 802.11n", origin: "28.6°N 77.2°E", confidence: 87, classified: true,  fingerprint: "FP-WIFI-042",threat: "HIGH"     },
  { id: "INT-003", time: "14:22:55", freq: "433.9 MHz", power: "-62 dBm", mod: "FSK",   protocol: "LoRa/Custom",  origin: "UNKNOWN",       confidence: 72, classified: false, fingerprint: "FP-UNK-017", threat: "HIGH"     },
  { id: "INT-004", time: "14:22:40", freq: "900 MHz",   power: "-85 dBm", mod: "GFSK",  protocol: "Telemetry",    origin: "28.5°N 77.1°E", confidence: 65, classified: false, fingerprint: "FP-TEL-003", threat: "MEDIUM"   },
  { id: "INT-005", time: "14:22:30", freq: "1.575 GHz", power: "-130 dBm",mod: "BPSK",  protocol: "GPS L1",       origin: "SATELLITE",     confidence: 99, classified: true,  fingerprint: "FP-GPS-001", threat: "LOW"      },
  { id: "INT-006", time: "14:22:15", freq: "3.5 GHz",   power: "-74 dBm", mod: "QAM64", protocol: "5G NR",        origin: "CELL TOWER",    confidence: 91, classified: true,  fingerprint: "FP-5G-007",  threat: "LOW"      },
];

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

// ── Signal Timeline Canvas ────────────────────────────────────────────────────
function SignalTimeline({ telemetry }: { telemetry: JammerTelemetry | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef   = useRef<HTMLDivElement>(null);
  const rafRef    = useRef<number>(0);
  const sizeRef   = useRef({ w: 0, h: 0 });
  const histRef   = useRef<{ t: number; v: number }[]>([]);
  const { t }     = useJammerTheme();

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

      const now = Date.now() / 1000;
      const v = telemetry?.metrics?.total_interference ?? (-85 + Math.sin(now * 0.5) * 12 + (Math.random() - 0.5) * 4);
      histRef.current.push({ t: now, v });
      if (histRef.current.length > w) histRef.current = histRef.current.slice(-w);

      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, t.graphBg0); bg.addColorStop(1, t.graphBg100);
      ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = t.graphGrid; ctx.lineWidth = 1;
      for (let i = 0; i <= 4; i++) { const y = (h / 4) * i; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

      if (histRef.current.length > 1) {
        const minV = -120, maxV = -40;
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, `${t.accent}cc`); grad.addColorStop(1, `${t.accent}18`);
        ctx.beginPath();
        histRef.current.forEach((pt, i) => {
          const x = (i / (histRef.current.length - 1)) * w;
          const y = h - ((pt.v - minV) / (maxV - minV)) * h;
          i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        });
        ctx.strokeStyle = t.accent; ctx.lineWidth = 1.5;
        ctx.shadowBlur = 6; ctx.shadowColor = t.accent; ctx.stroke(); ctx.shadowBlur = 0;
      }

      ctx.strokeStyle = t.graphBorder; ctx.lineWidth = 1; ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [t, telemetry]);

  return (
    <div ref={wrapRef} style={{ width: "100%", height: 70, position: "relative", borderRadius: 6, overflow: "hidden", border: `1px solid ${t.graphBorder}` }}>
      <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function SignalIntelSection({ telemetry }: { telemetry: JammerTelemetry | null }) {
  const { t } = useJammerTheme();
  const [selected, setSelected] = useState<string | null>("INT-001");
  const [capturing, setCapturing] = useState(false);
  const [replaying, setReplaying] = useState(false);

  const THREAT_C: Record<string, string> = { LOW: t.green, MEDIUM: t.orange, HIGH: t.red, CRITICAL: "#ff00ff" };
  const sel = MOCK_CAPTURES.find(s => s.id === selected);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, height: "100%", overflowY: "auto" }}>
      <style>{`@keyframes si-blink{0%,100%{opacity:1}50%{opacity:0.2}}`}</style>

      {/* Controls */}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <button onClick={() => setCapturing(v => !v)} style={{
          padding: "6px 14px", borderRadius: 6, fontSize: 9, fontWeight: 700,
          border: `1px solid ${capturing ? t.red + "80" : t.accent + "50"}`,
          background: capturing ? `${t.red}20` : `${t.accent}10`,
          color: capturing ? t.red : t.accent, cursor: "pointer",
        }}>{capturing ? "⏹ STOP CAPTURE" : "⏺ START CAPTURE"}</button>
        <button onClick={() => setReplaying(v => !v)} style={{
          padding: "6px 14px", borderRadius: 6, fontSize: 9, fontWeight: 700,
          border: `1px solid ${replaying ? t.orange + "80" : t.muted + "40"}`,
          background: replaying ? `${t.orange}20` : "transparent",
          color: replaying ? t.orange : t.muted, cursor: "pointer",
        }}>{replaying ? "⏸ PAUSE REPLAY" : "▶ REPLAY"}</button>
        <button style={{ padding: "6px 14px", borderRadius: 6, fontSize: 9, fontWeight: 700, border: `1px solid ${t.green}40`, background: `${t.green}10`, color: t.green, cursor: "pointer" }}>
          📤 EXPORT SIGINT
        </button>
        <div style={{ flex: 1 }} />
        {capturing && (
          <div style={{ display: "flex", alignItems: "center", gap: 5, padding: "3px 8px", borderRadius: 4, background: `${t.red}15`, border: `1px solid ${t.red}40` }}>
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: t.red, display: "inline-block", animation: "si-blink 0.8s infinite" }} />
            <span style={{ fontSize: 8, color: t.red, fontWeight: 700 }}>CAPTURING</span>
          </div>
        )}
      </div>

      {/* Signal Timeline */}
      <Panel title="RF Activity Timeline" accent={t.accent}>
        <SignalTimeline telemetry={telemetry} />
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 8, color: t.muted }}>
          <span>-120 dBm</span><span>SIGNAL POWER OVER TIME</span><span>-40 dBm</span>
        </div>
      </Panel>

      {/* Main grid */}
      <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 8 }}>

        {/* Capture table */}
        <Panel title="Intercepted Signals" accent={t.red}>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 9 }}>
              <thead>
                <tr>
                  {["ID","TIME","FREQ","POWER","MOD","PROTOCOL","CONF","THREAT"].map(h => (
                    <th key={h} style={{ padding: "4px 8px", textAlign: "left", color: t.muted, fontWeight: 700, letterSpacing: "0.5px", borderBottom: `1px solid ${t.border}`, whiteSpace: "nowrap" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {MOCK_CAPTURES.map((s, i) => {
                  const col = THREAT_C[s.threat];
                  const isSelected = s.id === selected;
                  return (
                    <tr key={s.id} onClick={() => setSelected(s.id)} style={{
                      background: isSelected ? `${col}12` : i % 2 === 0 ? `${t.accent}04` : "transparent",
                      cursor: "pointer", outline: isSelected ? `1px solid ${col}40` : "none",
                    }}>
                      <td style={{ padding: "5px 8px", color: col, fontFamily: "monospace", fontWeight: 700 }}>{s.id}</td>
                      <td style={{ padding: "5px 8px", color: t.muted, fontFamily: "monospace" }}>{s.time}</td>
                      <td style={{ padding: "5px 8px", color: t.text, fontFamily: "monospace" }}>{s.freq}</td>
                      <td style={{ padding: "5px 8px", color: t.orange, fontFamily: "monospace" }}>{s.power}</td>
                      <td style={{ padding: "5px 8px", color: "#a78bfa", fontFamily: "monospace" }}>{s.mod}</td>
                      <td style={{ padding: "5px 8px", color: t.text }}>{s.protocol}</td>
                      <td style={{ padding: "5px 8px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <div style={{ width: 40, height: 4, background: `${t.accent}20`, borderRadius: 2, overflow: "hidden" }}>
                            <div style={{ height: "100%", width: `${s.confidence}%`, background: s.confidence > 80 ? t.green : s.confidence > 60 ? t.orange : t.red, borderRadius: 2 }} />
                          </div>
                          <span style={{ fontSize: 8, color: t.muted }}>{s.confidence}%</span>
                        </div>
                      </td>
                      <td style={{ padding: "5px 8px" }}>
                        <span style={{ fontSize: 8, fontWeight: 700, padding: "2px 5px", borderRadius: 3, color: col, background: `${col}18`, border: `1px solid ${col}40` }}>{s.threat}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>

        {/* Signal detail */}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {sel ? (
            <Panel title={`Signal Detail — ${sel.id}`} accent={THREAT_C[sel.threat]}>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {[
                  ["Signal ID",    sel.id,          t.accent],
                  ["Frequency",    sel.freq,         t.text],
                  ["Power",        sel.power,        t.orange],
                  ["Modulation",   sel.mod,          "#a78bfa"],
                  ["Protocol",     sel.protocol,     t.text],
                  ["Origin",       sel.origin,       t.green],
                  ["Fingerprint",  sel.fingerprint,  t.accent],
                  ["Confidence",   `${sel.confidence}%`, sel.confidence > 80 ? t.green : t.orange],
                  ["Classified",   sel.classified ? "YES" : "NO", sel.classified ? t.green : t.orange],
                  ["Threat Level", sel.threat,       THREAT_C[sel.threat]],
                ].map(([label, value, color]) => (
                  <div key={label as string} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "4px 0", borderBottom: `1px solid ${t.darkBorder}` }}>
                    <span style={{ fontSize: 8, color: t.muted, letterSpacing: "0.5px" }}>{label}</span>
                    <span style={{ fontSize: 9, color: color as string, fontFamily: "monospace", fontWeight: 700 }}>{value}</span>
                  </div>
                ))}
              </div>
              <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                <button style={{ flex: 1, padding: "6px 0", borderRadius: 5, fontSize: 8, fontWeight: 700, border: `1px solid ${t.accent}50`, background: `${t.accent}10`, color: t.accent, cursor: "pointer" }}>ANALYZE</button>
                <button style={{ flex: 1, padding: "6px 0", borderRadius: 5, fontSize: 8, fontWeight: 700, border: `1px solid ${t.orange}50`, background: `${t.orange}10`, color: t.orange, cursor: "pointer" }}>JAM</button>
                <button style={{ flex: 1, padding: "6px 0", borderRadius: 5, fontSize: 8, fontWeight: 700, border: `1px solid ${t.green}50`, background: `${t.green}10`, color: t.green, cursor: "pointer" }}>EXPORT</button>
              </div>
            </Panel>
          ) : (
            <Panel title="Signal Detail" accent={t.muted}>
              <div style={{ textAlign: "center", padding: "20px 0", color: t.muted, fontSize: 10 }}>Select a signal to view details</div>
            </Panel>
          )}

          {/* RF Fingerprint DB */}
          <Panel title="RF Fingerprint Database" accent={t.green}>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {[
                { fp: "FP-DJI-001",  label: "DJI Phantom/Mavic",  matches: 12, color: t.red    },
                { fp: "FP-WIFI-042", label: "Generic WiFi Drone",  matches: 8,  color: t.orange },
                { fp: "FP-TEL-003",  label: "Custom Telemetry",    matches: 3,  color: "#a78bfa"},
                { fp: "FP-5G-007",   label: "5G NR Base Station",  matches: 24, color: t.green  },
              ].map(({ fp, label, matches, color }) => (
                <div key={fp} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 8px", borderRadius: 5, background: `${color}06`, border: `1px solid ${color}20` }}>
                  <span style={{ fontSize: 8, color, fontFamily: "monospace", fontWeight: 700, minWidth: 80 }}>{fp}</span>
                  <span style={{ flex: 1, fontSize: 9, color: t.text }}>{label}</span>
                  <span style={{ fontSize: 8, color: t.muted }}>{matches} matches</span>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

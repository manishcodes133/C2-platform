/**
 * SignalRecordingPanel.tsx
 * RF Signal Recording & Playback — start/stop recording,
 * playback RF session, replay FFT spectrum, export signal,
 * timeline scrubbing, event markers.
 */
import React, { useState, useEffect, useRef, useCallback } from "react";
import { useJammerTheme } from "../../context/JammerThemeContext";
import type { JammerTelemetry } from "../../hooks/jammer/useJammerWebSocket";

interface RecordingSession {
  id: string;
  name: string;
  duration: number; // seconds
  startTime: string;
  size: string;
  frequencies: string[];
  events: number;
  status: "COMPLETE" | "RECORDING" | "CORRUPTED";
}

interface EventMarker {
  time: number; // 0-1 normalized position
  label: string;
  color: string;
}

const MOCK_SESSIONS: RecordingSession[] = [
  { id: "REC-001", name: "MISSION-ALPHA-0521", duration: 3600, startTime: "08:00:00", size: "2.4 GB", frequencies: ["2.4 GHz", "5.8 GHz", "433 MHz"], events: 12, status: "COMPLETE" },
  { id: "REC-002", name: "PATROL-BRAVO-0521",  duration: 1800, startTime: "11:30:00", size: "1.1 GB", frequencies: ["900 MHz", "1.4 GHz"],             events: 5,  status: "COMPLETE" },
  { id: "REC-003", name: "INTERCEPT-0521",     duration: 720,  startTime: "14:15:00", size: "0.4 GB", frequencies: ["5.8 GHz"],                         events: 3,  status: "COMPLETE" },
];

const MOCK_MARKERS: EventMarker[] = [
  { time: 0.12, label: "DRONE DETECTED",   color: "#ff3b3b" },
  { time: 0.28, label: "JAM ACTIVATED",    color: "#ff8a00" },
  { time: 0.45, label: "SIGNAL LOCK",      color: "#00d5ff" },
  { time: 0.61, label: "FREQ HOP",         color: "#a78bfa" },
  { time: 0.74, label: "NEUTRALIZED",      color: "#00ff88" },
  { time: 0.88, label: "SIGNAL LOST",      color: "#f59e0b" },
];

// ── Playback Spectrum Canvas ──────────────────────────────────────────────────
function PlaybackSpectrum({ playing, position, color }: { playing: boolean; position: number; color: string }) {
  const { t } = useJammerTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef   = useRef<HTMLDivElement>(null);
  const rafRef    = useRef<number>(0);
  const sizeRef   = useRef({ w: 0, h: 0 });
  const tickRef   = useRef(0);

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
      if (playing) tickRef.current += 0.02;
      const tick = tickRef.current + position * 20;
      const c = canvasRef.current; if (!c) return;
      const ctx = c.getContext("2d"); if (!ctx) return;
      const { w, h } = sizeRef.current; if (!w || !h) return;

      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#030a12"); bg.addColorStop(1, "#050d18");
      ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

      // Grid
      ctx.strokeStyle = "rgba(0,213,255,0.06)"; ctx.lineWidth = 1;
      for (let i = 0; i <= 4; i++) { const y = (h / 4) * i; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

      // Spectrum bars
      const bins = 64;
      const bw = w / bins;
      for (let i = 0; i < bins; i++) {
        const f = i / bins;
        const p1 = 0.8 * Math.exp(-((f - 0.15) ** 2) / 0.002) * Math.abs(Math.sin(tick * 0.3 + 0.5));
        const p2 = 0.7 * Math.exp(-((f - 0.42) ** 2) / 0.003) * Math.abs(Math.sin(tick * 0.7 + 1.2));
        const p3 = 0.9 * Math.exp(-((f - 0.71) ** 2) / 0.001) * Math.abs(Math.sin(tick * 0.5 + 2.1));
        const v = Math.max(0.02, Math.min(1, p1 + p2 + p3 + (Math.random() - 0.5) * 0.04));
        const bh = v * (h - 10);
        const x = i * bw;
        const grad = ctx.createLinearGradient(0, h - bh, 0, h);
        grad.addColorStop(0, `${color}cc`); grad.addColorStop(1, `${color}18`);
        ctx.fillStyle = grad;
        if (v > 0.5) { ctx.shadowBlur = 4; ctx.shadowColor = color; }
        ctx.fillRect(x + 0.5, h - bh, Math.max(1, bw - 1), bh);
        ctx.shadowBlur = 0;
      }

      // Playhead
      const px = position * w;
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, h); ctx.stroke();

      ctx.strokeStyle = "rgba(0,213,255,0.15)"; ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [t, playing, position, color]);

  return (
    <div ref={wrapRef} style={{ width: "100%", height: 80, position: "relative", borderRadius: 6, overflow: "hidden", border: `1px solid ${t.graphBorder}` }}>
      <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function SignalRecordingPanel({ telemetry }: { telemetry: JammerTelemetry | null }) {
  const { t } = useJammerTheme();
  const [recording, setRecording] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [recDuration, setRecDuration] = useState(0);
  const [selectedSession, setSelectedSession] = useState<RecordingSession | null>(MOCK_SESSIONS[0]);
  const [exported, setExported] = useState(false);
  const posRef = useRef(0);

  // Recording timer
  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => setRecDuration(d => d + 1), 1000);
    return () => clearInterval(id);
  }, [recording]);

  // Playback position
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      posRef.current = (posRef.current + 0.002) % 1;
      setPosition(posRef.current);
    }, 50);
    return () => clearInterval(id);
  }, [playing]);

  const formatDuration = (s: number) => {
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")}`;
  };

  const handleExport = () => {
    setExported(true);
    setTimeout(() => setExported(false), 2000);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0, height: "100%" }}>
      <style>{`@keyframes rec-blink{0%,100%{opacity:1}50%{opacity:0.2}}`}</style>

      {/* Header */}
      <div style={{
        padding: "8px 12px", borderBottom: `1px solid ${t.border}`,
        display: "flex", alignItems: "center", gap: 8, flexShrink: 0,
        background: `${t.red}06`,
      }}>
        <span style={{ fontSize: 10, color: t.red, fontWeight: 800, letterSpacing: "2px" }}>⏺ SIGNAL RECORDING & PLAYBACK</span>
        {recording && (
          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <div style={{ width: 8, height: 8, borderRadius: "50%", background: t.red, animation: "rec-blink 0.8s infinite" }} />
            <span style={{ fontSize: 8, color: t.red, fontWeight: 700 }}>REC {formatDuration(recDuration)}</span>
          </div>
        )}
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 8, color: t.muted }}>{MOCK_SESSIONS.length} SESSIONS</span>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "8px 10px", display: "flex", flexDirection: "column", gap: 8 }}>

        {/* Recording controls */}
        <div style={{
          padding: "10px 12px", borderRadius: 8,
          background: t.panel, border: `1px solid ${t.border}`,
          display: "flex", flexDirection: "column", gap: 8,
        }}>
          <div style={{ fontSize: 8, color: t.accent, letterSpacing: "1px", fontWeight: 800 }}>RECORDING CONTROL</div>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <button
              onClick={() => { setRecording(r => !r); if (recording) setRecDuration(0); }}
              style={{
                padding: "7px 16px", borderRadius: 6, fontSize: 9, fontWeight: 800,
                border: `1px solid ${recording ? t.red + "80" : t.green + "60"}`,
                background: recording ? `${t.red}20` : `${t.green}15`,
                color: recording ? t.red : t.green, cursor: "pointer",
                animation: recording ? "rec-blink 1.5s infinite" : "none",
              }}
            >{recording ? "⏹ STOP RECORDING" : "⏺ START RECORDING"}</button>
            {recording && (
              <div style={{
                padding: "5px 12px", borderRadius: 6,
                background: `${t.red}10`, border: `1px solid ${t.red}30`,
                fontFamily: "monospace", fontSize: 12, color: t.red, fontWeight: 700,
              }}>{formatDuration(recDuration)}</div>
            )}
            <div style={{ flex: 1 }} />
            {recording && (
              <div style={{ display: "flex", gap: 4 }}>
                {["2.4 GHz", "5.8 GHz", "433 MHz"].map(f => (
                  <span key={f} style={{
                    fontSize: 7, padding: "2px 5px", borderRadius: 3,
                    color: t.red, background: `${t.red}15`, border: `1px solid ${t.red}30`,
                    animation: "rec-blink 1s infinite",
                  }}>{f}</span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Playback */}
        {selectedSession && (
          <div style={{
            padding: "10px 12px", borderRadius: 8,
            background: t.panel, border: `1px solid ${t.border}`,
            display: "flex", flexDirection: "column", gap: 8,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div style={{ fontSize: 8, color: t.accent, letterSpacing: "1px", fontWeight: 800 }}>PLAYBACK — {selectedSession.name}</div>
              <div style={{ flex: 1 }} />
              <span style={{ fontSize: 8, color: t.muted }}>{formatDuration(Math.floor(position * selectedSession.duration))} / {formatDuration(selectedSession.duration)}</span>
            </div>

            {/* Spectrum replay */}
            <PlaybackSpectrum playing={playing} position={position} color={t.orange} />

            {/* Timeline with event markers */}
            <div style={{ position: "relative", height: 24 }}>
              {/* Track */}
              <div style={{
                position: "absolute", top: "50%", left: 0, right: 0, height: 4,
                background: `${t.accent}20`, borderRadius: 2, transform: "translateY(-50%)",
              }}>
                <div style={{
                  height: "100%", width: `${position * 100}%`,
                  background: t.accent, borderRadius: 2, transition: "width 0.05s",
                }} />
              </div>
              {/* Event markers */}
              {MOCK_MARKERS.map((m, i) => (
                <div key={i} style={{
                  position: "absolute", top: 0, left: `${m.time * 100}%`,
                  transform: "translateX(-50%)",
                  display: "flex", flexDirection: "column", alignItems: "center",
                }}>
                  <div style={{ width: 2, height: 8, background: m.color }} />
                  <div style={{ width: 6, height: 6, borderRadius: "50%", background: m.color, boxShadow: `0 0 4px ${m.color}` }} />
                </div>
              ))}
              {/* Scrubber */}
              <input
                type="range" min={0} max={100} value={position * 100}
                onChange={e => { posRef.current = Number(e.target.value) / 100; setPosition(posRef.current); }}
                style={{
                  position: "absolute", inset: 0, width: "100%", opacity: 0,
                  cursor: "pointer", height: "100%",
                }}
              />
            </div>

            {/* Event marker legend */}
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {MOCK_MARKERS.map((m, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 3 }}>
                  <div style={{ width: 6, height: 6, borderRadius: "50%", background: m.color }} />
                  <span style={{ fontSize: 7, color: t.muted }}>{m.label}</span>
                </div>
              ))}
            </div>

            {/* Playback controls */}
            <div style={{ display: "flex", gap: 5, alignItems: "center" }}>
              <button onClick={() => { posRef.current = 0; setPosition(0); }} style={{
                padding: "5px 10px", borderRadius: 5, fontSize: 9, fontWeight: 700,
                border: `1px solid ${t.accent}40`, background: `${t.accent}10`,
                color: t.accent, cursor: "pointer",
              }}>⏮</button>
              <button onClick={() => setPlaying(p => !p)} style={{
                padding: "5px 14px", borderRadius: 5, fontSize: 9, fontWeight: 700,
                border: `1px solid ${playing ? t.orange + "60" : t.green + "60"}`,
                background: playing ? `${t.orange}15` : `${t.green}15`,
                color: playing ? t.orange : t.green, cursor: "pointer",
              }}>{playing ? "⏸ PAUSE" : "▶ PLAY"}</button>
              <button onClick={() => { posRef.current = 0; setPosition(0); setPlaying(false); }} style={{
                padding: "5px 10px", borderRadius: 5, fontSize: 9, fontWeight: 700,
                border: `1px solid ${t.muted}30`, background: "transparent",
                color: t.muted, cursor: "pointer",
              }}>⏹</button>
              <div style={{ flex: 1 }} />
              <button onClick={handleExport} style={{
                padding: "5px 12px", borderRadius: 5, fontSize: 8, fontWeight: 700,
                border: `1px solid ${t.green}50`, background: `${t.green}10`,
                color: t.green, cursor: "pointer",
              }}>{exported ? "✓ EXPORTED" : "📤 EXPORT"}</button>
            </div>
          </div>
        )}

        {/* Session list */}
        <div style={{
          padding: "8px 10px", borderRadius: 8,
          background: t.panel, border: `1px solid ${t.border}`,
        }}>
          <div style={{ fontSize: 8, color: t.accent, letterSpacing: "1px", fontWeight: 800, marginBottom: 6 }}>RECORDED SESSIONS</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {MOCK_SESSIONS.map(s => (
              <div
                key={s.id}
                onClick={() => setSelectedSession(s)}
                style={{
                  padding: "7px 9px", borderRadius: 6, cursor: "pointer",
                  background: selectedSession?.id === s.id ? `${t.accent}10` : "transparent",
                  border: `1px solid ${selectedSession?.id === s.id ? t.accent + "40" : t.darkBorder}`,
                  display: "flex", alignItems: "center", gap: 8,
                  transition: "all 0.2s",
                }}
              >
                <span style={{ fontSize: 9, color: t.accent, fontFamily: "monospace", fontWeight: 700 }}>{s.id}</span>
                <span style={{ fontSize: 9, color: t.text, flex: 1 }}>{s.name}</span>
                <span style={{ fontSize: 8, color: t.muted, fontFamily: "monospace" }}>{formatDuration(s.duration)}</span>
                <span style={{ fontSize: 8, color: t.muted }}>{s.size}</span>
                <span style={{ fontSize: 7, color: t.orange }}>{s.events} events</span>
                <span style={{
                  fontSize: 7, fontWeight: 700, padding: "1px 4px", borderRadius: 2,
                  color: s.status === "COMPLETE" ? t.green : t.red,
                  background: s.status === "COMPLETE" ? `${t.green}15` : `${t.red}15`,
                }}>{s.status}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

import { memo, useEffect, useRef, useState } from "react";
import Card from "../../../components/ui/Card";
import { useTheme } from "../../../context/ThemeContext";
import type { DetectedSignal } from "../types/signalAnalyzer.types";
import type { ActiveSource } from "../../../types/signalAnalyzer";
import useLiveNarrowband from "../hooks/useLiveNarrowband";
import CarrierRecordings from "./CarrierRecordings";

interface WaveformCanvasProps {
  samples: number[];
  color: string;
  height: number;
  fillAlpha?: number;
}

function WaveformCanvas({ samples, color, height, fillAlpha = 0.15 }: WaveformCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(300);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w) setWidth(Math.floor(w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    ctx.clearRect(0, 0, width, height);

    if (samples.length === 0) return;

    const mid = height / 2;
    const amp = height / 2 - 4;

    // Fill area under/over midline
    ctx.beginPath();
    ctx.moveTo(0, mid);
    samples.forEach((s, i) => {
      const x = (i / (samples.length - 1)) * width;
      const y = mid - s * amp;
      ctx.lineTo(x, y);
    });
    ctx.lineTo(width, mid);
    ctx.closePath();

    const hex = color;
    // parse hex → rgba for fill
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    ctx.fillStyle = `rgba(${r},${g},${b},${fillAlpha})`;
    ctx.fill();

    // Stroke the waveform line
    ctx.beginPath();
    samples.forEach((s, i) => {
      const x = (i / (samples.length - 1)) * width;
      const y = mid - s * amp;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.shadowColor = color;
    ctx.shadowBlur = 4;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Midline
    ctx.beginPath();
    ctx.moveTo(0, mid);
    ctx.lineTo(width, mid);
    ctx.strokeStyle = `rgba(${r},${g},${b},0.18)`;
    ctx.lineWidth = 1;
    ctx.stroke();
  }, [samples, color, width, height, fillAlpha]);

  return (
    <div ref={containerRef} style={{ width: "100%", height }}>
      <canvas
        ref={canvasRef}
        style={{
          width: "100%",
          height,
          display: "block",
          borderRadius: 4,
        }}
      />
    </div>
  );
}


function SignalWaveformPanel({signal, samples = [], source = "idle", streamId, signalRecordId}: {
  signal: DetectedSignal | null;
  samples?: number[];
  source?: ActiveSource;
  streamId?: string | number | null;
  signalRecordId?: string | number | null;
}) {
  const {theme} = useTheme();
  const local = source === "wav" || source === "streamer";
  const live = useLiveNarrowband(streamId == null ? null : String(streamId), !local);
  const displaySamples = local ? samples : live.samples;
  const audioSupported = ["WFM", "FM", "NFM", "AM"].includes(live.mode);
  return <Card style={{height: "100%", minHeight: 220, padding: 16, display: "flex", flexDirection: "column", gap: 12}}>
    <div style={{ minHeight: 21, color: signal ? undefined : theme.colors.textSecondary }}>{signal ? <>{signal.type}{" | "}{signal.frequency}</> : "No carrier selected"}</div>
    {!local && <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
      <button type="button" disabled={streamId == null || live.running} onClick={() => void live.start()}>Start live waveform</button>
      <button type="button" disabled={!live.running} onClick={live.stop}>Stop</button>
    </div>}
    {!local && live.running && <div role="status" style={{fontSize: 13, padding: "4px 8px", border: `1px solid ${theme.colors.border}`, borderRadius: 4, color:live.connected ? theme.colors.success : theme.colors.textSecondary}}>{live.connected ? "Receiving live samples" : "Connecting to live sample output..."}</div>}
    {displaySamples.length ? <>
      <div style={{color: theme.colors.textSecondary}}>{!local ? "Live I/Q samples (normalized I)" : source === "streamer" ? "Simulation samples" : "WAV samples"}</div>
      <WaveformCanvas samples={displaySamples} color="#22c55e" height={110} />
    </> : <p style={{margin: 0, fontSize: 13, color: theme.colors.textSecondary}}>{local ? "Waiting for source samples." : streamId == null ? "Select a carrier to view its live waveform." : "Start live waveform to connect to this carrier's network sample output."}</p>}
    <div style={{fontWeight: 600}}>DEMODULATED AUDIO</div>
    {!local && live.running ? <div>
      <button type="button" disabled={!audioSupported} onClick={() => void live.toggleAudio()}>{live.listening ? "Mute" : "Listen"}</button>
      <p style={{margin: "6px 0 0", fontSize: 13, color:theme.colors.textSecondary}}>{audioSupported ? `Software ${live.mode} audio from live I/Q samples.` : "Waveform is available; audio demodulation is unsupported for this mode."}</p>
    </div> : signal?.audioUrl ? <audio key={signal.id} controls src={signal.audioUrl} style={{width: "100%"}} /> :
      <p style={{margin: 0, fontSize: 13, color: theme.colors.textSecondary}}>{source === "wav" ? "WAV audio is controlled from the Signal Source panel." : source === "streamer" ? "Simulation generates analysis samples only." : "Start live waveform, then choose Listen for supported AM/FM carriers. This uses the live sample output; no recording file is required."}</p>}
    {live.error && !local && <div role="alert" style={{fontSize: 13, padding: "4px 8px", border: `1px solid ${theme.colors.danger}`, borderRadius: 4, color:theme.colors.danger}}>{live.error}</div>}
    <CarrierRecordings streamId={streamId} signalId={signalRecordId} disabled={local} />
  </Card>;
}
export default memo(SignalWaveformPanel);

import { memo, useEffect, useMemo, useRef, useState } from "react";
import Card from "../../../components/ui/Card";
import { useTheme } from "../../../context/ThemeContext";
import type { DetectedSignal } from "../types/signalAnalyzer.types";

// ---------------------------------------------------------------------------
// Mock waveform generator — produces a plausible-looking signal trace
// ---------------------------------------------------------------------------
function generateMockWaveform(signalType: string, seed: number): number[] {
  const count = 256;
  const samples: number[] = [];
  const freq = seed % 5 === 0 ? 3 : seed % 3 === 0 ? 5 : 7;
  const noise = signalType === "Unknown" ? 0.35 : 0.12;

  for (let i = 0; i < count; i++) {
    const t = i / count;
    let v = Math.sin(2 * Math.PI * freq * t);

    // Add harmonics for variety
    v += 0.3 * Math.sin(2 * Math.PI * freq * 2 * t + 0.5);
    v += 0.15 * Math.sin(2 * Math.PI * freq * 3 * t + 1.0);

    // Noise
    v += noise * (Math.random() * 2 - 1);

    // Envelope
    const env = Math.exp(-Math.pow((t - 0.5) * 2.5, 2));
    v *= 0.4 + 0.6 * env;

    samples.push(Math.max(-1, Math.min(1, v)));
  }
  return samples;
}

// Mock audio waveform — simpler squiggly line for "demodulated audio"
function generateAudioWaveform(): number[] {
  const count = 200;
  const samples: number[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / count;
    const v =
      0.5 * Math.sin(2 * Math.PI * 12 * t) +
      0.25 * Math.sin(2 * Math.PI * 27 * t + 0.8) +
      0.1 * (Math.random() * 2 - 1);
    samples.push(Math.max(-1, Math.min(1, v)));
  }
  return samples;
}

// ---------------------------------------------------------------------------
// Canvas waveform renderer
// ---------------------------------------------------------------------------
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

interface DemodulatedAudioCardProps {
  durationMs?: number;
}

function DemodulatedAudioCard({ durationMs }: DemodulatedAudioCardProps) {
  const { theme } = useTheme();
  const [isPlaying, setIsPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const timerRef = useRef<number | null>(null);

  // durationMs is in milliseconds. Convert to seconds. Default to 10s.
  const DURATION = durationMs ? durationMs / 1000 : 10;

  const audioSamples = useMemo(() => generateAudioWaveform(), []);

  // Reset audio when durationMs/signal changes
  useEffect(() => {
    setElapsed(0);
    setIsPlaying(false);
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, [durationMs]);

  const handlePlayPause = () => {
    if (isPlaying) {
      if (timerRef.current) window.clearInterval(timerRef.current);
      setIsPlaying(false);
    } else {
      if (elapsed >= DURATION) setElapsed(0);
      setIsPlaying(true);
      timerRef.current = window.setInterval(() => {
        setElapsed((prev) => {
          if (prev >= DURATION) {
            window.clearInterval(timerRef.current!);
            setIsPlaying(false);
            return DURATION;
          }
          return prev + 0.1;
        });
      }, 100);
    }
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, []);

  const fmtTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  };

  const progressPct = (elapsed / DURATION) * 100;

  return (
    <div
      style={{
        marginTop: 12,
        padding: "12px 14px",
        borderRadius: theme.radius.sm,
        border: `1px solid ${theme.colors.border}`,
        background: theme.colors.surfaceAlt,
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      {/* Title row */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <span
          style={{
            fontWeight: 600,
            fontSize: "11px",
            color: theme.colors.textPrimary,
            fontFamily: theme.typography.fontFamily,
            letterSpacing: "0.3px",
            textTransform: "uppercase" as const,
          }}
        >
          Demodulated Audio
        </span>
        {/* Speaker icon */}
        <span style={{ fontSize: "1rem", color: theme.colors.textSecondary }}>🔊</span>
      </div>

      {/* Waveform strip */}
      <WaveformCanvas samples={audioSamples} color={theme.colors.primary} height={36} fillAlpha={0.1} />

      {/* Progress bar */}
      <div
        style={{
          height: 3,
          background: theme.colors.border,
          borderRadius: 2,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            height: "100%",
            width: `${progressPct}%`,
            background: theme.colors.primary,
            transition: "width 0.1s linear",
            borderRadius: 2,
          }}
        ></div>
      </div>

      {/* Controls row */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
        }}
      >
        {/* Play / Pause button */}
        <button
          type="button"
          onClick={handlePlayPause}
          style={{
            width: 32,
            height: 32,
            borderRadius: "50%",
            border: "none",
            background: theme.colors.primary,
            color: "#ffffff",
            fontSize: "0.95rem",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            boxShadow: `0 0 8px ${theme.colors.primary}80`,
            transition: "all 0.2s ease",
          }}
          aria-label={isPlaying ? "Pause audio" : "Play audio"}
        >
          {isPlaying ? "⏸" : "▶"}
        </button>

        {/* Time display */}
        <span
          style={{
            fontFamily: "monospace",
            fontSize: "12px",
            color: theme.colors.textSecondary,
          }}
        >
          {fmtTime(elapsed)}
        </span>
        <span style={{ fontSize: "11px", color: theme.colors.textSecondary, fontFamily: theme.typography.fontFamily }}>
          /
        </span>
        <span
          style={{
            fontFamily: "monospace",
            fontSize: "12px",
            color: theme.colors.textSecondary,
          }}
        >
          {fmtTime(DURATION)}
        </span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------
interface Props {
  signal: DetectedSignal | null;
}

function SignalWaveformPanel({ signal }: Props) {
  const { theme } = useTheme();

  const waveformSamples = useMemo(() => {
    if (!signal) return generateMockWaveform("Unknown", 1);
    const sigType = signal.type || signal.modulation || "Unknown";
    const sigId = parseInt(String(signal.id || "1"), 10) || 1;
    return generateMockWaveform(sigType, sigId);
  }, [signal]);

  const sigType = signal?.type || signal?.modulation || "";
  const waveColor = signal
    ? sigType === "Drone Signal"
      ? "#a855f7"
      : sigType.includes("UHF") || sigType.includes("VHF")
      ? "#00e5ff"
      : sigType === "TETRA"
      ? "#22c55e"
      : "#22c55e"
    : "#22c55e";

  return (
    <Card
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        maxHeight: "100%",
        padding: "16px",
        overflow: "hidden",
      }}
    >
      {/* Header */}
      <div
        style={{
          fontWeight: 600,
          fontSize: "15px",
          color: theme.colors.primary,
          fontFamily: theme.typography.fontFamily,
          letterSpacing: "0.8px",
          textTransform: "uppercase" as const,
          marginBottom: 12,
          flexShrink: 0,
          borderBottom: `1px solid ${theme.colors.border}`,
          paddingBottom: 8,
        }}
      >
        Signal Waveform
      </div>

      {/* Waveform area */}
      <div
        style={{
          overflow: "hidden",
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          gap: 6,
        }}
      >
        {/* Signal label */}
        {signal && (
          <div
            style={{
              fontSize: "12px",
              color: theme.colors.textSecondary,
              fontFamily: theme.typography.fontFamily,
              marginBottom: 4,
            }}
          >
            <span style={{ color: waveColor, fontWeight: 700 }}>{signal.type}</span>
            {" · "}
            <span style={{ fontFamily: "monospace" }}>{signal.frequency}</span>
            {" · "}
            <span>{signal.modulation}</span>
          </div>
        )}

        {/* Grid lines backdrop */}
        <div
          style={{
            position: "relative",
            background: "rgba(0,0,0,0.3)",
            borderRadius: 6,
            border: `1px solid ${theme.colors.border}`,
            padding: "8px 4px",
          }}
        >
          {/* Horizontal grid lines */}
          {[0, 25, 50, 75, 100].map((pct) => (
            <div
              key={pct}
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: `${pct}%`,
                borderTop:
                  pct === 50
                    ? `1px solid rgba(255,255,255,0.15)`
                    : `1px solid rgba(255,255,255,0.05)`,
                pointerEvents: "none",
              }}
            />
          ))}
          <WaveformCanvas
            samples={waveformSamples}
            color={waveColor}
            height={110}
            fillAlpha={0.12}
          />
        </div>

        {/* Frequency / strength info row */}
        {/* {signal && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 8,
              marginTop: 4,
            }}
          >
            {[
              { label: "Frequency", value: signal.frequency },
              { label: "Strength", value: signal.strength },
              { label: "Bandwidth", value: signal.bandwidth },
              { label: "Modulation", value: signal.modulation },
            ].map(({ label, value }) => (
              <div
                key={label}
                style={{
                  padding: "4px 8px",
                  borderRadius: 4,
                  background: "rgba(0,0,0,0.2)",
                  border: `1px solid ${theme.colors.border}`,
                }}
              >
                <div
                  style={{
                    fontSize: "0.68rem",
                    color: theme.colors.textSecondary,
                    marginBottom: 1,
                  }}
                >
                  {label}
                </div>
                <div
                  style={{
                    fontSize: "0.77rem",
                    fontWeight: 700,
                    color: theme.colors.textPrimary,
                    fontFamily: "monospace",
                  }}
                >
                  {value}
                </div>
              </div>
            ))}
          </div>
        )} */}

        {/* Demodulated Audio sub-section */}
        <DemodulatedAudioCard durationMs={signal?.audioDurationMs} />
      </div>
    </Card>
  );
}

export default memo(SignalWaveformPanel);

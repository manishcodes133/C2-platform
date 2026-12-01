import { getWsBaseUrl } from "../../api/endpoints";
import { wavCenterFrequencyMhz } from "../../modules/signal-analyzer/wavFile";
import { useState, useCallback, useRef, useMemo, useEffect, type ReactNode } from "react";
import { AlertTriangle, Check, Info, Loader, Pause, Play, Square, X, type LucideIcon } from "lucide-react";
import Card from "../ui/Card";
import { useTheme } from "../../context/ThemeContext";
import { formatBytes } from "./utils";
import { computeSpectrum, getNumber } from "./signalProcessing";
import * as signalAnalyzerApi from "../../api/signalAnalyzer";
import {
  StreamPacket,
  StreamStats,
  SignalData,
  WindowType,
  ActiveSource,
  LiveState,
  WavState,
  SignalChunk,
} from "../../types/signalAnalyzer";

// -----------------------------------------------------------------------------
// Constants
// -----------------------------------------------------------------------------
const STREAM_BUFFER_LIMIT = 100;
const STREAM_TABLE_ROWS = 20;
const DEFAULT_POWER_MIN = -120;
const DEFAULT_POWER_MAX = -20;

const WINDOW_OPTIONS: { value: WindowType; label: string }[] = [
  { value: "hann", label: "Hann" },
  { value: "hamming", label: "Hamming" },
  { value: "blackman", label: "Blackman" },
  { value: "rectangular", label: "Rectangular" },
];

const PLAYBACK_SPEEDS = [0.25, 0.5, 1, 2, 4];

// -----------------------------------------------------------------------------
// Inline banner
// -----------------------------------------------------------------------------
function Banner({
  type,
  message,
}: {
  type: "error" | "warning" | "success" | "info";
  message: string;
}) {
  const { theme } = useTheme();
  const colorMap = {
    error: theme.colors.danger,
    warning: theme.colors.warning,
    success: theme.colors.success,
    info: theme.colors.info,
  };
  const iconMap: Record<typeof type, LucideIcon> = { error: X, warning: AlertTriangle, success: Check, info: Info };
  const BannerIcon = iconMap[type];
  const color = colorMap[type];
  return (
    <div
      style={{
        padding: theme.spacing.sm,
        backgroundColor: `${color}15`,
        border: `1px solid ${color}`,
        borderRadius: theme.radius.sm,
        color,
        fontSize: "0.88em",
        display: "flex",
        gap: theme.spacing.sm,
        alignItems: "center",
      }}
    >
      <span style={{ display: "inline-flex" }} aria-hidden="true"><BannerIcon size={14} strokeWidth={2.5} /></span>
      <span>{message}</span>
    </div>
  );
}

/** Compact status marker: a dot for idle/active, a loader icon while pending, a cross on failure. */
function StatusMark({ variant, color }: { variant: "idle" | "active" | "pending" | "failed"; color: string }) {
  if (variant === "pending") return <Loader size={12} color={color} aria-hidden="true" />;
  if (variant === "failed") return <X size={12} color={color} strokeWidth={3} aria-hidden="true" />;
  return <span aria-hidden="true" style={{ display: "inline-block", width: 10, height: 10, borderRadius: "50%", boxSizing: "border-box", border: `2px solid ${color}`, background: variant === "active" ? color : "transparent" }} />;
}

/** Icon followed by a text label; the text keeps the button's accessible name. */
const withIcon = (Icon: LucideIcon, label: ReactNode) => <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Icon size={14} aria-hidden="true" />{label}</span>;

// -----------------------------------------------------------------------------
// Modulation Detection Helper
// -----------------------------------------------------------------------------
const detectModulation = (samples: Float32Array, sampleRate: number): string => {
  // Enhanced modulation detection with more realistic thresholds
  const N = samples.length;

  // Calculate signal statistics
  let mean = 0;
  let variance = 0;
  let maxAbs = 0;
  for (let i = 0; i < N; i++) {
    const val = samples[i];
    mean += val;
    variance += val * val;
    maxAbs = Math.max(maxAbs, Math.abs(val));
  }
  mean /= N;
  variance /= N;

  // Enhanced heuristics for modulation detection
  const stdDev = Math.sqrt(variance);
  const zeroCrossings = countZeroCrossings(samples);
  const peakToRms = calculatePeakToRMS(samples);
  const zeroCrossingRate = zeroCrossings / N;

  // Normalize values for better detection
  const normalizedStdDev = stdDev / (maxAbs || 1);
  const normalizedMean = Math.abs(mean) / (maxAbs || 1);

  // FSK: Multiple frequency levels, moderate zero-crossing rate
  const amplitudeLevels = countAmplitudeLevels(samples);
  const hasDiscreteLevels = amplitudeLevels >= 3 && amplitudeLevels <= 10;

  if (hasDiscreteLevels && zeroCrossingRate >= 0.01 && zeroCrossingRate <= 0.3) {
    return "FSK";
  }

  // PSK: Phase discontinuities, relatively constant amplitude
  const phaseChanges = detectPhaseChanges(samples);
  const hasPhaseShifts = phaseChanges >= N * 0.02 && phaseChanges <= N * 0.3;

  if (hasPhaseShifts && peakToRms <= 4 && normalizedStdDev >= 0.1) {
    return "PSK";
  }

  // FM: High zero-crossing rate, high peak-to-RMS ratio
  if (zeroCrossingRate >= 0.08 && peakToRms >= 2.5) {
    return "FM";
  }

  // AM: Moderate zero-crossing rate, clear envelope variation
  if (zeroCrossingRate >= 0.03 && zeroCrossingRate <= 0.25 && normalizedStdDev >= 0.15) {
    return "AM";
  }

  // Fallback: Use a simple heuristic based on signal characteristics
  // This ensures we get some modulation types for testing
  if (normalizedStdDev > 0.2) {
    return "AM"; // Signals with high variation are likely AM
  } else if (zeroCrossingRate > 0.1) {
    return "FM"; // High frequency signals are likely FM
  } else if (amplitudeLevels > 2) {
    return "FSK"; // Multiple levels suggest FSK
  } else if (phaseChanges > 0) {
    return "PSK"; // Any phase changes suggest PSK
  }

  // Default to None for unclear signals
  return "None";
};

const countZeroCrossings = (samples: Float32Array): number => {
  let crossings = 0;
  for (let i = 1; i < samples.length; i++) {
    if ((samples[i - 1] * samples[i]) < 0) {
      crossings++;
    }
  }
  return crossings;
};

const calculatePeakToRMS = (samples: Float32Array): number => {
  let sumSquares = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i]);
    sumSquares += abs * abs;
    if (abs > peak) peak = abs;
  }
  const rms = Math.sqrt(sumSquares / samples.length);
  return peak / (rms || 0.001); // Prevent division by zero
};

const countAmplitudeLevels = (samples: Float32Array): number => {
  // Count distinct amplitude levels for FSK detection with improved sensitivity
  const threshold = 0.05; // Lower threshold for better detection
  const levels = new Set<number>();

  for (let i = 0; i < samples.length; i++) {
    const roundedLevel = Math.round(samples[i] / threshold) * threshold;
    levels.add(Math.abs(roundedLevel));
  }

  return levels.size;
};

const detectPhaseChanges = (samples: Float32Array): number => {
  // Detect phase changes for PSK detection
  let phaseChanges = 0;
  const windowSize = Math.min(32, Math.floor(samples.length / 10));

  for (let i = windowSize; i < samples.length - windowSize; i++) {
    const prevWindow = samples.slice(i - windowSize, i);
    const currWindow = samples.slice(i, i + windowSize);

    const prevPhase = calculateWindowPhase(prevWindow);
    const currPhase = calculateWindowPhase(currWindow);

    const phaseDiff = Math.abs(currPhase - prevPhase);
    if (phaseDiff > Math.PI / 4) {
      phaseChanges++;
    }
  }

  return phaseChanges;
};

const calculateWindowPhase = (window: Float32Array): number => {
  // Calculate phase of a window using Hilbert transform approximation
  let sumI = 0;
  let sumQ = 0;

  for (let i = 1; i < window.length; i++) {
    // Simple Hilbert transform using 90-degree phase shift
    sumI += window[i] * Math.cos(2 * Math.PI * i / window.length);
    sumQ += window[i] * Math.sin(2 * Math.PI * i / window.length);
  }

  return Math.atan2(sumQ, sumI);
};

// -----------------------------------------------------------------------------
// Live Tab
// -----------------------------------------------------------------------------
function LiveTab({
  deviceConnected,
  onStart,
  onChunk,
  onSpectrumUpdate,
  onWaterfallUpdate,
  onStop,
  disabled,
  onWebSocketMessage,
}: {
  deviceConnected?: boolean | null;
  onStart: () => void;
  onChunk: (chunk: SignalChunk) => void;
  onSpectrumUpdate?: (spectrum: SignalData) => void;
  onWaterfallUpdate?: (rows: number[][]) => void;
  onStop: () => void;
  disabled: boolean;
  onWebSocketMessage?: (type: string, data: any) => void;
}) {
  const { theme } = useTheme();
  const [liveState, setLiveState] = useState<LiveState>("idle");
  const [ip, setIp] = useState("");
  const [port, setPort] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    signalAnalyzerApi.getDecodioConfig()
      .then((res) => {
        if (!mounted) return;
        if (res.data?.host) setIp(res.data.host);
        if (res.data?.port) setPort(String(res.data.port));
      })
      .catch(() => { });
    return () => { mounted = false; };
  }, []);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const isExplicitStopRef = useRef(false);
  const ownsConnectionRef = useRef(false);
  const reconnectAttemptsRef = useRef(0);
  const maxReconnectAttempts = 5;
  const waterfallRowsRef = useRef<number[][]>([]);

  useEffect(() => {
    if (deviceConnected == null || isExplicitStopRef.current) return;
    if (deviceConnected) {
      setLiveState("connected");
      setError(null);
    } else {
      setLiveState(previous => previous === "connecting" ? previous : "failed");
    }
  }, [deviceConnected]);

  const stopWebSocket = useCallback(() => {
    if (wsRef.current) {
      const socket = wsRef.current;
      socket.onclose = null; socket.onerror = null; socket.onmessage = null; socket.onopen = null;
      try { socket.close(); } catch { /* ignore */ }
      wsRef.current = null;
    }
    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const connectWebSocket = useCallback(() => {
    if (disabled) return;
    setError(null);

    // Clean up any existing WebSocket and reconnect timer
    stopWebSocket();

    const token = localStorage.getItem("token") || "";
    const wsProto = window.location.protocol === "https:" ? "wss" : "ws";
    const wsUrl = `${getWsBaseUrl()}/signal/stream?token=${encodeURIComponent(token)}`;

    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setLiveState("connected");
        onStart();
        reconnectAttemptsRef.current = 0;
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data as string) as any;
          if (onWebSocketMessage) {
            onWebSocketMessage(data.type, data);
          }

          if (data?.type === "fft_data") {
            const spectrum: SignalData = {
              frequencies: data.frequencies,
              power: data.powers,
              sampleRate: 1024,
            };
            if (onSpectrumUpdate) {
              onSpectrumUpdate(spectrum);
            }
            const updated = [data.powers, ...waterfallRowsRef.current].slice(0, 200);
            waterfallRowsRef.current = updated;
            if (onWaterfallUpdate) {
              onWaterfallUpdate(updated);
            }
          } else if (data?.type === "waterfall_data") {
            const updated = [data.powers, ...waterfallRowsRef.current].slice(0, 200);
            waterfallRowsRef.current = updated;
            if (onWaterfallUpdate) {
              onWaterfallUpdate(updated);
            }
          } else if (data?.type === "signal_record") {
            const chunk: SignalChunk = {
              samples: new Float32Array(),
              sampleRate: 1024,
              timestamp: Date.now(),
              centerFrequency: data.record?.frequency_hz,
              modulation: data.record?.modulation,
              source: "live",
            };
            onChunk(chunk);
          } else if (data?.type === "receiver_status" && data?.status === "OFFLINE") {
            console.warn(`[LiveTab] Receiver session became OFFLINE: ${data?.receiver_id}`);
            stopWebSocket();
            setLiveState("failed");
            setError("Receiver connection timed out or went offline.");
          }
        } catch { /* ignore */ }
      };

      ws.onerror = () => {
        if (liveState === "connecting") {
          setLiveState("failed");
          setError("Failed to establish WebSocket connection.");
        }
      };

      ws.onclose = () => {
        if (isExplicitStopRef.current) {
          setLiveState("idle");
          isExplicitStopRef.current = false;
        } else {
          if (reconnectAttemptsRef.current < maxReconnectAttempts) {
            setLiveState("reconnecting");
            reconnectAttemptsRef.current += 1;
            console.warn(`[LiveTab] WS closed. Reconnecting ${reconnectAttemptsRef.current}/${maxReconnectAttempts}...`);
            reconnectTimerRef.current = window.setTimeout(() => {
              connectWebSocket();
            }, 3000);
          } else {
            setLiveState("failed");
            setError("Lost connection to backend server.");
          }
        }
      };
    } catch {
      setLiveState("failed");
    }
  }, [disabled, onChunk, onSpectrumUpdate, onWaterfallUpdate, liveState, stopWebSocket, onStart]);

  const handleConnect = useCallback(async () => {
    if (disabled) return;
    setError(null);
    setLiveState("connecting");
    isExplicitStopRef.current = false;
    reconnectAttemptsRef.current = 0;

    try {
      if (!ip.trim() || !Number.isInteger(Number(port)) || Number(port) < 1 || Number(port) > 65534) throw new Error("Enter a host and control port between 1 and 65534.");
      await signalAnalyzerApi.liveConnect({ host: ip.trim(), port: Number(port), connection_type: "decodio" });
      ownsConnectionRef.current = true;
      connectWebSocket();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to connect live device to backend.");
      setLiveState("failed");
    }
  }, [disabled, ip, port, connectWebSocket]);

  const handleStop = useCallback(async () => {
    isExplicitStopRef.current = true;
    stopWebSocket();
    try {
      await signalAnalyzerApi.liveDisconnect();
    } catch {
      setError("Unable to stop the live connection. Retry Stop.");
      return;
    }
    setLiveState("idle");
    onStop();
  }, [stopWebSocket, onStop]);

  useEffect(() => {
    return () => {
      isExplicitStopRef.current = true;
      stopWebSocket();
    };
  }, [stopWebSocket]);

  const isConnectingOrConnected =
    liveState === "connecting" || liveState === "connected" || liveState === "reconnecting";

  const statusConfig = {
    idle: { color: theme.colors.textSecondary, icon: <StatusMark variant="idle" color={theme.colors.textSecondary} />, text: "Disconnected" },
    connecting: { color: theme.colors.warning, icon: <StatusMark variant="pending" color={theme.colors.warning} />, text: `Connecting to ${ip}:${port}...` },
    connected: { color: theme.colors.success, icon: <StatusMark variant="active" color={theme.colors.success} />, text: `Connected — streaming session active` },
    reconnecting: { color: theme.colors.warning, icon: <StatusMark variant="pending" color={theme.colors.warning} />, text: `Connection lost — reconnecting...` },
    failed: { color: theme.colors.danger, icon: <StatusMark variant="failed" color={theme.colors.danger} />, text: `Error` },
  };

  const status = statusConfig[liveState];

  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: theme.spacing.lg, rowGap: theme.spacing.sm }}>
      <div style={{ display: "contents" }}>
        <div style={{ display: "contents" }}>
          <div style={{ display: "flex", alignItems: "center", gap: theme.spacing.sm }}>
            <span style={{ fontSize: "0.9em", fontWeight: 600, color: theme.colors.textPrimary }}>
              IP:
            </span>
            <input
              value={ip}
              onChange={(e) => setIp(e.target.value)}
              disabled={isConnectingOrConnected || disabled}
              placeholder="Host or IP"
              aria-label="Device IP"
              style={{
                padding: theme.spacing.xs,
                border: `1px solid ${theme.colors.textSecondary}66`,
                borderRadius: theme.radius.sm,
                background: theme.colors.surfaceAlt,
                color: theme.colors.textPrimary,
                fontSize: "0.9em",
                width: 140,
                opacity: isConnectingOrConnected || disabled ? 0.5 : 1,
                outline: "none",
              }}
            />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: theme.spacing.sm }}>
            <span style={{ fontSize: "0.9em", fontWeight: 600, color: theme.colors.textPrimary }}>
              Port:
            </span>
            <input
              value={port}
              onChange={(e) => setPort(e.target.value)}
              disabled={isConnectingOrConnected || disabled}
              placeholder="Port"
              aria-label="Device port"
              style={{
                padding: theme.spacing.xs,
                border: `1px solid ${theme.colors.textSecondary}66`,
                borderRadius: theme.radius.sm,
                background: theme.colors.surfaceAlt,
                color: theme.colors.textPrimary,
                fontSize: "0.9em",
                width: 80,
                opacity: isConnectingOrConnected || disabled ? 0.5 : 1,
                outline: "none",
              }}
            />
          </div>
        </div>
      </div>

      <div style={{ display: "flex", gap: theme.spacing.sm, alignItems: "center", flexWrap: "wrap" }}>
        <button
          type="button"
          onClick={handleConnect}
          disabled={isConnectingOrConnected || disabled}
          style={{
            padding: `6px 16px`,
            backgroundColor: isConnectingOrConnected || disabled ? theme.colors.surfaceAlt : theme.colors.primary,
            color: isConnectingOrConnected || disabled ? theme.colors.textSecondary : "#ffffff",
            border: isConnectingOrConnected || disabled ? `1px solid ${theme.colors.border}` : "none",
            borderRadius: theme.radius.md,
            cursor: isConnectingOrConnected || disabled ? "not-allowed" : "pointer",
            fontSize: "0.9em",
            fontWeight: 700,
            transition: "all 0.2s ease",
          }}
        >
          {liveState === "connecting" ? "Connecting..." : liveState === "reconnecting" ? "Reconnecting..." : "Connect"}
        </button>

        <button
          type="button"
          onClick={handleStop}
          disabled={liveState === "idle"}
          style={{
            padding: `6px 16px`,
            backgroundColor: theme.colors.surfaceAlt,
            color: liveState === "idle" ? theme.colors.textSecondary : theme.colors.danger,
            border: `1px solid ${liveState === "idle" ? theme.colors.border : theme.colors.danger}`,
            borderRadius: theme.radius.md,
            cursor: liveState === "idle" ? "not-allowed" : "pointer",
            fontSize: "0.9em",
            fontWeight: 700,
            transition: "all 0.2s ease",
          }}
        >
          Stop
        </button>

        {liveState === "failed" && (
          <button
            type="button"
            onClick={handleConnect}
            disabled={disabled}
            style={{
              padding: `6px 16px`,
              backgroundColor: theme.colors.surfaceAlt,
              color: theme.colors.warning,
              border: `1px solid ${theme.colors.warning}`,
              borderRadius: theme.radius.md,
              cursor: "pointer",
              fontSize: "0.9em",
              fontWeight: 700,
              transition: "all 0.2s ease",
            }}
          >
            Retry
          </button>
        )}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: theme.spacing.sm }}>
        <span style={{ color: status.color, fontWeight: 800 }}>{status.icon}</span>
        <span style={{ fontSize: "0.9em", color: status.color }}>{status.text}</span>
      </div>

      {deviceConnected === false && liveState !== "connecting" && <div style={{ flexBasis: "100%" }}><Banner type="warning" message="Device offline. The backend will retry automatically; local analysis and stored records remain available." /></div>}
      {error && <div style={{ flexBasis: "100%" }}><Banner type="error" message={error} /></div>}
    </div>
  );
}

// -----------------------------------------------------------------------------
// WAV Tab
// -----------------------------------------------------------------------------
function WavTab({
  onChunk,
  onStop,  // Added to notify parent when WAV source is stopped
  disabled,
}: {
  onChunk: (chunk: SignalChunk) => void;
  onStop: () => void; // Added to notify parent when WAV source is stopped
  disabled: boolean;
}) {
  const { theme } = useTheme();
  const [wavState, setWavState] = useState<WavState>("idle");
  const [fileName, setFileName] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [sampleRate, setSampleRate] = useState(0);
  const [fileSize, setFileSize] = useState(0);
  const [centerFreq, setCenterFreq] = useState("");
  const [speed, setSpeed] = useState(1);
  const [position, setPosition] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const audioBufferRef = useRef<AudioBuffer | null>(null);
  const playbackContextRef = useRef<AudioContext | null>(null);
  const playbackSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const samplesRef = useRef<Float32Array | null>(null);
  const playTimerRef = useRef<number | null>(null);
  const chunkIndexRef = useRef(0);
  const isCancelledRef = useRef(false); // To handle cleanup during playback
  const playbackAttemptRef = useRef(0);
  const CHUNK_SIZE = 1024;

  const stopPlayback = useCallback(() => {
    try { playbackSourceRef.current?.stop(); } catch {}
    playbackSourceRef.current = null;
    void playbackContextRef.current?.close();
    playbackContextRef.current = null;
    if (playTimerRef.current) {
      window.clearInterval(playTimerRef.current);
      playTimerRef.current = null;
    }
  }, []);

  const handleFileUpload = useCallback(async (file: File) => {
    setError(null);
    if (!file.name.toLowerCase().endsWith(".wav")) {
      setError("Invalid file. Only WAV format is supported.");
      return;
    }

    try {
      const arrayBuffer = await file.arrayBuffer();
      const audioCtx = new AudioContext();
      const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer).finally(() => audioCtx.close());

      // Try center freq from filename — e.g. gqrx_20240101_433500000_2400000.wav
      setCenterFreq(wavCenterFrequencyMhz(file.name) ?? "");

      audioBufferRef.current = audioBuffer;
      samplesRef.current = audioBuffer.getChannelData(0);
      setFileName(file.name);
      setDuration(audioBuffer.duration);
      setSampleRate(audioBuffer.sampleRate);
      setFileSize(file.size);
      setPosition(0);
      chunkIndexRef.current = 0;
      setWavState("loaded");


    } catch {
      setError("WAV file can't be decoded. File may be corrupt.");
    }
  }, []);

  const handlePlay = useCallback(async () => {
    if (disabled) return;
    if (!samplesRef.current) return;
    if (!centerFreq.trim() || !Number.isFinite(Number(centerFreq)) || Number(centerFreq) < 0) {
      setError("Give Center frequency value before playback.");
      return;
    }
    setError(null);
    const attempt = ++playbackAttemptRef.current;
    isCancelledRef.current = false;
    setWavState("playing");
    if (isCancelledRef.current) return;
    if (wavState !== "paused") {               // If not resuming from pause, reset to start
      chunkIndexRef.current = 0;
      setPosition(0);
    }
    stopPlayback();
    try {
    const playbackContext = new AudioContext();
    playbackContextRef.current = playbackContext;
    await playbackContext.resume();
    if (isCancelledRef.current || attempt !== playbackAttemptRef.current) {
      if (playbackContext.state !== "closed") void playbackContext.close();
      return;
    }
    const source = playbackContext.createBufferSource();
    source.buffer = audioBufferRef.current;
    source.playbackRate.value = speed;
    source.connect(playbackContext.destination);
    source.start(0, chunkIndexRef.current * CHUNK_SIZE / sampleRate);
    playbackSourceRef.current = source;
    setWavState("playing");

    const samples = samplesRef.current;
    const totalChunks = Math.ceil(samples.length / CHUNK_SIZE);
    const intervalMs = (CHUNK_SIZE / sampleRate) * 1000 / speed;

    playTimerRef.current = window.setInterval(() => {
      if (isCancelledRef.current) {          // Check if playback was stopped during async operations
        isCancelledRef.current = false;
        return;
      }
      const idx = chunkIndexRef.current;
      if (idx >= totalChunks) {
        stopPlayback();
        setPosition(samples.length / sampleRate);
        setWavState("finished");
        onStop();
        return;
      }

      const start = idx * CHUNK_SIZE;
      const chunk = samples.slice(start, start + CHUNK_SIZE);
      const cf = parseFloat(centerFreq) * 1e6;

      const signalChunk: SignalChunk = {
        samples: chunk,
        sampleRate,
        timestamp: Date.now(),
        centerFrequency: Number.isFinite(cf) ? cf : undefined,
        modulation: detectModulation(chunk, sampleRate), // Add modulation detection
        source: "wav",
      };

      onChunk(signalChunk);
      chunkIndexRef.current += 1;
      setPosition(Math.min(samples.length, chunkIndexRef.current * CHUNK_SIZE) / sampleRate);
    }, intervalMs);
    } catch {
      if (attempt !== playbackAttemptRef.current) return;
      stopPlayback(); setWavState("loaded"); setError("Unable to start audio playback. Try Play again."); onStop();
    }
  }, [disabled, centerFreq, sampleRate, speed, onChunk, stopPlayback, wavState, onStop]); // Added WavState to dependencies to reset position when starting new playback

  const handlePause = useCallback(async () => {
    playbackAttemptRef.current += 1;
    isCancelledRef.current = true; // Set flag to prevent next chunk from playing
    stopPlayback();
    setWavState("paused");
  }, [stopPlayback]);

  const handleStop = useCallback(async () => {
    playbackAttemptRef.current += 1;
    isCancelledRef.current = true;
    stopPlayback();
    chunkIndexRef.current = 0;
    setPosition(0);
    setWavState(audioBufferRef.current ? "loaded" : "idle");
    onStop(); // Added to notify parent when WAV source is stopped
  }, [stopPlayback, onStop]);

  useEffect(() => {
    return () => { playbackAttemptRef.current += 1; isCancelledRef.current = true; stopPlayback(); };
  }, [stopPlayback]);

  const progressPct = duration > 0 ? (position / duration) * 100 : 0;

  return (
    <div style={{ display: "grid", gap: theme.spacing.md }}>
      {/* Banner intentionally hidden when another source is active */}

      <div style={{ fontSize: "0.85em", color: theme.colors.textSecondary }}>WAV analysis and playback run locally in this browser.</div>
      {/* Upload area */}
      {wavState === "idle" && (
        <label
          onDragOver={event => { event.preventDefault(); }}
          onDrop={event => { event.preventDefault(); if (disabled) return; const file = event.dataTransfer.files[0]; if (file) void handleFileUpload(file); }}
          style={{
            position: "relative",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: theme.spacing.sm,
            padding: theme.spacing.lg,
            border: `2px dashed ${disabled ? theme.colors.border : theme.colors.primary}`,
            borderRadius: theme.radius.md,
            cursor: disabled ? "not-allowed" : "pointer",
            opacity: disabled ? 0.5 : 1,
            color: theme.colors.textSecondary,
            fontSize: "0.9em",
          }}
        >
          <span style={{ fontSize: "1.8em" }}>📁</span>
          <span>drop or browse WAV file here</span>
          <input
            type="file"
            accept=".wav"
            disabled={disabled}
            aria-label="Choose WAV file"
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: disabled ? "not-allowed" : "pointer" }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFileUpload(file);
            }}
          />
        </label>
      )}

      {/* File info */}
      {wavState !== "idle" && fileName && (
        <div
          style={{
            padding: theme.spacing.sm,
            backgroundColor: theme.colors.surfaceAlt,
            borderRadius: theme.radius.sm,
            border: `1px solid ${theme.colors.border}`,
            fontSize: "0.88em",
            display: "grid",
            gap: 4,
          }}
        >
          <div style={{ fontWeight: 700, color: theme.colors.textPrimary }}>📄 {fileName}</div>
          <div style={{ color: theme.colors.textSecondary }}>
            Duration: {duration.toFixed(2)}s &nbsp;|&nbsp;
            Sample Rate: {sampleRate.toLocaleString()} Hz &nbsp;|&nbsp;
            Size: {formatBytes(fileSize)}
          </div>
        </div>
      )}

      {/* Center freq input */}
      {wavState !== "idle" && (
        <div style={{ display: "flex", alignItems: "center", gap: theme.spacing.sm }}>
          <span style={{ fontSize: "0.9em", fontWeight: 600, color: theme.colors.textPrimary, minWidth: 120 }}>
            Center Freq (MHz):
          </span>
          <input
            value={centerFreq}
            onChange={(e) => setCenterFreq(e.target.value)}
            disabled={wavState === "playing"}
            placeholder="e.g. 433.5"
            style={{
              padding: theme.spacing.xs,
              border: `1px solid ${!centerFreq.trim() ? theme.colors.warning : theme.colors.border}`,
              borderRadius: theme.radius.sm,
              background: theme.colors.surfaceAlt,
              color: theme.colors.textPrimary,
              fontSize: "0.9em",
              width: 120,
              opacity: wavState === "playing" ? 0.6 : 1,
              outline: "none",
            }}
          />
          {!centerFreq.trim() && (
            <span style={{ fontSize: "0.8em", color: theme.colors.warning }}>Required</span>
          )}
        </div>
      )}

      {/* Speed selector */}
      {wavState !== "idle" && (
        <div style={{ display: "flex", alignItems: "center", gap: theme.spacing.sm }}>
          <span style={{ fontSize: "0.9em", fontWeight: 600, color: theme.colors.textPrimary, minWidth: 120 }}>
            Playback Speed:
          </span>
          <select
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            disabled={wavState === "playing"}
            style={{
              padding: theme.spacing.xs,
              border: `1px solid ${theme.colors.border}`,
              borderRadius: theme.radius.sm,
              background: theme.colors.surfaceAlt,
              color: theme.colors.textPrimary,
              fontSize: "0.9em",
              opacity: wavState === "playing" ? 0.6 : 1,
              outline: "none",
            }}
          >
            {PLAYBACK_SPEEDS.map((s) => (
              <option key={s} value={s}>{s}x</option>
            ))}
          </select>
        </div>
      )}

      {/* Progress bar */}
      {(wavState === "playing" || wavState === "paused" || wavState === "finished") && (
        <div style={{ display: "grid", gap: 4 }}>
          <div
            style={{
              height: 8,
              backgroundColor: theme.colors.surfaceAlt,
              borderRadius: 4,
              overflow: "hidden",
              border: `1px solid ${theme.colors.border}`,
            }}
          >
            <div
              style={{
                height: "100%",
                width: `${progressPct}%`,
                backgroundColor: theme.colors.primary,
                transition: "width 0.3s ease",
                borderRadius: 4,
              }}
            />
          </div>
          <div style={{ fontSize: "0.8em", color: theme.colors.textSecondary, textAlign: "right" }}>
            {position.toFixed(1)}s / {duration.toFixed(1)}s
          </div>
        </div>
      )}

      {/* Playback buttons */}
      {wavState !== "idle" && (
        <div style={{ display: "flex", gap: theme.spacing.sm, flexWrap: "wrap", alignItems: "center" }}>
          {(wavState === "loaded" || wavState === "paused" || wavState === "finished") && (
            <button
              type="button"
              onClick={handlePlay}
              disabled={disabled}
              style={{
                padding: `6px 16px`,
                backgroundColor: disabled ? theme.colors.surfaceAlt : theme.colors.primary,
                color: disabled ? theme.colors.textSecondary : "#ffffff",
                border: disabled ? `1px solid ${theme.colors.border}` : "none",
                borderRadius: theme.radius.md,
                cursor: disabled ? "not-allowed" : "pointer",
                fontSize: "0.9em",
                fontWeight: 700,
                transition: "all 0.2s ease",
              }}
            >
              {withIcon(Play, wavState === "finished" ? "Play Again" : wavState === "paused" ? "Resume" : "Play")}
            </button>
          )}

          {wavState === "playing" && (
            <button
              type="button"
              onClick={handlePause}
              style={{
                padding: `6px 16px`,
                backgroundColor: theme.colors.surfaceAlt,
                color: theme.colors.warning,
                border: `1px solid ${theme.colors.warning}`,
                borderRadius: theme.radius.md,
                cursor: "pointer",
                fontSize: "0.9em",
                fontWeight: 700,
                transition: "all 0.2s ease",
              }}
            >
              {withIcon(Pause, "Pause")}
            </button>
          )}

          {wavState !== "loaded" && (
            <button
              type="button"
              onClick={handleStop}
              style={{
                padding: `6px 16px`,
                backgroundColor: theme.colors.surfaceAlt,
                color: theme.colors.danger,
                border: `1px solid ${theme.colors.danger}`,
                borderRadius: theme.radius.md,
                cursor: "pointer",
                fontSize: "0.9em",
                fontWeight: 700,
                transition: "all 0.2s ease",
              }}
            >
              {withIcon(Square, "Stop")}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              handleStop();
              setWavState("idle");
              setFileName(null);
              audioBufferRef.current = null;
              samplesRef.current = null;
            }}
            style={{
              padding: `6px 16px`,
              backgroundColor: theme.colors.surfaceAlt,
              color: theme.colors.textPrimary,
              border: `1px solid ${theme.colors.border}`,
              borderRadius: theme.radius.md,
              cursor: "pointer",
              fontSize: "0.9em",
              transition: "all 0.2s ease",
            }}
            title="Remove file"
          >
            🗑
          </button>
        </div>
      )}

      {wavState === "finished" && (
        <Banner type="success" message="WAV playback complete." />
      )}

      {error && <Banner type="error" message={error} />}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Streamer Tab (existing mock logic)
// -----------------------------------------------------------------------------
function StreamerTab({
  onChunk,
  onStop,  // Added to notify parent when streamer source is stopped
  disabled,
  onWebSocketMessage,
}: {
  onChunk: (chunk: SignalChunk) => void;
  onStop: () => void; // Added to notify parent when streamer source is stopped
  disabled: boolean;
  onWebSocketMessage?: (type: string, data: any) => void;
}) {
  const { theme } = useTheme();
  const [isActive, setIsActive] = useState(false);
  const mockTimerRef = useRef<number | null>(null);
  const mockTimeRef = useRef(0);
  const wsRef = useRef<WebSocket | null>(null);

  const stopMock = useCallback(() => {
    if (mockTimerRef.current) {
      window.clearInterval(mockTimerRef.current);
      mockTimerRef.current = null;
    }
  }, []);

  const handleStart = useCallback(async () => {
    if (disabled) return;
    setIsActive(true);


    // Mock timer — always runs as fallback
    stopMock();
    mockTimerRef.current = window.setInterval(() => {
      const sampleRateHz = 1024;
      const chunkSize = 1024;
      const dt = 1 / sampleRateHz;
      const baseFreqs = [50, 120, 300];
      const baseAmps = [1.0, 0.5, 0.2];
      const freqs = baseFreqs.map((f) => f + (Math.random() - 0.5) * 2.0);
      const amps = baseAmps.map((a) => Math.max(0.1, Math.min(2.0, a + (Math.random() - 0.5) * 0.15)));
      const noiseLevel = Math.max(0.05, Math.min(0.5, 0.2 + (Math.random() - 0.5) * 0.12));
      const modulations = ["FM", "AM", "FSK", "PSK", "None"] as const;
      const modulation = modulations[Math.floor(Math.random() * modulations.length)] ?? "None";

      const signalData = new Float32Array(chunkSize);
      const tStart = mockTimeRef.current;
      for (let i = 0; i < chunkSize; i++) {
        const t = tStart + i * dt;
        let v = 0;
        for (let k = 0; k < freqs.length; k++) {
          const f = freqs[k] ?? 0;
          const a = amps[k] ?? 0;
          if (modulation === "FM") {
            v += a * Math.sin(2 * Math.PI * f * 10 * t + Math.sin(2 * Math.PI * f * t));
          } else if (modulation === "AM") {
            v += a * (1 + 0.5 * Math.sin(2 * Math.PI * f * t)) * Math.sin(2 * Math.PI * f * t);
          } else if (modulation === "FSK") {
            // FSK: Frequency Shift Keying - discrete frequency levels
            const freqLevel = Math.floor(t * 4) % 4; // Cycle through 4 frequency levels
            const baseFreq = f + (freqLevel - 2) * 50; // Shift frequency by ±75Hz
            v += a * Math.sin(2 * Math.PI * baseFreq * t);
          } else if (modulation === "PSK") {
            // PSK: Phase Shift Keying - discrete phase shifts
            const phaseLevel = Math.floor(t * 8) % 8; // Cycle through 8 phase levels
            const phaseShift = (phaseLevel - 4) * (Math.PI / 4); // ±45 degree shifts
            v += a * Math.sin(2 * Math.PI * f * t + phaseShift);
          } else {
            v += a * Math.sin(2 * Math.PI * f * t);
          }
        }
        const n = (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 0.5 * noiseLevel;
        signalData[i] = v + n;
      }
      mockTimeRef.current += chunkSize / sampleRateHz;

      const chunk: SignalChunk = {
        samples: signalData,
        sampleRate: sampleRateHz,
        timestamp: Date.now(),
        centerFrequency: 2.4e9 + (Math.random() - 0.5) * 2e6,
        modulation,
        source: "streamer",
      };
      onChunk(chunk);
    }, 1000);
  }, [disabled, onChunk, stopMock]);

  const handleStop = useCallback(async () => {

    setIsActive(false);
    stopMock();
    if (wsRef.current) {
      try { wsRef.current.close(); } catch { /* ignore */ }
      wsRef.current = null;
    }
    onStop(); // Added to notify parent when streamer source is stopped
  }, [stopMock, onStop]);

  useEffect(() => {
    return () => {
      handleStop();
    };
  }, [handleStop]);

  return (
    <div style={{ display: "grid", gap: theme.spacing.md }}>
      {/* Banner intentionally hidden when another source is active */}

      <div style={{ fontSize: "0.88em", color: theme.colors.textSecondary, lineHeight: 1.6 }}>
        Simulation generates test samples locally. It does not connect to or change the live device.
      </div>

      <div style={{ display: "flex", gap: theme.spacing.sm, alignItems: "center" }}>
        <button
          type="button"
          onClick={handleStart}
          disabled={isActive || disabled}
          style={{
            padding: `6px 16px`,
            backgroundColor: isActive || disabled ? theme.colors.surfaceAlt : theme.colors.primary,
            color: isActive || disabled ? theme.colors.textSecondary : "#ffffff",
            border: isActive || disabled ? `1px solid ${theme.colors.border}` : "none",
            borderRadius: theme.radius.md,
            cursor: isActive || disabled ? "not-allowed" : "pointer",
            fontSize: "0.9em",
            fontWeight: 700,
            transition: "all 0.2s ease",
          }}
        >
          {withIcon(Play, "Start")}
        </button>

        <button
          type="button"
          onClick={handleStop}
          disabled={!isActive}
          style={{
            padding: `6px 16px`,
            backgroundColor: theme.colors.surfaceAlt,
            color: !isActive ? theme.colors.textSecondary : theme.colors.danger,
            border: `1px solid ${!isActive ? theme.colors.border : theme.colors.danger}`,
            borderRadius: theme.radius.md,
            cursor: !isActive ? "not-allowed" : "pointer",
            fontSize: "0.9em",
            fontWeight: 700,
            transition: "all 0.2s ease",
          }}
        >
          {withIcon(Square, "Stop")}
        </button>

        <div style={{ display: "flex", alignItems: "center", gap: theme.spacing.xs }}>
          <StatusMark variant={isActive ? "active" : "idle"} color={isActive ? theme.colors.success : theme.colors.textSecondary} />
          <span style={{ fontSize: "0.9em", color: isActive ? theme.colors.success : theme.colors.textSecondary }}>
            {isActive ? "Active — Generating data" : "Inactive"}
          </span>
        </div>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Main StreamerCard
// -----------------------------------------------------------------------------
export default function StreamerCard({
  deviceConnected,
  onSpectrumUpdate,
  onWaterfallUpdate,
  onRunningChange,
  onWebSocketMessage,
  onSourceChange,
  onSamplesUpdate,
}: {
  deviceConnected?: boolean | null;
  onSpectrumUpdate: (spectrum: SignalData) => void;
  onWaterfallUpdate: (rows: number[][]) => void;
  onRunningChange?: (isRunning: boolean) => void;
  onWebSocketMessage?: (type: string, data: any) => void;
  onSourceChange?: (source: ActiveSource) => void;
  onSamplesUpdate?: (samples: number[]) => void;
}) {
  const { theme } = useTheme();

  // Operator authentication (Signal Analyzer)
  const [operatorIdInput, setOperatorIdInput] = useState<string>("");
  const [isAuthenticated, setIsAuthenticated] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const canOperate = isAuthenticated;

  const [activeSource, setActiveSource] = useState<ActiveSource>("idle");
  const sourceRef = useRef<ActiveSource>("idle");
  const [activeTab, setActiveTab] = useState<"live" | "wav" | "streamer">("live");
  const [windowType, setWindowType] = useState<WindowType>("hann");

  const [streamData, setStreamData] = useState<StreamPacket[]>([]);
  const [streamStats, setStreamStats] = useState<StreamStats>({
    packetsReceived: 0,
    totalBytes: 0,
    lastPacketTime: 0,
    averageFrequency: 0,
    averageAmplitude: 0,
  });
  const [selectedPacket, setSelectedPacket] = useState<StreamPacket | null>(null);
  const waterfallRowsRef = useRef<number[][]>([]);

  const handleSourceStop = useCallback(() => {
    sourceRef.current = "idle";
    console.log("[StreamerCard] Stop called — setting activeSource to idle");
    setActiveSource("idle");
    // Explicitly notify parent to stop polling
    if (onRunningChange) {
      onRunningChange(false);
      console.log("[StreamerCard] Called onRunningChange(false)");
    }
  }, [onRunningChange]); // Notify parent when source stops

  const powerRange = useMemo(() => ({ min: DEFAULT_POWER_MIN, max: DEFAULT_POWER_MAX }), []);

  // Common chunk handler — teeno sources yahan aate hain
  const handleChunk = useCallback(
    (chunk: SignalChunk) => {
      if (!chunk.samples.length) return;
      // Update active source
      if (sourceRef.current !== chunk.source) {
        waterfallRowsRef.current = [];
        sourceRef.current = chunk.source;
        onSourceChange?.(chunk.source);
      }
      setActiveSource(chunk.source);
      onSamplesUpdate?.(Array.from(chunk.samples));


      // Compute spectrum with windowing
      const size = Math.max(2, 2 ** Math.ceil(Math.log2(chunk.samples.length)));
      const padded = new Float32Array(size);
      padded.set(chunk.samples);
      const spectrum = computeSpectrum(padded, chunk.sampleRate, windowType);
      spectrum.frequencies = spectrum.frequencies.map(f => f + (chunk.centerFrequency ?? 0));

      // Update plots
      onSpectrumUpdate(spectrum);
      const updated = [spectrum.power, ...waterfallRowsRef.current].slice(0, 200);
      waterfallRowsRef.current = updated;
      onWaterfallUpdate(updated);

      // Build StreamPacket for table (backward compat)
      const packet: StreamPacket = {
        metadata: {
          timestamp: chunk.timestamp / 1000,
          sample_rate: chunk.sampleRate,
          center_frequency: chunk.centerFrequency ?? 0,
          frequencies: spectrum.frequencies.slice(0, 8),
          amplitudes: spectrum.power.slice(0, 8),
          noise_level: (() => {
            const sorted = [...spectrum.power].sort((a, b) => a - b);
            const bottom = sorted.slice(0, Math.floor(sorted.length * 0.1));
            return bottom.length > 0
              ? bottom.reduce((a, b) => a + b, 0) / bottom.length
              : -100;
          })(),
          modulation: chunk.modulation ?? "—",
          source: chunk.source,
        },
        signalData: chunk.samples,
        receivedAt: chunk.timestamp,
      };

      setStreamData((prev) => [...prev, packet].slice(-STREAM_BUFFER_LIMIT));
      setStreamStats((prev) => ({
        packetsReceived: prev.packetsReceived + 1,
        totalBytes: prev.totalBytes + chunk.samples.length * 4,
        lastPacketTime: chunk.timestamp,
        averageFrequency: chunk.centerFrequency ?? prev.averageFrequency,
        averageAmplitude: spectrum.power.reduce((a, b) => a + b, 0) / (spectrum.power.length || 1),
      }));
    },
    [windowType, onSpectrumUpdate, onWaterfallUpdate, onSourceChange, onSamplesUpdate],
  );

  const handleTabClick = useCallback(
    (tab: "live" | "wav" | "streamer") => {
      if (activeSource !== "idle" && tab !== activeTab) return; // locked
      setActiveTab(tab);
    },
    [activeSource, activeTab],
  );

  // Notify parent when stream starts/stops
  useEffect(() => {
    const isStreaming = activeSource !== "idle";
    console.log(`[StreamerCard] activeSource changed to "${activeSource}" — isStreaming=${isStreaming}`);
    if (onRunningChange) {
      onRunningChange(isStreaming);
      console.log(`[StreamerCard] Called onRunningChange(${isStreaming})`);
    }
    if (onSourceChange) {
      onSourceChange(activeSource);
      console.log(`[StreamerCard] Called onSourceChange(${activeSource})`);
    }
  }, [activeSource, onRunningChange, onSourceChange]);

  const streamTableColumns = useMemo(() => [], []);

  const TABS: { key: "live" | "wav" | "streamer"; label: string }[] = [
    { key: "live", label: "Live device" },
    { key: "wav", label: "WAV File" },
    { key: "streamer", label: "Simulation" },
  ];

  return (
    <Card>
      <div style={{ display: "grid", gap: theme.spacing.md, padding: theme.spacing.md, minHeight: 0 }}>

        {/* Tabs */}
        <div style={{ display: "grid", gap: theme.spacing.md }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: theme.spacing.sm, borderBottom: `1px solid ${theme.colors.border}`, paddingBottom: theme.spacing.xs }}>
          <div style={{ display: "flex", gap: theme.spacing.xs }}>
            {TABS.map(({ key, label }) => {
              const isLocked = activeSource !== "idle" && key !== activeTab;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleTabClick(key)}
                  title={isLocked ? "Stop the current source before selecting another source." : undefined}
                  style={{
                    padding: `6px 16px`,
                    backgroundColor: activeTab === key ? theme.colors.primary : "transparent",
                    color: isLocked
                      ? theme.colors.textSecondary
                      : activeTab === key
                        ? "#ffffff"
                        : theme.colors.textPrimary,
                    border: activeTab === key
                      ? `1px solid ${theme.colors.primary}`
                      : "1px solid transparent",
                    borderRadius: theme.radius.md,
                    cursor: isLocked ? "not-allowed" : "pointer",
                    fontSize: "0.9em",
                    fontWeight: 600,
                    opacity: isLocked ? 0.45 : 1,
                    transition: "all 0.2s ease",
                  }}
                >
                  {label}
                  {isLocked && " 🔒"}
                </button>
              );
            })}
          </div>
          {/* Window selector */}
          <div style={{ display: "flex", alignItems: "center", gap: theme.spacing.sm, flexWrap: "wrap" }}>
            {/* Window dropdown */}
            <span style={{ fontSize: "0.85em", color: theme.colors.textSecondary, fontWeight: 600 }}>
              Window:
            </span>
            <select
              value={windowType}
              onChange={(e) => setWindowType(e.target.value as WindowType)}
              style={{
                padding: `${theme.spacing.xs} ${theme.spacing.sm}`,
                border: `1px solid ${theme.colors.border}`,
                borderRadius: theme.radius.sm,
                background: theme.colors.surfaceAlt,
                color: theme.colors.textPrimary,
                fontSize: "0.85em",
                outline: "none",
              }}
            >
              {WINDOW_OPTIONS.map((w) => (
                <option key={w.value} value={w.value}>{w.label}</option>
              ))}
            </select>
          </div>

          </div>

          {/* Tab Content */}
          <div style={{ minHeight: 0 }}>
            {activeTab === "live" && (
              <LiveTab
                deviceConnected={deviceConnected}
                onStart={() => { sourceRef.current = "live"; setActiveSource("live"); onSourceChange?.("live"); }}
                onChunk={handleChunk}
                onStop={handleSourceStop}  // live tab ke andar hi stop button hoga
                disabled={!canOperate || (activeSource !== "idle" && activeSource !== "live")}
                onWebSocketMessage={onWebSocketMessage}
              />
            )}
            {activeTab === "wav" && (
              <WavTab
                onChunk={handleChunk}
                onStop={handleSourceStop}  // wav tab ke andar hi stop button hoga
                disabled={!canOperate || (activeSource !== "idle" && activeSource !== "wav")}
              />
            )}
            {activeTab === "streamer" && (
              <StreamerTab
                onChunk={handleChunk}
                onStop={handleSourceStop} // streamer tab ke andar hi stop button hoga
                disabled={!canOperate || (activeSource !== "idle" && activeSource !== "streamer")}
                onWebSocketMessage={onWebSocketMessage}
              />
            )}
          </div>
        </div>


      </div>
    </Card>
  );
}

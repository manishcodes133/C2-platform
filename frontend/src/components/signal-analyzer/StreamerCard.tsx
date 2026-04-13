// import { useState, useCallback, useRef, useMemo } from "react";
// import { fft } from "fft-js";
// import Card from "../ui/Card";
// import MetricCard from "../ui/MetricCard";
// import WaterfallCard from "./WaterfallCard";
// import { useTheme } from "../../context/ThemeContext";
// import { formatBytes } from "./utils";
// import type { StreamPacket, StreamStats, SignalData } from "../../types/signalAnalyzer";

// // -----------------------------------------------------------------------------
// // Constants
// // -----------------------------------------------------------------------------
// const STREAM_BUFFER_LIMIT = 100;
// const STREAM_TABLE_ROWS = 20;
// const DEFAULT_POWER_MIN = -120;
// const DEFAULT_POWER_MAX = -20;
// const SPECTROGRAM_BAND_BINS = 32;

// // -----------------------------------------------------------------------------
// // Signal helpers
// // -----------------------------------------------------------------------------
// const getNumber = (value: unknown, fallback: number) =>
//   typeof value === "number" && Number.isFinite(value) ? value : fallback;

// const computeSpectrum = (samples: Float32Array, sampleRateHz: number): SignalData => {
//   const complex = fft(Array.from(samples)) as Array<[number, number]>;
//   const n = complex.length;
//   const half = Math.floor(n / 2);
//   const frequencies: number[] = [];
//   const power: number[] = [];
//   for (let i = 0; i < half; i++) {
//     const [re, im] = complex[i] ?? [0, 0];
//     const mag2 = re * re + im * im;
//     const db = 10 * Math.log10(mag2 + 1e-12);
//     const f = (i * sampleRateHz) / n;
//     frequencies.push(f);
//     power.push(db);
//   }
//   return { frequencies, power };
// };

// const buildPlaceholderSpectrogramBand = (binCount = SPECTROGRAM_BAND_BINS): number[] => {
//   const mid = (binCount - 1) / 2;
//   return Array.from({ length: binCount }, (_, i) => {
//     const d = (i - mid) / (mid || 1);
//     const noise = -88 + Math.random() * 4;
//     const peak = 28 * Math.exp(-d * d * 6);
//     return noise + peak;
//   });
// };

// // -----------------------------------------------------------------------------
// // StreamerCard
// // -----------------------------------------------------------------------------
// export default function StreamerCard({
//   onSpectrumUpdate,
//   onWaterfallUpdate,
// }: {
//   onSpectrumUpdate: (spectrum: SignalData) => void;
//   onWaterfallUpdate: (rows: number[][]) => void;
// }) {
//   const { theme } = useTheme();

//   const [isStreamerActive, setIsStreamerActive] = useState(false);
//   const [streamData, setStreamData] = useState<StreamPacket[]>([]);
//   const [streamStats, setStreamStats] = useState<StreamStats>({
//     packetsReceived: 0,
//     totalBytes: 0,
//     lastPacketTime: 0,
//     averageFrequency: 0,
//     averageAmplitude: 0,
//   });
//   const [streamError, setStreamError] = useState<string | null>(null);
//   const [selectedPacket, setSelectedPacket] = useState<StreamPacket | null>(null);
//   const [selectedSpectrogramHz, setSelectedSpectrogramHz] = useState<number | null>(null);
//   const [spectrogramRows, setSpectrogramRows] = useState<number[][]>([]);

//   const streamSocketRef = useRef<WebSocket | null>(null);
//   const mockTimerRef = useRef<number | null>(null);
//   const selectedSpectrogramHzRef = useRef<number | null>(null);
//   const mockTimeRef = useRef(0);

//   // Local waterfall rows for this card's spectrogram
//   const [localWaterfallRows, setLocalWaterfallRows] = useState<number[][]>([]);

//   const powerRange = useMemo(() => {
//     return { min: DEFAULT_POWER_MIN, max: DEFAULT_POWER_MAX };
//   }, []);

//   const extractSpectrogramBand = useCallback(
//     (spectrum: SignalData, targetHz: number, halfWidthBins = 16) => {
//       if (spectrum.frequencies.length === 0 || spectrum.power.length === 0) return [];
//       const idx = spectrum.frequencies.reduce((bestIdx, f, i) => {
//         const bestF = spectrum.frequencies[bestIdx] ?? 0;
//         return Math.abs(f - targetHz) < Math.abs(bestF - targetHz) ? i : bestIdx;
//       }, 0);
//       const start = Math.max(0, idx - halfWidthBins);
//       const end = Math.min(spectrum.power.length, idx + halfWidthBins);
//       return spectrum.power.slice(start, end);
//     },
//     [],
//   );

//   const processPacket = useCallback(
//     (packet: StreamPacket) => {
//       setStreamData((prev) => [...prev, packet].slice(-STREAM_BUFFER_LIMIT));

//       const sampleRateHz = getNumber(packet.metadata.sample_rate, 1024);
//       const spectrum = computeSpectrum(packet.signalData, sampleRateHz);

//       // Notify parent
//       onSpectrumUpdate(spectrum);
//       setLocalWaterfallRows((prev) => {
//         const updated = [spectrum.power, ...prev].slice(0, 200);
//         onWaterfallUpdate(updated);
//         return updated;
//       });

//       const specHz = selectedSpectrogramHzRef.current;
//       if (specHz !== null) {
//         const band = extractSpectrogramBand(spectrum, specHz);
//         if (band.length > 0) {
//           setSpectrogramRows((prev) => [band, ...prev].slice(0, 200));
//         }
//       }
//     },
//     [extractSpectrogramBand, onSpectrumUpdate, onWaterfallUpdate],
//   );

//   const stopMockTimer = useCallback(() => {
//     if (mockTimerRef.current) {
//       window.clearInterval(mockTimerRef.current);
//       mockTimerRef.current = null;
//     }
//   }, []);

//   const selectSpectrogram = useCallback(
//     (hz: number, latestSpectrum?: SignalData) => {
//       setSelectedSpectrogramHz(hz);
//       selectedSpectrogramHzRef.current = hz;
//       if (latestSpectrum) {
//         const band = extractSpectrogramBand(latestSpectrum, hz);
//         setSpectrogramRows(band.length > 0 ? [band] : [buildPlaceholderSpectrogramBand()]);
//       } else {
//         setSpectrogramRows([buildPlaceholderSpectrogramBand()]);
//       }
//     },
//     [extractSpectrogramBand],
//   );

//   const handleStartStreamer = useCallback(() => {
//     setIsStreamerActive(true);
//     setStreamError(null);
//     setStreamData([]);
//     setSelectedPacket(null);
//     setStreamStats({
//       packetsReceived: 0,
//       totalBytes: 0,
//       lastPacketTime: 0,
//       averageFrequency: 0,
//       averageAmplitude: 0,
//     });

//     // Try WebSocket
//     try {
//       const wsProto = window.location.protocol === "https:" ? "wss" : "ws";
//       const ws = new WebSocket(`${wsProto}://${window.location.hostname}:8000/ws/signal-analyzer`);
//       streamSocketRef.current = ws;

//       ws.onmessage = (event) => {
//         try {
//           const data = JSON.parse(event.data as string) as any;
//           if (data?.type !== "stream_data") return;
//           const floatData = Array.isArray(data.signalData)
//             ? new Float32Array(data.signalData)
//             : new Float32Array();
//           const packet: StreamPacket = {
//             metadata: (data.metadata ?? {}) as Record<string, unknown>,
//             signalData: floatData,
//             receivedAt: Date.now(),
//           };
//           setStreamStats((prev) => {
//             const amps = Array.isArray(packet.metadata.amplitudes) ? (packet.metadata.amplitudes as number[]) : [];
//             const avgAmp = amps.length > 0 ? amps.reduce((a, b) => a + b, 0) / amps.length : 0;
//             const freq = typeof packet.metadata.center_frequency === "number" ? packet.metadata.center_frequency : 0;
//             return {
//               packetsReceived: prev.packetsReceived + 1,
//               totalBytes: prev.totalBytes + floatData.length * 4,
//               lastPacketTime: packet.receivedAt,
//               averageFrequency: freq,
//               averageAmplitude: avgAmp,
//             };
//           });
//           processPacket(packet);
//         } catch { /* ignore */ }
//       };
//       ws.onerror = () => setStreamError("WebSocket connection failed - using mock data instead");
//     } catch {
//       setStreamError("WebSocket connection failed - using mock data instead");
//     }

//     // Mock timer
//     stopMockTimer();
//     mockTimerRef.current = window.setInterval(() => {
//       const sampleRateHz = 1024;
//       const chunkSize = 1024;
//       const dt = 1 / sampleRateHz;
//       const baseFreqs = [50, 120, 300];
//       const baseAmps = [1.0, 0.5, 0.2];
//       const targetHz = selectedSpectrogramHzRef.current;
//       const freqs = baseFreqs.map((f) => f + (Math.random() - 0.5) * 2.0);
//       const amps = baseAmps.map((a) => Math.max(0.1, Math.min(2.0, a + (Math.random() - 0.5) * 0.15)));

//       if (typeof targetHz === "number") {
//         const already = freqs.some((f) => Math.abs(f - targetHz) < 1);
//         if (!already) { freqs.unshift(targetHz); amps.unshift(1.6); }
//         else {
//           const idx = freqs.findIndex((f) => Math.abs(f - targetHz) < 1);
//           if (idx >= 0) amps[idx] = Math.max(amps[idx] ?? 0, 1.6);
//         }
//       }

//       const noiseLevel = Math.max(0.05, Math.min(0.5, 0.2 + (Math.random() - 0.5) * 0.12));
//       const modulations = ["FM", "AM", "None"] as const;
//       const modulation = modulations[Math.floor(Math.random() * modulations.length)] ?? "None";
//       const signalData = new Float32Array(chunkSize);
//       const tStart = mockTimeRef.current;

//       for (let i = 0; i < chunkSize; i++) {
//         const t = tStart + i * dt;
//         let v = 0;
//         for (let k = 0; k < freqs.length; k++) {
//           const f = freqs[k] ?? 0;
//           const a = amps[k] ?? 0;
//           if (modulation === "FM") {
//             const carrier = Math.sin(2 * Math.PI * f * t);
//             v += a * Math.sin(2 * Math.PI * f * 10 * t + carrier);
//           } else if (modulation === "AM") {
//             v += a * (1 + 0.5 * Math.sin(2 * Math.PI * f * t)) * Math.sin(2 * Math.PI * f * t);
//           } else {
//             v += a * Math.sin(2 * Math.PI * f * t);
//           }
//         }
//         const n = (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 0.5 * noiseLevel;
//         signalData[i] = v + n;
//       }
//       mockTimeRef.current += chunkSize / sampleRateHz;

//       const centerFrequency = 2.4e9 + (Math.random() - 0.5) * 2e6;
//       const packet: StreamPacket = {
//         metadata: {
//           timestamp: Date.now() / 1000,
//           sample_rate: sampleRateHz,
//           center_frequency: centerFrequency,
//           frequencies: freqs.map((f) => Math.round(f * 100) / 100),
//           amplitudes: amps.map((a) => Math.round(a * 100) / 100),
//           noise_level: Math.round(noiseLevel * 1000) / 1000,
//           modulation,
//           chunk_size: chunkSize,
//           source: "mock_simulator",
//         },
//         signalData,
//         receivedAt: Date.now(),
//       };

//       setStreamStats((prev) => {
//         const a = packet.metadata.amplitudes as number[];
//         const avgAmp = a.reduce((x, y) => x + y, 0) / a.length;
//         return {
//           packetsReceived: prev.packetsReceived + 1,
//           totalBytes: prev.totalBytes + signalData.length * 4,
//           lastPacketTime: packet.receivedAt,
//           averageFrequency: packet.metadata.center_frequency as number,
//           averageAmplitude: avgAmp,
//         };
//       });

//       processPacket(packet);
//     }, 1000);
//   }, [stopMockTimer, processPacket]);

//   const handleStopStreamer = useCallback(() => {
//     setIsStreamerActive(false);
//     if (streamSocketRef.current) {
//       try { streamSocketRef.current.close(); } catch { /* ignore */ }
//       streamSocketRef.current = null;
//     }
//     stopMockTimer();
//   }, [stopMockTimer]);

//   const streamTableColumns = useMemo(() => {
//     const first = streamData[streamData.length - 1]?.metadata;
//     const freqs = Array.isArray(first?.frequencies) ? (first?.frequencies as number[]) : [];
//     return freqs.slice(0, 8);
//   }, [streamData]);

//   return (
//     <Card>
//       <div style={{ display: "grid", gap: theme.spacing.lg, padding: theme.spacing.md }}>
//         {/* Header */}
//         <div
//           style={{
//             display: "flex",
//             justifyContent: "space-between",
//             alignItems: "center",
//             borderBottom: `1px solid ${theme.colors.border}`,
//             paddingBottom: theme.spacing.sm,
//           }}
//         >
//           <h4 style={{ margin: 0, color: theme.colors.primary, fontSize: "1.1em", fontWeight: 800 }}>
//             Signal Streamer (Port 9999)
//           </h4>
//           <div style={{ display: "flex", gap: theme.spacing.sm }}>
//             {[
//               {
//                 label: isStreamerActive ? "⏸ Streamer Active" : "▶ Start Streamer",
//                 disabled: isStreamerActive,
//                 onClick: handleStartStreamer,
//                 activeColor: theme.colors.primary,
//               },
//               {
//                 label: isStreamerActive ? "⏹ Stop Streamer" : "⏹ Inactive",
//                 disabled: !isStreamerActive,
//                 onClick: handleStopStreamer,
//                 activeColor: theme.colors.danger,
//               },
//             ].map(({ label, disabled, onClick, activeColor }) => (
//               <button
//                 key={label}
//                 type="button"
//                 onClick={onClick}
//                 disabled={disabled}
//                 style={{
//                   padding: `${theme.spacing.sm} ${theme.spacing.lg}`,
//                   backgroundColor: disabled ? theme.colors.surfaceAlt : activeColor,
//                   color: disabled ? theme.colors.textSecondary : theme.colors.surface,
//                   border: `1px solid ${disabled ? theme.colors.border : activeColor}`,
//                   borderRadius: theme.radius.sm,
//                   cursor: disabled ? "not-allowed" : "pointer",
//                   fontSize: "0.9em",
//                   fontWeight: 800,
//                   transition: "all 0.2s ease",
//                 }}
//               >
//                 {label}
//               </button>
//             ))}
//           </div>
//         </div>

//         {/* Stats */}
//         <div
//           style={{
//             display: "grid",
//             gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
//             gap: theme.spacing.sm,
//             padding: theme.spacing.sm,
//             backgroundColor: isStreamerActive ? `${theme.colors.primary}10` : theme.colors.surfaceAlt,
//             borderRadius: theme.radius.sm,
//             border: `1px solid ${isStreamerActive ? theme.colors.primary : theme.colors.border}`,
//           }}
//         >
//           <MetricCard label="Status" value={isStreamerActive ? "Active" : "Inactive"} />
//           <MetricCard label="Packets" value={streamStats.packetsReceived} />
//           <MetricCard label="Data Size" value={formatBytes(streamStats.totalBytes)} />
//           <MetricCard label="Avg Frequency" value={`${(streamStats.averageFrequency / 1e9).toFixed(3)} GHz`} />
//         </div>

//         {/* Error */}
//         {streamError && (
//           <div
//             style={{
//               padding: theme.spacing.sm,
//               backgroundColor: `${theme.colors.danger}10`,
//               border: `1px solid ${theme.colors.danger}`,
//               borderRadius: theme.radius.sm,
//               color: theme.colors.danger,
//               fontSize: "0.9em",
//             }}
//           >
//             Error: {streamError}
//           </div>
//         )}

//         {/* Packets Table */}
//         {streamData.length > 0 && (
//           <>
//             <div
//               style={{
//                 padding: theme.spacing.sm,
//                 backgroundColor: theme.colors.background,
//                 border: `1px solid ${theme.colors.border}`,
//                 borderRadius: theme.radius.sm,
//                 maxHeight: 360,
//                 overflow: "auto",
//               }}
//             >
//               <h5 style={{ margin: `0 0 ${theme.spacing.sm} 0`, color: theme.colors.primary }}>
//                 Stream Packets (latest {Math.min(streamData.length, STREAM_TABLE_ROWS)})
//               </h5>
//               <div style={{ overflowX: "auto" }}>
//                 <table style={{ width: "100%", borderCollapse: "collapse" }}>
//                   <thead>
//                     <tr>
//                       {["Time", "Center Freq", "Modulation", "Noise"].map((col) => (
//                         <th
//                           key={col}
//                           style={{
//                             textAlign: "left",
//                             padding: 10,
//                             borderBottom: `1px solid ${theme.colors.border}`,
//                           }}
//                         >
//                           {col}
//                         </th>
//                       ))}
//                       {streamTableColumns.map((hz) => (
//                         <th
//                           key={hz}
//                           style={{ textAlign: "left", padding: 10, borderBottom: `1px solid ${theme.colors.border}` }}
//                         >
//                           <button
//                             type="button"
//                             onClick={() => selectSpectrogram(hz)}
//                             style={{
//                               border: "none",
//                               background: "transparent",
//                               cursor: "pointer",
//                               color: theme.colors.primary,
//                               fontWeight: 900,
//                             }}
//                             title="Click to plot spectrogram for this frequency"
//                           >
//                             {hz} Hz
//                           </button>
//                         </th>
//                       ))}
//                     </tr>
//                   </thead>
//                   <tbody>
//                     {streamData
//                       .slice(-STREAM_TABLE_ROWS)
//                       .slice()
//                       .reverse()
//                       .map((packet) => {
//                         const meta = packet.metadata;
//                         const ts = getNumber(meta.timestamp, packet.receivedAt);
//                         const center = getNumber(meta.center_frequency, 0);
//                         const modulation = typeof meta.modulation === "string" ? meta.modulation : "-";
//                         const noise = getNumber(meta.noise_level, NaN);
//                         const isSelected = selectedPacket?.receivedAt === packet.receivedAt;
//                         const displayTimeMs = ts > 1e12 ? ts : ts * 1000;

//                         return (
//                           <tr
//                             key={packet.receivedAt}
//                             onClick={() => setSelectedPacket(packet)}
//                             style={{
//                               background: isSelected ? `${theme.colors.primary}15` : "transparent",
//                               cursor: "pointer",
//                             }}
//                           >
//                             <td style={{ padding: 10, borderBottom: `1px solid ${theme.colors.border}` }}>
//                               {new Date(displayTimeMs).toLocaleTimeString()}
//                               {isSelected && (
//                                 <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 900, color: theme.colors.primary }}>
//                                   ✓ SELECTED
//                                 </span>
//                               )}
//                             </td>
//                             <td style={{ padding: 10, borderBottom: `1px solid ${theme.colors.border}` }}>
//                               {center ? `${(center / 1e9).toFixed(6)} GHz` : "-"}
//                             </td>
//                             <td style={{ padding: 10, borderBottom: `1px solid ${theme.colors.border}` }}>
//                               {modulation}
//                             </td>
//                             <td style={{ padding: 10, borderBottom: `1px solid ${theme.colors.border}` }}>
//                               {Number.isFinite(noise) ? noise.toFixed(3) : "-"}
//                             </td>
//                             {streamTableColumns.map((hz) => (
//                               <td
//                                 key={`${packet.receivedAt}-${hz}`}
//                                 style={{ padding: 10, borderBottom: `1px solid ${theme.colors.border}` }}
//                               >
//                                 <button
//                                   type="button"
//                                   onClick={(e) => { e.stopPropagation(); selectSpectrogram(hz); }}
//                                   style={{
//                                     border: `1px solid ${theme.colors.border}`,
//                                     background: theme.colors.surfaceAlt,
//                                     color: theme.colors.textPrimary,
//                                     borderRadius: 999,
//                                     padding: "2px 8px",
//                                     cursor: "pointer",
//                                     fontWeight: 800,
//                                   }}
//                                 >
//                                   Plot
//                                 </button>
//                               </td>
//                             ))}
//                           </tr>
//                         );
//                       })}
//                   </tbody>
//                 </table>
//               </div>
//             </div>

//             {/* Spectrogram */}
//             {selectedSpectrogramHz !== null && (
//               <div
//                 style={{
//                   marginTop: theme.spacing.md,
//                   padding: theme.spacing.sm,
//                   backgroundColor: theme.colors.background,
//                   border: `1px solid ${theme.colors.border}`,
//                   borderRadius: theme.radius.sm,
//                   display: "grid",
//                   gap: theme.spacing.md,
//                 }}
//               >
//                 <div
//                   style={{
//                     display: "flex",
//                     justifyContent: "space-between",
//                     gap: 10,
//                     alignItems: "center",
//                     flexWrap: "wrap",
//                   }}
//                 >
//                   <div style={{ fontWeight: 800, color: theme.colors.primary }}>
//                     Spectrogram (band around {selectedSpectrogramHz} Hz)
//                   </div>
//                   <button
//                     type="button"
//                     onClick={() => {
//                       setSelectedSpectrogramHz(null);
//                       selectedSpectrogramHzRef.current = null;
//                       setSpectrogramRows([]);
//                     }}
//                     style={{
//                       border: `1px solid ${theme.colors.border}`,
//                       borderRadius: theme.radius.md,
//                       background: theme.colors.surfaceAlt,
//                       color: theme.colors.textPrimary,
//                       padding: `${theme.spacing.xs} ${theme.spacing.sm}`,
//                       cursor: "pointer",
//                       fontWeight: 700,
//                     }}
//                   >
//                     Clear
//                   </button>
//                 </div>
//                 <WaterfallCard rows={spectrogramRows} powerRange={powerRange} />
//               </div>
//             )}
//           </>
//         )}
//       </div>
//     </Card>
//   );
// }



import { useState, useCallback, useRef, useMemo, useEffect } from "react";
import Card from "../ui/Card";
import MetricCard from "../ui/MetricCard";
import WaterfallCard from "./WaterfallCard";
import { useTheme } from "../../context/ThemeContext";
import { formatBytes } from "./utils";
import {
  computeSpectrum,
  buildPlaceholderSpectrogramBand,
  getNumber,
} from "./signalProcessing";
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
  const iconMap = { error: "✕", warning: "⚠", success: "✓", info: "ℹ" };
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
      <span style={{ fontWeight: 800 }}>{iconMap[type]}</span>
      <span>{message}</span>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Live Tab
// -----------------------------------------------------------------------------
function LiveTab({
  onChunk,
  onStop,  // Added to notify parent when live source is stopped
  disabled,
}: {
  onChunk: (chunk: SignalChunk) => void;
  onStop: () => void; //Added to notify parent when live source is stopped
  disabled: boolean;
}) {
  const { theme } = useTheme();
  const [liveState, setLiveState] = useState<LiveState>("idle");
  const [ip, setIp] = useState("192.168.1.100");
  const [port, setPort] = useState("8000");
  const wsRef = useRef<WebSocket | null>(null);
  const connectTimeoutRef = useRef<number | null>(null);

  const handleConnect = useCallback(() => {
    setLiveState("connecting");

    const wsProto = window.location.protocol === "https:" ? "wss" : "ws";
    const wsUrl = `${wsProto}://${ip}:${port}/ws/signal-analyzer`;

    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      // Timeout — 10 seconds
      connectTimeoutRef.current = window.setTimeout(() => {
        if (liveState === "connecting") {
          ws.close();
          setLiveState("failed");
        }
      }, 10000);

      ws.onopen = () => {
        if (connectTimeoutRef.current) window.clearTimeout(connectTimeoutRef.current);
        setLiveState("connected");
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data as string) as any;
          if (data?.type !== "stream_data") return;
          const floatData = Array.isArray(data.signalData)
            ? new Float32Array(data.signalData)
            : new Float32Array();

          const chunk: SignalChunk = {
            samples: floatData,
            sampleRate: getNumber(data.metadata?.sample_rate, 1024),
            timestamp: Date.now(),
            centerFrequency: getNumber(data.metadata?.center_frequency, 0) || undefined,
            source: "live",
          };
          onChunk(chunk);
        } catch { /* ignore */ }
      };

      ws.onerror = () => {
        if (connectTimeoutRef.current) window.clearTimeout(connectTimeoutRef.current);
        setLiveState("failed");
      };

      ws.onclose = () => {
        if (connectTimeoutRef.current) window.clearTimeout(connectTimeoutRef.current);
        setLiveState("idle");
      };
    } catch {
      setLiveState("failed");
    }
  }, [ip, port, onChunk, liveState]);

  const handleStop = useCallback(() => {
    if (wsRef.current) {
      try { wsRef.current.close(); } catch { /* ignore */ }
      wsRef.current = null;
    }
    if (connectTimeoutRef.current) window.clearTimeout(connectTimeoutRef.current);
    setLiveState("idle");
    onStop(); //Added to notify parent when live source is stopped
  }, [onStop]);

  useEffect(() => {
    return () => {
      handleStop();
    };
  }, [handleStop]);

  const isActive = liveState === "connecting" || liveState === "connected";

  const statusConfig = {
    idle: { color: theme.colors.textSecondary, icon: "○", text: "Not Connected" },
    connecting: { color: theme.colors.warning, icon: "◌", text: `Connecting to ${ip}:${port}...` },
    connected: { color: theme.colors.success, icon: "●", text: `Connected — ${ip}:${port}` },
    failed: { color: theme.colors.danger, icon: "✕", text: `Connection failed — ${ip}:${port}` },
  };

  const status = statusConfig[liveState];

  return (
    <div style={{ display: "grid", gap: theme.spacing.md }}>
      {disabled && (
        <Banner type="warning" message="Another source is active. Stop it first." />
      )}

      <div style={{ display: "grid", gap: theme.spacing.sm }}>
        <div style={{ display: "flex", gap: theme.spacing.md, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: theme.spacing.sm }}>
            <span style={{ fontSize: "0.9em", fontWeight: 600, color: theme.colors.textPrimary, minWidth: 30 }}>
              IP:
            </span>
            <input
              value={ip}
              onChange={(e) => setIp(e.target.value)}
              disabled={isActive || disabled}
              style={{
                padding: theme.spacing.xs,
                border: `1px solid ${theme.colors.border}`,
                borderRadius: theme.radius.sm,
                background: theme.colors.surface,
                color: theme.colors.textPrimary,
                fontSize: "0.9em",
                width: 140,
                opacity: isActive || disabled ? 0.5 : 1,
              }}
            />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: theme.spacing.sm }}>
            <span style={{ fontSize: "0.9em", fontWeight: 600, color: theme.colors.textPrimary, minWidth: 40 }}>
              Port:
            </span>
            <input
              value={port}
              onChange={(e) => setPort(e.target.value)}
              disabled={isActive || disabled}
              style={{
                padding: theme.spacing.xs,
                border: `1px solid ${theme.colors.border}`,
                borderRadius: theme.radius.sm,
                background: theme.colors.surface,
                color: theme.colors.textPrimary,
                fontSize: "0.9em",
                width: 80,
                opacity: isActive || disabled ? 0.5 : 1,
              }}
            />
          </div>
        </div>
      </div>

      <div style={{ display: "flex", gap: theme.spacing.sm, alignItems: "center", flexWrap: "wrap" }}>
        <button
          type="button"
          onClick={handleConnect}
          disabled={isActive || disabled}
          style={{
            padding: `${theme.spacing.sm} ${theme.spacing.lg}`,
            backgroundColor: isActive || disabled ? theme.colors.surfaceAlt : theme.colors.primary,
            color: isActive || disabled ? theme.colors.textSecondary : theme.colors.surface,
            border: `1px solid ${isActive || disabled ? theme.colors.border : theme.colors.primary}`,
            borderRadius: theme.radius.sm,
            cursor: isActive || disabled ? "not-allowed" : "pointer",
            fontSize: "0.9em",
            fontWeight: 700,
          }}
        >
          {liveState === "connecting" ? "Connecting..." : "Connect"}
        </button>

        <button
          type="button"
          onClick={handleStop}
          disabled={!isActive}
          style={{
            padding: `${theme.spacing.sm} ${theme.spacing.lg}`,
            backgroundColor: !isActive ? theme.colors.surfaceAlt : theme.colors.danger,
            color: !isActive ? theme.colors.textSecondary : theme.colors.surface,
            border: `1px solid ${!isActive ? theme.colors.border : theme.colors.danger}`,
            borderRadius: theme.radius.sm,
            cursor: !isActive ? "not-allowed" : "pointer",
            fontSize: "0.9em",
            fontWeight: 700,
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
              padding: `${theme.spacing.sm} ${theme.spacing.lg}`,
              backgroundColor: theme.colors.warning,
              color: theme.colors.surface,
              border: `1px solid ${theme.colors.warning}`,
              borderRadius: theme.radius.sm,
              cursor: "pointer",
              fontSize: "0.9em",
              fontWeight: 700,
            }}
          >
            Retry
          </button>
        )}
      </div>

      {/* Status */}
      <div style={{ display: "flex", alignItems: "center", gap: theme.spacing.sm }}>
        <span style={{ color: status.color, fontWeight: 800 }}>{status.icon}</span>
        <span style={{ fontSize: "0.9em", color: status.color }}>{status.text}</span>
      </div>

      {liveState === "failed" && (
        <Banner
          type="error"
          message={`Device not found at ${ip}:${port}. Check IP and Port and retry.`}
        />
      )}
      {liveState === "connecting" && (
        <Banner type="info" message="Connecting to device... (timeout: 10s)" />
      )}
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
  const samplesRef = useRef<Float32Array | null>(null);
  const playTimerRef = useRef<number | null>(null);
  const chunkIndexRef = useRef(0);
  const isCancelledRef = useRef(false); // To handle cleanup during playback
  const CHUNK_SIZE = 1024;

  const stopPlayback = useCallback(() => {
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
      const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

      // Try center freq from filename — e.g. gqrx_20240101_433500000_2400000.wav
      const freqMatch = file.name.match(/_(\d{6,12})_/);
      if (freqMatch?.[1]) {
        const hz = parseInt(freqMatch[1], 10);
        if (hz > 100000) setCenterFreq((hz / 1e6).toFixed(3));
      }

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

  const handlePlay = useCallback(() => {
    if (!samplesRef.current) return;
    if (!centerFreq.trim()) {
      setError("Give Center frequency value before playback.");
      return;
    }
    setError(null);
    isCancelledRef.current = false;
    if (wavState !== "paused") {               // If not resuming from pause, reset to start
      chunkIndexRef.current = 0;
      setPosition(0);
    }
    setWavState("playing");

    const samples = samplesRef.current;
    const totalChunks = Math.floor(samples.length / CHUNK_SIZE);
    const intervalMs = (CHUNK_SIZE / sampleRate) * 1000 / speed;

    playTimerRef.current = window.setInterval(() => {
      if (isCancelledRef.current) {          // Check if playback was stopped during async operations
        isCancelledRef.current = false;
        return;
      }
      const idx = chunkIndexRef.current;
      if (idx >= totalChunks) {
        stopPlayback();
        setWavState("finished");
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
        source: "wav",
      };

      onChunk(signalChunk);
      chunkIndexRef.current += 1;
      setPosition((chunkIndexRef.current * CHUNK_SIZE) / sampleRate);
    }, intervalMs);
  }, [centerFreq, sampleRate, speed, onChunk, stopPlayback, wavState]); // Added WavState to dependencies to reset position when starting new playback

  const handlePause = useCallback(() => {
    isCancelledRef.current = true; // Set flag to prevent next chunk from playing
    stopPlayback();
    setWavState("paused");
  }, [stopPlayback]);

  const handleStop = useCallback(() => {
    stopPlayback();
    chunkIndexRef.current = 0;
    setPosition(0);
    setWavState(audioBufferRef.current ? "loaded" : "idle");
    onStop(); // Added to notify parent when WAV source is stopped
  }, [stopPlayback, onStop]);

  useEffect(() => {
    return () => stopPlayback();
  }, [stopPlayback]);

  const progressPct = duration > 0 ? (position / duration) * 100 : 0;

  return (
    <div style={{ display: "grid", gap: theme.spacing.md }}>
      {disabled && (
        <Banner type="warning" message="Another source is active. Stop it first." />
      )}

      {/* Upload area */}
      {wavState === "idle" && (
        <label
          style={{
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
            style={{ display: "none" }}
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
              background: theme.colors.surface,
              color: theme.colors.textPrimary,
              fontSize: "0.9em",
              width: 120,
              opacity: wavState === "playing" ? 0.6 : 1,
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
              background: theme.colors.surface,
              color: theme.colors.textPrimary,
              fontSize: "0.9em",
              opacity: wavState === "playing" ? 0.6 : 1,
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
                padding: `${theme.spacing.sm} ${theme.spacing.lg}`,
                backgroundColor: disabled ? theme.colors.surfaceAlt : theme.colors.primary,
                color: disabled ? theme.colors.textSecondary : theme.colors.surface,
                border: `1px solid ${disabled ? theme.colors.border : theme.colors.primary}`,
                borderRadius: theme.radius.sm,
                cursor: disabled ? "not-allowed" : "pointer",
                fontSize: "0.9em",
                fontWeight: 700,
              }}
            >
              {wavState === "finished" ? "▶ Play Again" : wavState === "paused" ? "▶ Resume" : "▶ Play"}
            </button>
          )}

          {wavState === "playing" && (
            <button
              type="button"
              onClick={handlePause}
              style={{
                padding: `${theme.spacing.sm} ${theme.spacing.lg}`,
                backgroundColor: theme.colors.warning,
                color: theme.colors.surface,
                border: `1px solid ${theme.colors.warning}`,
                borderRadius: theme.radius.sm,
                cursor: "pointer",
                fontSize: "0.9em",
                fontWeight: 700,
              }}
            >
              ⏸ Pause
            </button>
          )}

          {wavState !== "loaded" && (
            <button
              type="button"
              onClick={handleStop}
              style={{
                padding: `${theme.spacing.sm} ${theme.spacing.lg}`,
                backgroundColor: theme.colors.danger,
                color: theme.colors.surface,
                border: `1px solid ${theme.colors.danger}`,
                borderRadius: theme.radius.sm,
                cursor: "pointer",
                fontSize: "0.9em",
                fontWeight: 700,
              }}
            >
              ⏹ Stop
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
              padding: `${theme.spacing.sm} ${theme.spacing.sm}`,
              backgroundColor: "transparent",
              color: theme.colors.textSecondary,
              border: `1px solid ${theme.colors.border}`,
              borderRadius: theme.radius.sm,
              cursor: "pointer",
              fontSize: "0.9em",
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
}: {
  onChunk: (chunk: SignalChunk) => void;
  onStop: () => void; // Added to notify parent when streamer source is stopped
  disabled: boolean;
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

  const handleStart = useCallback(() => {
    setIsActive(true);

    // Try WebSocket first
    try {
      const wsProto = window.location.protocol === "https:" ? "wss" : "ws";
      const ws = new WebSocket(`${wsProto}://${window.location.hostname}:8000/ws/signal-analyzer`);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data as string) as any;
          if (data?.type !== "stream_data") return;
          const floatData = Array.isArray(data.signalData)
            ? new Float32Array(data.signalData)
            : new Float32Array();

          const chunk: SignalChunk = {
            samples: floatData,
            sampleRate: getNumber(data.metadata?.sample_rate, 1024),
            timestamp: Date.now(),
            centerFrequency: getNumber(data.metadata?.center_frequency, 0) || undefined,
            modulation: typeof data.metadata?.modulation === "string" ? data.metadata.modulation : undefined,
            source: "streamer",
          };
          onChunk(chunk);
        } catch { /* ignore */ }
      };
      ws.onerror = () => { /* fallback to mock — already running */ };
    } catch { /* ignore */ }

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
      const modulations = ["FM", "AM", "None"] as const;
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
  }, [onChunk, stopMock]);

  const handleStop = useCallback(() => {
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
      {disabled && (
        <Banner type="warning" message="Another source is active. Stop it first." />
      )}

      <div style={{ fontSize: "0.88em", color: theme.colors.textSecondary, lineHeight: 1.6 }}>
        Will try to connect to WebSocket. If device is not found, it will generate mock data (sine waves + noise).
      </div>

      <div style={{ display: "flex", gap: theme.spacing.sm, alignItems: "center" }}>
        <button
          type="button"
          onClick={handleStart}
          disabled={isActive || disabled}
          style={{
            padding: `${theme.spacing.sm} ${theme.spacing.lg}`,
            backgroundColor: isActive || disabled ? theme.colors.surfaceAlt : theme.colors.primary,
            color: isActive || disabled ? theme.colors.textSecondary : theme.colors.surface,
            border: `1px solid ${isActive || disabled ? theme.colors.border : theme.colors.primary}`,
            borderRadius: theme.radius.sm,
            cursor: isActive || disabled ? "not-allowed" : "pointer",
            fontSize: "0.9em",
            fontWeight: 700,
          }}
        >
          ▶ Start
        </button>

        <button
          type="button"
          onClick={handleStop}
          disabled={!isActive}
          style={{
            padding: `${theme.spacing.sm} ${theme.spacing.lg}`,
            backgroundColor: !isActive ? theme.colors.surfaceAlt : theme.colors.danger,
            color: !isActive ? theme.colors.textSecondary : theme.colors.surface,
            border: `1px solid ${!isActive ? theme.colors.border : theme.colors.danger}`,
            borderRadius: theme.radius.sm,
            cursor: !isActive ? "not-allowed" : "pointer",
            fontSize: "0.9em",
            fontWeight: 700,
          }}
        >
          ⏹ Stop
        </button>

        <div style={{ display: "flex", alignItems: "center", gap: theme.spacing.xs }}>
          <span style={{ color: isActive ? theme.colors.success : theme.colors.textSecondary, fontWeight: 800 }}>
            {isActive ? "●" : "○"}
          </span>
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
  onSpectrumUpdate,
  onWaterfallUpdate,
}: {
  onSpectrumUpdate: (spectrum: SignalData) => void;
  onWaterfallUpdate: (rows: number[][]) => void;
}) {
  const { theme } = useTheme();

  const [activeSource, setActiveSource] = useState<ActiveSource>("idle");
  const [activeTab, setActiveTab] = useState<"live" | "wav" | "streamer">("streamer");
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
  const [selectedSpectrogramHz, setSelectedSpectrogramHz] = useState<number | null>(null);
  const [spectrogramRows, setSpectrogramRows] = useState<number[][]>([]);
  const selectedSpectrogramHzRef = useRef<number | null>(null);
  const waterfallRowsRef = useRef<number[][]>([]);

  const handleSourceStop = useCallback(() => {
  setActiveSource("idle");
}, []); // Added to notify child tabs when live source is stopped
  const powerRange = useMemo(() => ({ min: DEFAULT_POWER_MIN, max: DEFAULT_POWER_MAX }), []);

  const extractSpectrogramBand = useCallback(
    (spectrum: SignalData, targetHz: number, halfWidthBins = 16) => {
      if (!spectrum.frequencies.length) return [];
      const idx = spectrum.frequencies.reduce((best, f, i) => {
        const bestF = spectrum.frequencies[best] ?? 0;
        return Math.abs(f - targetHz) < Math.abs(bestF - targetHz) ? i : best;
      }, 0);
      const start = Math.max(0, idx - halfWidthBins);
      const end = Math.min(spectrum.power.length, idx + halfWidthBins);
      return spectrum.power.slice(start, end);
    },
    [],
  );

  // Common chunk handler — teeno sources yahan aate hain
  const handleChunk = useCallback(
    (chunk: SignalChunk) => {
      // Update active source
      setActiveSource(chunk.source);

      // Compute spectrum with windowing
      const spectrum = computeSpectrum(chunk.samples, chunk.sampleRate, windowType);

      // Update plots
      onSpectrumUpdate(spectrum);
      const updated = [spectrum.power, ...waterfallRowsRef.current].slice(0, 200);
      waterfallRowsRef.current = updated;
      onWaterfallUpdate(updated);

      // Update spectrogram band
      const specHz = selectedSpectrogramHzRef.current;
      if (specHz !== null) {
        const band = extractSpectrogramBand(spectrum, specHz);
        if (band.length > 0) {
          setSpectrogramRows((prev) => [band, ...prev].slice(0, 200));
        }
      }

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
    [windowType, onSpectrumUpdate, onWaterfallUpdate, extractSpectrogramBand],
  );

  const handleTabClick = useCallback(
    (tab: "live" | "wav" | "streamer") => {
      if (activeSource !== "idle" && tab !== activeTab) return; // locked
      setActiveTab(tab);
    },
    [activeSource, activeTab],
  );

  const selectSpectrogram = useCallback(
    (hz: number) => {
      setSelectedSpectrogramHz(hz);
      selectedSpectrogramHzRef.current = hz;
      setSpectrogramRows([buildPlaceholderSpectrogramBand()]);
    },
    [],
  );

  const streamTableColumns = useMemo(() => {
    const first = streamData[streamData.length - 1]?.metadata;
    const freqs = Array.isArray(first?.frequencies) ? (first.frequencies as number[]) : [];
    return freqs.slice(0, 8);
  }, [streamData]);

  const TABS: { key: "live" | "wav" | "streamer"; label: string }[] = [
    { key: "live", label: "Live" },
    { key: "wav", label: "WAV File" },
    { key: "streamer", label: "Streamer" },
  ];

  return (
    <Card>
      <div style={{ display: "grid", gap: theme.spacing.lg, padding: theme.spacing.md }}>

        {/* Header */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderBottom: `1px solid ${theme.colors.border}`,
            paddingBottom: theme.spacing.sm,
            flexWrap: "wrap",
            gap: theme.spacing.sm,
          }}
        >
          <h4 style={{ margin: 0, color: theme.colors.primary, fontSize: "1.1em", fontWeight: 800 }}>
            Signal Source
          </h4>

          {/* Window selector */}
          <div style={{ display: "flex", alignItems: "center", gap: theme.spacing.sm }}>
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
                background: theme.colors.surface,
                color: theme.colors.textPrimary,
                fontSize: "0.85em",
              }}
            >
              {WINDOW_OPTIONS.map((w) => (
                <option key={w.value} value={w.value}>{w.label}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Tabs */}
        <div style={{ display: "grid", gap: theme.spacing.md }}>
          <div style={{ display: "flex", gap: theme.spacing.xs, borderBottom: `1px solid ${theme.colors.border}`, paddingBottom: theme.spacing.xs }}>
            {TABS.map(({ key, label }) => {
              const isLocked = activeSource !== "idle" && key !== activeTab;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleTabClick(key)}
                  title={isLocked ? "Pehle current source stop karo" : undefined}
                  style={{
                    padding: `${theme.spacing.xs} ${theme.spacing.md}`,
                    backgroundColor: activeTab === key ? theme.colors.primary : "transparent",
                    color: isLocked
                      ? theme.colors.textSecondary
                      : activeTab === key
                        ? theme.colors.surface
                        : theme.colors.textPrimary,
                    border: activeTab === key
                      ? `1px solid ${theme.colors.primary}`
                      : "1px solid transparent",
                    borderRadius: theme.radius.sm,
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

          {/* Tab Content */}
          <div style={{ minHeight: 160 }}>
            {activeTab === "live" && (
              <LiveTab
                onChunk={handleChunk}
                onStop={handleSourceStop}  // live tab ke andar hi stop button hoga
                disabled={activeSource !== "idle" && activeSource !== "live"}
              />
            )}
            {activeTab === "wav" && (
              <WavTab
                onChunk={handleChunk}
                onStop={handleSourceStop}  // wav tab ke andar hi stop button hoga
                disabled={activeSource !== "idle" && activeSource !== "wav"}
              />
            )}
            {activeTab === "streamer" && (
              <StreamerTab
                onChunk={handleChunk}
                onStop={handleSourceStop} // streamer tab ke andar hi stop button hoga
                disabled={activeSource !== "idle" && activeSource !== "streamer"}
              />
            )}
          </div>
        </div>

        {/* Stats */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: theme.spacing.sm,
            padding: theme.spacing.sm,
            backgroundColor: activeSource !== "idle" ? `${theme.colors.primary}10` : theme.colors.surfaceAlt,
            borderRadius: theme.radius.sm,
            border: `1px solid ${activeSource !== "idle" ? theme.colors.primary : theme.colors.border}`,
          }}
        >
          <MetricCard label="Source" value={activeSource === "idle" ? "—" : activeSource.toUpperCase()} />
          <MetricCard label="Packets" value={streamStats.packetsReceived} />
          <MetricCard label="Data Size" value={formatBytes(streamStats.totalBytes)} />
          <MetricCard
            label="Avg Frequency"
            value={
              streamStats.averageFrequency > 0
                ? `${(streamStats.averageFrequency / 1e9).toFixed(3)} GHz`
                : "—"
            }
          />
        </div>

        {/* Packets Table */}
        {streamData.length > 0 && (
          <>
            <div
              style={{
                padding: theme.spacing.sm,
                backgroundColor: theme.colors.background,
                border: `1px solid ${theme.colors.border}`,
                borderRadius: theme.radius.sm,
                maxHeight: 360,
                overflow: "auto",
              }}
            >
              <h5 style={{ margin: `0 0 ${theme.spacing.sm} 0`, color: theme.colors.primary }}>
                Stream Packets (latest {Math.min(streamData.length, STREAM_TABLE_ROWS)})
              </h5>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr>
                      {["Time", "Source", "Center Freq", "Modulation", "Noise"].map((col) => (
                        <th
                          key={col}
                          style={{
                            textAlign: "left",
                            padding: 10,
                            borderBottom: `1px solid ${theme.colors.border}`,
                            fontSize: "0.85em",
                          }}
                        >
                          {col}
                        </th>
                      ))}
                      {streamTableColumns.map((hz) => (
                        <th
                          key={hz}
                          style={{ textAlign: "left", padding: 10, borderBottom: `1px solid ${theme.colors.border}` }}
                        >
                          <button
                            type="button"
                            onClick={() => selectSpectrogram(hz)}
                            style={{
                              border: "none",
                              background: "transparent",
                              cursor: "pointer",
                              color: theme.colors.primary,
                              fontWeight: 900,
                              fontSize: "0.85em",
                            }}
                            title="Click to plot spectrogram"
                          >
                            {typeof hz === "number" ? hz.toFixed(1) : hz} Hz
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {streamData
                      .slice(-STREAM_TABLE_ROWS)
                      .slice()
                      .reverse()
                      .map((packet) => {
                        const meta = packet.metadata;
                        const ts = getNumber(meta.timestamp, packet.receivedAt);
                        const center = getNumber(meta.center_frequency, 0);
                        const modulation = typeof meta.modulation === "string" ? meta.modulation : "—";
                        const noise = getNumber(meta.noise_level, NaN);
                        const source = typeof meta.source === "string" ? meta.source : "—";
                        const isSelected = selectedPacket?.receivedAt === packet.receivedAt;
                        const displayTimeMs = ts > 1e12 ? ts : ts * 1000;

                        return (
                          <tr
                            key={packet.receivedAt}
                            onClick={() => setSelectedPacket(packet)}
                            style={{
                              background: isSelected ? `${theme.colors.primary}15` : "transparent",
                              cursor: "pointer",
                            }}
                          >
                            <td style={{ padding: 10, borderBottom: `1px solid ${theme.colors.border}`, fontSize: "0.85em" }}>
                              {new Date(displayTimeMs).toLocaleTimeString()}
                              {isSelected && (
                                <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 900, color: theme.colors.primary }}>
                                  ✓
                                </span>
                              )}
                            </td>
                            <td style={{ padding: 10, borderBottom: `1px solid ${theme.colors.border}`, fontSize: "0.85em" }}>
                              <span
                                style={{
                                  padding: "2px 6px",
                                  borderRadius: 999,
                                  fontSize: 11,
                                  fontWeight: 700,
                                  backgroundColor:
                                    source === "live"
                                      ? `${theme.colors.success}20`
                                      : source === "wav"
                                        ? `${theme.colors.info}20`
                                        : `${theme.colors.primary}20`,
                                  color:
                                    source === "live"
                                      ? theme.colors.success
                                      : source === "wav"
                                        ? theme.colors.info
                                        : theme.colors.primary,
                                }}
                              >
                                {source.toUpperCase()}
                              </span>
                            </td>
                            <td style={{ padding: 10, borderBottom: `1px solid ${theme.colors.border}`, fontSize: "0.85em" }}>
                              {center ? `${(center / 1e9).toFixed(6)} GHz` : "—"}
                            </td>
                            <td style={{ padding: 10, borderBottom: `1px solid ${theme.colors.border}`, fontSize: "0.85em" }}>
                              {modulation}
                            </td>
                            <td style={{ padding: 10, borderBottom: `1px solid ${theme.colors.border}`, fontSize: "0.85em" }}>
                              {Number.isFinite(noise) ? noise.toFixed(1) + " dB" : "—"}
                            </td>
                            {streamTableColumns.map((hz) => (
                              <td
                                key={`${packet.receivedAt}-${hz}`}
                                style={{ padding: 10, borderBottom: `1px solid ${theme.colors.border}` }}
                              >
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); selectSpectrogram(hz); }}
                                  style={{
                                    border: `1px solid ${theme.colors.border}`,
                                    background: theme.colors.surfaceAlt,
                                    color: theme.colors.textPrimary,
                                    borderRadius: 999,
                                    padding: "2px 8px",
                                    cursor: "pointer",
                                    fontWeight: 700,
                                    fontSize: "0.8em",
                                  }}
                                >
                                  Plot
                                </button>
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Spectrogram */}
            {selectedSpectrogramHz !== null && (
              <div
                style={{
                  padding: theme.spacing.sm,
                  backgroundColor: theme.colors.background,
                  border: `1px solid ${theme.colors.border}`,
                  borderRadius: theme.radius.sm,
                  display: "grid",
                  gap: theme.spacing.md,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                  <div style={{ fontWeight: 800, color: theme.colors.primary }}>
                    Spectrogram (band around {selectedSpectrogramHz.toFixed(1)} Hz)
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSpectrogramHz(null);
                      selectedSpectrogramHzRef.current = null;
                      setSpectrogramRows([]);
                    }}
                    style={{
                      border: `1px solid ${theme.colors.border}`,
                      borderRadius: theme.radius.md,
                      background: theme.colors.surfaceAlt,
                      color: theme.colors.textPrimary,
                      padding: `${theme.spacing.xs} ${theme.spacing.sm}`,
                      cursor: "pointer",
                      fontWeight: 700,
                    }}
                  >
                    Clear
                  </button>
                </div>
                <WaterfallCard rows={spectrogramRows} powerRange={powerRange} />
              </div>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
// import { useCallback, useEffect, useMemo, useRef, useState } from "react";
// import { isAxiosError } from "axios";
// import api from "../../api/axios";
// import AppLayout from "../../components/layout/AppLayout";
// import PageContainer from "../../components/layout/PageContainer";
// import {
//   getTcpClientStatus,
//   getTcpListenerHealth,
//   type TcpClientStatus,
//   type TcpListenerHealth,
// } from "../../api/tcpListener";
// import { useTheme } from "../../context/ThemeContext";

// // Signal Analyzer Cards
// //import OperationModeCard from "../../components/signal-analyzer/OperationModeCard";
// //import LicenseOptionsCard from "../../components/signal-analyzer/LicenseOptionsCard";
// //import DeviceControlCard from "../../components/signal-analyzer/DeviceControlCard";
// // import ProtocolStatsCard from "../../components/signal-analyzer/ProtocolStatsCard";
// // import RecentMessagesCard from "../../components/signal-analyzer/RecentMessagesCard";
// import StreamerCard from "../../components/signal-analyzer/StreamerCard";
// import Card from "../../components/ui/Card";
// import SignalFiltersPanel from "../../modules/signal-analyzer/components/SignalFiltersPanel";
// import SignalSummaryCards from "../../modules/signal-analyzer/components/SignalSummaryCards";
// import RealTimeSpectrumPanel from "../../modules/signal-analyzer/components/RealTimeSpectrumPanel";
// import ReceiverLocationsPanel from "../../modules/signal-analyzer/components/ReceiverLocationsPanel";
// import LocationListPanel from "../../modules/signal-analyzer/components/LocationListPanel";
// import DetectedSignalsTable from "../../modules/signal-analyzer/components/DetectedSignalsTable";
// import SignalDetailsPanel from "../../modules/signal-analyzer/components/SignalDetailsPanel";
// import SignalWaveformPanel from "../../modules/signal-analyzer/components/SignalWaveformPanel";
// // NOTE: Injected CSS block is added in the JSX below to avoid CSS module import typing issues.
// import SignalAnalyticsRow from "../../modules/signal-analyzer/components/SignalAnalyticsRow";
// import useSignalFilters from "../../modules/signal-analyzer/hooks/useSignalFilters";
// import useDisplayMode, { type DisplayMode } from "../../modules/signal-analyzer/hooks/useDisplayMode";
// import useReceiverLocations from "../../modules/signal-analyzer/hooks/useReceiverLocations";
// import { BAND_OPTIONS, SIGNAL_TYPE_OPTIONS } from "../../modules/signal-analyzer/constants/filterOptions";
// import type { SignalData, ActiveSource } from "../../types/signalAnalyzer";
// import type { DetectedSignal, SignalSummary } from "../../modules/signal-analyzer/types/signalAnalyzer.types";
// import type {
//   BandUtilizationItem,
//   TopFrequencyItem,
//   ClassificationItem,
//   IncidentItem,
//   SignalStats,
// } from "../../modules/signal-analyzer/hooks/useSignalAnalytics";

// const REFRESH_MS = 5000;
// const DEFAULT_POWER_MIN = -120;
// const DEFAULT_POWER_MAX = -60;
// const DEFAULT_SAMPLE_RATE = 1024;
// const MAX_WATERFALL_ROWS = 256;
// const LOG_LIMIT = 20;

// const EMPTY_SPECTRUM: SignalData = {
//   frequencies: [],
//   power: [],
//   sampleRate: DEFAULT_SAMPLE_RATE,
// };

// const DEFAULT_SUMMARY: SignalSummary = {
//   knownSignals: 0,
//   unknownSignals: 0,
//   droneSignals: 0,
//   pmrUsage: 0,
//   tetraSignals: 0,
//   loraSignals: 0,
//   hfSignals: 0,
//   totalDetections: 0,
// };

// const DEFAULT_BAND_UTILIZATION: BandUtilizationItem[] = [
//   { band: "VHF", pct: 0, color: "#22c55e" },
//   { band: "UHF", pct: 0, color: "#3b82f6" },
//   { band: "HF", pct: 0, color: "#ef4444" },
// ];

// const DEFAULT_INCIDENTS: IncidentItem[] = [
//   { label: "Drone Intrusions", count: 0, icon: "🚁", color: "#a855f7" },
//   { label: "PMR Radio Usage", count: 0, icon: "📻", color: "#f43f5e" },
//   { label: "TETRA Activity", count: 0, icon: "📡", color: "#22c55e" },
//   { label: "HF Communications", count: 0, icon: "📶", color: "#facc15" },
// ];

// const DEFAULT_STATS: SignalStats = {
//   totalDetections: 0,
//   totalUniqueSignals: 0,
//   activeSignals: 0,
//   avgStrengthDbm: 0,
//   strongestDbm: 0,
//   weakestDbm: 0,
// };

// function mapBackendSignalToFrontend(sig: any): DetectedSignal {
//   let frequency = "—";
//   if (sig.frequency_hz != null) {
//     if (sig.frequency_hz >= 1e9) {
//       frequency = `${(sig.frequency_hz / 1e9).toFixed(3)} GHz`;
//     } else {
//       frequency = `${(sig.frequency_hz / 1e6).toFixed(3)} MHz`;
//     }
//   }

//   let bandwidth = "—";
//   if (sig.bandwidth_hz != null) {
//     if (sig.bandwidth_hz >= 1e6) {
//       bandwidth = `${(sig.bandwidth_hz / 1e6).toFixed(1)} MHz`;
//     } else if (sig.bandwidth_hz >= 1e3) {
//       bandwidth = `${(sig.bandwidth_hz / 1e3).toFixed(1)} kHz`;
//     } else {
//       bandwidth = `${sig.bandwidth_hz.toFixed(0)} Hz`;
//     }
//   }

//   const strengthDbm = sig.power_dbm != null ? Math.round(sig.power_dbm) : -120;
//   const strength = sig.power_dbm != null ? `${strengthDbm} dBm` : "—";

//   let time = "—";
//   if (sig.timestamp) {
//     time = new Date(sig.timestamp).toLocaleTimeString();
//   }

//   let gpsCoordinates = "—";
//   if (sig.latitude != null && sig.longitude != null) {
//     const latDir = sig.latitude >= 0 ? "N" : "S";
//     const lonDir = sig.longitude >= 0 ? "E" : "W";
//     gpsCoordinates = `${Math.abs(sig.latitude).toFixed(4)}° ${latDir}, ${Math.abs(sig.longitude).toFixed(4)}° ${lonDir}`;
//   }

//   return {
//     id: String(sig.id),
//     time,
//     type: sig.signal_type || "Unknown",
//     band: sig.band || "UHF",
//     frequency,
//     bandwidth,
//     modulation: sig.modulation || "UNKNOWN",
//     identification: sig.identification || "Unidentified Signal",
//     receiver: sig.receiver_name || sig.receiver_name_snapshot || "Unknown System",
//     strength,
//     strengthDbm,
//     gpsCoordinates,
//     audioDurationMs: sig.audio_duration_ms ?? undefined,
//     timestamp: sig.timestamp,
//     frequencyHz: sig.frequency_hz,
//   };
// }

// function mapBackendIncidentsToFrontend(backendIncidents: any[]): IncidentItem[] {
//   let drones = 0;
//   let pmr = 0;
//   let tetra = 0;
//   let hf = 0;

//   for (const inc of backendIncidents) {
//     const type = (inc.incident_type || "").toLowerCase();
//     if (type.includes("drone")) {
//       drones++;
//     } else if (type.includes("pmr")) {
//       pmr++;
//     } else if (type.includes("tetra")) {
//       tetra++;
//     } else if (type.includes("hf")) {
//       hf++;
//     }
//   }

//   return [
//     { label: "Drone Intrusions", count: drones, icon: "🚁", color: "#a855f7" },
//     { label: "PMR Radio Usage", count: pmr, icon: "📻", color: "#f43f5e" },
//     { label: "TETRA Activity", count: tetra, icon: "📡", color: "#22c55e" },
//     { label: "HF Communications", count: hf, icon: "📶", color: "#facc15" },
//   ];
// }

// type SignalLogEntry = {
//   id: number;
//   frequency_hz: number | null;
//   power_dbm: number | null;
//   timestamp: string;
//   source_id?: string | null;
//   center_frequency_hz?: number | null;
//   modulation: string;
//   snr_db?: number | null;
//   classification?: string | null;
//   confidence?: number | null;
// };


// function parseLocalDatetime(str: string): Date {
//   if (!str) return new Date();
//   const [datePart, timePart] = str.split("T");
//   if (!datePart || !timePart) return new Date(str);
//   const [year, month, day] = datePart.split("-").map(Number);
//   const [hour, minute, second = 0] = timePart.split(":").map(Number);
//   return new Date(year, month - 1, day, hour, minute, second);
// }


// const USE_LIVE_DECODIO_WS = true;

// export default function OperatorSignalAnalyzerPage() {
//   const { theme } = useTheme();
//   const fetchLocations = useReceiverLocations((s) => s.fetch);
//   const mountedRef = useRef(true);

//   const leftPanelRef = useRef<HTMLDivElement>(null);
//   const [leftPanelHeight, setLeftPanelHeight] = useState<number | null>(null);
//   const [isDesktop, setIsDesktop] = useState(window.innerWidth > 1024);
//   const signalsRef = useRef<DetectedSignal[]>([]);
//   const pageLoadTimeRef = useRef(new Date());
//   const isFetchingDashboardRef = useRef(false);
//   const isFetchingSpectrumRef = useRef(false);
//   const isFetchingLogsRef = useRef(false);

//   // Live WebSocket state & batching refs for Phase 1 & 2
//   const [wsStatus, setWsStatus] = useState<"disconnected" | "connecting" | "connected">("disconnected");
//   const [liveMetadata, setLiveMetadata] = useState<LiveMetadata | null>(null);
//   const latestFFTRef = useRef<{ frequencies: number[]; powers: number[]; timestamp?: string } | null>(null);
//   const animFrameRef = useRef<number | null>(null);
//   const wsRef = useRef<WebSocket | null>(null);
//   const waterfallRowsRef = useRef<number[][]>([]);
//   const frameCountRef = useRef<number>(0);
//   const lastFpsCalcTimeRef = useRef<number>(Date.now());
//   const framesSinceCalcRef = useRef<number>(0);
//   const currentFpsRef = useRef<number>(0);

//   const {
//     filters,
//     applyFilters,
//     resetFilters,
//     setFrequencyRange,
//     setSignalStrength,
//     setStartTime,
//     setEndTime,
//     setModulation,
//     setLocation,
//     toggleBand,
//     toggleSignalType,
//   } = useSignalFilters();

//   // Center Frequency & Span declared independently for receiver tuning (default tuning values)
//   const [centerFrequency, setCenterFrequency] = useState<number>(17.020);
//   const [span, setSpan] = useState<number>(5.0);

//   const handleFrequencyChange = useCallback((center: number, spanVal: number) => {
//     setCenterFrequency(center);
//     setSpan(spanVal);
//   }, []);

//   // Future support to tune receiver based on active filters range
//   const tuneReceiverFromFilters = useCallback(() => {
//     const center = (filters.minFrequencyMhz + filters.maxFrequencyMhz) / 2;
//     const nextSpan = filters.maxFrequencyMhz - filters.minFrequencyMhz;
//     setCenterFrequency(center);
//     setSpan(nextSpan);
//   }, [filters.minFrequencyMhz, filters.maxFrequencyMhz]);

//   // Clear waterfall history when tuning parameters change to prevent stretched images
//   const prevCenterFrequencyRef = useRef(centerFrequency);
//   const prevSpanRef = useRef(span);

//   useEffect(() => {
//     const centerChanged = Math.abs(centerFrequency - prevCenterFrequencyRef.current) > 0.001;
//     const spanChanged = Math.abs(span - prevSpanRef.current) > 0.001;

//     if (centerChanged || spanChanged) {
//       waterfallRowsRef.current = [];
//       setWaterfallRows([]);
//       setDisplayWaterfallRows([]);
//     }

//     prevCenterFrequencyRef.current = centerFrequency;
//     prevSpanRef.current = span;
//   }, [centerFrequency, span]);


//   // TCP Listener state
//   const [tcpClientStatus, setTcpClientStatus] = useState<TcpClientStatus | null>(null);
//   const [tcpListenerHealth, setTcpListenerHealth] = useState<TcpListenerHealth | null>(null);
//   const [loading, setLoading] = useState(true);
//   const [error, setError] = useState<string | null>(null);

//   // Controlled streaming state
//   const [isRunning, setIsRunning] = useState(false);
//   const [paused, setPaused] = useState(false);

//   // Chart state — updated from live WebSocket or /signal/spectrum
//   const [latestSpectrum, setLatestSpectrum] = useState<SignalData>(EMPTY_SPECTRUM);
//   const [waterfallRows, setWaterfallRows] = useState<number[][]>([[]]);
//   const [displaySpectrum, setDisplaySpectrum] = useState<SignalData>(EMPTY_SPECTRUM);
//   const [displayWaterfallRows, setDisplayWaterfallRows] = useState<number[][]>([[]]);
//   const [signalLogs, setSignalLogs] = useState<SignalLogEntry[]>([]);
//   const [logsLoading, setLogsLoading] = useState(true);
//   const [logsError, setLogsError] = useState<string | null>(null);
//   const [spectrumLoading, setSpectrumLoading] = useState(true);
//   const [spectrumError, setSpectrumError] = useState<string | null>(null);
//   const { displayMode, setDisplayMode } = useDisplayMode();
//   const [activeSource, setActiveSource] = useState<ActiveSource>("idle");

//   // Selected signal for details + waveform panels
//   const [selectedSignal, setSelectedSignal] = useState<DetectedSignal | null>(null);

//   // Live Dashboard API states
//   const [summary, setSummary] = useState<SignalSummary>(DEFAULT_SUMMARY);
//   const [signals, setSignals] = useState<DetectedSignal[]>([]);

//   useEffect(() => {
//     signalsRef.current = signals;
//   }, [signals]);

//   // Phase 1: Live Decodio WebSocket Connection Effect
//   useEffect(() => {
//     if (!USE_LIVE_DECODIO_WS) return;

//     let reconnectTimeoutId: number | null = null;

//     const connectWebSocket = () => {
//       if (!mountedRef.current) return;
//       setWsStatus("connecting");
//       const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
//       const host = window.location.hostname || "localhost";
//       const wsUrl = `${protocol}//${host}:8000/ws/signal-analyzer/live?bypass_auth=true`;

//       console.log(`[SignalAnalyzer] Connecting to live WebSocket: ${wsUrl}`);
//       const ws = new WebSocket(wsUrl);
//       wsRef.current = ws;

//       ws.onopen = () => {
//         if (!mountedRef.current) return;
//         console.log("[SignalAnalyzer] Live Decodio WebSocket connected successfully");
//         setWsStatus("connected");
//         setSpectrumLoading(false);
//         setSpectrumError(null);
//       };

//       ws.onmessage = (event) => {
//         if (!mountedRef.current) return;
//         try {
//           const data = JSON.parse(event.data);
//           if (data && data.type === "fft_data") {
//             const freqs = Array.isArray(data.frequencies) ? data.frequencies : [];
//             const powers = Array.isArray(data.powers) ? data.powers : [];

//             frameCountRef.current += 1;
//             framesSinceCalcRef.current += 1;

//             const now = Date.now();
//             const elapsedSec = (now - lastFpsCalcTimeRef.current) / 1000;
//             if (elapsedSec >= 1.0) {
//               currentFpsRef.current = Math.round(framesSinceCalcRef.current / elapsedSec);
//               framesSinceCalcRef.current = 0;
//               lastFpsCalcTimeRef.current = now;
//             }

//             latestFFTRef.current = {
//               frequencies: freqs,
//               powers: powers,
//               timestamp: data.timestamp,
//             };

//             // Accumulate history persistently in background ref
//             waterfallRowsRef.current = [powers, ...waterfallRowsRef.current].slice(0, MAX_WATERFALL_ROWS);

//             if (data.center_frequency && data.visible_bandwidth) {
//               const cfMhz = data.center_frequency / 1e6;
//               const spanMhz = data.visible_bandwidth / 1e6;
//               setCenterFrequency(cfMhz);
//               setSpan(spanMhz);
//             }

//             setLiveMetadata({
//               wsStatus: "connected",
//               deviceId: data.device_id ?? 1,
//               centerFrequencyHz: data.center_frequency ?? 17020000,
//               visibleBandwidthHz: data.visible_bandwidth ?? 5000000,
//               fftSize: powers.length || 5120,
//               lastTimestamp: data.timestamp || new Date().toISOString(),
//               frameCount: frameCountRef.current,
//               fps: currentFpsRef.current,
//             });
//           }
//         } catch (err) {
//           console.error("[SignalAnalyzer] Error parsing WebSocket message:", err);
//         }
//       };

//       ws.onerror = (err) => {
//         console.warn("[SignalAnalyzer] Live WebSocket error:", err);
//       };

//       ws.onclose = () => {
//         if (!mountedRef.current) return;
//         console.log("[SignalAnalyzer] Live WebSocket closed. Reconnecting in 3s...");
//         setWsStatus("disconnected");
//         setLiveMetadata((prev) => prev ? { ...prev, wsStatus: "disconnected" } : null);
//         wsRef.current = null;
//         reconnectTimeoutId = window.setTimeout(() => {
//           connectWebSocket();
//         }, 3000);
//       };
//     };

//     connectWebSocket();

//     return () => {
//       if (reconnectTimeoutId) window.clearTimeout(reconnectTimeoutId);
//       if (wsRef.current) {
//         wsRef.current.close();
//         wsRef.current = null;
//       }
//     };
//   }, []);

//   // Phase 1: High-Performance Batching via requestAnimationFrame
//   useEffect(() => {
//     if (!USE_LIVE_DECODIO_WS) return;

//     const updateLoop = () => {
//       if (latestFFTRef.current) {
//         const frame = latestFFTRef.current;
//         latestFFTRef.current = null;

//         const spectrum: SignalData = {
//           frequencies: frame.frequencies,
//           power: frame.powers,
//           sampleRate: DEFAULT_SAMPLE_RATE,
//         };

//         setLatestSpectrum(spectrum);
//         if (!paused) {
//           setDisplaySpectrum(spectrum);
//           setWaterfallRows([...waterfallRowsRef.current]);
//           setDisplayWaterfallRows([...waterfallRowsRef.current]);
//         }
//       }
//       animFrameRef.current = requestAnimationFrame(updateLoop);
//     };

//     animFrameRef.current = requestAnimationFrame(updateLoop);

//     return () => {
//       if (animFrameRef.current) {
//         cancelAnimationFrame(animFrameRef.current);
//       }
//     };
//   }, [paused]);
//   const [bandUtilization, setBandUtilization] = useState<BandUtilizationItem[]>(DEFAULT_BAND_UTILIZATION);
//   const [topFrequencies, setTopFrequencies] = useState<TopFrequencyItem[]>([]);
//   const [classification, setClassification] = useState<ClassificationItem[]>([]);
//   const [incidents, setIncidents] = useState<IncidentItem[]>(DEFAULT_INCIDENTS);
//   const [stats, setStats] = useState<SignalStats>(DEFAULT_STATS);

//   // powerRange — shared by FrequencyPowerCard + WaterfallCard (fixed scale)
//   const powerRange = useMemo(() => {
//     return { min: DEFAULT_POWER_MIN, max: DEFAULT_POWER_MAX };
//   }, []);

//   // Protocol stats
//   // const protocolStats = useMemo(() => {
//   //   const stats = new Map<string, { count: number; bytes: number; duration: number }>();
//   //   for (const message of tcpClientStatus?.recent_messages ?? []) {
//   //     const protocol = message.protocol ?? "unknown";
//   //     const existing = stats.get(protocol) ?? { count: 0, bytes: 0, duration: 0 };
//   //     existing.count += 1;
//   //     existing.bytes += (message.byte_length ?? 0) as number;
//   //     existing.duration += (message.duration_seconds ?? 0) as number;
//   //     stats.set(protocol, existing);
//   //   }
//   //   return stats;
//   // }, [tcpClientStatus?.recent_messages]);

//   // Recent messages
//   // const recentMessages = useMemo(() => {
//   //   return (tcpClientStatus?.recent_messages ?? []).slice().reverse().slice(0, 20);
//   // }, [tcpClientStatus?.recent_messages]);

//   const hasSpectrumData = latestSpectrum.power.length > 0 && latestSpectrum.frequencies.length > 0;

//   // TCP polling
//   const fetchData = useCallback(async () => {
//     try {
//       setError(null);
//       const [statusResponse, healthResponse] = await Promise.all([
//         getTcpClientStatus(),
//         getTcpListenerHealth(),
//       ]);
//       if (!mountedRef.current) return;
//       setTcpClientStatus(statusResponse.data);
//       setTcpListenerHealth(healthResponse.data);
//     } catch (err) {
//       if (!mountedRef.current) return;
//       setError(
//         (isAxiosError(err as any)
//           ? ((err as any).response?.data?.detail ?? (err as any).message)
//           : "Failed to fetch TCP client data") as string,
//       );

//     } finally {
//       if (!mountedRef.current) return;
//       setLoading(false);
//     }
//   }, []);


//   const fetchSpectrum = useCallback(async () => {
//     if (USE_LIVE_DECODIO_WS) return;
//     if (isFetchingSpectrumRef.current) return;
//     isFetchingSpectrumRef.current = true;
//     try {
//       setSpectrumError(null);
//       setSpectrumLoading(true);
//       const response = await api.get<{
//         frequencies: number[];
//         powers: number[];
//         timestamp: string;
//       }>("/signal/spectrum");

//       console.log("[SignalAnalyzer] /signal/spectrum response", response.data);

//       const spectrum: SignalData = {
//         frequencies: Array.isArray(response.data.frequencies)
//           ? response.data.frequencies
//           : [],
//         power: Array.isArray(response.data.powers) ? response.data.powers : [],
//         sampleRate: DEFAULT_SAMPLE_RATE,
//       };

//       if (!mountedRef.current) return;
//       setLatestSpectrum(spectrum);
//       waterfallRowsRef.current = [spectrum.power, ...waterfallRowsRef.current].slice(0, MAX_WATERFALL_ROWS);
//       setWaterfallRows([...waterfallRowsRef.current]);
//       if (!paused) {
//         setDisplaySpectrum(spectrum);
//         setDisplayWaterfallRows([...waterfallRowsRef.current]);
//       }
//       console.log("[SignalAnalyzer] chart update", spectrum);
//     } catch (err: unknown) {
//       if (!mountedRef.current) return;
//       console.error("[SignalAnalyzer] Failed to fetch signal spectrum", err);
//       const e = err as any;
//       setSpectrumError(
//         isAxiosError(e)
//           ? (e.response?.data?.detail ?? e.message)
//           : "Failed to fetch signal spectrum",
//       );
//       // IMPORTANT: keep last known spectrum to prevent UI blinking on poll restarts.
//     } finally {
//       isFetchingSpectrumRef.current = false;
//       if (mountedRef.current) {
//         setSpectrumLoading(false);
//       }
//     }
//   }, [paused]);

//   useEffect(() => {
//     if (!paused) {
//       setDisplaySpectrum(latestSpectrum);
//       setDisplayWaterfallRows(waterfallRows);
//     }
//   }, [paused, latestSpectrum, waterfallRows]);

//   const fetchSignalLogs = useCallback(async () => {
//     if (isFetchingLogsRef.current) return;
//     isFetchingLogsRef.current = true;
//     try {
//       setLogsError(null);
//       setLogsLoading(true);
//       const response = await api.get<SignalLogEntry[]>("/signal/logs", {
//         params: { limit: LOG_LIMIT },
//       });

//       console.log("[SignalAnalyzer] /signal/logs response", response.data);

//       if (!mountedRef.current) return;
//       setSignalLogs(Array.isArray(response.data) ? response.data : []);
//     } catch (err: unknown) {
//       if (!mountedRef.current) return;
//       console.error("[SignalAnalyzer] Failed to fetch signal logs", err);

//       const e = err as any;
//       setLogsError(
//         isAxiosError(e)
//           ? (e.response?.data?.detail ?? e.message)
//           : "Failed to fetch signal logs",
//       );
//       // IMPORTANT: keep last known logs to prevent UI blinking on poll restarts.
//     } finally {
//       isFetchingLogsRef.current = false;
//       if (mountedRef.current) {
//         setLogsLoading(false);
//       }
//     }
//   }, []);

//   const fetchDashboardData = useCallback(async () => {
//     if (filters.bands.length === 0) {
//       if (mountedRef.current) {
//         setSummary(DEFAULT_SUMMARY);
//         setSignals([]);
//         setBandUtilization([]);
//         setTopFrequencies([]);
//         setClassification([]);
//         setIncidents([]);
//         setStats(DEFAULT_STATS);
//       }
//       return;
//     }
//     if (isFetchingDashboardRef.current) return;
//     isFetchingDashboardRef.current = true;
//     try {
//       const params: any = {};
//       if (filters.minFrequencyMhz > 0) params.min_freq_hz = filters.minFrequencyMhz * 1e6;
//       if (filters.maxFrequencyMhz > 0) params.max_freq_hz = filters.maxFrequencyMhz * 1e6;
//       const allBands = BAND_OPTIONS;
//       if (filters.bands.length > 0 && filters.bands.length !== allBands.length) {
//         params.band = filters.bands[0];
//       }
//       const allSignalTypes = SIGNAL_TYPE_OPTIONS;
//       if (filters.signalTypes.length > 0 && filters.signalTypes.length !== allSignalTypes.length) {
//         const typeMap: Record<string, string> = {
//           "Drone Signals": "Drone Signal",
//           "PMR Radios": "PMR",
//           "TETRA": "TETRA",
//           "LoRa / LoRaWAN": "LoRa/LoRaWAN",
//         };
//         const selectedType = filters.signalTypes[0];
//         params.signal_type = typeMap[selectedType] || selectedType;
//       }

//       // Check if the newest signal in current state is newer than filters.endTime.
//       // If so, update the filter to include it.
//       let effectiveEndTime = filters.endTime;
//       const currentSignals = signalsRef.current;
//       if (currentSignals.length > 0 && filters.endTime) {
//         const newestSig = currentSignals[0];
//         if (newestSig.timestamp) {
//           const newestTs = new Date(newestSig.timestamp).getTime();
//           const filterEndTs = parseLocalDatetime(filters.endTime).getTime();
//           if (newestTs > filterEndTs) {
//             console.log(`[SignalAnalyzer] Newest record (${newestSig.timestamp}) is newer than filters.endTime (${filters.endTime}). Auto-fixing filter.`);
//             const formatted = new Date(newestTs - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
//             effectiveEndTime = formatted;
//             setEndTime(formatted);
//           }
//         }
//       }

//       if (filters.startTime) params.start_time = parseLocalDatetime(filters.startTime).toISOString();
//       if (!isRunning && effectiveEndTime) {
//         const filterEnd = parseLocalDatetime(effectiveEndTime);
//         // Include the entire minute to prevent seconds truncation from excluding the newest records
//         filterEnd.setSeconds(59);
//         filterEnd.setMilliseconds(999);

//         const now = new Date();
//         // If filters.endTime is close to "now" (e.g. within 5 minutes) or is the default page load time / future time,
//         // slide it to now so that REST polling can fetch absolute latest records.
//         const isDefaultOrFuture = filterEnd.getTime() >= pageLoadTimeRef.current.getTime() - 60000;
//         const isCloseToNow = now.getTime() - filterEnd.getTime() < 300000;
//         if (isDefaultOrFuture || isCloseToNow) {
//           params.end_time = now.toISOString();
//         } else {
//           params.end_time = filterEnd.toISOString();
//         }
//       }

//       const [
//         summaryRes,
//         signalsRes,
//         bandRes,
//         freqRes,
//         classRes,
//         incidentRes,
//         statsRes
//       ] = await Promise.all([
//         api.get<SignalSummary>("/api/signal-analyzer/summary", { params }),
//         api.get<any[]>("/api/signal-analyzer/signals", { params }),
//         api.get<BandUtilizationItem[]>("/api/signal-analyzer/band-utilization", { params }),
//         api.get<TopFrequencyItem[]>("/api/signal-analyzer/top-frequencies", { params }),
//         api.get<ClassificationItem[]>("/api/signal-analyzer/classification", { params }),
//         api.get<any[]>("/api/signal-analyzer/incidents", { params }),
//         api.get<SignalStats>("/api/signal-analyzer/statistics", { params }),
//       ]);

//       if (!mountedRef.current) return;

//       if (summaryRes.data) setSummary(summaryRes.data);
//       if (signalsRes.data) {
//         const mapped = signalsRes.data.map(mapBackendSignalToFrontend);
//         setSignals(mapped);
//       }
//       if (bandRes.data) setBandUtilization(bandRes.data);
//       if (freqRes.data) setTopFrequencies(freqRes.data);
//       if (classRes.data) setClassification(classRes.data);
//       if (incidentRes.data) {
//         setIncidents(mapBackendIncidentsToFrontend(incidentRes.data));
//       }
//       if (statsRes.data) setStats(statsRes.data);
//     } catch (err) {
//       console.error("[SignalAnalyzer] Failed to fetch dashboard API data", err);
//     } finally {
//       isFetchingDashboardRef.current = false;
//     }
//   }, [filters, isRunning]);

//   const handleSelectSignal = useCallback(async (sig: DetectedSignal) => {
//     setSelectedSignal(sig);
//     try {
//       const response = await api.get<any>(`/api/signal-analyzer/signals/${sig.id}`);
//       if (response.data && mountedRef.current) {
//         setSelectedSignal(mapBackendSignalToFrontend(response.data));
//       }
//     } catch (err) {
//       console.error(`[SignalAnalyzer] Failed to fetch signal detail for ID ${sig.id}`, err);
//     }
//   }, []);

//   const handleWebSocketMessage = useCallback((type: string, data: any) => {
//     if (type === "signal_record") {
//       const backendRecord = data.record;
//       if (!backendRecord) return;
//       const mapped = mapBackendSignalToFrontend(backendRecord);

//       setSignals((prev) => {
//         const index = prev.findIndex((s) => s.id === mapped.id);
//         if (index > -1) {
//           const next = [...prev];
//           next[index] = mapped;
//           return next;
//         } else {
//           return [mapped, ...prev];
//         }
//       });

//       setSelectedSignal((prev) => {
//         if (prev && prev.id === mapped.id) {
//           return mapped;
//         }
//         return prev;
//       });

//       void fetchDashboardData();
//     } else if (type === "receiver_status") {
//       void fetchDashboardData();
//     }
//   }, [fetchDashboardData]);

//   useEffect(() => {
//     console.log("[SignalAnalyzer] mount");
//     mountedRef.current = true;

//     // Initial load — fetch TCP data and dashboard APIs
//     fetchData();
//     fetchDashboardData();
//     void fetchLocations(filters.minFrequencyMhz, filters.maxFrequencyMhz);

//     return () => {
//       mountedRef.current = false;
//       console.log("[SignalAnalyzer] unmount");
//     };
//   }, [fetchData, fetchDashboardData, fetchLocations, filters.minFrequencyMhz, filters.maxFrequencyMhz]);

//   // Synchronize desktop status
//   useEffect(() => {
//     const handleResize = () => {
//       if (mountedRef.current) {
//         setIsDesktop(window.innerWidth > 1024);
//       }
//     };
//     window.addEventListener("resize", handleResize);
//     return () => window.removeEventListener("resize", handleResize);
//   }, []);

//   // ResizeObserver to track Real-Time View height as single source of truth
//   useEffect(() => {
//     const element = leftPanelRef.current;
//     if (!element) return;

//     const observer = new ResizeObserver((entries) => {
//       if (!entries || entries.length === 0) return;
//       const rect = entries[0].contentRect;
//       const entry = entries[0];
//       const height = entry.borderBoxSize?.[0]?.blockSize ?? rect.height;
//       if (mountedRef.current) {
//         setLeftPanelHeight(height);
//       }
//     });

//     observer.observe(element);
//     return () => {
//       observer.disconnect();
//     };
//   }, []);

//   // Fetch when filters update
//   useEffect(() => {
//     if (mountedRef.current) {
//       fetchDashboardData();
//       if (filters.bands.length === 0) {
//         useReceiverLocations.setState({ locations: [], loading: false, error: null });
//       } else {
//         void fetchLocations(filters.minFrequencyMhz, filters.maxFrequencyMhz);
//       }
//     }
//   }, [filters, fetchDashboardData, fetchLocations]);

//   // Controlled polling
//   useEffect(() => {
//     // 1. If running (live, wav, streamer), poll spectrum and logs
//     let runIntervalId: number | null = null;
//     if (isRunning) {
//       console.log("[SignalAnalyzer] isRunning = true — live/source polling STARTED");
//       if (mountedRef.current) {
//         void fetchSpectrum();
//         void fetchSignalLogs();
//         if (filters.bands.length === 0) {
//           useReceiverLocations.setState({ locations: [], loading: false, error: null });
//         } else {
//           void fetchLocations(filters.minFrequencyMhz, filters.maxFrequencyMhz);
//         }
//       }
//       runIntervalId = window.setInterval(() => {
//         if (!mountedRef.current) return;
//         void fetchSpectrum();
//         void fetchSignalLogs();
//         if (filters.bands.length === 0) {
//           useReceiverLocations.setState({ locations: [], loading: false, error: null });
//         } else {
//           void fetchLocations(filters.minFrequencyMhz, filters.maxFrequencyMhz);
//         }
//       }, REFRESH_MS);
//     }

//     // 2. If NOT receiving live WebSocket data, poll dashboard data via REST
//     let dbIntervalId: number | null = null;
//     const isLiveWS = activeSource === "live" || activeSource === "streamer";
//     if (!isLiveWS) {
//       console.log("[SignalAnalyzer] Not live WebSocket — REST dashboard polling STARTED");
//       if (mountedRef.current) {
//         void fetchDashboardData();
//       }
//       dbIntervalId = window.setInterval(() => {
//         if (!mountedRef.current) return;
//         void fetchDashboardData();
//       }, REFRESH_MS);
//     }

//     return () => {
//       if (runIntervalId) window.clearInterval(runIntervalId);
//       if (dbIntervalId) window.clearInterval(dbIntervalId);
//       console.log("[SignalAnalyzer] Polling cleanup — intervals cleared");
//     };
//   }, [isRunning, activeSource, fetchSpectrum, fetchSignalLogs, fetchDashboardData, fetchLocations, filters.minFrequencyMhz, filters.maxFrequencyMhz]);


//   return (
//     <AppLayout>
//       <PageContainer title="SIGNAL ANALYZER">
//         <div className="osa-layout-grid">
//           <div style={{ position: "sticky", top: 0 }}>
//             <SignalFiltersPanel
//               filters={filters}
//               onApply={applyFilters}
//               onReset={resetFilters}
//               onRangeChange={setFrequencyRange}
//               onSignalStrengthChange={setSignalStrength}
//               onStartTimeChange={setStartTime}
//               onEndTimeChange={setEndTime}
//               onModulationChange={setModulation}
//               onLocationChange={setLocation}
//               onToggleBand={toggleBand}
//               onToggleSignalType={toggleSignalType}
//             />
//           </div>

//           <div
//             style={{
//               flex: 1,
//               minWidth: 0,
//               display: "flex",
//               flexDirection: "column",
//               gap: theme.spacing.lg,
//               minHeight: 0,
//             }}
//           >
//             <style>{`
// .osa-layout-grid{
//   display: grid;
//   grid-template-columns: 280px 1fr;
//   gap: ${theme.spacing.lg};
//   width: 100%;
//   align-items: start;
//   min-height: 100%;
// }
// .osa-summary-grid{
//   display: grid;
//   grid-template-columns: repeat(8, 1fr);
//   gap: 16px;
//   width: 100%;
// }
// .osa-summary-card{
//   padding: ${theme.spacing.lg} !important;
//   height: 100% !important;
// }
// @media (max-width: 1536px) {
//   .osa-summary-card {
//     padding: 12px !important;
//     min-height: 120px !important;
//   }
//   .osa-summary-label {
//     font-size: 0.7rem !important;
//   }
//   .osa-summary-icon {
//     width: 34px !important;
//     height: 34px !important;
//   }
//   .osa-summary-value {
//     font-size: 1.5rem !important;
//   }
//   .osa-summary-trend {
//     font-size: 0.72rem !important;
//     min-width: 60px !important;
//     padding: 4px 6px !important;
//   }
// }
// @media (max-width: 1280px) {
//   .osa-summary-card {
//     padding: 10px !important;
//     min-height: 110px !important;
//   }
//   .osa-summary-label {
//     font-size: 0.65rem !important;
//   }
//   .osa-summary-icon {
//     width: 28px !important;
//     height: 28px !important;
//   }
//   .osa-summary-value {
//     font-size: 1.3rem !important;
//   }
// }
// @media (max-width: 1024px) {
//   .osa-summary-grid {
//     grid-template-columns: repeat(4, 1fr);
//   }
//   .osa-summary-card {
//     padding: 16px !important;
//     min-height: 132px !important;
//   }
//   .osa-summary-label {
//     font-size: 0.82rem !important;
//   }
//   .osa-summary-icon {
//     width: 42px !important;
//     height: 42px !important;
//   }
//   .osa-summary-value {
//     font-size: 2rem !important;
//   }
//   .osa-summary-trend {
//     font-size: 0.82rem !important;
//     min-width: 80px !important;
//     padding: 6px 10px !important;
//   }
// }
// @media (max-width: 600px) {
//   .osa-summary-grid {
//     grid-template-columns: repeat(2, 1fr);
//   }
// }
// .osa-row-2-grid{
//   display: grid;
//   grid-template-columns: 50% 1fr;
//   gap: ${theme.spacing.lg};
//   width: 100%;
//   align-items: stretch;
//   box-sizing: border-box;
// }
// .osa-col{
//   display: flex;
//   flex-direction: column;
//   gap: ${theme.spacing.lg};
//   min-height: 0;
// }
// .osa-col > *{
//   height: 100%;
// }
// .osa-left-col{
//   display: flex;
//   flex-direction: column;
//   gap: ${theme.spacing.lg};
//   min-height: 0;
// }
// .osa-col.right-panel{
//   display: grid;
//   grid-template-columns: 1fr 220px;
//   gap: ${theme.spacing.lg};
//   align-items: stretch;
//   min-height: 0;
//   height: 100%;
// }
// .osa-col.right-panel > *{
//   height: 100%;
//   min-height: 0;
// }
// .osa-signals-row{
//   display: grid;
//   grid-template-columns: 3fr 1fr 1fr;
//   gap: ${theme.spacing.lg};
//   width: 100%;
//   align-items: stretch;
//   box-sizing: border-box;
//   height: 440px;
// }
// @media (max-width: 1280px) {
//   .osa-layout-grid{ grid-template-columns: 260px 1fr; }
// }
// @media (max-width: 1024px) {
//   .osa-layout-grid{ grid-template-columns: 1fr; }
//   .osa-row-2-grid{ grid-template-columns: 1fr; }
//   .osa-col.right-panel{ grid-template-columns: 1fr 200px; }
//   .osa-signals-row{
//     grid-template-columns: 1fr 1fr;
//     height: auto;
//   }
//   .osa-signals-row > *:nth-child(1){
//     grid-column: span 2;
//   }
//   .osa-signals-row > *:nth-child(3){
//     grid-column: auto;
//     grid-row: auto;
//   }
// }
// @media (max-width: 600px){
//   .osa-row-2-grid{ grid-template-columns: 1fr; }
//   .osa-col.right-panel{ grid-template-columns: 1fr; }
//   .osa-signals-row{
//     grid-template-columns: 1fr;
//     height: auto;
//   }
//   .osa-signals-row > *{
//     grid-column: auto;
//   }
// }
// .osa-analytics-row{
//   display: grid;
//   grid-template-columns: 1fr 1.4fr 1fr 1fr 1fr;
//   gap: ${theme.spacing.lg};
//   width: 100%;
//   align-items: stretch;
// }
// @media (max-width: 1024px){
//   .osa-analytics-row{ grid-template-columns: 1fr 1fr 1fr; }
// }
// @media (max-width: 600px){
//   .osa-analytics-row{ grid-template-columns: 1fr; }
// }
// `}</style>
//             <SignalSummaryCards summary={summary} />

//             <div className="osa-row-2-grid">
//               {/* Left: Real-Time Spectrum */}
//               <div className="osa-left-col">
//                 <RealTimeSpectrumPanel
//                   cardRef={leftPanelRef}
//                   spectrum={displaySpectrum}
//                   waterfallRows={displayWaterfallRows}
//                   powerRange={powerRange}
//                   displayMode={displayMode}
//                   setDisplayMode={setDisplayMode}
//                   paused={paused}
//                   setPaused={setPaused}
//                   centerFrequency={centerFrequency}
//                   span={span}
//                   onFrequencyChange={handleFrequencyChange}
//                   liveMetadata={liveMetadata}
//                 />
//                 {!spectrumLoading && spectrumError ? (
//                   <div style={{ color: theme.colors.danger, fontSize: "0.95em" }}>
//                     {spectrumError}
//                   </div>
//                 ) : !spectrumLoading && !hasSpectrumData ? (
//                   <div style={{ color: theme.colors.textSecondary, fontSize: "0.95em" }}>
//                     No spectrum data available.
//                   </div>
//                 ) : null}
//               </div>

//               {/* Right: Receiver Locations (map) + Location List side-by-side filling full area */}
//               <div className="osa-col right-panel">
//                 <ReceiverLocationsPanel height={isDesktop ? leftPanelHeight : null} />
//                 <LocationListPanel height={isDesktop ? leftPanelHeight : null} />
//               </div>
//             </div>

//             {/* ── NEW ROW 1: Detected Signals / Signal Details / Signal Waveform ── */}
//             <div className="osa-signals-row">
//               <DetectedSignalsTable
//                 onSelectSignal={handleSelectSignal}
//                 selectedId={selectedSignal?.id ?? null}
//                 signals={signals}
//               />
//               <SignalDetailsPanel signal={selectedSignal} />
//               <SignalWaveformPanel signal={selectedSignal} />
//             </div>

//             {/* ── Analytics Row: Band / Frequencies / Classification / Incidents / Stats ── */}
//             <SignalAnalyticsRow
//               bandUtilization={bandUtilization}
//               topFrequencies={topFrequencies}
//               classification={classification}
//               incidents={incidents}
//               stats={stats}
//             />

//             {/* Signal Source — full-width row below detected signals */}
//             <StreamerCard
//               onSpectrumUpdate={setLatestSpectrum}
//               onWaterfallUpdate={setWaterfallRows}
//               onRunningChange={setIsRunning}
//               onWebSocketMessage={handleWebSocketMessage}
//               onSourceChange={setActiveSource}
//             />


//           </div>
//         </div>
//       </PageContainer>
//     </AppLayout>
//   );
// }


import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isAxiosError } from "axios";
import api from "../../api/axios";
import AppLayout from "../../components/layout/AppLayout";
import PageContainer from "../../components/layout/PageContainer";
import {
  getTcpClientStatus,
  getTcpListenerHealth,
  type TcpClientStatus,
  type TcpListenerHealth,
} from "../../api/tcpListener";
import { useTheme } from "../../context/ThemeContext";

// Signal Analyzer Cards
//import OperationModeCard from "../../components/signal-analyzer/OperationModeCard";
//import LicenseOptionsCard from "../../components/signal-analyzer/LicenseOptionsCard";
//import DeviceControlCard from "../../components/signal-analyzer/DeviceControlCard";
// import ProtocolStatsCard from "../../components/signal-analyzer/ProtocolStatsCard";
// import RecentMessagesCard from "../../components/signal-analyzer/RecentMessagesCard";
import StreamerCard from "../../components/signal-analyzer/StreamerCard";
import Card from "../../components/ui/Card";
import SignalFiltersPanel from "../../modules/signal-analyzer/components/SignalFiltersPanel";
import SignalSummaryCards, { normalizeProtocol } from "../../modules/signal-analyzer/components/SignalSummaryCards";
import RealTimeSpectrumPanel, { type LiveMetadata } from "../../modules/signal-analyzer/components/RealTimeSpectrumPanel";
import ReceiverLocationsPanel from "../../modules/signal-analyzer/components/ReceiverLocationsPanel";
import LocationListPanel from "../../modules/signal-analyzer/components/LocationListPanel";
import DetectedSignalsTable from "../../modules/signal-analyzer/components/DetectedSignalsTable";
import SignalDetailsPanel from "../../modules/signal-analyzer/components/SignalDetailsPanel";
import SignalWaveformPanel from "../../modules/signal-analyzer/components/SignalWaveformPanel";
// NOTE: Injected CSS block is added in the JSX below to avoid CSS module import typing issues.
import SignalAnalyticsRow from "../../modules/signal-analyzer/components/SignalAnalyticsRow";
import useSignalFilters from "../../modules/signal-analyzer/hooks/useSignalFilters";
import useDisplayMode, { type DisplayMode } from "../../modules/signal-analyzer/hooks/useDisplayMode";
import useReceiverLocations from "../../modules/signal-analyzer/hooks/useReceiverLocations";
import { BAND_OPTIONS, SIGNAL_TYPE_OPTIONS } from "../../modules/signal-analyzer/constants/filterOptions";
import type { SignalData, ActiveSource } from "../../types/signalAnalyzer";
import type { DetectedSignal, DecodioCarrier, SignalSummary } from "../../modules/signal-analyzer/types/signalAnalyzer.types";
import type {
  BandUtilizationItem,
  TopFrequencyItem,
  ClassificationItem,
  IncidentItem,
  SignalStats,
} from "../../modules/signal-analyzer/hooks/useSignalAnalytics";

const REFRESH_MS = 5000;
const DEFAULT_POWER_MIN = -120;
const DEFAULT_POWER_MAX = -60;
const DEFAULT_SAMPLE_RATE = 1024;
const MAX_WATERFALL_ROWS = 256;
const LOG_LIMIT = 20;

const EMPTY_SPECTRUM: SignalData = {
  frequencies: [],
  power: [],
  sampleRate: DEFAULT_SAMPLE_RATE,
};

const DEFAULT_SUMMARY: SignalSummary = {
  knownSignals: 0,
  unknownSignals: 0,
  droneSignals: 0,
  pmrUsage: 0,
  tetraSignals: 0,
  loraSignals: 0,
  hfSignals: 0,
  totalDetections: 0,
};

const DEFAULT_BAND_UTILIZATION: BandUtilizationItem[] = [
  { band: "VHF", pct: 0, color: "#22c55e" },
  { band: "UHF", pct: 0, color: "#3b82f6" },
  { band: "HF", pct: 0, color: "#ef4444" },
];

const DEFAULT_INCIDENTS: IncidentItem[] = [
  { label: "Drone Intrusions", count: 0, icon: "🚁", color: "#a855f7" },
  { label: "PMR Radio Usage", count: 0, icon: "📻", color: "#f43f5e" },
  { label: "TETRA Activity", count: 0, icon: "📡", color: "#22c55e" },
  { label: "HF Communications", count: 0, icon: "📶", color: "#facc15" },
];

const DEFAULT_STATS: SignalStats = {
  totalDetections: 0,
  totalUniqueSignals: 0,
  activeSignals: 0,
  avgStrengthDbm: 0,
  strongestDbm: 0,
  weakestDbm: 0,
};

function mapBackendSignalToFrontend(sig: any): DetectedSignal {
  let frequency = "—";
  if (sig.frequency_hz != null) {
    if (sig.frequency_hz >= 1e9) {
      frequency = `${(sig.frequency_hz / 1e9).toFixed(3)} GHz`;
    } else {
      frequency = `${(sig.frequency_hz / 1e6).toFixed(3)} MHz`;
    }
  }

  let bandwidth = "—";
  if (sig.bandwidth_hz != null) {
    if (sig.bandwidth_hz >= 1e6) {
      bandwidth = `${(sig.bandwidth_hz / 1e6).toFixed(1)} MHz`;
    } else if (sig.bandwidth_hz >= 1e3) {
      bandwidth = `${(sig.bandwidth_hz / 1e3).toFixed(1)} kHz`;
    } else {
      bandwidth = `${sig.bandwidth_hz.toFixed(0)} Hz`;
    }
  }

  const strengthDbm = sig.power_dbm != null ? Math.round(sig.power_dbm) : -120;
  const strength = sig.power_dbm != null ? `${strengthDbm} dBm` : "—";

  let time = "—";
  if (sig.timestamp) {
    time = new Date(sig.timestamp).toLocaleTimeString();
  }

  let gpsCoordinates = "—";
  if (sig.latitude != null && sig.longitude != null) {
    const latDir = sig.latitude >= 0 ? "N" : "S";
    const lonDir = sig.longitude >= 0 ? "E" : "W";
    gpsCoordinates = `${Math.abs(sig.latitude).toFixed(4)}° ${latDir}, ${Math.abs(sig.longitude).toFixed(4)}° ${lonDir}`;
  }

  return {
    id: String(sig.id),
    time,
    type: sig.signal_type || "Unknown",
    band: sig.band || "UHF",
    frequency,
    bandwidth,
    modulation: sig.modulation || "UNKNOWN",
    identification: sig.identification || "Unidentified Signal",
    receiver: sig.receiver_name || sig.receiver_name_snapshot || "Unknown System",
    strength,
    strengthDbm,
    gpsCoordinates,
    audioDurationMs: sig.audio_duration_ms ?? undefined,
    timestamp: sig.timestamp,
    frequencyHz: sig.frequency_hz,
  };
}

function mapBackendIncidentsToFrontend(backendIncidents: any[]): IncidentItem[] {
  let drones = 0;
  let pmr = 0;
  let tetra = 0;
  let hf = 0;

  for (const inc of backendIncidents) {
    const type = (inc.incident_type || "").toLowerCase();
    if (type.includes("drone")) {
      drones++;
    } else if (type.includes("pmr")) {
      pmr++;
    } else if (type.includes("tetra")) {
      tetra++;
    } else if (type.includes("hf")) {
      hf++;
    }
  }

  return [
    { label: "Drone Intrusions", count: drones, icon: "🚁", color: "#a855f7" },
    { label: "PMR Radio Usage", count: pmr, icon: "📻", color: "#f43f5e" },
    { label: "TETRA Activity", count: tetra, icon: "📡", color: "#22c55e" },
    { label: "HF Communications", count: hf, icon: "📶", color: "#facc15" },
  ];
}

type SignalLogEntry = {
  id: number;
  frequency_hz: number | null;
  power_dbm: number | null;
  timestamp: string;
  source_id?: string | null;
  center_frequency_hz?: number | null;
  modulation: string;
  snr_db?: number | null;
  classification?: string | null;
  confidence?: number | null;
};


function parseLocalDatetime(str: string): Date {
  if (!str) return new Date();
  const [datePart, timePart] = str.split("T");
  if (!datePart || !timePart) return new Date(str);
  const [year, month, day] = datePart.split("-").map(Number);
  const [hour, minute, second = 0] = timePart.split(":").map(Number);
  return new Date(year, month - 1, day, hour, minute, second);
}


const USE_LIVE_DECODIO_WS = true;

export default function OperatorSignalAnalyzerPage() {
  const { theme } = useTheme();
  const fetchLocations = useReceiverLocations((s) => s.fetch);
  const mountedRef = useRef(true);

  const leftPanelRef = useRef<HTMLDivElement>(null);
  const [leftPanelHeight, setLeftPanelHeight] = useState<number | null>(null);
  const [isDesktop, setIsDesktop] = useState(window.innerWidth > 1024);
  const signalsRef = useRef<DetectedSignal[]>([]);
  const pageLoadTimeRef = useRef(new Date());
  const isFetchingDashboardRef = useRef(false);
  const isFetchingSpectrumRef = useRef(false);
  const isFetchingLogsRef = useRef(false);

  // Live WebSocket state & batching refs for Phase 1 & 2
  const [wsStatus, setWsStatus] = useState<"disconnected" | "connecting" | "connected">("disconnected");
  const [liveMetadata, setLiveMetadata] = useState<LiveMetadata | null>(null);
  const latestFFTRef = useRef<{ frequencies: number[]; powers: number[]; timestamp?: string } | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const waterfallRowsRef = useRef<number[][]>([]);
  const waterfallTimestampsRef = useRef<string[]>([]);
  const frameCountRef = useRef<number>(0);
  const lastFpsCalcTimeRef = useRef<number>(Date.now());
  const framesSinceCalcRef = useRef<number>(0);
  const currentFpsRef = useRef<number>(0);

  const {
    filters,
    appliedFilters,
    applyFilters,
    resetFilters,
    setFrequencyRange,
    setSignalStrength,
    setStartTime,
    setEndTime,
    setModulation,
    setLocation,
    toggleBand,
    toggleSignalType,
  } = useSignalFilters();

  // Center Frequency & Span declared independently for receiver tuning (default tuning values)
  const [centerFrequency, setCenterFrequency] = useState<number>(17.020);
  const [span, setSpan] = useState<number>(5.0);

  const handleFrequencyChange = useCallback((center: number, spanVal: number) => {
    setCenterFrequency(center);
    setSpan(spanVal);
  }, []);

  // Future support to tune receiver based on active filters range
  const tuneReceiverFromFilters = useCallback(() => {
    const center = (filters.minFrequencyMhz + filters.maxFrequencyMhz) / 2;
    const nextSpan = filters.maxFrequencyMhz - filters.minFrequencyMhz;
    setCenterFrequency(center);
    setSpan(nextSpan);
  }, [filters.minFrequencyMhz, filters.maxFrequencyMhz]);

  // Clear waterfall history when tuning parameters change to prevent stretched images
  const prevCenterFrequencyRef = useRef(centerFrequency);
  const prevSpanRef = useRef(span);

  useEffect(() => {
    const centerChanged = Math.abs(centerFrequency - prevCenterFrequencyRef.current) > 0.001;
    const spanChanged = Math.abs(span - prevSpanRef.current) > 0.001;

    if (centerChanged || spanChanged) {
      waterfallRowsRef.current = [];
      waterfallTimestampsRef.current = [];
      setWaterfallRows([]);
      setDisplayWaterfallRows([]);
      setWaterfallTimestamps([]);
      setDisplayWaterfallTimestamps([]);
    }

    prevCenterFrequencyRef.current = centerFrequency;
    prevSpanRef.current = span;
  }, [centerFrequency, span]);


  // TCP Listener state
  const [tcpClientStatus, setTcpClientStatus] = useState<TcpClientStatus | null>(null);
  const [tcpListenerHealth, setTcpListenerHealth] = useState<TcpListenerHealth | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Controlled streaming state
  const [isRunning, setIsRunning] = useState(false);
  const [paused, setPaused] = useState(false);

  // Chart state — updated from live WebSocket or /signal/spectrum
  const [latestSpectrum, setLatestSpectrum] = useState<SignalData>(EMPTY_SPECTRUM);
  const [waterfallRows, setWaterfallRows] = useState<number[][]>([[]]);
  const [waterfallTimestamps, setWaterfallTimestamps] = useState<string[]>([]);
  const [displaySpectrum, setDisplaySpectrum] = useState<SignalData>(EMPTY_SPECTRUM);
  const [displayWaterfallRows, setDisplayWaterfallRows] = useState<number[][]>([[]]);
  const [displayWaterfallTimestamps, setDisplayWaterfallTimestamps] = useState<string[]>([]);
  const [signalLogs, setSignalLogs] = useState<SignalLogEntry[]>([]);
  const [logsLoading, setLogsLoading] = useState(true);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [spectrumLoading, setSpectrumLoading] = useState(true);
  const [spectrumError, setSpectrumError] = useState<string | null>(null);
  const { displayMode, setDisplayMode } = useDisplayMode();
  const [activeSource, setActiveSource] = useState<ActiveSource>("idle");

  // Selected signal for details + waveform panels
  const [selectedSignal, setSelectedSignal] = useState<DetectedSignal | null>(null);
  const [selectedCarrier, setSelectedCarrier] = useState<DecodioCarrier | null>(null);

  // Live Dashboard API states
  const [summary, setSummary] = useState<SignalSummary>(DEFAULT_SUMMARY);
  const [signals, setSignals] = useState<DetectedSignal[]>([]);
  const [carriers, setCarriers] = useState<DecodioCarrier[]>([]);

  const filteredCarriers = useMemo(() => {
    if (!carriers || carriers.length === 0) return [];

    return carriers.filter((c) => {
      // Filter by frequency range if specified
      const freqMhz = c.Frequency ? c.Frequency / 1e6 : (c.frequencyHz ? c.frequencyHz / 1e6 : 0);
      if (freqMhz > 0) {
        if (appliedFilters.minFrequencyMhz && freqMhz < appliedFilters.minFrequencyMhz) return false;
        if (appliedFilters.maxFrequencyMhz && freqMhz > appliedFilters.maxFrequencyMhz) return false;
      }

      // Filter by Protocol Type
      const selectedTypes = appliedFilters.protocols || appliedFilters.signalTypes;
      if (selectedTypes && selectedTypes.length > 0 && selectedTypes.length < 9) {
        const proto = normalizeProtocol(c.Protocol, c.Label, c.Notes);
        const matches = selectedTypes.includes(proto);
        if (!matches) return false;
      }

      // Filter by modulation dropdown if selected
      if (appliedFilters.modulation && appliedFilters.modulation !== "All") {
        const mod = String(c.Protocol || c.Label || "").toUpperCase();
        if (!mod.includes(appliedFilters.modulation.toUpperCase())) return false;
      }

      // Filter by Signal Strength threshold
      if (appliedFilters.signalStrength != null) {
        const dbm = typeof c.Power === "number" ? c.Power : parseFloat(String(c.Power || "-120"));
        if (!isNaN(dbm) && dbm < appliedFilters.signalStrength) return false;
      }

      return true;
    });
  }, [carriers, appliedFilters]);

  useEffect(() => {
    signalsRef.current = signals;
  }, [signals]);

  // Phase 1: Live Decodio WebSocket Connection Effect
  useEffect(() => {
    if (!USE_LIVE_DECODIO_WS) return;

    let reconnectTimeoutId: number | null = null;

    const connectWebSocket = () => {
      if (!mountedRef.current) return;
      setWsStatus("connecting");
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const host = window.location.hostname || "localhost";
      const wsUrl = `${protocol}//${host}:8000/ws/signal-analyzer/live?bypass_auth=true`;

      console.log(`[SignalAnalyzer] Connecting to live WebSocket: ${wsUrl}`);
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!mountedRef.current) return;
        console.log("[SignalAnalyzer] Live Decodio WebSocket connected successfully");
        setWsStatus("connected");
        setSpectrumLoading(false);
        setSpectrumError(null);
      };

      ws.onmessage = (event) => {
        if (!mountedRef.current) return;
        try {
          const data = JSON.parse(event.data);
          if (data && data.type === "fft_data") {
            const freqs = Array.isArray(data.frequencies) ? data.frequencies : [];
            const powers = Array.isArray(data.powers) ? data.powers : [];

            frameCountRef.current += 1;
            framesSinceCalcRef.current += 1;

            const now = Date.now();
            const elapsedSec = (now - lastFpsCalcTimeRef.current) / 1000;
            if (elapsedSec >= 1.0) {
              currentFpsRef.current = Math.round(framesSinceCalcRef.current / elapsedSec);
              framesSinceCalcRef.current = 0;
              lastFpsCalcTimeRef.current = now;
            }

            latestFFTRef.current = {
              frequencies: freqs,
              powers: powers,
              timestamp: data.timestamp,
            };

            // Accumulate history persistently in background ref
            const frameTs = data.timestamp ? String(data.timestamp) : new Date().toISOString();
            waterfallRowsRef.current = [powers, ...waterfallRowsRef.current].slice(0, MAX_WATERFALL_ROWS);
            waterfallTimestampsRef.current = [frameTs, ...waterfallTimestampsRef.current].slice(0, MAX_WATERFALL_ROWS);

            if (data.center_frequency && data.visible_bandwidth) {
              const cfMhz = data.center_frequency / 1e6;
              const spanMhz = data.visible_bandwidth / 1e6;
              setCenterFrequency(cfMhz);
              setSpan(spanMhz);
            }

            setLiveMetadata({
              wsStatus: "connected",
              deviceId: data.device_id ?? 1,
              centerFrequencyHz: data.center_frequency ?? 17020000,
              visibleBandwidthHz: data.visible_bandwidth ?? 5000000,
              fftSize: powers.length || 5120,
              lastTimestamp: data.timestamp || new Date().toISOString(),
              frameCount: frameCountRef.current,
              fps: currentFpsRef.current,
            });
          }

          if (data && (data.type === "carrier_record" || data.type === "decodio_carrier" || data.carrier)) {
            const carrier = data.carrier || data.record;
            if (carrier && (carrier.StreamId != null || carrier.streamId != null)) {
              const streamId = String(carrier.StreamId ?? carrier.streamId);
              setCarriers((prev) => {
                const idx = prev.findIndex((c) => String(c.StreamId ?? c.streamId) === streamId);
                if (idx > -1) {
                  const updated = [...prev];
                  updated[idx] = { ...updated[idx], ...carrier };
                  return updated;
                }
                return [...prev, carrier];
              });
            }
          }
        } catch (err) {
          console.error("[SignalAnalyzer] Error parsing WebSocket message:", err);
        }
      };

      ws.onerror = (err) => {
        console.warn("[SignalAnalyzer] Live WebSocket error:", err);
      };

      ws.onclose = () => {
        if (!mountedRef.current) return;
        console.log("[SignalAnalyzer] Live WebSocket closed. Reconnecting in 3s...");
        setWsStatus("disconnected");
        setLiveMetadata((prev) => prev ? { ...prev, wsStatus: "disconnected" } : null);
        wsRef.current = null;
        reconnectTimeoutId = window.setTimeout(() => {
          connectWebSocket();
        }, 3000);
      };
    };

    connectWebSocket();

    return () => {
      if (reconnectTimeoutId) window.clearTimeout(reconnectTimeoutId);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, []);

  // Phase 1: High-Performance Batching via requestAnimationFrame
  useEffect(() => {
    if (!USE_LIVE_DECODIO_WS) return;

    const updateLoop = () => {
      if (latestFFTRef.current) {
        const frame = latestFFTRef.current;
        latestFFTRef.current = null;

        const spectrum: SignalData = {
          frequencies: frame.frequencies,
          power: frame.powers,
          sampleRate: DEFAULT_SAMPLE_RATE,
        };

        setLatestSpectrum(spectrum);
        if (!paused) {
          setDisplaySpectrum(spectrum);
          setWaterfallRows([...waterfallRowsRef.current]);
          setDisplayWaterfallRows([...waterfallRowsRef.current]);
          setWaterfallTimestamps([...waterfallTimestampsRef.current]);
          setDisplayWaterfallTimestamps([...waterfallTimestampsRef.current]);
        }
      }
      animFrameRef.current = requestAnimationFrame(updateLoop);
    };

    animFrameRef.current = requestAnimationFrame(updateLoop);

    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, [paused]);
  const [bandUtilization, setBandUtilization] = useState<BandUtilizationItem[]>(DEFAULT_BAND_UTILIZATION);
  const [topFrequencies, setTopFrequencies] = useState<TopFrequencyItem[]>([]);
  const [classification, setClassification] = useState<ClassificationItem[]>([]);
  const [incidents, setIncidents] = useState<IncidentItem[]>(DEFAULT_INCIDENTS);
  const [stats, setStats] = useState<SignalStats>(DEFAULT_STATS);

  // powerRange — shared by FrequencyPowerCard + WaterfallCard (fixed scale)
  const powerRange = useMemo(() => {
    return { min: DEFAULT_POWER_MIN, max: DEFAULT_POWER_MAX };
  }, []);

  // Protocol stats
  // const protocolStats = useMemo(() => {
  //   const stats = new Map<string, { count: number; bytes: number; duration: number }>();
  //   for (const message of tcpClientStatus?.recent_messages ?? []) {
  //     const protocol = message.protocol ?? "unknown";
  //     const existing = stats.get(protocol) ?? { count: 0, bytes: 0, duration: 0 };
  //     existing.count += 1;
  //     existing.bytes += (message.byte_length ?? 0) as number;
  //     existing.duration += (message.duration_seconds ?? 0) as number;
  //     stats.set(protocol, existing);
  //   }
  //   return stats;
  // }, [tcpClientStatus?.recent_messages]);

  // Recent messages
  // const recentMessages = useMemo(() => {
  //   return (tcpClientStatus?.recent_messages ?? []).slice().reverse().slice(0, 20);
  // }, [tcpClientStatus?.recent_messages]);

  const hasSpectrumData = latestSpectrum.power.length > 0 && latestSpectrum.frequencies.length > 0;

  // TCP polling
  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const [statusResponse, healthResponse] = await Promise.all([
        getTcpClientStatus(),
        getTcpListenerHealth(),
      ]);
      if (!mountedRef.current) return;
      setTcpClientStatus(statusResponse.data);
      setTcpListenerHealth(healthResponse.data);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(
        (isAxiosError(err as any)
          ? ((err as any).response?.data?.detail ?? (err as any).message)
          : "Failed to fetch TCP client data") as string,
      );

    } finally {
      if (!mountedRef.current) return;
      setLoading(false);
    }
  }, []);


  const fetchSpectrum = useCallback(async () => {
    if (USE_LIVE_DECODIO_WS) return;
    if (isFetchingSpectrumRef.current) return;
    isFetchingSpectrumRef.current = true;
    try {
      setSpectrumError(null);
      setSpectrumLoading(true);
      const response = await api.get<{
        frequencies: number[];
        powers: number[];
        timestamp: string;
      }>("/signal/spectrum");

      console.log("[SignalAnalyzer] /signal/spectrum response", response.data);

      const spectrum: SignalData = {
        frequencies: Array.isArray(response.data.frequencies)
          ? response.data.frequencies
          : [],
        power: Array.isArray(response.data.powers) ? response.data.powers : [],
        sampleRate: DEFAULT_SAMPLE_RATE,
      };

      if (!mountedRef.current) return;
      setLatestSpectrum(spectrum);
      waterfallRowsRef.current = [spectrum.power, ...waterfallRowsRef.current].slice(0, MAX_WATERFALL_ROWS);
      setWaterfallRows([...waterfallRowsRef.current]);
      if (!paused) {
        setDisplaySpectrum(spectrum);
        setDisplayWaterfallRows([...waterfallRowsRef.current]);
      }
      console.log("[SignalAnalyzer] chart update", spectrum);
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      console.error("[SignalAnalyzer] Failed to fetch signal spectrum", err);
      const e = err as any;
      setSpectrumError(
        isAxiosError(e)
          ? (e.response?.data?.detail ?? e.message)
          : "Failed to fetch signal spectrum",
      );
      // IMPORTANT: keep last known spectrum to prevent UI blinking on poll restarts.
    } finally {
      isFetchingSpectrumRef.current = false;
      if (mountedRef.current) {
        setSpectrumLoading(false);
      }
    }
  }, [paused]);

  useEffect(() => {
    if (!paused) {
      setDisplaySpectrum(latestSpectrum);
      setDisplayWaterfallRows(waterfallRows);
    }
  }, [paused, latestSpectrum, waterfallRows]);

  const fetchSignalLogs = useCallback(async () => {
    if (isFetchingLogsRef.current) return;
    isFetchingLogsRef.current = true;
    try {
      setLogsError(null);
      setLogsLoading(true);
      const response = await api.get<SignalLogEntry[]>("/signal/logs", {
        params: { limit: LOG_LIMIT },
      });

      console.log("[SignalAnalyzer] /signal/logs response", response.data);

      if (!mountedRef.current) return;
      setSignalLogs(Array.isArray(response.data) ? response.data : []);
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      console.error("[SignalAnalyzer] Failed to fetch signal logs", err);

      const e = err as any;
      setLogsError(
        isAxiosError(e)
          ? (e.response?.data?.detail ?? e.message)
          : "Failed to fetch signal logs",
      );
      // IMPORTANT: keep last known logs to prevent UI blinking on poll restarts.
    } finally {
      isFetchingLogsRef.current = false;
      if (mountedRef.current) {
        setLogsLoading(false);
      }
    }
  }, []);

  const fetchDashboardData = useCallback(async () => {
    if (filters.bands.length === 0) {
      if (mountedRef.current) {
        setSummary(DEFAULT_SUMMARY);
        setSignals([]);
        setBandUtilization([]);
        setTopFrequencies([]);
        setClassification([]);
        setIncidents([]);
        setStats(DEFAULT_STATS);
      }
      return;
    }
    if (isFetchingDashboardRef.current) return;
    isFetchingDashboardRef.current = true;
    try {
      const params: any = {};
      if (filters.minFrequencyMhz > 0) params.min_freq_hz = filters.minFrequencyMhz * 1e6;
      if (filters.maxFrequencyMhz > 0) params.max_freq_hz = filters.maxFrequencyMhz * 1e6;
      const allBands = BAND_OPTIONS;
      if (filters.bands.length > 0 && filters.bands.length !== allBands.length) {
        params.band = filters.bands[0];
      }
      const allSignalTypes = SIGNAL_TYPE_OPTIONS;
      if (filters.signalTypes.length > 0 && filters.signalTypes.length !== allSignalTypes.length) {
        const typeMap: Record<string, string> = {
          "Drone Signals": "Drone Signal",
          "PMR Radios": "PMR",
          "TETRA": "TETRA",
          "LoRa / LoRaWAN": "LoRa/LoRaWAN",
        };
        const selectedType = filters.signalTypes[0];
        params.signal_type = typeMap[selectedType] || selectedType;
      }

      // Check if the newest signal in current state is newer than filters.endTime.
      // If so, update the filter to include it.
      let effectiveEndTime = filters.endTime;
      const currentSignals = signalsRef.current;
      if (currentSignals.length > 0 && filters.endTime) {
        const newestSig = currentSignals[0];
        if (newestSig.timestamp) {
          const newestTs = new Date(newestSig.timestamp).getTime();
          const filterEndTs = parseLocalDatetime(filters.endTime).getTime();
          if (newestTs > filterEndTs) {
            console.log(`[SignalAnalyzer] Newest record (${newestSig.timestamp}) is newer than filters.endTime (${filters.endTime}). Auto-fixing filter.`);
            const formatted = new Date(newestTs - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
            effectiveEndTime = formatted;
            setEndTime(formatted);
          }
        }
      }

      if (filters.startTime) params.start_time = parseLocalDatetime(filters.startTime).toISOString();
      if (!isRunning && effectiveEndTime) {
        const filterEnd = parseLocalDatetime(effectiveEndTime);
        // Include the entire minute to prevent seconds truncation from excluding the newest records
        filterEnd.setSeconds(59);
        filterEnd.setMilliseconds(999);

        const now = new Date();
        // If filters.endTime is close to "now" (e.g. within 5 minutes) or is the default page load time / future time,
        // slide it to now so that REST polling can fetch absolute latest records.
        const isDefaultOrFuture = filterEnd.getTime() >= pageLoadTimeRef.current.getTime() - 60000;
        const isCloseToNow = now.getTime() - filterEnd.getTime() < 300000;
        if (isDefaultOrFuture || isCloseToNow) {
          params.end_time = now.toISOString();
        } else {
          params.end_time = filterEnd.toISOString();
        }
      }

      const [
        summaryRes,
        signalsRes,
        bandRes,
        freqRes,
        classRes,
        incidentRes,
        statsRes
      ] = await Promise.all([
        api.get<SignalSummary>("/api/signal-analyzer/summary", { params }),
        api.get<any[]>("/api/signal-analyzer/signals", { params }),
        api.get<BandUtilizationItem[]>("/api/signal-analyzer/band-utilization", { params }),
        api.get<TopFrequencyItem[]>("/api/signal-analyzer/top-frequencies", { params }),
        api.get<ClassificationItem[]>("/api/signal-analyzer/classification", { params }),
        api.get<any[]>("/api/signal-analyzer/incidents", { params }),
        api.get<SignalStats>("/api/signal-analyzer/statistics", { params }),
      ]);

      if (!mountedRef.current) return;

      if (summaryRes.data) setSummary(summaryRes.data);
      if (signalsRes.data) {
        const mapped = signalsRes.data.map(mapBackendSignalToFrontend);
        setSignals(mapped);
      }
      if (bandRes.data) setBandUtilization(bandRes.data);
      if (freqRes.data) setTopFrequencies(freqRes.data);
      if (classRes.data) setClassification(classRes.data);
      if (incidentRes.data) {
        setIncidents(mapBackendIncidentsToFrontend(incidentRes.data));
      }
      if (statsRes.data) setStats(statsRes.data);

      try {
        const carriersRes = await api.get<DecodioCarrier[]>("/api/signal-analyzer/carriers");
        if (carriersRes.data && Array.isArray(carriersRes.data) && mountedRef.current) {
          setCarriers(carriersRes.data);
        }
      } catch (cErr) {
        console.debug("[SignalAnalyzer] Failed to fetch Decodio carriers", cErr);
      }
    } catch (err) {
      console.error("[SignalAnalyzer] Failed to fetch dashboard API data", err);
    } finally {
      isFetchingDashboardRef.current = false;
    }
  }, [filters, isRunning]);

  const handleSelectCarrier = useCallback((carrier: DecodioCarrier) => {
    setSelectedCarrier(carrier);

    const freqHz = typeof carrier.Frequency === "number" ? carrier.Frequency : (carrier.frequencyHz ?? 144000000);
    const bwHz = typeof carrier["Filter BW"] === "number" ? carrier["Filter BW"] : (carrier.FilterBW ?? carrier.SR ?? 12500);
    const powerDbm = carrier.Power != null ? (typeof carrier.Power === "number" ? carrier.Power : parseFloat(carrier.Power) || -60) : -60;
    const labelStr = carrier.Label || carrier.Protocol || "AM";
    const freqMhzStr = (freqHz / 1e6).toFixed(3);
    const bwStr = bwHz >= 1e6 ? `${(bwHz / 1e6).toFixed(3)} MHz` : `${(bwHz / 1e3).toFixed(3)} kHz`;

    const mappedSignal: DetectedSignal = {
      id: String(carrier.StreamId ?? freqHz),
      time: new Date().toLocaleTimeString(),
      type: labelStr,
      band: freqHz > 300e6 ? "UHF" : freqHz > 30e6 ? "VHF" : "HF",
      frequency: `${freqMhzStr} MHz`,
      bandwidth: bwStr,
      modulation: labelStr,
      identification: carrier.Protocol || labelStr,
      receiver: "Receiver 1",
      strength: `${powerDbm.toFixed(1)} dBm`,
      strengthDbm: isNaN(powerDbm) ? -60 : powerDbm,
      gpsCoordinates: "28.6139° N, 77.2090° E",
      timestamp: new Date().toISOString(),
      frequencyHz: freqHz,
    };
    setSelectedSignal(mappedSignal);
  }, []);

  const handleSelectSignal = useCallback(async (sig: DetectedSignal) => {
    setSelectedSignal(sig);
    try {
      const response = await api.get<any>(`/api/signal-analyzer/signals/${sig.id}`);
      if (response.data && mountedRef.current) {
        setSelectedSignal(mapBackendSignalToFrontend(response.data));
      }
    } catch (err) {
      console.error(`[SignalAnalyzer] Failed to fetch signal detail for ID ${sig.id}`, err);
    }
  }, []);

  const handleWebSocketMessage = useCallback((type: string, data: any) => {
    if (type === "signal_record") {
      const backendRecord = data.record;
      if (!backendRecord) return;
      const mapped = mapBackendSignalToFrontend(backendRecord);

      setSignals((prev) => {
        const index = prev.findIndex((s) => s.id === mapped.id);
        if (index > -1) {
          const next = [...prev];
          next[index] = mapped;
          return next;
        } else {
          return [mapped, ...prev];
        }
      });

      setSelectedSignal((prev) => {
        if (prev && prev.id === mapped.id) {
          return mapped;
        }
        return prev;
      });

      void fetchDashboardData();
    } else if (type === "receiver_status") {
      void fetchDashboardData();
    }
  }, [fetchDashboardData]);

  useEffect(() => {
    console.log("[SignalAnalyzer] mount");
    mountedRef.current = true;

    // Initial load — fetch TCP data and dashboard APIs
    fetchData();
    fetchDashboardData();
    void fetchLocations(filters.minFrequencyMhz, filters.maxFrequencyMhz);

    return () => {
      mountedRef.current = false;
      console.log("[SignalAnalyzer] unmount");
    };
  }, [fetchData, fetchDashboardData, fetchLocations, filters.minFrequencyMhz, filters.maxFrequencyMhz]);

  // Synchronize desktop status
  useEffect(() => {
    const handleResize = () => {
      if (mountedRef.current) {
        setIsDesktop(window.innerWidth > 1024);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // ResizeObserver to track Real-Time View height as single source of truth
  useEffect(() => {
    const element = leftPanelRef.current;
    if (!element) return;

    const observer = new ResizeObserver((entries) => {
      if (!entries || entries.length === 0) return;
      const rect = entries[0].contentRect;
      const entry = entries[0];
      const height = entry.borderBoxSize?.[0]?.blockSize ?? rect.height;
      if (mountedRef.current) {
        setLeftPanelHeight(height);
      }
    });

    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);

  // Fetch when filters update
  useEffect(() => {
    if (mountedRef.current) {
      fetchDashboardData();
      if (filters.bands.length === 0) {
        useReceiverLocations.setState({ locations: [], loading: false, error: null });
      } else {
        void fetchLocations(filters.minFrequencyMhz, filters.maxFrequencyMhz);
      }
    }
  }, [filters, fetchDashboardData, fetchLocations]);

  // Controlled polling
  useEffect(() => {
    // 1. If running (live, wav, streamer), poll spectrum and logs
    let runIntervalId: number | null = null;
    if (isRunning) {
      console.log("[SignalAnalyzer] isRunning = true — live/source polling STARTED");
      if (mountedRef.current) {
        void fetchSpectrum();
        void fetchSignalLogs();
        if (filters.bands.length === 0) {
          useReceiverLocations.setState({ locations: [], loading: false, error: null });
        } else {
          void fetchLocations(filters.minFrequencyMhz, filters.maxFrequencyMhz);
        }
      }
      runIntervalId = window.setInterval(() => {
        if (!mountedRef.current) return;
        void fetchSpectrum();
        void fetchSignalLogs();
        if (filters.bands.length === 0) {
          useReceiverLocations.setState({ locations: [], loading: false, error: null });
        } else {
          void fetchLocations(filters.minFrequencyMhz, filters.maxFrequencyMhz);
        }
      }, REFRESH_MS);
    }

    // 2. If NOT receiving live WebSocket data, poll dashboard data via REST
    let dbIntervalId: number | null = null;
    const isLiveWS = activeSource === "live" || activeSource === "streamer";
    if (!isLiveWS) {
      console.log("[SignalAnalyzer] Not live WebSocket — REST dashboard polling STARTED");
      if (mountedRef.current) {
        void fetchDashboardData();
      }
      dbIntervalId = window.setInterval(() => {
        if (!mountedRef.current) return;
        void fetchDashboardData();
      }, REFRESH_MS);
    }

    return () => {
      if (runIntervalId) window.clearInterval(runIntervalId);
      if (dbIntervalId) window.clearInterval(dbIntervalId);
      console.log("[SignalAnalyzer] Polling cleanup — intervals cleared");
    };
  }, [isRunning, activeSource, fetchSpectrum, fetchSignalLogs, fetchDashboardData, fetchLocations, filters.minFrequencyMhz, filters.maxFrequencyMhz]);


  return (
    <AppLayout>
      <PageContainer title="SIGNAL ANALYZER">
        <div className="osa-layout-grid">

          {/* Left Column Sidebar */}
          <div className="osa-filters-sidebar">
            <SignalFiltersPanel
              filters={filters}
              onApply={applyFilters}
              onReset={resetFilters}
              onRangeChange={setFrequencyRange}
              onSignalStrengthChange={setSignalStrength}
              onStartTimeChange={setStartTime}
              onEndTimeChange={setEndTime}
              onModulationChange={setModulation}
              onLocationChange={setLocation}
              onToggleBand={toggleBand}
              onToggleSignalType={toggleSignalType}
            />
          </div>

          <style>{`
  .osa-layout-grid {
    display: grid;
    grid-template-columns: 280px 1fr;
    gap: ${theme.spacing.lg};
    width: 100%;
    align-items: start;
    min-height: 100%;
  }
  .osa-filters-sidebar {
    grid-column: 1;
    grid-row: 1 / span 3;
    position: sticky;
    top: 0;
    align-self: stretch;
    height: 100%;
  }
  .filters-scroll-area::-webkit-scrollbar {
    width: 4px;
  }
  .filters-scroll-area::-webkit-scrollbar-track {
    background: transparent;
  }
  .filters-scroll-area::-webkit-scrollbar-thumb {
    background: ${theme.colors.border};
    border-radius: 2px;
  }
  .filters-scroll-area::-webkit-scrollbar-thumb:hover {
    background: ${theme.colors.primary};
  }
  .osa-summary-section {
    grid-column: 2;
    grid-row: 1;
  }
  .osa-spectrum-map-section {
    grid-column: 2;
    grid-row: 2;
  }
  .osa-signals-table-section {
    grid-column: 2;
    grid-row: 3;
  }
  .osa-analytics-section {
    grid-column: 1 / span 2;
    grid-row: 4;
    width: 100%;
  }
  .osa-source-section {
    grid-column: 1 / span 2;
    grid-row: 5;
    width: 100%;
  }
  .osa-summary-grid {
    display: grid;
    grid-template-columns: repeat(10, 1fr);
    gap: 16px;
    width: 100%;
  }
  .osa-summary-card {
    padding: ${theme.spacing.lg} !important;
    height: 100% !important;
  }
  @media (max-width: 1536px) {
    .osa-summary-card {
      padding: 12px !important;
      min-height: 120px !important;
    }
    .osa-summary-label {
      font-size: 0.7rem !important;
    }
    .osa-summary-icon {
      width: 34px !important;
      height: 34px !important;
    }
    .osa-summary-value {
      font-size: 1.5rem !important;
    }
    .osa-summary-trend {
      font-size: 0.72rem !important;
      min-width: 60px !important;
      padding: 4px 6px !important;
    }
  }
  @media (max-width: 1280px) {
    .osa-summary-card {
      padding: 10px !important;
      min-height: 110px !important;
    }
    .osa-summary-label {
      font-size: 0.65rem !important;
    }
    .osa-summary-icon {
      width: 28px !important;
      height: 28px !important;
    }
    .osa-summary-value {
      font-size: 1.3rem !important;
    }
  }
  @media (max-width: 1024px) {
    .osa-summary-grid {
      grid-template-columns: repeat(4, 1fr);
    }
    .osa-summary-card {
      padding: 16px !important;
      min-height: 132px !important;
    }
    .osa-summary-label {
      font-size: 0.82rem !important;
    }
    .osa-summary-icon {
      width: 42px !important;
      height: 42px !important;
    }
    .osa-summary-value {
      font-size: 2rem !important;
    }
    .osa-summary-trend {
      font-size: 0.82rem !important;
      min-width: 80px !important;
      padding: 6px 10px !important;
    }
  }
  @media (max-width: 600px) {
    .osa-summary-grid {
      grid-template-columns: repeat(2, 1fr);
    }
  }
  .osa-row-2-grid {
    display: grid;
    grid-template-columns: 50% 1fr;
    gap: ${theme.spacing.lg};
    width: 100%;
    align-items: stretch;
    box-sizing: border-box;
  }
  .osa-col {
    display: flex;
    flex-direction: column;
    gap: ${theme.spacing.lg};
    min-height: 0;
  }
  .osa-col > * {
    height: 100%;
  }
  .osa-left-col {
    display: flex;
    flex-direction: column;
    gap: ${theme.spacing.lg};
    min-height: 0;
  }
  .osa-col.right-panel {
    display: grid;
    grid-template-columns: 1fr 220px;
    gap: ${theme.spacing.lg};
    align-items: stretch;
    min-height: 0;
    height: 100%;
  }
  .osa-col.right-panel > * {
    height: 100%;
    min-height: 0;
  }
  .osa-signals-row {
    display: grid;
    grid-template-columns: 3fr 1fr 1fr;
    gap: ${theme.spacing.lg};
    width: 100%;
    align-items: stretch;
    box-sizing: border-box;
    height: 440px;
  }
  @media (max-width: 1280px) {
    .osa-layout-grid { grid-template-columns: 260px 1fr; }
  }
  @media (max-width: 1024px) {
    .osa-layout-grid { grid-template-columns: 1fr; }
    .osa-filters-sidebar,
    .osa-summary-section,
    .osa-spectrum-map-section,
    .osa-signals-table-section,
    .osa-analytics-section,
    .osa-source-section {
      grid-column: auto;
      grid-row: auto;
    }
    .osa-row-2-grid { grid-template-columns: 1fr; }
    .osa-col.right-panel { grid-template-columns: 1fr 200px; }
    .osa-signals-row {
      grid-template-columns: 1fr 1fr;
      height: auto;
    }
    .osa-signals-row > *:nth-child(1) {
      grid-column: span 2;
    }
    .osa-signals-row > *:nth-child(3) {
      grid-column: auto;
      grid-row: auto;
    }
  }
  @media (max-width: 600px) {
    .osa-row-2-grid { grid-template-columns: 1fr; }
    .osa-col.right-panel { grid-template-columns: 1fr; }
    .osa-signals-row {
      grid-template-columns: 1fr;
      height: auto;
    }
    .osa-signals-row > * {
      grid-column: auto;
    }
  }
  .osa-analytics-row {
    display: grid;
    grid-template-columns: 1fr 1.4fr 1fr 1fr 1fr;
    gap: ${theme.spacing.lg};
    width: 100%;
    align-items: stretch;
  }
  @media (max-width: 1024px) {
    .osa-analytics-row { grid-template-columns: 1fr 1fr 1fr; }
  }
  @media (max-width: 600px) {
    .osa-analytics-row { grid-template-columns: 1fr; }
  }
  `}</style>

          {/* Row 1 Content Area: Summary Cards */}
          <div className="osa-summary-section">
            <SignalSummaryCards summary={summary} carriers={carriers} signals={signals} />
          </div>

          {/* Row 2 Content Area: Real-Time Spectrum + Receiver Locations Map */}
          <div className="osa-spectrum-map-section osa-row-2-grid">
            {/* Left: Real-Time Spectrum */}
            <div className="osa-left-col">
              <RealTimeSpectrumPanel
                cardRef={leftPanelRef}
                spectrum={displaySpectrum}
                waterfallRows={displayWaterfallRows}
                waterfallTimestamps={displayWaterfallTimestamps}
                powerRange={powerRange}
                displayMode={displayMode}
                setDisplayMode={setDisplayMode}
                paused={paused}
                setPaused={setPaused}
                centerFrequency={centerFrequency}
                span={span}
                onFrequencyChange={handleFrequencyChange}
                liveMetadata={liveMetadata}
                signals={signals}
                carriers={carriers}
                selectedStreamId={selectedCarrier?.StreamId ?? null}
                onSelectCarrier={handleSelectCarrier}
              />
              {!spectrumLoading && spectrumError ? (
                <div style={{ color: theme.colors.danger, fontSize: "0.95em" }}>
                  {spectrumError}
                </div>
              ) : null}
            </div>

            {/* Right: Receiver Locations (map) + Location List side-by-side filling full area */}
            <div className="osa-col right-panel">
              <ReceiverLocationsPanel height={isDesktop ? leftPanelHeight : null} />
              <LocationListPanel height={isDesktop ? leftPanelHeight : null} />
            </div>
          </div>

          {/* Row 3 Content Area: Detected Signals / Details / Waveform */}
          <div className="osa-signals-table-section osa-signals-row">
            <DetectedSignalsTable
              onSelectCarrier={handleSelectCarrier}
              selectedStreamId={selectedCarrier?.StreamId ?? null}
              carriers={carriers}
            />
            <SignalDetailsPanel carrier={selectedCarrier} signal={selectedSignal} />
            <SignalWaveformPanel signal={selectedSignal} />
          </div>

          {/* Full-width Bottom Row 1: Analytics Dashboard Row */}
          <div className="osa-analytics-section">
            <SignalAnalyticsRow
              bandUtilization={bandUtilization}
              topFrequencies={topFrequencies}
              classification={classification}
              incidents={incidents}
              stats={stats}
            />
          </div>

          {/* Full-width Bottom Row 2: Signal Source card */}
          <div className="osa-source-section">
            <StreamerCard
              onSpectrumUpdate={setLatestSpectrum}
              onWaterfallUpdate={setWaterfallRows}
              onRunningChange={setIsRunning}
              onWebSocketMessage={handleWebSocketMessage}
              onSourceChange={setActiveSource}
            />
          </div>

        </div>
      </PageContainer>
    </AppLayout>
  );
}
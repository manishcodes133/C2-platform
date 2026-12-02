import { carrierSignal } from "../../modules/signal-analyzer/carrierSignal";
import DockWorkspace from "../../modules/signal-analyzer/components/DockWorkspace";
import AdjustablePanel from "../../modules/signal-analyzer/components/AdjustablePanel";
import { cropRows, cropSpectrum } from "../../modules/signal-analyzer/spectrumView";
import { signalFeedStatus, controlFeedActive } from "../../modules/signal-analyzer/feedStatus";
import useDecodioHealth from "../../modules/signal-analyzer/hooks/useDecodioHealth";
import { carrierMatchesFilters } from "../../modules/signal-analyzer/carrierFilters";
import { getWsBaseUrl } from "../../api/endpoints";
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


import StreamerCard from "../../components/signal-analyzer/StreamerCard";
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
// The waterfall draws one history row per pixel, so keep enough rows to fill the tallest plot (a maximized panel on a 1440p screen).
const MAX_WATERFALL_ROWS = 1536;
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

const PROTOCOL_COLORS: Record<string, string> = {
  AM: "#f59e0b",
  FM: "#22c55e",
  TETRA: "#3b82f6",
  DMR: "#06b6d4",
  Cellular: "#eab308",
  LoRa: "#a855f7",
  Aeronautical: "#ec4899",
  Digital: "#6366f1",
  Unknown: "#94a3b8",
};

const OFFLINE_STATUS_TEXT = "Signal analyzer is offline. Stored records, WAV playback, and simulation remain available.";
/** Status lines share the toolbar row with the workspace buttons, so they truncate instead of wrapping. */
const STATUS_TEXT_STYLE = { minWidth: 0, flex: "0 1 auto", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } as const;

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
  const deviceHealth = useDecodioHealth();
  const deviceConnected = deviceHealth?.connected ?? null;
  const { theme } = useTheme();
  const fetchLocations = useReceiverLocations((s) => s.fetch);
  const clearLocations = useReceiverLocations((s) => s.clear);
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
  const [deviceIds, setDeviceIds] = useState<string[]>([]);
  const knownDeviceIdsRef = useRef(new Set<string>());
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const selectedDeviceRef = useRef<string | null>(null);
  const frameShapeRef = useRef("");
  const lastFrameReceivedRef = useRef(Date.now());
  const [liveDataStale, setLiveDataStale] = useState(false);
  useEffect(() => {
    const timer = window.setInterval(() => {
      setLiveDataStale(!["wav", "streamer"].includes(activeSourceRef.current) && Date.now() - lastFrameReceivedRef.current > 10000);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const {
    filters,
    appliedFilters,
    applyFilters,
    resetFilters,
    clearFilters,
    filterError,
    setFrequencyRange,
    setSignalStrength,
    setStartTime,
    setEndTime,
    setModulation,
    setLocation,
    toggleBand,
    toggleSignalType,
  } = useSignalFilters();

  // One refresh for the receiver dataset shared by the Receiver Locations and Location List cards.
  // It reads the latest applied filters, so timers and socket handlers never use stale ones.
  const appliedFiltersRef = useRef(appliedFilters);
  appliedFiltersRef.current = appliedFilters;
  // `afterChange` is used for receiver_status events, so the refetch cannot reuse a request started before the change.
  const refreshReceivers = useCallback((afterChange = false) => {
    const current = appliedFiltersRef.current;
    if (current.bands.length === 0) clearLocations();
    else void fetchLocations(current.minFrequencyMhz, current.maxFrequencyMhz, afterChange);
  }, [fetchLocations, clearLocations]);

  // Center Frequency & Span declared independently for receiver tuning (default tuning values)
  const [centerFrequency, setCenterFrequency] = useState<number>(17.020);
  const [span, setSpan] = useState<number>(5.0);

  const followDeviceRef = useRef(true);
  const handleFrequencyChange = useCallback((center: number, spanVal: number) => {
    if (!Number.isFinite(center) || !Number.isFinite(spanVal) || center <= 0 || spanVal <= 0) return;
    followDeviceRef.current = false;
    setCenterFrequency(center);
    setSpan(spanVal);
  }, []);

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
  const pausedRef = useRef(false);
  pausedRef.current = paused;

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
  const activeSourceRef = useRef<ActiveSource>("idle");
  const changeSource = useCallback((source: ActiveSource) => {
    if (activeSourceRef.current === source) return;
    activeSourceRef.current = source;
    followDeviceRef.current = true;
    latestFFTRef.current = null;
    waterfallRowsRef.current = [];
    waterfallTimestampsRef.current = [];
    setActiveSource(source);
    setDisplaySpectrum(EMPTY_SPECTRUM);
    setDisplayWaterfallRows([]);
    setLiveMetadata(null);
  }, []);
  const [sourceSamples, setSourceSamples] = useState<number[]>([]);

  useEffect(() => {
    if (paused || !["wav", "streamer"].includes(activeSource)) return;
    setDisplaySpectrum(latestSpectrum);
    setDisplayWaterfallRows(waterfallRows);
    const frequencies = latestSpectrum.frequencies;
    if (frequencies.length > 1 && followDeviceRef.current) {
      setCenterFrequency((frequencies[0] + frequencies[frequencies.length - 1]) / 2e6);
      setSpan((frequencies[frequencies.length - 1] - frequencies[0]) / 1e6);
    }
  }, [activeSource, paused, latestSpectrum, waterfallRows]);

  // Selected signal for details + waveform panels
  const [selectedSignal, setSelectedSignal] = useState<DetectedSignal | null>(null);
  const [selectedCarrier, setSelectedCarrier] = useState<DecodioCarrier | null>(null);

  // Live Dashboard API states
  const [summary, setSummary] = useState<SignalSummary>(DEFAULT_SUMMARY);
  const [signals, setSignals] = useState<DetectedSignal[]>([]);
  const [carriers, setCarriers] = useState<DecodioCarrier[]>([]);
  const [historicalCarriers, setHistoricalCarriers] = useState<DecodioCarrier[]>([]);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const dashboardRequestRef = useRef(0);
  const [deletedStreamIds, setDeletedStreamIds] = useState<Set<string>>(new Set());

  const handleDeleteStream = useCallback((streamId: string | number) => {
    setSelectedCarrier(current => String(current?.StreamId) === String(streamId) ? null : current);
    setSelectedSignal(current => current?.id === String(streamId) ? null : current);
    setDeletedStreamIds((prev) => {
      const next = new Set(prev);
      next.add(String(streamId));
      return next;
    });
  }, []);

  const activeCarriers = useMemo(() => {
    const source = appliedFilters.endTime ? historicalCarriers : carriers;
    if (!source.length) return [];
    if (deletedStreamIds.size === 0) return source;
    return source.filter((c) => {
      const id = c.StreamId ?? c.streamId ?? c.id;
      return id !== undefined && !deletedStreamIds.has(String(id));
    });
  }, [carriers, historicalCarriers, appliedFilters.endTime, deletedStreamIds]);

  function getCarrierFrequencyMhz(c: DecodioCarrier): number | null {
    const rawFreq = typeof c.Frequency === "number" ? c.Frequency : parseFloat(String(c.Frequency || ""));
    if (isNaN(rawFreq) || rawFreq <= 0) return null;
    // Decodio raw frequency is in Hz if > 100000 (e.g. 136000000 Hz = 136 MHz)
    return rawFreq > 100000 ? rawFreq / 1e6 : rawFreq;
  }

  function isFrequencyInSelectedBands(freqMhz: number, selectedBands: string[]): boolean {
    if (!selectedBands || selectedBands.length === 0) {
      return false;
    }
    for (const band of selectedBands) {
      if (band === "HF" && freqMhz >= 3 && freqMhz < 30) {
        return true;
      }
      if (band === "VHF" && freqMhz >= 30 && freqMhz < 300) {
        return true;
      }
      if (band === "UHF" && freqMhz >= 300 && freqMhz <= 3000) {
        return true;
      }
    }
    return false;
  }

  const filteredCarriers = useMemo(() => activeCarriers.filter(carrier =>
    carrierMatchesFilters(carrier, appliedFilters, normalizeProtocol(carrier.Protocol, carrier.Label, carrier.Notes))
  ), [activeCarriers, appliedFilters]);

  useEffect(() => {
    setSelectedCarrier(current => current ? activeCarriers.find(c => String(c.StreamId) === String(current.StreamId)) ?? null : null);
  }, [activeCarriers]);

  useEffect(() => { setSelectedSignal(selectedCarrier ? carrierSignal(selectedCarrier) : null); }, [selectedCarrier]);

  useEffect(() => {
    if (selectedCarrier && !filteredCarriers.some(c => String(c.StreamId) === String(selectedCarrier.StreamId))) {
      setSelectedCarrier(null);
      setSelectedSignal(null);
    }
  }, [filteredCarriers, selectedCarrier]);

  const bandUtilization = useMemo<BandUtilizationItem[]>(() => {
    if (!filteredCarriers || filteredCarriers.length === 0) {
      return [
        { band: "VHF", pct: 0, color: "#22c55e" },
        { band: "UHF", pct: 0, color: "#3b82f6" },
        { band: "HF", pct: 0, color: "#ef4444" },
      ];
    }

    let hfCount = 0;
    let vhfCount = 0;
    let uhfCount = 0;

    for (const c of filteredCarriers) {
      const freqMhz = getCarrierFrequencyMhz(c);
      if (freqMhz === null) continue;
      if (freqMhz >= 3 && freqMhz < 30) {
        hfCount++;
      } else if (freqMhz >= 30 && freqMhz < 300) {
        vhfCount++;
      } else if (freqMhz >= 300 && freqMhz <= 3000) {
        uhfCount++;
      }
    }

    const total = filteredCarriers.length;
    if (total === 0) {
      return [
        { band: "VHF", pct: 0, color: "#22c55e" },
        { band: "UHF", pct: 0, color: "#3b82f6" },
        { band: "HF", pct: 0, color: "#ef4444" },
      ];
    }

    const vhfPct = Math.round((vhfCount / total) * 100);
    const uhfPct = Math.round((uhfCount / total) * 100);
    const hfPct = Math.round((hfCount / total) * 100);

    return [
      { band: "VHF", pct: vhfPct, color: "#22c55e" },
      { band: "UHF", pct: uhfPct, color: "#3b82f6" },
      { band: "HF", pct: hfPct, color: "#ef4444" },
    ];
  }, [filteredCarriers]);

  const topFrequencies = useMemo<TopFrequencyItem[]>(() => {
    if (!filteredCarriers || filteredCarriers.length === 0) {
      return [];
    }

    const freqMap = new Map<
      string,
      {
        freqMhz: number;
        frequencyStr: string;
        band: string;
        detections: number;
        lastSeen: string;
        lastSeenTs: number;
      }
    >();

    for (const c of filteredCarriers) {
      const freqMhz = getCarrierFrequencyMhz(c);
      if (freqMhz === null) continue;

      const frequencyStr = `${freqMhz.toFixed(3)} MHz`;

      // Determine Band
      let band = "UHF";
      if (freqMhz >= 3 && freqMhz < 30) {
        band = "HF";
      } else if (freqMhz >= 30 && freqMhz < 300) {
        band = "VHF";
      } else if (freqMhz >= 300 && freqMhz <= 3000) {
        band = "UHF";
      }

      // Timestamp parsing for Last Seen
      let tsMs = 0;
      let timeStr = "—";
      const rawTime = c.TimeStamp || c.Time;
      if (rawTime) {
        const d = new Date(rawTime);
        if (!isNaN(d.getTime())) {
          tsMs = d.getTime();
          timeStr = d.toLocaleTimeString();
        } else {
          timeStr = String(rawTime);
        }
      }

      const existing = freqMap.get(frequencyStr);
      if (!existing) {
        freqMap.set(frequencyStr, {
          freqMhz,
          frequencyStr,
          band,
          detections: 1,
          lastSeen: timeStr,
          lastSeenTs: tsMs,
        });
      } else {
        existing.detections += 1;
        if (tsMs >= existing.lastSeenTs) {
          existing.lastSeenTs = tsMs;
          if (timeStr !== "—") existing.lastSeen = timeStr;
        }
      }
    }

    return Array.from(freqMap.values())
      .sort((a, b) => {
        if (b.detections !== a.detections) {
          return b.detections - a.detections;
        }
        return b.lastSeenTs - a.lastSeenTs;
      })
      .map(({ frequencyStr, band, detections, lastSeen }) => ({
        frequency: frequencyStr,
        band,
        detections,
        lastSeen,
      }))
      .slice(0, 5);
  }, [filteredCarriers]);

  const classification = useMemo<ClassificationItem[]>(() => {
    if (!filteredCarriers || filteredCarriers.length === 0) {
      return [];
    }

    const grouped: Record<string, DecodioCarrier[]> = {};
    for (const c of filteredCarriers) {
      const proto = normalizeProtocol(c.Protocol, c.Label, c.Notes);
      if (!grouped[proto]) {
        grouped[proto] = [];
      }
      grouped[proto].push(c);
    }

    const total = filteredCarriers.length;
    if (total === 0) return [];

    return Object.entries(grouped)
      .filter(([_, list]) => list.length > 0)
      .map(([label, list]) => ({
        label,
        count: list.length,
        pct: Math.round((list.length / total) * 100),
        color: PROTOCOL_COLORS[label] || "#94a3b8",
        carriers: list,
      }))
      .sort((a, b) => b.count - a.count);
  }, [filteredCarriers]);

  const incidents = useMemo<IncidentItem[]>(() => {
    let drones = 0;
    let pmr = 0;
    let tetra = 0;
    let hf = 0;

    if (filteredCarriers && filteredCarriers.length > 0) {
      for (const c of filteredCarriers) {
        const proto = normalizeProtocol(c.Protocol, c.Label, c.Notes);
        const freqMhz = getCarrierFrequencyMhz(c);
        const text = (String(c.Protocol || "") + " " + String(c.Label || "") + " " + String(c.Notes || "")).toUpperCase();

        if (text.includes("DRONE") || text.includes("UAV") || text.includes("OCUSYNC")) {
          drones++;
        }
        if (text.includes("PMR") || text.includes("DMR") || text.includes("P25") || text.includes("DDPMR") || proto === "DMR" || (proto as string) === "PMR") {
          pmr++;
        }
        if (text.includes("TETRA") || proto === "TETRA") {
          tetra++;
        }
        if ((freqMhz !== null && freqMhz >= 3 && freqMhz < 30) || text.includes("HF")) {
          hf++;
        }
      }
    }

    return [
      { label: "Drone Intrusions", count: drones, icon: "🚁", color: "#a855f7" },
      { label: "PMR Radio Usage", count: pmr, icon: "📻", color: "#f43f5e" },
      { label: "TETRA Activity", count: tetra, icon: "📡", color: "#22c55e" },
      { label: "HF Communications", count: hf, icon: "📶", color: "#facc15" },
    ];
  }, [filteredCarriers]);

  const stats = useMemo<SignalStats>(() => {
    if (!filteredCarriers || filteredCarriers.length === 0) {
      return {
        totalDetections: 0,
        totalUniqueSignals: 0,
        activeSignals: 0,
        avgStrengthDbm: 0,
        strongestDbm: 0,
        weakestDbm: 0,
      };
    }

    const totalDetections = filteredCarriers.length;
    const uniqueProtoSet = new Set<string>();
    let activeCount = 0;
    const powerValues: number[] = [];

    for (const c of filteredCarriers) {
      const proto = normalizeProtocol(c.Protocol, c.Label, c.Notes);
      if (proto) {
        uniqueProtoSet.add(proto);
      }

      const isDisabled = c.Disabled === true || c.Disabled === "true" || (c.Disabled as any) === 1;
      const isStopped = c.Running === false || c.Running === "false" || (c.Running as any) === 0;
      const isInactiveStatus = c.ChannelStatus && (c.ChannelStatus.toUpperCase() === "DISABLED" || c.ChannelStatus.toUpperCase() === "INACTIVE");
      if (!isDisabled && !isStopped && !isInactiveStatus) {
        activeCount++;
      }

      if (c.Power !== undefined && c.Power !== null) {
        const p = typeof c.Power === "number" ? c.Power : parseFloat(String(c.Power));
        if (!isNaN(p)) {
          powerValues.push(p);
        }
      }
    }

    const totalUniqueSignals = uniqueProtoSet.size;
    const activeSignals = activeCount;

    let avgStrengthDbm = 0;
    let strongestDbm = 0;
    let weakestDbm = 0;

    if (powerValues.length > 0) {
      avgStrengthDbm = powerValues.reduce((acc, v) => acc + v, 0) / powerValues.length;
      strongestDbm = Math.max(...powerValues);
      weakestDbm = Math.min(...powerValues);
    }

    return {
      totalDetections,
      totalUniqueSignals,
      activeSignals,
      avgStrengthDbm,
      strongestDbm,
      weakestDbm,
    };
  }, [filteredCarriers]);

  useEffect(() => {
    signalsRef.current = signals;
  }, [signals]);

  // Phase 1: Live Decodio WebSocket Connection Effect
  useEffect(() => {
    if (!USE_LIVE_DECODIO_WS) return;

    let reconnectTimeoutId: number | null = null;
    let disposed = false;

    const connectWebSocket = () => {
      if (disposed) return;
      setWsStatus("connecting");
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const host = window.location.hostname || "localhost";
      const wsUrl = `${getWsBaseUrl()}/ws/signal-analyzer/live`;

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
            if (["wav", "streamer"].includes(activeSourceRef.current)) return;
            const deviceId = String(data.device_id ?? "unknown");
            if (!knownDeviceIdsRef.current.has(deviceId)) {
              knownDeviceIdsRef.current.add(deviceId);
              setDeviceIds([...knownDeviceIdsRef.current]);
            }
            if (selectedDeviceRef.current === null) {
              selectedDeviceRef.current = deviceId;
              setSelectedDeviceId(deviceId);
            }
            if (selectedDeviceRef.current !== deviceId) return;
            const freqs = Array.isArray(data.frequencies) ? data.frequencies : [];
            const powers = Array.isArray(data.powers) ? data.powers : [];
            if (!powers.length || powers.length !== freqs.length ||
                !powers.every(Number.isFinite) || !freqs.every(Number.isFinite)) return;
            const shape = `${deviceId}:${freqs[0]}:${freqs[freqs.length - 1]}:${powers.length}`;
            if (frameShapeRef.current !== shape) {
              waterfallRowsRef.current = [];
              waterfallTimestampsRef.current = [];
              frameShapeRef.current = shape;
            }

            frameCountRef.current += 1;
            lastFrameReceivedRef.current = Date.now();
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
              if (followDeviceRef.current && !pausedRef.current) {
                setCenterFrequency(cfMhz);
                setSpan(spanMhz);
              }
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

          // A receiver went online or offline: refetch the shared receiver dataset (replaced by id, never appended).
          if (data && data.type === "receiver_status") refreshReceivers(true);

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
        if (disposed || !mountedRef.current) return;
        console.log("[SignalAnalyzer] Live WebSocket closed. Reconnecting in 3s...");
        if (wsRef.current === ws || wsRef.current === null) {
          setWsStatus("disconnected");
          setCarriers([]);
          setLiveMetadata((prev) => prev ? { ...prev, wsStatus: "disconnected" } : null);
          wsRef.current = null;
        }
        reconnectTimeoutId = window.setTimeout(() => {
          connectWebSocket();
        }, 3000);
      };
    };

    connectWebSocket();

    return () => {
      disposed = true;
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






  // powerRange — shared by FrequencyPowerCard + WaterfallCard (fixed scale)
  const powerRange = useMemo(() => {
    return { min: DEFAULT_POWER_MIN, max: DEFAULT_POWER_MAX };
  }, []);
  // Crop the waterfall history to the visible span only when the rows or the view change, not on every render.
  const visibleWaterfallRows = useMemo(
    () => cropRows(displayWaterfallRows, displaySpectrum.frequencies, centerFrequency, span),
    [displayWaterfallRows, displaySpectrum.frequencies, centerFrequency, span],
  );

  // Recent messages
  // const recentMessages = useMemo(() => {
  //   return (tcpClientStatus?.recent_messages ?? []).slice().reverse().slice(0, 20);
  // }, [tcpClientStatus?.recent_messages]);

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
  }, [paused]);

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
    const requestId = ++dashboardRequestRef.current;
    try {
      const params: Record<string, number | string> = {
        min_freq_hz: appliedFilters.minFrequencyMhz * 1e6,
        max_freq_hz: appliedFilters.maxFrequencyMhz * 1e6,
        limit: 1000,
      };
      if (appliedFilters.startTime) params.start_time = new Date(appliedFilters.startTime).toISOString();
      if (appliedFilters.endTime) params.end_time = new Date(new Date(appliedFilters.endTime).getTime() + 59999).toISOString();
      const [live, history] = await Promise.allSettled([
        api.get<DecodioCarrier[]>("/api/signal-analyzer/carriers"),
        appliedFilters.endTime ? api.get<any[]>("/api/signal-analyzer/signals", {params}) : Promise.resolve(null),
      ]);
      if (!mountedRef.current || requestId !== dashboardRequestRef.current) return;
      setDashboardError(null);
      if (live.status === "fulfilled") setCarriers(live.value.data);
      else if (!appliedFilters.endTime) setDashboardError("Unable to refresh carrier records. Retrying automatically.");
      if (history.status === "fulfilled" && history.value) {
        setSignals(history.value.data.map(mapBackendSignalToFrontend));
        setHistoricalCarriers(history.value.data.map(record => ({
          StreamId: record.id, Label: record.identification ?? record.signal_type,
          Frequency: record.frequency_hz, FilterBW: record.bandwidth_hz,
          Power: record.power_dbm, Protocol: record.modulation ?? record.signal_type,
          TimeStamp: record.timestamp, Location: record.receiver_name ?? record.receiver_name_snapshot,
          DeviceAlias: record.receiver_name ?? record.receiver_name_snapshot,
          ChannelStatus: record.status, historical: true,
        })));
      } else if (history.status === "rejected") setDashboardError("Unable to load historical signals. Retrying automatically.");
    } catch (error) {
      if (mountedRef.current) setDashboardError("Unable to load signal records.");
    }
  }, [appliedFilters]);

  const handleSelectCarrier = useCallback((carrier: DecodioCarrier) => { setSelectedCarrier(carrier); }, []);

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
      refreshReceivers(true);
    }
  }, [fetchDashboardData, refreshReceivers]);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  useEffect(() => {
    void fetchData();
    void fetchDashboardData();
    refreshReceivers();
  }, [fetchData, fetchDashboardData, refreshReceivers, appliedFilters]);

  // Receivers refresh on the page's 5 s cadence whatever the source state (idle, live or running), so a receiver
  // whose location is stored later appears in both cards without a reload. Overlapping requests are shared.
  useEffect(() => {
    const timer = window.setInterval(() => { if (mountedRef.current) refreshReceivers(); }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [refreshReceivers]);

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
      refreshReceivers();
    }
  }, [filters, fetchDashboardData, refreshReceivers]);

  // Controlled polling
  useEffect(() => {
    // 1. If running (live, wav, streamer), poll spectrum and logs
    let runIntervalId: number | null = null;
    if (isRunning) {
      console.log("[SignalAnalyzer] isRunning = true — live/source polling STARTED");
      if (mountedRef.current) {
        void fetchSpectrum();
        void fetchSignalLogs();
      }
      runIntervalId = window.setInterval(() => {
        if (!mountedRef.current) return;
        void fetchSpectrum();
        void fetchSignalLogs();
      }, REFRESH_MS);
    }

    // 2. If NOT receiving live WebSocket data, poll dashboard data via REST
    let dbIntervalId: number | null = null;
    const isLiveWS = activeSource === "live";
    if (!isLiveWS || appliedFilters.endTime) {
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
  }, [isRunning, activeSource, fetchSpectrum, fetchSignalLogs, fetchDashboardData, filters.minFrequencyMhz, filters.maxFrequencyMhz]);


  return (
    <AppLayout>
      <PageContainer title="SIGNAL ANALYZER">
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {dashboardError && <div role="alert" style={{ color: theme.colors.danger }}>{dashboardError}</div>}
        {filterError && <div role="alert" style={{ color: theme.colors.danger }}>{filterError}</div>}
        {spectrumError && <div role="alert" style={{ color: theme.colors.danger }}>{spectrumError}</div>}
        {deletedStreamIds.size > 0 && <button type="button" onClick={() => setDeletedStreamIds(new Set())}>Restore {deletedStreamIds.size} hidden streams</button>}
        <DockWorkspace status={<>
          {deviceConnected === false && <div role="status" title={OFFLINE_STATUS_TEXT} style={{ ...STATUS_TEXT_STYLE, color: theme.colors.warning }}>{OFFLINE_STATUS_TEXT}</div>}
          {deviceHealth?.connected && (() => {
            const text = `${controlFeedActive(true, deviceHealth.last_message_at) ? "Live carrier/status data" : "Carrier/status connection active"} — ${deviceHealth.host}:${deviceHealth.port}${deviceHealth.last_message_at ? ` · Last received ${new Date(deviceHealth.last_message_at).toLocaleTimeString()}` : ""}`;
            return <div role="status" title={text} style={{ ...STATUS_TEXT_STYLE, color: controlFeedActive(true, deviceHealth.last_message_at) ? theme.colors.success : theme.colors.textSecondary }}>{text}</div>;
          })()}
        </>}>
<AdjustablePanel title="Signal Filters"><SignalFiltersPanel
              filters={filters}
              onApply={applyFilters}
              onReset={resetFilters}
              onClear={clearFilters}
              onRangeChange={setFrequencyRange}
              onSignalStrengthChange={setSignalStrength}
              onStartTimeChange={setStartTime}
              onEndTimeChange={setEndTime}
              onModulationChange={setModulation}
              onLocationChange={setLocation}
              onToggleBand={toggleBand}
              onToggleSignalType={toggleSignalType}
            /></AdjustablePanel>
<AdjustablePanel title="Detection Summary"><SignalSummaryCards summary={summary} carriers={filteredCarriers} signals={signals} /></AdjustablePanel>
<AdjustablePanel title="Real-Time View"><RealTimeSpectrumPanel
                dataStatus={signalFeedStatus(wsStatus === "connected", deviceConnected, liveMetadata !== null, liveDataStale)}
                deviceIds={deviceIds}
                selectedDeviceId={selectedDeviceId}
                onDeviceChange={id => {
                  selectedDeviceRef.current = id;
                  setSelectedDeviceId(id);
                  followDeviceRef.current = true;
                  waterfallRowsRef.current = [];
                  waterfallTimestampsRef.current = [];
                  latestFFTRef.current = null;
                  setDisplaySpectrum(EMPTY_SPECTRUM);
                  setDisplayWaterfallRows([]);
                  setLiveMetadata(null);
                }}
                cardRef={leftPanelRef}
                spectrum={cropSpectrum(displaySpectrum, centerFrequency, span)}
                waterfallRows={visibleWaterfallRows}
                waterfallTimestamps={displayWaterfallTimestamps}
                powerRange={powerRange}
                displayMode={displayMode}
                setDisplayMode={setDisplayMode}
                paused={paused}
                setPaused={setPaused}
                centerFrequency={centerFrequency}
                span={span}
                onFrequencyChange={handleFrequencyChange}
                onFollowDevice={() => { followDeviceRef.current = true; if(liveMetadata) {setCenterFrequency(liveMetadata.centerFrequencyHz / 1e6); setSpan(liveMetadata.visibleBandwidthHz / 1e6);} }}
                liveMetadata={liveMetadata}
                signals={signals}
                carriers={filteredCarriers}
                selectedStreamId={selectedCarrier?.StreamId ?? null}
                onSelectCarrier={handleSelectCarrier}
              />{deviceConnected !== false && liveDataStale && <div role="status" style={{color:theme.colors.warning,fontSize:12}}>FFT spectrum is waiting for frames. Carrier/status updates continue independently on the configured live port.</div>}</AdjustablePanel>
<AdjustablePanel title="Receiver Locations"><ReceiverLocationsPanel /></AdjustablePanel>
<AdjustablePanel title="Location List"><LocationListPanel /></AdjustablePanel>
<AdjustablePanel title="Detected Signals"><DetectedSignalsTable
              onSelectCarrier={handleSelectCarrier}
              onDeleteStream={handleDeleteStream}
              selectedStreamId={selectedCarrier?.StreamId ?? null}
              carriers={filteredCarriers}
              wsStatus={wsStatus}
              historical={Boolean(appliedFilters.endTime)}
              deviceConnected={deviceConnected}
            /></AdjustablePanel>
<AdjustablePanel title="Signal Details"><SignalDetailsPanel carrier={selectedCarrier} signal={selectedSignal} /></AdjustablePanel>
<AdjustablePanel title="Signal Waveform"><SignalWaveformPanel signalRecordId={selectedCarrier?.historical ? selectedCarrier.StreamId : null} streamId={selectedCarrier?.historical ? null : selectedCarrier?.StreamId} signal={selectedSignal} samples={activeSource === "wav" || activeSource === "streamer" ? sourceSamples : []} source={activeSource} /></AdjustablePanel>
<AdjustablePanel title="Signal Source"><StreamerCard
              deviceConnected={deviceConnected}
              onSpectrumUpdate={setLatestSpectrum}
              onWaterfallUpdate={setWaterfallRows}
              onRunningChange={setIsRunning}
              onWebSocketMessage={handleWebSocketMessage}
              onSourceChange={changeSource}
              onSamplesUpdate={setSourceSamples}
            /></AdjustablePanel>
<SignalAnalyticsRow
              bandUtilization={bandUtilization}
              topFrequencies={topFrequencies}
              classification={classification}
              incidents={incidents}
              stats={stats}
            />
        </DockWorkspace>
        </div>
      </PageContainer>
    </AppLayout>
  );
}

import { getWsBaseUrl } from "../../api/endpoints";
/**
 * Anti-Drone data hook — Demo + Live mode
 * Live mode: connects to /ws/fusion, /ws/rf, /ws/cctv, /ws/radar
 * Demo mode: full simulation with classification, jammer, fusion logic
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { classifySignal, type ClassificationResult } from "./classifySignal";

export type DataMode = "LIVE" | "SIMULATOR";

export interface DroneTarget {
  id: string;
  trackId?: string;
  displayId?: string;
  sourceTargetId?: string;
  raw_id?: string;
  radarId?: string;
  radarName?: string;
  elevation_deg?: number;
  speed_mps?: number;
  circle_range_km?: number;
  range_km?: number;
  bearing?: number;
  tracking_status?: string;
  maxDetectionRangeKm?: number;
  out_of_range?: boolean;
  seq?: number;
  first_seen?: string;
  last_seen?: string;
  lat: number;
  lon: number;
  speed: number;
  heading: number;
  altitude: number;
  frequency: string;
  signalDbm: number;
  doa: number;
  doaDelta: number;
  confidence: number;
  sources: string[];
  distance: number;
  status: "TRACKING" | "LOCKED" | "NEUTRALIZED" | "DETECTED" | "STALE" | "LOST" | "OUT_OF_RANGE";
  path: [number, number][];
  classification: ClassificationResult;
  hopCount: number;
  burstPattern: boolean;
  jammed: boolean;
  threatLevel: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  threatScore: number;
}

export interface RadarState {
  status: "ACTIVE" | "SCANNING" | "OFFLINE";
  range: number;
  angle: number;
  sweepAngle: number;
  detectedCount: number;
  baseLat: number;
  baseLon: number;
}

export interface ThreatLevel { level: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"; score: number }

export interface EventLog {
  id: string;
  time: string;
  type: "DETECTION" | "LOCK" | "JAMMER" | "ALERT" | "CLEAR" | "THREAT" | "FUSION";
  message: string;
  source?: string;
  targetId?: string;
  metadata?: Record<string, string | number | boolean>;
}

export interface HistoryRecord {
  id: string;
  time: string;
  timestamp: string;
  frequency: string;
  signalType: string;
  confidence: number;
  doa: number;
  lat: number;
  lon: number;
  altitude: number;
  speed: number;
  source: string;
  status: "DETECTED" | "TRACKED" | "LOCKED" | "JAMMED" | "LOST" | "NEUTRALIZED";
}

export interface AntiDroneState {
  targets: DroneTarget[];
  radar: RadarState;
  threat: ThreatLevel;
  jammerActive: boolean;
  jammerFreq: string;
  jammerRadiusKm: number;
  logs: EventLog[];
  lockedTarget: string | null;
  history: HistoryRecord[];
  mode: DataMode;
  liveStatus: { fusion: string; rf: string; radar: string; cctv: string };
}

const BASE_LAT = 12.9716;
const BASE_LON = 77.5946;
const WS_BASE = (typeof window !== "undefined" && window.location.hostname !== "localhost")
  ? getWsBaseUrl()
  : getWsBaseUrl();

const FREQ_MHZ: Record<string, number> = { "900MHz": 915, "2.4GHz": 2440, "5.8GHz": 5800 };
const BW_MHZ: Record<string, number> = { "900MHz": 12, "2.4GHz": 22, "5.8GHz": 38 };

function distKm(lat: number, lon: number) {
  return Math.sqrt((lat - BASE_LAT) ** 2 + (lon - BASE_LON) ** 2) / 0.009;
}

function threatFromConf(confidence: number, dist: number, speed: number): { level: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"; score: number } {
  const distFactor = dist < 1 ? 25 : dist < 3 ? 15 : dist < 6 ? 8 : 0;
  const speedFactor = speed > 50 ? 10 : speed > 25 ? 6 : 2;
  const score = Math.min(100, Math.round(confidence * 55 + distFactor + speedFactor));
  return {
    score,
    level: score >= 80 ? "CRITICAL" : score >= 60 ? "HIGH" : score >= 35 ? "MEDIUM" : "LOW",
  };
}



function logEntry(
  type: EventLog["type"],
  message: string,
  opts?: { source?: string; targetId?: string; metadata?: Record<string, string | number | boolean> }
): EventLog {
  return {
    id: Date.now().toString() + Math.random(),
    time: new Date().toLocaleTimeString(),
    type, message,
    source: opts?.source,
    targetId: opts?.targetId,
    metadata: opts?.metadata,
  };
}

function isDuplicate(logs: EventLog[], type: EventLog["type"], targetId?: string): boolean {
  const cutoff = Date.now() - 2000;
  return logs.some((l) => {
    const ts = parseInt(l.id.split(".")[0]);
    return l.type === type && l.targetId === targetId && ts > cutoff;
  });
}

function historyRecord(t: DroneTarget, status: HistoryRecord["status"], source = "rf"): HistoryRecord {
  return {
    id: t.id, time: new Date().toLocaleTimeString(), timestamp: new Date().toISOString(),
    frequency: t.frequency, signalType: t.classification.signalType,
    confidence: t.confidence, doa: t.doa, lat: t.lat, lon: t.lon,
    altitude: t.altitude, speed: t.speed, source, status,
  };
}

/** Convert a fusion track (from backend) to DroneTarget shape */
function fusionTrackToTarget(ft: Record<string, unknown>): DroneTarget {
  const freq = (ft.frequency as string) ?? "2.4GHz";
  const dbm = (ft.signal_dbm as number) ?? -80;
  const conf = (ft.confidence as number) ?? 0.5;
  const dist = distKm(ft.lat as number, ft.lon as number);
  const cls = classifySignal({
    freqMhz: FREQ_MHZ[freq] ?? 2440,
    bandwidthMhz: BW_MHZ[freq] ?? 22,
    powerDbm: dbm,
    doaDeltaDeg: (ft.doa_delta as number) ?? 0,
    burstPattern: (ft.burst as boolean) ?? false,
    hopCount: (ft.hop_count as number) ?? 0,
    durationSec: 10,
  });
  const stateMap: Record<string, DroneTarget["status"]> = {
    NEW: "TRACKING", TRACKED: "TRACKING", LOCKED: "LOCKED",
    JAMMED: "NEUTRALIZED", LOST: "NEUTRALIZED",
  };
  const t = threatFromConf(conf, dist, (ft.speed as number) ?? 0);
  return {
    id: (ft.track_id as string) ?? String(ft.id),
    lat: (ft.lat as number) ?? BASE_LAT,
    lon: (ft.lon as number) ?? BASE_LON,
    speed: (ft.speed as number) ?? 0,
    heading: (ft.heading as number) ?? 0,
    altitude: (ft.altitude as number) ?? 0,
    frequency: freq,
    signalDbm: dbm,
    doa: (ft.doa as number) ?? 0,
    doaDelta: (ft.doa_delta as number) ?? 0,
    confidence: conf,
    sources: (ft.sources as string[]) ?? ["rf"],
    distance: dist,
    status: stateMap[(ft.state as string) ?? "NEW"] ?? "TRACKING",
    path: ((ft.path as [number, number][]) ?? []).slice(-20),
    classification: cls,
    hopCount: (ft.hop_count as number) ?? 0,
    burstPattern: (ft.burst as boolean) ?? false,
    jammed: (ft.state as string) === "JAMMED",
    threatLevel: (ft.threat_level as DroneTarget["threatLevel"]) ?? t.level,
    threatScore: (ft.threat_score as number) ?? t.score,
  };
}

export function useAntiDroneData() {
  const [state, setState] = useState<AntiDroneState>({
    targets: [],  // Start empty - will be populated by demo generator or WebSocket
    radar: { status: "ACTIVE", range: 15, angle: 0, sweepAngle: 0, detectedCount: 0, baseLat: BASE_LAT, baseLon: BASE_LON },
    threat: { level: "LOW", score: 5 },
    jammerActive: false, jammerFreq: "2.4GHz", jammerRadiusKm: 1.5,
    logs: [],  // Start empty
    lockedTarget: null, history: [], mode: "SIMULATOR",
    liveStatus: { fusion: "offline", rf: "offline", radar: "offline", cctv: "offline" },
  });

  const wsRefs = useRef<Record<string, WebSocket | null>>({ fusion: null, rf: null, radar: null, cctv: null });
  const retryRef = useRef<Record<string, ReturnType<typeof setTimeout> | null>>({});
  const modeRef = useRef<DataMode>("SIMULATOR");
  const lastDataTimestamp = useRef<number>(Date.now());  // 🔥 Track last data received
  const dataTimeoutRef = useRef<ReturnType<typeof setInterval> | null>(null);  // 🔥 Timeout checker

  const updateLastDataTimestamp = useCallback(() => {
    lastDataTimestamp.current = Date.now();
    console.log("[DATA TIMEOUT] Last multi-radar DB data received");
  }, []);

  // Auto-connect WebSockets on mount in SIMULATOR mode
  useEffect(() => {
    // In SIMULATOR mode, only connect fusion (for threat summary)
    // Track data comes from /anti-drone/ws/multi-radar via useMultiRadar hook
    if (modeRef.current === "SIMULATOR") {
      connectWS("fusion");
    } else {
      (["fusion", "rf", "radar", "cctv"] as const).forEach((ch) => connectWS(ch));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 🔥 DATA TIMEOUT MONITOR: Clear stale data in LIVE/SIMULATOR modes ─────────
  useEffect(() => {
    console.log("[DATA TIMEOUT] Starting timeout monitor for", modeRef.current, "mode");

    // Reset timestamp when mode changes
    lastDataTimestamp.current = Date.now();

    // Check every 2 seconds if data is stale
    dataTimeoutRef.current = setInterval(() => {
      const timeSinceLastData = Date.now() - lastDataTimestamp.current;
      const TIMEOUT_MS = 10000;

      if (modeRef.current === "SIMULATOR") {
        // SIMULATOR UI is driven by the DB-backed /anti-drone/ws/multi-radar stream.
        // Do not clear the display solely because the live WebSocket path appears quiet.
        return;
      }

      if (timeSinceLastData > TIMEOUT_MS) {
        console.warn(`[DATA TIMEOUT] No data for ${(timeSinceLastData / 1000).toFixed(1)}s - CLEARING UI`);

        setState((prev) => {
          // Only clear if we have data (avoid spam clearing)
          if (prev.targets.length === 0) return prev;

          return {
            ...prev,
            targets: [],           // 🔥 CLEAR ALL TARGETS
            threat: { level: "LOW", score: 5 },
            radar: { ...prev.radar, detectedCount: 0 },
            logs: [
              logEntry("ALERT", `⚠️ NO DATA SOURCE ACTIVE - Waiting for ${modeRef.current} data...`, {
                source: "SYSTEM",
                metadata: { timeout: true, timeSinceLastData }
              }),
              ...prev.logs
            ].slice(0, 50),
          };
        });
      } else {
        // Log heartbeat every 10 seconds
        if (timeSinceLastData % 10000 < 2000) {
          console.log(`[DATA TIMEOUT] Heartbeat: ${(timeSinceLastData / 1000).toFixed(1)}s since last data`);
        }
      }
    }, 2000);

    return () => {
      if (dataTimeoutRef.current) {
        clearInterval(dataTimeoutRef.current);
        dataTimeoutRef.current = null;
      }
    };
  }, [state.mode]);  // Re-run when mode changes

  // ── Live WebSocket connections ─────────────────────────────────────────────
  const connectWS = useCallback((channel: "fusion" | "rf" | "radar" | "cctv") => {
    // In SIMULATOR mode, only fusion is needed (for threat summary).
    // RF, CCTV, and old /ws/radar are disabled — data comes from /anti-drone/ws/multi-radar
    if (modeRef.current === "SIMULATOR" && channel !== "fusion") {
      setState((p) => ({ ...p, liveStatus: { ...p.liveStatus, [channel]: "offline" } }));
      return;
    }

    const urls: Record<string, string> = {
      fusion: `${WS_BASE}/anti-drone/ws/fusion`,
      rf: `${WS_BASE}/anti-drone/ws/rf`,
      radar: `${WS_BASE}/ws/radar`,
      cctv: `${WS_BASE}/anti-drone/ws/cctv`,
    };
    const url = urls[channel];
    setState((p) => ({ ...p, liveStatus: { ...p.liveStatus, [channel]: "connecting" } }));
    const ws = new WebSocket(url);
    wsRefs.current[channel] = ws;

    ws.onopen = () => {
      setState((p) => ({ ...p, liveStatus: { ...p.liveStatus, [channel]: "live" } }));
    };

    ws.onmessage = (ev) => {
      // Accept data in LIVE or SIMULATOR mode
      if (modeRef.current !== "LIVE" && modeRef.current !== "SIMULATOR") {
        return;
      }
      try {
        const msg = JSON.parse(ev.data as string);
        handleLiveMessage(channel, msg);
      } catch { /* ignore parse errors */ }
    };

    ws.onerror = () => {
      setState((p) => ({ ...p, liveStatus: { ...p.liveStatus, [channel]: "error" } }));
    };

    ws.onclose = () => {
      setState((p) => ({ ...p, liveStatus: { ...p.liveStatus, [channel]: "offline" } }));
      // Always reconnect — simulator is always running
      retryRef.current[channel] = setTimeout(() => connectWS(channel), 3000);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleLiveMessage = useCallback((channel: string, msg: Record<string, unknown>) => {
    console.log(`[WS DATA] ${channel}:`, msg.type, `(mode: ${modeRef.current})`);

    // 🔥 UPDATE LAST DATA TIMESTAMP
    lastDataTimestamp.current = Date.now();
    console.log(`[DATA TIMEOUT] Last data received at ${new Date().toLocaleTimeString()}`);

    // 🔥 CLEAR TARGETS ON SIMULATION STOP / SYSTEM CLEAR
    if (msg.type === "TARGETS_CLEARED" || msg.type === "SIMULATION_STOPPED" || msg.event === "TARGETS_CLEARED" || msg.event === "SIMULATION_STOPPED") {
      setState((prev) => ({
        ...prev,
        targets: [],
        threat: { level: "LOW", score: 5 },
        radar: { ...prev.radar, detectedCount: 0 },
        logs: [
          logEntry("CLEAR", `Simulation stopped / targets cleared by backend`, { source: "SYSTEM" }),
          ...prev.logs
        ].slice(0, 50),
      }));
      return;
    }

    // 🔥 VALIDATE DATA STRUCTURE
    if (channel === "fusion" && msg.type === "fusion_state") {
      const tracks = (msg.tracks as Record<string, unknown>[]) ?? [];

      // Validate each track has required fields
      const validTracks = tracks.filter(t => {
        const hasId = t.track_id || t.id;
        const hasPosition = typeof t.lat === 'number' && typeof t.lon === 'number';
        if (!hasId || !hasPosition) {
          console.warn(`[DATA VALIDATION] ❌ BLOCKED: Invalid track`, t);
          return false;
        }
        return true;
      });

      if (validTracks.length !== tracks.length) {
        console.warn(`[DATA VALIDATION] Filtered ${tracks.length - validTracks.length} invalid tracks`);
      }

      const threat = msg.threat as { level: string; score: number } | undefined;

      setState((prev) => {
        const newTargets = validTracks.map(fusionTrackToTarget);
        const newLogs = [...prev.logs];
        const newHistory = [...prev.history];
        // Log new tracks and add to detection history
        newTargets.forEach((t) => {
          const isNew = !prev.targets.find((pt) => pt.id === t.id);
          if (isNew) {
            if (!isDuplicate(newLogs, "DETECTION", t.id)) {
              newLogs.unshift(logEntry("DETECTION",
                `${t.id} [${t.classification.signalType}] ${t.frequency} conf ${(t.confidence * 100).toFixed(0)}%`,
                { source: t.sources.join("+").toUpperCase(), targetId: t.id }
              ));
            }
            // 🔥 Add to Detection History for new tracks
            newHistory.unshift(historyRecord(t, "DETECTED", t.sources[0] ?? "radar"));
          }
        });

        console.log(`[DATA UPDATE] ${newTargets.length} valid targets from ${modeRef.current} mode`);

        return {
          ...prev,
          targets: newTargets,
          threat: threat ? { level: threat.level as ThreatLevel["level"], score: threat.score } : prev.threat,
          radar: { ...prev.radar, detectedCount: newTargets.length, sweepAngle: (prev.radar.sweepAngle + 4) % 360 },
          logs: newLogs.slice(0, 50),
          history: newHistory.slice(0, 10000),
        };
      });
    }

    if (channel === "rf" && msg.type === "rf_update") {
      // 🔥 VALIDATE RF DATA
      const signals = (msg.signals as Record<string, unknown>[]) ?? [];
      const validSignals = signals.filter(s => {
        const hasId = s.id;
        const hasFreq = s.frequency;
        if (!hasId || !hasFreq) {
          console.warn(`[RF VALIDATION] ❌ BLOCKED: Invalid RF signal`, s);
          return false;
        }
        return true;
      });

      setState((prev) => {
        const newLogs = [...prev.logs];
        validSignals.filter((s) => s.signal_type === "DRONE").forEach((s) => {
          const sid = s.id as string;
          if (!isDuplicate(newLogs, "DETECTION", sid)) {
            newLogs.unshift(logEntry("DETECTION",
              `RF: ${sid} ${s.frequency} ${(s.signal_type as string)} ${((s.confidence as number) * 100).toFixed(0)}%`,
              { source: "RF", targetId: sid }
            ));
          }
        });
        return { ...prev, logs: newLogs.slice(0, 50) };
      });
    }

    if (channel === "cctv" && msg.type === "cctv_update") {
      // 🔥 VALIDATE CCTV DATA
      const dets = (msg.detections as Record<string, unknown>[]) ?? [];
      const validDets = dets.filter(d => {
        const hasId = d.id;
        const hasLabel = d.label;
        if (!hasId || !hasLabel) {
          console.warn(`[CCTV VALIDATION] ❌ BLOCKED: Invalid CCTV detection`, d);
          return false;
        }
        return true;
      });

      setState((prev) => {
        const newLogs = [...prev.logs];
        validDets.filter((d) => d.label === "DRONE").forEach((d) => {
          const did = d.id as string;
          if (!isDuplicate(newLogs, "DETECTION", did)) {
            newLogs.unshift(logEntry("DETECTION",
              `CCTV: ${did} DRONE conf ${((d.confidence as number) * 100).toFixed(0)}% [${d.camera_id}]`,
              { source: "CCTV", targetId: did }
            ));
          }
        });
        return { ...prev, logs: newLogs.slice(0, 50) };
      });
    }
  }, []);

  const disconnectAll = useCallback(() => {
    Object.values(wsRefs.current).forEach((ws) => ws?.close());
    Object.values(retryRef.current).forEach((t) => t && clearTimeout(t));
    wsRefs.current = { fusion: null, rf: null, radar: null, cctv: null };
    retryRef.current = {};
  }, []);

  // ── Mode switching ─────────────────────────────────────────────────────────
  const setMode = useCallback(async (mode: DataMode) => {
    console.log(`[MODE SWITCH] ${modeRef.current} → ${mode}`);
    modeRef.current = mode;

    // 🔥 RESET DATA TIMESTAMP
    lastDataTimestamp.current = Date.now();
    console.log("[DATA TIMEOUT] Reset timestamp on mode switch");

    // 🔥 STEP 1: HARD RESET ALL STATE
    setState((prev) => ({
      ...prev,
      mode,
      targets: [],           // Clear all targets
      logs: [logEntry("ALERT", `Mode switched to ${mode}`, { source: "SYSTEM" })],
      history: [],           // Clear history
      lockedTarget: null,    // Clear lock
      threat: { level: "LOW", score: 5 },  // Reset threat
      radar: { ...prev.radar, detectedCount: 0, sweepAngle: 0 },
      jammerActive: false,   // Stop jammer
      liveStatus: { fusion: "offline", rf: "offline", radar: "offline", cctv: "offline" },
    }));

    // 🔥 STEP 2: Call backend mode API
    try {
      const { modeApi } = await import("../../api/radar");
      await modeApi.setMode(mode);
      console.log(`[MODE SWITCH] Backend mode set to ${mode}`);
    } catch (err) {
      console.error("[MODE SWITCH] Failed to set backend mode:", err);
    }

    // 🔥 STEP 3: Connect WebSockets in any mode
    // In SIMULATOR mode, only fusion WS is needed (threat summary)
    // Actual track data comes from /anti-drone/ws/multi-radar via useMultiRadar
    console.log(`[MODE SWITCH] Connecting WebSockets for ${mode} mode`);
    disconnectAll();  // Disconnect old connections first
    setTimeout(() => {
      if (mode === "SIMULATOR") {
        // Only connect fusion for threat summary; skip rf/cctv/radar
        connectWS("fusion");
        setState((p) => ({
          ...p,
          liveStatus: { ...p.liveStatus, rf: "offline", radar: "offline", cctv: "offline" },
        }));
      } else {
        (["fusion", "rf", "radar", "cctv"] as const).forEach((ch) => connectWS(ch));
      }
    }, 100);
  }, [connectWS, disconnectAll]);

  // Sync backend mode on mount (SIMULATOR → client ingestion only, no TCP bind)
  useEffect(() => {
    import("../../api/radar").then(({ modeApi }) => {
      modeApi.setMode(modeRef.current).catch((err) => {
        console.warn("[MODE] Backend sync on mount failed:", err);
      });
    });
  }, []);

  // Cleanup on unmount
  useEffect(() => () => disconnectAll(), [disconnectAll]);

  // ── Jammer ─────────────────────────────────────────────────────────────────
  const activateJammer = useCallback((freq: string) => {
    // In LIVE mode, call backend REST
    if (modeRef.current === "LIVE") {
      fetch("/anti-drone/jammer/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ frequency: freq }),
      }).catch(console.error);
    }
    setState((prev) => {
      const suppressedTargets = prev.targets.map((t) => {
        if (t.frequency !== freq && freq !== "ALL BANDS") return t;
        return { ...t, signalDbm: Math.max(-115, t.signalDbm - 20), confidence: Math.max(0.05, t.confidence - 0.3), status: "NEUTRALIZED" as const };
      });
      const neutralized = suppressedTargets.filter((t) => t.status === "NEUTRALIZED").length;
      return {
        ...prev, jammerActive: true, jammerFreq: freq, targets: suppressedTargets,
        logs: [logEntry("JAMMER", `JAMMER ACTIVATED on ${freq} — suppressing ${neutralized} target(s)`, { source: "JAMMER", metadata: { frequency: freq, affectedTargets: neutralized } }), ...prev.logs].slice(0, 50),
        history: [{ id: "JAMMER", time: new Date().toLocaleTimeString(), timestamp: new Date().toISOString(), frequency: freq, signalType: "DRONE", confidence: 1, doa: 0, lat: BASE_LAT, lon: BASE_LON, altitude: 0, speed: 0, source: "jammer", status: "JAMMED" as const }, ...prev.history].slice(0, 10000),
      };
    });
  }, []);

  const stopJammer = useCallback(() => {
    if (modeRef.current === "LIVE") {
      fetch("/anti-drone/jammer/deactivate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ frequency: state.jammerFreq }),
      }).catch(console.error);
    }
    setState((prev) => ({
      ...prev, jammerActive: false,
      targets: prev.targets.map((t) => ({ ...t, jammed: false, status: t.status === "NEUTRALIZED" ? "TRACKING" : t.status })),
      logs: [logEntry("JAMMER", "JAMMER DEACTIVATED", { source: "JAMMER" }), ...prev.logs].slice(0, 50),
    }));
  }, [state.jammerFreq]);

  const lockTarget = useCallback((id: string) => {
    if (modeRef.current === "LIVE") {
      fetch(`/anti-drone/track/${id}/lock`, { method: "POST" }).catch(console.error);
    }
    setState((prev) => ({
      ...prev, lockedTarget: id,
      targets: prev.targets.map((t) => ({ ...t, status: t.id === id ? "LOCKED" : t.status === "LOCKED" ? "TRACKING" : t.status })),
      logs: [logEntry("LOCK", `Manual lock: ${id}`, { source: "TRACKING", targetId: id }), ...prev.logs].slice(0, 50),
    }));
  }, []);

  return { state, activateJammer, stopJammer, lockTarget, setMode, updateLastDataTimestamp };
}

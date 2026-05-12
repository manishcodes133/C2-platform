/**
 * Anti-Drone data hook — Demo + Live mode
 * Live mode: connects to /ws/fusion, /ws/rf, /ws/cctv, /ws/radar
 * Demo mode: full simulation with classification, jammer, fusion logic
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { classifySignal, type ClassificationResult } from "./classifySignal";

export type DataMode = "DEMO" | "LIVE" | "SIMULATOR";

export interface DroneTarget {
  id: string;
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
  status: "TRACKING" | "LOCKED" | "NEUTRALIZED";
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
  id:         string;
  time:       string;
  timestamp:  string;
  frequency:  string;
  signalType: string;
  confidence: number;
  doa:        number;
  lat:        number;
  lon:        number;
  altitude:   number;
  speed:      number;
  source:     string;
  status:     "DETECTED" | "TRACKED" | "LOCKED" | "JAMMED" | "LOST" | "NEUTRALIZED";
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
const WS_BASE  = (typeof window !== "undefined" && window.location.hostname !== "localhost")
  ? `ws://${window.location.host}`
  : "ws://localhost:8000";

function rand(a: number, b: number) { return a + Math.random() * (b - a); }
function randInt(a: number, b: number) { return Math.floor(rand(a, b)); }

const FREQ_MHZ: Record<string, number> = { "900MHz": 915, "2.4GHz": 2440, "5.8GHz": 5800 };
const BW_MHZ:   Record<string, number> = { "900MHz": 12,  "2.4GHz": 22,   "5.8GHz": 38  };

function distKm(lat: number, lon: number) {
  return Math.sqrt((lat - BASE_LAT) ** 2 + (lon - BASE_LON) ** 2) / 0.009;
}

function threatFromConf(confidence: number, dist: number, speed: number): { level: "LOW"|"MEDIUM"|"HIGH"|"CRITICAL"; score: number } {
  const distFactor = dist < 1 ? 25 : dist < 3 ? 15 : dist < 6 ? 8 : 0;
  const speedFactor = speed > 50 ? 10 : speed > 25 ? 6 : 2;
  const score = Math.min(100, Math.round(confidence * 55 + distFactor + speedFactor));
  return {
    score,
    level: score >= 80 ? "CRITICAL" : score >= 60 ? "HIGH" : score >= 35 ? "MEDIUM" : "LOW",
  };
}

function freqMatches(targetFreq: string, jammerFreq: string): boolean {
  return jammerFreq === "ALL BANDS" || targetFreq === jammerFreq;
}

function makeDrone(id: string): DroneTarget {
  const angle = Math.random() * 2 * Math.PI;
  const dist  = rand(0.5, 8);
  const freq  = ["2.4GHz", "5.8GHz", "900MHz"][randInt(0, 3)];
  const dbm   = rand(-95, -45);
  const doa   = randInt(0, 360);
  const hop   = randInt(0, 6);
  const burst = Math.random() > 0.5;
  const lat   = BASE_LAT + dist * 0.009 * Math.sin(angle);
  const lon   = BASE_LON + dist * 0.009 * Math.cos(angle);
  const cls   = classifySignal({ freqMhz: FREQ_MHZ[freq] ?? 2440, bandwidthMhz: BW_MHZ[freq] ?? 22, powerDbm: dbm, doaDeltaDeg: rand(0, 15), burstPattern: burst, hopCount: hop, durationSec: rand(1, 30) });
  const t = threatFromConf(cls.confidence, dist, rand(20, 80));
  return {
    id, lat, lon,
    speed: rand(20, 80), heading: randInt(0, 360), altitude: randInt(30, 400),
    frequency: freq, signalDbm: dbm, doa, doaDelta: 0,
    confidence: rand(0.55, 0.99),
    sources: (["radar", "rf", "vision"] as string[]).filter(() => Math.random() > 0.3),
    distance: dist, status: "TRACKING", path: [],
    classification: cls, hopCount: hop, burstPattern: burst, jammed: false,
    threatLevel: t.level, threatScore: t.score,
  };
}

function threatFromTargets(targets: DroneTarget[]): ThreatLevel {
  const active = targets.filter((t) => t.status !== "NEUTRALIZED");
  if (!active.length) return { level: "LOW", score: 5 };
  const maxScore = Math.max(...active.map((t) => t.threatScore));
  return {
    score: maxScore,
    level: maxScore >= 80 ? "CRITICAL" : maxScore >= 60 ? "HIGH" : maxScore >= 35 ? "MEDIUM" : "LOW",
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
  const dbm  = (ft.signal_dbm as number) ?? -80;
  const conf = (ft.confidence as number) ?? 0.5;
  const dist = distKm(ft.lat as number, ft.lon as number);
  const cls  = classifySignal({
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
    id:           (ft.track_id as string) ?? String(ft.id),
    lat:          (ft.lat as number) ?? BASE_LAT,
    lon:          (ft.lon as number) ?? BASE_LON,
    speed:        (ft.speed as number) ?? 0,
    heading:      (ft.heading as number) ?? 0,
    altitude:     (ft.altitude as number) ?? 0,
    frequency:    freq,
    signalDbm:    dbm,
    doa:          (ft.doa as number) ?? 0,
    doaDelta:     (ft.doa_delta as number) ?? 0,
    confidence:   conf,
    sources:      (ft.sources as string[]) ?? ["rf"],
    distance:     dist,
    status:       stateMap[(ft.state as string) ?? "NEW"] ?? "TRACKING",
    path:         ((ft.path as [number, number][]) ?? []).slice(-20),
    classification: cls,
    hopCount:     (ft.hop_count as number) ?? 0,
    burstPattern: (ft.burst as boolean) ?? false,
    jammed:       (ft.state as string) === "JAMMED",
    threatLevel:  (ft.threat_level as DroneTarget["threatLevel"]) ?? t.level,
    threatScore:  (ft.threat_score as number) ?? t.score,
  };
}

export function useAntiDroneData() {
  const [state, setState] = useState<AntiDroneState>({
    targets: [],  // Start empty - will be populated by demo generator or WebSocket
    radar: { status: "ACTIVE", range: 15, angle: 0, sweepAngle: 0, detectedCount: 0, baseLat: BASE_LAT, baseLon: BASE_LON },
    threat: { level: "LOW", score: 5 },
    jammerActive: false, jammerFreq: "2.4GHz", jammerRadiusKm: 1.5,
    logs: [],  // Start empty
    lockedTarget: null, history: [], mode: "DEMO",
    liveStatus: { fusion: "offline", rf: "offline", radar: "offline", cctv: "offline" },
  });

  const tickRef  = useRef(0);
  const wsRefs   = useRef<Record<string, WebSocket | null>>({ fusion: null, rf: null, radar: null, cctv: null });
  const retryRef = useRef<Record<string, ReturnType<typeof setTimeout> | null>>({});
  const modeRef  = useRef<DataMode>("DEMO");
  const lastDataTimestamp = useRef<number>(Date.now());  // 🔥 Track last data received
  const dataTimeoutRef = useRef<ReturnType<typeof setInterval> | null>(null);  // 🔥 Timeout checker

  // ── Initialize demo data when in DEMO mode ─────────────────────────────────
  useEffect(() => {
    if (state.mode === "DEMO" && state.targets.length === 0) {
      console.log("[INIT] Populating initial DEMO data");
      setState((prev) => ({
        ...prev,
        targets: [makeDrone("DRONE_01"), makeDrone("DRONE_02")],
        radar: { ...prev.radar, detectedCount: 2 },
        threat: { level: "MEDIUM", score: 45 },
        logs: [
          logEntry("DETECTION", "DRONE_01 detected via radar + RF"),
          logEntry("DETECTION", "DRONE_02 detected via vision")
        ],
      }));
    }
  }, [state.mode, state.targets.length]);

  // 🔥 DATA TIMEOUT MONITOR: Clear stale data in LIVE/SIMULATOR modes ─────────
  useEffect(() => {
    // Only monitor timeout in LIVE or SIMULATOR modes
    if (modeRef.current !== "LIVE" && modeRef.current !== "SIMULATOR") {
      if (dataTimeoutRef.current) {
        clearInterval(dataTimeoutRef.current);
        dataTimeoutRef.current = null;
      }
      return;
    }

    console.log("[DATA TIMEOUT] Starting timeout monitor for", modeRef.current, "mode");
    
    // Reset timestamp when mode changes
    lastDataTimestamp.current = Date.now();

    // Check every 2 seconds if data is stale
    dataTimeoutRef.current = setInterval(() => {
      const timeSinceLastData = Date.now() - lastDataTimestamp.current;
      // In SIMULATOR mode, use a longer timeout since data comes via /ws/multi-radar
      // which updates lastDataTimestamp independently
      const TIMEOUT_MS = modeRef.current === "SIMULATOR" ? 30000 : 3000;

      if (timeSinceLastData > TIMEOUT_MS) {
        console.warn(`[DATA TIMEOUT] No data for ${(timeSinceLastData / 1000).toFixed(1)}s - CLEARING UI`);
        
        // In SIMULATOR mode, don't clear targets — data comes via /ws/multi-radar
        // which is managed by useMultiRadar independently
        if (modeRef.current === "SIMULATOR") {
          console.log("[DATA TIMEOUT] SIMULATOR mode — skipping clear (multi-radar WS active)");
          return;
        }
        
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
    const urls: Record<string, string> = {
      fusion: `${WS_BASE}/anti-drone/ws/fusion`,
      rf:     `${WS_BASE}/anti-drone/ws/rf`,
      radar:  `${WS_BASE}/ws/radar`,
      cctv:   `${WS_BASE}/anti-drone/ws/cctv`,
    };
    const url = urls[channel];
    setState((p) => ({ ...p, liveStatus: { ...p.liveStatus, [channel]: "connecting" } }));
    const ws = new WebSocket(url);
    wsRefs.current[channel] = ws;

    ws.onopen = () => {
      setState((p) => ({ ...p, liveStatus: { ...p.liveStatus, [channel]: "live" } }));
    };

    ws.onmessage = (ev) => {
      // 🔥 STRICT WEBSOCKET FILTERING: Only accept data in LIVE or SIMULATOR mode
      if (modeRef.current !== "LIVE" && modeRef.current !== "SIMULATOR") {
        console.warn(`[WS FILTER] Blocked ${channel} message in ${modeRef.current} mode`);
        return;
      }
      try {
        const msg = JSON.parse(ev.data as string);
        // 🔥 SOURCE VALIDATION: Check if message source matches current mode
        if (msg.source && msg.source !== modeRef.current.toLowerCase()) {
          console.warn(`[WS FILTER] Blocked message from source '${msg.source}' (current mode: ${modeRef.current})`);
          return;
        }
        handleLiveMessage(channel, msg);
      } catch { /* ignore parse errors */ }
    };

    ws.onerror = () => {
      setState((p) => ({ ...p, liveStatus: { ...p.liveStatus, [channel]: "error" } }));
    };

    ws.onclose = () => {
      setState((p) => ({ ...p, liveStatus: { ...p.liveStatus, [channel]: "offline" } }));
      if (modeRef.current === "LIVE") {
        retryRef.current[channel] = setTimeout(() => connectWS(channel), 3000);
      }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleLiveMessage = useCallback((channel: string, msg: Record<string, unknown>) => {
    console.log(`[WS DATA] ${channel}:`, msg.type, `(mode: ${modeRef.current})`);
    
    // 🔥 UPDATE LAST DATA TIMESTAMP
    lastDataTimestamp.current = Date.now();
    console.log(`[DATA TIMEOUT] Last data received at ${new Date().toLocaleTimeString()}`);
    
    // 🔥 CRITICAL: STRICT SOURCE VALIDATION
    const msgSource = (msg.source as string)?.toUpperCase();
    const msgMode = (msg.mode as string)?.toUpperCase();
    const currentMode = modeRef.current.toUpperCase();
    
    // Block if source doesn't match current mode
    if (msgSource && msgSource !== currentMode) {
      console.warn(`[SOURCE FILTER] ❌ BLOCKED: Message source '${msgSource}' != current mode '${currentMode}'`);
      return;
    }
    
    // Block if mode tag doesn't match
    if (msgMode && msgMode !== currentMode) {
      console.warn(`[SOURCE FILTER] ❌ BLOCKED: Message mode '${msgMode}' != current mode '${currentMode}'`);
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
        
        console.log(`[DATA UPDATE] ${newTargets.length} valid targets from ${currentMode} mode`);
        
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

  // ── Demo simulation tick ───────────────────────────────────────────────────
  useEffect(() => {
    const id = setInterval(() => {
      tickRef.current += 1;
      const tick = tickRef.current;

      setState((prev) => {
        // 🔥 STRICT MODE ISOLATION: Demo generator ONLY runs in DEMO mode
        if (prev.mode !== "DEMO") return prev;

        const newTargets = prev.targets.map((t) => {
          const rad    = (t.heading * Math.PI) / 180;
          const step   = (t.speed / 3600) * 0.8 * 0.009;
          const newLat = t.lat + step * Math.cos(rad);
          const newLon = t.lon + step * Math.sin(rad);
          const newDoa = (t.doa + rand(-3, 3) + 360) % 360;
          const doaDelta = Math.abs(newDoa - t.doa);
          const newPath: [number, number][] = [...t.path.slice(-20), [newLat, newLon]];
          const newDist = distKm(newLat, newLon);

          const isJammed = prev.jammerActive && freqMatches(t.frequency, prev.jammerFreq) && newDist < prev.jammerRadiusKm;
          const powerPenalty = isJammed ? rand(10, 30) : 0;
          const confPenalty  = isJammed ? 0.3 : 0;
          const newDbm  = Math.max(-115, Math.min(-30, t.signalDbm + rand(-2, 2) - powerPenalty));
          const newConf = Math.max(0.05, Math.min(0.99, t.confidence + rand(-0.02, 0.03) - confPenalty));
          const newHop  = t.hopCount + (Math.random() > 0.85 ? 1 : 0);
          const cls     = classifySignal({ freqMhz: FREQ_MHZ[t.frequency] ?? 2440, bandwidthMhz: BW_MHZ[t.frequency] ?? 22, powerDbm: newDbm, doaDeltaDeg: doaDelta, burstPattern: t.burstPattern, hopCount: newHop, durationSec: tick * 0.6 });
          const threat  = threatFromConf(newConf, newDist, t.speed);

          return {
            ...t, lat: newLat, lon: newLon, path: newPath, distance: newDist,
            signalDbm: newDbm, doa: newDoa, doaDelta,
            confidence: newConf, classification: cls, hopCount: newHop,
            jammed: isJammed,
            status: isJammed && newConf < 0.2 ? "NEUTRALIZED" : t.status,
            threatLevel: threat.level, threatScore: threat.score,
          };
        });

        let targets = newTargets;
        const newLogs    = [...prev.logs];
        const newHistory = [...prev.history];

        if (tick % 15 === 0 && targets.length < 4) {
          const nid = "SIG_" + String(tick).slice(-3);
          const nd  = makeDrone(nid);
          targets   = [...targets, nd];
          if (!isDuplicate(newLogs, "DETECTION", nid)) {
            newLogs.unshift(logEntry("DETECTION",
              `${nid} [${nd.classification.signalType}] ${nd.frequency} conf ${(nd.classification.confidence * 100).toFixed(0)}%`,
              { source: nd.sources.includes("rf") ? "RF" : "RADAR", targetId: nid, metadata: { frequency: nd.frequency, confidence: nd.classification.confidence } }
            ));
          }
          newHistory.unshift(historyRecord(nd, "DETECTED", nd.sources.includes("rf") ? "rf" : "radar"));
        }
        if (tick % 22 === 0 && targets.length > 1) {
          const removed = targets[targets.length - 1];
          targets = targets.slice(0, -1);
          if (!isDuplicate(newLogs, "CLEAR", removed.id)) {
            newLogs.unshift(logEntry("CLEAR", `Signal lost: ${removed.id} (${removed.frequency})`, { source: "RF", targetId: removed.id }));
          }
          newHistory.unshift(historyRecord(removed, "LOST", "rf"));
        }

        const newThreat = threatFromTargets(targets);
        if (newThreat.level !== prev.threat.level && !isDuplicate(newLogs, "THREAT")) {
          newLogs.unshift(logEntry("THREAT",
            `Threat level: ${prev.threat.level} → ${newThreat.level} (score ${newThreat.score})`,
            { source: "FUSION", metadata: { prevLevel: prev.threat.level, newLevel: newThreat.level, score: newThreat.score } }
          ));
        }

        if (prev.jammerActive) {
          targets.filter((t) => t.jammed && t.status === "NEUTRALIZED" && !prev.targets.find((pt) => pt.id === t.id && pt.status === "NEUTRALIZED"))
            .forEach((t) => {
              if (!isDuplicate(newLogs, "JAMMER", t.id)) {
                newLogs.unshift(logEntry("JAMMER", `${t.id} NEUTRALIZED on ${t.frequency}`, { source: "JAMMER", targetId: t.id }));
              }
            });
        }

        let lockedTarget = prev.lockedTarget;
        const highConf = targets.find((t) => t.classification.isThreat && t.status !== "LOCKED" && t.status !== "NEUTRALIZED");
        if (highConf && !lockedTarget) {
          targets      = targets.map((t) => t.id === highConf.id ? { ...t, status: "LOCKED" } : t);
          lockedTarget = highConf.id;
          if (!isDuplicate(newLogs, "LOCK", highConf.id)) {
            newLogs.unshift(logEntry("LOCK",
              `AUTO-LOCK: ${highConf.id} DRONE conf ${(highConf.confidence * 100).toFixed(0)}% via ${highConf.sources.join("+")}`,
              { source: "FUSION", targetId: highConf.id }
            ));
            if (highConf.sources.length >= 2) {
              newLogs.unshift(logEntry("FUSION",
                `CONFIRMED DRONE: ${highConf.id} via ${highConf.sources.join(" + ").toUpperCase()}`,
                { source: "FUSION", targetId: highConf.id }
              ));
            }
          }
          newHistory.unshift(historyRecord(highConf, "LOCKED", "fusion"));
        }

        if (lockedTarget && targets.find((t) => t.id === lockedTarget && t.status === "NEUTRALIZED")) {
          lockedTarget = null;
        }

        return {
          ...prev, targets, lockedTarget,
          radar: { ...prev.radar, sweepAngle: (prev.radar.sweepAngle + 4) % 360, detectedCount: targets.length },
          threat: newThreat,
          logs: newLogs.slice(0, 50),
          history: newHistory.slice(0, 10000),
        };
      });
    }, 600);
    return () => clearInterval(id);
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

    // 🔥 STEP 3: Connect WebSockets ONLY in LIVE or SIMULATOR mode
    if (mode === "LIVE" || mode === "SIMULATOR") {
      console.log(`[MODE SWITCH] Connecting WebSockets for ${mode} mode`);
      disconnectAll();  // Disconnect old connections first
      setTimeout(() => {
        (["fusion", "rf", "radar", "cctv"] as const).forEach((ch) => connectWS(ch));
      }, 100);
    } else {
      // DEMO mode: disconnect all WebSockets
      console.log("[MODE SWITCH] Disconnecting all WebSockets for DEMO mode");
      disconnectAll();
    }
  }, [connectWS, disconnectAll]);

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
        history: [{ id: "JAMMER", time: new Date().toLocaleTimeString(), timestamp: new Date().toISOString(), frequency: freq, signalType: "DRONE", confidence: 1, doa: 0, lat: BASE_LAT, lon: BASE_LON, altitude: 0, speed: 0, source: "jammer", status: "JAMMED" }, ...prev.history].slice(0, 10000),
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

  return { state, activateJammer, stopJammer, lockTarget, setMode };
}

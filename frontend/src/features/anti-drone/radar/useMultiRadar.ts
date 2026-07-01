/**
 * useMultiRadar — DB-backed multi-radar selection + data fusion
 *
 * Data path (mandatory):
 *   PostgreSQL → /anti-drone/ws/multi-radar (db_backed: true) → radar panels
 *
 * Does NOT use in-memory bypass or fusion WebSocket for per-radar scopes.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DroneTarget } from "../useAntiDroneData";

const WS_BASE = typeof window !== "undefined"
  ? `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" ? `${window.location.hostname}:8000` : window.location.host}`
  : "ws://localhost:8000";

export const RADAR_COLORS: Record<string, string> = {
  RADAR_1: "#00E5FF",
  RADAR_2: "#FFD700",
  RADAR_3: "#FF3B3B",
  RADAR_4: "#00FF9C",
  R1: "#00E5FF",
  R2: "#FFD700",
  R3: "#FF3B3B",
  R4: "#00FF9C",
};

export type RadarStatus = "LIVE" | "OFFLINE" | "STANDBY" | "CONNECTING";

export interface RadarNode {
  id: string;
  name: string;
  status: RadarStatus;
  color: string;
  port: number;
}

export type SelectionMode = "SINGLE" | "MULTI" | "ALL";

const DEFAULT_RADARS: RadarNode[] = [
  { id: "RADAR_1", name: "Radar Alpha", status: "STANDBY", color: RADAR_COLORS.RADAR_1, port: 9100 },
  { id: "RADAR_2", name: "Radar Bravo", status: "STANDBY", color: RADAR_COLORS.RADAR_2, port: 9101 },
  { id: "RADAR_3", name: "Radar Charlie", status: "STANDBY", color: RADAR_COLORS.RADAR_3, port: 9102 },
  { id: "RADAR_4", name: "Radar Delta", status: "STANDBY", color: RADAR_COLORS.RADAR_4, port: 9103 },
];

function inferRadarId(t: DroneTarget): string {
  const explicit = (t as DroneTarget & { radarId?: string; radar_id?: string }).radarId
    ?? (t as DroneTarget & { radar_id?: string }).radar_id;
  if (explicit && RADAR_COLORS[explicit]) return explicit;
  const id = t.id ?? "";
  if (id.startsWith("RADAR_1_") || id.startsWith("R1_")) return "RADAR_1";
  if (id.startsWith("RADAR_2_") || id.startsWith("R2_")) return "RADAR_2";
  if (id.startsWith("RADAR_3_") || id.startsWith("R3_")) return "RADAR_3";
  if (id.startsWith("RADAR_4_") || id.startsWith("R4_")) return "RADAR_4";
  return "RADAR_1";
}

function normalizeDbTrack(t: Record<string, unknown>, rid: string): DroneTarget {
  const distVal = t.distance_m ?? t.range_m ?? t.range ?? 0;
  const distM = Number(distVal);
  const speedVal = t.speed_kmh ?? t.speed ?? 0;
  const speedKmh = Number(speedVal);
  const lat = Number(t.lat ?? 0);
  const lon = Number(t.lon ?? 0);
  const altitude = Number(t.altitude ?? 0);
  const heading = Number(t.heading ?? 0);
  const rawSignalDbm = t.signal_dbm ?? t.power_dbm ?? -80;
  const signalDbm = Number(rawSignalDbm);
  const rawConfidence = t.confidence ?? 0.75;
  const confidence = Number(rawConfidence);
  const status = ((t.status as string) ?? "TRACKING") as DroneTarget["status"];
  const threatLevel = ((t.threat_level as string) ?? "LOW") as DroneTarget["threatLevel"];

  return {
    id: (t.track_id as string) ?? "UNKNOWN",
    lat: Number.isFinite(lat) ? lat : 0,
    lon: Number.isFinite(lon) ? lon : 0,
    speed: Number.isFinite(speedKmh) ? speedKmh : 0,
    heading: Number.isFinite(heading) ? heading : 0,
    altitude: Number.isFinite(altitude) ? altitude : 0,
    frequency: "2.4GHz",
    signalDbm: Number.isFinite(signalDbm) ? signalDbm : -80,
    doa: 0,
    doaDelta: 0,
    confidence: Number.isFinite(confidence) ? confidence : 0.75,
    sources: ["radar"],
    distance: Number.isFinite(distM) ? distM / 1000 : 0,
    status,
    path: [],
    classification: {
      signalType: ((t.drone_type as string) ?? "DRONE") as "DRONE" | "WIFI" | "BLUETOOTH" | "UNKNOWN",
      isThreat: threatLevel === "HIGH" || threatLevel === "CRITICAL",
      confidence: Number.isFinite(confidence) ? confidence : 0.75,
      reason: threatLevel,
    },
    hopCount: Number.isFinite(Number(t.hop_count ?? 0)) ? Number(t.hop_count ?? 0) : 0,
    burstPattern: Boolean(t.burst ?? false),
    jammed: false,
    threatLevel,
    threatScore: 0,
    radarId: (t.radar_id as string) ?? rid,
  } as DroneTarget & { radarId: string };
}

export function useMultiRadar(_liveTargets: DroneTarget[], activeMode?: string, onData?: () => void) {
  const [radars, setRadars] = useState<RadarNode[]>(DEFAULT_RADARS);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set(["RADAR_1"]));
  const [selMode, setSelMode] = useState<SelectionMode>("SINGLE");
  const [dbConnected, setDbConnected] = useState(false);
  const [multiRadarStatus, setMultiRadarStatus] = useState<"idle" | "connecting" | "connected" | "error">("idle");

  const radarDataRef = useRef<Record<string, DroneTarget[]>>({
    RADAR_1: [], RADAR_2: [], RADAR_3: [], RADAR_4: [],
  });

  const pathHistoryRef = useRef<Record<string, [number, number, number][]>>({});

  const [radarDataVersion, setRadarDataVersion] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartbeatTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const reconnectDelayRef = useRef(1000);
  const manualCloseRef = useRef(false);

  // NO FALLBACK DATA — only real simulator tracks from PostgreSQL
  // If DB is empty, show empty radar (no fake targets)

  const updateFallbackTargets = useCallback(() => {
    // NO-OP: fallback data disabled — only real simulator tracks from PostgreSQL
  }, []);

  useEffect(() => {
    const cleanupHeartbeat = () => {
      if (heartbeatTimerRef.current) {
        clearInterval(heartbeatTimerRef.current);
        heartbeatTimerRef.current = null;
      }
    };

    const cleanupReconnect = () => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    };

    const closeSocket = () => {
      manualCloseRef.current = true;
      cleanupHeartbeat();
      cleanupReconnect();
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };

    const scheduleReconnect = () => {
      cleanupReconnect();
      const delay = reconnectDelayRef.current;
      console.log(`[MULTI-RADAR] Reconnecting in ${delay}ms...`);
      reconnectTimerRef.current = setTimeout(() => {
        if (!manualCloseRef.current) {
          connectWebSocket();
        }
      }, delay);
      reconnectDelayRef.current = Math.min(delay * 1.5, 30000);
    };

    const startHeartbeat = (socket: WebSocket) => {
      cleanupHeartbeat();
      heartbeatTimerRef.current = setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) {
          try {
            socket.send(JSON.stringify({ type: "ping", ts: new Date().toISOString() }));
            console.log("[MULTI-RADAR] Ping");
          } catch (err) {
            console.warn("[MULTI-RADAR] Ping failed", err);
          }
        }
      }, 10000);
    };

    const connectWebSocket = () => {
      if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
        return;
      }

      const url = `${WS_BASE}/anti-drone/ws/multi-radar`;
      console.log("[MULTI-RADAR] Connecting to", url);
      setMultiRadarStatus("connecting");
      manualCloseRef.current = false;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        console.log("[MULTI-RADAR] Connected");
        setMultiRadarStatus("connected");
        reconnectDelayRef.current = 1000;
        setDbConnected(true);
        startHeartbeat(ws);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data as string);
          console.log("[MULTI-RADAR] Message received", msg.type, "total:", msg.total_targets ?? msg.total ?? 0);
          if (msg.type === "radar_track" && msg.track) {
            const rawTrack = msg.track as Record<string, unknown>;
            const rawTrackId = String(rawTrack.track_id ?? "UNKNOWN");
            const rawRid = rawTrackId.startsWith("RADAR_2_") ? "RADAR_2"
              : rawTrackId.startsWith("RADAR_3_") ? "RADAR_3"
              : rawTrackId.startsWith("RADAR_4_") ? "RADAR_4"
              : "RADAR_1";

            const normalizedRt = normalizeDbTrack(rawTrack, rawRid);
            const rtHistory = pathHistoryRef.current[rawTrackId] ?? [];
            const rtNow = Date.now();
            const rtLast = rtHistory[rtHistory.length - 1];
            if (!rtLast || rtLast[0] !== normalizedRt.lat || rtLast[1] !== normalizedRt.lon) {
              const rtUpdated: [number, number, number][] = [...rtHistory, [normalizedRt.lat, normalizedRt.lon, rtNow]].slice(-600);
              pathHistoryRef.current[rawTrackId] = rtUpdated;
            }
            normalizedRt.path = pathHistoryRef.current[rawTrackId] as any;
            console.log("[PATH SET]", rawTrackId, Array.isArray(normalizedRt.path), (normalizedRt.path as any)?.length);
            
            const rtList = [...(radarDataRef.current[rawRid] ?? [])];
            const rtIdx = rtList.findIndex(x => x.id === rawTrackId);
            if (rtIdx >= 0) rtList[rtIdx] = normalizedRt;
            else rtList.push(normalizedRt);
            radarDataRef.current = { ...radarDataRef.current, [rawRid]: rtList };

            setRadarDataVersion(v => v + 1);
            onData?.();
            return;
          }

          if (msg.type !== "multi_radar_update") {
            return;
          }

          if (!msg.data || typeof msg.data !== "object") {
            console.warn("[MULTI-RADAR] Invalid or missing data payload", msg);
            return;
          }

          if (msg.db_backed === false) {
            console.warn("[MULTI-RADAR] Ignoring non-DB message");
            return;
          }

          const data = msg.data as Record<string, Record<string, unknown>[]>;
          const seenIds = new Set<string>();

          const normalize = (tracks: Record<string, unknown>[], rid: string): DroneTarget[] =>
            tracks.map((t) => {
              const normalized = normalizeDbTrack(t, rid);
              seenIds.add(normalized.id);

              const history = pathHistoryRef.current[normalized.id] ?? [];
              const now = Date.now();
              const last = history[history.length - 1];
              if (!last || last[0] !== normalized.lat || last[1] !== normalized.lon) {
                const updated: [number, number, number][] = [...history, [normalized.lat, normalized.lon, now]].slice(-600);
                pathHistoryRef.current[normalized.id] = updated;
              }
              normalized.path = pathHistoryRef.current[normalized.id] as any;
              return normalized;
            });

          radarDataRef.current = {
            RADAR_1: normalize(data.RADAR_1 ?? [], "RADAR_1"),
            RADAR_2: normalize(data.RADAR_2 ?? [], "RADAR_2"),
            RADAR_3: normalize(data.RADAR_3 ?? [], "RADAR_3"),
            RADAR_4: normalize(data.RADAR_4 ?? [], "RADAR_4"),
          };

          // Track jo is update mein nahi aaya — uska path clear karo (track lost / fade out)
          Object.keys(pathHistoryRef.current).forEach((trackId) => {
            if (!seenIds.has(trackId)) {
              delete pathHistoryRef.current[trackId];
            }
          });

          setDbConnected(true);
          setRadarDataVersion((v) => v + 1);
          onData?.();

          setRadars((prev) => prev.map((r) => ({
            ...r,
            status: (data[r.id]?.length ?? 0) > 0 ? "LIVE" : "STANDBY",
          })));

          const total = msg.total_targets ?? 0;
          if (total === 0) {
            console.warn("[MULTI-RADAR] PostgreSQL returned 0 tracks — check /debug/db and simulator connection");
          }
        } catch (err) {
          console.warn("[MULTI-RADAR] WS parse error:", err);
        }
      };

      ws.onerror = (event) => {
        console.warn("[MULTI-RADAR] WebSocket error", event);
        setMultiRadarStatus("error");
      };

      ws.onclose = (event) => {
        console.log("[MULTI-RADAR] Closed", event.code, event.reason);
        setDbConnected(false);
        setMultiRadarStatus("idle");
        cleanupHeartbeat();
        wsRef.current = null;
        if (!manualCloseRef.current && (activeMode === "SIMULATOR" || activeMode === "LIVE" || !activeMode)) {
          scheduleReconnect();
        }
      };
    };

    if (activeMode === "SIMULATOR" || activeMode === "LIVE" || !activeMode) {
      manualCloseRef.current = false;
      connectWebSocket();
    } else {
      closeSocket();
      setDbConnected(false);
      setMultiRadarStatus("idle");
    }

    // No fallback interval — only real DB data
    return () => {
      manualCloseRef.current = true;
      closeSocket();
    };
  }, [activeMode, onData]);

  const toggleRadar = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (selMode === "SINGLE") {
        next.clear();
        next.add(id);
      } else {
        if (next.has(id)) next.delete(id);
        else next.add(id);
        if (next.size === 0) next.add(id);
      }
      return next;
    });
  }, [selMode]);

  const selectAll = useCallback(() => {
    setSelectedIds(new Set(DEFAULT_RADARS.map((r) => r.id)));
    setSelMode("ALL");
  }, []);

  const clearAll = useCallback(() => {
    setSelectedIds(new Set([DEFAULT_RADARS[0].id]));
    setSelMode("SINGLE");
  }, []);

  const setMode = useCallback((m: SelectionMode) => {
    setSelMode(m);
    if (m === "ALL") {
      setSelectedIds(new Set(DEFAULT_RADARS.map((r) => r.id)));
    } else if (m === "SINGLE") {
      setSelectedIds((prev) => new Set([[...prev][0] ?? DEFAULT_RADARS[0].id]));
    }
  }, []);

  const mergedTargets = useMemo(() => {
    const activeIds = selMode === "ALL"
      ? new Set(DEFAULT_RADARS.map((r) => r.id))
      : selectedIds;

    // Always use DB targets — no fallback fake data
    const dbTargets = [...activeIds].flatMap((rid) =>
      (radarDataRef.current[rid] ?? []).map((t) => ({
        ...t,
        radarId: rid,
      })),
    ) as (DroneTarget & { radarId: string })[];

    if (dbTargets.length > 0) {
      console.log(`[FRONTEND] Real radar targets received: ${dbTargets.length}`);
    }

    return dbTargets;
  }, [selectedIds, selMode, radarDataVersion]);

  return {
    radars,
    selectedIds,
    selMode,
    toggleRadar,
    selectAll,
    clearAll,
    setMode,
    mergedTargets,
    radarData: radarDataRef.current,
    dbConnected,
  };
}

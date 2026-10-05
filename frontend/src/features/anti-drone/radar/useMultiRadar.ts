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
import { getAssets } from "../../../api/assets";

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

export type RadarConnectionStatus = "CONNECTED" | "DISCONNECTED" | "RECONNECTING" | "STALE" | "ERROR";

export interface RadarNode {
  id: string;
  name: string;
  status: RadarStatus;
  connection_status?: RadarConnectionStatus;
  health_status?: string;
  color: string;
  port: number;
  ip_address?: string;
  circle_range_km?: number;
  latitude?: number;
  longitude?: number;
  range_m?: number;
  bearing_deg?: number;
  fov_deg?: number;
  last_seen_at?: string;
}

export type SelectionMode = "SINGLE" | "MULTI" | "ALL";

export interface RadarBackendEvent {
  event_id: string;
  event_type: string;
  track_id?: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  description: string;
  detail?: string;
  lat?: number;
  lon?: number;
  altitude?: number;
  speed_kmh?: number;
  drone_type?: string;
  threat_level?: string;
  distance_m?: number;
  occurred_at: string;
}

export function polarToGeo(
  radarLat: number,
  radarLon: number,
  rangeKm: number,
  azimuthDeg: number,
): { lat: number; lon: number } {
  const R = 6371.0;
  const bearingRad = (azimuthDeg * Math.PI) / 180;
  const lat1 = (radarLat * Math.PI) / 180;
  const lon1 = (radarLon * Math.PI) / 180;
  const dByR = rangeKm / R;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(dByR) +
    Math.cos(lat1) * Math.sin(dByR) * Math.cos(bearingRad),
  );
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(bearingRad) * Math.sin(dByR) * Math.cos(lat1),
      Math.cos(dByR) - Math.sin(lat1) * Math.sin(lat2),
    );

  return {
    lat: (lat2 * 180) / Math.PI,
    lon: (lon2 * 180) / Math.PI,
  };
}

export function geoToPolar(
  radarLat: number,
  radarLon: number,
  lat: number,
  lon: number,
): { distKm: number; azimuthDeg: number } {
  const dLat = (lat - radarLat) * 111.32;
  const dLon = (lon - radarLon) * 111.32 * Math.cos((radarLat * Math.PI) / 180);
  const distKm = Math.sqrt(dLat * dLat + dLon * dLon);
  const azRad = Math.atan2(dLon, dLat);
  const azDeg = ((azRad * 180) / Math.PI + 360) % 360;
  return { distKm, azimuthDeg: azDeg };
}

export function findRadarNode(
  key: string,
  port?: number,
  candidateRadars: RadarNode[] = [],
): RadarNode | undefined {
  const norm = String(key || "").trim().toLowerCase();
  return candidateRadars.find((r) => {
    if (r.id && (r.id === key || r.id.toLowerCase() === norm)) return true;
    if (r.name && r.name.toLowerCase() === norm) return true;
    if (port && r.port === port) return true;
    if (r.port && String(r.port) === key) return true;
    if (r.port && norm === `radar_${r.port}`) return true;
    if (norm.startsWith("radar_")) {
      const idx = parseInt(norm.replace("radar_", ""), 10) - 1;
      if (!isNaN(idx) && candidateRadars[idx] && candidateRadars[idx].id === r.id) return true;
    }
    return false;
  });
}

function normalizeDbTrack(
  t: Record<string, unknown>,
  rid: string,
  rname?: string,
  radarNode?: RadarNode,
): DroneTarget & { radarId: string; radarName: string } {
  const distVal = t.distance_m ?? t.range_m ?? t.range ?? 0;
  let distM = Number(distVal);
  const speedVal = t.speed_kmh ?? t.speed ?? 0;
  const speedKmh = Number(speedVal);
  let lat = Number(t.lat ?? 0);
  let lon = Number(t.lon ?? 0);
  const altitude = Number(t.altitude ?? 0);
  const heading = Number(t.heading ?? 0);
  const rawSignalDbm = t.signal_dbm ?? t.power_dbm ?? -80;
  const signalDbm = Number(rawSignalDbm);
  const rawConfidence = t.confidence ?? 0.75;
  const confidence = Number(rawConfidence);
  const status = ((t.status as string) ?? "TRACKING") as DroneTarget["status"];
  const threatLevel = ((t.threat_level as string) ?? "LOW") as DroneTarget["threatLevel"];

  let doa = Number(t.azimuth_deg ?? t.azimuth ?? t.bearing ?? heading ?? 0);

  // If radar coordinates exist, ensure polar <-> geographic consistency
  if (radarNode && Number.isFinite(radarNode.latitude) && Number.isFinite(radarNode.longitude)) {
    const rLat = radarNode.latitude!;
    const rLon = radarNode.longitude!;

    // Case 1: Target has polar coordinates but no valid absolute lat/lon
    if ((!lat || !lon || (lat === 0 && lon === 0)) && distM > 0) {
      const geo = polarToGeo(rLat, rLon, distM / 1000, doa);
      lat = geo.lat;
      lon = geo.lon;
    }
    // Case 2: Target has lat/lon but missing distance
    else if (lat !== 0 && lon !== 0 && (!distM || distM <= 0)) {
      const polar = geoToPolar(rLat, rLon, lat, lon);
      distM = polar.distKm * 1000;
      if (!doa) doa = polar.azimuthDeg;
    }
    // Case 3: Both exist - calculate accurate azimuth from radar origin
    else if (lat !== 0 && lon !== 0) {
      const polar = geoToPolar(rLat, rLon, lat, lon);
      doa = polar.azimuthDeg;
      if (!distM) distM = polar.distKm * 1000;
    }
  }

  const resolvedName = rname || radarNode?.name || rid;

  return {
    id: (t.track_id as string) ?? "UNKNOWN",
    lat: Number.isFinite(lat) ? lat : 0,
    lon: Number.isFinite(lon) ? lon : 0,
    speed: Number.isFinite(speedKmh) ? speedKmh : 0,
    heading: Number.isFinite(heading) ? heading : 0,
    altitude: Number.isFinite(altitude) ? altitude : 0,
    frequency: "2.4GHz",
    signalDbm: Number.isFinite(signalDbm) ? signalDbm : -80,
    doa: ((doa % 360) + 360) % 360,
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
    threatScore: threatLevel === "CRITICAL" ? 90 : threatLevel === "HIGH" ? 70 : threatLevel === "MEDIUM" ? 45 : 15,
    radarId: radarNode?.id || rid,
    radarName: resolvedName,
  } as DroneTarget & { radarId: string; radarName: string };
}

export function useMultiRadar(_liveTargets: DroneTarget[], activeMode?: string, onData?: () => void) {
  const [radars, setRadars] = useState<RadarNode[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selMode, setSelMode] = useState<SelectionMode>("ALL");
  const [dbConnected, setDbConnected] = useState(false);
  const [multiRadarStatus, setMultiRadarStatus] = useState<"idle" | "connecting" | "connected" | "error">("idle");

  const radarsRef = useRef<RadarNode[]>([]);
  useEffect(() => {
    radarsRef.current = radars;
  }, [radars]);

  const radarDataRef = useRef<Record<string, DroneTarget[]>>({});

  const pathHistoryRef = useRef<Record<string, [number, number, number][]>>({});

  const [radarDataVersion, setRadarDataVersion] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartbeatTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const reconnectDelayRef = useRef(1000);
  const manualCloseRef = useRef(false);

  // ── Load dynamic radar assets from DB ────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    const fetchRadarAssets = async () => {
      try {
        const res = await getAssets();
        if (cancelled) return;
        const radarAssets = res.data.filter(
          (a) => (a.type ?? "").toUpperCase() === "RADAR" && a.status !== "DELETED"
        );
        if (radarAssets.length > 0) {
          console.log(`[RADAR] RADAR_LIST_RECEIVED count=${radarAssets.length}`);
          const PALETTE = ["#00E5FF", "#FFD700", "#FF3B3B", "#00FF9C", "#B388FF", "#FF9100"];
          setRadars((prev) => {
            return radarAssets.map((asset, index) => {
              const prevNode = prev.find((p) => p.id === asset.id || p.name === asset.name);
              const color = PALETTE[index % PALETTE.length];
              RADAR_COLORS[asset.id] = color;
              RADAR_COLORS[asset.name] = color;
              const connStatus = (asset.connection_status as RadarConnectionStatus) || (asset.status === "ACTIVE" ? "DISCONNECTED" : "DISCONNECTED");
              return {
                id: asset.id,
                name: asset.name,
                status: (connStatus === "CONNECTED" ? "LIVE" : prevNode?.status ?? (asset.status === "ACTIVE" ? "STANDBY" : "OFFLINE")),
                connection_status: connStatus,
                health_status: asset.health_status ?? "OK",
                color,
                port: asset.tcp_port ?? 0,
                ip_address: asset.ip_address ?? undefined,
                circle_range_km: asset.circle_range_km ?? (asset.range_m ? asset.range_m / 1000 : 5.0),
                latitude: asset.latitude,
                longitude: asset.longitude,
                range_m: asset.circle_range_km ? asset.circle_range_km * 1000 : (asset.range_m ?? undefined),
                bearing_deg: asset.bearing_deg ?? undefined,
                fov_deg: asset.fov_deg ?? undefined,
                last_seen_at: asset.last_seen_at ?? undefined,
              };
            });
          });
          setSelectedIds((prev) => {
            if (prev.size === 0 && radarAssets.length > 0) {
              return new Set(radarAssets.map((a) => a.id));
            }
            return prev;
          });
        }
      } catch {
        // Fallback: keep existing radars if api call fails
      }
    };

    fetchRadarAssets();
    const timer = setInterval(fetchRadarAssets, 8000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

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
          } catch {
            // Heartbeat failed silently
          }
        }
      }, 10000);
    };

    const connectWebSocket = () => {
      if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
        return;
      }

      const url = `${WS_BASE}/anti-drone/ws/multi-radar`;
      setMultiRadarStatus("connecting");
      manualCloseRef.current = false;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        setMultiRadarStatus("connected");
        reconnectDelayRef.current = 1000;
        setDbConnected(true);
        startHeartbeat(ws);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data as string);

          // Connection status events
          if (msg.type === "radar_connection_status") {
            const assetId = msg.asset_id;
            const connStatus = (msg.connection_status as RadarConnectionStatus) ?? "DISCONNECTED";
            const health = msg.health_status;
            const lastSeen = msg.last_seen_at;
            const tcpPort = msg.tcp_port;
            setRadars((prev) =>
              prev.map((r) =>
                r.id === assetId || (tcpPort && r.port === tcpPort)
                  ? {
                      ...r,
                      connection_status: connStatus,
                      health_status: health ?? r.health_status,
                      last_seen_at: lastSeen ?? r.last_seen_at,
                      status: connStatus === "CONNECTED" ? "LIVE" : connStatus === "RECONNECTING" ? "CONNECTING" : "STANDBY",
                    }
                  : r
              )
            );
            return;
          }

          if (msg.type === "radar_client_connected" || msg.type === "radar_listener_started") {
            const assetId = msg.asset_id;
            const tcpPort = msg.tcp_port;
            setRadars((prev) =>
              prev.map((r) =>
                r.id === assetId || (tcpPort && r.port === tcpPort)
                  ? { ...r, status: "LIVE", connection_status: "CONNECTED" }
                  : r
              )
            );
            return;
          }

          if (msg.type === "radar_client_disconnected") {
            const assetId = msg.asset_id;
            const tcpPort = msg.tcp_port;
            setRadars((prev) =>
              prev.map((r) =>
                r.id === assetId || (tcpPort && r.port === tcpPort)
                  ? { ...r, status: "STANDBY", connection_status: "DISCONNECTED" }
                  : r
              )
            );
            return;
          }

          // Single radar track
          if (msg.type === "radar_track" && msg.track) {
            const rawTrack = msg.track as Record<string, unknown>;
            const rawTrackId = String(rawTrack.track_id ?? "UNKNOWN");
            const rawRadarId = String(rawTrack.radar_id ?? msg.asset_id ?? msg.radar_id ?? "");
            const currentRadars = radarsRef.current.length > 0 ? radarsRef.current : radars;
            const matched = currentRadars.find((r) => r.id === rawRadarId || r.name === rawRadarId || String(r.port) === String(rawTrack.port));
            const rawRid = matched ? matched.id : (rawRadarId || "RADAR_1");

            const normalizedRt = normalizeDbTrack(rawTrack, rawRid);
            const rtHistory = pathHistoryRef.current[rawTrackId] ?? [];
            const rtNow = Date.now();
            const rtLast = rtHistory[rtHistory.length - 1];
            if (!rtLast || rtLast[0] !== normalizedRt.lat || rtLast[1] !== normalizedRt.lon) {
             const rtUpdated: [number, number, number][] = [
  ...rtHistory,
  [normalizedRt.lat, normalizedRt.lon, rtNow] as [number, number, number],
].slice(-600);
              pathHistoryRef.current[rawTrackId] = rtUpdated;
            }
            normalizedRt.path = pathHistoryRef.current[rawTrackId] as any;
            
            const rtList = [...(radarDataRef.current[rawRid] ?? [])];
            const rtIdx = rtList.findIndex(x => x.id === rawTrackId);
            if (rtIdx >= 0) rtList[rtIdx] = normalizedRt;
            else rtList.push(normalizedRt);
            radarDataRef.current = { ...radarDataRef.current, [rawRid]: rtList };

            setRadarDataVersion(v => v + 1);
            onData?.();
            return;
          }

          // Dynamic radar_update event from RadarTcpListenerManager
          if (msg.type === "radar_update") {
            const targetsList = Array.isArray(msg.targets) ? msg.targets : [];
            const assetId = String(msg.asset_id ?? "");
            const assetName = String(msg.asset_name ?? "");
            const tcpPort = msg.tcp_port ? Number(msg.tcp_port) : undefined;

            const currentRadars = radarsRef.current.length > 0 ? radarsRef.current : radars;
            const matched = currentRadars.find(
              (r) => r.id === assetId || r.name === assetName || (tcpPort && r.port === tcpPort)
            );
            const targetRadarId = matched ? matched.id : assetId;

            const seenIds = new Set<string>();
            const normalizedList = targetsList.map((t: Record<string, unknown>) => {
              const norm = normalizeDbTrack(t, targetRadarId);
              seenIds.add(norm.id);
              const hist = pathHistoryRef.current[norm.id] ?? [];
              const now = Date.now();
<<<<<<< HEAD
              const last = hist[hist.length - 1];
              if (!last || last[0] !== norm.lat || last[1] !== norm.lon) {
                pathHistoryRef.current[norm.id] = [...hist, [norm.lat, norm.lon, now]].slice(-600);
=======
              const last = history[history.length - 1];
              if (!last || last[0] !== normalized.lat || last[1] !== normalized.lon) {
               const updated: [number, number, number][] = [
  ...history,
  [normalized.lat, normalized.lon, now] as [number, number, number],
].slice(-600);
                pathHistoryRef.current[normalized.id] = updated;
>>>>>>> 9ac356ab665fefd5e1164200ef67b6141c739ea6
              }
              norm.path = pathHistoryRef.current[norm.id] as any;
              return norm;
            });

            radarDataRef.current = {
              ...radarDataRef.current,
              [targetRadarId]: normalizedList,
            };

            setDbConnected(true);
            setRadarDataVersion((v) => v + 1);
            onData?.();

            setRadars((prev) =>
              prev.map((r) =>
                r.id === targetRadarId || r.name === assetName || (tcpPort && r.port === tcpPort)
                  ? { ...r, status: normalizedList.length > 0 ? "LIVE" : "STANDBY" }
                  : r
              )
            );
            return;
          }

          // Multi-radar update dictionary
          if (msg.type === "multi_radar_update") {
            if (!msg.data || typeof msg.data !== "object" || msg.db_backed === false) {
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

            const nextData: Record<string, DroneTarget[]> = { ...radarDataRef.current };
            for (const [key, tracks] of Object.entries(data)) {
              if (Array.isArray(tracks)) {
                nextData[key] = normalize(tracks, key);
              }
            }
            radarDataRef.current = nextData;

            // Clear lost tracks
            Object.keys(pathHistoryRef.current).forEach((trackId) => {
              if (!seenIds.has(trackId)) {
                delete pathHistoryRef.current[trackId];
              }
            });

            setDbConnected(true);
            setRadarDataVersion((v) => v + 1);
            onData?.();

            setRadars((prev) =>
              prev.map((r) => {
                const count = (data[r.id]?.length ?? data[r.name]?.length ?? 0);
                return { ...r, status: count > 0 ? "LIVE" : "STANDBY" };
              })
            );
          }
        } catch {
          // Message parse error handled silently
        }
      };

      ws.onerror = () => {
        setMultiRadarStatus("error");
      };

      ws.onclose = () => {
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
    setSelectedIds(new Set(radars.map((r) => r.id)));
    setSelMode("ALL");
  }, [radars]);

  const clearAll = useCallback(() => {
    setSelectedIds(new Set(radars[0] ? [radars[0].id] : []));
    setSelMode("SINGLE");
  }, [radars]);

  const setMode = useCallback((m: SelectionMode) => {
    setSelMode(m);
    if (m === "ALL") {
      setSelectedIds(new Set(radars.map((r) => r.id)));
    } else if (m === "SINGLE") {
      setSelectedIds((prev) => new Set([[...prev][0] ?? radars[0]?.id].filter(Boolean) as string[]));
    }
  }, [radars]);

  const mergedTargets = useMemo(() => {
    const activeIds = selMode === "ALL"
      ? new Set(radars.map((r) => r.id))
      : selectedIds;

    return [...activeIds].flatMap((rid) =>
      (radarDataRef.current[rid] ?? []).map((t) => ({
        ...t,
        radarId: rid,
      })),
    ) as (DroneTarget & { radarId: string })[];
  }, [selectedIds, selMode, radarDataVersion, radars]);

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
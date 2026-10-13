/**
 * useMultiRadar — DB-backed multi-radar selection + real-time data fusion
 *
 * Data path:
 *   Radar TCP / Simulator → Backend Ingestion → WebSocket (radar_target_update, radar_alert, multi_radar_update)
 *   → Centralized Target & Alert Store → Radar PPI, Tactical Map, Target List, Alerts UI
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DroneTarget } from "../useAntiDroneData";
import { getAssets } from "../../../api/assets";
import { radarApi } from "../../../api/radar";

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

export type RadarPageStatus = "initializing" | "loading" | "ready" | "degraded" | "error";

export const isUuid = (val?: unknown): boolean =>
  typeof val === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim());

export function getRadarDisplayName(name?: unknown, fallback = "Unnamed Radar"): string {
  if (typeof name !== "string") return fallback;
  const trimmed = name.trim();
  if (!trimmed || isUuid(trimmed) || trimmed === "null" || trimmed === "undefined" || trimmed === "[object Object]") {
    return fallback;
  }
  return trimmed;
}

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

export interface NormalizedAlert {
  alert_id: string;
  timestamp: string;
  severity: "INFO" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  alert_type: string;
  radar_id: string;
  radar_name: string;
  target_id: string;
  message: string;
  acknowledged: boolean;
  data?: {
    range_km?: number;
    azimuth_deg?: number;
    elevation_deg?: number;
    classification?: string;
    speed_kmh?: number;
    speed_mps?: number;
    [key: string]: unknown;
  };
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

export function formatTargetIdentity(
  rawTargetId: unknown,
  radarName: string,
  radarId: string,
  rawTrackId?: unknown,
  rawDisplayId?: unknown,
): { sourceTargetId: string; trackId: string; displayId: string } {
  if (rawTrackId && rawDisplayId) {
    const rawStr = String(rawTargetId ?? "").trim() || String(rawDisplayId).replace("TGT-", "");
    return {
      sourceTargetId: String(rawTargetId ?? rawStr),
      trackId: String(rawTrackId),
      displayId: String(rawDisplayId),
    };
  }

  const rawStr = String(rawTargetId !== undefined && rawTargetId !== null ? rawTargetId : "0").trim();
  const sourceTargetId = rawStr;

  let displayId = "";
  if (/^\d+$/.test(rawStr)) {
    displayId = `TGT-${parseInt(rawStr, 10).toString().padStart(3, "0")}`;
  } else if (/^SIM_\d+$/i.test(rawStr)) {
    displayId = `TGT-${parseInt(rawStr.slice(4), 10).toString().padStart(3, "0")}`;
  } else if (/^TGT_\d+$/i.test(rawStr)) {
    displayId = `TGT-${parseInt(rawStr.slice(4), 10).toString().padStart(3, "0")}`;
  } else if (/^TGT-\d+$/i.test(rawStr)) {
    displayId = `TGT-${parseInt(rawStr.slice(4), 10).toString().padStart(3, "0")}`;
  } else if (/^TGT-/i.test(rawStr)) {
    displayId = rawStr.toUpperCase();
  } else {
    displayId = `TGT-${rawStr}`;
  }

  const cleanRadar = ((radarName && !isUuid(radarName) ? radarName : "") || (radarId && !isUuid(radarId) ? radarId : "") || "RADAR").replace(/[\s-]+/g, "_");
  let numSuffix = rawStr;
  if (/^\d+$/.test(rawStr)) {
    numSuffix = parseInt(rawStr, 10).toString().padStart(4, "0");
  } else if (/^SIM_\d+$/i.test(rawStr)) {
    numSuffix = parseInt(rawStr.slice(4), 10).toString().padStart(4, "0");
  } else if (/^TGT_\d+$/i.test(rawStr)) {
    numSuffix = parseInt(rawStr.slice(4), 10).toString().padStart(4, "0");
  } else if (/^TGT-\d+$/i.test(rawStr)) {
    numSuffix = parseInt(rawStr.slice(4), 10).toString().padStart(4, "0");
  }

  const trackId = `${cleanRadar}_TRK_${numSuffix}`.replace(/[\s-]+/g, "_");
  return { sourceTargetId, trackId, displayId };
}

function normalizeDbTrack(
  t: Record<string, unknown>,
  rid: string,
  rname?: string,
  radarNode?: RadarNode,
): DroneTarget & {
  radarId: string;
  radarName: string;
  raw_id: string;
  elevation_deg: number;
  speed_mps: number;
  trackId: string;
  displayId: string;
  sourceTargetId: string;
  raw_distance_km?: number;
  seq?: number;
} {
  const distVal = t.distance_m ?? t.range_m ?? (t.range_km ? Number(t.range_km) * 1000 : undefined) ?? t.range ?? 0;
  let distM = Number(distVal);
  const speedVal = t.speed_kmh ?? (t.speed_mps ? Number(t.speed_mps) * 3.6 : undefined) ?? t.speed ?? 0;
  const speedKmh = Number(speedVal);
  const speedMps = Number(t.speed_mps ?? (speedKmh / 3.6));
  let lat = Number(t.lat ?? 0);
  let lon = Number(t.lon ?? 0);
  const altitude = Number(t.altitude ?? t.altitude_m ?? 0);
  const heading = Number(t.heading_deg ?? t.heading ?? 0);
  const elevationDeg = Number(t.elevation_deg ?? t.elevation ?? 0);
  const rawSignalDbm = t.signal_strength ?? t.signal_dbm ?? t.power_dbm ?? -75;
  const signalDbm = Number(rawSignalDbm);
  const rawConfidence = t.confidence ?? 0.85;
  const confidence = Number(rawConfidence);

  const maxRangeKm = Number(radarNode?.circle_range_km ?? t.circle_range_km ?? t.max_detection_range_km ?? 50.0);
  const distKm = Number.isFinite(distM) ? distM / 1000.0 : 0;
  const isOutOfRange = Boolean(
    t.out_of_range === true ||
    t.status === "OUT_OF_RANGE" ||
    (maxRangeKm > 0 && distKm > maxRangeKm * 1.001)
  );

  let statusStr = String(t.status ?? "TRACKING").toUpperCase();
  if (isOutOfRange) {
    statusStr = "OUT_OF_RANGE";
  } else if (statusStr === "TRACKED") {
    statusStr = "TRACKING";
  } else if (!["TRACKING", "LOCKED", "NEUTRALIZED", "DETECTED", "STALE", "LOST", "OUT_OF_RANGE"].includes(statusStr)) {
    statusStr = "TRACKING";
  }
  const status = statusStr as DroneTarget["status"];
  const threatLevel = ((t.threat_level as string) ?? "LOW") as DroneTarget["threatLevel"];

  let doa = Number(t.azimuth_deg ?? t.azimuth ?? t.bearing ?? t.doa ?? heading ?? 0);

  // If radar coordinates exist, ensure polar <-> geographic consistency
  if (radarNode && Number.isFinite(radarNode.latitude) && Number.isFinite(radarNode.longitude)) {
    const rLat = radarNode.latitude!;
    const rLon = radarNode.longitude!;

    const dLat = (lat - rLat) * 111.32;
    const dLon = (lon - rLon) * 111.32 * Math.cos((rLat * Math.PI) / 180);
    const currDistKm = Math.sqrt(dLat * dLat + dLon * dLon);

    if ((!lat || !lon || (lat === 0 && lon === 0) || currDistKm > Math.max(maxRangeKm * 2, 20)) && distM > 0) {
      const geo = polarToGeo(rLat, rLon, distM / 1000, doa);
      lat = geo.lat;
      lon = geo.lon;
    } else if (lat !== 0 && lon !== 0 && (!distM || distM <= 0)) {
      const polar = geoToPolar(rLat, rLon, lat, lon);
      distM = polar.distKm * 1000;
      if (!doa) doa = polar.azimuthDeg;
    } else if (lat !== 0 && lon !== 0) {
      const polar = geoToPolar(rLat, rLon, lat, lon);
      doa = polar.azimuthDeg;
      if (!distM) distM = polar.distKm * 1000;
    }
  }

  const resolvedName = getRadarDisplayName(rname || radarNode?.name);
  const rawTid = t.source_target_id ?? t.raw_track_id ?? t.target_id ?? t.id ?? t.track_id ?? "0";
  const { sourceTargetId, trackId, displayId } = formatTargetIdentity(
    rawTid,
    resolvedName,
    radarNode?.id || rid,
    t.track_id,
    t.display_id,
  );

  const rawCls = String(t.classification ?? t.drone_type ?? "UNKNOWN").toUpperCase();
  let signalType: "DRONE" | "WIFI" | "BLUETOOTH" | "UNKNOWN" = "UNKNOWN";
  if (rawCls.includes("DRONE") || rawCls.includes("DJI") || rawCls.includes("QUAD") || rawCls.includes("UAV") || rawCls.includes("OCTO")) {
    signalType = "DRONE";
  } else if (rawCls.includes("WIFI")) {
    signalType = "WIFI";
  } else if (rawCls.includes("BLUETOOTH")) {
    signalType = "BLUETOOTH";
  }

  return {
    id: trackId,
    trackId: trackId,
    displayId: displayId,
    sourceTargetId: sourceTargetId,
    raw_id: displayId,
    lat: Number.isFinite(lat) ? lat : 0,
    lon: Number.isFinite(lon) ? lon : 0,
    speed: Number.isFinite(speedKmh) ? speedKmh : 0,
    speed_mps: Number.isFinite(speedMps) ? speedMps : 0,
    heading: Number.isFinite(heading) ? heading : 0,
    altitude: Number.isFinite(altitude) ? altitude : 0,
    elevation_deg: Number.isFinite(elevationDeg) ? elevationDeg : 0,
    frequency: "2.4GHz",
    signalDbm: Number.isFinite(signalDbm) ? signalDbm : -75,
    doa: ((doa % 360) + 360) % 360,
    doaDelta: 0,
    confidence: Number.isFinite(confidence) ? confidence : 0.85,
    sources: ["radar"],
    distance: distKm,
    status,
    path: [],
    classification: {
      signalType,
      isThreat: threatLevel === "HIGH" || threatLevel === "CRITICAL" || signalType === "DRONE",
      confidence: Number.isFinite(confidence) ? confidence : 0.85,
      reason: threatLevel,
    },
    hopCount: Number.isFinite(Number(t.hop_count ?? 0)) ? Number(t.hop_count ?? 0) : 0,
    burstPattern: Boolean(t.burst ?? false),
    jammed: false,
    threatLevel,
    threatScore: threatLevel === "CRITICAL" ? 90 : threatLevel === "HIGH" ? 70 : threatLevel === "MEDIUM" ? 45 : 15,
    radarId: radarNode?.id || rid,
    radarName: resolvedName,
    maxDetectionRangeKm: maxRangeKm,
    circle_range_km: maxRangeKm,
    out_of_range: isOutOfRange,
    raw_distance_km: distKm,
    seq: typeof t.seq === "number" ? t.seq : undefined,
    first_seen: typeof t.first_seen === "string" ? t.first_seen : undefined,
    last_seen: typeof t.last_seen === "string" ? t.last_seen : undefined,
  };
}

export function useMultiRadar(_liveTargets: DroneTarget[], activeMode?: string, onData?: () => void) {
  const [radars, setRadars] = useState<RadarNode[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selMode, setSelMode] = useState<SelectionMode>("ALL");
  const [dbConnected, setDbConnected] = useState(false);
  const [multiRadarStatus, setMultiRadarStatus] = useState<"idle" | "connecting" | "connected" | "error" | "disconnected">("idle");
  const [pageStatus, setPageStatus] = useState<RadarPageStatus>("initializing");
  const [alerts, setAlerts] = useState<NormalizedAlert[]>([]);

  const radarsRef = useRef<RadarNode[]>([]);
  useEffect(() => {
    radarsRef.current = radars;
  }, [radars]);

  const radarDataRef = useRef<Record<string, DroneTarget[]>>({});
  const alertsByIdRef = useRef<Record<string, NormalizedAlert>>({});
  const pathHistoryRef = useRef<Record<string, [number, number, number][]>>({});

  const [radarDataVersion, setRadarDataVersion] = useState(0);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartbeatTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const reconnectDelayRef = useRef(1000);
  const manualCloseRef = useRef(false);

  // ── 1. Initial REST Snapshot & Periodic Sync ──────────────────────────────
  const loadSnapshot = useCallback(async () => {
    console.log("[RADAR_PAGE] loading radar snapshot");
    try {
      const snapshot = await radarApi.getOverview();
      if (snapshot && snapshot.success) {
        const PALETTE = ["#00E5FF", "#FFD700", "#FF3B3B", "#00FF9C", "#B388FF", "#FF9100"];
        const nodes: RadarNode[] = (snapshot.radars || []).map((asset, index) => {
          const color = PALETTE[index % PALETTE.length];
          const safeName = getRadarDisplayName(asset.name);
          RADAR_COLORS[asset.id] = color;
          RADAR_COLORS[safeName] = color;
          const connStatus = (asset.connection_status as RadarConnectionStatus) || (asset.status === "ACTIVE" ? "DISCONNECTED" : "DISCONNECTED");
          return {
            id: asset.id,
            name: safeName,
            status: connStatus === "CONNECTED" ? "LIVE" : (asset.status === "ACTIVE" ? "STANDBY" : "OFFLINE"),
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

        setRadars(nodes);
        setSelectedIds((prev) => (prev.size === 0 && nodes.length > 0 ? new Set(nodes.map((a) => a.id)) : prev));
        console.log(`[RADAR_PAGE] radar snapshot received count=${nodes.length}`);

        // Populate initial target state from snapshot
        let totalTgts = 0;
        const nextData: Record<string, DroneTarget[]> = {};
        
        // Initialize all known radars with empty target lists
        nodes.forEach((r) => {
          nextData[r.id] = [];
          nextData[r.name] = [];
        });

        if (snapshot.targets && typeof snapshot.targets === "object") {
          for (const [key, tracks] of Object.entries(snapshot.targets)) {
            if (Array.isArray(tracks) && tracks.length > 0) {
              const matched = nodes.find((r) => r.id === key || r.name === key);
              const rId = matched ? matched.id : key;
              const rName = matched ? matched.name : key;

              const normalizedTracks = tracks.map((t) => {
                const normalized = normalizeDbTrack(t, rId, rName, matched);
                const history = pathHistoryRef.current[normalized.id] ?? [];
                const now = Date.now();
                const last = history[history.length - 1];
                if (!last || last[0] !== normalized.lat || last[1] !== normalized.lon) {
                  pathHistoryRef.current[normalized.id] = ([...history, [normalized.lat, normalized.lon, now]] as [number, number, number][]).slice(-600) as [number, number, number][];
                }
                normalized.path = pathHistoryRef.current[normalized.id] as any;
                return normalized;
              });

              nextData[key] = normalizedTracks;
              nextData[rId] = normalizedTracks;
              if (rName) nextData[rName] = normalizedTracks;
              totalTgts += normalizedTracks.length;
            }
          }
        }
        radarDataRef.current = nextData;
        console.log(`[RADAR_PAGE] target snapshot received count=${totalTgts}`);

        // If no targets exist in snapshot, clean up path history
        if (totalTgts === 0) {
          pathHistoryRef.current = {};
        }

        // Populate initial alerts state from snapshot
        alertsByIdRef.current = {};
        if (Array.isArray(snapshot.alerts) && snapshot.alerts.length > 0) {
          for (const ev of snapshot.alerts) {
            const evId = String(ev.event_id ?? ev.alert_id ?? `ALT-${Date.now()}`);
            if (!alertsByIdRef.current[evId]) {
              const matched = nodes.find((r) => r.id === ev.radar_id || r.name === ev.radar_id);
              alertsByIdRef.current[evId] = {
                alert_id: evId,
                timestamp: String(ev.occurred_at ?? ev.timestamp ?? new Date().toISOString()),
                severity: (ev.severity as NormalizedAlert["severity"]) ?? "MEDIUM",
                alert_type: String(ev.event_type ?? ev.alert_type ?? "ALERT"),
                radar_id: matched ? matched.id : String(ev.radar_id ?? ""),
                radar_name: matched ? matched.name : String(ev.radar_id ?? "Radar"),
                target_id: String(ev.track_id ?? ev.target_id ?? ""),
                message: String(ev.description ?? ev.message ?? ev.detail ?? "Alert"),
                acknowledged: false,
                data: {
                  range_km: ev.distance_m ? Number((ev.distance_m / 1000).toFixed(2)) : undefined,
                  classification: ev.drone_type,
                  speed_kmh: ev.speed_kmh,
                },
              };
            }
          }
          setAlerts(Object.values(alertsByIdRef.current).sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()));
          console.log(`[RADAR_PAGE] alert snapshot received count=${snapshot.alerts.length}`);
        } else {
          setAlerts([]);
        }

        setDbConnected(true);
        setPageStatus("ready");
        setRadarDataVersion((v) => v + 1);
        return;
      }
    } catch (err) {
      console.warn("[RADAR_PAGE] Overview snapshot failed, trying assets API:", err);
    }

    // Fallback: load assets directly if snapshot endpoint failed
    try {
      const res = await getAssets();
      const radarAssets = res.data.filter(
        (a) => (a.type ?? "").toUpperCase() === "RADAR" && a.status !== "DELETED"
      );
      if (radarAssets.length > 0) {
        const PALETTE = ["#00E5FF", "#FFD700", "#FF3B3B", "#00FF9C", "#B388FF", "#FF9100"];
        const nodes: RadarNode[] = radarAssets.map((asset, index) => {
          const color = PALETTE[index % PALETTE.length];
          const safeName = getRadarDisplayName(asset.name);
          RADAR_COLORS[asset.id] = color;
          RADAR_COLORS[safeName] = color;
          const connStatus = (asset.connection_status as RadarConnectionStatus) || (asset.status === "ACTIVE" ? "DISCONNECTED" : "DISCONNECTED");
          return {
            id: asset.id,
            name: safeName,
            status: (connStatus === "CONNECTED" ? "LIVE" : (asset.status === "ACTIVE" ? "STANDBY" : "OFFLINE")) as RadarStatus,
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
        setRadars(nodes);
        setSelectedIds((prev) => (prev.size === 0 ? new Set(nodes.map((a) => a.id)) : prev));
        setPageStatus("ready");
      } else {
        setPageStatus("ready");
      }
    } catch {
      setPageStatus("degraded");
    }
  }, []);

  useEffect(() => {
    loadSnapshot();
    const interval = setInterval(loadSnapshot, 10000);
    return () => clearInterval(interval);
  }, [loadSnapshot]);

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

          // ── Authoritative Simulation Stopped / Targets Cleared Event ──────
          if (
            msg.type === "TARGETS_CLEARED" ||
            msg.event === "TARGETS_CLEARED" ||
            msg.event === "SIMULATION_STOPPED" ||
            (msg.type === "simulation_status" && (msg.running === false || msg.clear_targets === true))
          ) {
            console.log("[WS EVENT] Authoritative Targets Cleared:", msg);
            radarDataRef.current = {};
            pathHistoryRef.current = {};
            alertsByIdRef.current = {};
            setAlerts([]);
            setRadars((prev) => prev.map((r) => ({ ...r, status: "STANDBY" })));
            setRadarDataVersion((v) => v + 1);
            onData?.();
            return;
          }

          // Connection status events
          if (msg.type === "radar_connection_status" || msg.event === "radar_connection_status") {
            const assetId = msg.asset_id;
            const connStatus = (msg.connection_status as RadarConnectionStatus) ?? "DISCONNECTED";
            const health = msg.health_status;
            const lastSeen = msg.last_seen_at;
            const tcpPort = msg.tcp_port;
            
            // If radar is disconnected, immediately wipe its targets
            if (connStatus === "DISCONNECTED") {
              const nextData = { ...radarDataRef.current };
              delete nextData[assetId];
              if (msg.asset_name) delete nextData[msg.asset_name];
              if (tcpPort) delete nextData[String(tcpPort)];
              radarDataRef.current = nextData;
              setRadarDataVersion((v) => v + 1);
            }

            const safeNewName = msg.asset_name && !isUuid(msg.asset_name) ? String(msg.asset_name).trim() : undefined;
            setRadars((prev) =>
              prev.map((r) =>
                r.id === assetId || (tcpPort && r.port === tcpPort)
                  ? {
                      ...r,
                      name: safeNewName ?? r.name,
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
            
            // Immediately clear disconnected radar targets
            const nextData = { ...radarDataRef.current };
            delete nextData[assetId];
            if (msg.asset_name) delete nextData[msg.asset_name];
            if (tcpPort) delete nextData[String(tcpPort)];
            radarDataRef.current = nextData;
            setRadarDataVersion((v) => v + 1);

            setRadars((prev) =>
              prev.map((r) =>
                r.id === assetId || (tcpPort && r.port === tcpPort)
                  ? { ...r, status: "STANDBY", connection_status: "DISCONNECTED" }
                  : r
              )
            );
            return;
          }

          // Authoritative radar_target_update event
          if (msg.type === "radar_target_update" || msg.event === "radar_target_update" || (msg.type === "radar_track" && msg.track)) {
            const rawRadarId = String(msg.radar_id ?? msg.asset_id ?? "");
            const rawRadarName = String(msg.radar_name ?? msg.asset_name ?? "");
            const currentRadars = radarsRef.current.length > 0 ? radarsRef.current : radars;
            const matched = currentRadars.find(
              (r) => r.id === rawRadarId || r.name === rawRadarName || r.name === rawRadarId || r.id === rawRadarName
            );
            const targetRadarId = matched ? matched.id : (rawRadarId || "RADAR_1");
            const targetRadarName = matched ? matched.name : (rawRadarName || targetRadarId);

            const tObj = (msg.target ?? msg.track ?? msg) as Record<string, unknown>;
            const normalized = normalizeDbTrack(tObj, targetRadarId, targetRadarName, matched);
            const tid = normalized.id;

            console.log(`[WS TARGET] ${tid} | ${targetRadarName} | ${normalized.classification.signalType} | ${normalized.distance.toFixed(2)}km | ${normalized.doa.toFixed(1)}°`);

            const hist = pathHistoryRef.current[tid] ?? [];
            const now = Date.now();
            const last = hist[hist.length - 1];
            if (!last || last[0] !== normalized.lat || last[1] !== normalized.lon) {
              pathHistoryRef.current[tid] = ([...hist, [normalized.lat, normalized.lon, now]] as [number, number, number][]).slice(-600) as [number, number, number][];
            }
            normalized.path = pathHistoryRef.current[tid] as any;

            const updateList = (existingList: DroneTarget[] = []) => {
              const copy = [...existingList];
              const idx = copy.findIndex((x) => x.id === tid || (x as any).trackId === tid);
              if (idx >= 0) {
                const existing = copy[idx];
                if (normalized.seq !== undefined && existing.seq !== undefined && normalized.seq < existing.seq) {
                  return copy;
                }
                copy[idx] = normalized;
              } else {
                copy.push(normalized);
              }
              return copy;
            };

            const nextData = { ...radarDataRef.current };
            nextData[targetRadarId] = updateList(nextData[targetRadarId]);
            if (targetRadarName && targetRadarName !== targetRadarId) {
              nextData[targetRadarName] = updateList(nextData[targetRadarName]);
            }
            radarDataRef.current = nextData;

            setDbConnected(true);
            setRadarDataVersion((v) => v + 1);
            onData?.();
            return;
          }

          // Authoritative radar_alert event
          if (msg.type === "radar_alert" || msg.event === "radar_alert") {
            const alertId = String(msg.alert_id ?? msg.id ?? `ALT-${Date.now()}`);
            const rawRadarId = String(msg.radar_id ?? msg.asset_id ?? "");
            const rawRadarName = String(msg.radar_name ?? msg.asset_name ?? "");
            const currentRadars = radarsRef.current.length > 0 ? radarsRef.current : radars;
            const matched = currentRadars.find(
              (r) => r.id === rawRadarId || r.name === rawRadarName || r.name === rawRadarId || r.id === rawRadarName
            );
            const targetRadarName = matched ? matched.name : (rawRadarName || "Radar");

            const alertObj: NormalizedAlert = {
              alert_id: alertId,
              timestamp: String(msg.timestamp ?? new Date().toISOString()),
              severity: (msg.severity as NormalizedAlert["severity"]) ?? "HIGH",
              alert_type: String(msg.alert_type ?? msg.type ?? "ALERT"),
              radar_id: matched ? matched.id : rawRadarId,
              radar_name: targetRadarName,
              target_id: String(msg.target_id ?? ""),
              message: String(msg.message ?? msg.description ?? "Radar Alert"),
              acknowledged: Boolean(msg.acknowledged ?? false),
              data: (msg.data as NormalizedAlert["data"]) ?? {},
            };

            console.log(`[WS ALERT] ${alertObj.alert_id} | ${alertObj.severity} | ${alertObj.message}`);

            alertsByIdRef.current = {
              ...alertsByIdRef.current,
              [alertId]: {
                ...(alertsByIdRef.current[alertId] ?? {}),
                ...alertObj,
              },
            };
            setAlerts(Object.values(alertsByIdRef.current).sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()));
            return;
          }

          // Dynamic radar_update event from RadarTcpListenerManager
          if (msg.type === "radar_update") {
            const targetsList = Array.isArray(msg.targets) ? msg.targets : [];
            const assetId = String(msg.asset_id ?? msg.radar_id ?? "");
            const assetName = String(msg.asset_name ?? msg.radar_name ?? "");
            const tcpPort = msg.tcp_port ? Number(msg.tcp_port) : undefined;

            const currentRadars = radarsRef.current.length > 0 ? radarsRef.current : radars;
            const matched = currentRadars.find(
              (r) => r.id === assetId || r.name === assetName || (tcpPort && r.port === tcpPort)
            );
            const targetRadarId = matched ? matched.id : assetId;
            const targetRadarName = matched ? matched.name : assetName;

            const seenIds = new Set<string>();
            const normalizedList = targetsList.map((t: Record<string, unknown>) => {
              const norm = normalizeDbTrack(t, targetRadarId, targetRadarName, matched);
              seenIds.add(norm.id);
              const hist = pathHistoryRef.current[norm.id] ?? [];
              const now = Date.now();
              const last = hist[hist.length - 1];
              if (!last || last[0] !== norm.lat || last[1] !== norm.lon) {
                pathHistoryRef.current[norm.id] = ([...hist, [norm.lat, norm.lon, now]] as [number, number, number][]).slice(-600) as [number, number, number][];
              }
              norm.path = pathHistoryRef.current[norm.id] as any;
              return norm;
            });

            radarDataRef.current = {
              ...radarDataRef.current,
              [targetRadarId]: normalizedList,
              ...(targetRadarName ? { [targetRadarName]: normalizedList } : {}),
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
            const currentRadars = radarsRef.current.length > 0 ? radarsRef.current : radars;

            const nextData: Record<string, DroneTarget[]> = {};
            // Initialize each known radar with empty array
            currentRadars.forEach((r) => {
              nextData[r.id] = [];
              nextData[r.name] = [];
            });

            for (const [key, tracks] of Object.entries(data)) {
              if (Array.isArray(tracks)) {
                const matched = currentRadars.find((r) => r.id === key || r.name === key);
                const rId = matched ? matched.id : key;
                const rName = matched ? matched.name : key;

                const normalizedTracks = tracks.map((t) => {
                  const normalized = normalizeDbTrack(t, rId, rName, matched);
                  seenIds.add(normalized.id);

                  const history = pathHistoryRef.current[normalized.id] ?? [];
                  const now = Date.now();
                  const last = history[history.length - 1];
                  if (!last || last[0] !== normalized.lat || last[1] !== normalized.lon) {
                    const updated: [number, number, number][] = ([...history, [normalized.lat, normalized.lon, now]] as [number, number, number][]).slice(-600) as [number, number, number][];
                    pathHistoryRef.current[normalized.id] = updated;
                  }
                  normalized.path = pathHistoryRef.current[normalized.id] as any;
                  return normalized;
                });

                nextData[key] = normalizedTracks;
                nextData[rId] = normalizedTracks;
                if (rName) nextData[rName] = normalizedTracks;
              }
            }
            radarDataRef.current = nextData;

            // Ingest recent alerts/events
            if (Array.isArray(msg.events) && msg.events.length > 0) {
              for (const ev of msg.events) {
                const evId = String(ev.event_id ?? ev.alert_id ?? `ALT-${Date.now()}`);
                if (!alertsByIdRef.current[evId]) {
                  const matched = currentRadars.find((r) => r.id === ev.radar_id || r.name === ev.radar_id);
                  alertsByIdRef.current[evId] = {
                    alert_id: evId,
                    timestamp: String(ev.occurred_at ?? ev.timestamp ?? new Date().toISOString()),
                    severity: (ev.severity as NormalizedAlert["severity"]) ?? "MEDIUM",
                    alert_type: String(ev.event_type ?? ev.alert_type ?? "ALERT"),
                    radar_id: matched ? matched.id : String(ev.radar_id ?? ""),
                    radar_name: matched ? matched.name : String(ev.radar_id ?? "Radar"),
                    target_id: String(ev.track_id ?? ev.target_id ?? ""),
                    message: String(ev.description ?? ev.message ?? ev.detail ?? "Alert"),
                    acknowledged: false,
                    data: {
                      range_km: ev.distance_m ? Number((ev.distance_m / 1000).toFixed(2)) : undefined,
                      classification: ev.drone_type,
                      speed_kmh: ev.speed_kmh,
                    },
                  };
                }
              }
              setAlerts(Object.values(alertsByIdRef.current).sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()));
            }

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
            return;
          }

          // Unrecognized event logging in development
          if ((import.meta as any).env?.DEV) {
            console.log(`[WS] Unknown event type:`, msg.type || msg.event);
          }
        } catch (err) {
          console.warn("[WS] Message parse error:", err);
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

  const acknowledgeAlert = useCallback((alertId: string) => {
    if (alertsByIdRef.current[alertId]) {
      alertsByIdRef.current = {
        ...alertsByIdRef.current,
        [alertId]: {
          ...alertsByIdRef.current[alertId],
          acknowledged: true,
        },
      };
      setAlerts(Object.values(alertsByIdRef.current).sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()));
    }
  }, []);

  const clearAlerts = useCallback(() => {
    alertsByIdRef.current = {};
    setAlerts([]);
  }, []);

  const mergedTargets = useMemo(() => {
    const currentRadars = radarsRef.current.length > 0 ? radarsRef.current : radars;
    const activeRadars = selMode === "ALL"
      ? currentRadars
      : currentRadars.filter((r) => selectedIds.has(r.id) || selectedIds.has(r.name));

    const seenTrackKeys = new Set<string>();
    const merged: (DroneTarget & {
      radarId: string;
      radarName: string;
      raw_id: string;
      elevation_deg: number;
      speed_mps: number;
      trackId: string;
      displayId: string;
      sourceTargetId: string;
    })[] = [];

    for (const radar of activeRadars) {
      const tracks = radarDataRef.current[radar.id]
        ?? radarDataRef.current[radar.name]
        ?? (radar.port ? radarDataRef.current[String(radar.port)] : undefined)
        ?? [];

      for (const t of tracks) {
        const trackKey = (t as any).trackId || t.id;
        if (!seenTrackKeys.has(trackKey)) {
          seenTrackKeys.add(trackKey);
          merged.push({
            ...t,
            id: trackKey,
            trackId: trackKey,
            displayId: (t as any).displayId || (t as any).raw_id || trackKey,
            sourceTargetId: (t as any).sourceTargetId || (t as any).raw_id || trackKey,
            raw_id: (t as any).displayId || (t as any).raw_id || trackKey,
            radarId: radar.id,
            radarName: getRadarDisplayName(radar.name || (t as any).radarName),
            elevation_deg: (t as any).elevation_deg ?? 0,
            speed_mps: (t as any).speed_mps ?? (t.speed / 3.6),
          });
        }
      }
    }

    const STATUS_PRIORITY: Record<string, number> = {
      TRACKING: 1,
      LOCKED: 1,
      DETECTED: 2,
      STALE: 3,
      LOST: 4,
      OUT_OF_RANGE: 5,
    };

    return merged.sort((a, b) => {
      const pa = STATUS_PRIORITY[a.status] ?? 99;
      const pb = STATUS_PRIORITY[b.status] ?? 99;
      if (pa !== pb) return pa - pb;
      if (Math.abs(a.distance - b.distance) > 0.05) return a.distance - b.distance;
      return (a.displayId || a.id).localeCompare(b.displayId || b.id);
    });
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
    alerts,
    alertsById: alertsByIdRef.current,
    acknowledgeAlert,
    clearAlerts,
    dbConnected,
    pageStatus,
    multiRadarStatus,
    refetchSnapshot: loadSnapshot,
  };
}
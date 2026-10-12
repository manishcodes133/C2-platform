import { getWsBaseUrl } from "../../../api/endpoints";
/**
 * useRadarWebSocket
 * Connects to /anti-drone/ws/fusion and /ws/radar for live track data.
 * Returns a live map of track_id → RadarTrack, updated in-place.
 * Handles reconnect, heartbeat timeout, and demo mode fallback.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { DroneTarget } from "../useAntiDroneData";

export interface RadarTrack {
  track_id:     string;
  lat:          number;
  lon:          number;
  prevLat:      number;   // for smooth interpolation
  prevLon:      number;
  altitude:     number;
  speed_kmh:    number;
  heading:      number;
  threat_level: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  threat_score: number;
  drone_type:   string;
  status:       string;
  sources:      string[];
  distance_m:   number;
  is_approaching: boolean;
  in_restricted_zone: boolean;
  anomalies:    string[];
  path:         [number, number][];
  first_seen:   string;
  last_updated: string;
  // animation
  animLat:      number;
  animLon:      number;
  animProgress: number;
}

export interface RadarEvent {
  event:       string;
  track_id:    string;
  severity:    string;
  timestamp:   string;
  detail:      string;
  lat?:        number;
  lon?:        number;
  threat_level?: string;
}

export type WsStatus = "offline" | "connecting" | "live" | "error";

const WS_BASE = (typeof window !== "undefined" && window.location.hostname !== "localhost")
  ? getWsBaseUrl()
  : getWsBaseUrl();

function fusionToTrack(ft: Record<string, unknown>, prev?: RadarTrack): RadarTrack {
  const lat = (ft.lat as number) ?? 0;
  const lon = (ft.lon as number) ?? 0;
  return {
    track_id:     (ft.track_id as string) ?? String(ft.id ?? ""),
    lat, lon,
    prevLat:      prev?.lat ?? lat,
    prevLon:      prev?.lon ?? lon,
    altitude:     (ft.altitude as number) ?? 0,
    speed_kmh:    ((ft.speed as number) ?? 0) * 3.6,  // m/s → km/h
    heading:      (ft.heading as number) ?? 0,
    threat_level: ((ft.threat_level as string) ?? "LOW") as RadarTrack["threat_level"],
    threat_score: (ft.threat_score as number) ?? 0,
    drone_type:   (ft.signal_type as string) ?? (ft.drone_type as string) ?? "UNKNOWN",
    status:       (ft.state as string) ?? "TRACKED",
    sources:      (ft.sources as string[]) ?? ["radar"],
    distance_m:   (ft.distance_m as number) ?? 0,
    is_approaching: false,
    in_restricted_zone: false,
    anomalies:    [],
    path:         ((ft.path as [number, number][]) ?? []).slice(-30),
    first_seen:   (ft.first_seen as string) ?? new Date().toISOString(),
    last_updated: (ft.last_updated as string) ?? new Date().toISOString(),
    animLat:      prev?.animLat ?? lat,
    animLon:      prev?.animLon ?? lon,
    animProgress: 0,
  };
}

function radarTrackToTrack(rt: Record<string, unknown>, prev?: RadarTrack): RadarTrack {
  const lat = (rt.lat as number) ?? 0;
  const lon = (rt.lon as number) ?? 0;
  return {
    track_id:     (rt.track_id as string) ?? "",
    lat, lon,
    prevLat:      prev?.lat ?? lat,
    prevLon:      prev?.lon ?? lon,
    altitude:     (rt.altitude as number) ?? 0,
    speed_kmh:    (rt.speed_kmh as number) ?? 0,
    heading:      (rt.heading as number) ?? 0,
    threat_level: ((rt.threat_level as string) ?? "LOW") as RadarTrack["threat_level"],
    threat_score: 0,
    drone_type:   (rt.drone_type as string) ?? "UNKNOWN",
    status:       (rt.status as string) ?? "TRACKED",
    sources:      ["radar"],
    distance_m:   (rt.distance_m as number) ?? 0,
    is_approaching: (rt.is_approaching as boolean) ?? false,
    in_restricted_zone: (rt.in_restricted_zone as boolean) ?? false,
    anomalies:    (rt.anomalies as string[]) ?? [],
    path:         ((rt.path as [number, number][]) ?? []).slice(-30),
    first_seen:   new Date().toISOString(),
    last_updated: (rt.timestamp as string) ?? new Date().toISOString(),
    animLat:      prev?.animLat ?? lat,
    animLon:      prev?.animLon ?? lon,
    animProgress: 0,
  };
}

/** Convert demo DroneTarget to RadarTrack shape */
export function demoTargetToTrack(t: DroneTarget): RadarTrack {
  return {
    track_id:     t.id,
    lat:          t.lat,
    lon:          t.lon,
    prevLat:      t.lat,
    prevLon:      t.lon,
    altitude:     t.altitude,
    speed_kmh:    t.speed,
    heading:      t.heading,
    threat_level: t.threatLevel,
    threat_score: t.threatScore,
    drone_type:   t.classification.signalType,
    status:       t.status,
    sources:      t.sources,
    distance_m:   t.distance * 1000,
    is_approaching: false,
    in_restricted_zone: false,
    anomalies:    [],
    path:         t.path.slice(-30),
    first_seen:   new Date().toISOString(),
    last_updated: new Date().toISOString(),
    animLat:      t.lat,
    animLon:      t.lon,
    animProgress: 1,
  };
}

export function useRadarWebSocket(enabled: boolean) {
  const [tracks, setTracks]   = useState<Map<string, RadarTrack>>(new Map());
  const [events, setEvents]   = useState<RadarEvent[]>([]);
  const [status, setStatus]   = useState<WsStatus>("offline");
  const wsRef    = useRef<WebSocket | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const connect = useCallback(() => {
    if (!enabled) return;
    setStatus("connecting");
    // Use fusion channel — it has the richest data
    const ws = new WebSocket(`${WS_BASE}/anti-drone/ws/fusion`);
    wsRef.current = ws;

    ws.onopen  = () => setStatus("live");
    ws.onerror = () => setStatus("error");
    ws.onclose = () => {
      setStatus("offline");
      if (enabled) retryRef.current = setTimeout(connect, 3000);
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data as string) as Record<string, unknown>;

        if (msg.type === "fusion_state") {
          const incoming = (msg.tracks as Record<string, unknown>[]) ?? [];
          setTracks((prev) => {
            const next = new Map(prev);
            // Mark all existing as potentially stale
            incoming.forEach((ft) => {
              const tid = (ft.track_id as string) ?? String(ft.id ?? "");
              if (!tid) return;
              const existing = next.get(tid);
              next.set(tid, fusionToTrack(ft, existing));
            });
            // Remove tracks not in this update (LOST)
            const incomingIds = new Set(incoming.map((ft) => (ft.track_id as string) ?? String(ft.id ?? "")));
            next.forEach((_, tid) => {
              if (!incomingIds.has(tid)) next.delete(tid);
            });
            return next;
          });
        }

        if (msg.type === "radar_track") {
          const rt = msg.track as Record<string, unknown>;
          if (!rt) return;
          const tid = rt.track_id as string;
          setTracks((prev) => {
            const next = new Map(prev);
            next.set(tid, radarTrackToTrack(rt, prev.get(tid)));
            return next;
          });
          // Collect significant events
          const evts = (msg.events as RadarEvent[]) ?? [];
          if (evts.length) {
            setEvents((prev) => [...evts, ...prev].slice(0, 100));
          }
        }

        if (msg.type === "radar_event") {
          const ev = msg.event as RadarEvent;
          if (ev) setEvents((prev) => [ev, ...prev].slice(0, 100));
        }
      } catch { /* ignore */ }
    };
  }, [enabled]);

  useEffect(() => {
    if (enabled) {
      connect();
    } else {
      wsRef.current?.close();
      setStatus("offline");
      setTracks(new Map());
    }
    return () => {
      wsRef.current?.close();
      if (retryRef.current) clearTimeout(retryRef.current);
    };
  }, [enabled, connect]);

  return { tracks, events, status };
}

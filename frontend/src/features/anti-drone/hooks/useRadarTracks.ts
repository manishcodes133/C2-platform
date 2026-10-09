import { getWsBaseUrl } from "../../../api/endpoints";
/**
 * useRadarTracks
 * Connects to /ws/radar/tracks — continuous radar track stream.
 * Auto-reconnect, heartbeat pong, deduplication.
 */
import { useCallback, useEffect, useRef, useState } from "react";

export interface RadarTrackMsg {
  type:        "track";
  track_id:    string;
  lat:         number;
  lon:         number;
  altitude:    number;
  speed_kmh:   number;
  heading:     number;
  drone_type:  string;
  threat_level: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  distance_m:  number;
  is_approaching: boolean;
  in_restricted_zone: boolean;
  anomalies:   string[];
  status:      string;
  ts:          string;
}

export type WsStatus = "offline" | "connecting" | "live" | "error";

const WS_BASE = (typeof window !== "undefined" && window.location.hostname !== "localhost")
  ? getWsBaseUrl()
  : getWsBaseUrl();

export function useRadarTracks(enabled = true) {
  const [tracks, setTracks] = useState<Map<string, RadarTrackMsg>>(new Map());
  const [status, setStatus] = useState<WsStatus>("offline");
  const wsRef    = useRef<WebSocket | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const connect = useCallback(() => {
    if (!enabled) return;
    setStatus("connecting");
    const ws = new WebSocket(`${WS_BASE}/ws/radar/tracks`);
    wsRef.current = ws;

    ws.onopen  = () => setStatus("live");
    ws.onerror = () => setStatus("error");
    ws.onclose = () => {
      setStatus("offline");
      if (enabled) retryRef.current = setTimeout(connect, 3000);
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data as string);
        if (msg.type === "ping") { ws.send("pong"); return; }
        if (msg.type === "track") {
          setTracks((prev) => {
            const next = new Map(prev);
            next.set(msg.track_id, msg as RadarTrackMsg);
            return next;
          });
        }
      } catch { /* ignore */ }
    };
  }, [enabled]);

  useEffect(() => {
    if (enabled) connect();
    else { wsRef.current?.close(); setStatus("offline"); }
    return () => {
      wsRef.current?.close();
      if (retryRef.current) clearTimeout(retryRef.current);
    };
  }, [enabled, connect]);

  return { tracks, status };
}

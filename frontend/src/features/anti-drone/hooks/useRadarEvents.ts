import { getWsBaseUrl } from "../../../api/endpoints";
/**
 * useRadarEvents
 * Connects to /ws/radar/events — radar event stream.
 * Events: NEW_TRACK, LOST_TRACK, ANOMALY, CRITICAL, THREAT_CHANGE
 * Auto-reconnect, heartbeat pong, max 200 events.
 */
import { useCallback, useEffect, useRef, useState } from "react";

export interface RadarEventMsg {
  type:        "event";
  event:       string;   // NEW_TRACK | LOST_TRACK | ANOMALY | CRITICAL | THREAT_CHANGE
  track_id:    string;
  severity:    "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  description: string;
  detail?:     string;
  lat?:        number;
  lon?:        number;
  speed_kmh?:  number;
  altitude?:   number;
  drone_type?: string;
  distance_m?: number;
  threat_level?: string;
  ts:          string;
}

export type WsStatus = "offline" | "connecting" | "live" | "error";

const WS_BASE = (typeof window !== "undefined" && window.location.hostname !== "localhost")
  ? getWsBaseUrl()
  : getWsBaseUrl();

const MAX_EVENTS = 200;

export function useRadarEvents(enabled = true) {
  const [events, setEvents] = useState<RadarEventMsg[]>([]);
  const [status, setStatus] = useState<WsStatus>("offline");
  const wsRef    = useRef<WebSocket | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const connect = useCallback(() => {
    if (!enabled) return;
    setStatus("connecting");
    const ws = new WebSocket(`${WS_BASE}/ws/radar/events`);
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
        if (msg.type === "event") {
          setEvents((prev) => [msg as RadarEventMsg, ...prev].slice(0, MAX_EVENTS));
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

  const clearEvents = useCallback(() => setEvents([]), []);

  return { events, status, clearEvents };
}

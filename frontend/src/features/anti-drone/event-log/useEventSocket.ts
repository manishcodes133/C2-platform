/**
 * useEventSocket
 * Connects to the radar event stream and merges with demo logs.
 * Sources:
 *   Live:  /anti-drone/ws/fusion  → radar_event messages
 *          /anti-drone/ws/rf      → rf_update messages (DRONE signals)
 *   Demo:  EventLog[] from useAntiDroneData
 *
 * Normalizes all events into a single UnifiedEvent shape.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { EventLog as DemoLog } from "../useAntiDroneData";

export type Severity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type EventType =
  | "NEW_TRACK"
  | "TRACK_UPDATE"
  | "LOST_TRACK"
  | "ANOMALY"
  | "CRITICAL"
  | "THREAT_CHANGE"
  | "JAMMER_ACTIVATED"
  | "JAMMER_DEACTIVATED"
  | "SIGNAL_LOSS"
  | "DETECTION"
  | "LOCK"
  | "FUSION"
  | "ALERT"
  | "CLEAR"
  | "THREAT"
  | "JAMMER"
  | "RF_DETECTION"
  | "SYSTEM";

export interface UnifiedEvent {
  id:          string;
  time:        string;       // HH:MM:SS display
  timestamp:   number;       // epoch ms — for sorting
  event_type:  EventType;
  track_id:    string;
  severity:    Severity;
  description: string;
  source:      string;       // RADAR | RF | FUSION | JAMMER | CCTV | SYSTEM
  detail?:     string;
  lat?:        number;
  lon?:        number;
  speed_kmh?:  number;
  altitude?:   number;
  drone_type?: string;
  distance_m?: number;
  metadata?:   Record<string, string | number | boolean>;
  isNew:       boolean;      // true for first 2s — drives fade-in animation
}

const MAX_EVENTS = 200;

const WS_BASE = (typeof window !== "undefined" && window.location.hostname !== "localhost")
  ? `ws://${window.location.host}`
  : "ws://localhost:8000";

// ── Severity mapping ──────────────────────────────────────────────────────────
function severityFromThreat(threat?: string): Severity {
  if (threat === "CRITICAL") return "CRITICAL";
  if (threat === "HIGH")     return "HIGH";
  if (threat === "MEDIUM")   return "MEDIUM";
  return "LOW";
}

function severityFromEventType(type: string): Severity {
  if (type === "CRITICAL" || type === "LOCK")          return "CRITICAL";
  if (type === "ANOMALY"  || type === "THREAT_CHANGE") return "HIGH";
  if (type === "NEW_TRACK" || type === "THREAT")       return "MEDIUM";
  return "LOW";
}

// ── Radar event → UnifiedEvent ────────────────────────────────────────────────
function radarEventToUnified(ev: Record<string, unknown>): UnifiedEvent {
  const ts  = new Date((ev.timestamp as string) ?? Date.now()).getTime();
  const sev = (ev.severity as Severity) ?? severityFromThreat(ev.threat_level as string);
  const etype = (ev.event as string) ?? "DETECTION";
  return {
    id:          `re_${ts}_${Math.random().toString(36).slice(2, 7)}`,
    time:        new Date(ts).toLocaleTimeString(),
    timestamp:   ts,
    event_type:  etype as EventType,
    track_id:    (ev.track_id as string) ?? "—",
    severity:    sev,
    description: (ev.detail as string) || `${etype} — ${ev.track_id ?? ""}`,
    source:      "RADAR",
    detail:      ev.detail as string,
    lat:         ev.lat as number,
    lon:         ev.lon as number,
    speed_kmh:   ev.speed_kmh as number,
    altitude:    ev.altitude as number,
    drone_type:  ev.drone_type as string,
    distance_m:  ev.distance_m as number,
    isNew:       true,
  };
}

// ── Demo log → UnifiedEvent ───────────────────────────────────────────────────
function demoLogToUnified(log: DemoLog): UnifiedEvent {
  const ts = parseInt(log.id.split(".")[0]) || Date.now();
  return {
    id:          `dl_${log.id}`,
    time:        log.time,
    timestamp:   ts,
    event_type:  log.type as EventType,
    track_id:    log.targetId ?? "—",
    severity:    severityFromEventType(log.type),
    description: log.message,
    source:      log.source ?? "SYSTEM",
    metadata:    log.metadata,
    isNew:       Date.now() - ts < 2000,
  };
}

// ── RF signal → UnifiedEvent ──────────────────────────────────────────────────
function rfSignalToUnified(sig: Record<string, unknown>): UnifiedEvent {
  const ts = Date.now();
  return {
    id:          `rf_${sig.id ?? ts}_${Math.random().toString(36).slice(2, 5)}`,
    time:        new Date(ts).toLocaleTimeString(),
    timestamp:   ts,
    event_type:  "RF_DETECTION",
    track_id:    (sig.id as string) ?? "RF_UNK",
    severity:    (sig.signal_type as string) === "DRONE" ? "HIGH" : "LOW",
    description: `RF ${sig.signal_type ?? "SIGNAL"} @ ${sig.frequency ?? "?"} — ${(sig.confidence as number * 100 ?? 0).toFixed(0)}% conf`,
    source:      "RF",
    isNew:       true,
  };
}

// ── Hook ──────────────────────────────────────────────────────────────────────
export function useEventSocket(demoLogs: DemoLog[], isLive: boolean) {
  const [events, setEvents] = useState<UnifiedEvent[]>([]);
  const wsRef    = useRef<WebSocket | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seenRef  = useRef<Set<string>>(new Set());

  // ── Live WebSocket ────────────────────────────────────────────────────────
  const connect = useCallback(() => {
    if (!isLive) return;
    const ws = new WebSocket(`${WS_BASE}/anti-drone/ws/fusion`);
    wsRef.current = ws;

    ws.onclose = () => {
      if (isLive) retryRef.current = setTimeout(connect, 3000);
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data as string) as Record<string, unknown>;

        // Radar events from processor
        if (msg.type === "radar_event") {
          const re = msg.event as Record<string, unknown>;
          if (!re) return;
          const unified = radarEventToUnified(re);
          if (seenRef.current.has(unified.id)) return;
          seenRef.current.add(unified.id);
          setEvents((prev) => [unified, ...prev].slice(0, MAX_EVENTS));
        }

        // Radar track events (significant only — NEW_TRACK, ANOMALY, CRITICAL)
        if (msg.type === "radar_track") {
          const evts = (msg.events as Record<string, unknown>[]) ?? [];
          evts.forEach((re) => {
            const unified = radarEventToUnified(re);
            if (seenRef.current.has(unified.id)) return;
            seenRef.current.add(unified.id);
            setEvents((prev) => [unified, ...prev].slice(0, MAX_EVENTS));
          });
        }

        // RF drone detections
        if (msg.type === "rf_update") {
          const sigs = (msg.signals as Record<string, unknown>[]) ?? [];
          sigs.filter((s) => s.signal_type === "DRONE").slice(0, 2).forEach((s) => {
            const unified = rfSignalToUnified(s);
            if (seenRef.current.has(unified.id)) return;
            seenRef.current.add(unified.id);
            setEvents((prev) => [unified, ...prev].slice(0, MAX_EVENTS));
          });
        }
      } catch { /* ignore */ }
    };
  }, [isLive]);

  useEffect(() => {
    if (isLive) {
      connect();
    } else {
      wsRef.current?.close();
      setEvents([]);
      seenRef.current.clear();
    }
    return () => {
      wsRef.current?.close();
      if (retryRef.current) clearTimeout(retryRef.current);
    };
  }, [isLive, connect]);

  // ── Demo mode: convert demo logs ──────────────────────────────────────────
  const demoEvents = isLive ? [] : demoLogs.map(demoLogToUnified);

  // ── Merge: live events take priority, demo fills when offline ─────────────
  const merged = isLive ? events : demoEvents;

  // Clear isNew flag after 2s
  useEffect(() => {
    const t = setTimeout(() => {
      setEvents((prev) => prev.map((e) => e.isNew ? { ...e, isNew: false } : e));
    }, 2000);
    return () => clearTimeout(t);
  }, [events.length]);

  return { events: merged };
}

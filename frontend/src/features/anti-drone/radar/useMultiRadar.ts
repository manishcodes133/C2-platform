/**
 * useMultiRadar — multi-radar selection + real-time data fusion
 *
 * Two data paths:
 * 1. LIVE/SIMULATOR mode: connects to /anti-drone/ws/multi-radar
 *    which broadcasts per-radar target state every 200ms.
 * 2. Fallback: partitions liveTargets by radar_id prefix.
 *
 * Selected radars are merged into a single `mergedTargets` list.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DroneTarget } from "../useAntiDroneData";

const WS_BASE = (typeof window !== "undefined" && window.location.hostname !== "localhost")
  ? `ws://${window.location.host}`
  : "ws://localhost:8000";

// ── Per-radar color palette ───────────────────────────────────────────────────
export const RADAR_COLORS: Record<string, string> = {
  RADAR_1: "#00E5FF",  // cyan   — Alpha
  RADAR_2: "#FFD700",  // gold   — Bravo
  RADAR_3: "#FF3B3B",  // red    — Charlie
  RADAR_4: "#00FF9C",  // green  — Delta
  // Legacy short IDs
  R1: "#00E5FF",
  R2: "#FFD700",
  R3: "#FF3B3B",
  R4: "#00FF9C",
};

export type RadarStatus = "LIVE" | "OFFLINE" | "STANDBY" | "CONNECTING";

export interface RadarNode {
  id:     string;
  name:   string;
  status: RadarStatus;
  color:  string;
  port:   number;
}

export type SelectionMode = "SINGLE" | "MULTI" | "ALL";

// ── Radar registry ────────────────────────────────────────────────────────────
const DEFAULT_RADARS: RadarNode[] = [
  { id: "RADAR_1", name: "Radar Alpha",   status: "STANDBY", color: RADAR_COLORS.RADAR_1, port: 9100 },
  { id: "RADAR_2", name: "Radar Bravo",   status: "STANDBY", color: RADAR_COLORS.RADAR_2, port: 9101 },
  { id: "RADAR_3", name: "Radar Charlie", status: "STANDBY", color: RADAR_COLORS.RADAR_3, port: 9102 },
  { id: "RADAR_4", name: "Radar Delta",   status: "STANDBY", color: RADAR_COLORS.RADAR_4, port: 9103 },
];

// ── Assign radarId to a target based on its track_id prefix ──────────────────
function inferRadarId(t: DroneTarget): string {
  const id = t.id ?? "";
  if (id.startsWith("RADAR_1_") || id.startsWith("R1_")) return "RADAR_1";
  if (id.startsWith("RADAR_2_") || id.startsWith("R2_")) return "RADAR_2";
  if (id.startsWith("RADAR_3_") || id.startsWith("R3_")) return "RADAR_3";
  if (id.startsWith("RADAR_4_") || id.startsWith("R4_")) return "RADAR_4";
  // Check explicit radarId field
  const explicit = (t as DroneTarget & { radarId?: string; radar_id?: string }).radarId
    ?? (t as DroneTarget & { radar_id?: string }).radar_id;
  if (explicit && RADAR_COLORS[explicit]) return explicit;
  // Default: all untagged targets belong to RADAR_1
  return "RADAR_1";
}

export function useMultiRadar(liveTargets: DroneTarget[], activeMode?: string) {
  const [radars, setRadars]       = useState<RadarNode[]>(DEFAULT_RADARS);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set(["RADAR_1"]));
  const [selMode, setSelMode]         = useState<SelectionMode>("SINGLE");

  // Per-radar target stores — populated from /ws/multi-radar or from liveTargets
  const radarDataRef = useRef<Record<string, DroneTarget[]>>({
    RADAR_1: [], RADAR_2: [], RADAR_3: [], RADAR_4: [],
  });
  const [radarDataVersion, setRadarDataVersion] = useState(0);

  // ── Connect to /ws/multi-radar in SIMULATOR mode ──────────────────────────
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (activeMode !== "SIMULATOR" && activeMode !== "LIVE") return;

    const url = `${WS_BASE}/anti-drone/ws/multi-radar`;
    const ws  = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => {
      console.log("[MULTI-RADAR] WebSocket connected:", url);
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data as string);
        if (msg.type === "multi_radar_update" && msg.data) {
          const data = msg.data as Record<string, Record<string, unknown>[]>;

          // Normalize raw WS tracks to DroneTarget shape
          const normalize = (tracks: Record<string, unknown>[], rid: string): DroneTarget[] =>
            tracks.map((t) => {
              const distM = (t.distance_m as number) ?? (t.distance as number) ?? 0;
              return {
                // Required DroneTarget fields
                id:           (t.track_id as string) ?? (t.id as string) ?? "UNKNOWN",
                lat:          (t.lat as number) ?? 0,
                lon:          (t.lon as number) ?? 0,
                speed:        (t.speed_kmh as number) ?? (t.speed as number) ?? 0,
                heading:      (t.heading as number) ?? 0,
                altitude:     (t.altitude as number) ?? 0,
                frequency:    (t.frequency as string) ?? "2.4GHz",
                signalDbm:    (t.signal_dbm as number) ?? (t.signal_strength as number) ?? -80,
                doa:          (t.doa as number) ?? 0,
                doaDelta:     0,
                confidence:   (t.confidence as number) ?? 0.75,
                sources:      ["radar"],
                distance:     distM / 1000,  // metres → km for filter
                status:       ((t.status as string) ?? "TRACKING") as DroneTarget["status"],
                path:         [],
                classification: {
                  signalType:  ((t.signal_type as string) ?? (t.drone_type as string) ?? "DRONE") as "DRONE" | "WIFI" | "BLUETOOTH" | "UNKNOWN",
                  isThreat:    (t.threat_level as string) === "HIGH" || (t.threat_level as string) === "CRITICAL",
                  confidence:  (t.confidence as number) ?? 0.75,
                  reason:      (t.threat_level as string) ?? "LOW",
                },
                hopCount:     0,
                burstPattern: false,
                jammed:       false,
                threatLevel:  ((t.threat_level as string) ?? "LOW") as DroneTarget["threatLevel"],
                threatScore:  0,
                radarId:      rid,
                // Pass through extra fields
                ...(t as object),
              } as DroneTarget & { radarId: string };
            });

          radarDataRef.current = {
            RADAR_1: normalize(data.RADAR_1 ?? [], "RADAR_1"),
            RADAR_2: normalize(data.RADAR_2 ?? [], "RADAR_2"),
            RADAR_3: normalize(data.RADAR_3 ?? [], "RADAR_3"),
            RADAR_4: normalize(data.RADAR_4 ?? [], "RADAR_4"),
          };
          console.log("[MULTI-RADAR] WS DATA:", msg.total_targets, "total targets");
          setRadarDataVersion((v) => v + 1);

          // Update radar status
          setRadars((prev) => prev.map((r) => ({
            ...r,
            status: (data[r.id]?.length ?? 0) > 0 ? "LIVE" : "STANDBY",
          })));
        }
      } catch (err) {
        console.warn("[MULTI-RADAR] WS parse error:", err);
      }
    };

    ws.onerror = () => console.warn("[MULTI-RADAR] WebSocket error");
    ws.onclose = () => console.log("[MULTI-RADAR] WebSocket closed");

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [activeMode]);

  // ── Fallback: partition liveTargets by radar_id when WS not active ─────────
  useEffect(() => {
    if (activeMode === "SIMULATOR" || activeMode === "LIVE") return;

    const buckets: Record<string, DroneTarget[]> = {
      RADAR_1: [], RADAR_2: [], RADAR_3: [], RADAR_4: [],
    };
    for (const t of liveTargets) {
      const rid = inferRadarId(t);
      if (buckets[rid]) {
        buckets[rid].push({ ...t, radarId: rid } as DroneTarget & { radarId: string });
      }
    }
    radarDataRef.current = buckets;
    setRadarDataVersion((v) => v + 1);

    setRadars((prev) => prev.map((r) => ({
      ...r,
      status: buckets[r.id]?.length > 0 ? "LIVE" : r.status === "LIVE" ? "STANDBY" : r.status,
    })));
  }, [liveTargets, activeMode]);

  // ── Selection helpers ─────────────────────────────────────────────────────
  const toggleRadar = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (selMode === "SINGLE") {
        next.clear();
        next.add(id);
      } else {
        if (next.has(id)) { next.delete(id); } else { next.add(id); }
        if (next.size === 0) next.add(id); // always keep at least one
      }
      console.log("[MULTI-RADAR] Selected:", [...next]);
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
      setSelectedIds((prev) => {
        const first = [...prev][0] ?? DEFAULT_RADARS[0].id;
        return new Set([first]);
      });
    }
  }, []);

  // ── Data fusion ───────────────────────────────────────────────────────────
  const mergedTargets = useMemo(() => {
    const activeIds = selMode === "ALL"
      ? new Set(DEFAULT_RADARS.map((r) => r.id))
      : selectedIds;

    // Use per-radar store if populated (from WS), else fall back to liveTargets
    const hasWsData = Object.values(radarDataRef.current).some((arr) => arr.length > 0);

    let merged: (DroneTarget & { radarId: string })[];
    if (hasWsData) {
      merged = [...activeIds].flatMap((rid) =>
        (radarDataRef.current[rid] ?? []).map((t) => ({
          ...t,
          radarId: rid,
        })) as (DroneTarget & { radarId: string })[]
      );
    } else {
      const tagged = liveTargets.map((t) => ({
        ...t,
        radarId: inferRadarId(t),
      })) as (DroneTarget & { radarId: string })[];
      merged = tagged.filter((t) => activeIds.has(t.radarId));
    }

    console.log(
      `[MULTI-RADAR] Active: [${[...activeIds].join(", ")}]`,
      `| Merged: ${merged.length}`,
    );
    return merged;
  }, [liveTargets, selectedIds, selMode, radarDataVersion]); // eslint-disable-line react-hooks/exhaustive-deps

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
  };
}

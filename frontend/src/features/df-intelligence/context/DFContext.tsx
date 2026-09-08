/**
 * DFContext — single WebSocket connection + global state for DF Intelligence.
 * One WS, one store, all panels subscribe here.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface RFRecord {
  id: number;
  system_id: string;
  freq: number;
  power: number;
  snr: number;
  doa: number;
  lat: number;
  lon: number;
  status?: string;
  bw?: number;
  duration?: number;
  doa_avg?: number;
  doa_std?: number;
  peak?: number;
  isStale?: boolean;
  timestamp?: string;
}

export type WsStatus = "connecting" | "live" | "offline";

interface DFState {
  // Raw data grouped by system_id, capped at 200 per system
  rfData: Record<string, RFRecord[]>;
  // All known system IDs seen so far
  systemIds: string[];
  // Which systems are selected (empty = show all)
  selectedSystems: string[];
  wsStatus: WsStatus;
  // Actions
  toggleSystem: (id: string) => void;
  selectAll: () => void;
  clearSelection: () => void;
  // Derived: filtered records (respects selectedSystems)
  filteredRecords: RFRecord[];
  // Latest record per system (for map / bearing)
  latestBySystem: Record<string, RFRecord>;

  // ── DF Intelligence Specific Frequency Filtering ──
  frequencyFilter: [number, number];
  setFrequencyFilter: React.Dispatch<React.SetStateAction<[number, number]>>;
  // Frequency filtered subset of filteredRecords
  frequencyFilteredRecords: RFRecord[];
  // Frequency filtered subset of latestBySystem
  filteredLatestBySystem: Record<string, RFRecord>;
}

const DFContext = createContext<DFState | null>(null);

const MAX_PER_SYSTEM = 200;
const WS_URL = "ws://localhost:8000/ws/rf";
const RF_STALE_TIMEOUT_MS = 2000;

// ── Provider ──────────────────────────────────────────────────────────────────

export function DFProvider({ children }: { children: React.ReactNode }) {
  const [rfData, setRfData] = useState<Record<string, RFRecord[]>>({});
  const [systemIds, setSystemIds] = useState<string[]>([]);
  const [selectedSystems, setSelectedSystems] = useState<string[]>([]);
  const [wsStatus, setWsStatus] = useState<WsStatus>("connecting");
  const [frequencyFilter, setFrequencyFilter] = useState<[number, number]>([10, 60000]);

  const wsRef = useRef<WebSocket | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef<Record<string, RFRecord>>({});
  const schedulerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastAcceptedRef = useRef<Record<string, RFRecord>>({});
  const timeoutRefs = useRef<Record<string, NodeJS.Timeout>>({});

  const markStale = useCallback((sid: string) => {
    setRfData((prev) => {
      const arr = prev[sid];
      if (!arr || arr.length === 0 || arr[0].isStale) return prev;
      
      const now = Date.now();
      const lastTimestamp = new Date(arr[0].timestamp!).getTime();
      if (now - lastTimestamp >= RF_STALE_TIMEOUT_MS) {
        const next = { ...prev };
        const newArr = [...arr];
        newArr[0] = { ...newArr[0], isStale: true };
        next[sid] = newArr;
        return next;
      }
      return prev;
    });
  }, []);

  // ── Fixed flush scheduler — publish latest packets to React state ─────────
  const flush = useCallback(() => {
    const pendingKeys = Object.keys(pendingRef.current);
    if (pendingKeys.length === 0) return;

    // Extract all latest packets and clear the buffer immediately
    const latestPackets = Object.values(pendingRef.current);
    pendingRef.current = {};

    latestPackets.forEach((rec) => {
      const sid = rec.system_id;
      if (timeoutRefs.current[sid]) {
        clearTimeout(timeoutRefs.current[sid]);
      }
      if (rec.status !== "OBSOLETE") {
        timeoutRefs.current[sid] = setTimeout(() => markStale(sid), RF_STALE_TIMEOUT_MS + 500);
      }
    });

    setRfData((prev) => {
      let changed = false;
      const next = { ...prev };
      const newIds: string[] = [];

      latestPackets.forEach((rec) => {
        const sid = rec.system_id;

        if (!next[sid]) {
          next[sid] = [];
          newIds.push(sid);
        }

        const arr = next[sid];

        if (rec.status === "OBSOLETE") {
          const filtered = arr.filter((r) => r.id !== rec.id);
          if (filtered.length !== arr.length) {
            next[sid] = filtered;
            changed = true;
          }
        } else {
          const currentLatest = arr[0];

          if (
            currentLatest &&
            currentLatest.isStale === rec.isStale &&
            currentLatest.doa === rec.doa &&
            currentLatest.power === rec.power &&
            currentLatest.status === rec.status &&
            currentLatest.lat === rec.lat &&
            currentLatest.lon === rec.lon
          ) {
            // Visual state is identical. 
            // Mutate the timestamp directly to keep the 2-second timeout alive,
            // but skip updating React state to save huge GC/render pauses.
            currentLatest.timestamp = rec.timestamp;
          } else {
            // Genuine visual change. Update state.
            const newArr = [...arr];
            newArr.unshift(rec);
            next[sid] = newArr.slice(0, MAX_PER_SYSTEM);
            changed = true;
          }
        }
      });

      if (newIds.length) {
        setSystemIds((prevIds) => {
          const s = new Set(prevIds);
          newIds.forEach((id) => s.add(id));
          return [...s].sort();
        });
      }

      return changed ? next : prev;
    });
  }, []);

  // ── WebSocket connection ───────────────────────────────────────────────────
  const connect = useCallback(() => {
    if (wsRef.current) wsRef.current.close();
    setWsStatus("connecting");

    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => setWsStatus("live");

    ws.onmessage = (event) => {
      try {
        // Handle both NDJSON (multiple lines) and single JSON object
        const raw: string = event.data;
        const lines: string[] = raw.includes("\n")
          ? raw.split("\n").filter(Boolean)
          : [raw.trim()].filter(Boolean);

        lines.forEach((line) => {
          let parsed: any;
          try { parsed = JSON.parse(line); } catch { return; }

          // Support wrapped format: { data: {...} } or flat format
          const det = parsed.data ?? parsed;

          // Skip non-RF messages (e.g. tcp_alert type)
          if (det.type && det.type !== "rf" && !det.system_id && !det.source_node) return;

          // ── Safe extraction ──────────────────────────────────────────
          const sid: string = String(det.system_id ?? det.source_node ?? "UNKNOWN");
          const freq = Number(det.freq ?? det.frequency_hz ?? NaN);
          const power = Number(det.power ?? det.power_dbm ?? NaN);
          const snr = Number(det.snr ?? 0);
          const lat = Number(det.lat ?? det.latitude ?? 0);
          const lon = Number(det.lon ?? det.longitude ?? 0);
          // doa: backend sends "DOA" (uppercase) OR "doa" (lowercase) — check both
          const doaRaw = det.DOA ?? det.doa ?? det.doa_azimuth_deg ?? det.doa_deg;
          const doa = (doaRaw !== undefined && doaRaw !== null) ? Number(doaRaw) : NaN;

          const bw = det.bw !== undefined ? Number(det.bw) : undefined;
          const duration = det.duration !== undefined ? Number(det.duration) : undefined;
          const doa_avg = det.doa_avg !== undefined ? Number(det.doa_avg) : undefined;
          const doa_std = det.doa_std !== undefined ? Number(det.doa_std) : undefined;
          const peak = det.peak !== undefined ? Number(det.peak) : undefined;

          // ── Validation — skip records missing signal data ──────────
          if (isNaN(freq) || isNaN(power)) {
            return;
          }

          const rec: RFRecord = {
            id: Number(det.id) || Date.now() + Math.random(),
            system_id: sid,
            freq,
            power,
            snr,
            doa,
            lat,
            lon,
            status: det.status,
            bw,
            duration,
            doa_avg,
            doa_std,
            peak,
            isStale: false,
            timestamp: new Date().toISOString(),
          };
          pendingRef.current[rec.system_id] = rec;
        });
      } catch { /* ignore top-level parse errors */ }
    };

    ws.onerror = () => setWsStatus("offline");
    ws.onclose = () => {
      setWsStatus("offline");
      retryRef.current = setTimeout(connect, 3000);
    };
  }, [flush]);

  useEffect(() => {
    connect();

    // Start fixed interval scheduler (e.g., 500ms for 2 FPS)
    schedulerRef.current = setInterval(flush, 500);

    return () => {
      wsRef.current?.close();
      if (retryRef.current) clearTimeout(retryRef.current);
      if (schedulerRef.current) clearInterval(schedulerRef.current);
      Object.values(timeoutRefs.current).forEach(t => clearTimeout(t));
    };
  }, [connect, flush]);

  // ── Selection actions ──────────────────────────────────────────────────────
  const toggleSystem = useCallback((id: string) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]
    );
  }, []);

  const selectAll = useCallback(() => setSelected([]), []);
  const clearSelection = useCallback(() => setSelected(["NONE"]), []);

  // ── Derived data ───────────────────────────────────────────────────────────
  const filteredRecords = useMemo<RFRecord[]>(() => {
    const active = selectedSystems.includes("NONE") ? [] : (selectedSystems.length > 0 ? selectedSystems : systemIds);
    return active.flatMap((sid) => rfData[sid] ?? []);
  }, [rfData, selectedSystems, systemIds]);

  // ── Provide Context ────────────────────────────────────────────────────────
  const latestBySystem = useMemo<Record<string, RFRecord>>(() => {
    const result: Record<string, RFRecord> = {};
    const active = selectedSystems.includes("NONE") ? [] : (selectedSystems.length > 0 ? selectedSystems : systemIds);
    active.forEach((sid) => {
      const arr = rfData[sid];
      if (arr?.length && !arr[0].isStale) result[sid] = arr[0];
    });
    return result;
  }, [rfData, selectedSystems, systemIds]);

  // ── DF Intelligence Specific Derived Data ───────────────────────────────────
  const frequencyFilteredRecords = useMemo<RFRecord[]>(() => {
    return filteredRecords.filter((rec) => rec.freq >= frequencyFilter[0] && rec.freq <= frequencyFilter[1]);
  }, [filteredRecords, frequencyFilter]);

  const filteredLatestBySystem = useMemo<Record<string, RFRecord>>(() => {
    const currentAccepted = { ...lastAcceptedRef.current };
    const result: Record<string, RFRecord> = {};

    // 1. Cleanup genuinely stale/dead systems from the cache
    for (const sid of Object.keys(currentAccepted)) {
      if (!latestBySystem[sid]) {
        delete currentAccepted[sid];
      }
    }

    // 2. Process live systems
    Object.entries(latestBySystem).forEach(([sid, rec]) => {
      // Is the latest packet in range?
      if (rec.freq >= frequencyFilter[0] && rec.freq <= frequencyFilter[1]) {
        currentAccepted[sid] = rec;
      } else {
        // The latest packet is OUT of range.
        // Check if we have a cached packet that is STILL valid under the *current* filter range.
        if (currentAccepted[sid]) {
          const cached = currentAccepted[sid];
          if (cached.freq < frequencyFilter[0] || cached.freq > frequencyFilter[1]) {
             delete currentAccepted[sid];
          }
        }
      }
      
      // If we have an accepted packet (either just now, or cached), include it in the result.
      if (currentAccepted[sid]) {
        result[sid] = currentAccepted[sid];
      }
    });

    // Commit changes back to the ref
    lastAcceptedRef.current = currentAccepted;

    return result;
  }, [latestBySystem, frequencyFilter]);

  const value: DFState = {
    rfData, systemIds, selectedSystems, wsStatus,
    toggleSystem, selectAll, clearSelection,
    filteredRecords, latestBySystem,
    frequencyFilter, setFrequencyFilter,
    frequencyFilteredRecords, filteredLatestBySystem,
  };

  return <DFContext.Provider value={value}>{children}</DFContext.Provider>;
}

export function useDFContext(): DFState {
  const ctx = useContext(DFContext);
  if (!ctx) throw new Error("useDFContext must be used inside DFProvider");
  return ctx;
}

export function useDFContextSafe(): DFState {
  const ctx = useContext(DFContext);
  if (!ctx) {
    return {
      rfData: {},
      systemIds: [],
      selectedSystems: [],
      wsStatus: "offline",
      toggleSystem: () => { },
      selectAll: () => { },
      clearSelection: () => { },
      filteredRecords: [],
      latestBySystem: {},
      frequencyFilter: [10, 60000],
      setFrequencyFilter: () => { },
      frequencyFilteredRecords: [],
      filteredLatestBySystem: {},
    };
  }
  return ctx;
}

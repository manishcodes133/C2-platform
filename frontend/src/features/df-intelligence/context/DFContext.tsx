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
}

const DFContext = createContext<DFState | null>(null);

const MAX_PER_SYSTEM = 200;
const WS_URL = "ws://localhost:8000/ws/rf";
const RF_STALE_TIMEOUT_MS = 2000;

// ── Provider ──────────────────────────────────────────────────────────────────

export function DFProvider({ children }: { children: React.ReactNode }) {
  const [rfData, setRfData]               = useState<Record<string, RFRecord[]>>({});
  const [systemIds, setSystemIds]         = useState<string[]>([]);
  const [selectedSystems, setSelected]    = useState<string[]>([]);
  const [wsStatus, setWsStatus]           = useState<WsStatus>("connecting");

  const wsRef      = useRef<WebSocket | null>(null);
  const retryRef   = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef<Record<string, RFRecord>>({});
  const schedulerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Fixed flush scheduler — publish latest packets to React state ─────────
  const flush = useCallback(() => {
    const pendingKeys = Object.keys(pendingRef.current);
    if (pendingKeys.length === 0) return;

    // Extract all latest packets and clear the buffer immediately
    const latestPackets = Object.values(pendingRef.current);
    pendingRef.current = {};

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
          const freq  = Number(det.freq  ?? det.frequency_hz  ?? NaN);
          const power = Number(det.power ?? det.power_dbm     ?? NaN);
          const snr   = Number(det.snr   ?? 0);
          const lat   = Number(det.lat   ?? det.latitude      ?? 0);
          const lon   = Number(det.lon   ?? det.longitude     ?? 0);
          // doa: backend sends "DOA" (uppercase) OR "doa" (lowercase) — check both
          const doaRaw = det.DOA ?? det.doa ?? det.doa_azimuth_deg ?? det.doa_deg;
          const doa = (doaRaw !== undefined && doaRaw !== null) ? Number(doaRaw) : NaN;

          console.log("RAW RF:", det);
          console.log("PARSED:", { sid, freq, power, snr, doa, lat, lon });

          // ── Validation — skip records missing signal data ──────────
          // Note: lat/lon may be 0 (backend default) — treat as valid,
          // MapView will filter stations with no real position separately
          if (isNaN(freq) || isNaN(power)) {
            console.warn("Invalid RF data skipped (missing freq/power):", det);
            return;
          }

          const rec: RFRecord = {
            id:        Number(det.id) || Date.now() + Math.random(),
            system_id: sid,
            freq,
            power,
            snr,
            doa,       // may be NaN — handled safely in all consumers
            lat,
            lon,
            status:    det.status,
            // timestamp: det.timestamp ?? new Date().toISOString(),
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
    
    // Start fixed interval scheduler (e.g., 50ms for 20 FPS)
    schedulerRef.current = setInterval(flush, 50);

    return () => {
      wsRef.current?.close();
      if (retryRef.current) clearTimeout(retryRef.current);
      if (schedulerRef.current) clearInterval(schedulerRef.current);
    };
  }, [connect, flush]);

  // ── Staleness cleanup interval ──────────────────────────────────────────────
  useEffect(() => {
    const interval = setInterval(() => {
      setRfData((prev) => {
        const now = Date.now();
        let changed = false;
        const next = { ...prev };

        for (const [sid, arr] of Object.entries(next)) {
          if (arr.length > 0) {
            const lastTimestamp = new Date(arr[0].timestamp!).getTime();
            if (now - lastTimestamp > RF_STALE_TIMEOUT_MS) {
              next[sid] = [];
              changed = true;
            }
          }
        }

        return changed ? next : prev;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  // ── Selection actions ──────────────────────────────────────────────────────
  const toggleSystem = useCallback((id: string) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]
    );
  }, []);

  const selectAll    = useCallback(() => setSelected([]), []);
  const clearSelection = useCallback(() => setSelected([]), []);

  // ── Derived data ───────────────────────────────────────────────────────────
  const filteredRecords = useMemo<RFRecord[]>(() => {
    const active = selectedSystems.length > 0 ? selectedSystems : systemIds;
    return active.flatMap((sid) => rfData[sid] ?? []);
  }, [rfData, selectedSystems, systemIds]);

  const latestBySystem = useMemo<Record<string, RFRecord>>(() => {
    const result: Record<string, RFRecord> = {};
    const active = selectedSystems.length > 0 ? selectedSystems : systemIds;
    active.forEach((sid) => {
      const arr = rfData[sid];
      if (arr?.length) result[sid] = arr[0];
    });
    return result;
  }, [rfData, selectedSystems, systemIds]);

  const value: DFState = {
    rfData, systemIds, selectedSystems, wsStatus,
    toggleSystem, selectAll, clearSelection,
    filteredRecords, latestBySystem,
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
      toggleSystem: () => {},
      selectAll: () => {},
      clearSelection: () => {},
      filteredRecords: [],
      latestBySystem: {},
    };
  }
  return ctx;
}

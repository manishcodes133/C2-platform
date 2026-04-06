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

// ── Provider ──────────────────────────────────────────────────────────────────

export function DFProvider({ children }: { children: React.ReactNode }) {
  const [rfData, setRfData]               = useState<Record<string, RFRecord[]>>({});
  const [systemIds, setSystemIds]         = useState<string[]>([]);
  const [selectedSystems, setSelected]    = useState<string[]>([]);
  const [wsStatus, setWsStatus]           = useState<WsStatus>("connecting");

  const wsRef      = useRef<WebSocket | null>(null);
  const retryRef   = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef<RFRecord[]>([]);
  const flushRef   = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Debounced flush — batch state updates every 150ms ─────────────────────
  const flush = useCallback(() => {
    if (!pendingRef.current.length) return;
    const batch = pendingRef.current.splice(0);

    setRfData((prev) => {
      const next = { ...prev };
      const newIds: string[] = [];

      batch.forEach((rec) => {
        const sid = rec.system_id;
        if (!next[sid]) { next[sid] = []; newIds.push(sid); }
        const arr = [...next[sid]];

        if (rec.status === "OBSOLETE") {
          next[sid] = arr.filter((r) => r.id !== rec.id);
        } else {
          const idx = arr.findIndex((r) => r.id === rec.id);
          if (idx !== -1) arr[idx] = rec;
          else arr.unshift(rec);
          next[sid] = arr.slice(0, MAX_PER_SYSTEM);
        }
      });

      if (newIds.length) {
        setSystemIds((prev) => {
          const s = new Set(prev);
          newIds.forEach((id) => s.add(id));
          return [...s].sort();
        });
      }

      return next;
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
        const lines: string[] = event.data.split("\n").filter(Boolean);
        lines.forEach((line) => {
          const det = JSON.parse(line);
          const rec: RFRecord = {
            id:        det.id        ?? Date.now(),
            system_id: det.system_id ?? det.source_node ?? "UNKNOWN",
            freq:      det.freq      ?? det.frequency_hz ?? 0,
            power:     det.power     ?? det.power_dbm    ?? 0,
            snr:       det.snr       ?? 0,
            doa:       det.doa       ?? det.doa_azimuth_deg ?? 0,
            lat:       det.lat       ?? det.latitude  ?? 0,
            lon:       det.lon       ?? det.longitude ?? 0,
            status:    det.status,
            timestamp: det.timestamp ?? new Date().toISOString(),
          };
          pendingRef.current.push(rec);
        });

        // Debounce flush
        if (flushRef.current) clearTimeout(flushRef.current);
        flushRef.current = setTimeout(flush, 150);
      } catch { /* ignore parse errors */ }
    };

    ws.onerror = () => setWsStatus("offline");
    ws.onclose = () => {
      setWsStatus("offline");
      retryRef.current = setTimeout(connect, 3000);
    };
  }, [flush]);

  useEffect(() => {
    connect();
    return () => {
      wsRef.current?.close();
      if (retryRef.current) clearTimeout(retryRef.current);
      if (flushRef.current) clearTimeout(flushRef.current);
    };
  }, [connect]);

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

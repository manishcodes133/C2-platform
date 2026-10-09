import { getWsBaseUrl } from "../api/endpoints";
import { useState, useEffect, useCallback, useRef } from "react";
import { VehicleRecord, getLiveVehicles } from "../api/vehicles";

const POLL_INTERVAL_MS = 3000;
const WS_RECONNECT_DELAY_MS = 5000;

// ✅ CONFIG
const HISTORY_MS = 30000; // 30 sec trail
const MIN_DISTANCE = 0.00005; // ~5–10 meters (filters jitter)

export type VehicleWithTrail = VehicleRecord & {
  trail: Array<{ lat: number; lon: number }>;
};

type TrailPoint = {
  lat: number;
  lon: number;
  ts: number;
};

function resolveWsUrl(): string {
  const base = (import.meta as any).env?.VITE_API_BASE_URL as string | undefined;
  if (base && base.trim()) {
    return base.replace(/^http/, "ws") + "/ws/vehicles";
  }
  if (typeof window !== "undefined") {
    const proto = window.location.protocol === "https:" ? "wss" : "ws";
    return `${getWsBaseUrl()}/ws/vehicles`;
  }
  return `${getWsBaseUrl()}/ws/vehicles`;
}

// ✅ distance filter
function isFarEnough(a: TrailPoint, b: { lat: number; lon: number }) {
  return (
    Math.abs(a.lat - b.lat) > MIN_DISTANCE ||
    Math.abs(a.lon - b.lon) > MIN_DISTANCE
  );
}

export function useVehicleLiveData() {
  const [vehicles, setVehicles] = useState<VehicleWithTrail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);

  const trailsRef = useRef<Record<string, TrailPoint[]>>({});
  const wsRef = useRef<WebSocket | null>(null);
  const wsActiveRef = useRef(false);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ✅ CORE UPDATE LOGIC (FIXED)
  const applyUpdate = useCallback((data: VehicleRecord[]) => {
    const now = Date.now();

    data.forEach((v) => {
      if (v.lat == null || v.lon == null) return;

      const existing = trailsRef.current[v.asset_id] ?? [];
      const last = existing[existing.length - 1];

      // ✅ add only if moved enough
      if (!last || isFarEnough(last, v)) {
        const updated = [
          ...existing,
          { lat: v.lat, lon: v.lon, ts: now },
        ];

        // ✅ keep only last 30 sec
        trailsRef.current[v.asset_id] = updated.filter(
          (p) => now - p.ts <= HISTORY_MS
        );
      }
    });

    // ✅ map to UI format
    setVehicles(
      data
        .filter((v) => v.lat != null && v.lon != null)
        .map((v) => ({
          ...v,
          trail: (trailsRef.current[v.asset_id] ?? []).map((p) => ({
            lat: p.lat,
            lon: p.lon,
          })),
        }))
    );

    setLastRefresh(new Date());
    setError(null);
    setLoading(false);
  }, []);

  // ✅ HTTP fallback
  const fetchOnce = useCallback(async () => {
    if (wsActiveRef.current) return; // prevent duplicate updates

    try {
      const res = await getLiveVehicles();
      applyUpdate(res.data);
    } catch {
      setError("Failed to fetch vehicle data");
      setLoading(false);
    }
  }, [applyUpdate]);

  // ✅ WebSocket
  const connectWs = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.close();
    }

    const ws = new WebSocket(resolveWsUrl());
    wsRef.current = ws;

    ws.onopen = () => {
      wsActiveRef.current = true;

      // stop polling
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };

    ws.onmessage = (evt) => {
      try {
        const data: VehicleRecord[] = JSON.parse(evt.data);
        applyUpdate(data);
      } catch {
        // ignore bad frames
      }
    };

    ws.onerror = () => {
      wsActiveRef.current = false;
    };

    ws.onclose = () => {
      wsActiveRef.current = false;

      // restart polling
      if (!pollTimerRef.current) {
        pollTimerRef.current = setInterval(fetchOnce, POLL_INTERVAL_MS);
      }

      // reconnect WS
      setTimeout(connectWs, WS_RECONNECT_DELAY_MS);
    };
  }, [applyUpdate, fetchOnce]);

  useEffect(() => {
    fetchOnce();

    pollTimerRef.current = setInterval(fetchOnce, POLL_INTERVAL_MS);

    connectWs();

    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, [fetchOnce, connectWs]);

  return {
    vehicles,
    loading,
    error,
    lastRefresh,
    refetch: fetchOnce,
  };
}
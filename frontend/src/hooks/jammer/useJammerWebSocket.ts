import { getWsBaseUrl } from "../../api/endpoints";
/**
 * useJammerWebSocket.ts
 * Connects to /ws/jammer/live and streams live telemetry.
 * Auto-reconnects on disconnect with exponential backoff.
 *
 * WebSocket target: the FastAPI backend (default :8000), NOT the Vite dev
 * server (:3000). Configured via VITE_WS_URL env var or falls back to
 * the same host/port as the API (works in production behind a reverse proxy).
 */

import { useEffect, useRef, useState, useCallback } from "react";

export interface ThreatBlip {
  id: string;
  angle: number;
  distance: number;
  threat_level: "LOW" | "MEDIUM" | "HIGH"| "CRITICAL"
}

export interface LiveMetrics {
  total_interference: number;
  noise_floor: number;
  snr_degradation: number;
  threat_suppression: number;
}

export interface JammerTelemetry {
  tick: number;
  timestamp: string;
  waveform: number[];
  spectrum: number[];
  threats: ThreatBlip[];
  sweep_angle: number;
  power_output: number;
  system_temp: number;
  uptime_seconds: number;
  metrics: LiveMetrics;
}

/**
 * Resolve the WebSocket base URL.
 *
 * Priority:
 *  1. VITE_WS_URL env var  (e.g. getWsBaseUrl())
 *  2. In development (Vite port 5173 / 3000): rewrite to :8000
 *  3. In production (same origin): use window.location.host as-is
 */
function resolveWsUrl(): string {
  // Explicit override via env
  const envUrl = (import.meta as any).env?.VITE_WS_URL as string | undefined;
  if (envUrl) return `${envUrl}/ws/jammer/live`;

  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  const host = window.location.host;

  // Vite dev server runs on 3000 or 5173 — backend is on 8000
  const devPorts = ["3000", "5173", "4173"];
  const currentPort = window.location.port;
  if (devPorts.includes(currentPort)) {
    return `${getWsBaseUrl()}/ws/jammer/live`;
  }

  // Production: same origin (reverse proxy forwards /ws/* to backend)
  return `${proto}://${host}/ws/jammer/live`;
}

const WS_URL = resolveWsUrl();
const MAX_BACKOFF_MS = 16000;

export function useJammerWebSocket() {
  const [telemetry, setTelemetry] = useState<JammerTelemetry | null>(null);
  const [connected, setConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const backoffRef = useRef(500);
  const mountedRef = useRef(true);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const connect = useCallback(() => {
    if (!mountedRef.current) return;

    // Close any existing socket before opening a new one
    if (wsRef.current && wsRef.current.readyState < WebSocket.CLOSING) {
      wsRef.current.onclose = null; // prevent reconnect loop from old socket
      wsRef.current.close();
    }

    try {
      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!mountedRef.current) { ws.close(); return; }
        setConnected(true);
        backoffRef.current = 500; // reset backoff on successful connect
      };

      ws.onmessage = (evt) => {
        if (!mountedRef.current) return;
        try {
          const data = JSON.parse(evt.data as string) as JammerTelemetry;
          // Validate shape before setting — prevents crashes from malformed frames
          if (data && typeof data.tick === "number") {
            setTelemetry(data);
          }
        } catch {
          // malformed frame — ignore silently
        }
      };

      ws.onclose = () => {
        if (!mountedRef.current) return;
        setConnected(false);
        const delay = backoffRef.current;
        backoffRef.current = Math.min(backoffRef.current * 2, MAX_BACKOFF_MS);
        timerRef.current = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        // onerror is always followed by onclose — let onclose handle reconnect
        ws.close();
      };
    } catch {
      // WebSocket constructor threw (e.g. invalid URL) — retry with backoff
      timerRef.current = setTimeout(connect, backoffRef.current);
    }
  }, []); // stable — no deps needed

  useEffect(() => {
    mountedRef.current = true;
    connect();
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      if (wsRef.current) {
        wsRef.current.onclose = null; // prevent reconnect on intentional close
        wsRef.current.close();
      }
    };
  }, [connect]);

  return { telemetry, connected };
}

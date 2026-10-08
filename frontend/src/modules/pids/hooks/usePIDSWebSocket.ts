/**
 * usePIDSWebSocket
 * ================
 * Mirrors the pattern used by `useVMSWebSocket` in the VMS module.
 * Opens a single connection to `/api/pids/ws`, auto-reconnects on close,
 * and hands every envelope to the caller as a strongly typed event.
 *
 * Envelope format (see backend/app/modules/pids/websocket.py):
 *   { "type": "pids.alarm.raised", "payload": { ... } }
 */

import { useCallback, useEffect, useRef, useState } from "react";

export type PIDSWebSocketEventType =
  | "pids.alarm.raised"
  | "pids.alarm.cleared"
  | "pids.alarm.acknowledged"
  | "pids.alarm.history"
  | "pids.device.comm_stat"
  | "pids.communication.changed"
  | "pids.device.registered"
  | "pids.device.updated"
  | "pids.device.db_version"
  | "pids.device.devc_smry"
  | "pids.device.devc_type"
  | "pids.nm.connected"
  | "pids.nm.disconnected";

export interface PIDSWebSocketEvent {
  type: PIDSWebSocketEventType | string;
  payload: Record<string, any>;
}

interface UsePIDSWebSocketOptions {
  autoConnect?: boolean;
  reconnectDelay?: number;
  maxEvents?: number;
  onMessage?: (evt: PIDSWebSocketEvent) => void;
}

interface UsePIDSWebSocketResult {
  events: PIDSWebSocketEvent[];
  latest: PIDSWebSocketEvent | null;
  connected: boolean;
  connect: () => void;
  disconnect: () => void;
  clearEvents: () => void;
}

function buildWsUrl(): string {
  const configuredBaseUrl = (import.meta as any).env?.VITE_API_BASE_URL as
    | string
    | undefined;

  let httpBase: string;
  if (configuredBaseUrl && configuredBaseUrl.trim().length > 0) {
    httpBase = configuredBaseUrl;
  } else if (typeof window !== "undefined") {
    httpBase = `${window.location.protocol}//${window.location.hostname}:8000`;
  } else {
    httpBase = "http://localhost:8000";
  }

  const wsProto = httpBase.startsWith("https") ? "wss" : "ws";
  const withoutProto = httpBase.replace(/^https?:\/\//, "");
  return `${wsProto}://${withoutProto}/api/pids/ws`;
}

export function usePIDSWebSocket(
  options: UsePIDSWebSocketOptions = {},
): UsePIDSWebSocketResult {
  const {
    autoConnect = true,
    reconnectDelay = 3000,
    maxEvents = 200,
  } = options;

  const [events, setEvents] = useState<PIDSWebSocketEvent[]>([]);
  const [latest, setLatest] = useState<PIDSWebSocketEvent | null>(null);
  const [connected, setConnected] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectRef = useRef<number | null>(null);
  const shouldReconnectRef = useRef<boolean>(true);
  
  const onMessageRef = useRef(options.onMessage);
  useEffect(() => {
    onMessageRef.current = options.onMessage;
  }, [options.onMessage]);

  const disconnect = useCallback(() => {
    shouldReconnectRef.current = false;
    if (reconnectRef.current !== null) {
      window.clearTimeout(reconnectRef.current);
      reconnectRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setConnected(false);
  }, []);

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;
    shouldReconnectRef.current = true;

    try {
      const ws = new WebSocket(buildWsUrl());
      wsRef.current = ws;

      ws.onopen = () => setConnected(true);

      ws.onmessage = (evt) => {
        try {
          const data = JSON.parse(evt.data) as PIDSWebSocketEvent;
          
          if (onMessageRef.current) {
            onMessageRef.current(data);
          }
          
          setLatest(data);
          setEvents((prev) => {
            const next = [data, ...prev];
            return next.length > maxEvents ? next.slice(0, maxEvents) : next;
          });
        } catch {
          /* ignore malformed frame */
        }
      };

      ws.onclose = () => {
        setConnected(false);
        wsRef.current = null;
        if (shouldReconnectRef.current) {
          reconnectRef.current = window.setTimeout(connect, reconnectDelay);
        }
      };

      ws.onerror = () => {
        try {
          ws.close();
        } catch {
          /* noop */
        }
      };
    } catch {
      /* browser refused the connection; will retry via timeout */
      if (shouldReconnectRef.current) {
        reconnectRef.current = window.setTimeout(connect, reconnectDelay);
      }
    }
  }, [maxEvents, reconnectDelay]);

  const clearEvents = useCallback(() => setEvents([]), []);

  useEffect(() => {
    if (autoConnect) {
      connect();
    } else {
      disconnect();
    }
    return () => {
      disconnect();
    };
  }, [autoConnect, connect, disconnect]);

  return { events, latest, connected, connect, disconnect, clearEvents };
}

export default usePIDSWebSocket;

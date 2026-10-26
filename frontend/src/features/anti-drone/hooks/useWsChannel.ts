import { getWsBaseUrl } from "../../../api/endpoints";
/**
 * useWsChannel — generic WebSocket channel hook
 * Handles: connect, reconnect, heartbeat pong, message parsing.
 * Used by any component that needs a raw message stream from a channel.
 *
 * Usage:
 *   const { messages, status } = useWsChannel("/ws/radar/tracks", enabled);
 */
import { useCallback, useEffect, useRef, useState } from "react";

export type WsStatus = "offline" | "connecting" | "live" | "error";

const WS_BASE = (typeof window !== "undefined" && window.location.hostname !== "localhost")
  ? getWsBaseUrl()
  : getWsBaseUrl();

const RECONNECT_DELAY_MS = 3000;
const MAX_MESSAGES       = 500;

export function useWsChannel<T = Record<string, unknown>>(
  path: string,
  enabled = true,
  onMessage?: (msg: T) => void,
) {
  const [messages, setMessages] = useState<T[]>([]);
  const [status, setStatus]     = useState<WsStatus>("offline");
  const wsRef    = useRef<WebSocket | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cbRef    = useRef(onMessage);
  cbRef.current  = onMessage;

  const connect = useCallback(() => {
    if (!enabled) return;
    setStatus("connecting");
    const ws = new WebSocket(`${WS_BASE}${path}`);
    wsRef.current = ws;

    ws.onopen  = () => setStatus("live");
    ws.onerror = () => setStatus("error");
    ws.onclose = () => {
      setStatus("offline");
      if (enabled) retryRef.current = setTimeout(connect, RECONNECT_DELAY_MS);
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data as string) as T & { type?: string };
        // Respond to server pings
        if ((msg as Record<string, unknown>).type === "ping") {
          ws.send("pong");
          return;
        }
        // Skip connection ack
        if ((msg as Record<string, unknown>).type === "connected") return;

        cbRef.current?.(msg);
        setMessages((prev) => [msg, ...prev].slice(0, MAX_MESSAGES));
      } catch { /* ignore parse errors */ }
    };
  }, [enabled, path]);

  useEffect(() => {
    if (enabled) {
      connect();
    } else {
      wsRef.current?.close();
      setStatus("offline");
      setMessages([]);
    }
    return () => {
      wsRef.current?.close();
      if (retryRef.current) clearTimeout(retryRef.current);
    };
  }, [enabled, connect]);

  const send = useCallback((data: unknown) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(typeof data === "string" ? data : JSON.stringify(data));
    }
  }, []);

  return { messages, status, send };
}

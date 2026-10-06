import type { PopupSocketEvent } from "../../../types/mapPopup";

/**
 * Dedicated listener on the shared /ws/alerts feed for the map pop-up.
 *
 * alertSocket.ts is deliberately left untouched: it drops alert_acknowledged and
 * tracking_alert before any consumer can see them and never reconnects. This
 * socket reads the same broadcast, reconnects with backoff, and turns messages
 * into the few signals the pop-up needs. A rule's notify action arrives as a
 * rule_alert message; it is surfaced as a toast only (never a map pop-up — the
 * alert a rule creates arrives separately as alert_created and is handled there).
 */

const resolveUrl = (): string => {
  const token =
    localStorage.getItem("token") ||
    localStorage.getItem("access_token") ||
    localStorage.getItem("authToken") ||
    "";
  const query = token ? `?token=${encodeURIComponent(token)}` : "";
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.hostname}:8000/ws/alerts${query}`;
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;

const CLOSING_EVENTS = new Set(["alert_acknowledged", "alert_in_progress", "alert_cleared"]);

export const parsePopupMessage = (raw: string): PopupSocketEvent | null => {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(data)) return null;

  if (data.type === "tracking_alert") {
    return { kind: "tracking_alert", severity: typeof data.severity === "string" ? data.severity : null };
  }
  if (data.type === "rule_alert") {
    const alert = isRecord(data.alert) ? data.alert : null;
    if (!alert) return null;
    const title = typeof alert.title === "string" ? alert.title : "";
    const message = typeof alert.message === "string" && alert.message ? alert.message : null;
    if (!title && !message) return null;
    return {
      kind: "rule_alert",
      alertId: typeof alert.id === "string" ? alert.id : null,
      title: title || (message as string),
      message: title ? message : null,
      severity: typeof alert.severity === "string" ? alert.severity : "LOW",
    };
  }

  const event = data.event;
  if (event === "alert_created") {
    const severity = isRecord(data.alert) && typeof data.alert.severity === "string" ? data.alert.severity : null;
    return { kind: "alert_created", severity };
  }
  if (typeof event === "string" && CLOSING_EVENTS.has(event) && isRecord(data.alert)) {
    const id = data.alert.id;
    if (typeof id === "string") return { kind: "closed", alertId: id };
  }
  return null;
};

export interface PopupSocketHandle {
  close: () => void;
}

export const connectPopupSocket = (onEvent: (e: PopupSocketEvent) => void): PopupSocketHandle => {
  let socket: WebSocket | null = null;
  let stopped = false;
  let attempts = 0;
  let retryTimer: number | undefined;
  let everOpened = false;

  const open = () => {
    if (stopped) return;
    const ws = new WebSocket(resolveUrl());
    socket = ws;

    ws.onopen = () => {
      attempts = 0;
      // A reconnect may have missed messages — ask for a full rebuild.
      if (everOpened) onEvent({ kind: "reconnected" });
      everOpened = true;
    };
    ws.onmessage = (msg: MessageEvent<string>) => {
      const parsed = parsePopupMessage(String(msg.data));
      if (parsed) onEvent(parsed);
    };
    ws.onclose = () => {
      if (stopped) return;
      attempts += 1;
      retryTimer = window.setTimeout(open, Math.min(1000 * 2 ** attempts, 15000));
    };
    ws.onerror = () => ws.close();
  };

  open();

  return {
    close: () => {
      stopped = true;
      window.clearTimeout(retryTimer);
      if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
        socket.close();
      }
    },
  };
};

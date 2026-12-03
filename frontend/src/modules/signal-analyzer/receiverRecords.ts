import type { ReceiverLocation, ReceiverLocationResponse } from "../../services/receiverLocationService";

const ONLINE = new Set(["ONLINE", "CONNECTED"]);
const OFFLINE = new Set(["OFFLINE", "DISCONNECTED"]);

/** A finite number within [-limit, limit], or null. Numeric strings are accepted; anything else is not a position. */
function coordinate(value: unknown, limit: number): number | null {
  if (value === null || value === undefined || (typeof value === "string" && !value.trim())) return null;
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  return Number.isFinite(number) && Math.abs(number) <= limit ? number : null;
}

/** ONLINE or OFFLINE only when the backend says so; any other or missing value is UNKNOWN. */
function receiverStatus(status: unknown, connectionStatus: unknown): ReceiverLocation["status"] {
  for (const value of [connectionStatus, status]) {
    const text = typeof value === "string" ? value.trim().toUpperCase() : "";
    if (ONLINE.has(text)) return "ONLINE";
    if (OFFLINE.has(text)) return "OFFLINE";
  }
  return "UNKNOWN";
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** Normalise the API response once, so both receiver cards read the same validated records. */
export function normalizeReceivers(data: unknown): ReceiverLocation[] {
  if (!Array.isArray(data)) return [];
  const byId = new Map<string, ReceiverLocation>();
  for (const raw of data as ReceiverLocationResponse[]) {
    if (!raw || typeof raw !== "object" || raw.id === null || raw.id === undefined || String(raw.id) === "") continue;
    const id = String(raw.id);
    let latitude = coordinate(raw.latitude, 90);
    let longitude = coordinate(raw.longitude, 180);
    // A position needs both values; half a coordinate is not a location.
    if (latitude === null || longitude === null) latitude = longitude = null;
    // The same id is one receiver: a later entry replaces the earlier one instead of duplicating it.
    byId.set(id, {
      id,
      name: text(raw.name),
      receiver_type: text(raw.receiver_type),
      latitude,
      longitude,
      status: receiverStatus(raw.status, raw.connection_status),
      last_seen: text(raw.last_seen),
    });
  }
  return [...byId.values()];
}

export function hasMapPosition(receiver: ReceiverLocation): receiver is ReceiverLocation & { latitude: number; longitude: number } {
  return receiver.latitude !== null && receiver.longitude !== null;
}

/** Shown by both receiver-location cards when no receiver qualifies. */
export const NO_RECEIVER_LOCATIONS_TEXT = "No actual receiver locations available yet.";

/**
 * The receivers both location cards show: those the backend returned with a valid position.
 * The backend decides which positions are genuine; this only enforces that a listed receiver can be plotted,
 * so the map and the list always show the same receivers. Receivers without a position are not listed.
 */
export function eligibleReceivers(data: unknown): ReceiverLocation[] {
  return normalizeReceivers(data).filter(hasMapPosition);
}

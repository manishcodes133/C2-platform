import type { FieldSchemaEntry } from "../../../types/ruleEngine";

/** Realistic example values for payload keys we know about. Keyed by the
 * part after "payload."; anything not listed falls back to a type default. */
const KNOWN_PAYLOAD_VALUES: Record<string, unknown> = {
  alert_id: "test-alert-1",
  alert_type: "PIDS_ALARM",
  alert_name: "Test alert",
  severity: "HIGH",
  description: "Test event",
  module: "PIDS",
  asset_id: "test-asset-1",
  latitude: 28.4647,
  longitude: 77.0789,
  reason: "unknown_face",
  user_id: "test-user-1",
  door_id: "test-door-1",
  confidence: 0.92,
  camera_id: "test-camera-1",
  zone: "Zone A",
};

function placeholderFor(type: string): unknown {
  if (type === "number") return 0;
  if (type === "boolean") return false;
  if (type === "datetime") return new Date().toISOString();
  return "";
}

/** Builds a sample test event: payload keys come from the event-specific
 * fields the schema lists for this trigger (e.g. "payload.reason"), with a
 * realistic example value where the key is known. */
export function buildSampleEvent(triggerEvent: string, fields: FieldSchemaEntry[]): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const f of fields) {
    if (f.path.startsWith("payload.")) {
      const key = f.path.slice("payload.".length);
      const known = KNOWN_PAYLOAD_VALUES[key];
      // Only trust a known value when its JS type matches the schema type.
      const knownFits = known !== undefined && (f.type !== "number" || typeof known === "number");
      payload[key] = knownFits ? known : placeholderFor(f.type);
    }
  }
  return {
    id: "test-event",
    type: triggerEvent,
    source: "test",
    building_id: null,
    floor_id: null,
    device_id: null,
    payload,
  };
}

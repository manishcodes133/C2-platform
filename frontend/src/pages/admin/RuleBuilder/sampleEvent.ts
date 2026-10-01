import type { FieldSchemaEntry } from "../../../types/ruleEngine";

function placeholderFor(type: string): unknown {
  if (type === "number") return 0;
  if (type === "boolean") return false;
  if (type === "datetime") return new Date().toISOString();
  return "";
}

/** Builds a skeleton test event: payload keys come from the event-specific
 * fields the schema lists for this trigger (e.g. "payload.reason"). */
export function buildSampleEvent(triggerEvent: string, fields: FieldSchemaEntry[]): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const f of fields) {
    if (f.path.startsWith("payload.")) {
      payload[f.path.slice("payload.".length)] = placeholderFor(f.type);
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

import type { FieldSchemaEntry } from "../../../types/ruleEngine";

/** Realistic example values for payload keys, mirroring what the real sources
 * put on their events (engine/normalizers.py). Keyed by the part after
 * "payload."; anything not listed falls back to a type default. */
const KNOWN_PAYLOAD_VALUES: Record<string, unknown> = {
  // access / face events
  employee_name: "Test Employee",
  employee_code: "EMP001",
  door_name: "Main Door",
  zone_name: "Lobby",
  device_name: "Reader 1",
  method: "FACE",
  // alert.created
  alert_id: "test-alert-1",
  alert_type: "PIDS",
  alert_name: "Test alert",
  severity: "HIGH",
  description: "Test event",
  module: "PIDS",
  asset_id: "test-asset-1",
  latitude: 28.4647,
  longitude: 77.0789,
};

/** Values that depend on the event type (the result code and the reason). */
const EVENT_PAYLOAD_VALUES: Record<string, Record<string, unknown>> = {
  "access.granted": { result: "GRANTED" },
  "access.denied": { result: "DENIED", reason: "access_denied" },
  "access.forced": { result: "FORCED" },
  "access.tailgate": { result: "TAILGATE" },
  "face.intruder_detected": { result: "DENIED", reason: "unknown_face" },
  "device.offline": {},
  // A camera alert received over MQTT: ANPR with a violation (the other
  // examples are in sampleVariants below).
  "vms.event": {
    event_type: "ANPR_DETECTED",
    severity: "HIGH",
    title: "Camera Alert - ANPR",
    description: "ANPR detected",
    camera_id: "3f2b8c1e-5d4a-4e7b-9c10-2a6f8d9e0b11",
    camera_name: "Anpr_test",
    status: "online",
    latitude: 28.4647,
    longitude: 77.0789,
    raw_event_name: "ANPR",
    task_name: "CUSTOM_TASK",
    plate_number: "DL3SED3857",
    speed_violated: true,
    no_helmet: false,
    no_seat_belt: false,
    red_light_violated: false,
    wrong_direction: false,
    tripple_riding: false,
  },
};

/** The `source` each real producer stamps on its events. */
const EVENT_SOURCE: Record<string, string> = {
  "access.granted": "facechk",
  "access.denied": "facechk",
  "access.forced": "facechk",
  "access.tailgate": "facechk",
  "face.intruder_detected": "facechk",
  "device.offline": "access_control_sync",
  "alert.created": "alert_service",
  "vms.event": "vms_mqtt",
};

function placeholderFor(type: string): unknown {
  if (type === "number") return 0;
  if (type === "boolean") return false;
  if (type === "datetime") return new Date().toISOString();
  return "";
}

export interface SampleVariant {
  label: string;
  event: Record<string, unknown>;
}

/** Ready-made examples for events that come in several flavours (today: camera
 * alerts). Each is a full sample event built from the same schema fields. */
export function sampleVariants(triggerEvent: string, fields: FieldSchemaEntry[]): SampleVariant[] {
  if (triggerEvent !== "vms.event") return [];
  const base = buildSampleEvent(triggerEvent, fields);
  const withPayload = (changes: Record<string, unknown>) => ({
    ...base,
    payload: { ...(base.payload as Record<string, unknown>), ...changes },
  });
  return [
    { label: "ANPR with a violation (speed)", event: base },
    {
      label: "ANPR, no violation",
      event: withPayload({ speed_violated: false, plate_number: "HR26DK8337" }),
    },
    {
      label: "Person Fallen",
      event: withPayload({
        event_type: "PERSON_FALLEN",
        severity: "MEDIUM",
        title: "Camera Alert - Person_Fallen",
        description: "Person fallen detected",
        camera_name: "Device_6",
        raw_event_name: "Person_Fallen",
        task_name: "PERSON_STATE_DETECTION",
        plate_number: "",
        speed_violated: false,
      }),
    },
  ];
}

/** Builds a sample test event: payload keys come from the event-specific
 * fields the schema lists for this trigger, with a realistic example value
 * where the key is known. `type` is always the trigger's own event. */
export function buildSampleEvent(triggerEvent: string, fields: FieldSchemaEntry[]): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  const forEvent = EVENT_PAYLOAD_VALUES[triggerEvent] ?? {};
  for (const f of fields) {
    if (f.path.startsWith("payload.")) {
      const key = f.path.slice("payload.".length);
      const known = key in forEvent ? forEvent[key] : KNOWN_PAYLOAD_VALUES[key];
      // Only trust a known value when its JS type matches the schema type.
      const knownFits = known !== undefined && (f.type !== "number" || typeof known === "number");
      payload[key] = knownFits ? known : placeholderFor(f.type);
    }
  }
  return {
    id: "test-event",
    type: triggerEvent,
    source: EVENT_SOURCE[triggerEvent] ?? "test",
    building_id: null,
    floor_id: null,
    device_id: null,
    payload,
  };
}

/**
 * alertTitle.ts
 * =============
 * Shared utility for resolving a human-readable alert title from raw backend data.
 *
 * Priority order (first non-empty, non-transport value wins):
 *   1. eventName
 *   2. alertType
 *   3. message / description
 *   4. "VMS Alert" (fallback)
 *
 * Transport / implementation identifiers are NEVER shown to operators:
 *   MQTT_ALERT, MQTT, WEBSOCKET, REST, TCP, and similar low-level tokens.
 */

/** Tokens that are transport/implementation details and must never be operator-visible. */
const TRANSPORT_TOKENS = new Set([
  "MQTT_ALERT",
  "MQTT",
  "WEBSOCKET",
  "WEBSOCKET_ALERT",
  "REST",
  "REST_ALERT",
  "TCP",
  "TCP_ALERT",
  "HTTP",
  "HTTP_ALERT",
  "AMQP",
  "AMQP_ALERT",
  "UNKNOWN",
  "UNKNOWN_ALERT",
  "ALARM_DEFINITION",
  "ALARM",
  "SYSTEM_ALARM",
]);

/**
 * Returns true if the given string is a transport/implementation identifier
 * that must never be displayed to operators.
 */
export function isTransportIdentifier(value: string | null | undefined): boolean {
  if (!value) return true;
  const normalized = value.trim().toUpperCase().replace(/[\s\-]/g, "_");
  if (TRANSPORT_TOKENS.has(normalized)) return true;
  if (normalized === "ALARM_DEFINITION") return true;
  // Detect compound transport titles like "MQTT Alert on client1/alerts"
  if (TRANSPORT_TITLE_PATTERN.test(value.trim())) return true;
  return false;
}

/**
 * Pattern that matches titles exposing transport/topic details:
 *   - "MQTT Alert on <topic>"
 *   - "MQTT <anything> on <topic/path>"
 *   - titles containing MQTT topic paths (e.g. "client1/alerts")
 */
const TRANSPORT_TITLE_PATTERN = /^(MQTT|AMQP|WEBSOCKET|TCP|HTTP)\s+(Alert|Event|Message)\s+on\s+/i;

/**
 * Sanitises a candidate string:
 * - Returns the trimmed value if it's non-empty and not a transport identifier.
 * - Returns null otherwise.
 */
function sanitize(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (isTransportIdentifier(trimmed)) return null;
  return trimmed;
}

/**
 * Resolves a human-readable alert title from a raw backend alert/event object.
 *
 * Accepts an object with any combination of the following fields (all optional):
 *   - eventName   – semantic event name (e.g. "Motion Detected")
 *   - alertType   – classification label (e.g. "INTRUSION")
 *   - alert_name  – legacy backend field name for eventName
 *   - alert_type  – legacy backend field name for alertType
 *   - title       – pre-composed title field
 *   - message     – free-text message / description
 *   - description – free-text description
 *   - type        – raw event type (used only if not a transport token)
 *
 * @returns A meaningful, operator-safe title string.
 */
/**
 * Formats camelCase/PascalCase/snake_case raw keys into user-friendly labels.
 * E.g., PlateNumber -> Plate Number, wrong_direction -> Wrong Direction
 */
export function formatLabel(key: string): string {
  let result = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .trim();

  return result
    .split(/\s+/)
    .map(word => {
      const upper = word.toUpperCase();
      if (["ID", "VMS", "IP", "ANPR", "URL", "VM"].includes(upper)) {
        return upper;
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

/**
 * Automatically cleans up and normalizes raw alert types/titles.
 * E.g., ANPR -> ANPR Detected, DANGEROUS_DRIVING -> Dangerous Driving
 */
export function formatAlertTitle(value: string | null | undefined): string {
  if (!value) return "Security Alert";

  if (isTransportIdentifier(value)) {
    return "Security Alert";
  }

  const upper = value.trim().toUpperCase();
  if (upper === "ALARM DEFINITION" || upper === "ALARM" || upper === "SYSTEM ALARM") {
    return "Security Alert";
  }

  let cleanValue = value
    .replace(/_DETECTED$/i, '')
    .replace(/_DETECTION$/i, '')
    .replace(/_EVENT$/i, '')
    .replace(/_ALERT$/i, '')
    .replace(/\s+DETECTED$/i, '')
    .replace(/\s+DETECTION$/i, '')
    .replace(/\s+EVENT$/i, '')
    .replace(/\s+ALERT$/i, '')
    .trim();

  let label = formatLabel(cleanValue);

  // If single word, append "Detected"
  if (!label.includes(" ")) {
    return `${label} Detected`;
  }

  return label;
}

export function resolveAlertTitle(alert: {
  eventName?: string | null;
  alertType?: string | null;
  alert_name?: string | null;
  alert_type?: string | null;
  title?: string | null;
  message?: string | null;
  description?: string | null;
  type?: string | null;
}): string {
  // 1. eventName / alert_name
  const fromEventName = sanitize(alert.eventName) ?? sanitize(alert.alert_name);
  if (fromEventName) return formatAlertTitle(fromEventName);

  // 2. alertType / alert_type  (skip pure transport tokens)
  const fromAlertType = sanitize(alert.alertType) ?? sanitize(alert.alert_type);
  if (fromAlertType) return formatAlertTitle(fromAlertType);

  // 3. pre-composed title field (if it's not a transport token)
  const fromTitle = sanitize(alert.title);
  if (fromTitle) return formatAlertTitle(fromTitle);

  // 4. raw type field (if it's not a transport token)
  const fromType = sanitize(alert.type);
  if (fromType) return formatAlertTitle(fromType);

  // 5. message / description (truncated to 80 chars so it stays readable)
  const rawMessage = alert.message ?? alert.description;
  if (rawMessage) {
    const trimmed = rawMessage.trim();
    if (trimmed) {
      return trimmed.length > 80 ? `${trimmed.slice(0, 80)}…` : trimmed;
    }
  }

  // 6. Final fallback — never expose transport identifiers
  return "VMS Alert";
}

/**
 * Convenience wrapper for the common AlertRecord shape returned by the
 * alerts REST API (src/api/alerts.ts → AlertRecord).
 */
export function resolveAlertRecordTitle(alert: {
  alert_name?: string | null;
  alert_type?: string | null;
  description?: string | null;
}): string {
  return resolveAlertTitle({
    alert_name: alert.alert_name,
    alert_type: alert.alert_type,
    description: alert.description,
  });
}

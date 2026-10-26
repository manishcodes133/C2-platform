/**
 * Mirrors backend/app/audit/router.py (AuditLogEntry / AuditLogPage) and the
 * query parameters of GET /api/audit-logs. Field names are snake_case on the
 * wire. The backend has already redacted secrets from `details`; the UI shows
 * it read-only and never tries to reveal anything.
 */

export type AuditActorType = "user" | "system";

export interface AuditLogEntry {
  id: number;
  timestamp: string | null;
  user_id: string | null;
  username: string | null;
  role: string | null;
  actor_type: AuditActorType;
  action: string | null;
  resource_type: string | null;
  resource_id: string | null;
  http_method: string | null;
  path: string | null;
  status_code: number | null;
  success: boolean;
  ip_address: string | null;
  user_agent: string | null;
  request_id: string | null;
  details: Record<string, unknown>;
}

export interface AuditLogPage {
  items: AuditLogEntry[];
  total: number;
  page: number;
  page_size: number;
}

/** GET /api/audit-logs/filters */
export interface AuditFilterOptions {
  actions: string[];
  resource_types: string[];
}

/** The filter form / URL state. Empty string means "not set". */
export interface AuditFilters {
  /** A user id (UUID) or a username fragment — sent as user_id or username. */
  user: string;
  action: string;
  resource_type: string;
  success: "" | "true" | "false";
  actor_type: "" | AuditActorType;
  /** yyyy-mm-dd, local time */
  start: string;
  end: string;
  q: string;
}

/** Query parameters accepted by GET /api/audit-logs and /export. */
export interface AuditLogQuery {
  user_id?: string;
  username?: string;
  action?: string;
  resource_type?: string;
  success?: boolean;
  actor_type?: AuditActorType;
  start?: string;
  end?: string;
  q?: string;
  page?: number;
  page_size?: number;
}

export interface AuditExportResult {
  blob: Blob;
  filename: string;
  /** Rows in the CSV (excluding the header). */
  rows: number;
  /** True when the backend cut the export at its row cap. */
  capped: boolean;
}

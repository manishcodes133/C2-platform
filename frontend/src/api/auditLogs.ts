import api from "./axios";
import type {
  AuditExportResult,
  AuditFilterOptions,
  AuditLogEntry,
  AuditLogPage,
  AuditLogQuery,
} from "../types/auditLog";

/**
 * Audit Log API client (read-only). Backed by /api/audit-logs, which is
 * admin-only — a non-admin gets 403. There is deliberately no create, update
 * or delete call here.
 */

export const listAuditLogs = (query: AuditLogQuery, signal?: AbortSignal) =>
  api.get<AuditLogPage>("/api/audit-logs", { params: query, signal });

export const getAuditLog = (id: number) => api.get<AuditLogEntry>(`/api/audit-logs/${id}`);

export const getAuditFilterOptions = () => api.get<AuditFilterOptions>("/api/audit-logs/filters");

/** Count CSV records (header excluded). The backend writes one record per
 * line (details are single-line JSON), terminated with CRLF. */
function countCsvRows(text: string): number {
  const lines = text.split(/\r?\n/).filter((line) => line.length > 0);
  return Math.max(0, lines.length - 1);
}

/**
 * Download the CSV for the given filters. `knownTotal` (the filtered total the
 * page last showed) lets us detect the backend's row cap even when the browser
 * cannot read the X-Audit-Export-Truncated header (it is not CORS-exposed):
 * fewer rows than the total means the export was cut.
 */
export async function exportAuditLogsCsv(
  query: Omit<AuditLogQuery, "page" | "page_size">,
  knownTotal: number | null
): Promise<AuditExportResult> {
  const res = await api.get<Blob>("/api/audit-logs/export", { params: query, responseType: "blob" });
  const text = await res.data.text();
  const rows = countCsvRows(text);
  const headerSaysTruncated = String(res.headers["x-audit-export-truncated"] ?? "").toLowerCase() === "true";
  const capped = headerSaysTruncated || (knownTotal !== null && rows < knownTotal);
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
  return { blob: res.data, filename: `audit-log-${stamp}.csv`, rows, capped };
}

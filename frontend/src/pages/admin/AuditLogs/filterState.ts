import type { AuditActorType, AuditFilters, AuditLogQuery } from "../../../types/auditLog";

export const EMPTY_FILTERS: AuditFilters = {
  user: "",
  action: "",
  resource_type: "",
  success: "",
  actor_type: "",
  start: "",
  end: "",
  q: "",
};

export const PAGE_SIZES = [25, 50, 100, 200] as const;
export const DEFAULT_PAGE_SIZE = 50;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value.trim());
}

/** URL keys. `user_id` / `username` are the two forms of the single "user" box. */
export function filtersFromParams(params: URLSearchParams): AuditFilters {
  const success = params.get("success");
  const actor = params.get("actor_type");
  return {
    user: params.get("user_id") ?? params.get("username") ?? "",
    action: params.get("action") ?? "",
    resource_type: params.get("resource_type") ?? "",
    success: success === "true" || success === "false" ? success : "",
    actor_type: actor === "user" || actor === "system" ? actor : "",
    start: params.get("start") ?? "",
    end: params.get("end") ?? "",
    q: params.get("q") ?? "",
  };
}

export function pagingFromParams(params: URLSearchParams): { page: number; pageSize: number } {
  const page = Number.parseInt(params.get("page") ?? "1", 10);
  const size = Number.parseInt(params.get("page_size") ?? String(DEFAULT_PAGE_SIZE), 10);
  return {
    page: Number.isFinite(page) && page >= 1 ? page : 1,
    pageSize: (PAGE_SIZES as readonly number[]).includes(size) ? size : DEFAULT_PAGE_SIZE,
  };
}

export function paramsFromState(filters: AuditFilters, page: number, pageSize: number): URLSearchParams {
  const params = new URLSearchParams();
  const user = filters.user.trim();
  if (user) params.set(isUuid(user) ? "user_id" : "username", user);
  if (filters.action) params.set("action", filters.action);
  if (filters.resource_type) params.set("resource_type", filters.resource_type);
  if (filters.success) params.set("success", filters.success);
  if (filters.actor_type) params.set("actor_type", filters.actor_type);
  if (filters.start) params.set("start", filters.start);
  if (filters.end) params.set("end", filters.end);
  if (filters.q.trim()) params.set("q", filters.q.trim());
  if (page > 1) params.set("page", String(page));
  if (pageSize !== DEFAULT_PAGE_SIZE) params.set("page_size", String(pageSize));
  return params;
}

export function filtersEqual(a: AuditFilters, b: AuditFilters): boolean {
  return (Object.keys(EMPTY_FILTERS) as (keyof AuditFilters)[]).every((key) => a[key].trim() === b[key].trim());
}

export function hasActiveFilters(filters: AuditFilters): boolean {
  return !filtersEqual(filters, EMPTY_FILTERS);
}

/** Local-day boundaries -> ISO instants for the API. */
function startOfDayIso(date: string): string | undefined {
  const d = new Date(`${date}T00:00:00`);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

function endOfDayIso(date: string): string | undefined {
  const d = new Date(`${date}T23:59:59.999`);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

export function queryFromFilters(filters: AuditFilters): Omit<AuditLogQuery, "page" | "page_size"> {
  const query: Omit<AuditLogQuery, "page" | "page_size"> = {};
  const user = filters.user.trim();
  if (user) {
    if (isUuid(user)) query.user_id = user;
    else query.username = user;
  }
  if (filters.action) query.action = filters.action;
  if (filters.resource_type) query.resource_type = filters.resource_type;
  if (filters.success) query.success = filters.success === "true";
  if (filters.actor_type) query.actor_type = filters.actor_type as AuditActorType;
  if (filters.start) query.start = startOfDayIso(filters.start);
  if (filters.end) query.end = endOfDayIso(filters.end);
  if (filters.q.trim()) query.q = filters.q.trim();
  return query;
}

export function errorMessage(err: unknown): { text: string; forbidden: boolean } {
  const response = (err as { response?: { status?: number; data?: { detail?: unknown } } })?.response;
  if (response?.status === 403) {
    return { text: "You do not have permission to view the audit log. It requires the Administrator role.", forbidden: true };
  }
  const detail = response?.data?.detail;
  if (typeof detail === "string") return { text: detail, forbidden: false };
  if (Array.isArray(detail)) return { text: "The filters were rejected by the server. Check the values and try again.", forbidden: false };
  const message = (err as { message?: string })?.message;
  return { text: message || "Failed to load the audit log.", forbidden: false };
}

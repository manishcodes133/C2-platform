import api from "./axios";

// ─── Type Definitions ────────────────────────────────────────────────────────

export interface ModuleMetadata {
  id: string;
  code: string;
  name: string;
  description: string;
  category: string;
  active_alert_types_count: number;
  total_alert_types_count: number;
}

export interface AlertSeverity {
  id: string;
  name: string;
  code: string;
  priority: number;
  color: string;
  description: string | null;
  is_active: boolean;
  created_at: string | null;
  updated_at: string | null;
  alert_types_count?: number;
}

export interface CreateSeverityRequest {
  name: string;
  code: string;
  priority: number;
  color: string;
  description?: string | null;
  is_active?: boolean;
}

export interface UpdateSeverityRequest {
  name?: string;
  code?: string;
  priority?: number;
  color?: string;
  description?: string | null;
  is_active?: boolean;
}

export interface AlertType {
  id: string;
  module_id: string;
  module_name?: string;
  name: string;
  code: string;
  description: string | null;
  severity_id: string;
  severity?: AlertSeverity | null;
  is_active: boolean;
  created_at: string | null;
  updated_at: string | null;
}

export interface CreateAlertTypeRequest {
  module_id: string;
  name: string;
  code: string;
  description?: string | null;
  severity_id: string;
  is_active?: boolean;
}

export interface UpdateAlertTypeRequest {
  module_id?: string;
  name?: string;
  code?: string;
  description?: string | null;
  severity_id?: string;
  is_active?: boolean;
}

export interface DeleteResponse {
  status: "deleted" | "deactivated";
  message: string;
}

// ─── API Methods ─────────────────────────────────────────────────────────────

/**
 * Fetch all canonical modules and their alert configuration summary.
 */
export const getAdminModules = () =>
  api.get<ModuleMetadata[]>("/api/admin/alert-management/modules");

/**
 * Fetch all alert severities sorted by priority (Critical=1, High=2, Medium=3, Low=4).
 */
export const getAdminSeverities = (include_inactive: boolean = true) =>
  api.get<AlertSeverity[]>("/api/admin/alert-management/severities", {
    params: { include_inactive },
  });

/**
 * Create a new alert severity definition.
 */
export const createAdminSeverity = (data: CreateSeverityRequest) =>
  api.post<AlertSeverity>("/api/admin/alert-management/severities", data);

/**
 * Retrieve a single alert severity by ID.
 */
export const getAdminSeverity = (id: string) =>
  api.get<AlertSeverity>(`/api/admin/alert-management/severities/${id}`);

/**
 * Update an existing alert severity definition.
 */
export const updateAdminSeverity = (id: string, data: UpdateSeverityRequest) =>
  api.put<AlertSeverity>(`/api/admin/alert-management/severities/${id}`, data);

/**
 * Delete or deactivate an alert severity.
 */
export const deleteAdminSeverity = (id: string, force_deactivate: boolean = false) =>
  api.delete<DeleteResponse>(`/api/admin/alert-management/severities/${id}`, {
    params: { force_deactivate },
  });

/**
 * Fetch alert types with optional module/severity/active filters.
 */
export const getAdminAlertTypes = (params?: {
  module_id?: string;
  severity_id?: string;
  include_inactive?: boolean;
}) =>
  api.get<AlertType[]>("/api/admin/alert-management/types", { params });

/**
 * Create a new module alert type.
 */
export const createAdminAlertType = (data: CreateAlertTypeRequest) =>
  api.post<AlertType>("/api/admin/alert-management/types", data);

/**
 * Retrieve a single alert type by ID.
 */
export const getAdminAlertType = (id: string) =>
  api.get<AlertType>(`/api/admin/alert-management/types/${id}`);

/**
 * Update an existing alert type.
 */
export const updateAdminAlertType = (id: string, data: UpdateAlertTypeRequest) =>
  api.put<AlertType>(`/api/admin/alert-management/types/${id}`, data);

export interface PredefinedAlertType {
  module_id: string;
  name: string;
  code: string;
  default_severity: string;
  description: string;
}

/**
 * Fetch predefined canonical alert types per module.
 */
export const getAdminPredefinedAlertTypes = (module_id?: string) =>
  api.get<Record<string, PredefinedAlertType[]>>(
    "/api/admin/alert-management/predefined-types",
    { params: module_id ? { module_id } : undefined }
  );

/**
 * Delete or deactivate an alert type.
 */
export const deleteAdminAlertType = (id: string, force_deactivate: boolean = false) =>
  api.delete<DeleteResponse>(`/api/admin/alert-management/types/${id}`, {
    params: { force_deactivate },
  });


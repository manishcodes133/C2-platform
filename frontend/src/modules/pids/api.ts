/**
 * PIDS API client.
 * All endpoints live under /api/pids and are served by
 * `backend/app/modules/pids/api/router.py`.
 */

import axios from "../../api/axios";

// ─── Domain types ────────────────────────────────────────────────────────────

export interface PIDSAlarmFilters {
  severity?: string;
  status?: string;
  category?: string;
  search?: string;
  asset_id?: string;
  zone_id?: string;
  start_time?: string;
  end_time?: string;
}

export type PIDSHealthStatus =
  | "healthy"
  | "warning"
  | "alarm"
  | "offline"
  | "maintenance";

export interface PIDSDevice {
  id: string;
  name: string;
  address: number;
  network_manager_id: number;
  device_type_code: number;
  model: string;
  family: string;
  status: PIDSHealthStatus;
  is_connected: boolean;
  side_a_fault: boolean;
  side_b_fault: boolean;
  zone_id: string | null;
  latitude: number | null;
  longitude: number | null;
  last_communication_at: string | null;
  last_alarm_at: string | null;
  db_version: number | null;
  diag_alarm_count: number;
  sensor_alarm_count: number;
  control_point_count: number;

  asset_id?: string;
}

export interface PIDSDeviceDetail extends PIDSDevice {
  extra_data: Record<string, unknown>;
  first_seen_at: string;
  last_seen_at: string;
  created_at: string;
  updated_at: string;
}

export interface PIDSDeviceListResponse {
  items: PIDSDevice[];
  meta: { total: number; limit: number; offset: number };
}

export type PIDSAlarmSeverity =
  | "CRITICAL"
  | "MAJOR"
  | "MINOR"
  | "WARNING"
  | "INFORMATION";

export type PIDSAlarmStatus = "ACTIVE" | "ACKNOWLEDGED" | "CLEARED";

export type PIDSAlarmCategory =
  | "SENSOR"
  | "TAMPER"
  | "DIAGNOSTIC"
  | "COMMUNICATION";

export interface PIDSAlarm {
  id: string;
  device_id: string;
  device_name: string;
  device_family: string;
  device_model: string;
  network_manager_id?: number;
  asset_id?: string;
  zone_id: string | null;
  zone_name: string | null;
  point: number;
  category: PIDSAlarmCategory;
  severity: PIDSAlarmSeverity;
  status: PIDSAlarmStatus;
  alarm_type: string;
  is_tamper: boolean;
  sdk_message_type: string | null;
  location_distance_m: number | null;
  location_side: string | null;
  latitude: number | null;
  longitude: number | null;
  altitude: number | null;
  acknowledged_by: string | null;
  acknowledged_at: string | null;
  raised_at: string;
  cleared_at: string | null;
}

export interface PIDSAlarmDetail extends PIDSAlarm {
  description: string | null;
  comment: string | null;
  payload: Record<string, unknown>;
  updated_at: string;
}

export interface PIDSAlarmListResponse {
  items: PIDSAlarm[];
  meta: { total: number; limit: number; offset: number };
}

export interface PIDSRecentHistoryEvent {
  id: string;
  alarm_id: string;
  event_type: "RAISED" | "CLEARED" | "ACKNOWLEDGED";
  at: string;
  device_id: string;
  device_name: string;
  device_model?: string;
  device_family?: string;
  network_manager_id?: number;
  asset_id?: string;
  point: number;
  category: string;
  alarm_type: string;
  severity: PIDSAlarmSeverity;
  detail: Record<string, unknown>;
}
export interface PIDSAlarmHistoryEntry {
  id: string;
  alarm_id: string;
  event_type: "RAISED" | "CLEARED" | "ACKNOWLEDGED";
  actor_id: string | null;
  at: string;
  detail: Record<string, unknown>;
}

export interface PIDSKPIStat {
  label: string;
  value: number | string;
  trend: "up" | "down" | "flat" | null;
  delta: number | null;
  tone: "healthy" | "warning" | "critical" | "neutral";
  tooltip?: string;
}

export interface PIDSDashboard {
  kpis: PIDSKPIStat[];
  healthy_sensors: number;
  offline_sensors: number;
  active_alarms: number;
  critical_alarms: number;
  total_devices: number;
  network_health: "healthy" | "warning" | "critical" | "offline";
  communication_status: string;
  last_sync_at: string | null;
  active_alarms_by_severity: Record<PIDSAlarmSeverity, number> | Record<string, number>;
  devices_by_family: Record<string, number>;
  devices_by_status: Record<string, number>;
}

export interface PIDSEventItem {
  id: string;
  at: string;
  event_type: string;
  network_manager_id: string;
  device_id: string | null;
  device_name: string | null;
  message: string | null;
  detail: Record<string, unknown>;
}

export interface PIDSEventListResponse {
  items: PIDSEventItem[];
  meta: { total: number; limit: number; offset: number };
}

export interface PIDSConnectionHealth {
  state: "connected" | "reconnecting" | "connecting" | "disconnected" | "disabled";
  host: string;
  port: number;
  unit_id: number;
  connected_since: string | null;
  last_frame_at: string | null;
  last_heartbeat_ack_at: string | null;
  reconnect_attempts: number;
  frames_received: number;
  frames_sent: number;
  parse_errors: number;
  last_error: string | null;
  nm_version: string | null;
}

export interface PIDSModuleHealth {
  module: "pids";
  enabled: boolean;
  connection: PIDSConnectionHealth;
  healthy_devices: number;
  offline_devices: number;
  total_devices: number;
  active_alarms: number;
}

export interface PIDSSensorHealthSample {
  id: string;
  device_id: string;
  at: string;
  is_connected: boolean;
  side_a_fault: boolean;
  side_b_fault: boolean;
  active_diag_count: number;
  active_sensor_count: number;
  status: PIDSHealthStatus;
  detail: Record<string, unknown>;
}

export interface PIDSTopologyNode {
  id: string;
  kind: "network_manager" | "device" | "zone";
  label: string;
  status: PIDSHealthStatus;
  detail: Record<string, unknown>;
  children: PIDSTopologyNode[];
}

export interface PIDSZone {
  id: string;
  name: string;
  description: string | null;
  geometry: Record<string, unknown> | null;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface PIDSConnectionConfig {
  enabled: boolean;
  host: string;
  unit_id: number;
  port: number;
  heartbeat_interval_seconds: number;
  connect_timeout_seconds: number;
}

// ─── Endpoints ───────────────────────────────────────────────────────────────

export const pidsDashboard = (asset_id?: string) => axios.get<PIDSDashboard>("/api/pids/dashboard", { params: { asset_id } });

export const pidsSync = (asset_ids?: string[]) =>
  axios.post<{ status: string; polled_runtimes: number }>("/api/pids/sync", null, {
    params: { asset_ids },
    paramsSerializer: { indexes: null },
  });

export const pidsDevices = (params?: {
  limit?: number;
  offset?: number;
  search?: string;
  status?: PIDSHealthStatus;
  model?: string;
  family?: string;
  zone_id?: string;
  asset_ids?: string[];
}) => axios.get<PIDSDeviceListResponse>("/api/pids/devices", { 
  params, 
  paramsSerializer: { indexes: null } 
});

export const pidsDevice = (id: string) =>
  axios.get<PIDSDeviceDetail>(`/api/pids/devices/${id}`);

export const pidsUpdateDevice = (
  id: string,
  patch: Partial<Pick<PIDSDeviceDetail, "name" | "latitude" | "longitude" | "zone_id"> & { extra_data: Record<string, unknown> }>,
) => axios.patch<PIDSDeviceDetail>(`/api/pids/devices/${id}`, patch);

export const pidsDeviceHealth = (id: string, limit = 100) =>
  axios.get<PIDSSensorHealthSample[]>(`/api/pids/devices/${id}/health`, {
    params: { limit },
  });

export const pidsAlarms = (params?: {
  limit?: number;
  offset?: number;
  status?: PIDSAlarmStatus;
  severity?: PIDSAlarmSeverity;
  category?: PIDSAlarmCategory;
  device_id?: string;
  search?: string;
  since?: string;
  until?: string;
  asset_ids?: string[];
}) => axios.get<PIDSAlarmListResponse>("/api/pids/alarms", { 
  params, 
  paramsSerializer: { indexes: null } 
});

export const pidsAlarm = (id: string) =>
  axios.get<PIDSAlarmDetail>(`/api/pids/alarms/${id}`);

export const pidsAlarmHistory = (id: string) =>
  axios.get<PIDSAlarmHistoryEntry[]>(`/api/pids/alarms/${id}/history`);

export const pidsRecentAlarmHistory = (limit: number = 20, asset_ids?: string[]) =>
  axios.get<PIDSRecentHistoryEvent[]>(`/api/pids/alarms/history/recent`, { 
    params: { limit, asset_ids },
    paramsSerializer: { indexes: null }
  });

export const pidsAckAlarm = (id: string, comment?: string) =>
  axios.post<PIDSAlarmDetail>(`/api/pids/alarm/${id}/ack`, { comment });

export const pidsEvents = (params?: {
  limit?: number;
  offset?: number;
  event_type?: string;
  device_id?: string;
  since?: string;
  until?: string;
  asset_ids?: string[];
}) => axios.get<PIDSEventListResponse>("/api/pids/events", { 
  params, 
  paramsSerializer: { indexes: null } 
});

export const pidsHealth = (asset_ids?: string[]) => axios.get<PIDSModuleHealth>("/api/pids/health", { params: { asset_ids }, paramsSerializer: { indexes: null } });
export const pidsTopology = (asset_ids?: string[]) => axios.get<PIDSTopologyNode>("/api/pids/topology", { params: { asset_ids }, paramsSerializer: { indexes: null } });
export const pidsZones = (asset_ids?: string[]) => axios.get<PIDSZone[]>("/api/pids/zones", { params: { asset_ids }, paramsSerializer: { indexes: null } });

export const pidsConfiguration = (asset_ids?: string[]) =>
  axios.get<PIDSConnectionConfig>("/api/pids/configuration", { params: { asset_ids }, paramsSerializer: { indexes: null } });

export const pidsUpdateConfiguration = (patch: { host?: string; unit_id?: number }, asset_ids?: string[]) =>
  axios.patch<PIDSConnectionConfig>("/api/pids/configuration", patch, { params: { asset_ids }, paramsSerializer: { indexes: null } });

// ─── Map Configuration ──────────────────────────────────────────────────────

export interface PIDSMapPointRead {
  id: string;
  point_number: number;
  latitude: number;
  longitude: number;
  altitude: number;
}

export interface PIDSMapPathRead {
  id: string;
  path_name: string;
  sequence_no: number;
  is_enabled: boolean;
  path_length_m: number;
  cumulative_start_m: number;
  cumulative_end_m: number;
  start_point: PIDSMapPointRead;
  end_point: PIDSMapPointRead;
}

export interface PIDSMapZoneRead {
  id: string;
  asset_id?: string;
  zone_number: number;
  name: string;
  total_length_m: number;
  paths: PIDSMapPathRead[];
}

export interface PIDSZoneUploadMetaRead {
  id: string;
  uploaded_at: string;
  total_zones: number;
  total_paths: number;
  total_points: number;
  filename: string | null;
  status: string;
  is_active: boolean;
  parse_logs?: string[];
}

export interface PIDSZoneUploadMetaListRead {
  id: string;
  uploaded_at: string;
  total_zones: number;
  total_paths: number;
  total_points: number;
  filename: string | null;
  status: string;
  is_active: boolean;
  parse_logs?: string[];
}

export interface MapConfigSummary {
  meta: PIDSZoneUploadMetaRead | null;
  zones: PIDSMapZoneRead[];
}

export const pidsMapConfig = (asset_ids?: string[] | null) =>
  axios.get<MapConfigSummary>("/api/pids/map-config", { params: { asset_ids }, paramsSerializer: { indexes: null } });

export const pidsUploadMapConfig = (file: File, asset_id?: string) => {
  const formData = new FormData();
  formData.append("file", file);
  return axios.post<MapConfigSummary>("/api/pids/map-config/upload", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    params: { asset_id },
  });
};

export const pidsActivateMapConfig = (id: string) =>
  axios.patch<void>(`/api/pids/map-config/uploads/${id}/active`);

export const pidsDeleteSpecificMapConfig = (id: string) =>
  axios.delete<void>(`/api/pids/map-config/uploads/${id}`);

export const pidsListMapConfigs = (asset_id?: string) =>
  axios.get<PIDSZoneUploadMetaListRead[]>("/api/pids/map-config/uploads", { params: { asset_id } });

export const uploadPidsZones = (file: File) => {
  const formData = new FormData();
  formData.append("file", file);
  return axios.post<PIDSZoneSyncResult>("/api/pids/map-zones/upload", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
};

export const getPidsZonesForAsset = (assetId: string) =>
  axios.get<PIDSMapZoneRecord[]>(`/api/pids/map-zones/${assetId}`);

export const createPidsZoneDirect = (
  assetId: string,
  zoneNumber: number,
  startLat: number, startLon: number,
  endLat: number, endLon: number,
  midPoints: [number, number][],
) =>
  axios.post<PIDSMapZoneRecord>(`/api/pids/map-zones/${assetId}/create`, {
    zone_number: zoneNumber,
    start_lat: startLat, start_lon: startLon,
    end_lat: endLat, end_lon: endLon,
    mid_points: midPoints,
  });

export const addPidsZonePoint = (zoneId: string, lat: number, lon: number) =>
  axios.post<PIDSMapZoneRecord>(`/api/pids/map-zones/${zoneId}/points`, { lat, lon });

export const updatePidsZonePoint = (pointId: string, lat: number, lon: number) =>
  axios.patch<PIDSMapZoneRecord>(`/api/pids/map-zones/points/${pointId}`, { lat, lon });

export const deletePidsZonePoint = (pointId: string) =>
  axios.delete<PIDSMapZoneRecord>(`/api/pids/map-zones/points/${pointId}`);

export const deletePidsZone = (zoneId: string) =>
  axios.delete(`/api/pids/map-zones/${zoneId}`);

export interface PIDSZoneSyncResult {
  matched: string[];
  unmatched: string[];
}

export interface PIDSMapPointRecord {
  id: string;
  latitude: number;
  longitude: number;
}

export interface PIDSMapPathRecord {
  id: string;
  sequence_no: number;
  start_point: PIDSMapPointRecord;
  end_point: PIDSMapPointRecord;
}

export interface PIDSMapZoneRecord {
  id: string;
  zone_number: number;
  paths: PIDSMapPathRecord[];
}
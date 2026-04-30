import axios from "./axios";

export interface TrackingUpdate {
  id: string;
  type: "asset" | "vehicle" | "person";
  lat: number;
  lon: number;
  speed?: number;
  heading?: number;
  altitude?: number;
  status?: string;
  battery?: number;
  fuel?: number;
  sos?: boolean;
  timestamp?: string;
  extra?: Record<string, unknown>;
}

export interface EntityRead {
  id: string;
  entity_id: string;
  category: string;
  name: string;
  sub_type?: string;
  status: string;
  lat?: number;
  lon?: number;
  speed: number;
  heading: number;
  altitude: number;
  battery?: number;
  fuel?: number;
  sos_active: boolean;
  extra: Record<string, unknown>;
  last_seen?: string;
}

export interface HistoryPoint {
  lat: number;
  lon: number;
  speed: number;
  heading: number;
  status?: string;
  recorded_at: string;
}

export interface GeoFenceCreate {
  name: string;
  fence_type: "restricted" | "safe" | "alert";
  lat: number;
  lon: number;
  radius_km: number;
}

export interface GeoFenceRead extends GeoFenceCreate {
  id: string;
  active: boolean;
  created_at?: string;
}

export interface AlertRead {
  id: string;
  entity_id: string;
  category: string;
  alert_type: string;
  severity: string;
  message: string;
  resolved: boolean;
  created_at?: string;
}

export interface AnalyticsSummary {
  total_entities: number;
  by_category: Record<string, number>;
  by_status: Record<string, number>;
  active_count: number;
  sos_count: number;
  alert_count: number;
  critical_alerts: number;
  avg_speed_kmh: number;
  overspeed_count: number;
}

// ── REST ──────────────────────────────────────────────────────────────────────

export const postTrackingUpdate = (payload: TrackingUpdate) =>
  axios.post("/tracking/update", payload);

export const postTrackingBatch = (payloads: TrackingUpdate[]) =>
  axios.post("/tracking/update/batch", payloads);

export const getEntities = (params?: { category?: string; status?: string; limit?: number }) =>
  axios.get<EntityRead[]>("/tracking/entities", { params });

export const getEntity = (entityId: string) =>
  axios.get<EntityRead>(`/tracking/${entityId}`);

export const getHistory = (entityId: string, params?: { limit?: number; since?: string }) =>
  axios.get<HistoryPoint[]>(`/tracking/${entityId}/history`, { params });

export const getAnalytics = () =>
  axios.get<AnalyticsSummary>("/tracking/analytics");

export const getHeatmap = (gridDeg = 0.01) =>
  axios.get<{ lat: number; lon: number; count: number }[]>("/tracking/heatmap", { params: { grid_deg: gridDeg } });

export const getAlerts = (params?: { severity?: string; limit?: number }) =>
  axios.get<AlertRead[]>("/tracking/alerts", { params });

export const resolveAlert = (alertId: string) =>
  axios.post(`/tracking/alerts/${alertId}/resolve`);

export const getFences = () =>
  axios.get<GeoFenceRead[]>("/tracking/fences");

export const createFence = (payload: GeoFenceCreate) =>
  axios.post<GeoFenceRead>("/tracking/fences", payload);

export const deleteFence = (fenceId: string) =>
  axios.delete(`/tracking/fences/${fenceId}`);

import api from "./axios";

export type GeofenceRecord = {
  id: string;
  name: string;
  description: string | null;
  zone_type: string;
  alert_on_entry: boolean;
  alert_on_exit: boolean;
  severity: string;
  is_active: boolean;
  created_at: string | null;
  boundary_geojson: string; // GeoJSON string of the polygon
};

export type GeofenceViolation = {
  id: string;
  geofence_id: string;
  geofence_name: string;
  asset_id: string;
  asset_name: string;
  violation_type: "ENTRY" | "EXIT";
  latitude: number;
  longitude: number;
  detected_at: string;
};

export type CreateGeofenceRequest = {
  name: string;
  description?: string;
  zone_type?: string;
  coordinates: number[][]; // [[lon, lat], ...]
  alert_on_entry?: boolean;
  alert_on_exit?: boolean;
  severity?: string;
};

export const getGeofences = (activeOnly = true) =>
  api.get<GeofenceRecord[]>("/tactical/geofences", { params: { active_only: activeOnly } });

export const createGeofence = (data: CreateGeofenceRequest) =>
  api.post<{ id: string; name: string }>("/tactical/geofences", data);

export const deleteGeofence = (id: string) =>
  api.delete(`/tactical/geofences/${id}`);

export const getGeofenceViolations = (params?: { geofence_id?: string; asset_id?: string; limit?: number }) =>
  api.get<GeofenceViolation[]>("/tactical/geofences/violations", { params });

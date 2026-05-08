import api from "./axios";

export type VehicleProfileRecord = {
  id: string;
  asset_id: string;
  vehicle_number: string;
  vehicle_type: string | null;
  manufacturer: string | null;
  model: string | null;
  fuel_type: string | null;
  crew_capacity: number | null;
  max_speed: number | null;
  imei_number: string | null;
  sim_number: string | null;
  status: string;
  created_at: string | null;
  updated_at: string | null;
};

export type VehicleWithProfile = {
  asset_id: string;
  name: string;
  type: string;
  status: string;
  latitude: number | null;
  longitude: number | null;
  speed_kmh: number | null;
  heading_deg: number | null;
  battery_pct: number | null;
  ignition: boolean | null;
  online: boolean;
  last_seen: string | null;
  profile: VehicleProfileRecord | null;
};

export type VehicleProfileCreate = {
  asset_id: string;
  vehicle_number: string;
  vehicle_type?: string;
  manufacturer?: string;
  model?: string;
  fuel_type?: string;
  crew_capacity?: number;
  max_speed?: number;
  imei_number?: string;
  sim_number?: string;
  status?: string;
};

export type VehicleProfileUpdate = Omit<VehicleProfileCreate, "asset_id">;

export const getVehicleProfiles = () =>
  api.get<VehicleProfileRecord[]>("/vehicle-profiles/");

export const getVehiclesWithTelemetry = () =>
  api.get<VehicleWithProfile[]>("/vehicle-profiles/with-telemetry");

export const createVehicleProfile = (data: VehicleProfileCreate) =>
  api.post<VehicleProfileRecord>("/vehicle-profiles/", data);

export const updateVehicleProfile = (assetId: string, data: VehicleProfileUpdate) =>
  api.put<VehicleProfileRecord>(`/vehicle-profiles/${assetId}`, data);

export const deleteVehicleProfile = (assetId: string) =>
  api.delete(`/vehicle-profiles/${assetId}`);

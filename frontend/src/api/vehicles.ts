import api from "./axios";

export type VehicleRecord = {
  asset_id: string;
  name: string;
  type: "VEHICLE_ARMORED" | "VEHICLE_PATROL" | "VEHICLE_TRUCK" | "VEHICLE_MEDICAL" | "VEHICLE_CONVOY" | string;
  lat: number;
  lon: number;
  speed_kmh: number;
  heading_deg: number;
  battery_pct: number | null;
  ignition: boolean | null;
  online: boolean;
  last_seen: string;
  updated_at: string | null;
};

export type VehicleDetailRecord = {
  id: string;
  name: string;
  type: string;
  status: string;
  latitude: number | null;
  longitude: number | null;
  created_at: string | null;
};

export type VehicleHistoryPoint = {
  id: number;
  asset_id: string;
  latitude: number;
  longitude: number;
  speed_kmh: number | null;
  heading_deg: number | null;
  battery_pct: number | null;
  ignition: boolean | null;
  detected_at: string;
};

export const getLiveVehicles = () =>
  api.get<VehicleRecord[]>("/vehicles/live");

export const getVehicle = (assetId: string) =>
  api.get<VehicleDetailRecord>(`/vehicles/${assetId}`);

export const getVehicleHistory = (assetId: string) =>
  api.get<VehicleHistoryPoint[]>(`/vehicles/${assetId}/history`);

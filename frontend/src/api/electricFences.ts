import api from "./axios";

export type ElectricFenceProfileBase = {
  asset_id: string;
  ip_address: string;
  port: number;
  firmware_version?: "old" | "new";
};

export type ElectricFenceProfileRecord = ElectricFenceProfileBase & {
  id: string;
  created_at?: string | null;
  updated_at?: string | null;
};

export type ElectricFenceProfileCreate = ElectricFenceProfileBase;
export type ElectricFenceProfileUpdate = Partial<Omit<ElectricFenceProfileBase, "asset_id">>;

export const getElectricFenceProfiles = () =>
  api.get<ElectricFenceProfileRecord[]>("/electric-fences");

export const createElectricFenceProfile = (payload: ElectricFenceProfileCreate) =>
  api.post<ElectricFenceProfileRecord>("/electric-fences", payload);

export const updateElectricFenceProfile = (
  profileId: string,
  payload: ElectricFenceProfileUpdate
) => api.patch<ElectricFenceProfileRecord>(`/electric-fences/${profileId}`, payload);

export const deleteElectricFenceProfile = (profileId: string) =>
  api.delete<{ deleted: boolean }>(`/electric-fences/${profileId}`);

export type ElectricFenceStatusRecord = {
  asset_id: string;
  vret?: number | null;
  vout?: number | null;
  sv?: number | null;
  btv?: number | null;
  mains?: number | null;
  enc?: number | null;
  lid?: number | null;
  sync?: number | null;
  temp?: number | null;
  intr?: number | null;
  fence?: number | null;
  gd1?: number | null;
  gd2?: number | null;
  sen1?: number | null;
  sen2?: number | null;
  sen3?: number | null;
  sen4?: number | null;
  last_polled_at?: string | null;
};

export const getElectricFenceStatuses = () =>
  api.get<ElectricFenceStatusRecord[]>("/electric-fences/status/");

export const getElectricFenceStatus = (assetId: string) =>
  api.get<ElectricFenceStatusRecord>(`/electric-fences/status/${assetId}`);

export const sendElectricFenceCommand = (assetId: string, action: "fence" | "ack" | "gd1" | "gd2") =>
  api.post(`/electric-fences/${assetId}/command/${action}`);
import api from "./axios";

export type ElectricFenceProfileBase = {
  asset_id: string;
  ip_address: string;
  port: number;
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
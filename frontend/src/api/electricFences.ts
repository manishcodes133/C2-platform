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

export type ElectricFencePathPoint = {
  id: string;
  lat: number;
  lon: number;
};

export type ElectricFencePathRecord = {
  asset_id: string;
  start_lat: number;
  start_lon: number;
  end_lat: number;
  end_lon: number;
  ordered_points: ElectricFencePathPoint[];
  updated_at?: string | null;
};

export const uploadElectricFencePaths = (file: File) => {
  const formData = new FormData();
  formData.append("file", file);
  return api.post<{ matched: string[]; unmatched: string[] }>(
    "/electric-fences/paths/upload",
    formData,
    { headers: { "Content-Type": "multipart/form-data" } }
  );
};

export const getElectricFencePaths = () =>
  api.get<ElectricFencePathRecord[]>("/electric-fences/paths/");

export const getElectricFencePath = (assetId: string) =>
  api.get<ElectricFencePathRecord>(`/electric-fences/paths/${assetId}`);

export const addElectricFencePathPoint = (assetId: string, lat: number, lon: number) =>
  api.post<ElectricFencePathRecord>(`/electric-fences/paths/${assetId}/points`, { lat, lon });

export const updateElectricFencePathPoint = (assetId: string, pointId: string, lat: number, lon: number) =>
  api.patch<ElectricFencePathRecord>(`/electric-fences/paths/${assetId}/points/${pointId}`, { lat, lon });

export const deleteElectricFencePathPoint = (assetId: string, pointId: string) =>
  api.delete<ElectricFencePathRecord>(`/electric-fences/paths/${assetId}/points/${pointId}`);

export type ElectricFencePendingUpload = {
  id: string;
  device_name: string;
  start_lat: number;
  start_lon: number;
  end_lat: number;
  end_lon: number;
  mid_points: [number, number][];
  created_at?: string | null;
};

export const getPendingFencePaths = () =>
  api.get<ElectricFencePendingUpload[]>("/electric-fences/paths/pending");

export const deletePendingFencePath = (pendingId: string) =>
  api.delete(`/electric-fences/paths/pending/${pendingId}`);

export const createElectricFencePathDirect = (
  assetId: string,
  startLat: number,
  startLon: number,
  endLat: number,
  endLon: number,
  midPoints: [number, number][]
) =>
  api.post<ElectricFencePathRecord>(`/electric-fences/paths/${assetId}/create`, {
    start_lat: startLat,
    start_lon: startLon,
    end_lat: endLat,
    end_lon: endLon,
    mid_points: midPoints,
  });
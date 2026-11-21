import api from "./axios";

/* =========================================================
   Asset Types
   ========================================================= */

export type AssetLocation = {
  latitude: number;
  longitude: number;
};

export type AssetRecord = {
  // marker_color?: string | null;
  // marker_icon?: string | null;
  id: string;
  name: string;
  type?: string | null;
  status: string;
  icon?: string | null;
  color?: string | null;

  // Location object required by AssetRecord consumers
  location: AssetLocation;

  // Keep flat coordinates because existing components use them
  latitude: number;
  longitude: number;

  height_m?: number | null;
  range_m?: number | null;
  circle_range_km?: number | null;
  bearing_deg?: number | null;
  fov_deg?: number | null;
  df_radius_m?: number | null;

  // Signal Analyzer specific fields
  signal_source?: string | null;
  operator_id?: string | number | null;
  frequency?: number | null;
  ip_address?: string | null;
  port?: number | null;
  tcp_port?: number | null;
  device_code?: string | null;
  operator_id?: number | null;

  // APU: SINGLE / DUAL axis; elevation drive COM port or ip:port for DUAL
  apu_connection_type?: "SINGLE" | "DUAL" | null;
  apu_el_port?: string | null;
  apu_range_factor?: number | null;
  connection_status?: string | null;
  health_status?: string | null;
  last_seen_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};


/* =========================================================
   Asset Create / Update Request
   ========================================================= */

export type AssetUpsertRequest = {
  name: string;
  type: string;
  status: string;
  icon?: string | null;
  color?: string | null;

  latitude: number;
  longitude: number;

  height_m?: number;
  range_m?: number;
  circle_range_km?: number;
  bearing_deg?: number;
  fov_deg?: number;
  tcp_port?: number | null;

  // Signal Analyzer / Radar specific fields
  signal_source?: string | null;
  frequency?: number | null;
  ip_address?: string | null;
  port?: number | null;
  operator_id?: number | null;
  device_code?: string | null;

  apu_connection_type?: "SINGLE" | "DUAL" | null;
  apu_el_port?: string | null;
  apu_range_factor?: number | null;
};


/* =========================================================
   Jammer Profile
   ========================================================= */

export type JammerProfileBase = {
  asset_id: string;
  manufacturer: string;
  model_number: string;
  serial_number: string;
  jammer_subtype: string;
  mission_domain: string;
  lifecycle_state?: string;
  platform_type: string;
  ip_address: string;
  port: number;
  rf_coverage_min_mhz: number;
  rf_coverage_max_mhz: number;
  security_classification: string;
};

export type JammerProfileRecord = JammerProfileBase & {
  id: string;
  created_at?: string | null;
  updated_at?: string | null;
};

export type JammerProfileCreate = JammerProfileBase;

export type JammerProfileUpdate = Partial<
  Omit<JammerProfileBase, "asset_id">
>;


/* =========================================================
   Asset API
   ========================================================= */

export const getAssets = (
  options?: {
    excludeUnselectedCameras?: boolean;
  }
) =>
  api.get<AssetRecord[]>("/assets", {
    params: options?.excludeUnselectedCameras
      ? {
          exclude_unselected_cameras: true,
        }
      : undefined,
  });
export const getAsset = (assetId: string) => api.get<AssetRecord>(`/assets/${assetId}`);

export const createAsset = (data: AssetUpsertRequest) =>
  api.post<AssetRecord>("/assets", data);

export const updateAsset = (assetId: string, data: AssetUpsertRequest) =>
  api.put<AssetRecord>(`/assets/${assetId}`, data);

export const deleteAsset = (assetId: string) =>
  api.delete(`/assets/${assetId}`);


/* =========================================================
   Jammer Profile API
   ========================================================= */

export const getJammerProfiles = () =>
  api.get<JammerProfileRecord[]>("/jammers");


export const createJammerProfile = (
  payload: JammerProfileCreate
) =>
  api.post<JammerProfileRecord>(
    "/jammers",
    payload
  );


export const updateJammerProfile = (
  profileId: string,
  payload: JammerProfileUpdate
) =>
  api.patch<JammerProfileRecord>(
    `/jammers/${profileId}`,
    payload
  );


/* =========================================================
   SMS Node Health
   ========================================================= */

export type NodeHealthRecord = {
  id: string;
  source_node: string;
  last_heartbeat: string;
  online: boolean;
  metrics: Record<string, any>;
  updated_at?: string | null;
};


export const getSmsNodeHealth = () =>
  api.get<NodeHealthRecord[]>("/sms/nodes");

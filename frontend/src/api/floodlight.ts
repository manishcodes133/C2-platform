import api from "./axios";

export interface FloodLightGatewayRecord {
  id: string;
<<<<<<< HEAD
  asset_id?: string;
=======
>>>>>>> 64c3e18bdbd367e11645450b3b7d1b484081edef
  site_id: string;
  gateway_id: string;
  name: string;
  status: "online" | "offline" | "unknown";
  uptime_s?: number;
<<<<<<< HEAD
  channel_count?: number;
=======
>>>>>>> 64c3e18bdbd367e11645450b3b7d1b484081edef
  num_lights?: number;
  num_groups?: number;
  telemetry_format?: number;
  reporting_config?: {
    fmt?: number;
    co?: number;
    lp_ms?: number;
    chg_pct?: number;
    gw_ms?: number;
    grp_ms?: number;
  };
  auto_registered: boolean;
  last_seen_at?: string;
  created_at?: string;
  updated_at?: string;
}

export interface FloodLightRecord {
  id: string;
  gateway_id: string;
  light_id: string;
  name: string;
  power?: boolean;
  brightness_pct?: number;
  mode?: number; // 0=auto, 1=manual
  fencing_enabled?: boolean;
  fencing_triggered?: boolean;
  fencing_trigger_duration_s?: number;
  motion_detected?: boolean;
  occupancy?: boolean;
  motion_age_s?: number;
  fault: boolean;
  last_telemetry_at?: string;
  created_at?: string;
  updated_at?: string;
  // UI helper fields (lat, lon, zone)
  lat?: number;
  lon?: number;
  zone_id?: string;
  zone_name?: string;
}

export interface FloodLightGroupRecord {
  id: string;
  gateway_id: string;
  group_id: string;
  name: string;
  members: string[]; // light_id list e.g. ["L1", "L2"]
  provisioning_status: "pending" | "in_progress" | "success" | "partial" | "failed";
  active_member_count?: number;
  members_requested?: number;
  members_done?: number;
  members_failed?: number;
  pending?: number;
  progress_pct?: number;
  created_at?: string;
  updated_at?: string;
}

export interface LightCommandPayload {
  power?: boolean;
  brightness_pct?: number;
  auto_off?: {
    enable: boolean;
    hold_time_s?: number;
    fade_time_s?: number;
  };
  fencing?: {
    enable?: boolean;
    sensitivity?: number;
    hold_time_s?: number;
    fall_time_s?: number;
    auto_resume?: boolean;
  };
}

export interface GroupCommandPayload {
  power?: boolean;
  brightness_pct?: number;
  auto_resume?: boolean;
  auto_off_enable?: boolean;
  auto_off_hold_time_s?: number;
  auto_off_fade_time_s?: number;
}

export interface ReportingConfigPayload {
  config: {
    fmt?: number;
    co?: number;
    lp_ms?: number;
    chg_pct?: number;
    gw_ms?: number;
    grp_ms?: number;
  };
}

export interface CommandIssuedResponse {
  request_id: string;
  status: string;
  message: string;
}

<<<<<<< HEAD
export interface FloodLightGatewayCreatePayload {
  site_id: string;
  gateway_id: string;
  name?: string;
  asset_id?: string;
  channel_count?: number;
}

export interface FloodLightGatewayUpdatePayload {
  name?: string;
  site_id?: string;
  gateway_id?: string;
  channel_count?: number;
}

export interface FloodLightCreatePayload {
  gateway_id: string;
  light_id: string;
  name?: string;
  asset_id?: string;
}

export interface FloodLightUpdatePayload {
  name?: string;
}

=======
>>>>>>> 64c3e18bdbd367e11645450b3b7d1b484081edef
// ── API Functions ─────────────────────────────────────────────────────────────

export async function getGateways(siteId?: string): Promise<FloodLightGatewayRecord[]> {
  const res = await api.get("/api/flood-light/gateways", {
    params: siteId ? { site_id: siteId } : undefined,
  });
  return res.data?.items || [];
}

export async function getGateway(id: string): Promise<FloodLightGatewayRecord> {
  const res = await api.get(`/api/flood-light/gateways/${id}`);
  return res.data;
}

<<<<<<< HEAD
export async function createGateway(payload: FloodLightGatewayCreatePayload): Promise<FloodLightGatewayRecord> {
  const res = await api.post("/api/flood-light/gateways", payload);
  return res.data;
}

export async function updateGateway(id: string, payload: FloodLightGatewayUpdatePayload): Promise<FloodLightGatewayRecord> {
  const res = await api.patch(`/api/flood-light/gateways/${id}`, payload);
  return res.data;
}

export async function deleteGateway(id: string): Promise<{ deleted: boolean }> {
  const res = await api.delete(`/api/flood-light/gateways/${id}`);
  return res.data;
}

=======
>>>>>>> 64c3e18bdbd367e11645450b3b7d1b484081edef
export async function getLights(gatewayId?: string, faultOnly = false): Promise<FloodLightRecord[]> {
  const res = await api.get("/api/flood-light/lights", {
    params: {
      ...(gatewayId ? { gateway_id: gatewayId } : {}),
      ...(faultOnly ? { fault_only: true } : {}),
      limit: 500,
    },
  });
  return res.data?.items || [];
}

export async function getLight(id: string): Promise<FloodLightRecord> {
  const res = await api.get(`/api/flood-light/lights/${id}`);
  return res.data;
}

<<<<<<< HEAD
export async function createLight(payload: FloodLightCreatePayload): Promise<FloodLightRecord> {
  const res = await api.post("/api/flood-light/lights", payload);
  return res.data;
}

export async function updateLight(id: string, payload: FloodLightUpdatePayload): Promise<FloodLightRecord> {
  const res = await api.patch(`/api/flood-light/lights/${id}`, payload);
  return res.data;
}

export async function deleteLight(id: string): Promise<{ deleted: boolean }> {
  const res = await api.delete(`/api/flood-light/lights/${id}`);
  return res.data;
}

=======
>>>>>>> 64c3e18bdbd367e11645450b3b7d1b484081edef
export async function sendLightCommand(id: string, payload: LightCommandPayload): Promise<CommandIssuedResponse> {
  const res = await api.post(`/api/flood-light/lights/${id}/command`, payload);
  return res.data;
}

export async function getGroups(gatewayId?: string): Promise<FloodLightGroupRecord[]> {
  const res = await api.get("/api/flood-light/groups", {
    params: gatewayId ? { gateway_id: gatewayId } : undefined,
  });
  return res.data?.items || [];
}

export async function sendGroupCommand(id: string, payload: GroupCommandPayload): Promise<CommandIssuedResponse> {
  const res = await api.post(`/api/flood-light/groups/${id}/command`, payload);
  return res.data;
}

export async function updateReportingConfig(gatewayId: string, payload: ReportingConfigPayload): Promise<CommandIssuedResponse> {
  const res = await api.put(`/api/flood-light/gateways/${gatewayId}/reporting`, payload);
  return res.data;
}

export async function getMqttStatus(): Promise<any> {
  const res = await api.get("/api/flood-light/mqtt/status");
  return res.data;
}

export async function getCommandStatus(requestId: string): Promise<any> {
  const res = await api.get(`/api/flood-light/commands/${requestId}`);
  return res.data;
}

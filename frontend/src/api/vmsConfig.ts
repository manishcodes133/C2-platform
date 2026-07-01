/**
 * VMS Configuration API
 * =====================
 * API client for VMS configuration management.
 * Provider-agnostic - frontend never needs to know which VMS is being used.
 */

import api from "./axios";

// ─── Types ───────────────────────────────────────────────────────────────────

export type VMSProviderType = "i2v" | "milestone" | "genetec" | "hikvision" | "custom";
export type AuthenticationType = "basic" | "token" | "oauth" | "custom";
export type ProtocolType = "http" | "https";

export interface VMSConfiguration {
  id: string;
  name: string;
  description?: string;
  provider: VMSProviderType;
  protocol: ProtocolType;
  host: string;
  api_port: number;
  stream_port?: number;
  streaming_port?: number;
  websocket_port?: number;
  onvif_port?: number;
  base_path?: string;
  api_version?: string;
  username?: string;
  has_password: boolean;
  authentication_type: AuthenticationType;
  connection_timeout: number;
  read_timeout: number;
  retry_count: number;
  retry_delay: number;
  ssl_verify: boolean;
  is_enabled: boolean;
  is_default: boolean;
  created_at: string;
  updated_at: string;
  last_connected_at?: string;
  last_successful_sync_at?: string;
  last_health_check_at?: string;
  last_connection_error?: string;
  camera_count?: number;
  server_version?: string;
}

export interface VMSConfigurationCreate {
  name: string;
  description?: string;
  provider: VMSProviderType;
  protocol?: ProtocolType;
  host: string;
  api_port: number;
  stream_port?: number;
  streaming_port?: number;
  websocket_port?: number;
  onvif_port?: number;
  base_path?: string;
  api_version?: string;
  username?: string;
  password?: string;
  authentication_type?: AuthenticationType;
  connection_timeout?: number;
  read_timeout?: number;
  retry_count?: number;
  retry_delay?: number;
  ssl_verify?: boolean;
  is_enabled?: boolean;
  is_default?: boolean;
}

export interface VMSConfigurationUpdate {
  name?: string;
  description?: string;
  provider?: VMSProviderType;
  protocol?: ProtocolType;
  host?: string;
  api_port?: number;
  stream_port?: number;
  streaming_port?: number;
  websocket_port?: number;
  onvif_port?: number;
  base_path?: string;
  api_version?: string;
  username?: string;
  password?: string;
  authentication_type?: AuthenticationType;
  connection_timeout?: number;
  read_timeout?: number;
  retry_count?: number;
  retry_delay?: number;
  ssl_verify?: boolean;
  is_enabled?: boolean;
}

export interface VMSConfigurationListResponse {
  configurations: VMSConfiguration[];
  total: number;
  default_id?: string;
}

export interface VMSConnectionTestResult {
  success: boolean;
  connection_status: "ok" | "failed" | "timeout";
  authentication_status: "ok" | "failed" | "not_required" | "unknown";
  provider: string;
  server_version?: string;
  api_version?: string;
  camera_count?: number;
  response_time_ms?: number;
  tested_at: string;
  message: string;
  error?: string;
  details?: {
    cameras_sample?: Array<{ id: string; name: string }>;
  };
}

export interface VMSProviderInfo {
  id: string;
  name: string;
  description: string;
  default_api_port: number;
  default_stream_port?: number;
  default_streaming_port?: number;
  default_websocket_port?: number;
  default_onvif_port?: number;
  default_base_path: string;
  supports_ptz: boolean;
  supports_playback: boolean;
  supports_events: boolean;
}

// ─── API Functions ───────────────────────────────────────────────────────────

/**
 * List all VMS configurations.
 */
export async function listVMSConfigurations(): Promise<VMSConfigurationListResponse> {
  const response = await api.get<VMSConfigurationListResponse>("/api/vms/configurations");
  return response.data;
}

/**
 * Get a single VMS configuration by ID.
 */
export async function getVMSConfiguration(id: string): Promise<VMSConfiguration> {
  const response = await api.get<VMSConfiguration>(`/api/vms/configurations/${id}`);
  return response.data;
}

/**
 * Create a new VMS configuration.
 */
export async function createVMSConfiguration(
  data: VMSConfigurationCreate
): Promise<VMSConfiguration> {
  const response = await api.post<VMSConfiguration>("/api/vms/configurations", data);
  return response.data;
}

/**
 * Update an existing VMS configuration.
 */
export async function updateVMSConfiguration(
  id: string,
  data: VMSConfigurationUpdate
): Promise<VMSConfiguration> {
  const response = await api.put<VMSConfiguration>(`/api/vms/configurations/${id}`, data);
  return response.data;
}

/**
 * Delete a VMS configuration.
 */
export async function deleteVMSConfiguration(id: string): Promise<void> {
  await api.delete(`/api/vms/configurations/${id}`);
}

/**
 * Test connection to a VMS configuration.
 */
export async function testVMSConnection(id: string): Promise<VMSConnectionTestResult> {
  const response = await api.post<VMSConnectionTestResult>(
    `/api/vms/configurations/${id}/test`
  );
  return response.data;
}

/**
 * Set a configuration as the default.
 */
export async function setDefaultVMSConfiguration(id: string): Promise<VMSConfiguration> {
  const response = await api.post<VMSConfiguration>(
    `/api/vms/configurations/${id}/set-default`
  );
  return response.data;
}

/**
 * List all supported VMS providers.
 */
export async function listVMSProviders(): Promise<VMSProviderInfo[]> {
  const response = await api.get<VMSProviderInfo[]>("/api/vms/providers");
  return response.data;
}

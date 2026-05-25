/**
 * jammerApi.ts
 * REST API client for the Jammer EW Control System.
 * All array endpoints are normalized through extractArray() so components
 * never receive null/undefined/object instead of an array.
 */

import axios from "../../api/axios";
import type { AxiosResponse } from "axios";

const BASE = "/api/v1/jammer";

export interface JammerStatus {
  id: number;
  system_status: string;
  jammer_status: string;
  power_output: number;
  system_temp: number;
  uptime_seconds: number;
  gps_status: string;
  data_link_status: string;
  updated_at: string;
}

export interface FrequencyBand {
  id: number;
  band_name: string;
  min_frequency: number;
  max_frequency: number;
  power_percentage: number;
  is_enabled: boolean;
  updated_at: string;
}

export interface JammerMode {
  id: number;
  mode_name: string;
  description: string;
  is_active: boolean;
  updated_at: string;
}

export interface SignalMetrics {
  total_interference: number;
  noise_floor: number;
  snr_degradation: number;
  threat_suppression: number;
}

export interface JammerConfig {
  id: number;
  frequency_hopping: boolean;
  hop_rate: number;
  dwell_time: number;
  amplitude: number;
  modulation: string;
  polarization: string;
  updated_at: string;
}

export interface SystemHealthModule {
  id: number;
  module_name: string;
  health_status: "OK" | "WARNING" | "ERROR";
  temperature: number | null;
  voltage: number | null;
  updated_at: string;
}

/**
 * Normalize any API response into a guaranteed array.
 * Handles: plain array, { data: [...] }, null, undefined.
 */
function extractArray<T>(response: unknown): T[] {
  if (Array.isArray(response)) return response as T[];
  if (response && typeof response === "object") {
    const obj = response as Record<string, unknown>;
    if (Array.isArray(obj.data)) return obj.data as T[];
    if (Array.isArray(obj.results)) return obj.results as T[];
  }
  return [];
}

export const jammerApi = {
  getStatus: () =>
    axios.get<JammerStatus>(`${BASE}/status`).then((r: AxiosResponse<JammerStatus>) => r.data),

  getBands: () =>
    axios.get<unknown>(`${BASE}/frequency-bands`).then((r: AxiosResponse<unknown>) => extractArray<FrequencyBand>(r.data)),

  getModes: () =>
    axios.get<unknown>(`${BASE}/modes`).then((r: AxiosResponse<unknown>) => extractArray<JammerMode>(r.data)),

  getMetrics: () =>
    axios.get<SignalMetrics>(`${BASE}/metrics`).then((r: AxiosResponse<SignalMetrics>) => r.data),

  getConfig: () =>
    axios.get<JammerConfig>(`${BASE}/configuration`).then((r: AxiosResponse<JammerConfig>) => r.data),

  getHealth: () =>
    axios.get<unknown>(`${BASE}/system-health`).then((r: AxiosResponse<unknown>) => extractArray<SystemHealthModule>(r.data)),

  toggleMode: (mode_id: number, is_active: boolean) =>
    axios.post<unknown>(`${BASE}/modes/toggle`, { mode_id, is_active }).then((r: AxiosResponse<unknown>) => r.data),

  updateBand: (band_id: number, power_percentage: number, is_enabled: boolean) =>
    axios.post<unknown>(`${BASE}/frequency/update`, { band_id, power_percentage, is_enabled }).then((r: AxiosResponse<unknown>) => r.data),

  updateConfig: (payload: Partial<JammerConfig>) =>
    axios.post<JammerConfig>(`${BASE}/configuration/update`, payload).then((r: AxiosResponse<JammerConfig>) => r.data),

  fullPower: () => axios.post<unknown>(`${BASE}/actions/full-power`).then((r: AxiosResponse<unknown>) => r.data),
  silentMode: () => axios.post<unknown>(`${BASE}/actions/silent-mode`).then((r: AxiosResponse<unknown>) => r.data),
  emergencyStop: () => axios.post<unknown>(`${BASE}/actions/emergency-stop`).then((r: AxiosResponse<unknown>) => r.data),
  defaultConfig: () => axios.post<unknown>(`${BASE}/actions/default-config`).then((r: AxiosResponse<unknown>) => r.data),
};

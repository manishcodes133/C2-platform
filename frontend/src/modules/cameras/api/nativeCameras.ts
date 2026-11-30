/**
 * Native camera API
 * =================
 * Admin endpoints for C2-native ONVIF / RTSP cameras (/api/vms/native-cameras).
 * Responses never contain passwords; passwords are only ever sent, never read.
 */

import axios from "../../../api/axios";

export type NativeConnectionType = "onvif" | "rtsp";

export type NativeCameraCapabilities = {
  schema_ready: boolean;
  allowlist_configured: boolean;
  mediamtx_enabled: boolean;
};

export type NativeCamera = {
  id: string;
  asset_id: string | null;
  camera_id: string;
  name: string;
  provider: string;
  connection_type: NativeConnectionType;
  ip_address: string | null;
  camera_port: number | null;
  onvif_port: number | null;
  rtsp_port: number | null;
  rtsp_path: string | null;
  sub_stream_path: string | null;
  stream_url: string | null;
  stream_url_secondary: string | null;
  username: string | null;
  has_password: boolean;
  onvif_profile_token: string | null;
  onvif_profile_name: string | null;
  onvif_sub_profile_token: string | null;
  manufacturer: string | null;
  model: string | null;
  serial_number: string | null;
  firmware_version: string | null;
  description: string | null;
  location: string | null;
  latitude: number | null;
  longitude: number | null;
  status: string;
  connection_state: string;
  is_connected: boolean;
  is_selected: boolean;
  video_codec: string | null;
  last_check_at: string | null;
  last_error_code: string | null;
  event_count: number;
  created_at: string | null;
  updated_at: string | null;
};

export type NativeCameraCreate = {
  connection_type: NativeConnectionType;
  camera_id: string;
  name: string;
  ip_address: string;
  camera_port?: number | null;
  onvif_port?: number | null;
  rtsp_port?: number;
  username?: string | null;
  password?: string | null;
  rtsp_url?: string | null;
  rtsp_path?: string | null;
  sub_stream_url?: string | null;
  sub_stream_path?: string | null;
  onvif_profile_token?: string | null;
  onvif_sub_profile_token?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  serial_number?: string | null;
  firmware_version?: string | null;
  description?: string | null;
  location?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

export type NativeCameraUpdate = Partial<Omit<NativeCameraCreate, "connection_type" | "camera_id">>;

export type OnvifProfile = {
  token: string;
  name: string;
  encoding: string | null;
  width: number | null;
  height: number | null;
  resolution: string | null;
  rtsp_port: number | null;
  rtsp_path: string | null;
  stream_error: string | null;
};

export type OnvifInspectResult = {
  manufacturer: string | null;
  model: string | null;
  firmware_version: string | null;
  serial_number: string | null;
  hardware_id: string | null;
  media_service: string | null;
  profiles: OnvifProfile[];
};

export type OnvifDiscoverResult = {
  found: boolean;
  onvif_ports: number[];
  scopes: string[];
  message?: string;
};

export type RtspTestResult = {
  ok: boolean;
  code: string;
  message: string;
  has_video: boolean;
  has_audio: boolean;
  video_codec: string | null;
  stream_url?: string;
};

export type NativeCameraTestResult = RtspTestResult & {
  camera_id: string;
  connection_state: string | null;
  mediamtx_path_registered: boolean | null;
  mediamtx_path_ready: boolean | null;
};

const BASE = "/api/vms/native-cameras";

/** Structured backend error ({code, message}) or a plain fallback. */
export const nativeErrorMessage = (err: unknown, fallback: string): string => {
  const detail = (err as any)?.response?.data?.detail;
  if (detail && typeof detail === "object" && typeof detail.message === "string") return detail.message;
  if (typeof detail === "string" && detail) return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg);
  return fallback;
};

export const nativeCameraCapabilities = () =>
  axios.get<NativeCameraCapabilities>(`${BASE}/capabilities`);

export const listNativeCameras = () => axios.get<NativeCamera[]>(BASE);

export const getNativeCamera = (id: string) => axios.get<NativeCamera>(`${BASE}/${id}`);

export const createNativeCamera = (data: NativeCameraCreate) => axios.post<NativeCamera>(BASE, data);

export const updateNativeCamera = (id: string, data: NativeCameraUpdate) =>
  axios.put<NativeCamera>(`${BASE}/${id}`, data);

export const testNativeCamera = (id: string) =>
  axios.post<NativeCameraTestResult>(`${BASE}/${id}/test`);

export const discoverOnvif = (ip_address: string) =>
  axios.post<OnvifDiscoverResult>(`${BASE}/onvif/discover`, { ip_address });

export const inspectOnvif = (data: {
  ip_address: string;
  onvif_port: number;
  username?: string | null;
  password?: string | null;
}) => axios.post<OnvifInspectResult>(`${BASE}/onvif/inspect`, data);

export const testRtsp = (data: {
  ip_address: string;
  rtsp_port: number;
  rtsp_url?: string | null;
  rtsp_path?: string | null;
  username?: string | null;
  password?: string | null;
}) => axios.post<RtspTestResult>(`${BASE}/rtsp/test`, data);

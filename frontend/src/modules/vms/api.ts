/**
 * VMS API
 * =======
 * API client for Video Management System endpoints.
 */

import axios from "../../api/axios";

// ─── Types ───────────────────────────────────────────────────────────────────

export type VMSCamera = {
  id: string;
  name: string;
  group_id?: string | null;
  group_name?: string | null;
  location?: string | null;
  status: "online" | "offline" | "error" | "unknown";
  recording?: boolean;
  is_recording?: boolean;
  stream_url?: string | null;
  resolution?: string | null;
  codec?: string | null;
  ptz_capable?: boolean;
  is_ptz?: boolean;
  has_audio?: boolean;
  lat?: number;
  lon?: number;
  provider?: string;
  provider_camera_id?: string;
  is_selected?: boolean;
};

export type VMSCameraCatalogResponse = {
  items: VMSCamera[];
  total: number;
  page: number;
  page_size: number;
  is_synchronized?: boolean;
};

export type VMSCameraCatalogCounts = {
  provider_cameras: number;
  managed_cameras: number;
};

export type VMSManagedCamera = {
  id: string;
  name: string;
  external_id: string;
  provider: string;
  asset_id: string | null;
  is_selected: boolean;
  location?: string | null;
  created_at?: string | null;
  vms_config_id?: string | null;
  lat?: number | null;
  lon?: number | null;
  status?: string | null;
  event_count: number;
};

export type VMSCameraDeleteImpact = {
  events: number;
  snapshots: number;
  exports: number;
  incidents: number;
  /** Rows in the generic alerts table linked to the camera's asset (incl. SOP records). */
  alerts: number;
};

export type VMSCameraHardDeleteResult = VMSCameraDeleteImpact & {
  camera_id: string;
  name: string;
};

export type VMSEvent = {
  id: string;
  type: string;
  title: string;
  severity: string;
  camera_id: string;
  camera_name: string;
  location: string;
  timestamp: string;
  acknowledged: boolean;
  payload?: any;
};

export type VMSIncident = {
  id: string;
  severity: string;
  camera_id: string;
  camera_name: string;
  location: string;
  title: string;
  status: string;
  assigned_to: string | null;
  created_at: string;
};

export type VMSGroup = {
  id: string;
  name: string;
  location?: string;
  description?: string;
};

export type VMSDashboard = {
  status: string;
  provider?: string;
  total_cameras: number;
  cameras_online: number;
  cameras_offline: number;
  recording_active: number;
  recording_servers: { status: string; count: number };
  storage: { total_tb: number; used_tb: number; percent: number };
  incidents_active: number;
  events_unacked: number;
  recent_events: VMSEvent[];
};

export type VMSStreamInfo = {
  camera_id: string;
  path: string;
  webrtc_url: string;
  whep_url: string;
  hls_url: string;
  protocol: string;
};

export type VMSSnapshot = {
  camera_id: string;
  snapshot_url?: string;
  captured_at: string;
  format: string;
  base64?: string;
};

export type PTZPreset = {
  id: string;
  name: string;
  is_home?: boolean;
};

export type VMSExport = {
  id: string;
  camera_id: string;
  status: string;
  progress_percent?: string;
  export_url?: string;
  error?: string;
};

export type VMSRecording = {
  id: string;
  camera_id: string;
  start: string;
  end: string;
  duration_seconds?: number;
  size_mb?: number;
  has_motion?: boolean;
  has_audio?: boolean;
};

export type VMSHierarchy = {
  [serverId: string]: {
    name: string;
    type?: string;
    cameras: VMSCamera[];
  };
};

// ─── Dashboard & Health ──────────────────────────────────────────────────────

export const vmsDashboard = () => 
  axios.get<VMSDashboard>("/api/vms/dashboard");

export const vmsHealth = () => 
  axios.get("/api/vms/health");

export const vmsStreamsHealth = () => 
  axios.get("/api/vms/streams/health");

// ─── Cameras ─────────────────────────────────────────────────────────────────

export const vmsCameras = (params?: { group_id?: string; status?: string }) =>
  axios.get<VMSCamera[]>("/api/vms/cameras", { params });

export const vmsCameraCatalog = (params?: {
  page?: number;
  page_size?: number;
  search?: string;
  provider?: string;
  config_id?: string;
  status?: string;
  is_selected?: boolean;
}) => axios.get<VMSCameraCatalogResponse>("/api/vms/cameras/catalog", { params });

export const vmsCameraCatalogCounts = (params?: { provider?: string; config_id?: string }) =>
  axios.get<VMSCameraCatalogCounts>("/api/vms/cameras/catalog/counts", { params });

export const vmsSelectCamera = (cameraId: string) =>
  axios.post<VMSCamera>(`/api/vms/cameras/${cameraId}/select`);

export const vmsSelectCameraFromCatalog = (configId: string, providerCameraId: string, cameraData?: any) =>
  axios.post<VMSCamera>("/api/vms/cameras/select-from-catalog", {
    config_id: configId,
    provider_camera_id: providerCameraId,
    camera_data: cameraData,
  });

export const vmsDeselectCamera = (cameraId: string) =>
  axios.delete<VMSCamera>(`/api/vms/cameras/${cameraId}/select`);

export const vmsReplaceCameraSelection = (cameraIds: string[]) =>
  axios.put("/api/vms/cameras/selection", { camera_ids: cameraIds });

export const vmsListManagedCameras = (providerId?: string, includeDeselected: boolean = false) =>
  axios.get<VMSManagedCamera[]>("/api/vms/cameras/managed", {
    params: {
      provider_id: providerId || undefined,
      include_deselected: includeDeselected,
    },
  });

export const vmsGetCameraDeleteImpact = (cameraId: string) =>
  axios.get<VMSCameraDeleteImpact>(`/api/vms/cameras/${cameraId}/delete-impact`);

export const vmsHardDeleteCamera = (cameraId: string) =>
  axios.delete<VMSCameraHardDeleteResult>(`/api/vms/cameras/${cameraId}`);

export const vmsCamera = (cameraId: string) =>
  axios.get<VMSCamera>(`/api/vms/cameras/${cameraId}`);

export const vmsCameraStatus = (cameraId: string) =>
  axios.get(`/api/vms/cameras/${cameraId}/status`);

// ─── Groups & Hierarchy ──────────────────────────────────────────────────────

export const vmsGroups = () => 
  axios.get<VMSGroup[]>("/api/vms/groups");

export const vmsHierarchy = () =>
  axios.get<VMSHierarchy>("/api/vms/hierarchy");

export const vmsManagementServers = () =>
  axios.get<VMSHierarchy>("/api/vms/hierarchy/management-servers");

export const vmsRecordingServers = () =>
  axios.get<VMSHierarchy>("/api/vms/hierarchy/recording-servers");

// ─── Streaming ───────────────────────────────────────────────────────────────

export const vmsLiveStream = (cameraId: string, streamType: number = 0) =>
  axios.post(`/api/vms/cameras/${cameraId}/live`, null, {
    params: { stream_type: streamType },
  });

export const vmsStreamUrls = (cameraId: string) =>
  axios.get<VMSStreamInfo>(`/api/vms/cameras/${cameraId}/stream`);

export const vmsWebRTCSession = (cameraId: string) =>
  axios.post<{
    session_id: string;
    whep_url: string;
    webrtc_url: string;
    ice_servers: RTCIceServer[];
  }>(`/api/vms/cameras/${cameraId}/stream/webrtc`);

export const vmsStreamHealth = (cameraId: string) =>
  axios.get(`/api/vms/cameras/${cameraId}/stream/health`);

// ─── Snapshots ───────────────────────────────────────────────────────────────

export const vmsSnapshot = (cameraId: string, format: 'url' | 'base64' | 'raw' = 'url') =>
  axios.get<VMSSnapshot>(`/api/vms/cameras/${cameraId}/snapshot`, {
    params: { format },
    ...(format === 'raw' ? { responseType: 'blob' } : {}),
  });

// ─── Recordings & Playback ───────────────────────────────────────────────────

export const vmsRecordings = (cameraId: string, start?: string, end?: string) =>
  axios.get(`/api/vms/cameras/${cameraId}/recordings`, {
    params: { start, end },
  });

export type VMSPlaybackResponse = {
  camera_id: string;
  playback_url?: string;
  start: string;
  end: string;
  session_id?: string | number | null;
  seek_time_seconds?: number | null;
  duration_minutes?: number | null;
  provider?: string;
  protocol?: string;
  offer_sdp?: string;
  ice_servers?: RTCIceServer[];
  playback_time?: string;
};

export const vmsPlaybackUrl = (cameraId: string, start: string, end: string, speed?: number) =>
  axios.post<VMSPlaybackResponse>(`/api/vms/cameras/${cameraId}/playback`, null, {
    params: { start, end, ...(speed != null ? { speed } : {}) },
  });

// ─── Bookmarks ───────────────────────────────────────────────────────────────

export type VMSBookmark = {
  id: string;
  reference?: string;
  header: string;
  description?: string;
  time_begin: string;
  time_end: string;
  time_triggered: string;
  camera_id?: string;
  camera_name?: string;
  user?: string;
};

export type VMSBookmarkCreateRequest = {
  camera_id: string;
  header: string;
  description?: string;
  time_begin: string;
  time_end: string;
  time_triggered: string;
};

export type VMSBookmarkUpdateRequest = {
  camera_id: string;
  header: string;
  description?: string;
  time_begin: string;
  time_end: string;
  time_triggered: string;
};

export const vmsGetBookmarks = (params?: {
  hours?: number;
  camera_id?: string;
  query?: string;
  time_begin?: string;
  time_end?: string;
}) => axios.get<VMSBookmark[]>("/api/vms/bookmarks", { params });

export const vmsCreateBookmark = (data: VMSBookmarkCreateRequest) =>
  axios.post<VMSBookmark>("/api/vms/bookmarks", data);

export const vmsUpdateBookmark = (bookmarkId: string, data: VMSBookmarkUpdateRequest) =>
  axios.put<VMSBookmark>(`/api/vms/bookmarks/${encodeURIComponent(bookmarkId)}`, data);

export const vmsDeleteBookmark = (bookmarkId: string) =>
  axios.delete<{ ok: boolean; id: string }>(`/api/vms/bookmarks/${encodeURIComponent(bookmarkId)}`);

// ─── Export ──────────────────────────────────────────────────────────────────

export const vmsCreateExport = (
  cameraId: string,
  startTime: number,
  endTime: number,
  fileFormat: "mp4" = "mp4"
) =>
  axios.post<VMSExport>("/api/vms/exports", null, {
    params: {
      cameraId,
      startTime,
      EndTime: endTime,
      fileFormat,
    },
  });

export const vmsExportStatus = (exportId: string) =>
  axios.get<VMSExport>(`/api/vms/exports/${exportId}`);

export const vmsCancelExport = (exportId: string) =>
  axios.delete(`/api/vms/exports/${exportId}`);

// ─── PTZ Control ─────────────────────────────────────────────────────────────

export const vmsPTZ = (cameraId: string, action: string, params?: Record<string, unknown>) =>
  axios.post(`/api/vms/cameras/${cameraId}/ptz`, {
    action,
    ...params,
  });

export const vmsPTZDirection = (cameraId: string, direction: string) =>
  axios.post(`/api/vms/cameras/${cameraId}/ptz/${direction}`);

export const vmsPTZStop = (cameraId: string) =>
  axios.post(`/api/vms/cameras/${cameraId}/ptz/stop`);

export const vmsPTZZoom = (cameraId: string, direction: 'in' | 'out') =>
  axios.post(`/api/vms/cameras/${cameraId}/ptz/zoom-${direction}`);

export const vmsPTZZoomStop = (cameraId: string) =>
  axios.post(`/api/vms/cameras/${cameraId}/ptz/zoom-stop`);

export const vmsPTZHome = (cameraId: string) =>
  axios.post(`/api/vms/cameras/${cameraId}/ptz/home`);

export const vmsPTZPresets = (cameraId: string) =>
  axios.get<PTZPreset[]>(`/api/vms/cameras/${cameraId}/ptz/presets`);

export const vmsPTZGoToPreset = (cameraId: string, presetId: string) =>
  axios.post(`/api/vms/cameras/${cameraId}/ptz/preset/${presetId}`);

export const vmsPTZStatus = (cameraId: string) =>
  axios.get(`/api/vms/cameras/${cameraId}/ptz/status`);

// ─── Events ──────────────────────────────────────────────────────────────────

export const vmsEvents = (params?: {
  limit?: number;
  camera_id?: string;
  event_type?: string;
  severity?: string;
  acknowledged?: boolean;
} | number) => {
  // Support both old signature (just limit number) and new object signature
  const queryParams = typeof params === 'number' 
    ? { limit: params } 
    : params;
  return axios.get<VMSEvent[]>("/api/vms/events", { params: queryParams });
};

export const vmsAcknowledgeEvent = (eventId: string, userId: string = "system") =>
  axios.post(`/api/vms/events/${eventId}/acknowledge`, null, {
    params: { user_id: userId },
  });

export const vmsGenerateEvent = (
  cameraId: string,
  eventType: string,
  title: string,
  severity: string = "INFO",
  message?: string
) =>
  axios.post("/api/vms/events", null, {
    params: { camera_id: cameraId, event_type: eventType, title, severity, message },
  });

// ─── Incidents ───────────────────────────────────────────────────────────────

/**
 * List incidents from database with optional filters.
 */
export const vmsIncidents = (params?: {
  status?: string;
  severity?: string;
  priority?: string;
  camera_id?: string;
  since?: string;
  until?: string;
  incident_number?: string;
  assigned_to?: string;
  sort_by?: string;
  sort_dir?: string;
  limit?: number;
  offset?: number;
}) => axios.get<VMSIncident[]>("/api/vms/incidents", { params });

/**
 * Get incident complete details.
 */
export const vmsIncident = (incidentId: string) =>
  axios.get<any>(`/api/vms/incidents/${incidentId}`);

/**
 * Create VMS incident.
 */
export const vmsCreateIncident = (data: {
  title: string;
  description?: string;
  severity: string;
  camera_ids?: string[];
}) => axios.post("/api/vms/incidents", data);

/**
 * Update VMS incident.
 */
export const vmsUpdateIncident = (incidentId: string, data: any) =>
  axios.patch<VMSIncident>(`/api/vms/incidents/${incidentId}`, data);

/**
 * Resolve an incident.
 */
export const vmsResolveIncident = (incidentId: string) =>
  axios.post<VMSIncident>(`/api/vms/incidents/${incidentId}/resolve`);

/**
 * Close an incident.
 */
export const vmsCloseIncident = (incidentId: string) =>
  axios.post<VMSIncident>(`/api/vms/incidents/${incidentId}/close`);

/**
 * Reopen an incident.
 */
export const vmsReopenIncident = (incidentId: string) =>
  axios.post<VMSIncident>(`/api/vms/incidents/${incidentId}/reopen`);

export const vmsSyncCameras = (configId?: string) =>
  axios.post("/api/vms/sync", null, { params: { config_id: configId } });

export const vmsTestConnection = () =>
  axios.get<{
    provider: string;
    status: string;
    message: string;
    details: Record<string, unknown>;
  }>("/api/vms/test-connection");

// ─── Provider Status (NEW) ───────────────────────────────────────────────────

export type VMSProviderStatus = {
  configured_provider: string;
  env_var_raw: string;
  initialized: boolean;
  initialization_error: string | null;
  active_provider: string | null;
  provider_class?: string;
  provider_details: {
    base_url?: string;
    https_url?: string;
    http_url?: string;
    rtsp_host?: string;
    rtsp_port?: number;
    username?: string;
    ssl_verify?: boolean;
    mode?: string;
    cameras?: string;
  };
  connected?: boolean;
  camera_count?: number;
  sample_cameras?: { id: string; name: string }[];
  connection_error?: string;
};

export type VMSProviderConfig = {
  provider: string;
  i2v: {
    https_url: string;
    http_url: string;
    base_url: string;
    rtsp_host: string;
    rtsp_port: number;
    username: string;
    password_set: boolean;
    verify_ssl: boolean;
    timeout: number;
  };
  mediamtx: {
    api_url: string;
    webrtc_url: string;
    hls_url: string;
    enabled: boolean;
    auto_register: boolean;
  };
  sync: {
    interval_seconds: number;
    auto_sync_on_startup: boolean;
  };
  validation: {
    valid: boolean;
    provider: string;
    i2v_url: string;
    errors: string[];
    warnings: string[];
  };
};

/**
 * Get current VMS provider status.
 * Use this to verify which provider is active and if it's connected.
 */
export const vmsProviderStatus = () =>
  axios.get<VMSProviderStatus>("/api/vms/provider");

/**
 * Reset the VMS provider instance.
 * Call this after changing .env configuration.
 */
export const vmsProviderReset = () =>
  axios.post<{ status: string; message: string }>("/api/vms/provider/reset");

/**
 * Get current VMS configuration (non-sensitive).
 * Useful for debugging .env loading issues.
 */
export const vmsProviderConfig = () =>
  axios.get<VMSProviderConfig>("/api/vms/provider/config");

// ─── MediaMTX Management (NEW) ───────────────────────────────────────────────

export type MediaMTXPath = {
  name: string;
  source: string;
  ready: boolean;
  readers: number;
  bytes_received: number;
  webrtc_url: string;
  whep_url: string;
  hls_url: string;
};

export type MediaMTXHealth = {
  status: "healthy" | "unreachable" | "error" | "disabled";
  enabled: boolean;
  api_url?: string;
  webrtc_url?: string;
  total_paths?: number;
  ready_paths?: number;
  total_readers?: number;
  error?: string;
};

/**
 * Get MediaMTX server health status.
 */
export const vmsMediaMTXHealth = () =>
  axios.get<MediaMTXHealth>("/api/vms/mediamtx/health");

/**
 * List all registered MediaMTX paths.
 */
export const vmsMediaMTXPaths = () =>
  axios.get<{ paths: MediaMTXPath[]; total: number; ready: number }>("/api/vms/mediamtx/paths");

/**
 * Add a new stream path to MediaMTX.
 */
export const vmsMediaMTXAddPath = (name: string, source: string, onDemand: boolean = true) =>
  axios.post("/api/vms/mediamtx/paths", null, {
    params: { name, source, on_demand: onDemand },
  });

/**
 * Remove a stream path from MediaMTX.
 */
export const vmsMediaMTXRemovePath = (name: string) =>
  axios.delete(`/api/vms/mediamtx/paths/${name}`);

/**
 * Get details of a specific MediaMTX path.
 */
export const vmsMediaMTXGetPath = (name: string) =>
  axios.get<MediaMTXPath>(`/api/vms/mediamtx/paths/${name}`);

/**
 * Test a MediaMTX path.
 */
export const vmsMediaMTXTestPath = (name: string) =>
  axios.post<{
    name: string;
    ready: boolean;
    readers: number;
    test_urls: {
      webrtc_player: string;
      whep_endpoint: string;
      hls_playlist: string;
      rtsp_stream: string;
    };
    hint: string;
  }>(`/api/vms/mediamtx/paths/${name}/test`);


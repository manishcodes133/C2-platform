/**
 * Radar Detection History API Client
 * Interfaces and typed methods for /api/radar/history
 */
import axios from "./axios";

export interface RadarDetectionEvent {
  event_id: string;
  radar_id: string;
  radar_name: string;
  target_id: string;
  classification: string;
  range_km: number;
  range_m: number;
  speed_kmh: number;
  speed_mps: number;
  bearing_deg: number;
  elevation_deg: number | null;
  heading_deg: number | null;
  lat: number | null;
  lon: number | null;
  altitude_m: number | null;
  confidence: number | null;
  signal_dbm: number | null;
  track_status: string;
  source_timestamp: string;
  ingested_at: string;
  last_seen: string | null;
}

export interface RadarHistoryResponse {
  items: RadarDetectionEvent[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface PerRadarSummary {
  radar_id: string;
  radar_name: string;
  detection_events: number;
  unique_targets: number;
  active_tracks: number;
  last_detection: string | null;
}

export interface RadarHistorySummary {
  total_events: number;
  unique_targets: number;
  active_tracks: number;
  reporting_radars: number;
  per_radar: PerRadarSummary[];
}

export interface TargetHistoryResponse {
  target_id: string;
  total_observations: number;
  first_seen: string | null;
  last_seen: string | null;
  events: RadarDetectionEvent[];
}

export interface RadarHistoryFilterParams {
  start_time?: string;
  end_time?: string;
  radar_id?: string;
  target_id?: string;
  classification?: string;
  track_status?: string;
  min_range_km?: number;
  max_range_km?: number;
  min_speed_kmh?: number;
  max_speed_kmh?: number;
  sort_by?: string;
  sort_dir?: "asc" | "desc";
  page?: number;
  page_size?: number;
}

export async function fetchRadarHistory(
  params: RadarHistoryFilterParams = {},
): Promise<RadarHistoryResponse> {
  const res = await axios.get<RadarHistoryResponse>("/api/radar/history", {
    params,
  });
  return res.data;
}

export async function fetchRadarHistorySummary(
  params: Pick<RadarHistoryFilterParams, "start_time" | "end_time" | "radar_id"> = {},
): Promise<RadarHistorySummary> {
  const res = await axios.get<RadarHistorySummary>("/api/radar/history/summary", {
    params,
  });
  return res.data;
}

export async function fetchTargetHistory(
  targetId: string,
  limit = 500,
): Promise<TargetHistoryResponse> {
  const res = await axios.get<TargetHistoryResponse>(
    `/api/radar/history/targets/${encodeURIComponent(targetId)}`,
    { params: { limit } },
  );
  return res.data;
}

export function getRadarHistoryExportUrl(params: RadarHistoryFilterParams = {}): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, val]) => {
    if (val !== undefined && val !== null && val !== "") {
      search.append(key, String(val));
    }
  });
  const baseURL = axios.defaults.baseURL || "";
  const prefix = baseURL.endsWith("/") ? baseURL.slice(0, -1) : baseURL;
  return `${prefix}/api/radar/history/export?${search.toString()}`;
}

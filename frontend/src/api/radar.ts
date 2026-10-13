/**
 * Radar Intelligence API client — /api/v1/radar
 * Typed wrappers for all REST endpoints.
 */
import axios from "./axios";

export interface TrackRead {
  track_id:     string;
  lat:          number;
  lon:          number;
  altitude:     number;
  speed_kmh:    number;
  heading:      number;
  signal_dbm:   number | null;
  drone_type:   string;
  status:       string;
  confidence:   number | null;
  threat_level: string | null;
  threat_score: number | null;
  sources:      string[];
  distance_m:   number | null;
  is_approaching: boolean;
  in_restricted_zone: boolean;
  anomalies:    string[];
  path:         [number, number][];
  first_seen:   string;
  last_updated: string;
  update_count: number;
}

export interface TrackListResponse {
  total:  number;
  tracks: TrackRead[];
}

export interface RadarEventRead {
  event_id:    string;
  event:       string;
  track_id:    string;
  severity:    "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  description: string;
  detail:      string | null;
  lat:         number | null;
  lon:         number | null;
  altitude:    number | null;
  speed_kmh:   number | null;
  heading:     number | null;
  drone_type:  string | null;
  threat_level: string | null;
  distance_m:  number | null;
  timestamp:   string;
}

export interface EventListResponse {
  total:  number;
  page:   number;
  limit:  number;
  events: RadarEventRead[];
}

export interface ThreatSummary {
  level:            string;
  score:            number;
  active_tracks:    number;
  confirmed_drones: number;
  jammed:           number;
  critical_count:   number;
  high_count:       number;
  timestamp:        string;
}

export interface TrackHistoryResponse {
  track_id: string;
  count:    number;
  points:   { lat: number; lon: number; altitude?: number; speed_kmh?: number; heading?: number; timestamp: string }[];
}

// ── API calls ─────────────────────────────────────────────────────────────────

export const radarApi = {
  /** GET /api/v1/radar/tracks */
  getTracks: (params?: {
    status?: string;
    drone_type?: string;
    min_conf?: number;
    threat_level?: string;
    limit?: number;
  }) => axios.get<TrackListResponse>("/api/v1/radar/tracks", { params }).then((r) => r.data),

  /** GET /api/v1/radar/tracks/:id */
  getTrack: (trackId: string) =>
    axios.get<TrackRead>(`/api/v1/radar/tracks/${trackId}`).then((r) => r.data),

  /** GET /api/v1/radar/tracks/:id/history */
  getTrackHistory: (trackId: string, limit = 50) =>
    axios.get<TrackHistoryResponse>(`/api/v1/radar/tracks/${trackId}/history`, { params: { limit } }).then((r) => r.data),

  /** GET /api/v1/radar/events */
  getEvents: (params?: {
    severity?: string;
    type?: string;
    track_id?: string;
    from_ts?: string;
    to_ts?: string;
    page?: number;
    limit?: number;
  }) => axios.get<EventListResponse>("/api/v1/radar/events", { params }).then((r) => r.data),

  /** GET /api/v1/radar/threat */
  getThreat: () =>
    axios.get<ThreatSummary>("/api/v1/radar/threat").then((r) => r.data),

  /** GET /api/v1/radar/health */
  getHealth: () =>
    axios.get("/api/v1/radar/health").then((r) => r.data),

  /** GET /anti-drone/overview */
  getOverview: () =>
    axios.get<RadarOverviewSnapshot>("/anti-drone/overview").then((r) => r.data),

  /** POST /api/v1/radar/tracks/:id/lock */
  lockTrack: (trackId: string) =>
    axios.post(`/api/v1/radar/tracks/${trackId}/lock`).then((r) => r.data),

  /** POST /api/v1/radar/tracks/:id/unlock */
  unlockTrack: (trackId: string) =>
    axios.post(`/api/v1/radar/tracks/${trackId}/unlock`).then((r) => r.data),
};

export interface RadarOverviewSnapshot {
  success: boolean;
  radars: {
    id: string;
    asset_id: string;
    name: string;
    status: string;
    connection_status: string;
    health_status: string;
    tcp_port: number;
    ip_address?: string;
    latitude?: number;
    longitude?: number;
    circle_range_km?: number;
    range_m?: number;
    bearing_deg?: number;
    fov_deg?: number;
    height_m?: number;
    last_seen_at?: string;
  }[];
  targets: Record<string, any[]>;
  alerts: any[];
  system: {
    status: string;
    mode: string;
    total_radars: number;
    connected_radars: number;
    timestamp: string;
  };
  timestamp: string;
  sequence: number;
}

// ── Mode Control API ──────────────────────────────────────────────────────────

export type SystemMode = "LIVE" | "SIMULATOR";

export interface ModeStatus {
  mode: SystemMode;
  last_change: string | null;
  history: { from: SystemMode; to: SystemMode; timestamp: string }[];
}

export const modeApi = {
  /** POST /mode/set */
  setMode: (mode: SystemMode) =>
    axios.post<{ status: string; mode: SystemMode }>("/mode/set", { mode }).then((r) => r.data),

  /** GET /mode/status */
  getStatus: () =>
    axios.get<ModeStatus>("/mode/status").then((r) => r.data),
};

/**
 * Map pop-up feature types — mirror the backend contract in
 * backend/app/modules/map_popup (nearest cameras, stream tokens, restore list).
 */

export type PopupAlertSource = "alert" | "tracking_alert";

export type PopupSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type CameraMatch = "floor" | "building" | "distance";

export interface PopupCamera {
  camera_id: string;
  name: string;
  status: string;
  distance_m: number | null;
  match: CameraMatch;
  lat: number | null;
  lon: number | null;
  /** Present on the restore list only; false once the live-stream cap is used up. */
  live_allowed?: boolean | null;
}

export interface PopupLocation {
  lat: number | null;
  lon: number | null;
  building_id: string | null;
  floor_id: string | null;
  source: string | null;
}

export interface RestoreAlert {
  source: PopupAlertSource;
  alert_id: string;
  alert_name: string | null;
  alert_type: string | null;
  severity: string | null;
  description: string | null;
  created_at: string | null;
  location: PopupLocation | null;
  location_unknown: boolean;
  cameras: PopupCamera[];
}

export interface PopupLimits {
  max_popups: number;
  max_live_streams: number;
  min_severity: string;
  max_age_hours: number;
}

export interface RestoreResponse {
  alerts: RestoreAlert[];
  /** All qualifying alerts; `alerts` is capped at limits.max_popups. */
  total?: number;
  limits: Partial<PopupLimits>;
}

export interface StreamTokenResponse {
  camera_id: string;
  alert_id: string;
  token: string;
  expires_at: string;
  expires_in: number;
  whep_url: string;
  hls_url: string;
}

/** A pop-up alert as held by the client (restore payload + bookkeeping). */
export interface PopupAlert extends RestoreAlert {
  /** Epoch ms the client first saw this alert. */
  firstSeen: number;
}

/** Repeated identical alerts at one location, shown as a single pop-up. */
export interface PopupGroup {
  key: string;
  /** Newest alert in the group — drives title, time and cameras. */
  latest: PopupAlert;
  alerts: PopupAlert[];
  count: number;
  /** Highest severity among the members. */
  severity: PopupSeverity;
}

export type StreamState =
  | "idle"
  | "paused"
  | "loading"
  | "live"
  | "reconnecting"
  | "error"
  | "offline";

/** The WebSocket events the pop-up feature reacts to. */
export type PopupSocketEvent =
  | { kind: "alert_created"; severity: string | null }
  | { kind: "tracking_alert"; severity: string | null }
  | { kind: "closed"; alertId: string }
  | { kind: "rule_alert"; alertId: string | null; title: string; message: string | null; severity: string }
  | { kind: "reconnected" };

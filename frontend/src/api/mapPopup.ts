import api from "./axios";
import type {
  PopupAlertSource,
  RestoreResponse,
  StreamTokenResponse,
} from "../types/mapPopup";

/** Unacknowledged alerts eligible for a pop-up (severity/age/caps applied server-side). */
export const getUnacknowledgedPopups = () =>
  api.get<RestoreResponse>("/api/map-popup/alerts/unacknowledged");

/** Acknowledge/resolve every qualifying alert, including ones beyond the panel's cap. */
export const acknowledgeAllPopups = () =>
  api.post<{ acknowledged: number; failed: number }>("/api/map-popup/alerts/acknowledge-all");

/**
 * Issue (or refresh) a short-lived stream token for one camera on one alert.
 * 403: camera is not one of the alert's nearest. 409: alert already acknowledged.
 */
export const requestStreamToken = (
  cameraId: string,
  alertId: string,
  alertSource: PopupAlertSource,
) =>
  api.post<StreamTokenResponse>("/api/cameras/stream-token", {
    camera_id: cameraId,
    alert_id: alertId,
    alert_source: alertSource,
  });

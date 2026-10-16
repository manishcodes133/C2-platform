import { fetchAlerts, postDfIntersectionAlert, DfIntersectionPayload, type FetchAlertsParams } from "./alertApi";
import { useAlertStore } from "../store/alertStore";
import { Alert } from "../types/alert.types";

export const getAlerts = async (params?: FetchAlertsParams) => {
  return await fetchAlerts(params);
};

/**
 * Single service layer entry point for creating and adding alerts to the existing alert store pipeline.
 */
export const createAlert = (alert: Alert): void => {
  useAlertStore.getState().addAlert(alert);
};

/**
 * Persists a DF intersection alert to the authoritative backend pipeline.
 */
export const createDfIntersectionAlert = async (payload: DfIntersectionPayload): Promise<any> => {
  try {
    return await postDfIntersectionAlert(payload);
  } catch (err) {
    console.error("Failed to persist DF intersection alert to backend:", err);
  }
};
import { fetchAlerts, postDfIntersectionAlert, DfIntersectionPayload, type FetchAlertsParams } from "./alertApi";
import { useAlertStore } from "../store/alertStore";
import { Alert } from "../types/alert.types";
import api from "../../../api/axios";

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


export type UserRecord = {
  id: string;
  username: string;
  email: string;
  is_active: boolean;
  role_id?: number | null;
};

export const getUsers = () =>
  api.get<UserRecord[]>("/users");


export type AssignAlertRequest = {
  user_ids: string[];
};

export type AssignAlertResponse = {
  message: string;
  alert_id: string;
  assigned_to?: string[];
  assigned_users?: {
    id: string;
    username: string;
    email: string;
  }[];
};

export const assignAlert = (
  alertId: string,
  data: AssignAlertRequest
) =>
  api.post<AssignAlertResponse>(
    `/alerts/${alertId}/assign`,
    data
  );
import api from "./axios";

export type AlertRecord = {
  timestamp: string | null | undefined;
  id: string;
  asset_id?: string | null;
  alert_name?: string | null;
  alert_type?: string | null;
  severity: string;
  status: string;
  description?: string | null;
  acknowledged_by?: string | null;
  acknowledged_by_name?: string | null;
  acknowledged_at?: string | null;
  created_at?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

export const getAlerts = (status?: string) =>
  api.get<AlertRecord[]>("/alerts", {
    params: status ? { status } : undefined,
  });

export const acknowledgeAlert = (alertId: string, userId: string) =>
  api.post(`/alerts/${alertId}/ack`, { user_id: userId });

export const progressAlert = (alertId: string) =>
  api.post(`/alerts/${alertId}/progress`);

export const clearAlert = (alertId: string) =>
  api.post(`/alerts/${alertId}/clear`);

export const simulateAlerts = (count = 50) =>
  api.post<{ created: number; event: string }>("/alerts/simulate", undefined, {
    params: { count },
  });


export type AssignAlertRequest = {
  user_id: string;
};

export type AssignAlertResponse = {
  message: string;
  alert_id: string;
  assigned_to: string;
  username: string;
};

export const assignAlert = (
  alertId: string,
  data: AssignAlertRequest
) =>
  api.post<AssignAlertResponse>(
    `/alerts/${alertId}/assign`,
    data
  );
import { Alert } from "../types/alert.types";

const API_BASE_URL = "http://localhost:8000";

function getAuthHeaders() {
  const token =
    localStorage.getItem("token") ||
    localStorage.getItem("access_token") ||
    localStorage.getItem("authToken");

  return {
    Accept: "application/json",
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

const mapBackendAlert = (item: any): Alert => ({
  id: item.id,
  title: item.alert_name || "Unknown Alert",
  type: item.alert_type || "ALERT",
  severity: item.severity?.toLowerCase() || "low",
  status: item.status?.toLowerCase() || "new",
  sourceDevice: item.asset_id || item.alert_type || "UNKNOWN",
  sector: "A1",
  timestamp: item.created_at || new Date().toISOString(),
  location: {
    lat: item.latitude || 0,
    lon: item.longitude || 0,
  },
  assignedTo: item.acknowledged_by_name || "Unassigned",
  description: item.description || "",
});

export const fetchAlerts = async (): Promise<Alert[]> => {
  console.log("🔥 FETCH ALERTS API CALLED");

  const res = await fetch(`${API_BASE_URL}/alerts/`, {
    method: "GET",
    headers: getAuthHeaders(),
    credentials: "include",
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch alerts: ${res.status}`);
  }

  const data = await res.json();
  console.log("✅ REAL BACKEND ALERTS:", data);

  return data.map(mapBackendAlert);
};

export const acknowledgeAlert = async (alertId: string) => {
  const res = await fetch(`${API_BASE_URL}/alerts/${alertId}/ack`, {
    method: "POST",
    headers: getAuthHeaders(),
    credentials: "include",
    body: JSON.stringify({
      user_id: localStorage.getItem("user_id"),
    }),
  });

  if (!res.ok) {
    throw new Error(`Failed to acknowledge alert: ${res.status}`);
  }

  return res.json();
};

export const resolveAlert = async (alertId: string) => {
  const res = await fetch(`${API_BASE_URL}/alerts/${alertId}/clear`, {
    method: "POST",
    headers: getAuthHeaders(),
    credentials: "include",
  });

  if (!res.ok) {
    throw new Error(`Failed to resolve alert: ${res.status}`);
  }

  return res.json();
};
import { getApiBaseUrl } from "../../../api/endpoints";
import { Alert } from "../types/alert.types";
import { resolveAlertTitle } from "../../../utils/alertTitle";

const API_BASE_URL = getApiBaseUrl();
//  const API_BASE_URL = "http://127.0.0.1:8000";

/* ================= AUTH ================= */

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

/* ================= USER ================= */

// const USER_ID =
//   localStorage.getItem("user_id") ||
//   "2e052f3d-0821-4f1a-b172-7bb200f4eece";

const storedUser = localStorage.getItem("user");

const USER_ID = storedUser
  ? JSON.parse(storedUser).id
  : null;
  
  
/* ================= ALERT MAPPER ================= */

const mapBackendAlert = (item: any): Alert => ({
  id: item.id,
  title: resolveAlertTitle({
    alert_name: item.alert_name,
    alert_type: item.alert_type,
    description: item.description,
  }),
  type: item.alert_type || "ALERT",
  severity: item.severity?.toLowerCase() || "low",
  status: item.status?.toLowerCase() || "new",

  sourceDevice:
    item.other?.source ||
    item.asset_id ||
    item.alert_type ||
    "UNKNOWN",

  sector: item.other?.sector || "A1",

  timestamp:
    item.created_at ||
    "",
  created_at: item.created_at || "",
  updated_at: item.updated_at || "",

  location: {
    lat: item.latitude || null,
    lon: item.longitude || null,
  },

  cameraId: item.camera_id || undefined,
  providerCameraId: item.provider_camera_id || undefined,

  assignedTo:
    item.acknowledged_by_name ||
    "Unassigned",

  description:
    item.description || "",

  other: item.other || {},
});

/* =========================================================
   FETCH ALERTS
========================================================= */

export type FetchAlertsParams = {
  status?: string;
  severity?: string;
  search?: string;
  sortBy?: string;
  limit?: number;
  offset?: number;
};

export type PaginatedAlertsResponse = {
  items: Alert[];
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
  page?: number;
  page_size?: number;
  tab_counts?: Record<string, number>;
  severity_counts?: Record<string, number>;
};

export const fetchAlerts = async (
  params?: FetchAlertsParams
): Promise<PaginatedAlertsResponse> => {
  const query = new URLSearchParams();
  if (params?.status && params.status !== "ALL") query.set("status", params.status);
  if (params?.severity && params.severity !== "ALL") query.set("severity", params.severity);
  if (params?.search?.trim()) query.set("search", params.search.trim());
  if (params?.sortBy) query.set("sort_by", params.sortBy);
  if (params?.limit !== undefined) query.set("limit", String(params.limit));
  if (params?.offset !== undefined) query.set("offset", String(params.offset));

  const qs = query.toString();
  const url = `${API_BASE_URL}/alerts/${qs ? `?${qs}` : ""}`;

  const res = await fetch(url, {
    method: "GET",
    headers: getAuthHeaders(),
    credentials: "include",
  });

  if (!res.ok) {
    throw new Error(
      `Failed to fetch alerts: ${res.status}`
    );
  }

  const data = await res.json();

  if (Array.isArray(data)) {
    const items = data.map(mapBackendAlert);
    return {
      items,
      total: items.length,
      limit: items.length,
      offset: 0,
      has_more: false,
    };
  }

  return {
    items: (data.items || []).map(mapBackendAlert),
    total: data.total ?? 0,
    limit: data.limit ?? 50,
    offset: data.offset ?? 0,
    has_more: Boolean(data.has_more),
    page: data.page,
    page_size: data.page_size,
    tab_counts: data.tab_counts,
    severity_counts: data.severity_counts,
  };
};

/* =========================================================
   ACKNOWLEDGE ALERT
========================================================= */

export const acknowledgeAlert = async (
  alertId: string
) => {
  console.log("🚨 ACK ALERT:", alertId);

  const res = await fetch(
    `${API_BASE_URL}/alerts/${alertId}/ack`,
    {
      method: "POST",
      headers: getAuthHeaders(),
      credentials: "include",

      body: JSON.stringify({
        user_id: USER_ID,
      }),
    }
  );

  if (!res.ok) {
    const errorText = await res.text();

    console.error(
      "❌ ACK ALERT ERROR:",
      errorText
    );

    throw new Error(
      `Failed to acknowledge alert: ${res.status}`
    );
  }

  const data = await res.json();

  console.log("✅ ALERT ACKNOWLEDGED:", data);

  return data;
};



/* =========================================================
   MOVE ALERT TO IN_PROGRESS
========================================================= */

export const progressAlert = async (
  alertId: string
) => {
  console.log("🚀 MOVE ALERT TO IN_PROGRESS:", alertId);

  const res = await fetch(
    `${API_BASE_URL}/alerts/${alertId}/progress`,
    {
      method: "POST",
      headers: getAuthHeaders(),
      credentials: "include",
    }
  );

  if (!res.ok) {
    const errorText = await res.text();

    console.error(
      "❌ PROGRESS ALERT ERROR:",
      errorText
    );

    throw new Error(
      `Failed to move alert to IN_PROGRESS: ${res.status}`
    );
  }

  const data = await res.json();

  console.log(
    "✅ ALERT MOVED TO IN_PROGRESS:",
    data
  );

  return data;
};

/* =========================================================
   RESOLVE ALERT
========================================================= */

export const resolveAlert = async (
  alertId: string
) => {
  console.log("✅ RESOLVE ALERT:", alertId);

  const res = await fetch(
    `${API_BASE_URL}/alerts/${alertId}/clear`,
    {
      method: "POST",
      headers: getAuthHeaders(),
      credentials: "include",
    }
  );

  if (!res.ok) {
    const errorText = await res.text();

    console.error(
      "❌ RESOLVE ALERT ERROR:",
      errorText
    );

    throw new Error(
      `Failed to resolve alert: ${res.status}`
    );
  }

  const data = await res.json();

  console.log("✅ ALERT RESOLVED:", data);

  return data;
};

/* =========================================================
   GET SOP BY ALERT
========================================================= */

export const getSopByAlert = async (
  alertId: string
) => {
  console.log("📘 FETCH SOP:", alertId);

  const res = await fetch(
    `${API_BASE_URL}/sop/alert/${alertId}`,
    {
      method: "GET",
      headers: getAuthHeaders(),
      credentials: "include",
    }
  );

  if (!res.ok) {
    const errorText = await res.text();

    console.error(
      "❌ FETCH SOP ERROR:",
      errorText
    );

    throw new Error(
      `Failed to fetch SOP: ${res.status}`
    );
  }

  const data = await res.json();

  console.log("✅ SOP FETCHED:", data);

  return data;
};

/* =========================================================
   LAUNCH SOP
========================================================= */

export const launchSop = async (
  alertId: string
) => {
  console.log("🚀 LAUNCH SOP:", alertId);

  const res = await fetch(
    `${API_BASE_URL}/sop/alert/${alertId}/launch`,
    {
      method: "POST",
      headers: getAuthHeaders(),
      credentials: "include",

      body: JSON.stringify({
        user_id: USER_ID,
      }),
    }
  );

  if (!res.ok) {
    const errorText = await res.text();

    console.error(
      "❌ LAUNCH SOP ERROR:",
      errorText
    );

    throw new Error(
      `Failed to launch SOP: ${res.status}`
    );
  }

  const data = await res.json();

  console.log("✅ SOP LAUNCHED:", data);

  return data;
};

/* =========================================================
   COMPLETE SOP STEP
========================================================= */

export const completeSopStep = async (
  stepId: string,
  note?: string
) => {
  console.log("✅ COMPLETE SOP STEP:", stepId);

  const res = await fetch(
    `${API_BASE_URL}/sop/steps/${stepId}/complete`,
    {
      method: "POST",
      headers: getAuthHeaders(),
      credentials: "include",

      body: JSON.stringify({
        note: note || null,
      }),
    }
  );

  if (!res.ok) {
    const errorText = await res.text();

    console.error(
      "❌ COMPLETE SOP STEP ERROR:",
      errorText
    );

    throw new Error(
      `Failed to complete SOP step: ${res.status}`
    );
  }

  const data = await res.json();

  console.log(
    "✅ SOP STEP COMPLETED:",
    data
  );

  return data;
};

/* =========================================================
   ADD SOP STEP NOTE
========================================================= */

export const addSopStepNote = async (
  stepId: string,
  note: string
) => {
  console.log("📝 ADD SOP NOTE:", stepId);

  const res = await fetch(
    `${API_BASE_URL}/sop/steps/${stepId}/note`,
    {
      method: "POST",
      headers: getAuthHeaders(),
      credentials: "include",

      body: JSON.stringify({
        note,
      }),
    }
  );

  if (!res.ok) {
    const errorText = await res.text();

    console.error(
      "❌ ADD SOP NOTE ERROR:",
      errorText
    );

    throw new Error(
      `Failed to add SOP note: ${res.status}`
    );
  }

  const data = await res.json();

  console.log("✅ SOP NOTE ADDED:", data);

  return data;
};


export type DfIntersectionPayload = {
  lat: number;
  lon: number;
  df1?: string;
  df2?: string;
  confidence?: number;
  description?: string;
  dfDistances?: { name: string; distanceKm: number }[];
};

export const postDfIntersectionAlert = async (payload: DfIntersectionPayload): Promise<any> => {
  const res = await fetch(`${API_BASE_URL}/alerts/df-intersection`, {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errorText = await res.text();
    console.error("❌ POST DF INTERSECTION ALERT ERROR:", errorText);
    throw new Error(`Failed to post DF intersection alert: ${res.status}`);
  }

  const data = await res.json();
  return data;
};



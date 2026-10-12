import { getApiBaseUrl } from "../../../api/endpoints";
    import {
  DashboardFilters,
  ReportingDashboardResponse,
} from "../types/reporting.types";
 
const API_BASE_URL = getApiBaseUrl();
 
/* ================= AUTH HEADERS ================= */
 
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
 
/* ================= NORMALIZERS ================= */
 
function normalizeModule(module?: string) {
  if (!module || module === "All") return "";
 
  const map: Record<string, string> = {
    Radar: "RADAR",
    RF: "RF_SIGNAL",
    DF: "DIRECTION_FINDER",
    Jammer: "JAMMER",
    Vehicle: "VEHICLE",
    Geofence: "GEOFENCE",
  };
 
  return map[module] || module.toUpperCase();
}
 
function normalizeSeverity(severity?: string) {
  if (!severity || severity === "All") return "";
  return severity.toUpperCase();
}
 
function normalizeStatus(status?: string) {
  if (!status || status === "All") return "";
  return status.toUpperCase();
}
 
/* ================= QUERY BUILDER ================= */
 
function buildDashboardQuery(filters: DashboardFilters = {}) {
  const params = new URLSearchParams();
 
  const module = normalizeModule(filters.module);
  const severity = normalizeSeverity(filters.severity);
  const status = normalizeStatus(filters.status);
 
  if (module) params.append("module", module);
  if (severity) params.append("severity", severity);
  if (status) params.append("status", status);
  if (filters.fromDate) params.append("from_date", filters.fromDate);
  if (filters.toDate) params.append("to_date", filters.toDate);
 
  return params.toString();
}
 
/* ================= COLORS ================= */
 
function getSeverityColor(severity?: string) {
  const key = severity?.toLowerCase();
 
  if (key === "critical") return "#EF4444";
  if (key === "high") return "#F97316";
  if (key === "medium") return "#FACC15";
  if (key === "low") return "#22C55E";
 
  return "#11C1CA";
}
 
function getModuleColor(index: number) {
  const colors = ["#11C1CA", "#EF4444", "#F97316", "#8B5CF6", "#22C55E"];
  return colors[index % colors.length];
}
 
/* ================= DASHBOARD DATA ================= */
 
export async function getReportingDashboardData(
  filters: DashboardFilters = {}
): Promise<ReportingDashboardResponse> {
  const query = buildDashboardQuery(filters);
 
  const url = query
    ? `${API_BASE_URL}/reports/dashboard-summary?${query}`
    : `${API_BASE_URL}/reports/dashboard-summary`;
 
  console.log("📊 REPORTING DASHBOARD API:", url);
 
  const res = await fetch(url, {
    method: "GET",
    headers: getAuthHeaders(),
    credentials: "include",
  });
 
  if (!res.ok) {
    const errorText = await res.text();
    console.error("❌ Reporting dashboard API error:", errorText);
    throw new Error(`Failed to fetch reporting dashboard: ${res.status}`);
  }
 
  const data = await res.json();
 
  const totalAlerts = Number(data.totalAlerts || 0);
  const criticalAlerts = Number(data.criticalAlerts || 0);
  const activeIncidents = Number(data.activeIncidents || 0);
 
  const moduleAlerts = (data.alertsByModule || []).map(
    (item: any, index: number) => ({
      module: item.module || item.alert_type || "UNKNOWN",
      count: Number(item.count || 0),
      color: getModuleColor(index),
    })
  );
 
  const severityData = (data.alertsBySeverity || []).map((item: any) => {
    const count = Number(item.count || 0);
    const severity = String(item.severity || "low").toLowerCase();
 
    return {
      severity,
      label: String(item.severity || "LOW").toUpperCase(),
      count,
      percentage:
        totalAlerts > 0 ? `${Math.round((count / totalAlerts) * 100)}%` : "0%",
      color: getSeverityColor(severity),
    };
  });
 console.log("RAW DASHBOARD API RESPONSE", data);

const trendData = data.trendData || [];

console.log("TREND DATA FROM API", trendData);

  return {
    summaryCards: [
      {
        id: "total-alerts",
        title: "Total Alerts",
        value: String(totalAlerts),
        change: "Live DB",
        color: "#EF4444",
      },
      {
        id: "critical-alerts",
        title: "Critical Alerts",
        value: String(criticalAlerts),
        change: "Live DB",
        color: "#F97316",
      },
      {
        id: "active-incidents",
        title: "Active Incidents",
        value: String(activeIncidents),
        change: "Live DB",
        color: "#8B5CF6",
      },
      {
        id: "active-missions",
        title: "Active Missions",
        value: "0",
        change: "Not connected",
        color: "#22C55E",
      },
      {
        id: "connected-devices",
        title: "Connected Devices",
        value: "0",
        change: "Not connected",
        color: "#3B82F6",
      },
      {
        id: "system-health",
        title: "System Health",
        value: "0.0%",
        change: "Not connected",
        color: "#06B6D4",
      },
    ],
 
    moduleAlerts,
    severityData,
 
    // trendData: data.trendData || [],
    trendData,
    alertFeed: data.alertFeed || [],
    reports: data.reports || [],
    missions: data.missions || [],
 
    totalAlerts,
    criticalAlerts,
    activeIncidents,
    alertsByModule: data.alertsByModule || [],
    alertsBySeverity: data.alertsBySeverity || [],
 
    meta: {
      source: "Live DB",
      generatedAt: new Date().toISOString(),
    },
  };
}
 
/* ================= REPORT GENERATION ================= */
 
export type ReportPayload = {
  name?: string;
  type?: string;
  description?: string;
  module?: string;
  severity?: string;
  status?: string;
  format?: string;
  fromDate?: string;
  toDate?: string;
  from_date?: string;
  to_date?: string;
};
 
function normalizeReportPayload(payload: ReportPayload) {
  return {
    ...payload,
    module: normalizeModule(payload.module),
    severity: normalizeSeverity(payload.severity),
    status: normalizeStatus(payload.status),
    from_date: payload.from_date || payload.fromDate,
    to_date: payload.to_date || payload.toDate,
  };
}
 
// export async function generateReport(payload: ReportPayload) {
//   const body = normalizeReportPayload(payload);
 
//   const res = await fetch(`${API_BASE_URL}/reports/generate-download`, {
//     method: "POST",
//     headers: getAuthHeaders(),
//     credentials: "include",
//     body: JSON.stringify(body),
//   });
 
//   if (!res.ok) {
//     const errorText = await res.text();
//     console.error("❌ Generate report failed:", errorText);
//     throw new Error(`Failed to generate report: ${res.status}`);
//   }
 
//   return res.json();
// }
 
export async function generateReport(payload: ReportPayload) {
  const body = normalizeReportPayload(payload);
 
  const res = await fetch(`${API_BASE_URL}/reports/generate-download`, {
    method: "POST",
    headers: getAuthHeaders(),
    credentials: "include",
    body: JSON.stringify(body),
  });
 
  if (!res.ok) {
    const errorText = await res.text();
    console.error(" Generate report failed:", errorText);
    throw new Error(`Failed to generate report: ${res.status}`);
  }
 
  return res.blob();
}
 
export async function previewReport(payload: ReportPayload) {
  const body = normalizeReportPayload(payload);
 
  const res = await fetch(`${API_BASE_URL}/reports/preview`, {
    method: "POST",
    headers: getAuthHeaders(),
    credentials: "include",
    body: JSON.stringify(body),
  });
 
  if (!res.ok) {
    const errorText = await res.text();
    console.error("❌ Preview report failed:", errorText);
    throw new Error(`Failed to preview report: ${res.status}`);
  }
 
  return res.json();
}
 
/* ================= DOWNLOAD REPORT ================= */
 
export async function downloadReport(reportId: string, fileName = "report.pdf") {
  const res = await fetch(`${API_BASE_URL}/reports/download/${reportId}`, {
    method: "GET",
    headers: getAuthHeaders(),
    credentials: "include",
  });
 
  if (!res.ok) {
    const errorText = await res.text();
    console.error("❌ Download report failed:", errorText);
    throw new Error(`Failed to download report: ${res.status}`);
  }
 
  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
 
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
 
  link.remove();
  window.URL.revokeObjectURL(url);
}

export async function getAlertTrendData(filters: DashboardFilters = {}) {
  const query = buildDashboardQuery(filters);

  const url = query
    ? `${API_BASE_URL}/reports/alert-trend?${query}`
    : `${API_BASE_URL}/reports/alert-trend`;

  console.log("📈 ALERT TREND API:", url);

  const res = await fetch(url, {
    method: "GET",
    headers: getAuthHeaders(),
    credentials: "include",
  });

  if (!res.ok) {
    const errorText = await res.text();
    console.error("❌ Alert trend API error:", errorText);
    throw new Error(`Failed to fetch alert trend: ${res.status}`);
  }

  return res.json();
}

export async function getReportHistory() {
  const url = `${API_BASE_URL}/reports/history`;

  console.log("📄 REPORT HISTORY API:", url);

  const res = await fetch(url, {
    method: "GET",
    headers: getAuthHeaders(),
    credentials: "include",
  });

  if (!res.ok) {
    const errorText = await res.text();
    console.error("❌ Report history API error:", errorText);
    throw new Error(`Failed to fetch report history: ${res.status}`);
  }

  return res.json();
}

export async function getAssetCount() {
  const res = await fetch(
    `${getApiBaseUrl()}/assets/count`,
    {
      method: "GET",
      headers: getAuthHeaders(),
      credentials: "include",
    }
  );

  if (!res.ok) {
    throw new Error("Failed to fetch asset count");
  }

  return res.json();
}

export async function getAssets() {
  const res = await fetch(`${API_BASE_URL}/assets/`, {
    method: "GET",
    headers: getAuthHeaders(),
    credentials: "include",
  });

  if (!res.ok) {
    throw new Error("Failed to fetch assets");
  }

  return res.json();
}
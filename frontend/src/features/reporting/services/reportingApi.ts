import { mockReportingDashboardData } from "../data/mockReportingData";
import {
  ReportingDashboardResponse,
  TimeRange,
} from "../types/reporting.types";

const USE_MOCK_DATA = false;

const API_BASE_URL = "http://127.0.0.1:8000";

const REPORTING_ENDPOINTS = {
  dashboardSummary: `${API_BASE_URL}/reports/dashboard-summary`,
};

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    method: "GET",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`API Error: ${response.status} ${response.statusText}`);
  }

  return response.json() as Promise<T>;
}

export async function getReportingDashboardData(
  range: TimeRange = "Last 24H"
): Promise<ReportingDashboardResponse> {
  if (USE_MOCK_DATA) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return mockReportingDashboardData;
  }

//   const url = `${REPORTING_ENDPOINTS.dashboardSummary}?range=${encodeURIComponent(
//     range
//   )}`
const url = `${REPORTING_ENDPOINTS.dashboardSummary}`
  ;

  return fetchJson<ReportingDashboardResponse>(url);
}
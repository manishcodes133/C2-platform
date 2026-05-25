import { mockReportingDashboardData } from "../data/mockReportingData";

import {
  DashboardFilters,
  ReportingDashboardResponse,
  CreateReportPayload,
  GeneratedReportResponse,
} from "../types/reporting.types";

const USE_MOCK_DATA = false;

const API_BASE_URL ="http://127.0.0.1:8000";

const REPORTING_ENDPOINTS = {
  dashboardSummary: `${API_BASE_URL}/reports/dashboard-summary`,
  previewReport: `${API_BASE_URL}/reports/preview`,
  generateReport: `${API_BASE_URL}/reports/generate`,
  reportHistory: `${API_BASE_URL}/reports/history`,
  downloadReport: (reportId: string) =>
    `${API_BASE_URL}/reports/${reportId}/download`,
};

async function fetchJson<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetch(url, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  if (!response.ok) {
    let message = `API Error: ${response.status} ${response.statusText}`;

    try {
      const errorData = await response.json();
      message = errorData?.detail || errorData?.message || message;
    } catch {
      // ignore non-json error
    }

    throw new Error(message);
  }

  return response.json() as Promise<T>;
}

export async function getReportingDashboardData(
  filters: DashboardFilters = {}
): Promise<ReportingDashboardResponse> {
  if (USE_MOCK_DATA) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return mockReportingDashboardData;
  }

  const query = new URLSearchParams();

  if (filters.module) query.append("module", filters.module);
  if (filters.severity) query.append("severity", filters.severity);
  if (filters.status) query.append("status", filters.status);
  if (filters.fromDate) query.append("fromDate", filters.fromDate);
  if (filters.toDate) query.append("toDate", filters.toDate);

  const url = query.toString()
    ? `${REPORTING_ENDPOINTS.dashboardSummary}?${query.toString()}`
    : REPORTING_ENDPOINTS.dashboardSummary;

  return fetchJson<ReportingDashboardResponse>(url, {
    method: "GET",
  });
}

export async function previewReport(
  payload: CreateReportPayload
): Promise<any> {
  return fetchJson<any>(REPORTING_ENDPOINTS.previewReport, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function generateReport(
  payload: CreateReportPayload
): Promise<GeneratedReportResponse> {
  return fetchJson<GeneratedReportResponse>(
    REPORTING_ENDPOINTS.generateReport,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function getReportHistory(): Promise<GeneratedReportResponse[]> {
  return fetchJson<GeneratedReportResponse[]>(
    REPORTING_ENDPOINTS.reportHistory,
    {
      method: "GET",
    }
  );
}

export async function downloadReport(reportId: string): Promise<Blob> {
  const response = await fetch(REPORTING_ENDPOINTS.downloadReport(reportId), {
    method: "GET",
    credentials: "include",
  });

  if (!response.ok) {
    throw new Error(`Download failed: ${response.status}`);
  }

  return response.blob();
}
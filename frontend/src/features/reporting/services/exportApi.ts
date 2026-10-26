import { getApiBaseUrl } from "../../../api/endpoints";
const API_BASE_URL = getApiBaseUrl();

export type ExportFormat = "PDF" | "Excel" | "CSV";

export async function exportReport(payload: {
  format: ExportFormat;
  fromDate: string;
  toDate: string;
}) {
  const response = await fetch(`${API_BASE_URL}/reports/export`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`Export failed: ${response.status}`);
  }

  return response.blob();
}
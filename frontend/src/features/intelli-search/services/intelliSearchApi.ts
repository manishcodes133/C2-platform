import api from "../../../api/axios";

export interface SourceInfo {
  type: string;
  count: number;
}

export interface AlertDetail {
  id?: string;
  alert_name?: string;
  alert_type?: string;
  severity?: string;
  status?: string;
  description?: string;
  created_at?: string;
  occurrence_count?: number;
  location?: string;
  camera?: string;
  latitude?: number;
  longitude?: number;
}

export interface AssetDetail {
  id?: string;
  name?: string;
  type?: string;
  status?: string;
  signal_source?: string;
  frequency?: number;
  ip_address?: string;
  device_code?: string;
  height_m?: number;
  range_m?: number;
  bearing_deg?: number;
  fov_deg?: number;
  location?: string;
  created_at?: string;
  latitude?: number;
  longitude?: number;
}

export interface ChatMessageHistoryItem {
  role: "user" | "assistant";
  content: string;
}

export interface ChatRequest {
  message: string;
  history?: ChatMessageHistoryItem[];
}

export interface GraphDataItem {
  label: string;
  count: number;
  color?: string;
  value2?: number;
  low?: number;
  high?: number;
  open?: number;
  close?: number;
  target?: number;
  start?: number;
  duration?: number;
  group?: string;
  values?: number[];
}

export interface GraphSeries {
  name: string;
  data: { label: string; count: number }[];
}

export interface GraphPoint {
  x: number;
  y: number;
  z?: number;
  label?: string;
  color?: string;
  group?: string;
}

export interface GraphNode {
  id: string;
  label: string;
  value: number;
  color?: string;
}

export interface GraphLink {
  source: string;
  target: string;
  value: number;
}

export interface GraphHierarchyNode {
  name: string;
  value?: number;
  color?: string;
  children?: GraphHierarchyNode[];
}

// The full canonical chart_type taxonomy (~77 types) the backend can resolve
// a free-text chart request to. See backend chart_builder.py CHART_ALIASES.
export type ChartType = string;

export interface GraphData {
  graph_type: "time" | "severity" | "status" | "camera" | string;
  chart_type?: ChartType | null;
  title: string;
  total: number;
  data: GraphDataItem[];
  series?: GraphSeries[] | null;
  points?: GraphPoint[] | null;
  nodes?: GraphNode[] | null;
  links?: GraphLink[] | null;
  hierarchy?: GraphHierarchyNode | null;
  x_label?: string | null;
  y_label?: string | null;
}

export interface ChatResponse {
  answer: string;
  sources: SourceInfo[];
  error?: string | null;
  total_count?: number;
  total_alerts_count?: number;
  total_assets_count?: number;
  alerts?: AlertDetail[];
  assets?: AssetDetail[];
  has_more?: boolean;
  query_type?: string;
  is_map_only?: boolean;
  is_graph_only?: boolean;
  graph_data?: GraphData;
  offset?: number;
}

export const postIntelliSearchChat = async (
  message: string,
  history?: ChatMessageHistoryItem[]
): Promise<ChatResponse> => {
  const token = localStorage.getItem("token");
  const headers: Record<string, string> = {};
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const response = await api.post<ChatResponse>(
    "/api/intelli-search/chat",
    { message, history: history || [] },
    { headers }
  );
  return response.data;
};

export const getIntelliSearchStats = async (): Promise<{ asset_count: number }> => {
  const token = localStorage.getItem("token");
  const headers: Record<string, string> = {};
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const response = await api.get<{ asset_count: number }>("/api/intelli-search/stats", { headers });
  return response.data;
};

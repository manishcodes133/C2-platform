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
}

export interface GraphData {
  graph_type: "time" | "severity" | "status" | "camera" | string;
  title: string;
  total: number;
  data: GraphDataItem[];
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

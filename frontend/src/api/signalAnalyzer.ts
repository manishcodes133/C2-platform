import api from "./axios";

export interface LiveConnectRequest {
  host?: string;
  port?: number;
  connection_type?: string;
}

export const startSignalStream = () => api.post("/signal/stream/start");
export const stopSignalStream = () => api.post("/signal/stream/stop");
export const playWav = () => api.post("/signal/play");
export const pauseWav = () => api.post("/signal/pause");
export const stopWav = () => api.post("/signal/stop");
export const liveConnect = (payload: LiveConnectRequest = {}) => api.post("/signal/live/connect", payload);
export const liveDisconnect = () => api.post("/signal/live/disconnect");
export const authenticateOperatorForSignalAnalyzer = (payload: { operator_id: number }) =>
  api.post("/signal/analyzer/authenticate", payload);
export const getDecodioConfig = () => api.get<{
  enabled: boolean;
  host: string;
  port: number;
}>("/decodio/config");
export interface DecodioHealth { connected: boolean; host: string; port: number; last_message_at: string | null; }
export const getDecodioHealth = () => api.get<DecodioHealth>("/decodio/health", {timeout: 5000});

export const uploadWavFile = (file: File) => {
  const formData = new FormData();
  formData.append("file", file);
  return api.post("/signal/upload", formData);
};


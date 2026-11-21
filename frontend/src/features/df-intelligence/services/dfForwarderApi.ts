import api from "../../../api/axios";

export interface DFTcpTargetStatus {
  system_id: string;
  enabled: boolean;
  host: string;
  port: number;
  packets_sent: number;
  last_sent_at?: string | null;
  last_error?: string | null;
}

export interface DFTcpForwarderStatusResponse {
  targets: Record<string, DFTcpTargetStatus>;
  default_host: string;
  default_port: number;
  /** TCP clients (the jammer) currently connected to the backend forwarder. */
  connected_clients_count?: number;
}

export interface DFTcpForwarderToggleRequest {
  system_id: string;
  enabled: boolean;
  target_host?: string;
  target_port?: number;
}

export interface DFTcpForwarderSendNowRequest {
  system_id: string;
  reading: Record<string, any>;
  target_host?: string;
  target_port?: number;
}

export const getDfForwarderStatus = async (): Promise<DFTcpForwarderStatusResponse> => {
  const res = await api.get<DFTcpForwarderStatusResponse>("/direction-finders/tcp-forwarder/status");
  return res.data;
};

export const toggleDfForwarder = async (
  payload: DFTcpForwarderToggleRequest
): Promise<DFTcpTargetStatus> => {
  const res = await api.post<DFTcpTargetStatus>("/direction-finders/tcp-forwarder/toggle", payload);
  return res.data;
};

export const sendDfForwarderNow = async (
  payload: DFTcpForwarderSendNowRequest
): Promise<{ ok: boolean; system_id: string; clients_count?: number; sent?: boolean }> => {
  const res = await api.post<{ ok: boolean; system_id: string; clients_count?: number; sent?: boolean }>(
    "/direction-finders/tcp-forwarder/send-now",
    payload
  );
  return res.data;
};

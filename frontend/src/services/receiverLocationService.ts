import api from "../api/axios";

export type ReceiverLocation = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  status: string;
  receiver_type?: string;
};

export const getReceiverLocations = async (
  min_freq_hz?: number,
  max_freq_hz?: number,
): Promise<ReceiverLocation[]> => {
  const params: any = {};
  if (min_freq_hz !== undefined && !isNaN(min_freq_hz)) {
    params.min_freq_hz = Math.round(min_freq_hz);
  }
  if (max_freq_hz !== undefined && !isNaN(max_freq_hz)) {
    params.max_freq_hz = Math.round(max_freq_hz);
  }
  const res = await api.get<ReceiverLocation[]>('/api/receiver-locations', { params });
  return res.data;
};

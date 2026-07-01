import api from "../api/axios";

export type ReceiverLocation = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  status: string;
  receiver_type?: string;
};

export const getReceiverLocations = async (): Promise<ReceiverLocation[]> => {
  const res = await api.get<ReceiverLocation[]>('/api/receiver-locations');
  return res.data;
};

import api from "../api/axios";

/** A receiver as the backend returns it: position and status are only present when stored. */
export type ReceiverLocationResponse = {
  id: string;
  name?: string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
  status?: string | null;
  receiver_type?: string | null;
  connection_status?: string | null;
  last_seen?: string | null;
};

/** A validated receiver shared by the Receiver Locations and Location List cards. */
export type ReceiverLocation = {
  id: string;
  name: string | null;
  receiver_type: string | null;
  /** Null unless the backend supplied a valid position (both values, within range). */
  latitude: number | null;
  longitude: number | null;
  status: "ONLINE" | "OFFLINE" | "UNKNOWN";
  last_seen: string | null;
};

export const getReceiverLocations = async (
  min_freq_hz?: number,
  max_freq_hz?: number,
): Promise<ReceiverLocationResponse[]> => {
  const params: any = {};
  if (min_freq_hz !== undefined && !isNaN(min_freq_hz)) {
    params.min_freq_hz = Math.round(min_freq_hz);
  }
  if (max_freq_hz !== undefined && !isNaN(max_freq_hz)) {
    params.max_freq_hz = Math.round(max_freq_hz);
  }
  // A bounded wait: a stalled request must end as an error instead of blocking later refreshes.
  const res = await api.get<ReceiverLocationResponse[]>('/api/receiver-locations', { params, timeout: 15000 });
  return res.data;
};

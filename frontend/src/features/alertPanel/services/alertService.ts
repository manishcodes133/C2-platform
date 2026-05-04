import { fetchAlerts } from "./alertApi";

export const getAlerts = async () => {
  return await fetchAlerts();
};
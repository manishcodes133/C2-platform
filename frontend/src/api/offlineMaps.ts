import api from './axios';
export type OfflineMapConfig = {
  revision: string; enabled: boolean; url: string; attribution: string;
  min_zoom: number; max_zoom: number; tms: boolean;
  arcgis_enabled: boolean; arcgis_api_key: string;
};
export const getOfflineMaps = () => api.get<OfflineMapConfig>('/geospatial/offline-maps');
export const saveOfflineMaps = (value: OfflineMapConfig) => api.put<OfflineMapConfig>('/geospatial/offline-maps', value);

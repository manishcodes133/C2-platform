export type Alert = {
  id: string;
  title: string;
  type: string;
  severity: string;
  status: string;
  sourceDevice: string;
  sector: string;
  timestamp: string;
  location: {
    lat: number | null;
    lon: number | null;
  };
  assignedTo?: string;
  description?: string;
  module?: string;
  locationName?: string;
  source?: string;
  alertType?: string;
  cameraId?: string;
  providerCameraId?: string;
};
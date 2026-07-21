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
    lat: number;
    lon: number;
  };
  assignedTo?: string;
  description?: string;
  module?: string;
  locationName?: string;
  source?: string;
  alertType?: string;
};
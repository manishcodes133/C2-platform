import { Alert } from "../types/alert.types";

export const fetchAlerts = async (): Promise<Alert[]> => {
  return [
    {
      id: "1",
      title: "Intrusion Detected",
      type: "ALERT",
      severity: "critical",
      status: "new",
      sourceDevice: "RADAR_01",
      sector: "A1",
      timestamp: new Date().toISOString(),
      location: { lat: 28.6, lon: 77.2 },
      assignedTo: "Operator 1",
    },
  ];
};
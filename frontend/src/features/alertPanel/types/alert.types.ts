export type AlertSeverity = "critical" | "high" | "medium" | "low";

export type AlertStatus =
  | "new"
  | "acknowledged"
  | "in-progress"
  | "resolved";

export interface Alert {
  id: string;
  title: string;
  type: string;
  severity: AlertSeverity;
  status: AlertStatus;
  sourceDevice: string;
  sector: string;
  timestamp: string;
  location: {
    lat: number;
    lon: number;
  };
  assignedTo?: string;
}
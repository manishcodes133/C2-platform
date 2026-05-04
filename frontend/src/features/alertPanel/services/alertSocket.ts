import { Alert } from "../types/alert.types";

export const connectAlertSocket = (onMessage: (a: Alert) => void) => {
  setInterval(() => {
    const alert: Alert = {
      id: Math.random().toString(),
      title: "RF Jamming Detected",
      type: "ALERT",
      severity: "high",
      status: "new",
      sourceDevice: "RF_SENSOR",
      sector: "B2",
      timestamp: new Date().toISOString(),
      location: { lat: 28.5, lon: 77.1 },
    };

    onMessage(alert);
  }, 5000);
};
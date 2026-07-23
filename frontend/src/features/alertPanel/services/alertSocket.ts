import { Alert } from "../types/alert.types";

import { getWsUrl } from "../../../utils/url";
const WS_URL = getWsUrl("/ws"); // adjust if your backend uses different path

export const connectAlertSocket = (onMessage: (a: Alert) => void) => {
  const socket = new WebSocket(WS_URL);

  socket.onopen = () => {
    console.log("✅ WebSocket connected");
  };

  socket.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);

      console.log("📡 WS event:", data);

      //  handle different backend events
      if (data.event === "alerts_simulated") {
        // optional: refetch alerts instead
        return;
      }

      if (data.event === "alert_acknowledged") {
        // you can trigger refetch instead
        return;
      }

      if (data.event === "alert_cleared") {
        return;
      }

      // if backend sends full alert object
      if (data.alert) {
        const a = data.alert;

        const mapped: Alert = {
          id: a.id,
          title: a.alert_name,
          type: a.alert_type,
          severity: a.severity.toLowerCase(),
          status: a.status.toLowerCase(),
          sourceDevice: a.asset_id || "UNKNOWN",
          sector: "A1",
          timestamp: a.created_at,
          location: {
            lat: a.latitude,
            lon: a.longitude,
          },
        };

        onMessage(mapped);
      }

    } catch (err) {
      console.error("WS parse error:", err);
    }
  };

  socket.onerror = (err) => {
    console.error(" WebSocket error", err);
  };

  socket.onclose = () => {
    console.warn("WebSocket disconnected");
  };

  return socket;
};
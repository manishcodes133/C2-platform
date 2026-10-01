import { Alert } from "../types/alert.types";
import { useAlertStore } from "../store/alertStore";
import { resolveAlertTitle } from "../../../utils/alertTitle";

const resolveAlertsWsUrl = () => {
  const token =
    typeof window !== "undefined"
      ? localStorage.getItem("token") ||
      localStorage.getItem("access_token") ||
      localStorage.getItem("authToken") ||
      ""
      : "";
  const query = token ? `?token=${encodeURIComponent(token)}` : "";
  if (typeof window === "undefined") {
    return `ws://localhost:8000/ws/alerts${query}`;
  }
  const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${wsProtocol}//${window.location.hostname}:8000/ws/alerts${query}`;
};

export const connectAlertSocket = (onMessage: (a: Alert) => void) => {
  const socket = new WebSocket(resolveAlertsWsUrl());

  socket.onopen = () => {
    console.log("✅ WebSocket connected");
  };

  socket.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);

      console.log("📡 WS event:", data);

      // Rule engine messages share this same connection but are not legacy
      // alert-lifecycle events — routing one through the `data.alert` branch
      // below would render it as a garbled live alert. No-op for now; the
      // rule engine's own consumer (Phase 4/7) will handle `rule_alert`.
      if (data.type === "rule_alert") {
        console.log("📡 rule_alert (not yet rendered):", data);
        return;
      }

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
          title: resolveAlertTitle({
            alert_name: a.alert_name,
            alert_type: a.alert_type,
            description: a.description,
          }),
          type: a.alert_type || "DF_INTERSECTION",
          severity: (a.severity || "critical").toLowerCase(),
          status: (a.status || "new").toLowerCase(),
          sourceDevice: a.asset_id || "UNKNOWN",
          sector: "A1",
          timestamp:
            a.created_at || a.timestamp || useAlertStore.getState().alerts.find(al => al.id === a.id)?.timestamp || "",
          created_at: a.created_at || "",
          updated_at: a.updated_at || "",
          location: {
            lat: a.latitude ?? null,
            lon: a.longitude ?? null,
          },
          cameraId: a.camera_id || undefined,
          providerCameraId: a.provider_camera_id || undefined,
          other: a.other || {},
        };

        if (data.event === "alert_updated") {
          useAlertStore.getState().addAlert(mapped);
        } else {
          useAlertStore.getState().dispatchLiveAlert(mapped);
        }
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
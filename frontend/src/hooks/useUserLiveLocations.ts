import { useCallback, useEffect, useRef, useState } from "react";

export type LiveUserLocation = {
  userId: string;
  latitude: number;
  longitude: number;
  speed: number;
  bearing: number;
  altitude: number;
  batteryLevel: number;
  isCharging: boolean;
  timestamp: string;
  trackingStatus: string;
};

function resolveWsUrl(): string {
  const base = (import.meta as any).env?.VITE_API_BASE_URL as
    | string
    | undefined;

  if (base && base.trim()) {
    return base
      .replace(/^http/, "ws")
      .replace(/\/$/, "") + "/locations/ws/locations";
  }

  if (typeof window !== "undefined") {
    const protocol =
      window.location.protocol === "https:" ? "wss" : "ws";

    return `${protocol}://${window.location.hostname}:8001/api/v1/locations/ws/locations`;
  }

  return "ws://localhost:8001/api/v1/locations/ws/locations";
}

export function useUserLiveLocations() {
  const [locations, setLocations] = useState<
    Record<string, LiveUserLocation>
  >({});

  const [connected, setConnected] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef =
    useRef<ReturnType<typeof setTimeout> | null>(null);

  const connect = useCallback(() => {
    if (wsRef.current) {
      return;
    }

    const url = resolveWsUrl();

    console.log("Connecting to user location WebSocket:", url);

    const ws = new WebSocket(url);

    wsRef.current = ws;

    ws.onopen = () => {
      console.log("User location WebSocket connected");
      setConnected(true);
    };

    ws.onmessage = (event) => {
      try {
        const location: LiveUserLocation =
          JSON.parse(event.data);

        console.log(
          "Live user location:",
          location
        );

        // Ignore invalid/no-GPS location
        if (
          location.latitude === -90 &&
          location.longitude === -180
        ) {
          return;
        }

        if (
          !Number.isFinite(location.latitude) ||
          !Number.isFinite(location.longitude)
        ) {
          return;
        }

        setLocations((previous) => ({
          ...previous,
          [location.userId]: location,
        }));
      } catch (error) {
        console.error(
          "Invalid WebSocket message:",
          error
        );
      }
    };

    ws.onerror = (error) => {
      console.error(
        "User location WebSocket error:",
        error
      );
    };

    ws.onclose = () => {
      console.log(
        "User location WebSocket disconnected"
      );

      wsRef.current = null;
      setConnected(false);

      reconnectTimerRef.current = setTimeout(() => {
        connect();
      }, 5000);
    };
  }, []);

  useEffect(() => {
    connect();

    return () => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }

      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [connect]);

  return {
    locations,
    connected,
  };
}
// import { useCallback, useEffect, useRef, useState } from "react";

// export type LiveUserLocation = {
//   userId: string;
//   latitude: number;
//   longitude: number;
//   speed: number;
//   bearing: number;
//   altitude: number;
//   batteryLevel: number;
//   isCharging: boolean;
//   timestamp: string;
//   trackingStatus: string;
// };

// function resolveWsUrl(): string {
//   const base = (import.meta as any).env?.VITE_API_BASE_URL as
//     | string
//     | undefined;

//   if (base && base.trim()) {
//     return base
//       .replace(/^http/, "ws")
//       .replace(/\/$/, "") + "/locations/ws/locations";
//   }

//   if (typeof window !== "undefined") {
//     const protocol =
//       window.location.protocol === "https:" ? "wss" : "ws";

//     return `${protocol}://${window.location.hostname}:8001/api/v1/locations/ws/locations`;
//   }

//   return "ws://localhost:8001/api/v1/locations/ws/locations";
// }

// export function useUserLiveLocations() {
//   const [locations, setLocations] = useState<
//     Record<string, LiveUserLocation>
//   >({});

//   const [connected, setConnected] = useState(false);

//   const wsRef = useRef<WebSocket | null>(null);
//   const reconnectTimerRef =
//     useRef<ReturnType<typeof setTimeout> | null>(null);

//   const connect = useCallback(() => {
//     if (wsRef.current) {
//       return;
//     }

//     const url = resolveWsUrl();

//     console.log("Connecting to user location WebSocket:", url);

//     const ws = new WebSocket(url);

//     wsRef.current = ws;

//     ws.onopen = () => {
//       console.log("User location WebSocket connected");
//       setConnected(true);
//     };

//     ws.onmessage = (event) => {
//       try {
//         const location: LiveUserLocation =
//           JSON.parse(event.data);

//         console.log(
//           "Live user location:",
//           location
//         );

//         // Ignore invalid/no-GPS location
//         if (
//           location.latitude === -90 &&
//           location.longitude === -180
//         ) {
//           return;
//         }

//         if (
//           !Number.isFinite(location.latitude) ||
//           !Number.isFinite(location.longitude)
//         ) {
//           return;
//         }

//         setLocations((previous) => ({
//           ...previous,
//           [location.userId]: location,
//         }));
//       } catch (error) {
//         console.error(
//           "Invalid WebSocket message:",
//           error
//         );
//       }
//     };

//     ws.onerror = (error) => {
//       console.error(
//         "User location WebSocket error:",
//         error
//       );
//     };

//     ws.onclose = () => {
//       console.log(
//         "User location WebSocket disconnected"
//       );

//       wsRef.current = null;
//       setConnected(false);

//       reconnectTimerRef.current = setTimeout(() => {
//         connect();
//       }, 5000);
//     };
//   }, []);

//   useEffect(() => {
//     connect();

//     return () => {
//       if (reconnectTimerRef.current) {
//         clearTimeout(reconnectTimerRef.current);
//       }

//       if (wsRef.current) {
//         wsRef.current.onclose = null;
//         wsRef.current.close();
//         wsRef.current = null;
//       }
//     };
//   }, [connect]);

//   return {
//     locations,
//     connected,
//   };
// }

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

const USER_OFFLINE_AFTER_MS = 5000;

function resolveWsUrl(): string {
  const base = (import.meta as any).env?.VITE_API_BASE_URL as
    | string
    | undefined;

  if (base && base.trim()) {
    return (
      base
        .replace(/^http/, "ws")
        .replace(/\/$/, "") +
      "/locations/ws/locations"
    );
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

  // IMPORTANT:
  // Stores the actual time when the browser received
  // the last WebSocket message for each user.
  const lastSeenRef = useRef<Record<string, number>>({});

  const connect = useCallback(() => {
    if (wsRef.current) {
      return;
    }

    const url = resolveWsUrl();

    console.log(
      "Connecting to user location WebSocket:",
      url
    );

    const ws = new WebSocket(url);

    wsRef.current = ws;

    ws.onopen = () => {
      console.log(
        "User location WebSocket connected"
      );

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

        /*
         * THIS IS THE IMPORTANT PART
         *
         * Record when the WebSocket message was actually
         * received by the browser.
         */
        const receivedAt = Date.now();

        lastSeenRef.current[location.userId] =
          receivedAt;

        console.log(
          `User ${location.userId} received at:`,
          new Date(receivedAt).toLocaleTimeString()
        );

        /*
         * Immediately mark the user ACTIVE.
         */
        setLocations((previous) => ({
          ...previous,

          [location.userId]: {
            ...location,
            trackingStatus: "Active",
          },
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

      reconnectTimerRef.current =
        setTimeout(() => {
          connect();
        }, 5000);
    };
  }, []);

  /*
   * Check user freshness every 1 second.
   */
  useEffect(() => {
    const statusTimer = setInterval(() => {
      const now = Date.now();

      setLocations((previous) => {
        let changed = false;

        const updated = { ...previous };

        Object.entries(previous).forEach(
          ([userId, location]) => {
            const lastSeen =
              lastSeenRef.current[userId];

            // We don't have a receive time yet.
            if (!lastSeen) {
              return;
            }

            const elapsed = now - lastSeen;

            /*
             * If the browser hasn't received a message
             * for more than 5 seconds -> OFFLINE.
             */
            if (
              elapsed > USER_OFFLINE_AFTER_MS &&
              location.trackingStatus !== "offline"
            ) {
              updated[userId] = {
                ...location,
                trackingStatus: "offline",
              };

              changed = true;

              console.log(
                `User ${userId} OFFLINE - last message ${elapsed}ms ago`
              );
            }
          }
        );

        return changed ? updated : previous;
      });
    }, 1000);

    return () => {
      clearInterval(statusTimer);
    };
  }, []);

  /*
   * Connect WebSocket
   */
  useEffect(() => {
    connect();

    return () => {
      if (reconnectTimerRef.current) {
        clearTimeout(
          reconnectTimerRef.current
        );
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
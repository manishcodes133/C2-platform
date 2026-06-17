import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AxiosError } from "axios";
import { ChevronLeft } from "lucide-react";
import AppLayout from "../../components/layout/AppLayout";
import PageContainer from "../../components/layout/PageContainer";
import MapView, { type JammerControlConfig } from "../../components/MapView";
import {
  getAssets,
  getJammerProfiles,
  updateJammerProfile,
  getSmsNodeHealth,
  type AssetRecord,
  type JammerProfileRecord,
  type NodeHealthRecord,
} from "../../api/assets";
import { getAlerts, type AlertRecord } from "../../api/alerts";
import {
  getHeatMap,
  getRFSignals,
  type HeatCell,
  type RFSignal,
} from "../../api/rf";
import {
  getTcpClientStatus,
  type TcpClientStatus,
} from "../../api/tcpListener";
import { useTheme } from "../../context/ThemeContext";
import api from "../../api/axios";
import {
  getDashboardSimulationSnapshot,
  isDashboardSimulationActive,
  stopDashboardSimulation,
  subscribeDashboardSimulation,
  type DashboardSimulationSnapshot,
} from "../../features/signal-simulation/state/dashboardSimulationBridge";
import { DFProvider } from "../../features/df-intelligence/context/DFContext";
import { getLiveVehicles } from "../../api/vehicles";
import { mapVehicleToAsset } from "../../features/vehicle-tracking/utils";
import { getGeofences, type GeofenceRecord } from "../../api/geofences";
import { useMultiRadar } from "../../features/anti-drone/radar/useMultiRadar";
// (path apne project structure ke hisab se adjust karo)

// ============================================================================
// DF BEARING UTILITIES & TYPES
// ============================================================================

/**
 * Calculates the destination point given a starting latitude/longitude,
 * bearing (in degrees), and distance (in meters).
 * Uses spherical geometry on Earth's surface.
 */
function destinationPoint(
  lat: number,
  lon: number,
  bearing: number,
  distance: number,
): [number, number] {
  const R = 6371000; // Earth radius in meters
  const brng = (bearing * Math.PI) / 180;

  const lat1 = (lat * Math.PI) / 180;
  const lon1 = (lon * Math.PI) / 180;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(distance / R) +
      Math.cos(lat1) * Math.sin(distance / R) * Math.cos(brng),
  );

  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(distance / R) * Math.cos(lat1),
      Math.cos(distance / R) - Math.sin(lat1) * Math.sin(lat2),
    );

  return [(lat2 * 180) / Math.PI, (lon2 * 180) / Math.PI];
}

/**
 * DF Detection from sensor
 */
type DFDetection = {
  id: string;
  source_node: string;
  latitude: number;
  longitude: number;
  doa_azimuth_deg: number;
  power_dbm: number;
  timestamp_utc: string;
};

/**
 * Bearing line for rendering
 */
type BearingLine = {
  key: string;
  positions: [number, number][];
  bearing: number;
  power: number;
  timestamp: string;
};


// ============================================================================
// CONSTANTS
// ============================================================================

const ASSET_TREE_VISIBLE_KEY = "ui.operator.assetTree.visible";
const ASSET_TREE_PINNED_KEY = "ui.operator.assetTree.pinned";
const DF_OVERLAY_VISIBLE_KEY = "ui.operator.dfOverlay.visible";
const DF_SENSORS_VISIBLE_KEY = "ui.operator.dfSensors.visible";
const OPERATOR_MAP_PANEL_HEIGHT = "calc(100vh - 190px)";
const OPERATOR_MAP_MIN_HEIGHT_PX = 420;
const TCP_STATUS_REFRESH_MS = 2000;
const DF_BEARING_LINE_LENGTH_M = 8000; // 8km bearing lines
// const DEFAULT_OPERATOR_VISIBLE_TYPES = ["C2_NODE", "DIRECTION_FINDER"];

const MODULE_ID_OPTIONS = ["1", "2", "3", "4"];
const GAIN_OPTIONS = Array.from({ length: 35 }, (_, index) =>
  String(index + 1),
);
const JAMMING_CODE_OPTIONS: Array<{ code: number; name: string }> = [
  { code: 0, name: "CW" },
  { code: 1, name: "TBS_868" },
  { code: 2, name: "TBS_915" },
  { code: 3, name: "TBS_868+915" },
  { code: 4, name: "ELRS_868" },
  { code: 5, name: "ELRS_915" },
  { code: 6, name: "ELRS_2450_A" },
  { code: 7, name: "ELRS_868+915" },
  { code: 8, name: "TBS+ELRS_A" },
  { code: 9, name: "GNSS_70M" },
  { code: 10, name: "OFDM_5M" },
  { code: 11, name: "OFDM_10M" },
  { code: 12, name: "OFDM_20M" },
  { code: 13, name: "OFDM_70M" },
  { code: 14, name: "OFDM_100M" },
  { code: 15, name: "OFDM_150M" },
  { code: 16, name: "OFDM_140M" },
  { code: 17, name: "OFDM_200M" },
  { code: 18, name: "LFM_5M" },
  { code: 19, name: "LFM_10M" },
];

// ============================================================================
// JAMMER STATE & UTILITIES
// ============================================================================

type JammerTreeControlState = {
  moduleId: string;
  jammingCode: string;
  frequency: string;
  gain: string;
};

const DEFAULT_JAMMER_TREE_CONTROL_STATE: JammerTreeControlState = {
  moduleId: "1",
  jammingCode: "0",
  frequency: "",
  gain: "35",
};

function normalizeType(assetType: string | null | undefined): string {
  return (assetType ?? "UNKNOWN").toUpperCase();
}

// function isOperatorAllowedAssetType(assetType: string | null | undefined): boolean {
//   const type = normalizeType(assetType);
//   return DEFAULT_OPERATOR_VISIBLE_TYPES.includes(type);
// }

function buildJammerApiTarget(ipAddress: string, port: number): string {
  const host = ipAddress.trim();
  if (!host) {
    throw new Error("Jammer API IP is missing in jammer profile.");
  }

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Jammer API port is invalid in jammer profile.");
  }

  return `${host}:${port}`;
}

function extractApiErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof AxiosError) {
    const payload = error.response?.data as
      | { detail?: string; message?: string }
      | string
      | undefined;

    if (typeof payload === "string" && payload.trim()) {
      return payload;
    }

    if (payload && typeof payload === "object") {
      if (typeof payload.detail === "string" && payload.detail.trim()) {
        return payload.detail;
      }
      if (typeof payload.message === "string" && payload.message.trim()) {
        return payload.message;
      }
    }

    if (error.message) {
      return error.message;
    }
  }

  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  return fallback;
}

const resolveAlertsWsUrl = () => {
  if (typeof window === "undefined") {
    return "ws://localhost:8000/ws/alerts";
  }
  const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${wsProtocol}//${window.location.hostname}:8000/ws/alerts`;
};

const resolveAssetsWsUrl = () => {
  if (typeof window === "undefined") {
    return "ws://localhost:8000/ws/assets";
  }
  const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${wsProtocol}//${window.location.hostname}:8000/ws/assets`;
};

/**
 * Resolve DF/RF WebSocket URL (parallel stream for bearing data)
 */
const resolveDfWsUrl = () => {
  if (typeof window === "undefined") {
    return "ws://localhost:8000/ws/rf";
  }
  const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${wsProtocol}//${window.location.hostname}:8000/ws/rf`;
};

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export default function OperatorMapPage() {
  const { theme } = useTheme();

  // ✅ WebSocket refs
  const rfWsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const assetsWsRef = useRef<WebSocket | null>(null);
  const assetsReconnectRef = useRef<NodeJS.Timeout | null>(null);

  const alertsWsRef = useRef<WebSocket | null>(null);
  const alertsReconnectRef = useRef<NodeJS.Timeout | null>(null);

  const [assets, setAssets] = useState<AssetRecord[]>([]);
  const [vehicleAssets, setVehicleAssets] = useState<AssetRecord[]>([]);
  const [geofencePolygons, setGeofencePolygons] = useState<
    { id: string; name: string; positions: [number, number][]; severity: string; zone_type: string }[]
  >([]);
  const [jammerProfiles, setJammerProfiles] = useState<JammerProfileRecord[]>(
    [],
  );
  const [jammerActionAssetId, setJammerActionAssetId] = useState<string | null>(
    null,
  );
  const [jammerToast, setJammerToast] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [jammerTreeControlByAssetId, setJammerTreeControlByAssetId] = useState<
    Record<string, JammerTreeControlState>
  >({});
  const [showAllAssets, setShowAllAssets] = useState(true);
  const [selectedAssetTypes, setSelectedAssetTypes] = useState<string[]>([]);
  const [selectedAssetIds, setSelectedAssetIds] = useState<string[]>([]);

  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);

  const [nodeHealthList, setNodeHealthList] = useState<NodeHealthRecord[]>([]);

  // const [expandedAssetTypes, setExpandedAssetTypes] = useState<string[]>([]);

  const [expandedAssetTypes, setExpandedAssetTypes] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem("ui.operator.expandedTypes");
      if (raw) return JSON.parse(raw) as string[];
    } catch {}
    return [];
  });

  const [isTreeVisible, setIsTreeVisible] = useState<boolean>(() => {
    const stored = localStorage.getItem(ASSET_TREE_VISIBLE_KEY);
    return stored === null ? true : stored === "true";
  });
  const [isTreePinned, setIsTreePinned] = useState<boolean>(() => {
    const stored = localStorage.getItem(ASSET_TREE_PINNED_KEY);
    return stored === "true";
  });
  const hasInitializedSelectionsRef = useRef(false);
  const hasInitializedExpandedRef = useRef(false);
  // Ref to always hold the latest `load` function — used by the WebSocket handler
  // to avoid stale closure issues (WebSocket effect runs once with [] deps)
  const loadRef = useRef<(() => void) | null>(null);

  // ✅ DF Bearings state
  const [dfDetections, setDfDetections] = useState<Record<string, DFDetection>>(
    {},
  );
  const [showDFBearings, setShowDFBearings] = useState<boolean>(() => {
    const stored = localStorage.getItem(DF_OVERLAY_VISIBLE_KEY);
    return stored === null ? true : stored === "true";
  });
  const [showDFSensors, setShowDFSensors] = useState<boolean>(() => {
    const stored = localStorage.getItem(DF_SENSORS_VISIBLE_KEY);
    return stored === "true";
  });

  const [alerts, setAlerts] = useState<AlertRecord[]>([]);
  const [signals, setSignals] = useState<RFSignal[]>([]);
  const [heatCells, setHeatCells] = useState<HeatCell[]>([]);
  const [tcpRecentMessages, setTcpRecentMessages] = useState<
    TcpClientStatus["recent_messages"]
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadWarnings, setLoadWarnings] = useState<string[]>([]);
  // const [simulationMode, setSimulationMode] = useState(false);
  // const [simulationSnapshot, setSimulationSnapshot] =
  //   useState<DashboardSimulationSnapshot | null>(null);


  // ← YAHAN pehle simulationMode
  const [simulationMode, setSimulationMode] = useState(false);
  const [simulationSnapshot, setSimulationSnapshot] =
    useState<DashboardSimulationSnapshot | null>(null);

  const { mergedTargets: radarTracks } = useMultiRadar(
    [],
    simulationMode ? "SIMULATOR" : "LIVE",
  );

  // =========================================================================
  // DF WEBSOCKET SETUP (IMPROVED - SEPARATE FROM ALERTS)
  // =========================================================================
  useEffect(() => {
    if (rfWsRef.current?.readyState === WebSocket.OPEN) {
      return;
    }

    const connectRfWebSocket = () => {
      const wsUrl = resolveDfWsUrl();
      const ws = new WebSocket(wsUrl);
      rfWsRef.current = ws;

      ws.onopen = () => {
        if (reconnectTimeoutRef.current) {
          clearTimeout(reconnectTimeoutRef.current);
          reconnectTimeoutRef.current = null;
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          const rf = msg.data ?? msg;

          if (!rf || rf.DOA == null || !rf.system_id) {
            return;
          }

          const detection: DFDetection = {
            id: String(rf.id ?? `${rf.system_id}-${Date.now()}`),
            source_node: String(rf.system_id),
            latitude: Number(rf.lat ?? 0),
            longitude: Number(rf.lon ?? 0),
            doa_azimuth_deg: Number(rf.DOA),
            power_dbm: Number(rf.power ?? 0),
            timestamp_utc: rf.timestamp ?? new Date().toISOString(),
          };

          setDfDetections((prev) => ({
            ...prev,
            [rf.system_id]: detection,
          }));
        } catch {
          // Ignore malformed RF websocket frames.
        }
      };

      ws.onerror = () => {
        // Connection errors are handled by the close/reconnect flow.
      };

      ws.onclose = () => {
        rfWsRef.current = null;

        if (!reconnectTimeoutRef.current) {
          reconnectTimeoutRef.current = setTimeout(() => {
            reconnectTimeoutRef.current = null;
            connectRfWebSocket();
          }, 3000);
        }
      };
    };

    connectRfWebSocket();

    return () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }

      if (rfWsRef.current) {
        rfWsRef.current.close();
        rfWsRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (assetsWsRef.current?.readyState === WebSocket.OPEN) {
      return;
    }

    const connectAssetsWebSocket = () => {
      const wsUrl = resolveAssetsWsUrl();
      const ws = new WebSocket(wsUrl);
      assetsWsRef.current = ws;

      ws.onopen = () => {
        if (assetsReconnectRef.current) {
          clearTimeout(assetsReconnectRef.current);
          assetsReconnectRef.current = null;
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);

          // New asset created — trigger a full reload so all fields are populated
          if (msg.type === "asset_created") {
            console.log("[WS ASSETS] asset_created received, refreshing...");
            loadRef.current?.();
            return;
          }

          if (msg.type !== "asset_position_update") return;
          const updated = msg.data;
          console.log("[WS ASSETS] asset_position_update:", updated);
          // Deduplicated merge — update existing asset by id, never append duplicates
          setAssets((prev) => {
            const map = new Map(prev.map((a) => [a.id, a]));
            map.set(updated.id, { ...(map.get(updated.id) ?? {}), ...updated });
            return Array.from(map.values());
          });
        } catch {
          // ignore malformed frames
        }
      };

      ws.onerror = () => {};

      ws.onclose = () => {
        assetsWsRef.current = null;
        if (!assetsReconnectRef.current) {
          assetsReconnectRef.current = setTimeout(() => {
            assetsReconnectRef.current = null;
            connectAssetsWebSocket();
          }, 3000);
        }
      };
    };

    connectAssetsWebSocket();

    return () => {
      if (assetsReconnectRef.current) {
        clearTimeout(assetsReconnectRef.current);
        assetsReconnectRef.current = null;
      }
      if (assetsWsRef.current) {
        assetsWsRef.current.close();
        assetsWsRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const connect = () => {
      const ws = new WebSocket(resolveAlertsWsUrl());
      alertsWsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);

          if (msg.event === "alert_created" && msg.alert) {
            setAlerts(prev => [msg.alert, ...prev]);
          } else if (
            (
              msg.event === "alert_acknowledged" ||
              msg.event === "alert_in_progress" ||
              msg.event === "alert_cleared"
            ) && msg.alert
          ) {
            setAlerts(prev =>
              prev.map(a => a.id === msg.alert.id ? msg.alert : a)
            );
          }
        } catch {}
      };

      ws.onclose = () => {
        alertsWsRef.current = null;
        if (!alertsReconnectRef.current) {
          alertsReconnectRef.current = setTimeout(() => {
            alertsReconnectRef.current = null;
            connect();
            load();
            
          }, 3000);
        }
      };
      ws.onerror = () => {};
    };

    connect();

    return () => {
      if (alertsReconnectRef.current) clearTimeout(alertsReconnectRef.current);
      alertsWsRef.current?.close();
    };
  }, []);

  // =========================================================================
  // PERSIST DF VISIBILITY SETTINGS
  // =========================================================================
  useEffect(() => {
    localStorage.setItem(DF_OVERLAY_VISIBLE_KEY, String(showDFBearings));
  }, [showDFBearings]);

  useEffect(() => {
    localStorage.setItem(DF_SENSORS_VISIBLE_KEY, String(showDFSensors));
  }, [showDFSensors]);

  // =========================================================================
  // EXISTING CODE (TCP, ALERTS, JAMMER, etc.)
  // =========================================================================

  const refreshTcpStatus = useCallback(async () => {
    try {
      const tcpStatusRes = await getTcpClientStatus();
      setTcpRecentMessages(tcpStatusRes.data.recent_messages ?? []);
    } catch {
      // Keep last known TCP frames on transient read failures.
    }
  }, []);

  const load = useCallback(async () => {
    try {
      setError(null);
      const warnings: string[] = [];
      // const [assetsRes, jammerProfilesRes, alertsRes, signalsRes, heatRes, tcpStatusRes] = await Promise.all([
      const [
        assetsRes,
        jammerProfilesRes,
        alertsRes,
        signalsRes,
        heatRes,
        tcpStatusRes,
        nodeHealthRes,
      ] = await Promise.all([
        getAssets(),
        getJammerProfiles().catch((requestError) => {
          if ((requestError as any)?.response?.status === 401) {
            return Promise.reject(requestError);
          }
          if ((requestError as any)?.response?.status === 403) {
            return { data: [] as JammerProfileRecord[] };
          }
          warnings.push(
            `jammers: ${extractApiErrorMessage(requestError, "request failed")}`,
          );
          return { data: [] as JammerProfileRecord[] };
        }),
        getAlerts().catch((requestError) => {
          if ((requestError as any)?.response?.status === 401) {
            return Promise.reject(requestError);
          }
          warnings.push(
            `alerts: ${extractApiErrorMessage(requestError, "request failed")}`,
          );
          return { data: [] as AlertRecord[] };
        }),
        getRFSignals().catch((requestError) => {
          if ((requestError as any)?.response?.status === 401) {
            return Promise.reject(requestError);
          }
          warnings.push(
            `rf/signals: ${extractApiErrorMessage(requestError, "request failed")}`,
          );
          return { data: [] as RFSignal[] };
        }),
        getHeatMap().catch((requestError) => {
          if ((requestError as any)?.response?.status === 401) {
            return Promise.reject(requestError);
          }
          warnings.push(
            `rf/heatmap: ${extractApiErrorMessage(requestError, "request failed")}`,
          );
          return { data: [] as HeatCell[] };
        }),
        getTcpClientStatus().catch((requestError) => {
          if ((requestError as any)?.response?.status === 401) {
            return Promise.reject(requestError);
          }
          warnings.push(
            `tcp-listener/client/status: ${extractApiErrorMessage(requestError, "request failed")}`,
          );
          return null;
        }),

        getSmsNodeHealth().catch(() => ({ data: [] as NodeHealthRecord[] })),
        // getSmsNodeHealth().catch((err) => {
        //   console.error("SMS nodes error:", err);
        //   return { data: [] as NodeHealthRecord[] };
        // }),
      ]);

      // const loadedAssets = assetsRes.data.filter((asset) => isOperatorAllowedAssetType(asset.type));

      const loadedAssets = assetsRes.data;

      console.log("[MAP ASSETS]", loadedAssets);

      const allTypes = Array.from(
        new Set(loadedAssets.map((asset) => normalizeType(asset.type))),
      ).sort();
      const allIds = loadedAssets.map((asset) => asset.id);
      const initialTypes = allTypes;
      const initialIds = allIds;

      setAssets(loadedAssets);
      setSelectedAssetTypes((current) => {
        if (!hasInitializedSelectionsRef.current) {
          return initialTypes;
        }
        return current.filter((t) => allTypes.includes(t));
      });
      setSelectedAssetIds((current) => {
        if (!hasInitializedSelectionsRef.current) {
          return initialIds;
        }
        return current.filter((id) => allIds.includes(id));
      });
      if (!hasInitializedSelectionsRef.current) {
        hasInitializedSelectionsRef.current = true;
      }

      setJammerProfiles(jammerProfilesRes.data);
      setAlerts(alertsRes.data);
      setSignals(signalsRes.data);
      setHeatCells(heatRes.data);
      setNodeHealthList(nodeHealthRes.data);
      setTcpRecentMessages(tcpStatusRes?.data?.recent_messages ?? []);
      setLoadWarnings(warnings);

      // Fetch live vehicles and merge as assets for the tactical map
      try {
        const vehiclesRes = await getLiveVehicles();
        setVehicleAssets(
          vehiclesRes.data
            .filter((v) => v.lat != null && v.lon != null)
            .map(mapVehicleToAsset),
        );
      } catch {
        // Non-fatal — vehicles simply won't appear on the tactical map
      }

      // Load persistent geofences from backend
      try {
        const gfRes = await getGeofences(true);
        setGeofencePolygons(
          gfRes.data
            .filter((gf) => gf.boundary_geojson)
            .map((gf) => {
              const geo = JSON.parse(gf.boundary_geojson);
              // GeoJSON coordinates are [lon, lat] — Leaflet needs [lat, lon]
              const coords: [number, number][] = (geo.coordinates?.[0] ?? []).map(
                (c: number[]) => [c[1], c[0]] as [number, number]
              );
              return {
                id: gf.id,
                name: gf.name,
                positions: coords,
                severity: gf.severity,
                zone_type: gf.zone_type,
              };
            })
        );
      } catch {
        // Non-fatal — geofences won't render but map still works
      }
    } catch (err: any) {
      if (err?.response?.status === 401) {
        // Interceptor will redirect; suppress the error banner
        return;
      }
      setLoadWarnings([]);
      setError("Failed to load map data.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Keep loadRef in sync so the WebSocket handler (which runs once) can always
  // call the latest version of load() without a stale closure.
  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    load();
    // const ws = new WebSocket(resolveAlertsWsUrl());
    // ws.onmessage = () => load();

    // const interval = setInterval(load, 15000);
    const tcpInterval = setInterval(() => {
      refreshTcpStatus();
    }, TCP_STATUS_REFRESH_MS);

    // Refresh vehicle positions every 3 seconds independently
    const vehicleInterval = setInterval(async () => {
      try {
        const vehiclesRes = await getLiveVehicles();
        setVehicleAssets(
          vehiclesRes.data
            .filter((v) => v.lat != null && v.lon != null)
            .map(mapVehicleToAsset),
        );
      } catch {
        // non-fatal
      }
    }, 3000);

    return () => {
      // clearInterval(interval);
      clearInterval(tcpInterval);
      clearInterval(vehicleInterval);
      // ws.close();
    };
  }, [load, refreshTcpStatus]);

  useEffect(() => {
    const unsubscribe = subscribeDashboardSimulation((snapshot) => {
      if (!snapshot) {
        setSimulationMode(false);
        setSimulationSnapshot(null);
        return;
      }

      setSimulationMode(true);
      setSimulationSnapshot(snapshot);
    });

    if (isDashboardSimulationActive()) {
      const snapshot = getDashboardSimulationSnapshot();
      if (snapshot) {
        setSimulationMode(true);
        setSimulationSnapshot(snapshot);
      }
    }

    return () => {
      unsubscribe();
    };
  }, []);

  const assetTypeGroups = useMemo(
    () =>
      Array.from(
        new Set(assets.map((asset) => (asset.type ?? "UNKNOWN").toUpperCase())),
      ).sort(),
    [assets],
  );

  // useEffect(() => {
  //   setExpandedAssetTypes((current) => {
  //     if (!hasInitializedExpandedRef.current) {
  //       hasInitializedExpandedRef.current = true;
  //       return assetTypeGroups;
  //     }

  //     if (current.length === 0) {
  //       return current;
  //     }

  //     const retained = current.filter((type) => assetTypeGroups.includes(type));
  //     return retained;
  //   });
  // }, [assetTypeGroups]);

  useEffect(() => {
    if (!hasInitializedExpandedRef.current && assetTypeGroups.length > 0) {
      hasInitializedExpandedRef.current = true;
      // setExpandedAssetTypes(assetTypeGroups);
    }
  }, [assetTypeGroups]);

  useEffect(() => {
    localStorage.setItem(ASSET_TREE_VISIBLE_KEY, String(isTreeVisible));
  }, [isTreeVisible]);

  useEffect(() => {
    localStorage.setItem(ASSET_TREE_PINNED_KEY, String(isTreePinned));
  }, [isTreePinned]);

  useEffect(() => {
    localStorage.setItem("ui.operator.expandedTypes", JSON.stringify(expandedAssetTypes));
  }, [expandedAssetTypes]);


  // Universal parent group — "VEHICLE_PATROL" → "VEHICLE", "JAMMER" → "JAMMER"
  const getParentGroup = (type: string): string => type.split("_")[0];

  const parentGroups = useMemo(() => {
    const parents = new Set<string>();
    for (const asset of assets) {
      parents.add(getParentGroup((asset.type ?? "UNKNOWN").toUpperCase()));
    }
    return Array.from(parents).sort();
  }, [assets]);

  const subtypesByParent = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const asset of assets) {
      const type = (asset.type ?? "UNKNOWN").toUpperCase();
      const parent = getParentGroup(type);
      if (!map.has(parent)) map.set(parent, new Set());
      map.get(parent)!.add(type);
    }
    return map;
  }, [assets]);
  
  const assetsByType = useMemo(() => {
    const grouped = new Map<string, AssetRecord[]>();
    for (const asset of assets) {
      const typeKey = (asset.type ?? "UNKNOWN").toUpperCase();
      const existing = grouped.get(typeKey) ?? [];
      existing.push(asset);
      grouped.set(typeKey, existing);
    }
    for (const [typeKey, groupAssets] of grouped.entries()) {
      grouped.set(
        typeKey,
        [...groupAssets].sort((a, b) => a.name.localeCompare(b.name)),
      );
    }
    return grouped;
  }, [assets]);

  useEffect(() => {
    if (!showAllAssets) {
      return;
    }

    const allAssetIds = assets.map((asset) => asset.id);

    setSelectedAssetTypes((current) => {
      if (
        current.length === assetTypeGroups.length &&
        current.every((type, index) => type === assetTypeGroups[index])
      ) {
        return current;
      }
      return assetTypeGroups;
    });

    setSelectedAssetIds((current) => {
      if (
        current.length === allAssetIds.length &&
        current.every((assetId, index) => assetId === allAssetIds[index])
      ) {
        return current;
      }
      return allAssetIds;
    });
  }, [assets, assetTypeGroups, showAllAssets]);

  const filteredAssets = useMemo(() => {
    if (showAllAssets) {
      return assets;
    }

    const allowedTypes = new Set(selectedAssetTypes);
    const allowedIds = new Set(selectedAssetIds);
    return assets.filter((asset) => {
      const typeKey = (asset.type ?? "UNKNOWN").toUpperCase();
      return allowedTypes.has(typeKey) && allowedIds.has(asset.id);
    });
  }, [assets, selectedAssetIds, selectedAssetTypes, showAllAssets]);

  // Merge filtered non-vehicle assets with live vehicle assets for the tactical map.
  // Deduplicate by id — vehicle assets from /vehicles/live take precedence over
  // any stale entry that might exist in the /assets response.
  const mapAssets = useMemo(() => {
    const map = new Map<string, AssetRecord>();
    // Static assets first (lower priority)
    filteredAssets.forEach((a) => map.set(a.id, a));
    // Live vehicle assets override (higher priority — fresher data)
    vehicleAssets.forEach((a) => map.set(a.id, a));
    return Array.from(map.values());
  }, [filteredAssets, vehicleAssets]);
  const mapAlerts = simulationMode
    ? (simulationSnapshot?.alerts ?? [])
    : alerts;
  const mapSignals = simulationMode
    ? (simulationSnapshot?.signals ?? [])
    : signals;
  const mapHeatCells = simulationMode
    ? (simulationSnapshot?.heatCells ?? [])
    : heatCells;
  const mapTriangulation = simulationMode
    ? (simulationSnapshot?.triangulation ?? null)
    : null;

  // =========================================================================
  // DF BEARING LINES (COMPUTED FROM DETECTIONS)
  // =========================================================================
  const dfBearingLines = useMemo(() => {
    if (
      !showDFBearings ||
      !dfDetections ||
      Object.keys(dfDetections).length === 0
    ) {
      return [];
    }

    return Object.values(dfDetections).map((detection) => {
      const endPoint = destinationPoint(
        detection.latitude,
        detection.longitude,
        detection.doa_azimuth_deg,
        DF_BEARING_LINE_LENGTH_M,
      );

      const bearingLine: BearingLine = {
        key: `df-bearing-${detection.source_node}`,
        positions: [[detection.latitude, detection.longitude], endPoint],
        bearing: detection.doa_azimuth_deg,
        power: detection.power_dbm,
        timestamp: detection.timestamp_utc,
      };

      return bearingLine;
    });
  }, [dfDetections, showDFBearings]);

  // DF Sensor markers (optional)
  const dfSensorMarkers = useMemo(() => {
    if (
      !showDFSensors ||
      !dfDetections ||
      Object.keys(dfDetections).length === 0
    ) {
      return [];
    }

    return Object.values(dfDetections).map((detection) => ({
      id: `df-sensor-${detection.source_node}`,
      latitude: detection.latitude,
      longitude: detection.longitude,
      name: `DF: ${detection.source_node}`,
      power: detection.power_dbm,
    }));
  }, [dfDetections, showDFSensors]);

  const jammerProfileByAssetId = useMemo(
    () =>
      jammerProfiles.reduce(
        (acc, profile) => {
          acc[profile.asset_id] = profile;
          return acc;
        },
        {} as Record<string, JammerProfileRecord>,
      ),
    [jammerProfiles],
  );

  const jammerLifecycleByAssetId = useMemo(
    () =>
      jammerProfiles.reduce(
        (acc, profile) => {
          acc[profile.asset_id] = profile.lifecycle_state ?? "ACTIVE_SERVICE";
          return acc;
        },
        {} as Record<string, string>,
      ),
    [jammerProfiles],
  );

  const handleJammerToggle = useCallback(
    async (
      assetId: string,
      nextAction: "start" | "stop",
      config?: JammerControlConfig,
    ) => {
      const profile = jammerProfileByAssetId[assetId];
      const jammerName =
        assets.find((asset) => asset.id === assetId)?.name ?? "Jammer";
      if (!profile) {
        setError("Jammer profile not found for selected asset.");
        setJammerToast({
          type: "error",
          message: "Jammer profile not found for selected asset.",
        });
        return;
      }

      if (nextAction === "start" && !config) {
        setError("Jammer configuration is required before starting.");
        setJammerToast({
          type: "error",
          message:
            "Select module, code, frequency and gain before starting jammer.",
        });
        return;
      }

      try {
        setError(null);
        setJammerActionAssetId(assetId);

        const apiTarget = buildJammerApiTarget(
          profile.ip_address,
          profile.port,
        );

        if (nextAction === "start") {
          const moduleId = Number(config?.moduleId);
          const jammingCode = Number(config?.jammingCode);
          const gain = Number(config?.gain);

          if (!Number.isInteger(moduleId) || moduleId < 1 || moduleId > 4) {
            throw new Error("Module ID must be between 1 and 4.");
          }

          if (
            !Number.isInteger(jammingCode) ||
            jammingCode < 0 ||
            jammingCode > 19
          ) {
            throw new Error("Jamming code must be between 0 and 19.");
          }

          if (!Number.isInteger(gain) || gain < 1 || gain > 35) {
            throw new Error("Gain must be between 1 and 35.");
          }

          const configurePayload: Record<string, number> = {
            moduleId,
            jammingCode,
            ch1Gain: gain,
            ch2Gain: gain,
          };

          if (
            typeof config?.frequency === "number" &&
            Number.isFinite(config.frequency)
          ) {
            configurePayload.frequency = config.frequency;
          }

          await api.post("/jammer-control/configure", configurePayload, {
            params: {
              api_target: apiTarget,
            },
          });

          await api.post(
            "/jammer-control/jamming/start",
            { moduleId },
            {
              params: {
                api_target: apiTarget,
              },
            },
          );
        } else {
          await api.post(
            "/jammer-control/jamming/stop",
            {},
            {
              params: {
                api_target: apiTarget,
              },
            },
          );
        }

        await updateJammerProfile(profile.id, {
          lifecycle_state:
            nextAction === "start" ? "JAMMING" : "ACTIVE_SERVICE",
        });
        await load();
        setJammerToast({
          type: "success",
          message:
            nextAction === "start"
              ? `Started jamming for ${jammerName}.`
              : `Stopped jamming for ${jammerName}.`,
        });
      } catch (err: unknown) {
        const details = extractApiErrorMessage(
          err,
          `Failed to ${nextAction === "start" ? "start" : "stop"} jamming.`,
        );
        setError(details);
        setJammerToast({
          type: "error",
          message: `Failed to ${nextAction === "start" ? "start" : "stop"} jamming for ${jammerName}. ${details}`,
        });
      } finally {
        setJammerActionAssetId(null);
      }
    },
    [assets, jammerProfileByAssetId, load],
  );

  const setJammerTreeControlField = useCallback(
    (assetId: string, field: keyof JammerTreeControlState, value: string) => {
      setJammerTreeControlByAssetId((current) => ({
        ...current,
        [assetId]: {
          ...(current[assetId] ?? DEFAULT_JAMMER_TREE_CONTROL_STATE),
          [field]: value,
        },
      }));
    },
    [],
  );

  useEffect(() => {
    if (!jammerToast) {
      return;
    }

    const timer = setTimeout(() => {
      setJammerToast(null);
    }, 3000);

    return () => clearTimeout(timer);
  }, [jammerToast]);

  const setAllSelections = () => {
    setSelectedAssetTypes(assetTypeGroups);
    setSelectedAssetIds(assets.map((asset) => asset.id));
  };

  const isAllSelected = useMemo(() => {
    if (assets.length === 0) return false;
    return assets.every((asset) => selectedAssetIds.includes(asset.id));
  }, [assets, selectedAssetIds]);


  const getGroupAssetIds = (assetType: string) =>
    (assetsByType.get(assetType) ?? []).map((asset) => asset.id);

  const toggleAssetType = (assetType: string) => {
    setShowAllAssets(false);
    const groupAssetIds = getGroupAssetIds(assetType);

    setSelectedAssetTypes((current) => {
      const isSelected = current.includes(assetType);
      const nextTypes = isSelected
        ? current.filter((type) => type !== assetType)
        : [...current, assetType];

      setSelectedAssetIds((existing) => {
        if (isSelected) {
          return existing.filter((assetId) => !groupAssetIds.includes(assetId));
        }
        return Array.from(new Set([...existing, ...groupAssetIds]));
      });

      return nextTypes;
    });
  };

  const toggleAssetId = (assetId: string, assetType: string) => {
    setShowAllAssets(false);

    setSelectedAssetIds((current) => {
      const nextIds = current.includes(assetId)
        ? current.filter((id) => id !== assetId)
        : [...current, assetId];

      const groupAssetIds = getGroupAssetIds(assetType);
      const selectedInGroup = nextIds.filter((id) =>
        groupAssetIds.includes(id),
      ).length;

      setSelectedAssetTypes((existingTypes) => {
        if (selectedInGroup > 0) {
          return existingTypes.includes(assetType)
            ? existingTypes
            : [...existingTypes, assetType];
        }
        return existingTypes.filter((type) => type !== assetType);
      });

      return nextIds;
    });
  };

  const toggleAssetDetails = (assetId: string) => {
    setSelectedAssetId((current) => (current === assetId ? null : assetId));
  };

  const toggleGroupExpanded = (assetType: string) => {
    setExpandedAssetTypes((current) =>
      current.includes(assetType)
        ? current.filter((type) => type !== assetType)
        : [...current, assetType],
    );
  };

  const isGroupChecked = (assetType: string) => {
    if (showAllAssets) {
      return true;
    }

    const groupAssetIds = getGroupAssetIds(assetType);
    return (
      groupAssetIds.length > 0 &&
      groupAssetIds.every((assetId) => selectedAssetIds.includes(assetId))
    );
  };

  const groupSummary = (assetType: string) => {
    const groupAssetIds = getGroupAssetIds(assetType);
    if (showAllAssets) {
      return `${groupAssetIds.length}/${groupAssetIds.length}`;
    }

    const selectedCount = groupAssetIds.filter((assetId) =>
      selectedAssetIds.includes(assetId),
    ).length;
    return `${selectedCount}/${groupAssetIds.length}`;
  };

  // =========================================================================
  // RENDER
  // =========================================================================

  return (
    <AppLayout>
      <PageContainer title="Operator Map">
        {/* STATUS & ALERTS */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 8,
            marginBottom: 16,
          }}
        >
          {loading && (
            <div
              style={{
                color: "#38bdf8",
                fontSize: 12,
                letterSpacing: "1px",
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  background: "#38bdf8",
                  animation: "pulse 1.5s infinite",
                }}
              />
              SYSTEM: LOADING MAP FEEDS...
            </div>
          )}
          {simulationMode && (
            <div
              style={{
                marginBottom: theme.spacing.md,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: theme.spacing.md,
                color: theme.colors.warning,
                background: theme.colors.surfaceAlt,
                border: `1px solid ${theme.colors.border}`,
                borderRadius: theme.radius.md,
                padding: `${theme.spacing.sm} ${theme.spacing.md}`,
              }}
            >
              <span>
                Simulation feed active on operator map. Rendering DF sensors,
                rays, centroid, and uncertainty layers.
              </span>
              <button
                type="button"
                onClick={() => {
                  stopDashboardSimulation();
                  setSimulationMode(false);
                  setSimulationSnapshot(null);
                }}
                style={{
                  border: `1px solid ${theme.colors.border}`,
                  borderRadius: theme.radius.md,
                  background: theme.colors.surface,
                  color: theme.colors.textPrimary,
                  cursor: "pointer",
                  padding: `${theme.spacing.xs} ${theme.spacing.sm}`,
                }}
              >
                Stop Simulation
              </button>
            </div>
          )}

          {error && (
            <div
              style={{
                padding: "8px 12px",
                borderRadius: 6,
                background: "rgba(239, 68, 68, 0.1)",
                border: "1px solid #ef4444",
                color: "#ef4444",
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              ERROR_REPORT: {error}
            </div>
          )}

          {!error && loadWarnings.length > 0 && (
            <div
              style={{
                padding: "8px 12px",
                borderRadius: 6,
                background: "rgba(245, 158, 11, 0.12)",
                border: "1px solid #f59e0b",
                color: "#f59e0b",
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              DATA_WARNINGS: {loadWarnings.join(" | ")}
            </div>
          )}

          {/* TOAST */}
          {jammerToast && (
            <div
              style={{
                padding: "12px 16px",
                borderRadius: 8,
                fontSize: 13,
                fontWeight: 600,
                borderLeft: `4px solid ${jammerToast.type === "success" ? "#10b981" : "#ef4444"}`,
                background: "rgba(30, 41, 59, 0.9)",
                color: jammerToast.type === "success" ? "#10b981" : "#f87171",
                boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.4)",
                backdropFilter: "blur(4px)",
              }}
            >
              {jammerToast.message.toUpperCase()}
            </div>
          )}
        </div>

        {/* MAIN GRID */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: isTreeVisible ? "1fr 400px" : "1fr 60px",
            gap: 20,
            alignItems: "stretch",
            transition:
              "grid-template-columns 0.4s cubic-bezier(0.4, 0, 0.2, 1)",
          }}
        >
          {/* MAP PANEL */}
          <div
            style={{
              borderRadius: 16,
              overflow: "hidden",
              minHeight: OPERATOR_MAP_MIN_HEIGHT_PX,
              background: "#0f172a",
              border: `1px solid rgba(56, 189, 248, 0.2)`,
              boxShadow: "0 0 40px rgba(0,0,0,0.3)",
              position: "relative",
            }}
          >
            {/* Subtle UI overlay effect for corners */}
            <div
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: 20,
                height: 20,
                borderTop: "2px solid #38bdf8",
                borderLeft: "2px solid #38bdf8",
                pointerEvents: "none",
                zIndex: 10,
              }}
            />

            <DFProvider>
              <MapView
                assets={mapAssets}
                alerts={mapAlerts}
                signals={mapSignals}
                heatCells={mapHeatCells}
                tcpRecentMessages={tcpRecentMessages}
                triangulation={mapTriangulation}
                jammerLifecycleByAssetId={jammerLifecycleByAssetId}
                onJammerToggle={handleJammerToggle}
                jammerActionInProgressId={jammerActionAssetId}
                initialShowAlerts={false}
                initialShowSignals={false}
                mapHeight={OPERATOR_MAP_PANEL_HEIGHT}
                geofencePolygons={geofencePolygons}
                radarTracks={radarTracks}
              />
            </DFProvider>
          </div>

          {/* COLLAPSED TAB */}
          {!isTreeVisible && (
            <button
              type="button"
              onClick={() => setIsTreeVisible(true)}
              onMouseEnter={() => setIsTreeVisible(true)}
              title="Expand system assets panel"
              style={{
                width: 60,
                height: 60,
                borderRadius: 16,
                border: `1px solid rgba(56, 189, 248, 0.3)`,
                background: "#ffffff",
                color: "#0f172a",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "inset 0 1px 1px rgba(255,255,255,0.05)",
                transition: "all 0.2s ease",
                padding: 0,
                fontWeight: 700,
                lineHeight: 1,
              }}
              onMouseOver={(e) => {
                const el = e.currentTarget as HTMLButtonElement;
                el.style.background = "#e2e8f0";
                el.style.borderColor = "rgba(56, 189, 248, 0.5)";
              }}
              onMouseOut={(e) => {
                const el = e.currentTarget as HTMLButtonElement;
                el.style.background = "#ffffff";
                el.style.borderColor = "rgba(56, 189, 248, 0.3)";
              }}
            >
              <ChevronLeft size={20} strokeWidth={2.2} />
            </button>
          )}

          {/* SIDEBAR */}
          {isTreeVisible && (
            <div
              // onMouseLeave={() => !isTreePinned && setIsTreeVisible(false)}

              onMouseLeave={() => {
                if (!isTreePinned) {
                  setIsTreeVisible(false);
                  setExpandedAssetTypes([]);
                }
              }}

              style={{
                borderRadius: 16,
                padding: 20,
                background: "rgba(15, 23, 42, 0.95)",
                backdropFilter: "blur(12px)",
                border: `1px solid rgba(56, 189, 248, 0.2)`,
                overflowY: "auto",
                boxShadow: "-10px 0 30px rgba(0,0,0,0.5)",
                maxHeight: OPERATOR_MAP_PANEL_HEIGHT,
              }}
            >
              {/* HEADER */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 20,
                  paddingBottom: 10,
                  borderBottom: "1px solid rgba(56, 189, 248, 0.1)",
                }}
              >
                <strong
                  style={{
                    fontSize: 16,
                    color: "#f8fafc",
                    letterSpacing: "1px",
                  }}
                >
                  SYSTEM ASSETS
                </strong>

                <button
                  onClick={() => setIsTreePinned((p) => !p)}
                  style={{
                    borderRadius: 6,
                    border: "1px solid rgba(56, 189, 248, 0.3)",
                    background: isTreePinned ? "#38bdf8" : "transparent",
                    color: isTreePinned ? "#0f172a" : "#38bdf8",
                    padding: "4px 12px",
                    fontSize: 11,
                    fontWeight: "bold",
                    cursor: "pointer",
                    transition: "all 0.2s",
                  }}
                >
                  {isTreePinned ? "PINNED" : "PIN"}
                </button>
              </div>

              {/* DF BEARINGS CONTROLS (NEW) */}
              <div
                style={{
                  marginBottom: 20,
                  paddingBottom: 16,
                  borderBottom: "1px solid rgba(56, 189, 248, 0.1)",
                }}
              >
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: "bold",
                    color: "#64748b",
                    marginBottom: 8,
                    letterSpacing: "0.5px",
                  }}
                >
                  DF OVERLAY
                </div>
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    marginBottom: 10,
                    cursor: "pointer",
                    fontSize: 12,
                    color: "#94a3b8",
                  }}
                >
                  <input
                    type="checkbox"
                    style={{ accentColor: "#38bdf8", width: 16, height: 16 }}
                    checked={showDFBearings}
                    onChange={(e) => setShowDFBearings(e.target.checked)}
                  />
                  SHOW BEARINGS ({dfBearingLines.length})
                </label>
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    cursor: "pointer",
                    fontSize: 12,
                    color: "#94a3b8",
                  }}
                >
                  <input
                    type="checkbox"
                    style={{ accentColor: "#38bdf8", width: 16, height: 16 }}
                    checked={showDFSensors}
                    onChange={(e) => setShowDFSensors(e.target.checked)}
                  />
                  SHOW SENSORS ({Object.keys(dfDetections).length})
                </label>
              </div>

              {/* SHOW ALL */}
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  marginBottom: 16,
                  cursor: "pointer",
                  fontSize: 13,
                  color: "#94a3b8",
                }}
              >
                <input
                  type="checkbox"
                  style={{ accentColor: "#38bdf8", width: 16, height: 16 }}
                  // checked={showAllAssets}

                  checked={showAllAssets || isAllSelected}

                  onChange={(e) => {
                    const checked = e.target.checked;
                    setShowAllAssets(checked);
                    checked
                      ? setAllSelections()
                      : (setSelectedAssetTypes([]), setSelectedAssetIds([]));
                  }}
                />
                SELECT ALL ASSETS
              </label>

              {/* GROUPS */}
              <div style={{ display: "grid", gap: 12 }}>
                {/* {assetTypeGroups.map((type) => { */}

                {parentGroups.map((parent) => {
                  const subtypes = Array.from(subtypesByParent.get(parent) ?? []).sort();
                  const isMultiSubtype = subtypes.length > 1;
                  const parentExpanded = expandedAssetTypes.includes(parent);
                  const parentAssets = subtypes.flatMap(st => assetsByType.get(st) ?? []);
                  const parentChecked = showAllAssets || parentAssets.every(a => selectedAssetIds.includes(a.id));
                  const parentSummaryCount = showAllAssets ? parentAssets.length : parentAssets.filter(a => selectedAssetIds.includes(a.id)).length;
                  const type = isMultiSubtype ? parent : subtypes[0];

                  // const groupAssets = assetsByType.get(type) ?? [];
                  // const expanded = expandedAssetTypes.includes(type);
                  const groupAssets = isMultiSubtype ? parentAssets : (assetsByType.get(type) ?? []);
                  const expanded = isMultiSubtype ? parentExpanded : expandedAssetTypes.includes(type);

                  return (
                    <div
                      key={type}
                      style={{
                        borderRadius: 12,
                        border: `1px solid ${expanded ? "rgba(56, 189, 248, 0.3)" : "rgba(255,255,255,0.05)"}`,
                        background: expanded
                          ? "rgba(30, 41, 59, 0.5)"
                          : "rgba(30, 41, 59, 0.2)",
                        overflow: "hidden",
                      }}
                    >
                      {/* GROUP HEADER */}
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: "12px",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            gap: 10,
                            alignItems: "center",
                          }}
                        >
                          {/* <button
                            onClick={() => toggleGroupExpanded(type)} */}

                          <button
                            onClick={() => toggleGroupExpanded(isMultiSubtype ? parent : type)}
                            
                            style={{
                              width: 20,
                              height: 20,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              borderRadius: 4,
                              border: "1px solid rgba(56, 189, 248, 0.4)",
                              background: "transparent",
                              color: "#38bdf8",
                              cursor: "pointer",
                              fontSize: 14,
                            }}
                          >
                            {expanded ? "−" : "+"}
                          </button>

                          <label
                            style={{
                              display: "flex",
                              gap: 8,
                              alignItems: "center",
                              cursor: "pointer",
                            }}
                          >
                            {/* <input
                              type="checkbox"
                              style={{ accentColor: "#38bdf8" }}
                              checked={isGroupChecked(type)}
                              onChange={() => toggleAssetType(type)}
                            /> */}
                            
                            <input
                              type="checkbox"
                              style={{ accentColor: "#38bdf8" }}
                              checked={isMultiSubtype ? parentChecked : isGroupChecked(type)}
                              onChange={() => {
                                if (isMultiSubtype) {
                                  subtypes.forEach(st => toggleAssetType(st));
                                } else {
                                  toggleAssetType(type);
                                }
                              }}
                            />

                            <span
                              style={{
                                fontWeight: 600,
                                color: expanded ? "#fff" : "#cbd5e1",
                                fontSize: 13,
                              }}
                            >
                              {/* {type} */}
                              {isMultiSubtype ? parent : type}

                            </span>
                          </label>
                        </div>

                        <span
                          style={{
                            fontSize: 10,
                            color: "#64748b",
                            fontWeight: "bold",
                          }}
                        >
                          {/* {groupSummary(type)} */}

                          {isMultiSubtype ? `${parentSummaryCount}/${parentAssets.length}` : groupSummary(type)}
                          
                        </span>
                      </div>

                      {/* ITEMS */}
                      {expanded && (
                        <div
                          style={{
                            padding: "0 12px 12px 40px",
                            display: "grid",
                            gap: 8,
                            borderTop: "1px solid rgba(56, 189, 248, 0.1)",
                            paddingTop: 12,
                          }}
                        >

                          {isMultiSubtype && subtypes.map(subtype => {
                            const subAssets = assetsByType.get(subtype) ?? [];
                            const subExpanded = expandedAssetTypes.includes(subtype);
                            return (
                              <div key={subtype} style={{ marginBottom: 8, borderRadius: 8, border: "1px solid rgba(56,189,248,0.15)", overflow: "hidden" }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 10px" }}>
                                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                                    <button onClick={() => toggleGroupExpanded(subtype)} style={{ width: 18, height: 18, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 3, border: "1px solid rgba(56,189,248,0.4)", background: "transparent", color: "#38bdf8", cursor: "pointer", fontSize: 11 }}>
                                      {subExpanded ? "−" : "+"}
                                    </button>
                                    <label style={{ display: "flex", gap: 6, alignItems: "center", cursor: "pointer" }}>
                                      <input type="checkbox" style={{ accentColor: "#38bdf8" }} checked={isGroupChecked(subtype)} onChange={() => toggleAssetType(subtype)} />
                                      <span style={{ fontSize: 12, color: subExpanded ? "#fff" : "#94a3b8", fontWeight: 600 }}>{subtype}</span>
                                    </label>
                                  </div>
                                  <span style={{ fontSize: 10, color: "#64748b", fontWeight: "bold" }}>{groupSummary(subtype)}</span>
                                </div>
                                {subExpanded && (
                                  <div style={{ padding: "0 10px 10px 32px", display: "grid", gap: 6, borderTop: "1px solid rgba(56,189,248,0.1)", paddingTop: 8 }}>
                                    {/* {subAssets.map(asset => (
                                      <label key={asset.id} style={{ display: "flex", gap: 8, fontSize: 12, color: "#e2e8f0", cursor: "pointer", alignItems: "center" }}>
                                        <input type="checkbox" style={{ accentColor: "#38bdf8" }} checked={showAllAssets || selectedAssetIds.includes(asset.id)} onChange={() => toggleAssetId(asset.id, subtype)} />
                                        {asset.name}
                                      </label>
                                    ))} */}

                                    {subAssets.map(asset => (
                                      <div key={asset.id} style={{ paddingBottom: 6 }}>
                                        <label style={{ display: "flex", gap: 8, fontSize: 12, color: "#e2e8f0", cursor: "pointer", alignItems: "center" }}>
                                          <input type="checkbox" style={{ accentColor: "#38bdf8" }} checked={showAllAssets || selectedAssetIds.includes(asset.id)} onChange={() => toggleAssetId(asset.id, subtype)} />
                                          {asset.name}
                                        </label>
                                        <div style={{ fontSize: 10, color: "#64748b", paddingLeft: 22, fontFamily: "monospace", marginTop: 2 }}>
                                          {asset.latitude?.toFixed(5)}, {asset.longitude?.toFixed(5)}
                                        </div>
                                        <div onClick={() => toggleAssetDetails(asset.id)} style={{ paddingLeft: 22, marginTop: 4, fontSize: 11, color: selectedAssetId === asset.id ? "#38bdf8" : "#64748b", cursor: "pointer", userSelect: "none" as const }}>
                                          {selectedAssetId === asset.id ? "▲ hide details" : "▼ show details"}
                                        </div>
                                        {selectedAssetId === asset.id && (
                                          <div style={{ marginTop: 6, marginLeft: 22, padding: "8px 10px", borderRadius: 8, background: "rgba(15,23,42,0.8)", border: "1px solid rgba(56,189,248,0.2)", display: "grid", gap: 5, fontSize: 11, fontFamily: "monospace" }}>
                                            {[
                                              { label: "ID", value: asset.id },
                                              { label: "Type", value: asset.type ?? "—" },
                                              { label: "Status", value: asset.status },
                                              { label: "Lat", value: asset.latitude?.toFixed(6) ?? "—" },
                                              { label: "Lon", value: asset.longitude?.toFixed(6) ?? "—" },
                                            ].map(({ label, value }) => (
                                              <div key={label} style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                                                <span style={{ color: "#64748b" }}>{label}</span>
                                                <span style={{ color: label === "Status" ? (value === "ACTIVE" ? "#4ade80" : "#fb7185") : "#e2e8f0", textAlign: "right", wordBreak: "break-all" }}>{String(value)}</span>
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    ))}
                                    
                                  </div>
                                )}
                              </div>
                            );
                          })}
                          {!isMultiSubtype && groupAssets.map((asset) => {

                          // {groupAssets.map((asset) => {
                            const isJammer = type === "JAMMER";
                            const isJamming =
                              (
                                jammerLifecycleByAssetId[asset.id] ?? ""
                              ).toUpperCase() === "JAMMING";

                            const control =
                              jammerTreeControlByAssetId[asset.id] ??
                              DEFAULT_JAMMER_TREE_CONTROL_STATE;

                            return (
                              <div key={asset.id} style={{ paddingBottom: 8 }}>
                                {/* ASSET LABEL */}
                                <label
                                  style={{
                                    display: "flex",
                                    gap: 10,
                                    fontSize: 13,
                                    color: "#e2e8f0",
                                    cursor: "pointer",
                                    alignItems: "center",
                                  }}
                                >
                                  <input
                                    type="checkbox"
                                    style={{ accentColor: "#38bdf8" }}
                                    checked={
                                      showAllAssets ||
                                      selectedAssetIds.includes(asset.id)
                                    }
                                    onChange={() =>
                                      toggleAssetId(asset.id, type)
                                    }
                                  />
                                  {asset.name}
                                </label>

                                <div
                                  style={{
                                    fontSize: 10,
                                    color: "#64748b",
                                    paddingLeft: 26,
                                    fontFamily: "monospace",
                                    marginTop: 2,
                                  }}
                                >
                                  {asset.latitude.toFixed(5)},{" "}
                                  {asset.longitude.toFixed(5)}
                                </div>

                                {/* <div
                                  onClick={() => toggleAssetDetails(asset.id)}
                                  style={{
                                    paddingLeft: 26,
                                    marginTop: 6,
                                    fontSize: 11,
                                    color: selectedAssetId === asset.id ? "#38bdf8" : "#64748b",
                                    cursor: "pointer",
                                    userSelect: "none",
                                  }}
                                >
                                  {selectedAssetId === asset.id ? "▲ hide details" : "▼ show details"}
                                </div> */}

                                <div
                                  onClick={() => toggleAssetDetails(asset.id)}
                                  style={{
                                    paddingLeft: 26,
                                    marginTop: 6,
                                    fontSize: 11,
                                    color:
                                      selectedAssetId === asset.id
                                        ? "#38bdf8"
                                        : "#64748b",
                                    cursor: "pointer",
                                    userSelect: "none" as const,
                                  }}
                                >
                                  {selectedAssetId === asset.id
                                    ? "▲ hide details"
                                    : "▼ show details"}
                                </div>

                                {selectedAssetId === asset.id && (
                                  <div
                                    style={{
                                      marginTop: 8,
                                      marginLeft: 26,
                                      padding: "10px 12px",
                                      borderRadius: 8,
                                      background: "rgba(15, 23, 42, 0.8)",
                                      border:
                                        "1px solid rgba(56, 189, 248, 0.2)",
                                      display: "grid",
                                      gap: 6,
                                      fontSize: 11,
                                      fontFamily: "monospace",
                                    }}
                                  >
                                    {[
                                      { label: "ID", value: asset.id },
                                      {
                                        label: "Type",
                                        value: asset.type ?? "—",
                                      },
                                      { label: "Status", value: asset.status },
                                      {
                                        label: "Lat",
                                        value: asset.latitude.toFixed(6),
                                      },
                                      {
                                        label: "Lon",
                                        value: asset.longitude.toFixed(6),
                                      },
                                      {
                                        label: "Height",
                                        value:
                                          asset.height_m != null
                                            ? `${asset.height_m} m`
                                            : "—",
                                      },
                                      {
                                        label: "Range",
                                        value:
                                          asset.range_m != null
                                            ? `${asset.range_m} m`
                                            : "—",
                                      },
                                      {
                                        label: "Bearing",
                                        value:
                                          asset.bearing_deg != null
                                            ? `${asset.bearing_deg}°`
                                            : "—",
                                      },
                                      {
                                        label: "FOV",
                                        value:
                                          asset.fov_deg != null
                                            ? `${asset.fov_deg}°`
                                            : "—",
                                      },
                                      {
                                        label: "Created",
                                        value: asset.created_at
                                          ? new Date(
                                              asset.created_at,
                                            ).toLocaleDateString()
                                          : "—",
                                      },
                                    ].map(({ label, value }) => (
                                      <div
                                        key={label}
                                        style={{
                                          display: "flex",
                                          justifyContent: "space-between",
                                          gap: 12,
                                        }}
                                      >
                                        <span style={{ color: "#64748b" }}>
                                          {label}
                                        </span>
                                        <span
                                          style={{
                                            color:
                                              label === "Status"
                                                ? value === "ACTIVE"
                                                  ? "#4ade80"
                                                  : "#fb7185"
                                                : "#e2e8f0",
                                            fontWeight:
                                              label === "Status" ? 700 : 400,
                                            wordBreak: "break-all",
                                            textAlign: "right",
                                          }}
                                        >
                                          {String(value)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {(() => {
                                  const nodeHealth = nodeHealthList.find(
                                    (n) =>
                                      n.source_node === asset.name ||
                                      n.source_node
                                        .toLowerCase()
                                        .includes(asset.name.toLowerCase()),
                                  );
                                  if (!nodeHealth) return null;
                                  return (
                                    <>
                                      <div
                                        style={{
                                          borderTop:
                                            "1px solid rgba(56,189,248,0.15)",
                                          margin: "6px 0",
                                        }}
                                      />
                                      {[
                                        {
                                          label: "Node",
                                          value: nodeHealth.source_node,
                                        },
                                        {
                                          label: "Online",
                                          value: nodeHealth.online
                                            ? "✅ YES"
                                            : "❌ NO",
                                        },
                                        {
                                          label: "Heartbeat",
                                          value: new Date(
                                            nodeHealth.last_heartbeat,
                                          ).toLocaleTimeString(),
                                        },
                                        ...(nodeHealth.metrics?.cpu != null
                                          ? [
                                              {
                                                label: "CPU",
                                                value: `${nodeHealth.metrics.cpu}%`,
                                              },
                                            ]
                                          : []),
                                        ...(nodeHealth.metrics?.temperature_c !=
                                        null
                                          ? [
                                              {
                                                label: "Temp",
                                                value: `${nodeHealth.metrics.temperature_c}°C`,
                                              },
                                            ]
                                          : []),
                                      ].map(({ label, value }) => (
                                        <div
                                          key={label}
                                          style={{
                                            display: "flex",
                                            justifyContent: "space-between",
                                            gap: 12,
                                          }}
                                        >
                                          <span style={{ color: "#64748b" }}>
                                            {label}
                                          </span>
                                          <span
                                            style={{
                                              color: "#e2e8f0",
                                              textAlign: "right",
                                            }}
                                          >
                                            {String(value)}
                                          </span>
                                        </div>
                                      ))}
                                    </>
                                  );
                                })()}

                                {/* JAMMER PANEL */}
                                {isJammer && (
                                  <div
                                    style={{
                                      marginTop: 10,
                                      padding: 12,
                                      borderRadius: 8,
                                      background: "#0f172a",
                                      border: `1px solid ${isJamming ? "#ef4444" : "rgba(56, 189, 248, 0.2)"}`,
                                      display: "grid",
                                      gap: 10,
                                      boxShadow: isJamming
                                        ? "0 0 15px rgba(239, 68, 68, 0.1)"
                                        : "none",
                                    }}
                                  >
                                    <div
                                      style={{
                                        fontSize: 10,
                                        color: isJamming
                                          ? "#f87171"
                                          : "#94a3b8",
                                        fontWeight: "bold",
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 5,
                                      }}
                                    >
                                      <div
                                        style={{
                                          width: 6,
                                          height: 6,
                                          borderRadius: "50%",
                                          background: isJamming
                                            ? "#ef4444"
                                            : "#38bdf8",
                                        }}
                                      />
                                      STATUS:{" "}
                                      {jammerLifecycleByAssetId[asset.id] ||
                                        "IDLE"}
                                    </div>

                                    <div
                                      style={{
                                        display: "grid",
                                        gridTemplateColumns: "1fr 1fr",
                                        gap: 8,
                                      }}
                                    >
                                      <div style={{ display: "grid", gap: 4 }}>
                                        <span
                                          style={{
                                            fontSize: 9,
                                            color: "#64748b",
                                          }}
                                        >
                                          MODULE
                                        </span>
                                        <select
                                          style={{
                                            background: "#1e293b",
                                            color: "#fff",
                                            border: "1px solid #334155",
                                            borderRadius: 4,
                                            padding: "4px",
                                            fontSize: 11,
                                          }}
                                          value={control.moduleId}
                                          onChange={(e) =>
                                            setJammerTreeControlField(
                                              asset.id,
                                              "moduleId",
                                              e.target.value,
                                            )
                                          }
                                        >
                                          {MODULE_ID_OPTIONS.map((m) => (
                                            <option key={m}>{m}</option>
                                          ))}
                                        </select>
                                      </div>

                                      <div style={{ display: "grid", gap: 4 }}>
                                        <span
                                          style={{
                                            fontSize: 9,
                                            color: "#64748b",
                                          }}
                                        >
                                          GAIN
                                        </span>
                                        <select
                                          style={{
                                            background: "#1e293b",
                                            color: "#fff",
                                            border: "1px solid #334155",
                                            borderRadius: 4,
                                            padding: "4px",
                                            fontSize: 11,
                                          }}
                                          value={control.gain}
                                          onChange={(e) =>
                                            setJammerTreeControlField(
                                              asset.id,
                                              "gain",
                                              e.target.value,
                                            )
                                          }
                                        >
                                          {GAIN_OPTIONS.map((g) => (
                                            <option key={g}>{g}</option>
                                          ))}
                                        </select>
                                      </div>
                                    </div>

                                    <div style={{ display: "grid", gap: 4 }}>
                                      <span
                                        style={{
                                          fontSize: 9,
                                          color: "#64748b",
                                        }}
                                      >
                                        JAMMING CODE
                                      </span>
                                      <select
                                        style={{
                                          background: "#1e293b",
                                          color: "#fff",
                                          border: "1px solid #334155",
                                          borderRadius: 4,
                                          padding: "4px",
                                          fontSize: 11,
                                        }}
                                        value={control.jammingCode}
                                        onChange={(e) =>
                                          setJammerTreeControlField(
                                            asset.id,
                                            "jammingCode",
                                            e.target.value,
                                          )
                                        }
                                      >
                                        {JAMMING_CODE_OPTIONS.map((o) => (
                                          <option key={o.code} value={o.code}>
                                            {o.code} - {o.name}
                                          </option>
                                        ))}
                                      </select>
                                    </div>

                                    <div style={{ display: "grid", gap: 4 }}>
                                      <span
                                        style={{
                                          fontSize: 9,
                                          color: "#64748b",
                                        }}
                                      >
                                        FREQUENCY (MHz)
                                      </span>
                                      <input
                                        type="number"
                                        placeholder="0.00"
                                        style={{
                                          background: "#1e293b",
                                          color: "#fff",
                                          border: "1px solid #334155",
                                          borderRadius: 4,
                                          padding: "4px",
                                          fontSize: 11,
                                        }}
                                        value={control.frequency}
                                        onChange={(e) =>
                                          setJammerTreeControlField(
                                            asset.id,
                                            "frequency",
                                            e.target.value,
                                          )
                                        }
                                      />
                                    </div>

                                    <button
                                      onClick={() => {
                                        if (isJamming) {
                                          handleJammerToggle(asset.id, "stop");
                                        } else {
                                          handleJammerToggle(
                                            asset.id,
                                            "start",
                                            {
                                              moduleId: Number(
                                                control.moduleId,
                                              ),
                                              jammingCode: Number(
                                                control.jammingCode,
                                              ),
                                              gain: Number(control.gain),
                                              frequency: control.frequency
                                                ? Number(control.frequency)
                                                : undefined,
                                            },
                                          );
                                        }
                                      }}
                                      style={{
                                        borderRadius: 6,
                                        border: "none",
                                        padding: "10px",
                                        background: isJamming
                                          ? "linear-gradient(to bottom, #ef4444, #991b1b)"
                                          : "linear-gradient(to bottom, #10b981, #065f46)",
                                        color: "#fff",
                                        fontWeight: "bold",
                                        fontSize: 11,
                                        cursor: "pointer",
                                        textTransform: "uppercase",
                                        letterSpacing: "1px",
                                        marginTop: 4,
                                        boxShadow: isJamming
                                          ? "0 4px 12px rgba(239, 68, 68, 0.2)"
                                          : "0 4px 12px rgba(16, 185, 129, 0.2)",
                                      }}
                                    >
                                      {isJamming
                                        ? "⚡ TERMINATE JAMMING"
                                        : "▶ INITIATE JAMMING"}
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </PageContainer>
    </AppLayout>
  );
}

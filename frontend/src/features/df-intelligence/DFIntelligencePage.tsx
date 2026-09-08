import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { Minimize, CheckSquare, Square, Maximize } from "lucide-react";
import { DFProvider, useDFContext } from "./context/DFContext";
import DFDevicePanel from "./components/DFDevicePanel";
import SpectrumChart from "./components/SpectrumChart";
import WaterfallChart from "./components/WaterfallChart";
import FrequencyTable from "./components/FrequencyTable";
import { useTheme } from "../../context/ThemeContext";
import MapView from "../../components/MapView";
import { getAssets, type AssetRecord } from "../../api/assets";
import { getLiveVehicles } from "../../api/vehicles";
import { mapVehicleToAsset } from "../vehicle-tracking/utils";

const resolveAssetsWsUrl = () => {
  if (typeof window === "undefined") {
    return "ws://localhost:8000/ws/assets";
  }
  const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${wsProtocol}//${window.location.hostname}:8000/ws/assets`;
};

function Dashboard() {
  const { filteredRecords, systemIds, selectedSystems, wsStatus, selectAll, clearSelection, latestBySystem } =
    useDFContext();
 
  const { theme, mode } = useTheme();
  const colors = theme.colors;
 
  const BG = colors.background;
  const CARD = colors.surface;
  const BORDER = colors.border;
  const CYAN = colors.primary;
  const MUTED = colors.textMuted;
 
  // Map Assets State
  const [assets, setAssets] = useState<AssetRecord[]>([]);
  const [vehicleAssets, setVehicleAssets] = useState<AssetRecord[]>([]);
  const assetsWsRef = useRef<WebSocket | null>(null);
  const assetsReconnectRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Helper ref to avoid stale closures in WS
  const loadRef = useRef<(() => void) | null>(null);

  const loadAssets = useCallback(async () => {
    try {
      const [assetsRes, vehiclesRes] = await Promise.all([
        getAssets().catch(() => ({ data: [] as AssetRecord[] })),
        getLiveVehicles().catch(() => ({ data: [] })),
      ]);
      setAssets(assetsRes.data || []);
      if (vehiclesRes.data) {
        setVehicleAssets(vehiclesRes.data.map(mapVehicleToAsset));
      }
    } catch (err) {
      console.error("Failed to load map assets", err);
    }
  }, []);

  useEffect(() => {
    loadRef.current = loadAssets;
  }, [loadAssets]);

  useEffect(() => {
    let cancelled = false;
    const fetchInitial = async () => {
      await loadAssets();
    };
    fetchInitial();

    const interval = setInterval(() => {
      if (!cancelled) loadAssets();
    }, 10000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [loadAssets]);

  useEffect(() => {
    if (assetsWsRef.current?.readyState === WebSocket.OPEN) return;
    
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
          
          if (msg.type === "asset_created") {
            loadRef.current?.();
            return;
          }
          
          if (msg.type !== "asset_position_update") return;
          const updated = msg.data;
          
          setAssets((prev) => {
            const map = new Map(prev.map((a) => [a.id, a]));
            map.set(updated.id, { ...(map.get(updated.id) ?? {}), ...updated });
            return Array.from(map.values());
          });
        } catch {}
      };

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

  const mapAssets = useMemo(() => {
    const map = new Map<string, AssetRecord>();
    const hasFilter = selectedSystems.length > 0 && !selectedSystems.includes("NONE");
    assets.forEach((a) => {
      if ((a.type ?? "UNKNOWN").toUpperCase() === "DIRECTION_FINDER") {
        if (hasFilter) {
          const matches =
            selectedSystems.includes(a.name) ||
            (a.signal_source && selectedSystems.includes(a.signal_source)) ||
            selectedSystems.includes(a.id);
          if (!matches) return;
        }
        const isLive = Boolean(
          (a.name && latestBySystem[a.name]) ||
          (a.signal_source && latestBySystem[a.signal_source]) ||
          latestBySystem[a.id]
        );
        map.set(a.id, { ...a, status: isLive ? "ACTIVE" : "DEACTIVE" });
      } else {
        if (!hasFilter) map.set(a.id, a);
      }
    });
    if (!hasFilter) {
      vehicleAssets.forEach((a) => map.set(a.id, a));
    }
    return Array.from(map.values());
  }, [assets, vehicleAssets, latestBySystem, selectedSystems]);

 
  useEffect(() => {
    const handleClick = () => {
      window.focus();
    };
 
    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, []);

  useEffect(() => {
    // Force Leaflet to resize whenever fullscreen is toggled
    const timer = setTimeout(() => {
      window.dispatchEvent(new Event("resize"));
    }, 50);
    return () => clearTimeout(timer);
  }, []);



 
  const activeIds =
    selectedSystems.length > 0 ? selectedSystems : systemIds;
 
  const wsColor =
    wsStatus === "live"
      ? "#4ade80"
      : wsStatus === "connecting"
      ? "#fbbf24"
      : "#f87171";
 
  return (
    <div
      style={{
        background: BG,
        display: "flex",
        flexDirection: "column",
        height: "calc(100vh - 28px)",
        padding: 14,
        gap: 12,
        minHeight: 0,
      }}
    >
      {/* ================= HEADER ================= */}
        {/* <div
          style={{
            display: "flex",
            alignItems: "center",
            padding: 12,
            background: CARD,
            border: `1px solid ${BORDER}`,
            borderRadius: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div
              style={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                background: wsColor,
                boxShadow: `0 0 8px ${wsColor}`,
              }}
            />
            <span
              style={{
                fontSize: 13,
                fontWeight: 700,
                color: CYAN,
                letterSpacing: "1px",
              }}
            >
              DF INTELLIGENCE
            </span>
            <span style={{ fontSize: 11, color: MUTED }}>
              DIRECTION FINDER COMMAND CENTER
            </span>
          </div>
 
          <div
            style={{
              display: "flex",
              gap: 20,
              marginLeft: "auto",
              flexWrap: "wrap",
            }}
          >
            {[
              { label: "SYSTEMS", value: systemIds.length, color: CYAN },
              { label: "SELECTED", value: activeIds.length, color: "#4ade80" },
              {
                label: "RECORDS",
                value: filteredRecords.length,
                color: "#fbbf24",
              },
            ].map((item) => (
              <div key={item.label} style={{ textAlign: "center" }}>
                <div
                  style={{
                    fontSize: 20,
                    fontWeight: 700,
                    color: item.color,
                  }}
                >
                  {item.value}
                </div>
                <div style={{ fontSize: 10, color: MUTED }}>
                  {item.label}
                </div>
              </div>
            ))}
          </div>
 
          <div
            style={{
              padding: "5px 14px",
              borderRadius: 20,
              background: `${wsColor}15`,
              border: `1px solid ${wsColor}40`,
              fontSize: 11,
              color: wsColor,
            }}
          >
            WS: {wsStatus.toUpperCase()}
          </div>
        </div> */}
 
        {/* ================= MAIN GRID ================= */}
        <div
          // style={{
          //   flex: 1,
          //   display: "grid",
          //   gridTemplateColumns: "220px 1fr 300px",
          //   gap: 12,
          // }}
          style={{
          flex: 1,
          display: "grid",
          gridTemplateColumns: "220px minmax(0,1fr)",
          gap: 12,
          minHeight: 0,
          overflow: "hidden",
        }}
        >
          {/* LEFT PANEL */}
          <DFDevicePanel />
 
          {/* CENTER */}
          <div
            style={{
              background: CARD,
              border: `1px solid ${BORDER}`,
              borderRadius: 10,
              overflow: "hidden",
              display: "flex",
              minHeight: 0,
            }}
          >
            <MapView mapHeight="100%" isDfIntelligence={true} showOnlyDirectionFinders={true} assets={mapAssets} />
          </div>

 
          {/* RIGHT PANEL */}
          <div style={{ display: "none", flexDirection: "column", gap: 12 }}>
            <SpectrumChart />
            <WaterfallChart />
          </div>
        </div>
 
        {/* BOTTOM */}
        <FrequencyTable />
    </div>
  );
}
 
export default function DFIntelligencePage() {
  return (
    <DFProvider>
      <Dashboard />
    </DFProvider>
  );
}
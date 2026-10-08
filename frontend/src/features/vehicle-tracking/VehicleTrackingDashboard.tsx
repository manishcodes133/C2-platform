import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useTheme } from "../../context/ThemeContext";
import { useVehicleLiveData } from "../../hooks/useVehicleLiveData";
import { getVehicleHistory, type VehicleHistoryPoint } from "../../api/vehicles";
import MapView from "../../components/MapView";
import VehicleTrackingHeader from "./VehicleTrackingHeader";
import VehicleListPanel from "./VehicleListPanel";
import VehicleDetailPanel from "./VehicleDetailPanel";
import VehicleBottomPanel from "./VehicleBottomPanel";
import { mapVehicleToAsset, type FilterType } from "./utils";
import type { AssetRecord } from "../../api/assets";

import {
  useUserLiveLocations,
  type LiveUserLocation,
} from "../../hooks/useUserLiveLocations";

// Refresh the history trail every 5 seconds so new positions appear
const TRAIL_REFRESH_MS = 5000;

export default function VehicleTrackingDashboard() {
  const { theme } = useTheme();
  const { vehicles, loading, error, lastRefresh } = useVehicleLiveData();

  const {
    locations,
    connected,
  } = useUserLiveLocations();

  console.log("WS CONNECTED:@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@", connected, locations);
  console.log("USER LOCATIONS:", locations);


  const [selectedId, setSelectedId]     = useState<string | null>(null);
  const [search, setSearch]             = useState("");
  const [filter, setFilter]             = useState<FilterType>("ALL");
  const [historyTrail, setHistoryTrail] = useState<VehicleHistoryPoint[]>([]);
  const trailTimerRef                   = useRef<ReturnType<typeof setInterval> | null>(null);

  // Auto-select first online vehicle on first load
  useEffect(() => {
    if (!loading && selectedId === null && vehicles.length > 0) {
      const first = vehicles.find((v) => v.online) ?? vehicles[0];
      setSelectedId(first.asset_id);
    }
  }, [loading, vehicles, selectedId]);

  // Fetch history for selected vehicle, then keep refreshing
  const fetchTrail = useCallback((id: string) => {
    getVehicleHistory(id)
      .then((res) => setHistoryTrail(res.data))
      .catch(() => {/* keep last trail on transient error */});
  }, []);

  useEffect(() => {
    if (trailTimerRef.current) {
      clearInterval(trailTimerRef.current);
      trailTimerRef.current = null;
    }
    if (!selectedId) {
      setHistoryTrail([]);
      return;
    }
    fetchTrail(selectedId);
    trailTimerRef.current = setInterval(() => fetchTrail(selectedId), TRAIL_REFRESH_MS);
    return () => {
      if (trailTimerRef.current) clearInterval(trailTimerRef.current);
    };
  }, [selectedId, fetchTrail]);

  const selectedVehicle = vehicles.find((v) => v.asset_id === selectedId) ?? null;

  // Filter vehicles for the list panel
  const filteredVehicles = useMemo(() => vehicles.filter((v) => {
    const matchSearch = v.name.toLowerCase().includes(search.toLowerCase());
    const matchFilter = filter === "ALL" || v.type === filter;
    return matchSearch && matchFilter;
  }), [vehicles, search, filter]);

  // Convert ALL live vehicles → AssetRecord[] for MapView (vehicle page = vehicles only)
  const vehicleAssets: AssetRecord[] = useMemo(
    () => vehicles.map(mapVehicleToAsset),
    [vehicles],
  );

  const userAssets: AssetRecord[] = useMemo(
    () =>
      (Object.values(locations) as LiveUserLocation[]).map((user) => ({
        id: user.userId,
        name: `User ${user.userId.slice(0, 8)}`,
        type: "USER",
        status:
          user.trackingStatus === "Active"
            ? "Active"
            : "offline",
        latitude: user.latitude,
        longitude: user.longitude,
        location: {
          latitude: user.latitude,
          longitude: user.longitude,
        },
        bearing_deg: user.bearing,
      })),
    [locations],
  );

  useEffect(() => {
  console.log("USER ASSETS FOR MAP!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!:", userAssets);
}, [userAssets]);


useEffect(() => {
  const updateUserStatusStyle = () => {
    const map = document.querySelector(".vehicle-tracking-map");

    if (!map) return;

    const spans = map.querySelectorAll("span");

    spans.forEach((span) => {
      const text = span.textContent?.trim().toLowerCase();

      if (text === "active") {
        span.style.setProperty("color", "#22C55E", "important");
        span.style.setProperty(
          "background",
          "rgba(34, 197, 94, 0.15)",
          "important"
        );
      }
      else if (text === "offline") {
        span.style.setProperty("color", "#FF4D4F", "important");
        span.style.setProperty(
          "background",
          "rgba(34, 197, 94, 0.15)",
          "important"
        );
      }
    });
  };

  updateUserStatusStyle();

  const observer = new MutationObserver(() => {
    updateUserStatusStyle();
  });

  const map = document.querySelector(".vehicle-tracking-map");

  if (map) {
    observer.observe(map, {
      childList: true,
      subtree: true,
    });
  }

  return () => {
    observer.disconnect();
  };
}, [locations]);
  

  // Debug: verify mapped assets have correct lat/lon
  useEffect(() => {
    if (vehicleAssets.length > 0) {
      console.log("Mapped Assets:", vehicleAssets);
    }
  }, [vehicleAssets]);

  // Build history trail as a dfBearingLine so MapView draws it as a polyline
  // History is ordered ASC (oldest→newest) from the API, so positions are in
  // chronological order — correct for drawing a movement trail.
  const historyBearingLines = useMemo(() => {
    if (!selectedId || historyTrail.length < 2) return [];
    const positions = historyTrail
      .filter((p) => p.latitude != null && p.longitude != null)
      .map((p) => [p.latitude, p.longitude] as [number, number]);
    if (positions.length < 2) return [];
    return [{
      key:       `vehicle-history-${selectedId}`,
      positions,
      bearing:   0,
      power:     0,
      timestamp: new Date().toISOString(),
    }];
  }, [selectedId, historyTrail]);

  const handleSelectVehicle = useCallback((id: string) => {
    setSelectedId(id);
    setHistoryTrail([]);
  }, []);

    const mapAssets: AssetRecord[] = useMemo(
    () => [...vehicleAssets, ...userAssets],
    [vehicleAssets, userAssets],
  );

  return (
    <div style={{
      display: "flex", flexDirection: "column",
      height: "100%", background: theme.colors.background, overflow: "hidden",
    }}>
      <VehicleTrackingHeader
        vehicles={vehicles}
        lastRefresh={lastRefresh}
        loading={loading}
      />

      <div style={{ flex: 1, display: "flex", minHeight: 0, overflow: "hidden" }}>
        {/* Left: vehicle list */}
        <VehicleListPanel
          vehicles={filteredVehicles}
          selectedId={selectedId}
          onSelect={handleSelectVehicle}
          search={search}
          onSearchChange={setSearch}
          filter={filter}
          onFilterChange={setFilter}
        />

        {/* Center: map + bottom panel */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
          {/* Map container — position:absolute fill so MapView height resolves correctly */}
          <div style={{ flex: 1, minHeight: 0, position: "relative" }}>
            <div className="vehicle-tracking-map" style={{ position: "absolute", inset: 0 }}>
              <MapView
                // assets={userAssets}
                assets={mapAssets}
                mapHeight="100%"
                dfBearingLines={historyBearingLines}
                initialShowAlerts={false}
                initialShowSignals={false}
              />
              {/* Non-blocking overlay when no vehicles are available */}
              {/* {vehicles.length === 0 && !loading && (
                <VehicleEmptyOverlay message={error || undefined} theme={theme} />
              )} */}
              {Object.keys(locations).length === 0 && !loading && (
                <VehicleEmptyOverlay
                  message={error || undefined}
                  theme={theme}
                />
              )}
            </div>
          </div>

          <VehicleBottomPanel vehicles={vehicles} />
        </div>

        {/* Right: detail panel */}
        <VehicleDetailPanel
          vehicle={selectedVehicle}
          onHistoryLoaded={setHistoryTrail}
        />
      </div>
    </div>
  );
}

function VehicleEmptyOverlay({ message, theme }: { message?: string; theme: any }) {
  return (
    <div style={{
      position: "absolute",
      top: 16,
      left: "50%",
      transform: "translateX(-50%)",
      zIndex: 1000,
      pointerEvents: "none",
    }}>
      {/* <div style={{
        background: `${theme.colors.surface}E6`,
        border: `1px solid ${theme.colors.border}`,
        borderRadius: theme.radius.md,
        padding: "12px 20px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 4,
        backdropFilter: "blur(4px)",
        boxShadow: "0 2px 8px rgba(0,0,0,0.3)",
      }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: theme.colors.textPrimary }}>
          {message || "No vehicles available"}
        </span>
        <span style={{ fontSize: 11, color: theme.colors.textMuted }}>
          Vehicle locations will appear here once they become available
        </span>
      </div> */}
    </div>
  );
}

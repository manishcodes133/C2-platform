import React, { useEffect, useState, useCallback } from "react";
import {
  MapContainer,
  TileLayer,
  Polygon,
  Tooltip,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import toast from "react-hot-toast";
import {
  Building2,
  RefreshCw,
  Layers,
  Map as MapIcon,
  Maximize2,
  Cpu,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";

import {
  fetchBuildingsWithDevices,
  MapBuildingItem,
} from "../../api/accessControl";
import BuildingFloorsModal from "./BuildingFloorsModal";

// Helper component to adjust map bounds when buildings load
function FitBounds({ buildings }: { buildings: MapBuildingItem[] }) {
  const map = useMap();

  useEffect(() => {
    if (!buildings || buildings.length === 0) return;

    const allPoints: [number, number][] = [];
    buildings.forEach((b) => {
      if (b.coordinates && b.coordinates.length > 0) {
        b.coordinates.forEach((pt) => {
          if (Array.isArray(pt) && pt.length >= 2) {
            allPoints.push([pt[0], pt[1]]);
          }
        });
      }
    });

    if (allPoints.length > 0) {
      const bounds = L.latLngBounds(allPoints.map((pt) => L.latLng(pt[0], pt[1])));
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 18 });
    }
  }, [buildings, map]);

  return null;
}

export const MapView: React.FC = () => {
  const [buildings, setBuildings] = useState<MapBuildingItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedBuilding, setSelectedBuilding] = useState<MapBuildingItem | null>(null);
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [mapType, setMapType] = useState<"osm" | "satellite">("satellite");

  const loadData = useCallback(async (isSilent = false) => {
    try {
      if (!isSilent) setLoading(true);
      const res = await fetchBuildingsWithDevices();
      setBuildings(res.buildings || []);
    } catch (err: any) {
      console.error("Failed to load map buildings:", err);
      toast.error(err?.response?.data?.detail || "Failed to load building map data");
    } finally {
      if (!isSilent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Determine polygon color based on building device statuses
  const getBuildingColor = (building: MapBuildingItem) => {
    const allDevices = building.floors.flatMap((f) => f.devices || []);
    if (allDevices.length === 0) {
      return {
        fill: "#3b82f6", // Blue
        stroke: "#2563eb",
        label: "NO DEVICES",
        status: "mixed",
      };
    }

    const hasInactive = allDevices.some((d) => d.status === "inactive");
    const hasActive = allDevices.some((d) => d.status === "active");

    if (hasInactive) {
      return {
        fill: "#ef4444", // Red - any inactive
        stroke: "#dc2626",
        label: "INACTIVE ALERT",
        status: "inactive",
      };
    }

    if (hasActive) {
      return {
        fill: "#10b981", // Green - all active
        stroke: "#059669",
        label: "ALL ACTIVE",
        status: "active",
      };
    }

    return {
      fill: "#3b82f6", // Blue
      stroke: "#2563eb",
      label: "MIXED",
      status: "mixed",
    };
  };

  const handlePolygonClick = (building: MapBuildingItem) => {
    setSelectedBuilding(building);
    setIsModalOpen(true);
  };

  // Default coordinates center if no buildings
  const defaultCenter: [number, number] = [28.4646, 77.0785];

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        minHeight: "600px",
        borderRadius: "12px",
        overflow: "hidden",
        backgroundColor: "#111827",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Top Map Control Bar */}
      <div
        style={{
          position: "absolute",
          top: "16px",
          left: "16px",
          right: "16px",
          zIndex: 1000,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          pointerEvents: "none",
        }}
      >
        {/* Title & Stats pill */}
        <div
          style={{
            pointerEvents: "auto",
            display: "flex",
            alignItems: "center",
            gap: "12px",
            backgroundColor: "rgba(17, 24, 39, 0.88)",
            backdropFilter: "blur(8px)",
            border: "1px solid rgba(55, 65, 81, 0.8)",
            padding: "8px 16px",
            borderRadius: "10px",
            boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.4)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <Building2 size={18} color="#60a5fa" />
            <span style={{ fontWeight: 600, fontSize: "14px", color: "#f9fafb" }}>
              Building Boundaries & Floors
            </span>
          </div>
          <span style={{ color: "#4b5563" }}>|</span>
          <span style={{ fontSize: "12px", color: "#9ca3af" }}>
            {buildings.length} {buildings.length === 1 ? "Building" : "Buildings"}
          </span>
        </div>

        {/* Action buttons */}
        <div
          style={{
            pointerEvents: "auto",
            display: "flex",
            alignItems: "center",
            gap: "8px",
          }}
        >
          {/* Map Layer Toggle */}
          <div
            style={{
              display: "flex",
              backgroundColor: "rgba(17, 24, 39, 0.88)",
              backdropFilter: "blur(8px)",
              border: "1px solid rgba(55, 65, 81, 0.8)",
              borderRadius: "8px",
              padding: "2px",
              boxShadow: "0 4px 12px rgba(0, 0, 0, 0.3)",
            }}
          >
            <button
              onClick={() => setMapType("satellite")}
              style={{
                padding: "6px 12px",
                border: "none",
                borderRadius: "6px",
                backgroundColor: mapType === "satellite" ? "#2563eb" : "transparent",
                color: mapType === "satellite" ? "#ffffff" : "#9ca3af",
                fontSize: "12px",
                fontWeight: 500,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "5px",
                transition: "all 0.15s ease",
              }}
              title="Satellite imagery"
            >
              <Maximize2 size={13} /> Satellite
            </button>
            <button
              onClick={() => setMapType("osm")}
              style={{
                padding: "6px 12px",
                border: "none",
                borderRadius: "6px",
                backgroundColor: mapType === "osm" ? "#2563eb" : "transparent",
                color: mapType === "osm" ? "#ffffff" : "#9ca3af",
                fontSize: "12px",
                fontWeight: 500,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "5px",
                transition: "all 0.15s ease",
              }}
              title="Street map"
            >
              <MapIcon size={13} /> Streets
            </button>
          </div>

          {/* Refresh Button */}
          <button
            onClick={() => loadData()}
            disabled={loading}
            style={{
              backgroundColor: "rgba(17, 24, 39, 0.88)",
              backdropFilter: "blur(8px)",
              border: "1px solid rgba(55, 65, 81, 0.8)",
              borderRadius: "8px",
              color: "#f3f4f6",
              padding: "7px 12px",
              fontSize: "12px",
              fontWeight: 500,
              display: "flex",
              alignItems: "center",
              gap: "6px",
              cursor: loading ? "not-allowed" : "pointer",
              boxShadow: "0 4px 12px rgba(0, 0, 0, 0.3)",
            }}
            title="Refresh buildings"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
        </div>
      </div>

      {/* Map Legend Overlay */}
      <div
        style={{
          position: "absolute",
          bottom: "20px",
          left: "20px",
          zIndex: 1000,
          backgroundColor: "rgba(17, 24, 39, 0.9)",
          backdropFilter: "blur(8px)",
          border: "1px solid rgba(55, 65, 81, 0.8)",
          padding: "10px 14px",
          borderRadius: "10px",
          boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.5)",
          display: "flex",
          flexDirection: "column",
          gap: "6px",
          fontSize: "12px",
          color: "#e5e7eb",
        }}
      >
        <div style={{ fontWeight: 600, fontSize: "11px", color: "#9ca3af", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "2px" }}>
          Building Status
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: "#10b981", border: "1px solid #059669" }} />
          <span>All Devices Active</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: "#ef4444", border: "1px solid #dc2626" }} />
          <span>Any Inactive Device</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: "#3b82f6", border: "1px solid #2563eb" }} />
          <span>No Devices / Mixed</span>
        </div>
      </div>

      {/* Main Leaflet Map */}
      <div style={{ flex: 1, width: "100%", height: "100%", position: "relative" }}>
        <MapContainer
          center={defaultCenter}
          zoom={16}
          style={{ width: "100%", height: "100%", background: "#0b0f19" }}
        >
          {mapType === "satellite" ? (
            <TileLayer
              attribution='&copy; <a href="https://www.esri.com/">Esri</a>'
              url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
              maxZoom={19}
            />
          ) : (
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              maxZoom={19}
            />
          )}

          {/* Fit map bounds to loaded buildings */}
          <FitBounds buildings={buildings} />

          {/* Building Polygons */}
          {buildings.map((building) => {
            if (!building.coordinates || building.coordinates.length < 3) {
              return null;
            }

            const colorMeta = getBuildingColor(building);
            const totalDevices = building.floors.reduce(
              (acc, f) => acc + (f.devices ? f.devices.length : 0),
              0
            );
            const activeDevices = building.floors.reduce(
              (acc, f) =>
                acc + (f.devices ? f.devices.filter((d) => d.status === "active").length : 0),
              0
            );

            return (
              <Polygon
                key={building.id}
                positions={building.coordinates}
                pathOptions={{
                  color: colorMeta.stroke,
                  fillColor: colorMeta.fill,
                  fillOpacity: 0.45,
                  weight: 3,
                }}
                eventHandlers={{
                  click: () => handlePolygonClick(building),
                  mouseover: (e) => {
                    const layer = e.target;
                    layer.setStyle({
                      fillOpacity: 0.7,
                      weight: 4,
                    });
                  },
                  mouseout: (e) => {
                    const layer = e.target;
                    layer.setStyle({
                      fillOpacity: 0.45,
                      weight: 3,
                    });
                  },
                }}
              >
                <Tooltip
                  sticky
                  direction="top"
                  opacity={0.96}
                  className="building-polygon-tooltip"
                >
                  <div
                    style={{
                      padding: "8px 10px",
                      backgroundColor: "#111827",
                      borderRadius: "8px",
                      border: `1px solid ${colorMeta.stroke}`,
                      color: "#f3f4f6",
                      minWidth: "160px",
                      boxShadow: "0 10px 15px -3px rgba(0, 0, 0, 0.5)",
                    }}
                  >
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: "13px",
                        color: "#ffffff",
                        marginBottom: "4px",
                      }}
                    >
                      {building.name}
                    </div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        fontSize: "11px",
                        color: "#9ca3af",
                        marginBottom: "4px",
                      }}
                    >
                      <Layers size={12} />
                      <span>{building.floors.length} Floors</span>
                      <span>•</span>
                      <Cpu size={12} />
                      <span>{totalDevices} Devices</span>
                    </div>
                    <div
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                        fontSize: "10px",
                        fontWeight: 600,
                        padding: "2px 6px",
                        borderRadius: "4px",
                        backgroundColor: `${colorMeta.fill}22`,
                        color: colorMeta.fill,
                      }}
                    >
                      {colorMeta.status === "active" ? (
                        <CheckCircle2 size={11} />
                      ) : (
                        <AlertCircle size={11} />
                      )}
                      {colorMeta.status === "active"
                        ? "ALL ONLINE"
                        : colorMeta.status === "inactive"
                        ? `${totalDevices - activeDevices} OFFLINE`
                        : "NO DEVICES"}
                    </div>
                    <div
                      style={{
                        marginTop: "6px",
                        fontSize: "10px",
                        color: "#60a5fa",
                        fontWeight: 500,
                      }}
                    >
                      Click polygon to view floors & devices &rarr;
                    </div>
                  </div>
                </Tooltip>
              </Polygon>
            );
          })}
        </MapContainer>
      </div>

      {/* Building Floors Modal */}
      <BuildingFloorsModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setSelectedBuilding(null);
        }}
        building={selectedBuilding}
      />
    </div>
  );
};

export default MapView;

import React, { useEffect, useState, useCallback } from "react";
import {
  MapContainer,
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
  Cpu,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";

import {
  fetchBuildingsWithDevices,
  MapBuildingItem,
} from "../../api/accessControl";
import BuildingFloorsModal from "./BuildingFloorsModal";
import { BaseMapLayer } from "../BaseMapLayer";
import { BaseMapSelector } from "../BaseMapSelector";
import { useTheme } from "../../context/ThemeContext";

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
  const { mode } = useTheme();
  const isDark = mode === "dark";
  const [buildings, setBuildings] = useState<MapBuildingItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedBuilding, setSelectedBuilding] = useState<MapBuildingItem | null>(null);
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [baseMapId, setBaseMapId] = useState<string>("google-sat");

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
        backgroundColor: isDark ? "#111827" : "#f1f5f9",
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
            backgroundColor: isDark ? "rgba(17, 24, 39, 0.88)" : "rgba(255, 255, 255, 0.92)",
            backdropFilter: "blur(8px)",
            border: isDark ? "1px solid rgba(55, 65, 81, 0.8)" : "1px solid rgba(203, 213, 225, 0.9)",
            padding: "8px 16px",
            borderRadius: "10px",
            boxShadow: isDark ? "0 10px 25px -5px rgba(0, 0, 0, 0.4)" : "0 10px 25px -5px rgba(15, 23, 42, 0.15)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <Building2 size={18} color="#60a5fa" />
            <span style={{ fontWeight: 600, fontSize: "14px", color: isDark ? "#f9fafb" : "#0f172a" }}>
              Building Boundaries & Floors
            </span>
          </div>
          <span style={{ color: isDark ? "#4b5563" : "#cbd5e1" }}>|</span>
          <span style={{ fontSize: "12px", color: isDark ? "#9ca3af" : "#64748b" }}>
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
          {/* Base Map Selector — same tile-source catalog as the Operator Map */}
          <BaseMapSelector baseMapId={baseMapId} onChange={setBaseMapId} isDark={isDark} />

          {/* Refresh Button */}
          <button
            onClick={() => loadData()}
            disabled={loading}
            style={{
              backgroundColor: isDark ? "rgba(17, 24, 39, 0.88)" : "rgba(255, 255, 255, 0.92)",
              backdropFilter: "blur(8px)",
              border: isDark ? "1px solid rgba(55, 65, 81, 0.8)" : "1px solid rgba(203, 213, 225, 0.9)",
              borderRadius: "8px",
              color: isDark ? "#f3f4f6" : "#1e293b",
              padding: "7px 12px",
              fontSize: "12px",
              fontWeight: 500,
              display: "flex",
              alignItems: "center",
              gap: "6px",
              cursor: loading ? "not-allowed" : "pointer",
              boxShadow: isDark ? "0 4px 12px rgba(0, 0, 0, 0.3)" : "0 4px 12px rgba(15, 23, 42, 0.12)",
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
          backgroundColor: isDark ? "rgba(17, 24, 39, 0.9)" : "rgba(255, 255, 255, 0.94)",
          backdropFilter: "blur(8px)",
          border: isDark ? "1px solid rgba(55, 65, 81, 0.8)" : "1px solid rgba(203, 213, 225, 0.9)",
          padding: "10px 14px",
          borderRadius: "10px",
          boxShadow: isDark ? "0 10px 25px -5px rgba(0, 0, 0, 0.5)" : "0 10px 25px -5px rgba(15, 23, 42, 0.15)",
          display: "flex",
          flexDirection: "column",
          gap: "6px",
          fontSize: "12px",
          color: isDark ? "#e5e7eb" : "#1e293b",
        }}
      >
        <div style={{ fontWeight: 600, fontSize: "11px", color: isDark ? "#9ca3af" : "#64748b", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "2px" }}>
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
          style={{ width: "100%", height: "100%", background: isDark ? "#0b0f19" : "#e2e8f0" }}
        >
          <BaseMapLayer baseMapId={baseMapId} mode={isDark ? "dark" : "light"} />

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
                      backgroundColor: isDark ? "#111827" : "#ffffff",
                      borderRadius: "8px",
                      border: `1px solid ${colorMeta.stroke}`,
                      color: isDark ? "#f3f4f6" : "#1e293b",
                      minWidth: "160px",
                      boxShadow: isDark ? "0 10px 15px -3px rgba(0, 0, 0, 0.5)" : "0 10px 15px -3px rgba(15, 23, 42, 0.2)",
                    }}
                  >
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: "13px",
                        color: isDark ? "#ffffff" : "#0f172a",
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
                        color: isDark ? "#9ca3af" : "#64748b",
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

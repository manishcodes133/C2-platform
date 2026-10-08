import React, { useEffect, useState } from "react";
import { MapContainer, CircleMarker, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { AlertDetail } from "../services/intelliSearchApi";
import { useTheme } from "../../../context/ThemeContext";
import { MapPin } from "lucide-react";
import { BaseMapLayer } from "../../../components/BaseMapLayer";
import { BaseMapSelector } from "../../../components/BaseMapSelector";

interface IntelliAlertMapProps {
  alerts: AlertDetail[];
  totalInDb?: number;
}

// Component to dynamically fit map bounds to all valid alert markers
const MapBoundsFitter: React.FC<{ coords: [number, number][] }> = ({ coords }) => {
  const map = useMap();

  useEffect(() => {
    if (coords && coords.length > 0) {
      if (coords.length === 1) {
        map.setView(coords[0], 13);
      } else {
        const bounds = L.latLngBounds(coords);
        map.fitBounds(bounds, { padding: [35, 35], maxZoom: 14 });
      }
    }
  }, [coords, map]);

  return null;
};

export const IntelliAlertMap: React.FC<IntelliAlertMapProps> = ({ alerts, totalInDb }) => {
  const { mode } = useTheme();
  const isDark = mode === "dark";
  const [baseMapId, setBaseMapId] = useState<string>(isDark ? "carto" : "osm");

  // Filter alerts that have valid latitude and longitude
  const mappedAlerts = alerts.filter(
    (a) =>
      typeof a.latitude === "number" &&
      typeof a.longitude === "number" &&
      !isNaN(a.latitude) &&
      !isNaN(a.longitude) &&
      a.latitude !== 0 &&
      a.longitude !== 0
  );

  const markerCoords: [number, number][] = mappedAlerts.map((a) => [a.latitude!, a.longitude!]);

  // Default center if no coordinates (e.g. Bangalore center default)
  const defaultCenter: [number, number] = markerCoords.length > 0 ? markerCoords[0] : [12.9716, 77.5946];

  const getSeverityColor = (sev?: string) => {
    const s = (sev || "").toUpperCase();
    if (s === "CRITICAL") return "#ff4d4f";
    if (s === "HIGH") return "#fa8c16";
    if (s === "MEDIUM") return "#11c1ca";
    return "#10b981";
  };

  return (
    <div
      style={{
        marginTop: 12,
        borderRadius: 12,
        overflow: "hidden",
        border: isDark ? "1px solid rgba(17, 193, 202, 0.3)" : "1px solid rgba(17, 193, 202, 0.35)",
        background: isDark ? "#060c18" : "#ffffff",
        boxShadow: isDark ? "0 4px 20px rgba(0,0,0,0.4)" : "0 4px 14px rgba(0,0,0,0.06)",
      }}
    >
      {/* Map Header / Summary Bar */}
      <div
        style={{
          padding: "8px 14px",
          background: isDark
            ? "linear-gradient(90deg, rgba(15, 23, 42, 0.95) 0%, rgba(10, 16, 30, 0.95) 100%)"
            : "linear-gradient(90deg, #f8fafc 0%, #f1f5f9 100%)",
          borderBottom: isDark ? "1px solid rgba(17, 193, 202, 0.2)" : "1px solid rgba(17, 193, 202, 0.25)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: 11,
          fontWeight: 600,
          color: isDark ? "#cbd5e1" : "#334155",
        }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 6, color: "#11c1ca" }}>
          <MapPin size={13} />
          <span>INTELL-I ALERT GEOSPATIAL MAP</span>
        </span>
        <span style={{ fontSize: 11, color: isDark ? "#94a3b8" : "#64748b" }}>
          <strong style={{ color: "#11c1ca" }}>{mappedAlerts.length}</strong> mapped of {alerts.length} returned
          {totalInDb ? ` (${totalInDb} total in DB)` : ""}
        </span>
      </div>

      {/* Map Leaflet Container */}
      <div style={{ height: 320, width: "100%", position: "relative" }}>
        <div style={{ position: "absolute", top: 8, right: 8, zIndex: 500 }}>
          <BaseMapSelector baseMapId={baseMapId} onChange={setBaseMapId} />
        </div>
        <MapContainer
          center={defaultCenter}
          zoom={11}
          style={{ height: "100%", width: "100%", zIndex: 1 }}
          zoomControl={true}
        >
          <BaseMapLayer baseMapId={baseMapId} mode={isDark ? "dark" : "light"} />

          {markerCoords.length > 0 && <MapBoundsFitter coords={markerCoords} />}

          {mappedAlerts.map((item, idx) => {
            const color = getSeverityColor(item.severity);
            return (
              <CircleMarker
                key={item.id || idx}
                center={[item.latitude!, item.longitude!]}
                radius={9}
                pathOptions={{
                  fillColor: color,
                  fillOpacity: 0.85,
                  color: "#ffffff",
                  weight: 2,
                }}
              >
                <Popup>
                  <div
                    style={{
                      fontFamily: "sans-serif",
                      padding: "4px 2px",
                      minWidth: 190,
                      color: "#0f172a",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        marginBottom: 6,
                        borderBottom: "1px solid #e2e8f0",
                        paddingBottom: 4,
                      }}
                    >
                      <span style={{ fontWeight: 700, fontSize: 12, color: "#0f172a" }}>
                        {item.alert_name || item.alert_type || "Alert"}
                      </span>
                      <span
                        style={{
                          fontSize: 9,
                          fontWeight: 700,
                          padding: "1px 6px",
                          borderRadius: 3,
                          textTransform: "uppercase",
                          background: color,
                          color: "#ffffff",
                        }}
                      >
                        {item.severity || "MEDIUM"}
                      </span>
                    </div>

                    <div style={{ fontSize: 11, display: "flex", flexDirection: "column", gap: 3, color: "#334155" }}>
                      <div>
                        <strong>Status:</strong> {item.status || "NEW"}
                      </div>

                      {item.alert_type && (
                        <div>
                          <strong>Type:</strong> {item.alert_type}
                        </div>
                      )}

                      {item.camera && item.camera !== "N/A" && (
                        <div>
                          <strong>Source / Device:</strong> {item.camera}
                        </div>
                      )}

                      {item.created_at && (
                        <div>
                          <strong>Time:</strong> {item.created_at}
                        </div>
                      )}

                      <div style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>
                        <strong>Coords:</strong> {item.latitude?.toFixed(5)}, {item.longitude?.toFixed(5)}
                      </div>
                    </div>
                  </div>
                </Popup>
              </CircleMarker>
            );
          })}
        </MapContainer>
      </div>
    </div>
  );
};

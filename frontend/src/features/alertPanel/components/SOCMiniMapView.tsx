import { useContext } from "react";
import { MapContainer, TileLayer, CircleMarker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { ThemeContext } from "../../../context/ThemeContext";
import { resolveCoordinates } from "../../../utils/resolveAlertCoordinates";

type AlertRecord = {
  id: string;
  type?: string;
  severity?: string;
  status?: string;
  location?: {
    lat: number | null;
    lon: number | null;
  };
  description?: string;
  created_at?: string;
  cameraId?: string;
  providerCameraId?: string;
};

type Props = {
  alerts: AlertRecord[];
};

function getSeverityColor(severity?: string) {
  switch ((severity || "").toUpperCase()) {
    case "CRITICAL":
      return "#ef4444";
    case "HIGH":
      return "#f97316";
    case "MEDIUM":
      return "#eab308";
    case "LOW":
      return "#22c55e";
    default:
      return "#3b82f6";
  }
}

export default function SOCMiniMapView({ alerts }: Props) {
  const theme = useContext(ThemeContext);

  const isDark =
    theme && typeof theme === "object" && "mode" in theme
      ? theme.mode !== "light"
      : true;

  const validAlerts = alerts
    .map((a) => {
      const resolved = resolveCoordinates({
        lat: a.location?.lat,
        lon: a.location?.lon,
        cameraId: a.cameraId,
        providerCameraId: a.providerCameraId,
      });
      return { ...a, resolvedLat: resolved.lat, resolvedLon: resolved.lon };
    })
    .filter((a) => a.resolvedLat != null && a.resolvedLon != null);

  const mapCenter: [number, number] =
    validAlerts.length > 0
      ? [validAlerts[0].resolvedLat!, validAlerts[0].resolvedLon!]
      : [18.5204, 73.8567];

  return (
    <div
      style={{
        height: "100%",
        width: "100%",
        borderRadius: 18,
        overflow: "hidden",
        border: isDark
          ? "1px solid rgba(0,229,255,.15)"
          : "1px solid rgba(15,23,42,.12)",
      }}
    >
      <MapContainer
        center={mapCenter}
        zoom={11}
        scrollWheelZoom={false}
        zoomControl={false}
        attributionControl={false}
        style={{
          height: "100%",
          width: "100%",
        }}
      >
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />

        {validAlerts.map((alert) => (
          <CircleMarker
            key={alert.id}
            center={[alert.resolvedLat!, alert.resolvedLon!]}
            radius={8}
            pathOptions={{
              color: getSeverityColor(alert.severity),
              fillColor: getSeverityColor(alert.severity),
              fillOpacity: 0.9,
              weight: 2,
            }}
          >
            <Popup>
              <div style={{ minWidth: 220 }}>
                <h4 style={{ margin: "0 0 8px" }}>
                  {alert.type || "Security Alert"}
                </h4>

                <p>
                  <strong>Severity:</strong> {alert.severity}
                </p>

                <p>
                  <strong>Status:</strong> {alert.status}
                </p>

                <p style={{ marginBottom: 0 }}>
                  {alert.description}
                </p>
              </div>
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
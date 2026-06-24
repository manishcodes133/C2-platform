import { useContext, useMemo } from "react";
import {
  MapContainer,
  TileLayer,
  CircleMarker,
  Popup,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { ThemeContext } from "../../../context/ThemeContext";

type AlertRecord = {
  id: string;
  type?: string;
  severity?: string;
  status?: string;
//   latitude?: number;
//   longitude?: number;
//   location?: string;
 location?: {
    lat: number;
    lon: number;
  };
  description?: string;
  created_at?: string;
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

export default function SOCMapView({
  alerts = [],
}: Props) {
  const theme = useContext(ThemeContext);

  const isDark =
    theme &&
    typeof theme === "object" &&
    "mode" in theme
      ? theme.mode !== "light"
      : true;

  const validAlerts = alerts.filter(
  (a) =>
    a.location &&
    typeof a.location.lat === "number" &&
    typeof a.location.lon === "number"
);

 const mapCenter: [number, number] =
  validAlerts.length > 0
    ? [
        validAlerts[0].location!.lat,
        validAlerts[0].location!.lon,
      ]
    : [18.5204, 73.8567];

function InfoRow({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        padding: "10px 12px",
        borderRadius: 10,
        background: "rgba(255,255,255,0.03)",
        border: "1px solid rgba(255,255,255,0.06)",
      }}
    >
      <span
        style={{
          color: "#94A3B8",
          fontSize: 13,
        }}
      >
        {label}
      </span>

      <span
        style={{
          color: "#F8FAFC",
          fontWeight: 600,
          fontSize: 13,
        }}
      >
        {value}
      </span>
    </div>
  );
}

  return (
    <div
      style={{
        height: "100%",
        width: "100%",
        position: "relative",
        padding: 16,
      }}
    >
      {/* MAP */}

      <div
        style={{
          height: "100%",
          width: "100%",
          borderRadius: 18,
          overflow: "hidden",
          border: isDark
            ? "1px solid rgba(0,229,255,0.15)"
            : "1px solid rgba(15,23,42,0.12)",
        }}
      >
        <MapContainer
          center={mapCenter}
          zoom={11}
          style={{
            height: "100%",
            width: "100%",
          }}
        >
          <TileLayer
            attribution="OpenStreetMap"
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          {validAlerts.map((alert) => (
            <CircleMarker
              key={alert.id}
              center={[
                alert.location!.lat,
  alert.location!.lon,
              ]}
              radius={10}
              pathOptions={{
                color: getSeverityColor(
                  alert.severity
                ),
                fillColor: getSeverityColor(
                  alert.severity
                ),
                fillOpacity: 0.9,
                weight: 2,
              }}
            >
           <Popup maxWidth={360}>
  <div
    style={{
      width: 320,
      color: "#F8FAFC",
      fontFamily: "Inter, sans-serif",
    }}
  >
    {/* Header */}
    <div
      style={{
        padding: "16px",
        borderRadius: "16px 16px 0 0",
        background:
          "linear-gradient(135deg, rgba(15,23,42,0.95), rgba(30,41,59,0.95))",
        borderBottom: "1px solid rgba(255,255,255,0.08)",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 10,
        }}
      >
        <h3
          style={{
            margin: 0,
            fontSize: 18,
            fontWeight: 700,
            color: "#fff",
          }}
        >
           Security Alert
        </h3>

        <span
          style={{
            padding: "5px 12px",
            borderRadius: 999,
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: 0.5,
            background:
              alert.severity === "CRITICAL"
                ? "rgba(239,68,68,0.18)"
                : alert.severity === "HIGH"
                ? "rgba(249,115,22,0.18)"
                : alert.severity === "MEDIUM"
                ? "rgba(234,179,8,0.18)"
                : "rgba(34,197,94,0.18)",
            color:
              alert.severity === "CRITICAL"
                ? "#EF4444"
                : alert.severity === "HIGH"
                ? "#F97316"
                : alert.severity === "MEDIUM"
                ? "#EAB308"
                : "#22C55E",
            border: "1px solid rgba(255,255,255,0.08)",
          }}
        >
          {alert.severity}
        </span>
      </div>

      <div
        style={{
          color: "#CBD5E1",
          fontSize: 14,
          fontWeight: 500,
        }}
      >
        {alert.type || "Unknown Alert Type"}
      </div>
    </div>

    {/* Body */}
    <div
      style={{
        padding: 16,
        background: "rgba(15,23,42,0.95)",
        borderRadius: "0 0 16px 16px",
      }}
    >
      {/* Status */}
      <div
        style={{
          marginBottom: 16,
          padding: 12,
          borderRadius: 12,
          background: "rgba(255,255,255,0.03)",
          border: "1px solid rgba(255,255,255,0.06)",
        }}
      >
        <div
          style={{
            fontSize: 11,
            color: "#94A3B8",
            textTransform: "uppercase",
            letterSpacing: 1,
            marginBottom: 4,
          }}
        >
          Current Status
        </div>

        <div
          style={{
            color: "#00E5FF",
            fontWeight: 600,
            fontSize: 15,
          }}
        >
          {alert.status || "N/A"}
        </div>
      </div>

      {/* Details Grid */}
      <div
        style={{
          display: "grid",
          gap: 12,
          marginBottom: 16,
        }}
      >
        <InfoRow
          label="Latitude"
          value={alert.location?.lat?.toFixed(5)}
        />

        <InfoRow
          label="Longitude"
          value={alert.location?.lon?.toFixed(5)}
        />

        <InfoRow
          label="Created"
          value={alert.created_at || "--"}
        />
      </div>

      {/* Description */}
      <div
        style={{
          padding: 12,
          borderRadius: 12,
          background: "rgba(255,255,255,0.03)",
          border: "1px solid rgba(255,255,255,0.06)",
        }}
      >
        <div
          style={{
            fontSize: 11,
            color: "#94A3B8",
            textTransform: "uppercase",
            letterSpacing: 1,
            marginBottom: 8,
          }}
        >
          Description
        </div>

        <div
          style={{
            color: "#E2E8F0",
            lineHeight: 1.7,
            fontSize: 13,
          }}
        >
          {alert.description || "No description available"}
        </div>
      </div>
    </div>
  </div>
</Popup>
            </CircleMarker>
          ))}
        </MapContainer>
      </div>

      {/* ALERT LEGEND */}

      <div
        style={{
          position: "absolute",
          bottom: 30,
          left: 30,
          padding: 14,
          borderRadius: 14,
          background: isDark
            ? "rgba(7,11,20,0.88)"
            : "rgba(255,255,255,0.95)",
          backdropFilter: "blur(14px)",
          border: isDark
            ? "1px solid rgba(0,229,255,0.15)"
            : "1px solid rgba(15,23,42,0.12)",
          minWidth: 180,
          zIndex: 999,
        }}
      >
        <div
          style={{
            fontWeight: 700,
            marginBottom: 10,
          }}
        >
          Alert Severity
        </div>

        {[
          ["Critical", "#ef4444"],
          ["High", "#f97316"],
          ["Medium", "#eab308"],
          ["Low", "#22c55e"],
        ].map(([label, color]) => (
          <div
            key={label}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              marginBottom: 8,
            }}
          >
            <div
              style={{
                width: 12,
                height: 12,
                borderRadius: "50%",
                background: color,
              }}
            />

            {label}
          </div>
        ))}
      </div>

      {/* LIVE ALERT FEED */}

      <div
        style={{
          position: "absolute",
          top: 30,
          right: 30,
          width: 320,
          maxHeight: 420,
          overflowY: "auto",
          zIndex: 999,
          padding: 14,
          borderRadius: 14,
          backdropFilter: "blur(14px)",
          background: isDark
            ? "rgba(7,11,20,0.88)"
            : "rgba(255,255,255,0.95)",
          border: isDark
            ? "1px solid rgba(0,229,255,0.15)"
            : "1px solid rgba(15,23,42,0.12)",
        }}
      >
        <div
          style={{
            fontWeight: 700,
            marginBottom: 12,
          }}
        >
          Live Alerts ({alerts.length})
        </div>

        {alerts.slice(0, 10).map((alert) => (
          <div
            key={alert.id}
            style={{
              padding: 10,
              marginBottom: 8,
              borderRadius: 10,
              background: isDark
                ? "rgba(255,255,255,0.04)"
                : "#f8fafc",
              border: `1px solid ${getSeverityColor(
                alert.severity
              )}`,
            }}
          >
            <div
              style={{
                fontWeight: 600,
              }}
            >
              {alert.type}
            </div>

            <div
              style={{
                fontSize: 12,
                opacity: 0.7,
                marginTop: 4,
              }}
            >
               {alert.location?.lat}, {alert.location?.lon}
            </div>

            <div
              style={{
                marginTop: 6,
                fontSize: 11,
              }}
            >
              {alert.severity}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
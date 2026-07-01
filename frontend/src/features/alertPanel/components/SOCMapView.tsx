import { useContext, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, CircleMarker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { ThemeContext } from "../../../context/ThemeContext";
import { Layers } from "lucide-react";
import { useMapEvents } from "react-leaflet";
import L from "leaflet";
import { ZoomIn, ZoomOut } from "lucide-react";
import { BASE_MAP_OPTIONS } from "../../../components/mapViewConfig";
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

// const BASE_MAP_OPTIONS = [
//   {
//     id: "osm",
//     label: "OpenStreetMap",
//     url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
//     attribution: "OpenStreetMap",
//   },
//   {
//     id: "satellite",
//     label: "Satellite",
//     url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
//     attribution: "Esri",
//   },
//   {
//     id: "terrain",
//     label: "Terrain",
//     url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
//     attribution: "OpenTopoMap",
//   },
//   {
//     id: "dark",
//     label: "Dark",
//     url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
//     attribution: "CartoDB",
//   },
// ];

function MouseTracker({
  setMousePosition,
}: {
  setMousePosition: React.Dispatch<
    React.SetStateAction<[number, number] | null>
  >;
}) {
  useMapEvents({
    mousemove(e) {
      setMousePosition([e.latlng.lat, e.latlng.lng]);
    },
  });

  return null;
}

export default function SOCMapView({ alerts = [] }: Props) {
  const theme = useContext(ThemeContext);
  const [showBaseMapSelector, setShowBaseMapSelector] = useState(false);
  const [baseMapId, setBaseMapId] = useState("osm");
  const [mousePosition, setMousePosition] = useState<[number, number] | null>(
    null,
  );
  const isDark =
    theme && typeof theme === "object" && "mode" in theme
      ? theme.mode !== "light"
      : true;

  const mapRef = useRef<L.Map | null>(null);

  const validAlerts = alerts.filter(
    (a) =>
      a.location &&
      typeof a.location.lat === "number" &&
      typeof a.location.lon === "number",
  );

  const mapCenter: [number, number] =
    validAlerts.length > 0
      ? [validAlerts[0].location!.lat, validAlerts[0].location!.lon]
      : [18.5204, 73.8567];

  const handleBaseMapSelectionChange = (id: string) => {
    setBaseMapId(id);
  };

  const selectedBaseMap =
    BASE_MAP_OPTIONS.find((b) => b.id === baseMapId) || BASE_MAP_OPTIONS[0];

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
        padding: 20,
      }}
    >
      {/* MAP */}

      <div
        style={{
          height: "100%",
          width: "100%",
          borderRadius: 22,
          overflow: "hidden",
          position: "relative",
          border: isDark
            ? "1px solid rgba(0,229,255,0.15)"
            : "1px solid rgba(15,23,42,0.12)",
          boxShadow: isDark
            ? "0 12px 35px rgba(0,0,0,0.45)"
            : "0 10px 25px rgba(15,23,42,0.08)",
        }}
      >
        {/* Floating Controls
        <div
          style={{
            position: "absolute",
            top: 100,
            left: 16,
            zIndex: 1100,
            display: "flex",
            flexDirection: "column",
            gap: 10,
            alignItems: "flex-start",
          }}
        >
          <button
            onClick={() => setShowBaseMapSelector(!showBaseMapSelector)}
            title="Map Layers"
            style={{
              width: 50,
              height: 50,
              borderRadius: 14,
              border: `1px solid ${
                showBaseMapSelector ? "#38bdf8" : "rgba(255,255,255,0.08)"
              }`,
              background: showBaseMapSelector
                ? "#0284c7"
                : "rgba(15,23,42,0.92)",
              color: "#fff",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              backdropFilter: "blur(16px)",
              transition: "all .25s ease",
              boxShadow: "0 12px 30px rgba(0,0,0,.35)",
            }}
          >
            <Layers size={22} />
          </button>

          {showBaseMapSelector && (
            <div
              style={{
                minWidth: 185,
                padding: 12,
                borderRadius: 14,
                background: "rgba(15,23,42,.96)",
                backdropFilter: "blur(18px)",
                border: "1px solid rgba(56,189,248,.4)",
                boxShadow: "0 18px 35px rgba(0,0,0,.4)",
              }}
            >
              <div
                style={{
                  color: "#CBD5E1",
                  fontSize: 12,
                  fontWeight: 600,
                  marginBottom: 8,
                  letterSpacing: ".5px",
                }}
              >
                Base Map
              </div>

              <select
                value={baseMapId}
                onChange={(e) => {
                  handleBaseMapSelectionChange(e.target.value);
                  setShowBaseMapSelector(false);
                }}
                style={{
                  width: "100%",
                  height: 38,
                  borderRadius: 10,
                  border: "1px solid #334155",
                  background: "#0F172A",
                  color: "#fff",
                  padding: "0 12px",
                  outline: "none",
                  fontSize: 13,
                  cursor: "pointer",
                }}
              >
                {BASE_MAP_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div> */}

        <div
          style={{
            position: "absolute",
            top: 16,
            left: 16,
            zIndex: 1200,
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "10px 14px",
            borderRadius: 14,
            background: "rgba(15,23,42,.9)",
            backdropFilter: "blur(12px)",
            border: "1px solid rgba(56,189,248,.3)",
            boxShadow: "0 10px 24px rgba(0,0,0,.35)",
          }}
        >
          {/* Base Map Dropdown */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              paddingRight: 10,
              borderRight: "1px solid rgba(255,255,255,0.12)",
            }}
          >
            <Layers size={18} color="#38bdf8" />

            <select
              value={baseMapId}
              onChange={(e) => setBaseMapId(e.target.value)}
              style={{
                height: 36,
                minWidth: 180,
                borderRadius: 8,
                border: "1px solid rgba(255,255,255,0.15)",
                background: "#0f172a",
                color: "#f8fafc",
                padding: "0 10px",
                outline: "none",
                cursor: "pointer",
                fontSize: 13,
              }}
            >
              {BASE_MAP_OPTIONS.map((layer) => (
                <option key={layer.id} value={layer.id}>
                  {layer.label}
                </option>
              ))}
            </select>
          </div>

          {/* Zoom Buttons */}
          {[
            {
              icon: ZoomIn,
              title: "Zoom In",
              onClick: () => mapRef.current?.zoomIn(),
            },
            {
              icon: ZoomOut,
              title: "Zoom Out",
              onClick: () => mapRef.current?.zoomOut(),
            },
          ].map((btn, idx) => (
            <button
              key={idx}
              title={btn.title}
              onClick={btn.onClick}
              style={{
                width: 40,
                height: 40,
                borderRadius: 8,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "rgba(255,255,255,0.05)",
                border: "1px solid rgba(255,255,255,0.1)",
                color: "#f8fafc",
                transition: "all .2s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "#0284c7";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "rgba(255,255,255,0.05)";
              }}
            >
              <btn.icon size={18} strokeWidth={2.2} />
            </button>
          ))}
        </div>

        <MapContainer
          center={mapCenter}
          zoom={11}
          zoomControl={false}
          ref={mapRef}
          style={{
            height: "100%",
            width: "100%",
            borderRadius: 22,
          }}
        >
          <TileLayer
            // attribution={selectedBaseMap.attribution}
            // url={selectedBaseMap.url}
            key={baseMapId}
            url={
              isDark && selectedBaseMap.darkUrl
                ? selectedBaseMap.darkUrl
                : selectedBaseMap.url
            }
            attribution={selectedBaseMap.attribution}
            subdomains={selectedBaseMap.subdomains}
            maxZoom={selectedBaseMap.maxZoom}
          />
          
          <MouseTracker setMousePosition={setMousePosition} />

          {validAlerts.map((alert) => (
            <CircleMarker
              key={alert.id}
              center={[alert.location!.lat, alert.location!.lon]}
              radius={10}
              pathOptions={{
                color: getSeverityColor(alert.severity),
                fillColor: getSeverityColor(alert.severity),
                fillOpacity: 0.9,
                weight: 2,
              }}
            >
              {" "}
              <Popup maxWidth={360}>
                {" "}
                <div
                  style={{
                    width: 320,
                    color: "#F8FAFC",
                    fontFamily: "Inter, sans-serif",
                  }}
                >
                  {" "}
                  {/* Header */}{" "}
                  <div
                    style={{
                      padding: "16px",
                      borderRadius: "16px 16px 0 0",
                      background:
                        "linear-gradient(135deg, rgba(15,23,42,0.95), rgba(30,41,59,0.95))",
                      borderBottom: "1px solid rgba(255,255,255,0.08)",
                    }}
                  >
                    {" "}
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: 10,
                      }}
                    >
                      {" "}
                      <h3
                        style={{
                          margin: 0,
                          fontSize: 18,
                          fontWeight: 700,
                          color: "#fff",
                        }}
                      >
                        {" "}
                        Security Alert{" "}
                      </h3>{" "}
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
                        {" "}
                        {alert.severity}{" "}
                      </span>{" "}
                    </div>{" "}
                    <div
                      style={{
                        color: "#CBD5E1",
                        fontSize: 14,
                        fontWeight: 500,
                      }}
                    >
                      {" "}
                      {alert.type || "Unknown Alert Type"}{" "}
                    </div>{" "}
                  </div>{" "}
                  {/* Body */}{" "}
                  <div
                    style={{
                      padding: 16,
                      background: "rgba(15,23,42,0.95)",
                      borderRadius: "0 0 16px 16px",
                    }}
                  >
                    {" "}
                    {/* Status */}{" "}
                    <div
                      style={{
                        marginBottom: 16,
                        padding: 12,
                        borderRadius: 12,
                        background: "rgba(255,255,255,0.03)",
                        border: "1px solid rgba(255,255,255,0.06)",
                      }}
                    >
                      {" "}
                      <div
                        style={{
                          fontSize: 11,
                          color: "#94A3B8",
                          textTransform: "uppercase",
                          letterSpacing: 1,
                          marginBottom: 4,
                        }}
                      >
                        {" "}
                        Current Status{" "}
                      </div>{" "}
                      <div
                        style={{
                          color: "#00E5FF",
                          fontWeight: 600,
                          fontSize: 15,
                        }}
                      >
                        {" "}
                        {alert.status || "N/A"}{" "}
                      </div>{" "}
                    </div>{" "}
                    {/* Details Grid */}{" "}
                    <div style={{ display: "grid", gap: 12, marginBottom: 16 }}>
                      {" "}
                      <InfoRow
                        label="Latitude"
                        value={alert.location?.lat?.toFixed(5)}
                      />{" "}
                      <InfoRow
                        label="Longitude"
                        value={alert.location?.lon?.toFixed(5)}
                      />{" "}
                      <InfoRow
                        label="Created"
                        value={alert.created_at || "--"}
                      />{" "}
                    </div>{" "}
                    {/* Description */}{" "}
                    <div
                      style={{
                        padding: 12,
                        borderRadius: 12,
                        background: "rgba(255,255,255,0.03)",
                        border: "1px solid rgba(255,255,255,0.06)",
                      }}
                    >
                      {" "}
                      <div
                        style={{
                          fontSize: 11,
                          color: "#94A3B8",
                          textTransform: "uppercase",
                          letterSpacing: 1,
                          marginBottom: 8,
                        }}
                      >
                        {" "}
                        Description{" "}
                      </div>{" "}
                      <div
                        style={{
                          color: "#E2E8F0",
                          lineHeight: 1.7,
                          fontSize: 13,
                        }}
                      >
                        {" "}
                        {alert.description || "No description available"}{" "}
                      </div>{" "}
                    </div>{" "}
                  </div>{" "}
                </div>{" "}
              </Popup>{" "}
            </CircleMarker>
          ))}
        </MapContainer>
      </div>

      {/* =======================
    LIVE COORDINATES
======================= */}
      <div
        style={{
          position: "absolute",
          left: 92,
          bottom: 20,
          zIndex: 1000,
          display: "flex",
          gap: "10px",
          alignItems: "flex-end",
        }}
      >
        {/* Glass Coordinates */}
        {mousePosition && (
          <div
            style={{
              background: "rgba(15, 23, 42, 0.8)",
              backdropFilter: "blur(8px)",
              border: "1px solid rgba(56, 189, 248, 0.4)",
              padding: "6px 12px",
              borderRadius: "8px",
              color: "#38bdf8",
              fontSize: "11px",
              fontFamily: "monospace",
              letterSpacing: "0.5px",
            }}
          >
            LAT: {mousePosition[0].toFixed(6)} | LON:{" "}
            {mousePosition[1].toFixed(6)}
          </div>
        )}
      </div>

      {/* =======================
      TACTICAL COMPASS
======================= */}
      <div
        style={{
          position: "absolute",
          right: "clamp(10px, 1.8vw, 24px)",
          bottom: "clamp(15px, 3vh, 35px)",
          zIndex: 1000,
        }}
      >
        <div
          style={{
            width: "clamp(48px, 5.5vw, 64px)",
            height: "clamp(48px, 5.5vw, 64px)",
            borderRadius: "50%",
            background: "rgba(15, 23, 42, 0.8)",
            border: "2px solid #38bdf8",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 0 15px rgba(56, 189, 248, 0.2)",
          }}
        >
          <svg width="72%" height="72%" viewBox="0 0 64 64">
            <circle
              cx="32"
              cy="32"
              r="28"
              fill="none"
              stroke="rgba(56, 189, 248, 0.2)"
              strokeWidth="1"
            />
            <path d="M32 10 L36 32 L32 35 L28 32 Z" fill="#ef4444" />
            <path d="M32 54 L28 32 L32 29 L36 32 Z" fill="#94a3b8" />
            <text
              x="32"
              y="16"
              textAnchor="middle"
              fontSize="9"
              fill="#ef4444"
              fontWeight="bold"
            >
              N
            </text>
          </svg>
        </div>
      </div>
      {/* ALERT LEGEND */}
     {/* ALERT SEVERITY BAR */}
<div
  style={{
   position: "absolute",
top: 24,
right: 24,

width: 360,
height: 72,

display: "flex",
alignItems: "center",
justifyContent: "space-between",

padding:"12px 18px",

zIndex: 1001,

    borderRadius: 16,

    backdropFilter: "blur(16px)",
    background: isDark
      ? "rgba(7,11,20,.92)"
      : "rgba(255,255,255,.96)",

    border: isDark
      ? "1px solid rgba(0,229,255,.15)"
      : "1px solid rgba(15,23,42,.10)",

    boxShadow: "0 16px 35px rgba(0,0,0,.25)",
  }}
>
  <span
    style={{
      fontWeight: 700,
      fontSize: 14,
      color: isDark ? "#F8FAFC" : "#0F172A",
      marginRight: 6,
      whiteSpace: "nowrap",
    }}
  >
    Alert Severity
  </span>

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
        gap: 8,

        padding: "6px 12px",

        borderRadius: 999,

        background: isDark
          ? "rgba(255,255,255,.05)"
          : "#F8FAFC",

        border: "1px solid rgba(255,255,255,.08)",
      }}
    >
      <div
        style={{
          width: 10,
          height: 10,
          borderRadius: "50%",
          background: color,
          boxShadow: `0 0 10px ${color}`,
        }}
      />

      <span
        style={{
          fontSize: 12,
          fontWeight: 600,
          color: isDark ? "#E2E8F0" : "#1E293B",
        }}
      >
        {label}
      </span>
    </div>
  ))}
</div>

      {/* LIVE ALERT FEED */}
     {/* LIVE ALERT FEED */}
<div
 style={{
  position: "absolute",
  top: 108,
  right: 24,

  width: 360,
height: "calc(100% - 220px)",
maxHeight: 480,        // Reduced height
  minHeight: 380,

  display: "flex",
  flexDirection: "column",
  overflow: "hidden",

  zIndex: 999,
  borderRadius: 18,
  backdropFilter: "blur(16px)",
  background: isDark
    ? "rgba(7,11,20,.90)"
    : "rgba(255,255,255,.96)",

  border: isDark
    ? "1px solid rgba(0,229,255,.15)"
    : "1px solid rgba(15,23,42,.10)",

  boxShadow: "0 18px 35px rgba(0,0,0,.25)",
}}
>
  {/* Header */}
  <div
    style={{
      padding: "16px 18px",
      borderBottom: "1px solid rgba(255,255,255,.08)",
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      flexShrink: 0,
    }}
  >
    <span
      style={{
        fontWeight: 700,
        fontSize: 15,
      }}
    >
      Live Alerts
    </span>

    <span
      style={{
        padding: "4px 10px",
        borderRadius: 999,
        background: "#0ea5e9",
        color: "#fff",
        fontSize: 12,
        fontWeight: 700,
      }}
    >
      {alerts.length}
    </span>
  </div>

  {/* Scroll Area */}
  <div
     style={{
    flex: 1,
    overflowY: "auto",
    overflowX: "hidden",

    padding: "14px 16px",
    display: "flex",
    flexDirection: "column",
    gap: 10,

    scrollbarWidth: "thin",
    scrollbarColor: "#38bdf8 transparent",
  }}
  
  >
    {alerts.map((alert) => (
      <div
        key={alert.id}
        style={{
          borderLeft: `4px solid ${getSeverityColor(alert.severity)}`,
          borderRadius: 12,
          padding: 14,
          background: isDark
            ? "rgba(255,255,255,.04)"
            : "#f8fafc",
          transition: ".2s",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 8,
          }}
        >
          <div
            style={{
              fontWeight: 700,
              fontSize: 14,
            }}
          >
            {alert.type || "Unknown Alert"}
          </div>

          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: getSeverityColor(alert.severity),
            }}
          >
            {alert.severity}
          </span>
        </div>

        <div
          style={{
            fontSize: 12,
            color: "#94A3B8",
            marginBottom: 6,
          }}
        >
          📍 {alert.location?.lat?.toFixed(5)},{" "}
          {alert.location?.lon?.toFixed(5)}
        </div>

        <div
          style={{
            fontSize: 12,
            color: "#CBD5E1",
          }}
        >
          {alert.status}
        </div>
      </div>
    ))}
  </div>
</div>
    </div>
  );
}

import { useContext, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, CircleMarker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { ThemeContext } from "../../../context/ThemeContext";
import { Layers, ChevronLeft } from "lucide-react";
import { useMapEvents } from "react-leaflet";
import L from "leaflet";
import { ZoomIn, ZoomOut } from "lucide-react";
import { BASE_MAP_OPTIONS } from "../../../components/mapViewConfig";
import MapFilterSidebar from "../components/MapFilterSidebar";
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
  timestamp?: string;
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

  const [searchText, setSearchText] = useState("");

  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);

  const [trackOnlyActive, setTrackOnlyActive] = useState(false);

  const [trackAcknowledged, setTrackAcknowledged] = useState(false);

  const [trackResolved, setTrackResolved] = useState(false);

  const [radius, setRadius] = useState(250);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isRightSidebarVisible, setIsRightSidebarVisible] = useState(false);

  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(null);
  const markerRefs = useRef<{ [key: string]: L.CircleMarker }>({});

  const handleAlertSelect = (alert: any, source: "list" | "map") => {
    console.log("Live Alert clicked:", alert.id, "Source:", source);
    setSelectedAlertId(alert.id);

    // filteredAlerts doesn't have resolvedLat/resolvedLon, so we find the resolved version:
    const validAlert = validAlerts.find((a) => a.id === alert.id);
    const targetLat = alert.resolvedLat ?? validAlert?.resolvedLat;
    const targetLon = alert.resolvedLon ?? validAlert?.resolvedLon;

    if (targetLat != null && targetLon != null) {
      console.log("Flying to:", targetLat, targetLon);
      if (mapRef.current) {
        mapRef.current.flyTo([targetLat, targetLon], 12, {
          animate: true,
          duration: 1.2,
        });
      } else {
        console.warn("mapRef.current is null!");
      }

      if (source === "list") {
        setTimeout(() => {
          const marker = markerRefs.current[alert.id];
          if (marker) {
            marker.openPopup();
          } else {
            console.warn("Could not find marker ref for popup:", alert.id);
          }
        }, 1200);
      }
    } else {
      console.warn("Alert has no valid coordinates:", alert.id);
    }
  };

  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [onlyLocatedAlerts, setOnlyLocatedAlerts] = useState(false);
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [onlyLocatedAlerts, setOnlyLocatedAlerts] = useState(false);

  // const validAlerts = alerts.filter(
  //   (a) =>
  //     a.location &&
  //     typeof a.location.lat === "number" &&
  //     typeof a.location.lon === "number",
  // );

  const types = [
    "JAMMER",
    "RADAR",
    "HF",
    "VHF",
    "VEHICLE",
    "INCIDENT",
    "THREAT",
  ];

  const filteredAlerts = alerts.filter((alert) => {
    // Search
    if (
      searchText &&
      !(
        alert.type?.toLowerCase().includes(searchText.toLowerCase()) ||
        alert.status?.toLowerCase().includes(searchText.toLowerCase()) ||
        alert.description?.toLowerCase().includes(searchText.toLowerCase())
      )
    ) {
      return false;
    }

    // Type
    if (selectedTypes.length > 0 && !selectedTypes.includes(alert.type || "")) {
      return false;
    }

    const status = (alert.status || "").toLowerCase();

    // Active
    if (trackOnlyActive && status !== "active") {
      return false;
    }

    // Acknowledged
    if (trackAcknowledged && status !== "acknowledged") {
      return false;
    }

    // Resolved
    if (trackResolved && status !== "resolved") {
      return false;
    }

    return true;
  });

  // const [filteredAlerts, setFilteredAlerts] = useState<AlertRecord[]>(alerts);

  const validAlerts = filteredAlerts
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

  //   return (
  //     <div
  //       style={{
  //         height: "100%",
  //         width: "100%",
  //         position: "relative",
  //         padding: 20,
  //       }}
  //     >
  //       {/* MAP */}

  //       <div
  //         style={{
  //           height: "100%",
  //           width: "100%",
  //           borderRadius: 22,
  //           overflow: "hidden",
  //           position: "relative",
  //           border: isDark
  //             ? "1px solid rgba(0,229,255,0.15)"
  //             : "1px solid rgba(15,23,42,0.12)",
  //           boxShadow: isDark
  //             ? "0 12px 35px rgba(0,0,0,0.45)"
  //             : "0 10px 25px rgba(15,23,42,0.08)",
  //         }}
  //       >

  //         <div
  //           style={{
  //             position: "absolute",
  //             top: 16,
  //             left: 16,
  //             zIndex: 1200,
  //             display: "flex",
  //             alignItems: "center",
  //             gap: 10,
  //             padding: "10px 14px",
  //             borderRadius: 14,
  //             background: "rgba(15,23,42,.9)",
  //             backdropFilter: "blur(12px)",
  //             border: "1px solid rgba(56,189,248,.3)",
  //             boxShadow: "0 10px 24px rgba(0,0,0,.35)",
  //           }}
  //         >
  //           {/* Base Map Dropdown */}
  //           <div
  //             style={{
  //               display: "flex",
  //               alignItems: "center",
  //               gap: 8,
  //               paddingRight: 10,
  //               borderRight: "1px solid rgba(255,255,255,0.12)",
  //             }}
  //           >
  //             <Layers size={18} color="#38bdf8" />

  //             <select
  //               value={baseMapId}
  //               onChange={(e) => setBaseMapId(e.target.value)}
  //               style={{
  //                 height: 36,
  //                 minWidth: 180,
  //                 borderRadius: 8,
  //                 border: "1px solid rgba(255,255,255,0.15)",
  //                 background: "#0f172a",
  //                 color: "#f8fafc",
  //                 padding: "0 10px",
  //                 outline: "none",
  //                 cursor: "pointer",
  //                 fontSize: 13,
  //               }}
  //             >
  //               {BASE_MAP_OPTIONS.map((layer) => (
  //                 <option key={layer.id} value={layer.id}>
  //                   {layer.label}
  //                 </option>
  //               ))}
  //             </select>
  //           </div>

  //           {/* Zoom Buttons */}
  //           {[
  //             {
  //               icon: ZoomIn,
  //               title: "Zoom In",
  //               onClick: () => mapRef.current?.zoomIn(),
  //             },
  //             {
  //               icon: ZoomOut,
  //               title: "Zoom Out",
  //               onClick: () => mapRef.current?.zoomOut(),
  //             },
  //           ].map((btn, idx) => (
  //             <button
  //               key={idx}
  //               title={btn.title}
  //               onClick={btn.onClick}
  //               style={{
  //                 width: 40,
  //                 height: 40,
  //                 borderRadius: 8,
  //                 cursor: "pointer",
  //                 display: "flex",
  //                 alignItems: "center",
  //                 justifyContent: "center",
  //                 background: "rgba(255,255,255,0.05)",
  //                 border: "1px solid rgba(255,255,255,0.1)",
  //                 color: "#f8fafc",
  //                 transition: "all .2s ease",
  //               }}
  //               onMouseEnter={(e) => {
  //                 e.currentTarget.style.background = "#0284c7";
  //               }}
  //               onMouseLeave={(e) => {
  //                 e.currentTarget.style.background = "rgba(255,255,255,0.05)";
  //               }}
  //             >
  //               <btn.icon size={18} strokeWidth={2.2} />
  //             </button>
  //           ))}
  //         </div>

  //    <MapFilterSidebar
  //   isDark={isDark}
  //   sidebarOpen={sidebarOpen}
  //   setSidebarOpen={setSidebarOpen}
  //   searchText={searchText}
  //   setSearchText={setSearchText}
  //   selectedTypes={selectedTypes}
  //   setSelectedTypes={setSelectedTypes}
  //   trackOnlyActive={trackOnlyActive}
  //   setTrackOnlyActive={setTrackOnlyActive}
  //   trackAcknowledged={trackAcknowledged}
  //   setTrackAcknowledged={setTrackAcknowledged}
  //   trackResolved={trackResolved}
  //   setTrackResolved={setTrackResolved}
  //   radius={radius}
  //   setRadius={setRadius}
  //   types={types}
  // />

  //         <MapContainer
  //           center={mapCenter}
  //           zoom={11}
  //           zoomControl={false}
  //           ref={mapRef}
  //           style={{
  //             height: "100%",
  //             width: "100%",
  //             borderRadius: 22,
  //           }}
  //         >
  //           <TileLayer
  //             // attribution={selectedBaseMap.attribution}
  //             // url={selectedBaseMap.url}
  //             key={baseMapId}
  //             url={
  //               isDark && selectedBaseMap.darkUrl
  //                 ? selectedBaseMap.darkUrl
  //                 : selectedBaseMap.url
  //             }
  //             attribution={selectedBaseMap.attribution}
  //             subdomains={selectedBaseMap.subdomains}
  //             maxZoom={selectedBaseMap.maxZoom}
  //           />

  //           <MouseTracker setMousePosition={setMousePosition} />

  //           {validAlerts.map((alert) => (
  //             <CircleMarker
  //               key={alert.id}
  //               center={[alert.location!.lat, alert.location!.lon]}
  //               radius={10}
  //               pathOptions={{
  //                 color: getSeverityColor(alert.severity),
  //                 fillColor: getSeverityColor(alert.severity),
  //                 fillOpacity: 0.9,
  //                 weight: 2,
  //               }}
  //             >
  //               {" "}
  //               <Popup maxWidth={360}>
  //                 {" "}
  //                 <div
  //                   style={{
  //                     width: 320,
  //                     color: "#F8FAFC",
  //                     fontFamily: "Inter, sans-serif",
  //                   }}
  //                 >
  //                   {" "}
  //                   {/* Header */}{" "}
  //                   <div
  //                     style={{
  //                       padding: "16px",
  //                       borderRadius: "16px 16px 0 0",
  //                       background:
  //                         "linear-gradient(135deg, rgba(15,23,42,0.95), rgba(30,41,59,0.95))",
  //                       borderBottom: "1px solid rgba(255,255,255,0.08)",
  //                     }}
  //                   >
  //                     {" "}
  //                     <div
  //                       style={{
  //                         display: "flex",
  //                         justifyContent: "space-between",
  //                         alignItems: "center",
  //                         marginBottom: 10,
  //                       }}
  //                     >
  //                       {" "}
  //                       <h3
  //                         style={{
  //                           margin: 0,
  //                           fontSize: 18,
  //                           fontWeight: 700,
  //                           color: "#fff",
  //                         }}
  //                       >
  //                         {" "}
  //                         Security Alert{" "}
  //                       </h3>{" "}
  //                       <span
  //                         style={{
  //                           padding: "5px 12px",
  //                           borderRadius: 999,
  //                           fontSize: 11,
  //                           fontWeight: 700,
  //                           letterSpacing: 0.5,
  //                           background:
  //                             alert.severity === "CRITICAL"
  //                               ? "rgba(239,68,68,0.18)"
  //                               : alert.severity === "HIGH"
  //                                 ? "rgba(249,115,22,0.18)"
  //                                 : alert.severity === "MEDIUM"
  //                                   ? "rgba(234,179,8,0.18)"
  //                                   : "rgba(34,197,94,0.18)",
  //                           color:
  //                             alert.severity === "CRITICAL"
  //                               ? "#EF4444"
  //                               : alert.severity === "HIGH"
  //                                 ? "#F97316"
  //                                 : alert.severity === "MEDIUM"
  //                                   ? "#EAB308"
  //                                   : "#22C55E",
  //                           border: "1px solid rgba(255,255,255,0.08)",
  //                         }}
  //                       >
  //                         {" "}
  //                         {alert.severity}{" "}
  //                       </span>{" "}
  //                     </div>{" "}
  //                     <div
  //                       style={{
  //                         color: "#CBD5E1",
  //                         fontSize: 14,
  //                         fontWeight: 500,
  //                       }}
  //                     >
  //                       {" "}
  //                       {alert.type || "Unknown Alert Type"}{" "}
  //                     </div>{" "}
  //                   </div>{" "}
  //                   {/* Body */}{" "}
  //                   <div
  //                     style={{
  //                       padding: 16,
  //                       background: "rgba(15,23,42,0.95)",
  //                       borderRadius: "0 0 16px 16px",
  //                     }}
  //                   >
  //                     {" "}
  //                     {/* Status */}{" "}
  //                     <div
  //                       style={{
  //                         marginBottom: 16,
  //                         padding: 12,
  //                         borderRadius: 12,
  //                         background: "rgba(255,255,255,0.03)",
  //                         border: "1px solid rgba(255,255,255,0.06)",
  //                       }}
  //                     >
  //                       {" "}
  //                       <div
  //                         style={{
  //                           fontSize: 11,
  //                           color: "#94A3B8",
  //                           textTransform: "uppercase",
  //                           letterSpacing: 1,
  //                           marginBottom: 4,
  //                         }}
  //                       >
  //                         {" "}
  //                         Current Status{" "}
  //                       </div>{" "}
  //                       <div
  //                         style={{
  //                           color: "#00E5FF",
  //                           fontWeight: 600,
  //                           fontSize: 15,
  //                         }}
  //                       >
  //                         {" "}
  //                         {alert.status || "N/A"}{" "}
  //                       </div>{" "}
  //                     </div>{" "}
  //                     {/* Details Grid */}{" "}
  //                     <div style={{ display: "grid", gap: 12, marginBottom: 16 }}>
  //                       {" "}
  //                       <InfoRow
  //                         label="Latitude"
  //                         value={alert.location?.lat?.toFixed(5)}
  //                       />{" "}
  //                       <InfoRow
  //                         label="Longitude"
  //                         value={alert.location?.lon?.toFixed(5)}
  //                       />{" "}
  //                       <InfoRow
  //                         label="Created"
  //                         value={alert.created_at || "--"}
  //                       />{" "}
  //                     </div>{" "}
  //                     {/* Description */}{" "}
  //                     <div
  //                       style={{
  //                         padding: 12,
  //                         borderRadius: 12,
  //                         background: "rgba(255,255,255,0.03)",
  //                         border: "1px solid rgba(255,255,255,0.06)",
  //                       }}
  //                     >
  //                       {" "}
  //                       <div
  //                         style={{
  //                           fontSize: 11,
  //                           color: "#94A3B8",
  //                           textTransform: "uppercase",
  //                           letterSpacing: 1,
  //                           marginBottom: 8,
  //                         }}
  //                       >
  //                         {" "}
  //                         Description{" "}
  //                       </div>{" "}
  //                       <div
  //                         style={{
  //                           color: "#E2E8F0",
  //                           lineHeight: 1.7,
  //                           fontSize: 13,
  //                         }}
  //                       >
  //                         {" "}
  //                         {alert.description || "No description available"}{" "}
  //                       </div>{" "}
  //                     </div>{" "}
  //                   </div>{" "}
  //                 </div>{" "}
  //               </Popup>{" "}
  //             </CircleMarker>
  //           ))}
  //         </MapContainer>
  //       </div>

  //       {/* =======================
  //     LIVE COORDINATES
  // ======================= */}
  //       <div
  //         style={{
  //           position: "absolute",
  //           left: 92,
  //           bottom: 20,
  //           zIndex: 1000,
  //           display: "flex",
  //           gap: "10px",
  //           alignItems: "flex-end",
  //         }}
  //       >
  //         {/* Glass Coordinates */}
  //         {mousePosition && (
  //           <div
  //             style={{
  //               background: "rgba(15, 23, 42, 0.8)",
  //               backdropFilter: "blur(8px)",
  //               border: "1px solid rgba(56, 189, 248, 0.4)",
  //               padding: "6px 12px",
  //               borderRadius: "8px",
  //               color: "#38bdf8",
  //               fontSize: "11px",
  //               fontFamily: "monospace",
  //               letterSpacing: "0.5px",
  //             }}
  //           >
  //             LAT: {mousePosition[0].toFixed(6)} | LON:{" "}
  //             {mousePosition[1].toFixed(6)}
  //           </div>
  //         )}
  //       </div>

  //       {/* =======================
  //       TACTICAL COMPASS
  // ======================= */}
  //       <div
  //         style={{
  //           position: "absolute",
  //           right: "clamp(10px, 1.8vw, 24px)",
  //           bottom: "clamp(15px, 3vh, 35px)",
  //           zIndex: 1000,
  //         }}
  //       >
  //         <div
  //           style={{
  //             width: "clamp(48px, 5.5vw, 64px)",
  //             height: "clamp(48px, 5.5vw, 64px)",
  //             borderRadius: "50%",
  //             background: "rgba(15, 23, 42, 0.8)",
  //             border: "2px solid #38bdf8",
  //             display: "flex",
  //             alignItems: "center",
  //             justifyContent: "center",
  //             boxShadow: "0 0 15px rgba(56, 189, 248, 0.2)",
  //           }}
  //         >
  //           <svg width="72%" height="72%" viewBox="0 0 64 64">
  //             <circle
  //               cx="32"
  //               cy="32"
  //               r="28"
  //               fill="none"
  //               stroke="rgba(56, 189, 248, 0.2)"
  //               strokeWidth="1"
  //             />
  //             <path d="M32 10 L36 32 L32 35 L28 32 Z" fill="#ef4444" />
  //             <path d="M32 54 L28 32 L32 29 L36 32 Z" fill="#94a3b8" />
  //             <text
  //               x="32"
  //               y="16"
  //               textAnchor="middle"
  //               fontSize="9"
  //               fill="#ef4444"
  //               fontWeight="bold"
  //             >
  //               N
  //             </text>
  //           </svg>
  //         </div>
  //       </div>
  //       {/* ALERT LEGEND */}
  //      {/* ALERT SEVERITY BAR */}
  // <div
  //   style={{
  //    position: "absolute",
  // top: 24,
  // right: 24,

  // width: 360,
  // height: 72,

  // display: "flex",
  // alignItems: "center",
  // justifyContent: "space-between",

  // padding:"12px 18px",

  // zIndex: 1001,

  //     borderRadius: 16,

  //     backdropFilter: "blur(16px)",
  //     background: isDark
  //       ? "rgba(7,11,20,.92)"
  //       : "rgba(255,255,255,.96)",

  //     border: isDark
  //       ? "1px solid rgba(0,229,255,.15)"
  //       : "1px solid rgba(15,23,42,.10)",

  //     boxShadow: "0 16px 35px rgba(0,0,0,.25)",
  //   }}
  // >
  //   <span
  //     style={{
  //       fontWeight: 700,
  //       fontSize: 14,
  //       color: isDark ? "#F8FAFC" : "#0F172A",
  //       marginRight: 6,
  //       whiteSpace: "nowrap",
  //     }}
  //   >
  //     Alert Severity
  //   </span>

  //   {[
  //     ["Critical", "#ef4444"],
  //     ["High", "#f97316"],
  //     ["Medium", "#eab308"],
  //     ["Low", "#22c55e"],
  //   ].map(([label, color]) => (
  //     <div
  //       key={label}
  //       style={{
  //         display: "flex",
  //         alignItems: "center",
  //         gap: 8,

  //         padding: "6px 12px",

  //         borderRadius: 999,

  //         background: isDark
  //           ? "rgba(255,255,255,.05)"
  //           : "#F8FAFC",

  //         border: "1px solid rgba(255,255,255,.08)",
  //       }}
  //     >
  //       <div
  //         style={{
  //           width: 10,
  //           height: 10,
  //           borderRadius: "50%",
  //           background: color,
  //           boxShadow: `0 0 10px ${color}`,
  //         }}
  //       />

  //       <span
  //         style={{
  //           fontSize: 12,
  //           fontWeight: 600,
  //           color: isDark ? "#E2E8F0" : "#1E293B",
  //         }}
  //       >
  //         {label}
  //       </span>
  //     </div>
  //   ))}
  // </div>

  //       {/* LIVE ALERT FEED */}
  //      {/* LIVE ALERT FEED */}
  // <div
  //  style={{
  //   position: "absolute",
  //   top: 108,
  //   right: 24,

  //   width: 360,
  // height: "calc(100% - 220px)",
  // maxHeight: 480,        // Reduced height
  //   minHeight: 380,

  //   display: "flex",
  //   flexDirection: "column",
  //   overflow: "hidden",

  //   zIndex: 999,
  //   borderRadius: 18,
  //   backdropFilter: "blur(16px)",
  //   background: isDark
  //     ? "rgba(7,11,20,.90)"
  //     : "rgba(255,255,255,.96)",

  //   border: isDark
  //     ? "1px solid rgba(0,229,255,.15)"
  //     : "1px solid rgba(15,23,42,.10)",

  //   boxShadow: "0 18px 35px rgba(0,0,0,.25)",
  // }}
  // >
  //   {/* Header */}
  //   <div
  //     style={{
  //       padding: "16px 18px",
  //       borderBottom: "1px solid rgba(255,255,255,.08)",
  //       display: "flex",
  //       justifyContent: "space-between",
  //       alignItems: "center",
  //       flexShrink: 0,
  //     }}
  //   >
  //     <span
  //       style={{
  //         fontWeight: 700,
  //         fontSize: 15,
  //       }}
  //     >
  //       Live Alerts
  //     </span>

  //     <span
  //       style={{
  //         padding: "4px 10px",
  //         borderRadius: 999,
  //         background: "#0ea5e9",
  //         color: "#fff",
  //         fontSize: 12,
  //         fontWeight: 700,
  //       }}
  //     >
  //       {alerts.length}
  //     </span>
  //   </div>

  //   {/* Scroll Area */}
  //   <div
  //      style={{
  //     flex: 1,
  //     overflowY: "auto",
  //     overflowX: "hidden",

  //     padding: "14px 16px",
  //     display: "flex",
  //     flexDirection: "column",
  //     gap: 10,

  //     scrollbarWidth: "thin",
  //     scrollbarColor: "#38bdf8 transparent",
  //   }}

  //   >
  //     {alerts.map((alert) => (
  //       <div
  //         key={alert.id}
  //         style={{
  //           borderLeft: `4px solid ${getSeverityColor(alert.severity)}`,
  //           borderRadius: 12,
  //           padding: 14,
  //           background: isDark
  //             ? "rgba(255,255,255,.04)"
  //             : "#f8fafc",
  //           transition: ".2s",
  //         }}
  //       >
  //         <div
  //           style={{
  //             display: "flex",
  //             justifyContent: "space-between",
  //             alignItems: "center",
  //             marginBottom: 8,
  //           }}
  //         >
  //           <div
  //             style={{
  //               fontWeight: 700,
  //               fontSize: 14,
  //             }}
  //           >
  //             {alert.type || "Unknown Alert"}
  //           </div>

  //           <span
  //             style={{
  //               fontSize: 11,
  //               fontWeight: 700,
  //               color: getSeverityColor(alert.severity),
  //             }}
  //           >
  //             {alert.severity}
  //           </span>
  //         </div>

  //         <div
  //           style={{
  //             fontSize: 12,
  //             color: "#94A3B8",
  //             marginBottom: 6,
  //           }}
  //         >
  //           📍 {alert.location?.lat?.toFixed(5)},{" "}
  //           {alert.location?.lon?.toFixed(5)}
  //         </div>

  //         <div
  //           style={{
  //             fontSize: 12,
  //             color: "#CBD5E1",
  //           }}
  //         >
  //           {alert.status}
  //         </div>
  //       </div>
  //     ))}
  //   </div>
  // </div>
  //     </div>
  //   );

  console.log("Total alerts:", alerts.length);
  console.log("Valid alerts:", validAlerts.length);
  console.log("Filtered alerts:", filteredAlerts.length);

  return (
    <div
      style={{
        height: "calc(100vh - 190px)",
        width: "100%",
        position: "relative",
        display: "grid",
        gridTemplateColumns: isRightSidebarVisible ? "minmax(0, 1fr) 340px" : "minmax(0, 1fr) 60px",
        gap: 20,
        alignItems: "stretch",
        transition: "grid-template-columns 0.4s cubic-bezier(0.4, 0, 0.2, 1)",
        padding: 16,
        boxSizing: "border-box",
        overflow: "hidden",
      }}
    >
      {/* ================= MAP CONTAINER ================= */}

      <div
        style={{
          flex: 1,
          height: "100%",
          width: "100%",
          minWidth: 0,
          position: "relative",
          overflow: "hidden",

          borderRadius: 22,

          border: isDark
            ? "1px solid rgba(0,229,255,.15)"
            : "1px solid rgba(15,23,42,.12)",

          boxShadow: isDark
            ? "0 12px 35px rgba(0,0,0,.45)"
            : "0 10px 25px rgba(15,23,42,.08)",
        }}
      >
        {/* ================= TOP TOOLBAR ================= */}
        <div
          style={{
            position: "absolute",

            right: 20,
            top: 18,
            zIndex: 1200,

            display: "flex",
            alignItems: "center",
            gap: 8,

            padding: "8px 14px",

            borderRadius: 14,

            background: "rgba(15,23,42,.92)",
            backdropFilter: "blur(12px)",

            border: "1px solid rgba(56,189,248,.25)",

            boxShadow: "0 10px 24px rgba(0,0,0,.35)",
          }}
        >
          {/* Base Map */}

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              paddingRight: 10,
              borderRight: "1px solid rgba(255,255,255,.12)",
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

                border: "1px solid rgba(255,255,255,.15)",

                background: "#0f172a",

                color: "#f8fafc",

                padding: "0 10px",

                fontSize: 13,

                outline: "none",

                cursor: "pointer",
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

                display: "flex",
                alignItems: "center",
                justifyContent: "center",

                cursor: "pointer",

                background: "rgba(255,255,255,.05)",

                border: "1px solid rgba(255,255,255,.1)",

                color: "#fff",

                transition: ".2s",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "#0284c7";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "rgba(255,255,255,.05)";
              }}
            >
              <btn.icon size={18} strokeWidth={2.2} />
            </button>
          ))}
        </div>
        {/* ================= FILTER SIDEBAR ================= */}
        <MapFilterSidebar
          alerts={alerts}
          isDark={isDark}
          searchText={searchText}
          setSearchText={setSearchText}
          selectedTypes={selectedTypes}
          setSelectedTypes={setSelectedTypes}
          trackOnlyActive={trackOnlyActive}
          setTrackOnlyActive={setTrackOnlyActive}
          trackAcknowledged={trackAcknowledged}
          setTrackAcknowledged={setTrackAcknowledged}
          trackResolved={trackResolved}
          setTrackResolved={setTrackResolved}
          radius={radius}
          setRadius={setRadius}
          filteredCount={filteredAlerts.length}
        <MapFilterSidebar
          alerts={alerts}
          isDark={isDark}
          searchText={searchText}
          setSearchText={setSearchText}
          selectedTypes={selectedTypes}
          setSelectedTypes={setSelectedTypes}
          trackOnlyActive={trackOnlyActive}
          setTrackOnlyActive={setTrackOnlyActive}
          trackAcknowledged={trackAcknowledged}
          setTrackAcknowledged={setTrackAcknowledged}
          trackResolved={trackResolved}
          setTrackResolved={setTrackResolved}
          radius={radius}
          setRadius={setRadius}
          filteredCount={filteredAlerts.length}

          latitude={latitude}
          setLatitude={setLatitude}
          latitude={latitude}
          setLatitude={setLatitude}

          longitude={longitude}
          setLongitude={setLongitude}
          longitude={longitude}
          setLongitude={setLongitude}

          onlyLocatedAlerts={onlyLocatedAlerts}
          setOnlyLocatedAlerts={setOnlyLocatedAlerts}
        />{" "}
          onlyLocatedAlerts={onlyLocatedAlerts}
          setOnlyLocatedAlerts={setOnlyLocatedAlerts}
        />{" "}
        {/* ================= MAP ================= */}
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

          {/* ================= ALERT MARKERS ================= */}

          {validAlerts.map((alert) => (
            <CircleMarker
              key={alert.id}
              center={[alert.resolvedLat!, alert.resolvedLon!]}
              radius={10}
              ref={(m) => {
                if (m) {
                  markerRefs.current[alert.id] = m;
                }
              }}
              eventHandlers={{
                click: () => handleAlertSelect(alert, "map"),
              }}
              pathOptions={{
                color: getSeverityColor(alert.severity),
                fillColor: getSeverityColor(alert.severity),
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
                  {/* ================= HEADER ================= */}

                  <div
                    style={{
                      padding: 16,
                      borderRadius: "16px 16px 0 0",
                      background:
                        "linear-gradient(135deg, rgba(15,23,42,.96), rgba(30,41,59,.96))",
                      borderBottom: "1px solid rgba(255,255,255,.08)",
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
                          color: "#fff",
                          fontSize: 18,
                          fontWeight: 700,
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
                              ? "rgba(239,68,68,.18)"
                              : alert.severity === "HIGH"
                                ? "rgba(249,115,22,.18)"
                                : alert.severity === "MEDIUM"
                                  ? "rgba(234,179,8,.18)"
                                  : "rgba(34,197,94,.18)",

                          color:
                            alert.severity === "CRITICAL"
                              ? "#EF4444"
                              : alert.severity === "HIGH"
                                ? "#F97316"
                                : alert.severity === "MEDIUM"
                                  ? "#EAB308"
                                  : "#22C55E",

                          border: "1px solid rgba(255,255,255,.08)",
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

                  {/* ================= BODY ================= */}

                  <div
                    style={{
                      padding: 16,
                      background: "rgba(15,23,42,.96)",
                      borderRadius: "0 0 16px 16px",
                    }}
                  >
                    {/* Status */}

                    <div
                      style={{
                        marginBottom: 16,
                        padding: 12,
                        borderRadius: 12,
                        background: "rgba(255,255,255,.03)",
                        border: "1px solid rgba(255,255,255,.06)",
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

                    {/* Details */}

                    <div
                      style={{
                        display: "grid",
                        gap: 12,
                        marginBottom: 16,
                      }}
                    >
                      <InfoRow
                        label="Latitude"
                        value={alert.resolvedLat?.toFixed(5) ?? "Unavailable"}
                      />

                      <InfoRow
                        label="Longitude"
                        value={alert.resolvedLon?.toFixed(5) ?? "Unavailable"}
                      />

                      <InfoRow
                        label="Created"
                        value={
                          alert.timestamp
                            ? new Date(alert.timestamp).toLocaleTimeString("en-IN", {
                              timeZone: "Asia/Kolkata",
                              hour: "2-digit",
                              minute: "2-digit",
                              second: "2-digit",
                              hour12: false,
                            })
                              timeZone: "Asia/Kolkata",
                              hour: "2-digit",
                              minute: "2-digit",
                              second: "2-digit",
                              hour12: false,
                            })
                            : "--"
                        }
                      />
                    </div>

                    {/* Description */}

                    <div
                      style={{
                        padding: 12,
                        borderRadius: 12,
                        background: "rgba(255,255,255,.03)",
                        border: "1px solid rgba(255,255,255,.06)",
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

        {/* 
            LIVE COORDINATES
        */}
        <div
          style={{
            position: "absolute",
            left: sidebarOpen ? 370 : 20,
            bottom: 20,
            zIndex: 1000,
            transition: "left .3s ease",
          }}
        >
          {mousePosition && (
            <div
              style={{
                background: "rgba(15,23,42,.88)",
                backdropFilter: "blur(12px)",
                border: "1px solid rgba(56,189,248,.25)",
                borderRadius: 10,
                padding: "8px 14px",
                color: "#38bdf8",
                fontSize: 12,
                fontFamily: "monospace",
                boxShadow: "0 8px 18px rgba(0,0,0,.25)",
              }}
            >
              LAT {mousePosition[0].toFixed(6)}
              {"  |  "}
              LON {mousePosition[1].toFixed(6)}
            </div>
          )}
        </div>

        {/* 
            TACTICAL COMPASS
         */}
        <div
          style={{
            position: "absolute",
            right: 20,
            bottom: 30,
            zIndex: 1000,
          }}
        >
          <div
            style={{
              width: 62,
              height: 62,
              borderRadius: "50%",
              background: "rgba(15,23,42,.88)",
              border: "2px solid #38bdf8",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 0 20px rgba(56,189,248,.25)",
              backdropFilter: "blur(10px)",
            }}
          >
            <svg width="44" height="44" viewBox="0 0 64 64">
              <circle
                cx="32"
                cy="32"
                r="28"
                fill="none"
                stroke="rgba(56,189,248,.2)"
              />
              <path d="M32 9 L37 32 L32 36 L27 32 Z" fill="#ef4444" />
              <path d="M32 55 L27 32 L32 28 L37 32 Z" fill="#94A3B8" />
              <text
                x="32"
                y="16"
                textAnchor="middle"
                fill="#ef4444"
                fontWeight="700"
                fontSize="10"
              >
                N
              </text>
            </svg>
          </div>
        </div>
      </div>

      {/* END MAP  */}

      {/* COLLAPSED TAB */}
      {!isRightSidebarVisible && (
        <button
          type="button"
          onClick={() => setIsRightSidebarVisible(true)}
          onMouseEnter={() => setIsRightSidebarVisible(true)}
          title="Expand alert severity panel"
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
            marginTop: 0,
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

      {/*
    RIGHT SIDE PANEL
============================ */}
      {isRightSidebarVisible && (
        <div
          onMouseLeave={() => setIsRightSidebarVisible(false)}
          style={{
            width: "100%",
            height: "75vh",

            display: "flex",
            flexDirection: "column",

            borderRadius: 18,

            overflow: "hidden",

            backdropFilter: "blur(18px)",

            background: isDark ? "rgba(8,12,22,.95)" : "rgba(255,255,255,.96)",

            border: isDark
              ? "1px solid rgba(0,229,255,.12)"
              : "1px solid rgba(15,23,42,.08)",

            boxShadow: "0 14px 32px rgba(0,0,0,.28)",

            zIndex: 1200,
          }}
        >
          {/* ============================
      ALERT SEVERITY ON MAP VIEW 
   */}
          <div
            style={{
              paddingBottom: 8,
              borderBottom: "1px solid rgba(255,255,255,.08)",
            }}
          >
            <div
              style={{
                padding: "14px 18px",
                fontWeight: 700,
                fontSize: 16,
                borderBottom: "1px solid rgba(255,255,255,.06)",
              }}
            >
              Alert Severity
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 8,
                padding: "12px 16px",
              }}
            >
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
                    padding: "10px 12px",
                    borderRadius: 10,
                    background: "rgba(255,255,255,.04)",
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
                      fontSize: 13,
                      fontWeight: 600,
                    }}
                  >
                    {label}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* 
      LIVE ALERTS
 */}
          <div
            style={{
              flex: 1,

              minHeight: 0,
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              scrollbarWidth: "thin",
              scrollbarColor: "#38bdf8 transparent",
            }}
          >
            {/* Header */}
            <div
              style={{
                padding: "14px 18px",
                background: "rgba(255,255,255,.02)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                borderBottom: "1px solid rgba(255,255,255,.06)",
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

              <div
                style={{
                  minWidth: 28,
                  height: 28,
                  borderRadius: 999,
                  background: "#0284c7",
                  color: "#fff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                {filteredAlerts.length}
              </div>
            </div>

            {/* List */}
            <div
              style={{
                padding: "14px",
                overflowY: "auto",
                overflowX: "hidden",

                flex: 1,

                display: "flex",
                flexDirection: "column",

                gap: 10,
              }}
            >
              {filteredAlerts.map((alert) => (
                <div
                  key={alert.id}
                  onClick={() => handleAlertSelect(alert, "list")}
                  style={{
                    padding: "10px  12px",
                    borderRadius: 10,
                    borderLeft: `4px solid ${getSeverityColor(alert.severity)}`,
                    background: selectedAlertId === alert.id
                      ? isDark ? "rgba(0,229,255,0.15)" : "rgba(14,165,233,0.15)"
                      : isDark ? "rgba(255,255,255,.04)" : "#F8FAFC",
                    transition: ".25s",
                    cursor: "pointer",
                    wordBreak: "break-word",
                    border: selectedAlertId === alert.id
                      ? isDark ? "1px solid rgba(0,229,255,0.4)" : "1px solid rgba(14,165,233,0.4)"
                      : "1px solid rgba(255,255,255,.04)",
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
                    <strong>{alert.type}</strong>

                    <span
                      style={{
                        color: getSeverityColor(alert.severity),
                        fontSize: 12,
                        fontWeight: 700,
                      }}
                    >
                      {alert.severity}
                    </span>
                  </div>

                  <div
                    style={{
                      color: "#94A3B8",
                      fontSize: 12,
                      marginBottom: 6,
                    }}
                  >
                    📍 {alert.location?.lat?.toFixed(5)},{" "}
                    {alert.location?.lon?.toFixed(5)}
                  </div>

                  <div
                    style={{
                      fontSize: 12,
                      color: alert.status === "active" ? "#22c55e" : "#94A3B8",
                    }}
                  >
                    {alert.status}
                  </div>
                </div>
              ))}

              {filteredAlerts.length === 0 && (
                <div
                  style={{
                    padding: 30,
                    textAlign: "center",
                    color: "#94A3B8",
                  }}
                >
                  No alerts found.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

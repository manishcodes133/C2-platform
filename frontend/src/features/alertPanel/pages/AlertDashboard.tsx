// import { useContext, useState } from "react";
// import Sidebar from "../../../components/layout/Sidebar";
// import Topbar from "../../../components/layout/Topbar";

// import { ThemeContext } from "../../../context/ThemeContext";
// import { useAlerts } from "../hooks/useAlerts";
// import { useAlertSocket } from "../hooks/useAlertSocket";
// import { useAlertStore } from "../store/alertStore";

// import AlertList from "../components/AlertList";
// import AlertDetail from "../components/AlertDetail";
// import RightPanel from "../components/RightPanel";
// import MetricsBar from "../components/MetricsBar";
// import { Alert } from "../types/alert.types";

// function getUI(isDark: boolean) {
//   return {
//     bg: isDark ? "#0B1220" : "#f8fafc",
//     sidebarBg: isDark ? "#020617" : "#ffffff",
//     border: isDark ? "rgba(17,193,202,0.18)" : "rgba(15,23,42,0.12)",
//     text: isDark ? "#e5eefc" : "#0f172a",
//     panelBg: isDark ? "rgba(2,6,23,0.35)" : "#f1f5f9",
//   };
// }

// export default function AlertDashboard() {
//   useAlerts();
//   useAlertSocket();

//   const theme = useContext(ThemeContext);
//   const isDark = theme?.mode !== "light";
//   const ui = getUI(isDark);

//   const alerts = useAlertStore((s) => s.alerts);
//   const [activeTab, setActiveTab] = useState<"alerts" | "map">("alerts");
//   const [isSidebarExpanded, setSidebarExpanded] = useState(false);
//   const [selectedAlert, setSelectedAlert] = useState<Alert | null>(null);

//   function TabButton({
//     active,
//     label,
//     onClick,
//   }: {
//     active: boolean;
//     label: string;
//     onClick: () => void;
//   }) {
//     return (
//       <button
//         onClick={onClick}
//         style={{
//           padding: "8px 14px",
//           borderRadius: 8,
//           border: "1px solid var(--border)",
//           background: active ? "var(--cyan)" : "transparent",
//           color: active ? "#000" : "var(--text-primary)",
//           cursor: "pointer",
//           fontWeight: 600,
//         }}
//       >
//         {label}
//       </button>
//     );
//   }

//   function MapView({ alerts }: { alerts: any[] }) {
//     return (
//       <div style={{ height: "100%", position: "relative" }}>
//         {/* MAP CONTAINER */}
//         <div
//           style={{
//             height: "100%",
//             width: "100%",
//             background: "#0b1220",
//             borderRadius: 12,
//             border: "1px solid var(--border)",
//           }}
//         >
//           <div
//             style={{
//               height: "100%",
//               display: "flex",
//               alignItems: "center",
//               justifyContent: "center",
//               color: "var(--text-muted)",
//             }}
//           >
//             🗺️ Map will go here (Leaflet / Mapbox / Google Maps)
//           </div>
//         </div>

//         {/* ALERT OVERLAY PANEL */}
//         <div
//           style={{
//             position: "absolute",
//             top: 16,
//             right: 16,
//             width: 320,
//             background: "var(--surface)",
//             border: "1px solid var(--border)",
//             borderRadius: 12,
//             padding: 12,
//           }}
//         >
//           <div style={{ fontWeight: 700, marginBottom: 8 }}>
//             Live Alert Feed
//           </div>

//           <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
//             {alerts.slice(0, 5).map((a) => (
//               <div
//                 key={a.id}
//                 style={{
//                   padding: 8,
//                   background: "var(--surface-alt)",
//                   borderRadius: 8,
//                   fontSize: 12,
//                 }}
//               >
//                 <div style={{ fontWeight: 600 }}>{a.type}</div>
//                 <div style={{ color: "var(--text-muted)" }}>{a.location}</div>
//               </div>
//             ))}
//           </div>
//         </div>
//       </div>
//     );
//   }
//   return (
//     <div
//       style={{
//         display: "flex",
//         height: "100vh",
//         width: "100vw",
//         background: ui.bg,
//         color: ui.text,
//         overflow: "hidden",
//         transition: "background 0.25s ease, color 0.25s ease",
//       }}
//     >
//       <aside
//         onMouseEnter={() => setSidebarExpanded(true)}
//         onMouseLeave={() => setSidebarExpanded(false)}
//         style={{
//           width: isSidebarExpanded ? 260 : 68,
//           minWidth: isSidebarExpanded ? 260 : 68,
//           height: "100vh",
//           overflow: "hidden",
//           transition: "width 0.25s ease, min-width 0.25s ease",
//           background: ui.sidebarBg,
//           borderRight: `1px solid ${ui.border}`,
//           flexShrink: 0,
//           zIndex: 20,
//         }}
//       >
//         <Sidebar isExpanded={isSidebarExpanded} />
//       </aside>

//       <main
//         style={{
//           flex: 1,
//           minWidth: 0,
//           height: "100vh",
//           display: "flex",
//           flexDirection: "column",
//           overflow: "hidden",
//           background: ui.bg,
//         }}
//       >
//         <Topbar
//           isSidebarVisible={isSidebarExpanded}
//           onToggleSidebar={() => setSidebarExpanded((prev) => !prev)}
//         />

//         <div
//           style={{
//             padding: "10px 16px",
//             flexShrink: 0,
//             background: ui.bg,
//           }}
//         >
//           <div style={{ display: "flex", gap: 10, padding: "0 16px" }}>
//             <TabButton
//               active={activeTab === "alerts"}
//               label="Alerts View"
//               onClick={() => setActiveTab("alerts")}
//             />
//             <TabButton
//               active={activeTab === "map"}
//               label="Map View"
//               onClick={() => setActiveTab("map")}
//             />
//           </div>
//           <MetricsBar />
//         </div>

//         <div style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
//           {activeTab === "alerts" ? (
//             <div
//               style={{
//                 height: "100%",
//                 padding: 16,
//                 display: "grid",
//                 gridTemplateColumns: "340px minmax(0, 1fr) 320px",
//                 gap: 16,
//                 background: ui.panelBg,
//               }}
//             >
//               <AlertList
//                 alerts={alerts}
//                 selectedAlertId={selectedAlert?.id}
//                 onSelectAlert={setSelectedAlert}
//               />

//               <AlertDetail selectedAlert={selectedAlert} />

//               <RightPanel selectedAlert={selectedAlert} />
//             </div>
//           ) : (
//             <MapView alerts={alerts} />
//           )}
//         </div>
//       </main>
//     </div>
//   );
// }

import { useContext, useState, useEffect } from "react";
import Sidebar from "../../../components/layout/Sidebar";
import Topbar from "../../../components/layout/Topbar";

import { ThemeContext } from "../../../context/ThemeContext";
import { useAlerts } from "../hooks/useAlerts";
import { useAlertStore } from "../store/alertStore";

import AlertList from "../components/AlertList";
import AlertDetail from "../components/AlertDetail";
import RightPanel from "../components/RightPanel";
import MetricsBar from "../components/MetricsBar";
import { Alert } from "../types/alert.types";
import SOCMapView from "../components/SOCMapView";
import AlertOverviewDashboard from "../pages/AlertOverviewDashboard";
import DfIntersectionNotificationPopup from "../components/DfIntersectionNotificationPopup";

/* ================= UI THEME ================= */

function getUI(isDark: boolean) {
  return {
    bg: isDark ? "#070B14" : "#f4f7fb",
    sidebarBg: isDark ? "#050914" : "#ffffff",
    panel: isDark ? "rgba(255,255,255,0.04)" : "#ffffff",
    panelBorder: isDark ? "rgba(0,229,255,0.15)" : "rgba(15,23,42,0.12)",
    text: isDark ? "#e5eefc" : "#0f172a",
    muted: isDark ? "#94a3b8" : "#475569",
    accent: "#00e5ff",
    glass: isDark ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.7)",
  };
}

/* ================= MAIN ================= */

export default function AlertDashboard() {
  useAlerts();

  const theme = useContext(ThemeContext);

  const isDark =
    theme && typeof theme === "object" && "mode" in theme
      ? theme.mode !== "light"
      : true;
  const ui = getUI(isDark);

  const alerts = useAlertStore((s) => s.alerts) || [];
  const [activeTab, setActiveTab] = useState<"sop" | "map">(
    "sop",
  );

  const [isSidebarExpanded, setSidebarExpanded] = useState(false);
  const [selectedAlert, setSelectedAlert] = useState<Alert | null>(null);

  useEffect(() => {
    if (selectedAlert) {
      const updated = alerts.find((a) => a.id === selectedAlert.id);
      if (updated && updated !== selectedAlert) {
        setSelectedAlert(updated);
      }
    }
  }, [alerts, selectedAlert]);

  /* ================= TAB BUTTON ================= */

  function TabButton({
    active,
    label,
    onClick,
  }: {
    active: boolean;
    label: string;
    onClick: () => void;
  }) {
    return (
      <button
        onClick={onClick}
        style={{
          position: "relative",
          width: 140,
          height: 38,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          borderRadius: 10,
          border: active
            ? "1px solid rgba(0,229,255,0.35)"
            : "1px solid transparent",
          background: active
            ? isDark
              ? `
              linear-gradient(
                135deg,
                rgba(0,229,255,0.16),
                rgba(0,153,255,0.08)
              )
            `
              : `
              linear-gradient(
                135deg,
                rgba(0,229,255,0.12),
                rgba(255,255,255,1)
              )
            `
            : "transparent",
          color: active ? "#00e5ff" : ui.text,
          fontSize: 12,
          fontWeight: active ? 700 : 600,
          letterSpacing: 0.6,
          cursor: "pointer",
          transition: "all .25s ease",
          transform: active ? "translateY(-1px)" : "translateY(0)",
          boxShadow: active
            ? isDark
              ? "0 4px 16px rgba(0,229,255,.15)"
              : "0 4px 14px rgba(0,229,255,.12)"
            : "none",
        }}
      >
        {active && (
          <div
            style={{
              position: "absolute",
              bottom: 0,
              left: 18,
              right: 18,
              height: 2.5,
              borderRadius: 999,
              background: "linear-gradient(90deg,#00e5ff,#00a3ff)",
              boxShadow: "0 0 10px rgba(0,229,255,.45)",
            }}
          />
        )}

        <div
          style={{
            width: 7,
            height: 7,
            borderRadius: "50%",
            marginRight: 8,
            background: active ? "#00e5ff" : isDark ? "#475569" : "#94a3b8",
            boxShadow: active ? "0 0 8px #00e5ff" : "none",
          }}
        />

        {label}
      </button>
    );
  }

  /* ================= MAP VIEW ================= */

  // function MapView({ alerts }: { alerts: any[] }) {
  //   return (
  //     <div style={{ height: "100%", position: "relative" }}>
  //       {/* MAP AREA */}
  //       <div
  //         style={{
  //           height: "100%",
  //           borderRadius: 16,
  //           border: `1px solid ${ui.panelBorder}`,
  //           background:
  //             "radial-gradient(circle at 30% 20%, rgba(0,229,255,0.08), transparent 60%), #050914",
  //           display: "flex",
  //           alignItems: "center",
  //           justifyContent: "center",
  //           color: ui.muted,
  //           fontSize: 14,
  //         }}
  //       >
  //         🗺️ SOC MAP VIEW (Mapbox / Leaflet integration here)
  //       </div>

  //       {/* FLOATING ALERT FEED */}
  //       <div
  //         style={{
  //           position: "absolute",
  //           top: 16,
  //           right: 16,
  //           width: 320,
  //           padding: 12,
  //           borderRadius: 14,
  //           background: ui.glass,
  //           border: `1px solid ${ui.panelBorder}`,
  //           backdropFilter: "blur(14px)",
  //         }}
  //       >
  //         <div
  //           style={{
  //             fontWeight: 700,
  //             marginBottom: 10,
  //             color: ui.text,
  //           }}
  //         >
  //           Live Alerts
  //         </div>

  //         <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
  //           {alerts.slice(0, 5).map((a: any) => (
  //             <div
  //               key={a.id}
  //               style={{
  //                 padding: 10,
  //                 borderRadius: 10,
  //                 background: "rgba(255,255,255,0.04)",
  //                 border: `1px solid ${ui.panelBorder}`,
  //               }}
  //             >
  //               <div style={{ fontWeight: 600, color: ui.text }}>
  //                 {a.type}
  //               </div>
  //               <div style={{ fontSize: 12, color: ui.muted }}>
  //                 {a.location}
  //               </div>
  //             </div>
  //           ))}
  //         </div>
  //       </div>
  //     </div>
  //   );
  // }

  /* ================= RENDER ================= */

  return (
    <div
      style={{
        display: "flex",
        flex: 1,
        height: "100%",
        width: "100%",
        background: ui.bg,
        color: ui.text,
        overflow: "hidden",
      }}
    >
      {/* SIDEBAR */}
      {/* <aside
        onMouseEnter={() => setSidebarExpanded(true)}
        onMouseLeave={() => setSidebarExpanded(false)}
        style={{
          width: isSidebarExpanded ? 260 : 70,
          transition: "0.25s ease",
          background: ui.sidebarBg,
          borderRight: `1px solid ${ui.panelBorder}`,
          overflow: "hidden",
        }}
      >
        <Sidebar isExpanded={isSidebarExpanded} />
      </aside> */}

      {/* MAIN */}
      <main style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0, minWidth: 0 }}>
        {/* <Topbar
          isSidebarVisible={isSidebarExpanded}
          onToggleSidebar={() => setSidebarExpanded((p) => !p)}
        /> */}

        {/* TOP BAR */}
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            padding: "10px 16px 8px 16px",
            width: "100%",
            boxSizing: "border-box",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: 4,
              borderRadius: 12,
              background: isDark
                ? "rgba(15,23,42,0.55)"
                : "rgba(255,255,255,0.9)",
              border: `1px solid ${ui.panelBorder}`,
              backdropFilter: "blur(18px)",
              boxShadow: isDark
                ? "0 4px 20px rgba(0,0,0,0.25)"
                : "0 4px 16px rgba(15,23,42,0.06)",
              width: "fit-content",
            }}
          >
            {/* <TabButton
              active={activeTab === "dashboard"}
              label="Dashboard"
              onClick={() => setActiveTab("dashboard")}
            /> */}

            <TabButton
              active={activeTab === "sop"}
              label="SOP View"
              onClick={() => setActiveTab("sop")}
            />

            <TabButton
              active={activeTab === "map"}
              label="Map View"
              onClick={() => setActiveTab("map")}
            />
          </div>
        </div>
        {/* CONTENT */}
        <div style={{ flex: 1, overflow: "hidden", minHeight: 0, minWidth: 0 }}>
          <DfIntersectionNotificationPopup />
          {activeTab === "dashboard" ? (
            <AlertOverviewDashboard />
          ) : activeTab === "sop" ? (
            <div
              style={{
                height: "100%",
                minHeight: 0,
                padding: "0 16px 16px 16px",
                display: "grid",
                gridTemplateColumns: "360px minmax(0, 1fr) 340px",
                gap: 16,
                background: "transparent",
                boxSizing: "border-box",
                overflow: "hidden",
              }}
            >
              <AlertList
                alerts={alerts}
                selectedAlertId={selectedAlert?.id}
                onSelectAlert={setSelectedAlert}
              />

              <AlertDetail selectedAlert={selectedAlert} />

              <RightPanel selectedAlert={selectedAlert} />
            </div>
          ) : (
            <SOCMapView alerts={alerts} />
          )}
        </div>
      </main>
    </div>
  );
}

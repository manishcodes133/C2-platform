import { useState } from "react";
import Sidebar from "../../../components/layout/Sidebar";
import Topbar from "../../../components/layout/Topbar";

import { useAlerts } from "../hooks/useAlerts";
import { useAlertSocket } from "../hooks/useAlertSocket";
import { useAlertStore } from "../store/alertStore";

import AlertList from "../components/AlertList";
import AlertDetail from "../components/AlertDetail";
import RightPanel from "../components/RightPanel";
import MetricsBar from "../components/MetricsBar";
import { Alert } from "../types/alert.types";

export default function AlertDashboard() {
  useAlerts();
  useAlertSocket();

  const alerts = useAlertStore((s) => s.alerts);

  const [isSidebarExpanded, setSidebarExpanded] = useState(false);
  const [selectedAlert, setSelectedAlert] = useState<Alert | null>(null);

  return (
    <div
      style={{
        display: "flex",
        height: "100vh",
        width: "100vw",
        background: "#0B1220",
        overflow: "hidden",
      }}
    >
      <aside
        onMouseEnter={() => setSidebarExpanded(true)}
        onMouseLeave={() => setSidebarExpanded(false)}
        style={{
          width: isSidebarExpanded ? 260 : 68,
          minWidth: isSidebarExpanded ? 260 : 68,
          height: "100vh",
          overflow: "hidden",
          transition: "width 0.25s ease, min-width 0.25s ease",
          background: "#020617",
          borderRight: "1px solid rgba(17,193,202,0.18)",
          flexShrink: 0,
          zIndex: 20,
        }}
      >
        <Sidebar isExpanded={isSidebarExpanded} />
      </aside>

      <main
        style={{
          flex: 1,
          minWidth: 0,
          height: "100vh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        <Topbar
          isSidebarVisible={isSidebarExpanded}
          onToggleSidebar={() => setSidebarExpanded((prev) => !prev)}
        />

        <div style={{ padding: "10px 16px", flexShrink: 0 }}>
          <MetricsBar />
        </div>

        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflow: "hidden",
            padding: 16,
            display: "grid",
            gridTemplateColumns: "340px minmax(0, 1fr) 320px",
            gap: 16,
          }}
        >
          <div style={{ minHeight: 0, overflow: "hidden" }}>
           <AlertList
  alerts={alerts}
  selectedAlertId={selectedAlert?.id}
  onSelectAlert={setSelectedAlert}
/>
          </div>

          <div style={{ minHeight: 0, overflow: "hidden" }}>
            <AlertDetail selectedAlert={selectedAlert} />
          </div>

          <div style={{ minHeight: 0, overflow: "hidden" }}>
        <RightPanel selectedAlert={selectedAlert} />
          </div>
        </div>
      </main>
    </div>
  );
}
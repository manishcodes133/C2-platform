import { useContext, useState } from "react";
import Sidebar from "../../../components/layout/Sidebar";
import Topbar from "../../../components/layout/Topbar";

import { ThemeContext } from "../../../context/ThemeContext";
import { useAlerts } from "../hooks/useAlerts";
import { useAlertSocket } from "../hooks/useAlertSocket";
import { useAlertStore } from "../store/alertStore";

import AlertList from "../components/AlertList";
import AlertDetail from "../components/AlertDetail";
import RightPanel from "../components/RightPanel";
import MetricsBar from "../components/MetricsBar";
import { Alert } from "../types/alert.types";

function getUI(isDark: boolean) {
  return {
    bg: isDark ? "#0B1220" : "#f8fafc",
    sidebarBg: isDark ? "#020617" : "#ffffff",
    border: isDark
      ? "rgba(17,193,202,0.18)"
      : "rgba(15,23,42,0.12)",
    text: isDark ? "#e5eefc" : "#0f172a",
    panelBg: isDark ? "rgba(2,6,23,0.35)" : "#f1f5f9",
  };
}

export default function AlertDashboard() {
  useAlerts();
  useAlertSocket();

  const theme = useContext(ThemeContext);
  const isDark = theme?.mode !== "light";
  const ui = getUI(isDark);

  const alerts = useAlertStore((s) => s.alerts);

  const [isSidebarExpanded, setSidebarExpanded] = useState(false);
  const [selectedAlert, setSelectedAlert] = useState<Alert | null>(null);

  return (
    <div
      style={{
        display: "flex",
        height: "100vh",
        width: "100vw",
        background: ui.bg,
        color: ui.text,
        overflow: "hidden",
        transition: "background 0.25s ease, color 0.25s ease",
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
          background: ui.sidebarBg,
          borderRight: `1px solid ${ui.border}`,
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
          background: ui.bg,
        }}
      >
        <Topbar
          isSidebarVisible={isSidebarExpanded}
          onToggleSidebar={() => setSidebarExpanded((prev) => !prev)}
        />

        <div
          style={{
            padding: "10px 16px",
            flexShrink: 0,
            background: ui.bg,
          }}
        >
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
            background: ui.panelBg,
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
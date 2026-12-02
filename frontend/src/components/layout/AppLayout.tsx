import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";
import { CopyrightFooter } from "../legal/SoftwareLegal";
import { useTheme } from "../../context/ThemeContext";

const SIDEBAR_VISIBLE_KEY = "ui.sidebar.visible";

/**
 * Context to track whether we're already inside an AppLayout.
 * Prevents double-rendering of layout when pages still import AppLayout
 * but are rendered inside the layout route.
 */
const AppLayoutContext = createContext(false);

export function useIsInsideAppLayout() {
  return useContext(AppLayoutContext);
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const alreadyInLayout = useContext(AppLayoutContext);

  // If we're already inside an AppLayout (via the layout route), just render children
  if (alreadyInLayout) {
    return <>{children}</>;
  }

  return (
    <AppLayoutContext.Provider value={true}>
      <AppLayoutInner>{children}</AppLayoutInner>
    </AppLayoutContext.Provider>
  );
}

function AppLayoutInner({ children }: { children: React.ReactNode }) {
  const { theme } = useTheme();
  const location = useLocation();
  const isOperatorMapRoute = location.pathname === "/operator/map";
  const isRadarRoute =
    location.pathname === "/operator/radar" ||
    location.pathname.startsWith("/operator/radar");
  // Same AlertDashboard is mounted on both routes (admins reach /admin/alerts via the alert bell).
  const isAlertsRoute =
    location.pathname === "/operator/alerts" || location.pathname === "/admin/alerts";
  const isVmsRoute = location.pathname.startsWith("/vms");
  const isSignalAnalyzerRoute = location.pathname === "/operator/signal-analyzer";

  const [isSidebarVisible, setIsSidebarVisible] = useState<boolean>(() => {
    const stored = localStorage.getItem(SIDEBAR_VISIBLE_KEY);
    return stored === "true";
  });

  useEffect(() => {
    localStorage.setItem(SIDEBAR_VISIBLE_KEY, String(isSidebarVisible));
  }, [isSidebarVisible]);

  return (
    <div
      style={{
        display: "flex",
        height: "100vh",
        background: theme.colors.background,
      }}
    >
      {/* Collapsed Hover Strip */}
      {!isSidebarVisible && (
        <div
          onMouseEnter={() => setIsSidebarVisible(true)}
          style={{
            width: 8,
            cursor: "pointer",
            background: theme.colors.surfaceAlt,
            borderRight: `1px solid ${theme.colors.border}`,
            transition: "all 0.2s ease",
          }}
          title="Show menu"
        />
      )}

      {/* Sidebar */}
      {isSidebarVisible && (
        <div
          onMouseLeave={() => setIsSidebarVisible(false)}
          style={{
            height: "100%",
            display: "flex",
          }}
        >
          <Sidebar onNavigate={() => setIsSidebarVisible(false)} />
        </div>
      )}

      {/* Main Content */}
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          minWidth: 0,
          minHeight: 0,
        }}
      >
        {/* Topbar */}
        <Topbar
          isSidebarVisible={isSidebarVisible}
          onToggleSidebar={() => setIsSidebarVisible((prev) => !prev)}
        />

        {/* Page Content */}
        <main
          style={{
            flex: 1,
            minHeight: 0,
            padding: isVmsRoute || isRadarRoute ? 0 : isSignalAnalyzerRoute ? 6 : theme.spacing.lg,
            overflowY: isOperatorMapRoute || isVmsRoute || isRadarRoute ? "hidden" : "auto",
            overflowX: isOperatorMapRoute || isVmsRoute || isRadarRoute ? "hidden" : "auto",
            transition: "all 0.2s ease",
            display: isAlertsRoute || isVmsRoute || isRadarRoute ? "flex" : "block",
            flexDirection: isAlertsRoute || isVmsRoute || isRadarRoute ? "column" : undefined,
          }}
        >
          {children}
        </main>
        <CopyrightFooter />
      </div>
    </div>
  );
}

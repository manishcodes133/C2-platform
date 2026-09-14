import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import Sidebar from "../../../components/layout/Sidebar";
import Topbar from "../../../components/layout/Topbar";
import { ThemeContext } from "../../../context/ThemeContext";

import FilterBar from "../components/FilterBar";
import SummaryCards from "../components/SummaryCards";
import ModuleAlerts from "../components/ModuleAlerts";
import SeverityChart from "../components/SeverityChart";
import AlertTrend from "../components/AlertTrend";
import AlertFeed from "../components/AlertFeed";
import ReportsList from "../components/ReportsList";
import MissionOverview from "../components/MissionOverview";
import ExportPanel from "../components/ExportPanel";
import AlertTimeHeatmap from "../components/AlertTimeHeatmap";
import {
  getAlertTrendData,
  getReportHistory,
  getReportingDashboardData,
} from "../services/reportingApi";

import {
  DashboardFilters,
  ReportingDashboardResponse,
} from "../types/reporting.types";

export default function ReportingDashboard() {
  const { theme, mode } = useContext(ThemeContext);
  const isDark = mode === "dark";
  const navigate = useNavigate();

  const [isSidebarExpanded, setSidebarExpanded] = useState(false);
  const [data, setData] = useState<ReportingDashboardResponse | null>(null);
  const [filters, setFilters] = useState<DashboardFilters>({});
  const [loading, setLoading] = useState(false);

  const styles = useMemo(() => {
    const panelBg = isDark
      ? "linear-gradient(180deg, rgba(15,30,48,0.96), rgba(8,20,34,0.96))"
      : "rgba(255,255,255,0.94)";

    const pageBg = isDark
      ? "radial-gradient(circle at top left, rgba(17,193,202,0.09), transparent 30%), linear-gradient(180deg, #071120 0%, #06101d 100%)"
      : "linear-gradient(180deg, #f8fafc 0%, #eef4fb 100%)";

    const cardShell = {
      borderRadius: 18,
      border: `1px solid ${theme.colors.border}`,
      background: panelBg,
      boxShadow: isDark
        ? "0 18px 45px rgba(0,0,0,0.28)"
        : "0 14px 36px rgba(15,23,42,0.08)",
      overflow: "hidden",
      minWidth: 0,
    } as const;

    return {
      pageBg,
      cardShell,
      scrollableCard: {
        ...cardShell,
        height: 430,
        minHeight: 430,
        maxHeight: 430,
      } as const,
     chartCard: {
  ...cardShell,
  display: "flex",
  flexDirection: "column",
  height: "100%",
  minHeight: 390,
  padding: 18,
  boxSizing: "border-box",
  overflow: "hidden",
} as const,
    };
  }, [isDark, theme.colors.border]);

  const loadDashboard = useCallback(
    async (appliedFilters: DashboardFilters = {}) => {
      try {
        setLoading(true);

        const [dashboardResponse, trendResponse, reportsResponse] =
          await Promise.all([
            getReportingDashboardData(appliedFilters),
            getAlertTrendData(appliedFilters),
            getReportHistory(),
          ]);

        setData({
          ...dashboardResponse,
          trendData: trendResponse || [],
          reports: reportsResponse || [],
        });
      } catch (error) {
        console.error("Dashboard Load Error:", error);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    loadDashboard({});
  }, [loadDashboard]);

  const handleApplyFilters = (newFilters: DashboardFilters) => {
    setFilters(newFilters);
    loadDashboard(newFilters);
  };

  return (
    <div
      style={{
        display: "flex",
        height: "100vh",
        width: "100vw",
        background: theme.colors.background,
        color: theme.colors.textPrimary,
        overflow: "hidden",
      }}
    >
      {/* <aside
        onMouseEnter={() => setSidebarExpanded(true)}
        onMouseLeave={() => setSidebarExpanded(false)}
        style={{
          width: isSidebarExpanded ? 260 : 68,
          minWidth: isSidebarExpanded ? 260 : 68,
          height: "100vh",
          overflow: "hidden",
          transition: "width 0.25s ease, min-width 0.25s ease",
          background: theme.colors.surface,
          borderRight: `1px solid ${theme.colors.border}`,
          flexShrink: 0,
          zIndex: 20,
        }}
      >
        <Sidebar isExpanded={isSidebarExpanded} />
      </aside> */}

      <main
        style={{
          flex: 1,
          height: "100vh",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          minWidth: 0,
        }}
      >
        {/* <Topbar
          isSidebarVisible={isSidebarExpanded}
          onToggleSidebar={() => setSidebarExpanded((prev) => !prev)}
        /> */}

        <section
          style={{
            flex: 1,
            overflowY: "auto",
            scrollbarWidth: "thin",
            padding: "18px 22px 28px",
            background: styles.pageBg,
          }}
        >
          <header
            style={{
              marginBottom: 18,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 14,
              flexWrap: "wrap",
            }}
          >
            <div style={{ minWidth: 0 }}>
              <h1
                style={{
                  margin: 0,
                  fontSize: 24,
                  fontWeight: 900,
                  color: theme.colors.textPrimary,
                  letterSpacing: "-0.4px",
                }}
              >
                Reporting Dashboard
              </h1>

              <p
                style={{
                  margin: "6px 0 0",
                  fontSize: 13,
                  fontWeight: 600,
                  color: theme.colors.textSecondary,
                }}
              >
                Live operational reports, alerts, severity and trend analytics.
              </p>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                flexShrink: 0,
              }}
            >
              {loading && (
                <div
                  style={{
                    fontSize: 12,
                    color: theme.colors.primary,
                    fontWeight: 800,
                    padding: "8px 12px",
                    borderRadius: 999,
                    border: `1px solid ${theme.colors.border}`,
                    background: isDark
                      ? "rgba(17,193,202,0.08)"
                      : "rgba(255,255,255,0.85)",
                    whiteSpace: "nowrap",
                  }}
                >
                  Syncing...
                </div>
              )}

              <button
                onClick={() => navigate("/operator/reporting/create")}
                style={{
                  height: 44,
                  padding: "0 18px",
                  borderRadius: 12,
                  border: `1px solid ${theme.colors.primary}`,
                  background: `linear-gradient(135deg, ${theme.colors.primary}, rgba(37,99,235,0.85))`,
                  color: "#ffffff",
                  fontWeight: 900,
                  fontSize: 13,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  boxShadow: isDark
                    ? `0 0 24px ${
                        theme.colors.primaryGlow || "rgba(17,193,202,0.35)"
                      }`
                    : "0 10px 24px rgba(37,99,235,0.18)",
                }}
              >
                + Create Report
              </button>
            </div>
          </header>

          <FilterBar
            filters={filters}
            onApplyFilters={handleApplyFilters}
            onRefresh={() => loadDashboard(filters)}
          />

          {!data ? (
            <div
              style={{
                height: 360,
                borderRadius: 18,
                border: `1px solid ${theme.colors.border}`,
                background: theme.colors.surface,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: theme.colors.textSecondary,
                fontWeight: 800,
              }}
            >
              Loading Reporting Dashboard...
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <SummaryCards cards={data.summaryCards} />

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns:
                    "repeat(auto-fit, minmax(320px, 1fr))",
                  gap: 16,
                  alignItems: "stretch",
                }}
              >
                <div style={styles.chartCard}>
                  <ModuleAlerts data={data.moduleAlerts} />
                </div>

                <div style={styles.chartCard}>
                  <SeverityChart data={data.severityData} />
                </div>

                <div style={styles.chartCard}>
                  <AlertTrend data={data.trendData} />
                </div>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns:
                    "minmax(520px, 1.35fr) minmax(380px, 1fr)",
                  gap: 16,
                  alignItems: "stretch",
                }}
              >
                <div style={styles.scrollableCard}>
                  <AlertFeed data={data.alertFeed} />
                </div>

                <div style={styles.scrollableCard}>
                  <ReportsList data={data.reports} />
                </div>
              </div>

         <div
  style={{
    display: "grid",
    gridTemplateColumns: "1.6fr 1fr",
    gap: 16,
    alignItems: "stretch",
  }}
>
  {/* Active Missions */}
  <div
    style={{
      ...styles.cardShell,
      height: 340,
      minHeight: 340,
      maxHeight: 340,
    }}
  >
    <MissionOverview data={data.missions} />
  </div>

  {/* Alert Calendar */}
 <div
  style={{
    ...styles.cardShell,
    height: 420,
    minHeight: 420,
    maxHeight: 420,
    overflow: "hidden",
  }}
>
  <AlertTimeHeatmap />
</div>
</div>

              <div style={styles.cardShell}>
                <ExportPanel />
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
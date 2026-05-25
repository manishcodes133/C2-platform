import { useCallback, useContext, useEffect, useState } from "react";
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

import { getReportingDashboardData } from "../services/reportingApi";
import {
  DashboardFilters,
  ReportingDashboardResponse,
} from "../types/reporting.types";

export default function ReportingDashboard() {
  const { theme, mode } = useContext(ThemeContext);
  const isDark = mode === "dark";

  const [isSidebarExpanded, setSidebarExpanded] = useState(false); //   const [activeRange, setActiveRange] = useState<TimeRange>("Last 24H");
  const [data, setData] = useState<ReportingDashboardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState<DashboardFilters>({});

  const loadDashboard = useCallback(
    async (appliedFilters: DashboardFilters = {}) => {
      try {
        setLoading(true);

        const response = await getReportingDashboardData(appliedFilters);

        setData(response);
      } catch (error) {
        console.error("Dashboard Load Error:", error);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    loadDashboard({});
  }, [loadDashboard]);

  return (
    <div
      style={{
        display: "flex",
        height: "100vh",
        width: "100vw",
        background: theme.colors.background,
        color: theme.colors.textPrimary,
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
          background: theme.colors.surface,
          borderRight: `1px solid ${theme.colors.border}`,
          flexShrink: 0,
          zIndex: 20,
        }}
      >
        <Sidebar isExpanded={isSidebarExpanded} />
      </aside>

      <main
        style={{
          height: "100vh",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          minWidth: 0,
        }}
      >
        <Topbar
          isSidebarVisible={isSidebarExpanded}
          onToggleSidebar={() => setSidebarExpanded((prev) => !prev)}
        />

        <section
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "18px 22px 28px",
            background: isDark
              ? "radial-gradient(circle at top left, rgba(17,193,202,0.09), transparent 30%), linear-gradient(180deg, #071120 0%, #06101d 100%)"
              : "linear-gradient(180deg, #f8fafc 0%, #eef4fb 100%)",
          }}
        >
          <div
            style={{
              marginBottom: 18,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: 12,
            }}
          >
            <div>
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
                  margin: "4px 0 0",
                  color: theme.colors.textSecondary,
                  fontSize: 13,
                }}
              ></p>
            </div>

            {loading && (
              <div
                style={{
                  fontSize: 12,
                  color: theme.colors.primary,
                  fontWeight: 700,
                  padding: "8px 12px",
                  borderRadius: 999,
                  border: `1px solid ${theme.colors.border}`,
                  background: isDark
                    ? "rgba(17,193,202,0.08)"
                    : "rgba(255,255,255,0.8)",
                }}
              >
                Syncing...
              </div>
            )}
          </div>

          <FilterBar
            filters={filters}
            onApplyFilters={(newFilters) => {
              setFilters(newFilters);
              loadDashboard(newFilters);
            }}
            onRefresh={() => loadDashboard(filters)}
          />

          {!data ? (
            <div
              style={{
                height: 360,
                borderRadius: 16,
                border: `1px solid ${theme.colors.border}`,
                background: theme.colors.surface,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: theme.colors.textSecondary,
                fontWeight: 700,
              }}
            >
              Loading Reporting Dashboard...
            </div>
          ) : (
            <>
              <SummaryCards cards={data.summaryCards} />
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns:
                    "minmax(280px, 1.1fr) minmax(280px, 1fr) minmax(420px, 1.7fr)",
                  gap: 14,
                  marginBottom: 14,
                }}
              >
                <ModuleAlerts data={data.moduleAlerts} />
                <SeverityChart data={data.severityData} />
                <AlertTrend data={data.trendData} />
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns:
                    "minmax(520px, 1.45fr) minmax(360px, 1fr)",
                  gap: 14,
                  marginBottom: 14,
                }}
              >
                <AlertFeed data={data.alertFeed} />
                <ReportsList data={data.reports} />
              </div>
              <MissionOverview data={data.missions} />
              <ExportPanel />
            </>
          )}
        </section>
      </main>
    </div>
  );
}

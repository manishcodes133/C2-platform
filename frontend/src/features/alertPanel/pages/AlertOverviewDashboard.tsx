import { useEffect, useState, useContext } from "react";

import { ThemeContext } from "../../../context/ThemeContext";

// REPORTS MODULE (REUSED - DO NOT DUPLICATE)
import ModuleAlerts from "../../reporting/components/ModuleAlerts";
import SeverityChart from "../../reporting/components/SeverityChart";
import AlertTrend from "../../reporting/components/AlertTrend";
import AlertFeed from "../../reporting/components/AlertFeed";

import type { ReportingDashboardResponse } from "../../reporting/types/reporting.types";
import {
  getReportingDashboardData,
  getAlertTrendData,
  getAssetCount,
} from "../../reporting/services/reportingApi";

// import { getReportingDashboardData } from "../../reporting/services/reportingApi";
// import { getAssetCount } from "../services/alertApi";

// ALERT MODULE
import MetricsBar from "../components/MetricsBar";
import SOCMapView from "../components/SOCMapView";
import AlertLocationTable from "../components/AlertLocationTable";

import { useAlertStore } from "../store/alertStore";

/* ================= THEME ================= */

function getUI(isDark: boolean) {
  return {
    bg: isDark ? "#070B14" : "#f4f7fb",
    panel: isDark ? "rgba(255,255,255,0.04)" : "#ffffff",
    panelBorder: isDark ? "rgba(0,229,255,0.15)" : "rgba(15,23,42,0.12)",
    text: isDark ? "#e5eefc" : "#0f172a",
    muted: isDark ? "#94a3b8" : "#475569",
    accent: "#00e5ff",
  };
}

function StatusCard({
  label,
  value,
  color,
}: {
  label: string;
  value: string | number;
  color: string;
}) {
  return (
    <div
      style={{
        padding: 14,
        borderRadius: 14,
        background: "rgba(255,255,255,.03)",
        border: "1px solid rgba(255,255,255,.08)",
      }}
    >
      <div
        style={{
          fontSize: 12,
          color: "#94a3b8",
          marginBottom: 6,
        }}
      >
        {label}
      </div>

      <div
        style={{
          color,
          fontWeight: 700,
          fontSize: 22,
        }}
      >
        {value}
      </div>
    </div>
  );
}

/* ================= COMPONENT ================= */

export default function AlertOverviewDashboard() {
  const theme = useContext(ThemeContext);

  const isDark =
    theme && typeof theme === "object" && "mode" in theme
      ? theme.mode !== "light"
      : true;

  const ui = getUI(isDark);

  const alerts = useAlertStore((s) => s.alerts) || [];

  const cardStyle: React.CSSProperties = {
    background: ui.panel,
    border: `1px solid ${ui.panelBorder}`,
    borderRadius: 18,
    backdropFilter: "blur(14px)",

    display: "flex",
    flexDirection: "column",

    height: 420, // fixed height
    minHeight: 420,
    maxHeight: 420,

    overflow: "hidden",
  };

  const cardContentStyle: React.CSSProperties = {
    flex: 1,
    overflowY: "auto",
    overflowX: "hidden",
    padding: 8,
  };

  const [dashboard, setDashboard] =
  useState<ReportingDashboardResponse | null>(null);

const [trendData, setTrendData] = useState([]);

const [assetCount, setAssetCount] = useState(0);

  useEffect(() => {
  const loadDashboard = async () => {
    try {
      const [
        dashboardData,
        trend,
        assetData,
      ] = await Promise.all([
        getReportingDashboardData(),
        getAlertTrendData(),
        getAssetCount(),
      ]);

      console.log(
        "REPORT DASHBOARD DATA",
        dashboardData
      );

      console.log(
        "ALERT TREND DATA",
        trend
      );

      console.log(
        "ASSET COUNT DATA",
        assetData
      );

      setDashboard(dashboardData);

      setTrendData(
        Array.isArray(trend)
          ? trend
          : trend?.data || []
      );

      setAssetCount(
        assetData?.total_assets || 0
      );
    } catch (error) {
      console.error(
        "Failed to load dashboard",
        error
      );
    }
  };

  loadDashboard();
}, []);

  return (
    <div
      style={{
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 16,
        height: "100%",
        overflow: "auto",
        background: ui.bg,
      }}
    >
      {/* ================= METRICS ================= */}
      <MetricsBar />

      {/* ================= ROW 1 ================= */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, 1fr)",
          gridAutoRows: "420px",
          alignItems: "stretch",
          gap: 16,
        }}
      >
        <div style={cardStyle}>
          <div style={cardContentStyle}>
            <ModuleAlerts data={dashboard?.moduleAlerts ?? []} />
          </div>
        </div>

        <div style={cardStyle}>
          <div style={cardContentStyle}>
            <AlertTrend data={trendData} />
          </div>
        </div>

        <div style={cardStyle}>
          <AlertLocationTable alerts={alerts} />
        </div>
      </div>

      {/* ================= ROW 2 ================= */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gridAutoRows: "420px",
          gap: 16,
        }}
      >
        <div style={cardStyle}>
          <div style={cardContentStyle}>
            <AlertFeed data={dashboard?.alertFeed ?? []} />
          </div>
        </div>

        <div style={{ ...cardStyle, height: 420 }}>
          <SOCMapView alerts={alerts} />
        </div>
      </div>

      {/* ================= ROW 3 ================= */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gridAutoRows: "420px",
          alignItems: "stretch",
          gap: 16,
        }}
      >
        <div style={cardStyle}>
          <div style={cardContentStyle}>
            <SeverityChart data={dashboard?.severityData ?? []} />
          </div>
        </div>

{/* Overview */}
        <div
          style={{
            padding: 20,
            borderRadius: 18,

            background: isDark
              ? `
      linear-gradient(
        135deg,
        rgba(0,229,255,.12),
        rgba(0,229,255,.02)
      )
    `
              : `
      linear-gradient(
        135deg,
        rgba(0,229,255,.08),
        rgba(255,255,255,.95)
      )
    `,

            border: "1px solid rgba(0,229,255,.18)",

            boxShadow: `
      0 0 30px rgba(0,229,255,.08),
      inset 0 0 25px rgba(0,229,255,.03)
    `,
          }}
        >
          <div
            style={{
              color: ui.muted,
              fontSize: 13,
              marginBottom: 8,
            }}
          >
            Total Assets
          </div>

          <div
            style={{
              fontSize: 48,
              fontWeight: 800,
              color: "#00e5ff",
            }}
          >
            {assetCount}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ================= SMALL COMPONENT ================= */

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div
      style={{
        padding: 12,
        borderRadius: 14,
        background: "rgba(255,255,255,0.03)",
        border: "1px solid rgba(0,229,255,0.12)",
      }}
    >
      <div
        style={{
          fontSize: 12,
          color: "#94a3b8",
        }}
      >
        {label}
      </div>

      <div
        style={{
          fontSize: 22,
          fontWeight: 700,
          color: "#00e5ff",
        }}
      >
        {value}
      </div>
    </div>
  );
}

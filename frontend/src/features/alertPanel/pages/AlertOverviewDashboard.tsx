import { useEffect, useState, useContext, useMemo } from "react";

import { ThemeContext } from "../../../context/ThemeContext";

// REPORTS MODULE (REUSED - DO NOT DUPLICATE)
import ModuleAlerts from "../../reporting/components/ModuleAlerts";
import SeverityChart from "../../reporting/components/SeverityChart";
import AlertTrend from "../../reporting/components/AlertTrend";
import AlertFeed from "../../reporting/components/AlertFeed";
import SOCMiniMapView from "../components/SOCMiniMapView";

import type { ReportingDashboardResponse } from "../../reporting/types/reporting.types";
import {
  getReportingDashboardData,
  getAlertTrendData,
  getAssets,
} from "../../reporting/services/reportingApi";

// import { getReportingDashboardData } from "../../reporting/services/reportingApi";
// import { getAssetCount } from "../services/alertApi";

// ALERT MODULE
import MetricsBar from "../components/MetricsBar";
import SOCMapView from "../components/SOCMapView";
import AlertLocationTable from "../components/AlertLocationTable";

import { useAlertStore } from "../store/alertStore";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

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

  const [dashboard, setDashboard] = useState<ReportingDashboardResponse | null>(
    null,
  );

  const [trendData, setTrendData] = useState([]);

  const [assets, setAssets] = useState<any[]>([]);

  const assetCount = assets.length;

  const assetsByType = assets.reduce(
    (acc, asset) => {
      acc[asset.type] = (acc[asset.type] || 0) + 1;
      return acc;
    },
    {} as Record<string, number>,
  );

  const assetsByStatus = assets.reduce(
    (acc, asset) => {
      acc[asset.status] = (acc[asset.status] || 0) + 1;
      return acc;
    },
    {} as Record<string, number>,
  );

  const activeAssets = assets.filter(
    (asset) => asset.status === "ACTIVE",
  ).length;

  useEffect(() => {
    const loadDashboard = async () => {
      try {
        const [dashboardData, trend, assetsData] = await Promise.all([
          getReportingDashboardData(),
          getAlertTrendData(),
          getAssets(),
        ]);

        setAssets(assetsData);

        setAssets(assetsData);

        console.log("REPORT DASHBOARD DATA", dashboardData);

        console.log("ALERT TREND DATA", trend);

        console.log("ASSET COUNT DATA", assetsData);

        setDashboard(dashboardData);

        setTrendData(Array.isArray(trend) ? trend : trend?.data || []);

        setAssets(assetsData);
      } catch (error) {
        console.error("Failed to load dashboard", error);
      }
    };

    loadDashboard();
  }, []);

  const assetChartData = Object.values(
    assets.reduce((acc: any, asset: any) => {
      const type = asset.type || "UNKNOWN";

      if (!acc[type]) {
        acc[type] = {
          name: type.replaceAll("_", " "),
          value: 0,
        };
      }

      acc[type].value++;

      return acc;
    }, {}),
  );

  const assetTypeData = assets.reduce((acc: any[], asset) => {
    const existing = acc.find((x) => x.name === asset.type);

    if (existing) {
      existing.value++;
    } else {
      acc.push({
        name: asset.type.replaceAll("_", " "),
        value: 1,
      });
    }

    return acc;
  }, []);

  const statusData = assets.reduce((acc: any[], asset) => {
    const existing = acc.find((x) => x.name === asset.status);

    if (existing) {
      existing.value++;
    } else {
      acc.push({
        name: asset.status,
        value: 1,
      });
    }

    return acc;
  }, []);

 const COLORS = [
  "#00C2FF",
  "#00FF85",
  "#FFD60A",
  "#FF453A",
  "#5E81FF",
  "#7C3AED",
  "#06B6D4",
];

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
        width: "100%",
        boxSizing: "border-box",
      }}
    >
      {/* ================= TOP METRICS ================= */}

      {/* ================= ROW 1 ================= */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr 1fr",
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
          <SOCMiniMapView alerts={alerts} />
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
            ...cardStyle,
            padding: 20,
          }}
        >
          <div
            style={{
              color: ui.text,
              fontWeight: 700,
              fontSize: 18,
              marginBottom: 18,
            }}
          >
            Assets Counts by Type
          </div>

     <ResponsiveContainer width="100%" height={320}>
  <BarChart
    data={assetChartData}
    layout="vertical"
    margin={{
      top: 10,
      right: 20,
      left: 20,
      bottom: 10,
    }}
  >
    <CartesianGrid
      strokeDasharray="3 3"
      stroke={isDark ? "#334155" : "#E2E8F0"}
    />

    <XAxis
      type="number"
     stroke={ui.muted}
tick={{ fill: ui.muted }}
    />

    <YAxis
      type="category"
      dataKey="name"
     stroke={ui.muted}
tick={{ fill: ui.muted }}
      width={110}
    />

    <Tooltip />

    <Bar
      dataKey="value"
      radius={[0, 8, 8, 0]}
    >
      {assetChartData.map((_, index) => (
        <Cell
          key={index}
          fill={COLORS[index % COLORS.length]}
        />
      ))}
    </Bar>
  </BarChart>
</ResponsiveContainer>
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

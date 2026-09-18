import { useEffect, useState, useContext, useMemo } from "react";

import { ThemeContext } from "../../../context/ThemeContext";
import AppLayout from "../../../components/layout/AppLayout";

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
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  ResponsiveContainer,
  Label,
} from "recharts";

/* ================= THEME ================= */

function getUI(isDark: boolean) {
  return {
    bg: isDark ? "#070B14" : "#f4f7fb",
    panel: isDark ? "rgba(255,255,255,0.04)" : "#ffffff",
    panelBorder: isDark
      ? "rgba(0,229,255,0.15)"
      : "rgba(15,23,42,0.12)",
    surface: isDark ? "#111827" : "#f8fafc",
    text: isDark ? "#e5eefc" : "#0f172a",
    textMuted: isDark ? "#94a3b8" : "#475569",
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

type AssetChartItem = {
  name: string;
  value: number;
};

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

  const assetChartData: AssetChartItem[] = Object.values(
  assets.reduce<Record<string, AssetChartItem>>((acc, asset) => {
    const type = asset.type || "UNKNOWN";

    if (!acc[type]) {
      acc[type] = {
        name: type.replaceAll("_", " "),
        value: 0,
      };
    }

    acc[type].value += 1;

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
const totalAssets = assetChartData.reduce(
  (sum, item) => sum + item.value,
  0,
);

const assetChartDataWithPercent = assetChartData.map((item) => ({
  ...item,
  percentage:
    totalAssets > 0
      ? ((item.value / totalAssets) * 100).toFixed(1)
      : "0.0",
}));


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
    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    gap: 16,
    width: "100%",
    alignItems: "stretch",
  }}
>
  {/* Severity Chart */}
  <div
    style={{
      ...cardStyle,
      minWidth: 0,
      display: "flex",
      flexDirection: "column",
    }}
  >
    <div
      style={{
        ...cardContentStyle,
        flex: 1,
      }}
    >
      <SeverityChart data={dashboard?.severityData ?? []} />
    </div>
  </div>

  {/* Assets by Type */}
{/* Assets by Type */}
<div
  style={{
    ...cardStyle,
    minWidth: 0,
    padding: 20,
    display: "flex",
    flexDirection: "column",
    height: 420,
  }}
>
  {/* Header */}
  <div
    style={{
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: 18,
    }}
  >
    <div
      style={{
        color: ui.text,
        fontWeight: 600,
        fontSize: 16,
      }}
    >
      Assets by Type
    </div>

    <div
      style={{
        background: ui.panel,
        border: `1px solid ${ui.panelBorder}`,
        borderRadius: 10,
        padding: "8px 16px",
        textAlign: "center",
      }}
    >
      <div
        style={{
          fontSize: 11,
          color: ui.textMuted,
          textTransform: "uppercase",
        }}
      >
        Total Assets
      </div>

      <div
        style={{
          fontSize: 22,
          fontWeight: 700,
          color: ui.text,
        }}
      >
        {totalAssets}
      </div>
    </div>
  </div>

  {/* Body */}
  <div
    style={{
      display: "flex",
      gap: 24,
      flex: 1,
      minHeight: 0,
    }}
  >
    {/* Left - Donut Chart */}
    <div
      style={{
        flex: "0 0 42%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={assetChartDataWithPercent}
            dataKey="value"
            nameKey="name"
            cx="50%"
            cy="50%"
            innerRadius={60}
            outerRadius={90}
            paddingAngle={2}
            cornerRadius={8}
          >
            {assetChartDataWithPercent.map((_, index) => (
              <Cell
                key={index}
                fill={COLORS[index % COLORS.length]}
              />
            ))}

            <Label
              position="center"
              content={() => (
                <text
                  x="50%"
                  y="50%"
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  <tspan
                    x="50%"
                    dy="-0.2em"
                    style={{
                      fontSize: 24,
                      fontWeight: 700,
                      fill: ui.text,
                    }}
                  >
                    {totalAssets}
                  </tspan>

                  <tspan
                    x="50%"
                    dy="1.7em"
                    style={{
                      fontSize: 12,
                      fill: ui.textMuted,
                    }}
                  >
                    Assets
                  </tspan>
                </text>
              )}
            />
          </Pie>

          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;

              const item = payload[0].payload;

              return (
                <div
                  style={{
                    background: ui.panel,
                    border: `1px solid ${ui.panelBorder}`,
                    borderRadius: 8,
                    padding: 12,
                    color: ui.text,
                  }}
                >
                  <strong>{item.name}</strong>

                  <div>Count : {item.value}</div>

                  <div>Percentage : {item.percentage}%</div>
                </div>
              );
            }}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>

    {/* Right - Table */}
    <div
      style={{
        flex: 1,
        border: `1px solid ${ui.panelBorder}`,
        borderRadius: 10,
        overflow: "hidden",
        background: ui.panel,
      }}
    >
      {/* Fixed Header */}
      <table
        style={{
          width: "100%",
          borderCollapse: "collapse",
        }}
      >
        <thead
          style={{
            background: ui.surface,
            position: "sticky",
            top: 0,
            zIndex: 2,
          }}
        >
          <tr>
            <th
              style={{
                padding: 12,
                textAlign: "left",
                color: ui.text,
              }}
            >
              Asset Type
            </th>

            <th
              style={{
                padding: 12,
                textAlign: "center",
                color: ui.text,
              }}
            >
              Count
            </th>

            <th
              style={{
                padding: 12,
                textAlign: "center",
                color: ui.text,
              }}
            >
              %
            </th>
          </tr>
        </thead>
      </table>

      {/* Scrollable Body */}
      <div
        style={{
          maxHeight: 255,
          overflowY: "auto",
        }}
      >
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
          }}
        >
          <tbody>
            {assetChartDataWithPercent.map((item, index) => (
              <tr
                key={item.name}
                style={{
                  borderTop: `1px solid ${ui.panelBorder}`,
                }}
              >
                <td
                  style={{
                    padding: 12,
                    color: ui.text,
                  }}
                >
                  <span
                    style={{
                      display: "inline-block",
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      background: COLORS[index % COLORS.length],
                      marginRight: 8,
                    }}
                  />

                  {item.name}
                </td>

                <td
                  style={{
                    padding: 12,
                    textAlign: "center",
                    fontWeight: 600,
                    color: ui.text,
                  }}
                >
                  {item.value}
                </td>

                <td
                  style={{
                    padding: 12,
                    textAlign: "center",
                    color: ui.textMuted,
                  }}
                >
                  {item.percentage}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  </div>
</div>

  {/* System Health */}
<div
  style={{
    ...cardStyle,
    minWidth: 0,
    padding: "20px 22px",
    display: "flex",
    flexDirection: "column",
  }}
>
  {/* Header */}
  <div
    style={{
      color: ui.text,
      fontWeight: 700,
      fontSize: 16,
      marginBottom: 22,
      paddingBottom: 12,
      borderBottom: `1px solid ${ui.panelBorder}`,
    }}
  >
    System Health
  </div>

  {/* Status Items */}
  <div
    style={{
      flex: 1,
      display: "flex",
      flexDirection: "column",
      justifyContent: "space-evenly",
      gap: 14,
    }}
  >
    {[
      {
        label: "API Services",
        value: "Online",
        color: "#22C55E",
      },
      {
        label: "Database",
        value: "Healthy",
        color: "#3B82F6",
      },
      {
        label: "Message Queue",
        value: "Running",
        color: "#F59E0B",
      },
      {
        label: "Storage",
        value: "Available",
        color: "#10B981",
      },
      {
        label: "System Load",
        value: "32%",
        color: "#06B6D4",
      },
    ].map((item, index) => (
      <div
        key={item.label}
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "8px 0",
          borderBottom:
            index !== 4
              ? `1px solid ${ui.panelBorder}`
              : "none",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
          }}
        >
          <div
            style={{
              width: 10,
              height: 10,
              borderRadius: "50%",
              background: item.color,
              boxShadow: `0 0 8px ${item.color}`,
            }}
          />

          <span
            style={{
              color: ui.text,
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            {item.label}
          </span>
        </div>

        <span
          style={{
            color: item.color,
            fontWeight: 700,
            fontSize: 13,
          }}
        >
          {item.value}
        </span>
      </div>
    ))}
  </div>
</div>
</div>
      </div>
    // </AppLayout>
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

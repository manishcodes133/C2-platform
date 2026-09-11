import React from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from "recharts";
import { GraphData } from "../services/intelliSearchApi";
import { useTheme } from "../../../context/ThemeContext";
import { BarChart3, TrendingUp } from "lucide-react";

interface IntelliAlertGraphProps {
  graphData: GraphData;
}

export const IntelliAlertGraph: React.FC<IntelliAlertGraphProps> = ({ graphData }) => {
  const { mode } = useTheme();
  const isDark = mode === "dark";

  if (!graphData || !graphData.data || graphData.data.length === 0) {
    return (
      <div
        style={{
          marginTop: 12,
          padding: "16px",
          borderRadius: 8,
          background: isDark ? "rgba(6, 12, 24, 0.7)" : "#f8fafc",
          border: isDark ? "1px solid rgba(17, 193, 202, 0.2)" : "1px solid #e2e8f0",
          color: isDark ? "#94a3b8" : "#64748b",
          fontSize: 12,
          textAlign: "center",
        }}
      >
        No graph data points available for this query.
      </div>
    );
  }

  const textColor = isDark ? "#cbd5e1" : "#334155";
  const gridColor = isDark ? "rgba(255, 255, 255, 0.08)" : "#e2e8f0";
  const tooltipBg = isDark ? "#0f172a" : "#ffffff";
  const tooltipBorder = isDark ? "rgba(17, 193, 202, 0.3)" : "rgba(17, 193, 202, 0.4)";

  const isTimeGraph = graphData.graph_type === "time";
  const isCameraGraph = graphData.graph_type === "camera";

  const defaultBarColor = "#11c1ca";

  return (
    <div
      style={{
        marginTop: 12,
        borderRadius: 12,
        overflow: "hidden",
        border: isDark ? "1px solid rgba(17, 193, 202, 0.3)" : "1px solid rgba(17, 193, 202, 0.35)",
        background: isDark ? "#060c18" : "#ffffff",
        boxShadow: isDark ? "0 4px 20px rgba(0,0,0,0.4)" : "0 4px 14px rgba(0,0,0,0.06)",
      }}
    >
      {/* Header Bar */}
      <div
        style={{
          padding: "8px 14px",
          background: isDark
            ? "linear-gradient(90deg, rgba(15, 23, 42, 0.95) 0%, rgba(10, 16, 30, 0.95) 100%)"
            : "linear-gradient(90deg, #f8fafc 0%, #f1f5f9 100%)",
          borderBottom: isDark ? "1px solid rgba(17, 193, 202, 0.2)" : "1px solid rgba(17, 193, 202, 0.25)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: 11,
          fontWeight: 600,
          color: isDark ? "#cbd5e1" : "#334155",
        }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 6, color: "#11c1ca" }}>
          {isTimeGraph ? <TrendingUp size={13} /> : <BarChart3 size={13} />}
          <span>INTELL-I ANALYTICS • {graphData.title.toUpperCase()}</span>
        </span>
        <span style={{ fontSize: 11, color: isDark ? "#94a3b8" : "#64748b" }}>
          <strong style={{ color: "#11c1ca" }}>{graphData.total}</strong> total matching in DB
        </span>
      </div>

      {/* Chart Container */}
      <div style={{ height: 250, width: "100%", padding: "14px 12px 10px 4px" }}>
        <ResponsiveContainer width="100%" height="100%">
          {isTimeGraph ? (
            <LineChart data={graphData.data} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis dataKey="label" stroke={textColor} fontSize={10} tickLine={false} />
              <YAxis stroke={textColor} fontSize={10} tickLine={false} allowDecimals={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: tooltipBg,
                  borderColor: tooltipBorder,
                  borderRadius: 8,
                  fontSize: 11,
                  color: isDark ? "#f8fafc" : "#0f172a",
                }}
              />
              <Line
                type="monotone"
                dataKey="count"
                name="Alerts"
                stroke="#11c1ca"
                strokeWidth={2.5}
                dot={{ r: 4, fill: "#11c1ca" }}
                activeDot={{ r: 6 }}
              />
            </LineChart>
          ) : isCameraGraph ? (
            <BarChart
              layout="vertical"
              data={graphData.data}
              margin={{ top: 10, right: 20, left: 30, bottom: 5 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis type="number" stroke={textColor} fontSize={10} allowDecimals={false} />
              <YAxis type="category" dataKey="label" stroke={textColor} fontSize={10} width={90} tickLine={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: tooltipBg,
                  borderColor: tooltipBorder,
                  borderRadius: 8,
                  fontSize: 11,
                  color: isDark ? "#f8fafc" : "#0f172a",
                }}
              />
              <Bar dataKey="count" name="Alerts" fill="#11c1ca" radius={[0, 4, 4, 0]}>
                {graphData.data.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color || defaultBarColor} />
                ))}
              </Bar>
            </BarChart>
          ) : (
            <BarChart data={graphData.data} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis dataKey="label" stroke={textColor} fontSize={10} tickLine={false} />
              <YAxis stroke={textColor} fontSize={10} tickLine={false} allowDecimals={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: tooltipBg,
                  borderColor: tooltipBorder,
                  borderRadius: 8,
                  fontSize: 11,
                  color: isDark ? "#f8fafc" : "#0f172a",
                }}
              />
              <Bar dataKey="count" name="Alerts" fill="#11c1ca" radius={[4, 4, 0, 0]}>
                {graphData.data.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color || defaultBarColor} />
                ))}
              </Bar>
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
};

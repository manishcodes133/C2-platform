import React from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  AreaChart,
  Area,
  ComposedChart,
  PieChart,
  Pie,
  RadialBarChart,
  RadialBar,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Scatter,
  ZAxis,
  FunnelChart,
  Funnel,
  LabelList,
  Legend,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
  Cell,
} from "recharts";
import { GraphData } from "../services/intelliSearchApi";
import { useTheme } from "../../../context/ThemeContext";
import { BarChart3, TrendingUp, PieChart as PieChartIcon, Radar as RadarIcon } from "lucide-react";
import { IntelliChartCustom, CUSTOM_CHART_TYPES } from "./IntelliChartCustom";

const PALETTE = ["#11c1ca", "#10b981", "#fa8c16", "#ff4d4f", "#8b5cf6", "#f59e0b", "#3b82f6", "#ec4899"];

interface IntelliAlertGraphProps {
  graphData: GraphData;
}

export const IntelliAlertGraph: React.FC<IntelliAlertGraphProps> = ({ graphData }) => {
  const { mode } = useTheme();
  const isDark = mode === "dark";

  const hasAnyData = Boolean(
    graphData &&
      ((graphData.data && graphData.data.length > 0) ||
        (graphData.series && graphData.series.length > 0) ||
        (graphData.points && graphData.points.length > 0) ||
        (graphData.nodes && graphData.nodes.length > 0) ||
        graphData.hierarchy),
  );

  if (!hasAnyData) {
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
  const tooltipStyle = {
    backgroundColor: tooltipBg,
    borderColor: tooltipBorder,
    borderRadius: 8,
    fontSize: 11,
    color: isDark ? "#f8fafc" : "#0f172a",
  };
  const defaultBarColor = "#11c1ca";
  const data = graphData.data || [];

  const chartType = graphData.chart_type || (graphData.graph_type === "time" ? "line_chart" : "column_chart");

  const headerIcon = chartType.includes("pie") || chartType.includes("donut")
    ? <PieChartIcon size={13} />
    : chartType.includes("radar")
      ? <RadarIcon size={13} />
      : chartType.includes("line") || chartType.includes("area") || chartType.includes("bump")
        ? <TrendingUp size={13} />
        : <BarChart3 size={13} />;

  const isCustom = CUSTOM_CHART_TYPES.has(chartType);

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
          {headerIcon}
          <span>INTELL-I ANALYTICS • {graphData.title.toUpperCase()}</span>
        </span>
        <span style={{ fontSize: 11, color: isDark ? "#94a3b8" : "#64748b" }}>
          <strong style={{ color: "#11c1ca" }}>{graphData.total}</strong> total matching in DB
        </span>
      </div>

      {/* Chart Container */}
      <div style={{ height: isCustom ? "auto" : 250, width: "100%", padding: isCustom ? "14px" : "14px 12px 10px 4px" }}>
        {isCustom ? (
          <IntelliChartCustom graphData={graphData} chartType={chartType} isDark={isDark} />
        ) : (
          <ResponsiveContainer width="100%" height={250}>
            {renderRecharts(chartType, graphData, data, { textColor, gridColor, tooltipStyle, defaultBarColor })}
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
};

function renderRecharts(
  chartType: string,
  graphData: GraphData,
  data: GraphData["data"],
  theme: { textColor: string; gridColor: string; tooltipStyle: React.CSSProperties; defaultBarColor: string },
): React.ReactElement {
  const { textColor, gridColor, tooltipStyle, defaultBarColor } = theme;
  const series = graphData.series || [];

  switch (chartType) {
    // ─── RADIAL FAMILY ────────────────────────────────────────────────
    case "pie_chart":
    case "donut_chart":
    case "semi_circle_donut_chart": {
      const isSemi = chartType === "semi_circle_donut_chart";
      return (
        <PieChart margin={{ top: 10, right: 10, left: 10, bottom: 5 }}>
          <Pie
            data={data}
            dataKey="count"
            nameKey="label"
            cx="50%"
            cy={isSemi ? "80%" : "50%"}
            startAngle={isSemi ? 180 : 90}
            endAngle={isSemi ? 0 : 450}
            innerRadius={chartType === "pie_chart" ? 0 : 55}
            outerRadius={90}
            paddingAngle={2}
          >
            {data.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.color || PALETTE[index % PALETTE.length]} />
            ))}
          </Pie>
          <Legend verticalAlign="middle" align="right" layout="vertical" wrapperStyle={{ fontSize: 11, color: textColor }} />
          <Tooltip contentStyle={tooltipStyle} />
        </PieChart>
      );
    }
    case "nightingale_chart":
    case "radial_bar_chart":
    case "radial_histogram":
      return (
        <RadialBarChart
          data={data.map((d, i) => ({ ...d, fill: d.color || PALETTE[i % PALETTE.length] }))}
          innerRadius="15%"
          outerRadius="90%"
          startAngle={180}
          endAngle={-180}
        >
          <RadialBar dataKey="count" background label={{ position: "insideStart", fill: "#fff", fontSize: 10 }} />
          <Legend verticalAlign="middle" align="right" layout="vertical" wrapperStyle={{ fontSize: 11, color: textColor }} />
          <Tooltip contentStyle={tooltipStyle} />
        </RadialBarChart>
      );
    case "circular_gauge": {
      const value = data[0]?.count || 0;
      const rest = data[1]?.count || 0;
      const pct = value + rest > 0 ? Math.round((value / (value + rest)) * 100) : 0;
      return (
        <PieChart margin={{ top: 10, right: 10, left: 10, bottom: 5 }}>
          <Pie data={data} dataKey="count" nameKey="label" cx="50%" cy="85%" startAngle={180} endAngle={0} innerRadius={70} outerRadius={100}>
            {data.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.color || (index === 0 ? "#ff4d4f" : "#1e293b")} />
            ))}
          </Pie>
          <text x="50%" y="80%" textAnchor="middle" fill={textColor} fontSize={22} fontWeight={700}>{pct}%</text>
          <Tooltip contentStyle={tooltipStyle} />
        </PieChart>
      );
    }
    case "funnel_chart":
    case "pyramid_chart": {
      const ordered = chartType === "pyramid_chart" ? [...data].reverse() : data;
      return (
        <FunnelChart>
          <Tooltip contentStyle={tooltipStyle} />
          <Funnel dataKey="count" data={ordered} isAnimationActive={false}>
            <LabelList position="right" dataKey="label" fill={textColor} fontSize={11} />
            {ordered.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.color || PALETTE[index % PALETTE.length]} />
            ))}
          </Funnel>
        </FunnelChart>
      );
    }
    case "radar_chart": {
      const radarSeries = series.length > 0 ? series : [{ name: "Alerts", data: data.map((d) => ({ label: d.label, count: d.count })) }];
      const axes = radarSeries[0]?.data.map((d) => d.label) || [];
      const merged = axes.map((axis) => {
        const row: Record<string, string | number> = { axis };
        radarSeries.forEach((s) => {
          row[s.name] = s.data.find((d) => d.label === axis)?.count ?? 0;
        });
        return row;
      });
      return (
        <RadarChart data={merged} outerRadius="75%">
          <PolarGrid stroke={gridColor} />
          <PolarAngleAxis dataKey="axis" stroke={textColor} fontSize={10} />
          <PolarRadiusAxis stroke={textColor} fontSize={9} allowDecimals={false} />
          {radarSeries.map((s, i) => (
            <Radar key={s.name} name={s.name} dataKey={s.name} stroke={PALETTE[i % PALETTE.length]} fill={PALETTE[i % PALETTE.length]} fillOpacity={0.35} />
          ))}
          <Legend wrapperStyle={{ fontSize: 11, color: textColor }} />
          <Tooltip contentStyle={tooltipStyle} />
        </RadarChart>
      );
    }

    // ─── SCATTER FAMILY ───────────────────────────────────────────────
    case "scatter_plot":
    case "bubble_chart":
    case "connected_scatter_plot":
    case "categorical_scatter_plot":
    case "quadrant_chart":
    case "strip_plot":
    case "jitter_plot":
    case "beeswarm_chart": {
      const points = (graphData.points || []).map((p, i) => ({
        ...p,
        y: chartType === "strip_plot" ? 0 : chartType === "jitter_plot" || chartType === "beeswarm_chart" ? (i % 5) - 2 : p.y,
      }));
      const avgX = points.length ? points.reduce((s, p) => s + p.x, 0) / points.length : 0;
      const avgY = points.length ? points.reduce((s, p) => s + p.y, 0) / points.length : 0;
      return (
        <ComposedChart margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
          <XAxis type="number" dataKey="x" name={graphData.x_label || "X"} stroke={textColor} fontSize={10} />
          <YAxis type="number" dataKey="y" name={graphData.y_label || "Y"} stroke={textColor} fontSize={10} allowDecimals={false} />
          {chartType === "bubble_chart" && <ZAxis type="number" dataKey="z" range={[40, 300]} />}
          <Tooltip cursor={{ strokeDasharray: "3 3" }} contentStyle={tooltipStyle} />
          {chartType === "quadrant_chart" && <ReferenceLine x={avgX} stroke={gridColor} />}
          {chartType === "quadrant_chart" && <ReferenceLine y={avgY} stroke={gridColor} />}
          {chartType === "connected_scatter_plot" && (
            <Line data={[...points].sort((a, b) => a.x - b.x)} dataKey="y" stroke="#11c1ca" strokeWidth={1.5} dot={false} />
          )}
          <Scatter data={points} fill="#11c1ca">
            {points.map((p, i) => (
              <Cell key={`cell-${i}`} fill={p.color || PALETTE[i % PALETTE.length]} />
            ))}
          </Scatter>
        </ComposedChart>
      );
    }

    // ─── CARTESIAN FAMILY ─────────────────────────────────────────────
    case "bar_chart":
      return (
        <BarChart layout="vertical" data={data} margin={{ top: 10, right: 20, left: 30, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
          <XAxis type="number" stroke={textColor} fontSize={10} allowDecimals={false} />
          <YAxis type="category" dataKey="label" stroke={textColor} fontSize={10} width={90} tickLine={false} />
          <Tooltip contentStyle={tooltipStyle} />
          <Bar dataKey="count" name="Alerts" fill="#11c1ca" radius={[0, 4, 4, 0]}>
            {data.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.color || defaultBarColor} />
            ))}
          </Bar>
        </BarChart>
      );
    case "grouped_bar_chart":
    case "stacked_bar_chart":
    case "population_pyramid": {
      const isStacked = chartType !== "grouped_bar_chart";
      const cats = series[0]?.data.map((d) => d.label) || data.map((d) => d.label);
      const merged = cats.map((label) => {
        const row: Record<string, string | number> = { label };
        series.forEach((s) => {
          const v = s.data.find((d) => d.label === label)?.count ?? 0;
          row[s.name] = chartType === "population_pyramid" && series.indexOf(s) === 0 ? -v : v;
        });
        return row;
      });
      return (
        <BarChart data={merged} layout={chartType === "population_pyramid" ? "vertical" : "horizontal"} margin={{ top: 10, right: 20, left: chartType === "population_pyramid" ? 40 : 0, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
          {chartType === "population_pyramid" ? (
            <>
              <XAxis type="number" stroke={textColor} fontSize={10} allowDecimals={false} />
              <YAxis type="category" dataKey="label" stroke={textColor} fontSize={10} width={80} />
            </>
          ) : (
            <>
              <XAxis dataKey="label" stroke={textColor} fontSize={10} tickLine={false} />
              <YAxis stroke={textColor} fontSize={10} tickLine={false} allowDecimals={false} />
            </>
          )}
          <Tooltip contentStyle={tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: 11, color: textColor }} />
          {series.map((s, i) => (
            <Bar key={s.name} dataKey={s.name} name={s.name} stackId={isStacked ? "stack" : undefined} fill={PALETTE[i % PALETTE.length]} radius={[3, 3, 0, 0]} />
          ))}
        </BarChart>
      );
    }
    case "diverging_bar_chart":
      return (
        <BarChart data={data} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
          <XAxis dataKey="label" stroke={textColor} fontSize={10} tickLine={false} />
          <YAxis stroke={textColor} fontSize={10} tickLine={false} allowDecimals={false} />
          <ReferenceLine y={0} stroke={gridColor} />
          <Tooltip contentStyle={tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: 11, color: textColor }} />
          <Bar dataKey="count" name="Resolved" fill="#10b981" radius={[3, 3, 0, 0]} />
          <Bar dataKey="value2" name="Unresolved" fill="#ff4d4f" radius={[0, 0, 3, 3]} />
        </BarChart>
      );
    case "waterfall_chart": {
      let running = 0;
      const wf = data.map((d) => {
        const base = running;
        running += d.count;
        return { label: d.label, base, delta: d.count, color: d.color || defaultBarColor };
      });
      return (
        <ComposedChart data={wf} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
          <XAxis dataKey="label" stroke={textColor} fontSize={10} tickLine={false} />
          <YAxis stroke={textColor} fontSize={10} tickLine={false} allowDecimals={false} />
          <Tooltip contentStyle={tooltipStyle} />
          <Bar dataKey="base" stackId="wf" fill="transparent" />
          <Bar dataKey="delta" stackId="wf" radius={[3, 3, 0, 0]}>
            {wf.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.color} />
            ))}
          </Bar>
        </ComposedChart>
      );
    }
    case "line_chart":
    case "spline_chart":
    case "step_line_chart": {
      const curveType = chartType === "spline_chart" ? "natural" : chartType === "step_line_chart" ? "step" : "monotone";
      return (
        <LineChart data={data} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
          <XAxis dataKey="label" stroke={textColor} fontSize={10} tickLine={false} />
          <YAxis stroke={textColor} fontSize={10} tickLine={false} allowDecimals={false} />
          <Tooltip contentStyle={tooltipStyle} />
          <Line type={curveType as "monotone" | "natural" | "step"} dataKey="count" name="Alerts" stroke="#11c1ca" strokeWidth={2.5} dot={{ r: 4, fill: "#11c1ca" }} activeDot={{ r: 6 }} />
        </LineChart>
      );
    }
    case "bump_chart": {
      const cats = series[0]?.data.map((d) => d.label) || [];
      const merged = cats.map((label) => {
        const row: Record<string, string | number> = { label };
        series.forEach((s) => { row[s.name] = s.data.find((d) => d.label === label)?.count ?? 0; });
        return row;
      });
      return (
        <LineChart data={merged} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
          <XAxis dataKey="label" stroke={textColor} fontSize={10} tickLine={false} />
          <YAxis stroke={textColor} fontSize={10} tickLine={false} allowDecimals={false} />
          <Tooltip contentStyle={tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: 11, color: textColor }} />
          {series.map((s, i) => (
            <Line key={s.name} type="monotone" dataKey={s.name} name={s.name} stroke={PALETTE[i % PALETTE.length]} strokeWidth={2} dot={{ r: 3 }} />
          ))}
        </LineChart>
      );
    }
    case "area_chart":
    case "density_plot":
      return (
        <AreaChart data={data} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
          <XAxis dataKey="label" stroke={textColor} fontSize={10} tickLine={false} />
          <YAxis stroke={textColor} fontSize={10} tickLine={false} allowDecimals={false} />
          <Tooltip contentStyle={tooltipStyle} />
          <Area type="natural" dataKey="count" name="Alerts" stroke="#11c1ca" fill="#11c1ca" fillOpacity={0.3} strokeWidth={2} />
        </AreaChart>
      );
    case "stacked_area_chart":
    case "stream_graph":
    case "bump_area_chart": {
      const cats = series[0]?.data.map((d) => d.label) || [];
      const merged = cats.map((label) => {
        const row: Record<string, string | number> = { label };
        series.forEach((s) => { row[s.name] = s.data.find((d) => d.label === label)?.count ?? 0; });
        return row;
      });
      return (
        <AreaChart data={merged} stackOffset={chartType === "stream_graph" ? "silhouette" : "none"} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
          <XAxis dataKey="label" stroke={textColor} fontSize={10} tickLine={false} />
          <YAxis stroke={textColor} fontSize={10} tickLine={false} allowDecimals={false} />
          <Tooltip contentStyle={tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: 11, color: textColor }} />
          {series.map((s, i) => (
            <Area key={s.name} type="monotone" dataKey={s.name} name={s.name} stackId="area" stroke={PALETTE[i % PALETTE.length]} fill={PALETTE[i % PALETTE.length]} fillOpacity={0.55} />
          ))}
        </AreaChart>
      );
    }
    case "histogram":
    case "column_chart":
    default:
      return (
        <BarChart data={data} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
          <XAxis dataKey="label" stroke={textColor} fontSize={10} tickLine={false} />
          <YAxis stroke={textColor} fontSize={10} tickLine={false} allowDecimals={false} />
          <Tooltip contentStyle={tooltipStyle} />
          <Bar dataKey="count" name="Alerts" fill="#11c1ca" radius={[4, 4, 0, 0]}>
            {data.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.color || defaultBarColor} />
            ))}
          </Bar>
        </BarChart>
      );
  }
}

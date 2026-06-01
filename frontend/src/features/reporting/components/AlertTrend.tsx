import { useContext, useMemo } from "react";
import { ThemeContext } from "../../../context/ThemeContext";
import { TrendPoint } from "../types/reporting.types";

export default function AlertTrend({ data = [] }: { data: TrendPoint[] }) {
  const { theme, mode } = useContext(ThemeContext);
  const isDark = mode === "dark";

  const safeData = Array.isArray(data) ? data : [];

  const chartData = safeData.length
    ? safeData
    : [{ time: "-", total: 0, critical: 0 }];

  const maxValue = Math.max(
    ...chartData.map((item) => Math.max(item.total || 0, item.critical || 0)),
    1
  );

  const yScale = useMemo(() => {
    const steps = 4;
    const interval = Math.ceil(maxValue / steps) || 1;

    return Array.from({ length: steps + 1 }, (_, index) => {
      const value = interval * (steps - index);
      const y = 24 + index * 34;

      return { value, y };
    });
  }, [maxValue]);

  const buildPoints = (key: "total" | "critical") => {
    return chartData
      .map((point, index) => {
        const x =
          chartData.length === 1
            ? 80
            : 70 + index * (470 / Math.max(chartData.length - 1, 1));

        const y = 160 - ((point[key] || 0) / maxValue) * 125;

        return `${x},${y}`;
      })
      .join(" ");
  };

  const getPointPosition = (
    point: TrendPoint,
    index: number,
    key: "total" | "critical"
  ) => {
    const x =
      chartData.length === 1
        ? 80
        : 70 + index * (470 / Math.max(chartData.length - 1, 1));

    const y = 160 - ((point[key] || 0) / maxValue) * 125;

    return { x, y };
  };

  const latest = chartData[chartData.length - 1];

  return (
    <div
      style={{
        borderRadius: 16,
        border: `1px solid ${theme.colors.border}`,
        background: isDark
          ? "linear-gradient(180deg, rgba(15,30,48,0.96), rgba(8,20,34,0.96))"
          : theme.colors.surface,
        padding: 16,
        minHeight: 295,
        boxShadow: isDark
          ? "0 18px 45px rgba(0,0,0,0.28)"
          : "0 12px 32px rgba(15,23,42,0.08)",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          marginBottom: 14,
          gap: 12,
          alignItems: "flex-start",
        }}
      >
        <div>
          <div
            style={{
              color: theme.colors.textPrimary,
              fontSize: 15,
              fontWeight: 900,
            }}
          >
            Alerts Over Time
          </div>

          <div
            style={{
              color: theme.colors.textSecondary,
              fontSize: 11,
              marginTop: 4,
            }}
          >
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: 10,
            flexWrap: "wrap",
            justifyContent: "flex-end",
          }}
        >
          <LegendDot color="#3b82f6" label="Total Alerts" />
          <LegendDot color="#ef4444" label="Critical Alerts" />
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "72px 1fr",
          gap: 10,
          alignItems: "stretch",
        }}
      >
        {/* Y AXIS SCALE */}
        <div
          style={{
            height: 205,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "18px 0 26px",
            color: theme.colors.textSecondary,
            fontSize: 10,
            fontWeight: 800,
            textAlign: "right",
          }}
        >
          {yScale.map((tick) => (
            <div key={tick.value}>{tick.value}</div>
          ))}
        </div>

        {/* CHART AREA */}
        <div
          style={{
            height: 205,
            borderRadius: 12,
            background: isDark
              ? "linear-gradient(180deg, rgba(59,130,246,0.16), transparent), repeating-linear-gradient(to right, transparent 0 80px, rgba(148,163,184,0.10) 81px), repeating-linear-gradient(to bottom, transparent 0 42px, rgba(148,163,184,0.10) 43px)"
              : "linear-gradient(180deg, rgba(59,130,246,0.08), transparent), repeating-linear-gradient(to right, transparent 0 80px, rgba(15,23,42,0.08) 81px), repeating-linear-gradient(to bottom, transparent 0 42px, rgba(15,23,42,0.08) 43px)",
            overflow: "hidden",
            position: "relative",
            border: `1px solid ${theme.colors.border}`,
          }}
        >
          <svg
            width="100%"
            height="100%"
            viewBox="0 0 600 205"
            preserveAspectRatio="none"
          >
            {/* AXIS */}
            <line x1="55" y1="22" x2="55" y2="170" stroke="rgba(148,163,184,0.45)" />
            <line x1="55" y1="170" x2="575" y2="170" stroke="rgba(148,163,184,0.45)" />

            {/* GRID LINES */}
            {yScale.map((tick) => (
              <line
                key={tick.value}
                x1="55"
                y1={tick.y}
                x2="575"
                y2={tick.y}
                stroke="rgba(148,163,184,0.18)"
                strokeDasharray="4 6"
              />
            ))}

            {/* TOTAL LINE */}
            <polyline
              points={buildPoints("total")}
              fill="none"
              stroke="#3b82f6"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* CRITICAL LINE */}
            <polyline
              points={buildPoints("critical")}
              fill="none"
              stroke="#ef4444"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* POINT INDICATORS */}
            {chartData.map((point, index) => {
              const total = getPointPosition(point, index, "total");
              const critical = getPointPosition(point, index, "critical");

              return (
                <g key={`${point.time}-${index}`}>
                  <circle cx={total.x} cy={total.y} r="4" fill="#3b82f6" />
                  <circle cx={critical.x} cy={critical.y} r="4" fill="#ef4444" />

                  <text
                    x={total.x}
                    y={total.y - 9}
                    fill="#3b82f6"
                    fontSize="10"
                    textAnchor="middle"
                    fontWeight="800"
                  >
                    {point.total}
                  </text>

                  <text
                    x={critical.x}
                    y={critical.y + 15}
                    fill="#ef4444"
                    fontSize="10"
                    textAnchor="middle"
                    fontWeight="800"
                  >
                    {point.critical}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* X AXIS LABELS */}
      <div
        style={{
          marginLeft: 82,
          display: "flex",
          justifyContent: "space-between",
          gap: 8,
          color: theme.colors.textSecondary,
          fontSize: 10,
          fontWeight: 800,
          paddingTop: 8,
        }}
      >
        {chartData.map((item, index) => (
          <div
            key={`${item.time}-${index}`}
            style={{
              maxWidth: 70,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              textAlign:
                index === 0
                  ? "left"
                  : index === chartData.length - 1
                  ? "right"
                  : "center",
            }}
            title={item.time}
          >
            {item.time}
          </div>
        ))}
      </div>

      {/* KPI INDICATORS */}
      <div
        style={{
          marginTop: 14,
          display: "grid",
          gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
          gap: 10,
        }}
      >
        <MetricBox
          label="Latest Total"
          value={String(latest?.total || 0)}
          color="#3b82f6"
          isDark={isDark}
        />
        <MetricBox
          label="Latest Critical"
          value={String(latest?.critical || 0)}
          color="#ef4444"
          isDark={isDark}
        />
        <MetricBox
          label="Data Points"
          value={String(safeData.length)}
          color="#11C1CA"
          isDark={isDark}
        />
      </div>
    </div>
  );
}

function LegendDot({
  color,
  label,
}: {
  color: string;
  label: string;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        fontSize: 11,
        fontWeight: 800,
        color,
      }}
    >
      <span
        style={{
          width: 9,
          height: 9,
          borderRadius: "50%",
          background: color,
          boxShadow: `0 0 10px ${color}`,
        }}
      />
      {label}
    </div>
  );
}

function MetricBox({
  label,
  value,
  color,
  isDark,
}: {
  label: string;
  value: string;
  color: string;
  isDark: boolean;
}) {
  return (
    <div
      style={{
        borderRadius: 10,
        padding: "10px 12px",
        border: `1px solid ${color}44`,
        background: isDark ? `${color}14` : `${color}10`,
      }}
    >
      <div
        style={{
          color,
          fontSize: 10,
          fontWeight: 900,
          marginBottom: 4,
        }}
      >
        {label}
      </div>

      <div
        style={{
          color,
          fontSize: 18,
          fontWeight: 900,
        }}
      >
        {value}
      </div>
    </div>
  );
}
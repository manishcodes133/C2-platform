import { useContext } from "react";
import { ThemeContext } from "../../../context/ThemeContext";
import { TrendPoint } from "../types/reporting.types";

export default function AlertTrend({ data }: { data: TrendPoint[] }) {
  const { theme, mode } = useContext(ThemeContext);
  const isDark = mode === "dark";

  const maxValue = Math.max(...data.map((item) => item.total), 1);

  const buildPoints = (key: "total" | "critical") => {
    return data
      .map((point, index) => {
        const x = 30 + index * (540 / Math.max(data.length - 1, 1));
        const y = 180 - (point[key] / maxValue) * 140;
        return `${x},${y}`;
      })
      .join(" ");
  };

  return (
    <div
      style={{
        borderRadius: 16,
        border: `1px solid ${theme.colors.border}`,
        background: isDark
          ? "linear-gradient(180deg, rgba(15,30,48,0.96), rgba(8,20,34,0.96))"
          : theme.colors.surface,
        padding: 16,
        minHeight: 260,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          marginBottom: 18,
          gap: 12,
        }}
      >
        <div
          style={{
            color: theme.colors.textPrimary,
            fontSize: 15,
            fontWeight: 800,
          }}
        >
          Alerts Over Time{" "}
          <span style={{ color: theme.colors.textSecondary }}>
            (Last 24 Hours)
          </span>
        </div>

        <div style={{ color: theme.colors.textSecondary, fontSize: 12 }}>
          ◆ Total Alerts &nbsp;&nbsp; ◆ Critical Alerts
        </div>
      </div>

      <div
        style={{
          height: 205,
          borderRadius: 12,
          background: isDark
            ? "linear-gradient(180deg, rgba(59,130,246,0.16), transparent), repeating-linear-gradient(to right, transparent 0 70px, rgba(148,163,184,0.10) 71px), repeating-linear-gradient(to bottom, transparent 0 48px, rgba(148,163,184,0.10) 49px)"
            : "linear-gradient(180deg, rgba(59,130,246,0.08), transparent), repeating-linear-gradient(to right, transparent 0 70px, rgba(15,23,42,0.08) 71px), repeating-linear-gradient(to bottom, transparent 0 48px, rgba(15,23,42,0.08) 49px)",
          overflow: "hidden",
        }}
      >
        <svg
          width="100%"
          height="100%"
          viewBox="0 0 600 205"
          preserveAspectRatio="none"
        >
          <polyline
            points={buildPoints("total")}
            fill="none"
            stroke="#3b82f6"
            strokeWidth="3"
          />
          <polyline
            points={buildPoints("critical")}
            fill="none"
            stroke="#ef4444"
            strokeWidth="3"
          />
        </svg>
      </div>
    </div>
  );
}
import { useContext } from "react";
import { ThemeContext } from "../../../context/ThemeContext";
import { ReportItem, ReportStatus } from "../types/reporting.types";

export default function ReportsList({ data }: { data: ReportItem[] }) {
  const { theme, mode } = useContext(ThemeContext);
  const isDark = mode === "dark";

  return (
   <div
  style={{
    height: "100%",
    display: "flex",
    flexDirection: "column",
    borderRadius: 16,
    border: `1px solid ${theme.colors.border}`,
    background: isDark
      ? "linear-gradient(180deg, rgba(15,30,48,0.96), rgba(8,20,34,0.96))"
      : theme.colors.surface,
    padding: 16,
    overflow: "hidden",
  }}
>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          marginBottom: 12,
        }}
      >
        <div
          style={{
            color: theme.colors.textPrimary,
            fontSize: 15,
            fontWeight: 800,
          }}
        >
          Recent Reports
        </div>

        <button
          style={{
            background: "transparent",
            border: "none",
            color: theme.colors.primary,
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          View all reports →
        </button>
      </div>

<div
  style={{
    display: "grid",
    gap: 10,
    flex: 1,
    overflowY: "auto",
    minHeight: 0,
    paddingRight: 4,
  }}
>        {data.map((report) => (
          <div
            key={report.id}
            style={{
              display: "grid",
              gridTemplateColumns: "1.4fr 0.7fr 1fr 0.7fr",
              gap: 10,
              alignItems: "center",
              padding: "10px 0",
              borderBottom: `1px solid ${theme.colors.border}`,
              fontSize: 12,
              color: theme.colors.textPrimary,
            }}
          >
            <span>{report.name}</span>
            <span style={{ color: theme.colors.textSecondary }}>
              {report.type}
            </span>
            <span style={{ color: theme.colors.textSecondary }}>
              {report.generated}
            </span>
            <ReportBadge status={report.status} />
          </div>
        ))}
      </div>
    </div>
  );
}
function ReportBadge({ status }: { status: ReportStatus }) {
  const statusValue = String(status).toLowerCase();

  const color =
    statusValue === "completed"
      ? "#22c55e"
      : statusValue === "running"
      ? "#f97316"
      : "#ef4444";

  return (
    <span
      style={{
        padding: "5px 9px",
        borderRadius: 8,
        background: `${color}22`,
        color,
        fontWeight: 800,
        width: "fit-content",
      }}
    >
      {status}
    </span>
  );
}
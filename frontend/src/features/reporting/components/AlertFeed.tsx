import { useContext } from "react";
import { ThemeContext } from "../../../context/ThemeContext";
import { AlertFeedItem, Severity } from "../types/reporting.types";
import { useNavigate } from "react-router-dom";

function StatusBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase();

  const statusConfig: Record<
    string,
    {
      bg: string;
      color: string;
      border: string;
      glow: string;
    }
  > = {
    active: {
      bg: "rgba(34,197,94,0.14)",
      color: "#22c55e",
      border: "rgba(34,197,94,0.32)",
      glow: "0 0 12px rgba(34,197,94,0.28)",
    },

    new: {
      bg: "rgba(59,130,246,0.14)",
      color: "#3b82f6",
      border: "rgba(59,130,246,0.32)",
      glow: "0 0 12px rgba(59,130,246,0.28)",
    },

    acknowledged: {
      bg: "rgba(249,115,22,0.14)",
      color: "#f97316",
      border: "rgba(249,115,22,0.32)",
      glow: "0 0 12px rgba(249,115,22,0.28)",
    },

    in_progress: {
      bg: "rgba(168,85,247,0.14)",
      color: "#a855f7",
      border: "rgba(168,85,247,0.32)",
      glow: "0 0 12px rgba(168,85,247,0.28)",
    },

    resolved: {
      bg: "rgba(14,165,233,0.14)",
      color: "#0ea5e9",
      border: "rgba(14,165,233,0.32)",
      glow: "0 0 12px rgba(14,165,233,0.28)",
    },

    closed: {
      bg: "rgba(100,116,139,0.18)",
      color: "#94a3b8",
      border: "rgba(148,163,184,0.30)",
      glow: "0 0 10px rgba(148,163,184,0.20)",
    },

    failed: {
      bg: "rgba(239,68,68,0.14)",
      color: "#ef4444",
      border: "rgba(239,68,68,0.32)",
      glow: "0 0 12px rgba(239,68,68,0.28)",
    },
  };

  const current = statusConfig[normalized] || statusConfig.active;

  return (
    <span
      style={{
        padding: "5px 10px",
        borderRadius: 999,

        background: current.bg,

        color: current.color,

        border: `1px solid ${current.border}`,

        boxShadow: current.glow,

        fontWeight: 800,

        fontSize: 11,

        textTransform: "uppercase",

        letterSpacing: "0.4px",

        display: "inline-flex",
        alignItems: "center",
        gap: 6,
      }}
    >
      <span
        style={{
          width: 6,
          height: 6,
          borderRadius: "50%",
          background: current.color,
        }}
      />

      {status.replace("_", " ")}
    </span>
  );
}

export default function AlertFeed({ data }: { data: AlertFeedItem[] }) {
  const { theme, mode } = useContext(ThemeContext);
  const isDark = mode === "dark";

  const navigate = useNavigate();

  return (
   <div
  style={{
    height: "100%",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    borderRadius: 16,
    border: `1px solid ${theme.colors.border}`,
    background: isDark
      ? "linear-gradient(180deg, rgba(15,30,48,0.96), rgba(8,20,34,0.96))"
      : theme.colors.surface,
    padding: 16,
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
          Unified Alert Feed
        </div>

        <button
            onClick={() => navigate("/operator/alerts")}
          style={{
            background: "transparent",
            border: "none",
            color: theme.colors.primary,
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          View all alerts →
        </button>
      </div>

      <div style={{ flex: 1,
    minHeight: 0,
    overflowY: "auto",
    overflowX: "auto",
 }}>
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            fontSize: 12,
            minWidth: 720,
          }}
        >
          <thead>
            <tr>
              {[
                "Time",
                "Module",
                "Severity",
                "Alert",
                "Source",
                "Sector",
                "Status",
              ].map((heading) => (
                <th
                  key={heading}
                  style={{
                    textAlign: "left",
                    color: theme.colors.textSecondary,
                    padding: "9px 8px",
                    borderBottom: `1px solid ${theme.colors.border}`,
                    textTransform: "uppercase",
                    fontSize: 11,
                  }}
                >
                  {heading}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {data.map((row) => (
              <tr key={row.id}>
                <td style={td(theme)}>{row.time}</td>
                <td style={td(theme)}>{row.module}</td>
                <td style={td(theme)}>
                  <SeverityBadge severity={row.severity} />
                </td>
                <td style={td(theme)}>{row.alert}</td>
                <td style={td(theme)}>{row.source}</td>
                <td style={td(theme)}>{row.sector}</td>
                <td style={td(theme)}>
                  <StatusBadge status={row.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SeverityBadge({ severity }: { severity: Severity }) {
  const colors: Record<Severity, string> = {
    critical: "#ef4444",
    high: "#f97316",
    medium: "#facc15",
    low: "#3b82f6",
  };

  return (
    <span
      style={{
        padding: "4px 8px",
        borderRadius: 7,
        background: `${colors[severity]}22`,
        color: colors[severity],
        fontWeight: 800,
        fontSize: 11,
        textTransform: "capitalize",
      }}
    >
      {severity}
    </span>
  );
}

function td(theme: any): React.CSSProperties {
  return {
    color: theme.colors.textPrimary,
    padding: "10px 8px",
    borderBottom: `1px solid ${theme.colors.border}`,
    whiteSpace: "nowrap",
  };
}

import { useContext } from "react";
import { ThemeContext } from "../../../context/ThemeContext";
import { MissionItem } from "../types/reporting.types";

export default function MissionOverview({ data }: { data: MissionItem[] }) {
  const { theme, mode } = useContext(ThemeContext);
  const isDark = mode === "dark";

  return (
    <div
      style={{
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
          Active Missions Overview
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
          View all missions →
        </button>
      </div>

      <div style={{ overflowX: "auto" }}>
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            fontSize: 12,
            minWidth: 760,
          }}
        >
          <tbody>
            {data.map((mission) => (
              <tr key={mission.id}>
                <td style={td(theme)}>{mission.id}</td>
                <td style={td(theme)}>{mission.name}</td>
                <td style={td(theme)}>{mission.sector}</td>
                <td style={td(theme)}>{mission.startTime}</td>
                <td style={td(theme)}>
                  <span
                    style={{
                      padding: "5px 9px",
                      borderRadius: 8,
                      background: "rgba(34,197,94,0.14)",
                      color: "#22c55e",
                      fontWeight: 800,
                    }}
                  >
                    {mission.status}
                  </span>
                </td>
                <td style={td(theme)}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <div
                      style={{
                        width: 130,
                        height: 7,
                        background: isDark
                          ? "rgba(148,163,184,0.18)"
                          : "rgba(15,23,42,0.10)",
                        borderRadius: 999,
                      }}
                    >
                      <div
                        style={{
                          width: `${mission.progress}%`,
                          height: "100%",
                          background: theme.colors.primary,
                          borderRadius: 999,
                        }}
                      />
                    </div>
                    <span>{mission.progress}%</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function td(theme: any): React.CSSProperties {
  return {
    color: theme.colors.textPrimary,
    padding: "11px 8px",
    borderBottom: `1px solid ${theme.colors.border}`,
    whiteSpace: "nowrap",
  };
}
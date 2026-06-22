import React from "react";
import Card from "../../../components/ui/Card";
import { useTheme } from "../../../context/ThemeContext";
import type { TopFrequencyItem } from "../hooks/useSignalAnalytics";

interface Props {
  data: TopFrequencyItem[];
}

export default function TopActiveFrequenciesPanel({ data }: Props) {
  const { theme } = useTheme();

  const thStyle: React.CSSProperties = {
    textAlign: "left",
    padding: "6px 8px",
    borderBottom: `2px solid ${theme.colors.border}`,
    fontWeight: 700,
    fontSize: "0.78rem",
    color: theme.colors.primary,
    whiteSpace: "nowrap",
    background: "transparent",
  };

  const tdStyle: React.CSSProperties = {
    padding: "6px 8px",
    fontSize: "0.78rem",
    color: theme.colors.textPrimary,
    borderBottom: `1px solid ${theme.colors.border}`,
    whiteSpace: "nowrap",
  };

  const BAND_COLOR: Record<string, string> = {
    HF: "#ef4444",
    VHF: "#22c55e",
    UHF: "#3b82f6",
  };

  return (
    <Card style={{ padding: "16px", height: "100%" }}>
      {/* Title */}
      <div style={{ marginBottom: 12 }}>
        <span
          style={{
            fontWeight: 800,
            fontSize: "0.95rem",
            color: theme.colors.primary,
            letterSpacing: "0.04em",
            textTransform: "uppercase",
          }}
        >
          Top Active Frequencies
        </span>
      </div>

      {/* Table */}
      <div style={{ overflowX: "auto" }}>
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
          }}
        >
          <thead>
            <tr>
              <th style={thStyle}>Frequency</th>
              <th style={thStyle}>Band</th>
              <th style={thStyle}>Usage</th>
              <th style={{ ...thStyle, textAlign: "right" }}>Detections</th>
              <th style={{ ...thStyle, textAlign: "right" }}>Last Seen</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.frequency}>
                <td style={tdStyle}>
                  <span
                    style={{
                      fontFamily: "monospace",
                      fontWeight: 600,
                      fontSize: "0.78rem",
                      color: theme.colors.textPrimary,
                    }}
                  >
                    {row.frequency}
                  </span>
                </td>
                <td style={tdStyle}>
                  <span
                    style={{
                      fontSize: "0.75rem",
                      fontWeight: 700,
                      color: BAND_COLOR[row.band] ?? theme.colors.primary,
                      padding: "1px 6px",
                      borderRadius: 999,
                      background: `${BAND_COLOR[row.band] ?? theme.colors.primary}22`,
                      border: `1px solid ${BAND_COLOR[row.band] ?? theme.colors.primary}44`,
                    }}
                  >
                    {row.band}
                  </span>
                </td>
                <td style={{ ...tdStyle, color: theme.colors.textSecondary }}>
                  {row.usage}
                </td>
                <td style={{ ...tdStyle, textAlign: "right", fontWeight: 700 }}>
                  {row.detections}
                </td>
                <td
                  style={{
                    ...tdStyle,
                    textAlign: "right",
                    color: theme.colors.textSecondary,
                    fontFamily: "monospace",
                  }}
                >
                  {row.lastSeen}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

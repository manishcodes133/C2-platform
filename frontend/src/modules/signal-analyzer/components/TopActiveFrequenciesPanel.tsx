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
    borderBottom: `1px solid ${theme.colors.border}`,
    fontWeight: 600,
    fontSize: "11px",
    color: theme.colors.primary,
    whiteSpace: "nowrap",
    background: "transparent",
    fontFamily: theme.typography.fontFamily,
    letterSpacing: "0.5px",
  };

  const tdStyle: React.CSSProperties = {
    padding: "6px 8px",
    fontSize: "11px",
    color: theme.colors.textPrimary,
    borderBottom: `1px solid ${theme.colors.border}`,
    whiteSpace: "nowrap",
    fontFamily: theme.typography.fontFamily,
  };

  const BAND_COLOR: Record<string, string> = {
    HF: "#ef4444",
    VHF: "#22c55e",
    UHF: "#3b82f6",
  };

  return (
    <Card style={{ height: "100%" }}>
      {/* Title */}
      <div style={{ marginBottom: 12 }}>
        <span
          style={{
            fontWeight: 600,
            fontSize: "15px",
            color: theme.colors.primary,
            fontFamily: theme.typography.fontFamily,
            letterSpacing: "0.8px",
            textTransform: "uppercase" as const,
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
              <tr key={`${row.lastSeen}-${row.frequency}`}>
                <td style={tdStyle}>
                  <span
                    style={{
                      fontFamily: "monospace",
                      fontWeight: 600,
                      fontSize: "11px",
                      color: theme.colors.textPrimary,
                    }}
                  >
                    {row.frequency}
                  </span>
                </td>
                <td style={tdStyle}>
                  <span
                    style={{
                      fontSize: "10px",
                      fontWeight: 700,
                      color: BAND_COLOR[row.band] ?? theme.colors.primary,
                      padding: "1px 6px",
                      borderRadius: 4,
                      background: `${BAND_COLOR[row.band] ?? theme.colors.primary}22`,
                      border: `1px solid ${BAND_COLOR[row.band] ?? theme.colors.primary}44`,
                      fontFamily: theme.typography.fontFamily,
                    }}
                  >
                    {row.band}
                  </span>
                </td>
                <td style={{ ...tdStyle, color: theme.colors.textSecondary, fontSize: "11px" }}>
                  {row.usage}
                </td>
                <td style={{ ...tdStyle, textAlign: "right", fontWeight: 700, fontFamily: "monospace", fontSize: "11px" }}>
                  {row.detections}
                </td>
                <td
                  style={{
                    ...tdStyle,
                    textAlign: "right",
                    color: theme.colors.textSecondary,
                    fontFamily: "monospace",
                    fontSize: "11px",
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

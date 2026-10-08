import React from "react";
import Card from "../../../components/ui/Card";
import { useTheme } from "../../../context/ThemeContext";
import type { SignalStats } from "../hooks/useSignalAnalytics";

interface Props {
  stats: SignalStats;
}

export default function SignalStatisticsPanel({ stats }: Props) {
  const { theme } = useTheme();

  const safeStats: SignalStats = stats || {
    totalDetections: 0,
    totalUniqueSignals: 0,
    activeSignals: 0,
    avgStrengthDbm: 0,
    strongestDbm: 0,
    weakestDbm: 0,
  };

  const rows: { label: string; value: string; valueColor?: string }[] = [
    {
      label: "Total Detections",
      value: String(safeStats.totalDetections),
    },
    {
      label: "Total Unique Signals",
      value: String(safeStats.totalUniqueSignals),
    },
    {
      label: "Active Signals",
      value: String(safeStats.activeSignals),
    },
    {
      label: "Average Signal Strength",
      value: `${safeStats.avgStrengthDbm.toFixed(1)} dBm`,
    },
    {
      label: "Strongest Signal",
      value: `${safeStats.strongestDbm.toFixed(1)} dBm`,
      valueColor: theme.colors.success,
    },
    {
      label: "Weakest Signal",
      value: `${safeStats.weakestDbm.toFixed(1)} dBm`,
      valueColor: theme.colors.danger,
    },
  ];

  return (
    <Card style={{ height: "100%" }}>
      {/* Title */}
      <div style={{ marginBottom: 14 }}>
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
          Signal Statistics
        </span>
      </div>

      {/* Stat rows */}
      <div style={{ display: "flex", flexDirection: "column" }}>
        {rows.map((row, idx) => (
          <React.Fragment key={row.label}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "7px 0",
              }}
            >
              <span
                style={{
                  fontSize: "11px",
                  color: theme.colors.textSecondary,
                  fontFamily: theme.typography.fontFamily,
                }}
              >
                {row.label}
              </span>
              <span
                style={{
                  fontSize: "12px",
                  fontWeight: 700,
                  color: row.valueColor ?? theme.colors.textPrimary,
                  textAlign: "right",
                  fontFamily: "monospace",
                }}
              >
                {row.value}
              </span>
            </div>
            {idx < rows.length - 1 && (
              <div
                style={{
                  height: 1,
                  background: theme.colors.border,
                  opacity: 0.5,
                }}
              />
            )}
          </React.Fragment>
        ))}
      </div>
    </Card>
  );
}

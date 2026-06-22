import React from "react";
import Card from "../../../components/ui/Card";
import { useTheme } from "../../../context/ThemeContext";
import type { SignalStats } from "../hooks/useSignalAnalytics";

interface Props {
  stats: SignalStats;
}

export default function SignalStatisticsPanel({ stats }: Props) {
  const { theme } = useTheme();

  const rows: { label: string; value: string; valueColor?: string }[] = [
    {
      label: "Total Detections",
      value: String(stats.totalDetections),
    },
    {
      label: "Total Unique Signals",
      value: String(stats.totalUniqueSignals),
    },
    {
      label: "Active Signals",
      value: String(stats.activeSignals),
    },
    {
      label: "Average Signal Strength",
      value: `${stats.avgStrengthDbm.toFixed(1)} dBm`,
    },
    {
      label: "Strongest Signal",
      value: `${stats.strongestDbm.toFixed(1)} dBm`,
      valueColor: "#22c55e",
    },
    {
      label: "Weakest Signal",
      value: `${stats.weakestDbm.toFixed(1)} dBm`,
      valueColor: "#ef4444",
    },
  ];

  return (
    <Card style={{ padding: "16px", height: "100%" }}>
      {/* Title */}
      <div style={{ marginBottom: 14 }}>
        <span
          style={{
            fontWeight: 800,
            fontSize: "0.95rem",
            color: theme.colors.primary,
            letterSpacing: "0.04em",
            textTransform: "uppercase",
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
                  fontSize: "0.79rem",
                  color: theme.colors.textSecondary,
                }}
              >
                {row.label}
              </span>
              <span
                style={{
                  fontSize: "0.80rem",
                  fontWeight: 700,
                  color: row.valueColor ?? theme.colors.textPrimary,
                  textAlign: "right",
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

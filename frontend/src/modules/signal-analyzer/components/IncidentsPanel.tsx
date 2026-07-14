import React from "react";
import Card from "../../../components/ui/Card";
import { useTheme } from "../../../context/ThemeContext";
import type { IncidentItem } from "../hooks/useSignalAnalytics";

interface Props {
  data: IncidentItem[];
}

export default function IncidentsPanel({ data }: Props) {
  const { theme } = useTheme();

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
          Incidents
        </span>
        <span
          style={{
            fontSize: "11px",
            color: theme.colors.textSecondary,
            marginLeft: 6,
            fontWeight: 500,
            fontFamily: theme.typography.fontFamily,
          }}
        >
          (Last 24 Hours)
        </span>
      </div>

      {/* Incident rows */}
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {data.map((item) => (
          <div
            key={item.label}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
            }}
          >
            {/* Icon circle */}
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: "50%",
                background: `${item.color}22`,
                border: `1px solid ${item.color}55`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "0.95rem",
                flexShrink: 0,
              }}
            >
              {item.icon}
            </div>

            {/* Label */}
            <span
              style={{
                flex: 1,
                fontSize: "11px",
                color: theme.colors.textSecondary,
                minWidth: 0,
                fontFamily: theme.typography.fontFamily,
              }}
            >
              {item.label}
            </span>

            {/* Count */}
            <span
              style={{
                fontSize: "15px",
                fontWeight: 700,
                color: item.color,
                flexShrink: 0,
                fontFamily: "monospace",
              }}
            >
              {item.count}
            </span>
          </div>
        ))}
      </div>

      {/* View all link */}
      <div style={{ marginTop: 14, textAlign: "center" }}>
        <span
          style={{
            fontSize: "11px",
            color: theme.colors.primary,
            cursor: "pointer",
            fontWeight: 600,
            fontFamily: theme.typography.fontFamily,
          }}
        >
          View All Incidents →
        </span>
      </div>
    </Card>
  );
}

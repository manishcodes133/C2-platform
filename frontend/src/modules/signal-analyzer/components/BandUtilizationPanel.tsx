import React from "react";
import Card from "../../../components/ui/Card";
import { useTheme } from "../../../context/ThemeContext";
import type { BandUtilizationItem } from "../hooks/useSignalAnalytics";

interface Props {
  data: BandUtilizationItem[];
}

export default function BandUtilizationPanel({ data }: Props) {
  const { theme } = useTheme();

  return (
    <Card style={{ height: "100%" }}>
      {/* Title */}
      <div style={{ marginBottom: 16 }}>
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
          Band Utilization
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

      {/* Bars */}
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {data.map((item) => (
          <div key={item.band}>
            {/* Row: name | bar | pct */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                marginBottom: 4,
              }}
            >
              <span
                style={{
                  width: 32,
                  fontSize: "12px",
                  fontWeight: 700,
                  color: item.color,
                  flexShrink: 0,
                  fontFamily: theme.typography.fontFamily,
                }}
              >
                {item.band}
              </span>

              {/* Track */}
              <div
                style={{
                  flex: 1,
                  height: 6,
                  borderRadius: theme.radius.sm,
                  background: theme.colors.border,
                  overflow: "hidden",
                }}
              >
                {/* Fill */}
                <div
                  style={{
                    width: `${item.pct}%`,
                    height: "100%",
                    borderRadius: theme.radius.sm,
                    background: item.color,
                    transition: "width 0.4s ease",
                  }}
                />
              </div>

              <span
                style={{
                  width: 36,
                  textAlign: "right",
                  fontSize: "12px",
                  fontWeight: 700,
                  color: theme.colors.textPrimary,
                  flexShrink: 0,
                  fontFamily: "monospace",
                }}
              >
                {item.pct}%
              </span>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

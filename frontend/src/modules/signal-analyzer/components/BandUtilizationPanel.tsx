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
    <Card style={{ padding: "16px", height: "100%" }}>
      {/* Title */}
      <div style={{ marginBottom: 16 }}>
        <span
          style={{
            fontWeight: 800,
            fontSize: "0.95rem",
            color: theme.colors.primary,
            letterSpacing: "0.04em",
            textTransform: "uppercase",
          }}
        >
          Band Utilization
        </span>
        <span
          style={{
            fontSize: "0.78rem",
            color: theme.colors.textSecondary,
            marginLeft: 6,
            fontWeight: 600,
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
                  fontSize: "0.78rem",
                  fontWeight: 700,
                  color: item.color,
                  flexShrink: 0,
                }}
              >
                {item.band}
              </span>

              {/* Track */}
              <div
                style={{
                  flex: 1,
                  height: 8,
                  borderRadius: 4,
                  background: theme.colors.border,
                  overflow: "hidden",
                }}
              >
                {/* Fill */}
                <div
                  style={{
                    width: `${item.pct}%`,
                    height: "100%",
                    borderRadius: 4,
                    background: item.color,
                    transition: "width 0.4s ease",
                  }}
                />
              </div>

              <span
                style={{
                  width: 36,
                  textAlign: "right",
                  fontSize: "0.78rem",
                  fontWeight: 700,
                  color: theme.colors.textPrimary,
                  flexShrink: 0,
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

import { useContext } from "react";
import { ThemeContext } from "../../../context/ThemeContext";
import { ModuleAlertItem } from "../types/reporting.types";

export default function ModuleAlerts({
  data = [],
}: {
  data: ModuleAlertItem[];
}) {
  const { theme, mode } = useContext(ThemeContext);
  const isDark = mode === "dark";

  const safeData = Array.isArray(data) ? data : [];

  const totalAlerts = safeData.reduce(
    (sum, item) => sum + Number(item.count || 0),
    0
  );

  const max = Math.max(
    ...safeData.map((item) => Number(item.count || 0)),
    1
  );

  return (
 <>
  {/* Header */}
  {/* Header */}
<div
  style={{
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
    paddingBottom: 10,
    borderBottom: `1px solid ${theme.colors.border}`,
  }}
>
  {/* Left */}
  <div
    style={{
      display: "flex",
      flexDirection: "column",
      gap: 3,
    }}
  >
    <span
      style={{
        fontSize: 15,
        fontWeight: 700,
        color: theme.colors.textPrimary,
        lineHeight: 1.2,
      }}
    >
      Alerts by Category
    </span>

    <span
      style={{
        fontSize: 11,
        color: theme.colors.textSecondary,
        lineHeight: 1.2,
      }}
    >
      Operational Distribution
    </span>
  </div>

  {/* Right */}
  <div
    style={{
      display: "flex",
      flexDirection: "column",
      alignItems: "flex-end",
      justifyContent: "center",
      gap: 2,
      minWidth: 52,
    }}
  >
    <span
      style={{
        fontSize: 22,
        fontWeight: 800,
        color: "#11C1CA",
        lineHeight: 1,
      }}
    >
      {totalAlerts}
    </span>

    <span
      style={{
        fontSize: 10,
        fontWeight: 600,
        letterSpacing: 0.6,
        color: theme.colors.textSecondary,
        textTransform: "uppercase",
      }}
    >
      Total
    </span>
  </div>
</div>

  {/* Tiles */}
  <div
    style={{
      display: "grid",
      gridTemplateColumns: "repeat(2,1fr)",
      gap: 10,
    }}
  >
    {safeData.slice(0, 6).map((item) => {
      const percentage =
        totalAlerts > 0
          ? ((item.count / totalAlerts) * 100).toFixed(0)
          : "0";

      return (
        <div
          key={item.module}
          style={{
            padding: "10px 12px",
            borderRadius: 12,
            border: `1px solid ${item.color}25`,
            background: isDark
              ? `${item.color}10`
              : `${item.color}08`,
            display: "flex",
            flexDirection: "column",
            gap: 8,
            minHeight: 92,
          }}
        >
          {/* Module */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <div
              style={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                background: item.color,
              }}
            />

            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: theme.colors.textPrimary,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {item.module}
            </span>
          </div>

          {/* Count */}
          <div>
            <div
              style={{
                fontSize: 24,
                fontWeight: 900,
                color: item.color,
                lineHeight: 1,
              }}
            >
              {item.count}
            </div>

            <div
              style={{
                fontSize: 10,
                color: theme.colors.textSecondary,
              }}
            >
              Alerts
            </div>
          </div>

          {/* Footer */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <div
              style={{
                flex: 1,
                height: 5,
                borderRadius: 99,
                overflow: "hidden",
                background: isDark
                  ? "rgba(255,255,255,.08)"
                  : "#E5E7EB",
                marginRight: 8,
              }}
            >
              <div
                style={{
                  width: `${(item.count / max) * 100}%`,
                  height: "100%",
                  background: item.color,
                  borderRadius: 99,
                }}
              />
            </div>

            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: item.color,
              }}
            >
              {percentage}%
            </span>
          </div>
        </div>
      );
    })}
  </div>
</>
  );
}
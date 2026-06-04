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
      {/* HEADER */}
      <div
        style={{
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  marginBottom: 12,
  paddingBottom: 12,
  borderBottom: `1px solid ${theme.colors.border}`,
  flexShrink: 0,
}}
      >
        <div>
          <div
            style={{
              color: theme.colors.textPrimary,
              fontSize: 15,
              fontWeight: 900,
            }}
          >
            Alerts by Module
          </div>

          <div
            style={{
              color: theme.colors.textSecondary,
              fontSize: 11,
              marginTop: 3,
            }}
          >
            Distribution across operational systems
          </div>
        </div>

        <div
          style={{
            padding: "8px 12px",
            borderRadius: 10,
            border: `1px solid ${theme.colors.border}`,
            background: isDark
              ? "rgba(17,193,202,0.10)"
              : "rgba(17,193,202,0.06)",
          }}
        >
          <div
            style={{
              color: "#11C1CA",
              fontSize: 20,
              fontWeight: 900,
              textAlign: "center",
            }}
          >
            {totalAlerts}
          </div>

          <div
            style={{
              color: theme.colors.textSecondary,
              fontSize: 10,
              textAlign: "center",
            }}
          >
            TOTAL
          </div>
        </div>
      </div>

      {/* MODULE CARDS */}
<div
  className="tactical-scroll"
  style={{
    flex: 1,
    minHeight: 0,
    overflowY: "auto",
    overflowX: "hidden",
    paddingRight: 6,
    display: "grid",
    gap: 12,
    alignContent: "start",
    scrollbarWidth: "thin",
  }}
>
        {safeData.map((item) => {
          const percentage =
            totalAlerts > 0
              ? ((item.count / totalAlerts) * 100).toFixed(1)
              : "0";

          return (
            <div
              key={item.module}
              style={{
                padding: 12,
                borderRadius: 12,
                border: `1px solid ${item.color}33`,
                background: isDark
                  ? `${item.color}12`
                  : `${item.color}08`,
              }}
            >
              {/* TOP ROW */}
            <div
  style={{
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
    paddingBottom: 12,
    borderBottom: `1px solid ${theme.colors.border}`,
    flexShrink: 0,
  }}
>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <div
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      background: item.color,
                      boxShadow: `0 0 12px ${item.color}`,
                    }}
                  />

                  <span
                    style={{
                      color: theme.colors.textPrimary,
                      fontSize: 13,
                      fontWeight: 800,
                    }}
                  >
                    {item.module}
                  </span>
                </div>

                <div
                  style={{
                    color: item.color,
                    fontSize: 18,
                    fontWeight: 900,
                  }}
                >
                  {item.count}
                </div>
              </div>

              {/* PROGRESS BAR */}
              <div
                style={{
                  height: 8,
                  borderRadius: 999,
                  overflow: "hidden",
                  background: isDark
                    ? "rgba(148,163,184,0.12)"
                    : "rgba(15,23,42,0.08)",
                }}
              >
                <div
                  style={{
                    width: `${(item.count / max) * 100}%`,
                    height: "100%",
                    borderRadius: 999,
                    background: item.color,
                    boxShadow: `0 0 14px ${item.color}`,
                  }}
                />
              </div>

              {/* FOOTER */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  marginTop: 8,
                  fontSize: 11,
                }}
              >
                <span
                  style={{
                    color: theme.colors.textSecondary,
                  }}
                >
                  Alert Share
                </span>

                <span
                  style={{
                    color: item.color,
                    fontWeight: 800,
                  }}
                >
                  {percentage}%
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
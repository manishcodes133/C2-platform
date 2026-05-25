import { useContext } from "react";
import { ThemeContext } from "../../../context/ThemeContext";
import { ModuleAlertItem } from "../types/reporting.types";

export default function ModuleAlerts({ data }: { data: ModuleAlertItem[] }) {
  const { theme, mode } = useContext(ThemeContext);
  const isDark = mode === "dark";

  const max = Math.max(...data.map((item) => item.count), 1);

  return (
    <div
      style={{
        borderRadius: 16,
        border: `1px solid ${theme.colors.border}`,
        background: isDark
          ? "linear-gradient(180deg, rgba(15,30,48,0.96), rgba(8,20,34,0.96))"
          : theme.colors.surface,
        padding: 16,
        minHeight: 260,
      }}
    >
      <div
        style={{
          color: theme.colors.textPrimary,
          fontSize: 15,
          fontWeight: 800,
          marginBottom: 18,
          display: "flex",
          justifyContent: "space-between",
        }}
      >
        <span>Alerts by Module</span>
        <span
          style={{
            fontSize: 11,
            color: theme.colors.textSecondary,
            border: `1px solid ${theme.colors.border}`,
            padding: "4px 8px",
            borderRadius: 8,
          }}
        >
          Active Alerts
        </span>
      </div>

      <div style={{ display: "grid", gap: 13 }}>
        {data.map((item) => (
          <div
            key={item.module}
            style={{
              display: "grid",
              gridTemplateColumns: "105px 1fr 35px",
              alignItems: "center",
              gap: 12,
            }}
          >
            <span style={{ color: theme.colors.textPrimary, fontSize: 13 }}>
              {item.module}
            </span>

            <div
              style={{
                height: 8,
                borderRadius: 999,
                background: isDark
                  ? "rgba(148,163,184,0.14)"
                  : "rgba(15,23,42,0.10)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${(item.count / max) * 100}%`,
                  height: "100%",
                  background: item.color,
                  borderRadius: 999,
                  boxShadow: `0 0 12px ${item.color}66`,
                }}
              />
            </div>

            <strong style={{ color: theme.colors.textPrimary, fontSize: 13 }}>
              {item.count}
            </strong>
          </div>
        ))}
      </div>
    </div>
  );
}
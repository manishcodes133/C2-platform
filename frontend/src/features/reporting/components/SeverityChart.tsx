import { useContext } from "react";
import { ThemeContext } from "../../../context/ThemeContext";
import { SeverityItem } from "../types/reporting.types";

export default function SeverityChart({ data }: { data: SeverityItem[] }) {
  const { theme, mode } = useContext(ThemeContext);
  const isDark = mode === "dark";

  const total = data.reduce((sum, item) => sum + item.count, 0);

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
        }}
      >
        Alerts by Severity
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "170px 1fr",
          gap: 18,
          alignItems: "center",
        }}
      >
        <div
          style={{
            width: 160,
            height: 160,
            borderRadius: "50%",
            background:
              "conic-gradient(#ef4444 0 6%, #f97316 6% 18%, #facc15 18% 42%, #3b82f6 42% 100%)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: isDark
              ? "0 0 32px rgba(59,130,246,0.18)"
              : "0 12px 30px rgba(15,23,42,0.10)",
          }}
        >
          <div
            style={{
              width: 98,
              height: 98,
              borderRadius: "50%",
              background: isDark ? "#071827" : theme.colors.background,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexDirection: "column",
              border: `1px solid ${theme.colors.border}`,
            }}
          >
            <strong style={{ color: theme.colors.textPrimary, fontSize: 24 }}>
              {total.toLocaleString()}
            </strong>
            <span style={{ color: theme.colors.textSecondary, fontSize: 12 }}>
              Total
            </span>
          </div>
        </div>

        <div style={{ display: "grid", gap: 13 }}>
          {data.map((item) => (
            <div
              key={item.severity}
              style={{
                display: "grid",
                gridTemplateColumns: "14px 78px 45px 55px",
                gap: 8,
                alignItems: "center",
                color: theme.colors.textPrimary,
                fontSize: 13,
              }}
            >
              <span
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 3,
                  background: item.color,
                }}
              />
              <span>{item.label}</span>
              <strong>{item.count}</strong>
              <span style={{ color: theme.colors.textSecondary }}>
                {item.percentage}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
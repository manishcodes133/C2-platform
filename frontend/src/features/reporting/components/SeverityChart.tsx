import { useContext, useMemo } from "react";
import { ThemeContext } from "../../../context/ThemeContext";
import { SeverityItem } from "../types/reporting.types";

export default function SeverityChart({ data = [] }: { data: SeverityItem[] }) {
  const { theme, mode } = useContext(ThemeContext);
  const isDark = mode === "dark";

  const safeData = Array.isArray(data) ? data : [];

  const total = safeData.reduce((sum, item) => sum + Number(item.count || 0), 0);

  const chartGradient = useMemo(() => {
    if (!safeData.length || total === 0) {
      return "conic-gradient(rgba(148,163,184,0.25) 0deg 360deg)";
    }

    let start = 0;

    const parts = safeData.map((item) => {
      const value = Number(item.count || 0);
      const percent = total > 0 ? value / total : 0;
      const end = start + percent * 360;
      const segment = `${item.color} ${start}deg ${end}deg`;
      start = end;
      return segment;
    });

    return `conic-gradient(${parts.join(", ")})`;
  }, [safeData, total]);

  return (
    <div
      style={{
        borderRadius: 16,
        border: `1px solid ${theme.colors.border}`,
        background: isDark
          ? "linear-gradient(180deg, rgba(15,30,48,0.96), rgba(8,20,34,0.96))"
          : theme.colors.surface,
        padding: 16,
        minHeight: 300,
        boxShadow: isDark
          ? "0 18px 45px rgba(0,0,0,0.28)"
          : "0 12px 32px rgba(15,23,42,0.08)",
      }}
    >
      <div
        style={{
          color: theme.colors.textPrimary,
          fontSize: 15,
          fontWeight: 900,
          marginBottom: 14,
        }}
      >
        Alerts by Severity
      </div>

      {/* CENTER PIE CHART */}
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          paddingTop: 4,
        }}
      >
        <div
          style={{
            width: 172,
            height: 172,
            borderRadius: "50%",
            background: chartGradient,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: isDark
              ? "0 0 38px rgba(17,193,202,0.16)"
              : "0 14px 34px rgba(15,23,42,0.12)",
            border: `1px solid ${theme.colors.border}`,
          }}
        >
          <div
            style={{
              width: 104,
              height: 104,
              borderRadius: "50%",
              background: isDark ? "#071827" : theme.colors.background,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexDirection: "column",
              border: `1px solid ${theme.colors.border}`,
              boxShadow: isDark
                ? "inset 0 0 24px rgba(0,0,0,0.35)"
                : "inset 0 0 18px rgba(15,23,42,0.06)",
            }}
          >
            <strong
              style={{
                color: theme.colors.textPrimary,
                fontSize: 26,
                fontWeight: 900,
                lineHeight: 1,
              }}
            >
              {total.toLocaleString()}
            </strong>

            <span
              style={{
                color: theme.colors.textSecondary,
                fontSize: 11,
                fontWeight: 800,
                marginTop: 5,
              }}
            >
              Total Alerts
            </span>
          </div>
        </div>
      </div>

      {/* INDICATORS BELOW */}
      <div
        style={{
          marginTop: 18,
          display: "grid",
          gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
          gap: 10,
        }}
      >
        {safeData.length ? (
          safeData.map((item) => (
            <div
              key={item.severity}
              style={{
                borderRadius: 12,
                border: `1px solid ${theme.colors.border}`,
                background: isDark
                  ? "rgba(2,6,23,0.45)"
                  : "rgba(255,255,255,0.75)",
                padding: "10px 11px",
                display: "grid",
                gridTemplateColumns: "12px minmax(0, 1fr) auto",
                gap: 8,
                alignItems: "center",
              }}
            >
              <span
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 3,
                  background: item.color,
                  boxShadow: `0 0 10px ${item.color}`,
                }}
              />

              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    color: theme.colors.textPrimary,
                    fontSize: 12,
                    fontWeight: 900,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {item.label}
                </div>

                <div
                  style={{
                    color: theme.colors.textSecondary,
                    fontSize: 10,
                    fontWeight: 700,
                    marginTop: 2,
                  }}
                >
                  {item.percentage}
                </div>
              </div>

              <strong
                style={{
                  color: item.color,
                  fontSize: 15,
                  fontWeight: 900,
                }}
              >
                {item.count}
              </strong>
            </div>
          ))
        ) : (
          <div
            style={{
              gridColumn: "1 / -1",
              textAlign: "center",
              color: theme.colors.textSecondary,
              fontSize: 12,
              fontWeight: 700,
              padding: "12px 0",
            }}
          >
            No severity data available
          </div>
        )}
      </div>
    </div>
  );
}
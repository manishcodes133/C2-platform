import { useContext, useState } from "react";
import { Download, FileText, FileSpreadsheet, CalendarDays } from "lucide-react";
import { ThemeContext } from "../../../context/ThemeContext";
import { exportReport, ExportFormat } from "../services/exportApi";


// type ExportFormat = "PDF" | "Excel" | "CSV";

export default function ExportPanel() {
  const { theme, mode } = useContext(ThemeContext);
  const isDark = mode === "dark";

  const [format, setFormat] = useState<ExportFormat>("PDF");
  const [fromDate, setFromDate] = useState("2026-05-22");
  const [toDate, setToDate] = useState("2026-05-23");

  const formats: ExportFormat[] = ["PDF", "Excel", "CSV"];

const handleExport = async () => {
  try {
    const blob = await exportReport({
  format,
  fromDate,
  toDate,
});

console.log({
  format,
  fromDate,
  toDate,
});
    const url =
      window.URL.createObjectURL(blob);

    const a =
      document.createElement("a");

    a.href = url;

    a.download = `report.${format.toLowerCase()}`;

    document.body.appendChild(a);

    a.click();

    a.remove();

    window.URL.revokeObjectURL(url);
  } catch (error) {
    console.error(error);

    alert("Export failed");
  }
};

  return (
    <div
      style={{
        marginTop: 14,
        borderRadius: 18,
        border: `1px solid ${theme.colors.border}`,
        background: isDark
          ? "linear-gradient(180deg, rgba(15,30,48,0.96), rgba(8,20,34,0.96))"
          : theme.colors.surface,
        boxShadow: isDark
          ? "0 18px 44px rgba(0,0,0,0.24)"
          : "0 16px 36px rgba(15,23,42,0.08)",
        padding: 18,
        display: "grid",
        gridTemplateColumns: "1fr 1.6fr 1.7fr auto",
        gap: 22,
        alignItems: "center",
      }}
    >
      <div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            color: theme.colors.textPrimary,
            fontSize: 16,
            fontWeight: 900,
            textTransform: "uppercase",
            letterSpacing: "0.6px",
          }}
        >
          <FileText size={18} color={theme.colors.primary} />
          Data Export
        </div>

        <div
          style={{
            color: theme.colors.textSecondary,
            fontSize: 12,
            marginTop: 8,
          }}
        >
          Export reports and operational data
        </div>
      </div>

      <div>
        <div style={label(theme)}>Select Format</div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {formats.map((item) => {
            const active = format === item;

            return (
              <button
                key={item}
                onClick={() => setFormat(item)}
                style={{
                  height: 38,
                  minWidth: 72,
                  borderRadius: 10,
                  border: `1px solid ${
                    active ? theme.colors.primary : theme.colors.border
                  }`,
                  background: active
                    ? isDark
                      ? "rgba(17,193,202,0.18)"
                      : "rgba(37,99,235,0.10)"
                    : isDark
                    ? "rgba(2,6,23,0.30)"
                    : "rgba(255,255,255,0.65)",
                  color: active
                    ? theme.colors.primary
                    : theme.colors.textSecondary,
                  fontWeight: 800,
                  cursor: "pointer",
                  transition: "all 0.25s ease",
                  boxShadow: active
                    ? `0 0 16px ${
                        theme.colors.primaryGlow || "rgba(17,193,202,0.28)"
                      }`
                    : "none",
                }}
              >
                {item}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div style={label(theme)}>Select Date Range</div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <div style={dateBox(theme, isDark)}>
            <CalendarDays size={15} color={theme.colors.primary} />
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              style={dateInput(theme, isDark)}
            />
          </div>

          <span
            style={{
              color: theme.colors.textSecondary,
              fontSize: 12,
              fontWeight: 800,
            }}
          >
            TO
          </span>

          <div style={dateBox(theme, isDark)}>
            <CalendarDays size={15} color={theme.colors.primary} />
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              style={dateInput(theme, isDark)}
            />
          </div>
        </div>
      </div>

      <button
        onClick={handleExport}
        style={{
          height: 54,
          minWidth: 190,
          borderRadius: 13,
          border: `1px solid ${theme.colors.primary}`,
          background: `linear-gradient(135deg, ${theme.colors.primary}, rgba(37,99,235,0.85))`,
          color: "#ffffff",
          fontWeight: 900,
          fontSize: 14,
          cursor: "pointer",
          boxShadow: `0 0 26px ${
            theme.colors.primaryGlow || "rgba(17,193,202,0.35)"
          }`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 10,
          textTransform: "uppercase",
          letterSpacing: "0.5px",
        }}
      >
        {format === "Excel" ? <FileSpreadsheet size={18} /> : <Download size={18} />}
        Export Data
      </button>
    </div>
  );
}

function label(theme: any): React.CSSProperties {
  return {
    color: theme.colors.textSecondary,
    fontSize: 12,
    fontWeight: 800,
    marginBottom: 10,
    textTransform: "uppercase",
    letterSpacing: "0.5px",
  };
}

function dateBox(theme: any, isDark: boolean): React.CSSProperties {
  return {
    height: 42,
    minWidth: 170,
    borderRadius: 11,
    border: `1px solid ${theme.colors.border}`,
    background: isDark ? "rgba(2,6,23,0.45)" : "rgba(255,255,255,0.8)",
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "0 10px",
  };
}

function dateInput(theme: any, isDark: boolean): React.CSSProperties {
  return {
    width: "100%",
    border: "none",
    outline: "none",
    background: "transparent",
    color: theme.colors.textPrimary,
    fontWeight: 700,
    fontSize: 13,
    colorScheme: isDark ? "dark" : "light",
  };
}
import React, { useMemo } from "react";
import { useDFContext } from "../context/DFContext";
import { systemColor } from "../utils/triangulation";
import { useTheme } from "../../../context/ThemeContext";

export default function FrequencyTable() {
  const { filteredRecords, systemIds, selectedSystems } = useDFContext();
  const { theme, mode } = useTheme();

  // Show latest 100 records sorted by timestamp desc
  const rows = useMemo(() =>
    [...filteredRecords]
      .sort((a, b) => (b.timestamp ?? "").localeCompare(a.timestamp ?? ""))
      .slice(0, 100),
    [filteredRecords]
  );

  const activeCount = selectedSystems.length > 0 ? selectedSystems.length : systemIds.length;
  const thStyle: React.CSSProperties = {
    padding: "7px 12px", textAlign: "left", fontSize: 10, fontWeight: 700,
    fontFamily: theme.typography.fontFamily, letterSpacing: "0.6px", color: theme.colors.textPrimary,
    borderBottom: `1px solid ${theme.colors.border}`, background: theme.colors.surface,
    whiteSpace: "nowrap", position: "sticky", top: 0, zIndex: 2,
  };
  const tdStyle: React.CSSProperties = {
    padding: "6px 12px", fontSize: 12, fontFamily: theme.typography.fontFamily,
    color: theme.colors.textPrimary, borderBottom: `1px solid ${theme.colors.border}`, whiteSpace: "nowrap", fontWeight: 500,
  };

  return (
    <div style={{ background: theme.colors.surface, border: `1px solid ${theme.colors.border}`, borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column", boxShadow: theme.shadows.sm, minHeight: 320 }}>
      <div style={{ padding: "9px 16px", borderBottom: `1px solid ${theme.colors.border}`, background: mode === "dark" ? "rgba(0,229,255,0.04)" : "rgba(37,99,235,0.08)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <div style={{ width: 6, height: 6, borderRadius: "50%", background: theme.colors.primary, boxShadow: `0 0 6px ${theme.colors.primary}` }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: theme.colors.textPrimary, letterSpacing: "1px", fontFamily: theme.typography.fontFamily }}>
          FREQUENCY INTERCEPT LOG
        </span>
        <span style={{ marginLeft: "auto", fontSize: 11, fontFamily: theme.typography.fontFamily, color: theme.colors.textSecondary, fontWeight: 500 }}>
          {rows.length} RECORDS · {activeCount} SYSTEM{activeCount !== 1 ? "S" : ""}
        </span>
      </div>
      <div style={{ overflowX: "auto", overflowY: "auto", flex: 1, minHeight: 240 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 700 }}>
          <thead>
            <tr>
              {["SYSTEM", "FREQUENCY", "POWER", "SNR", "DOA", "LAT", "LON", "TIME"].map((h) => (
                <th key={h} style={thStyle}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} style={{ ...tdStyle, textAlign: "center", color: theme.colors.textSecondary, padding: 20 }}>
                  No data — waiting for WebSocket stream
                </td>
              </tr>
            )}
            {rows.map((r, i) => {
              const color = systemColor(r.system_id, systemIds);
              return (
                <tr key={`${r.id}-${i}`} style={{
                  background: i % 2 === 0 ? theme.colors.surfaceAlt : "transparent",
                  borderLeft: `2px solid ${color}50`,
                  transition: "background 0.15s",
                }}>
                  <td style={{ ...tdStyle, fontWeight: 700, color }}>{r.system_id}</td>
                  <td style={{ ...tdStyle, color: theme.colors.info, fontWeight: 700 }}>{r.freq.toFixed(1)} MHz</td>
                  <td style={{ ...tdStyle, color: r.power > -75 ? "#4ade80" : r.power > -85 ? "#fbbf24" : "#f87171", fontWeight: 700 }}>
                    {r.power.toFixed(0)} dBm
                  </td>
                  <td style={{ ...tdStyle, color: r.snr > 15 ? "#4ade80" : theme.colors.textPrimary }}>{r.snr.toFixed(0)} dB</td>
                  <td style={{ ...tdStyle, color: theme.colors.textPrimary, fontWeight: 600 }}>{isNaN(r.doa) ? "—" : `${r.doa.toFixed(0)}°`}</td>
                  <td style={{ ...tdStyle, color: theme.colors.textSecondary }}>{r.lat.toFixed(4)}</td>
                  <td style={{ ...tdStyle, color: theme.colors.textSecondary }}>{r.lon.toFixed(4)}</td>
                  <td style={{ ...tdStyle, color: theme.colors.textSecondary }}>
                    {r.timestamp ? new Date(r.timestamp).toLocaleTimeString() : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

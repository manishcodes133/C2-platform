// import React, { useMemo } from "react";
// import { useDFContext } from "../context/DFContext";
// import { systemColor } from "../utils/triangulation";

// const C = { bg: "#060d1a", border: "#0e2a45" };

// const TH: React.CSSProperties = {
//   padding: "7px 12px", textAlign: "left", fontSize: 10, fontWeight: 700,
//   fontFamily: "'Inter', system-ui, sans-serif", letterSpacing: "0.6px", color: "#e0f7ff",
//   borderBottom: `1px solid ${C.border}`, background: "#060d1a",
//   whiteSpace: "nowrap", position: "sticky", top: 0, zIndex: 2,
// };
// const TD: React.CSSProperties = {
//   padding: "6px 12px", fontSize: 12, fontFamily: "'Inter', system-ui, sans-serif",
//   color: "#d0e8f8", borderBottom: `1px solid rgba(14,42,69,0.5)`, whiteSpace: "nowrap", fontWeight: 500,
// };

// export default function FrequencyTable() {
//   const { filteredRecords, systemIds, selectedSystems } = useDFContext();

//   // Show latest 100 records sorted by timestamp desc
//   const rows = useMemo(() =>
//     [...filteredRecords]
//       .sort((a, b) => (b.timestamp ?? "").localeCompare(a.timestamp ?? ""))
//       .slice(0, 100),
//     [filteredRecords]
//   );

//   const activeCount = selectedSystems.length > 0 ? selectedSystems.length : systemIds.length;

//   return (
//     <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column" }}>
//       <div style={{ padding: "9px 16px", borderBottom: `1px solid ${C.border}`, background: "rgba(0,229,255,0.04)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
//         <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#00e5ff", boxShadow: "0 0 6px #00e5ff" }} />
//         <span style={{ fontSize: 11, fontWeight: 700, color: "#e0f7ff", letterSpacing: "1px", fontFamily: "'Inter', system-ui, sans-serif" }}>
//           FREQUENCY INTERCEPT LOG
//         </span>
//         <span style={{ marginLeft: "auto", fontSize: 11, fontFamily: "'Inter', system-ui, sans-serif", color: "#8ba3c0", fontWeight: 500 }}>
//           {rows.length} RECORDS · {activeCount} SYSTEM{activeCount !== 1 ? "S" : ""}
//         </span>
//       </div>
//       <div style={{ overflowX: "auto", maxHeight: 190, overflowY: "auto" }}>
//         <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 700 }}>
//           <thead>
//             <tr>
//               {["SYSTEM", "FREQUENCY", "POWER", "SNR", "DOA", "LAT", "LON", "TIME"].map((h) => (
//                 <th key={h} style={TH}>{h}</th>
//               ))}
//             </tr>
//           </thead>
//           <tbody>
//             {rows.length === 0 && (
//               <tr>
//                 <td colSpan={8} style={{ ...TD, textAlign: "center", color: "#8ba3c0", padding: 20 }}>
//                   No data — waiting for WebSocket stream
//                 </td>
//               </tr>
//             )}
//             {rows.map((r, i) => {
//               const color = systemColor(r.system_id, systemIds);
//               return (
//                 <tr key={`${r.id}-${i}`} style={{
//                   background: i % 2 === 0 ? "rgba(11,26,46,0.5)" : "transparent",
//                   borderLeft: `2px solid ${color}50`,
//                   transition: "background 0.15s",
//                 }}>
//                   <td style={{ ...TD, fontWeight: 700, color }}>{r.system_id}</td>
//                   <td style={{ ...TD, color: "#7dd3fc", fontWeight: 700 }}>{r.freq.toFixed(1)} MHz</td>
//                   <td style={{ ...TD, color: r.power > -75 ? "#4ade80" : r.power > -85 ? "#fbbf24" : "#f87171", fontWeight: 700 }}>
//                     {r.power.toFixed(0)} dBm
//                   </td>
//                   <td style={{ ...TD, color: r.snr > 15 ? "#4ade80" : "#d0e8f8" }}>{r.snr.toFixed(0)} dB</td>
//                   <td style={{ ...TD, color: "#d0e8f8", fontWeight: 600 }}>{isNaN(r.doa) ? "—" : `${r.doa.toFixed(0)}°`}</td>
//                   <td style={{ ...TD, color: "#8ba3c0" }}>{r.lat.toFixed(4)}</td>
//                   <td style={{ ...TD, color: "#8ba3c0" }}>{r.lon.toFixed(4)}</td>
//                   <td style={{ ...TD, color: "#8ba3c0" }}>
//                     {r.timestamp ? new Date(r.timestamp).toLocaleTimeString() : "—"}
//                   </td>
//                 </tr>
//               );
//             })}
//           </tbody>
//         </table>
//       </div>
//     </div>
//   );
// }

import React, { useMemo } from "react";
import { useDFContext } from "../context/DFContext";
import { systemColor } from "../utils/triangulation";
import { useTheme } from "../../../context/ThemeContext";

export default function FrequencyTable() {
  const { filteredRecords, systemIds, selectedSystems } = useDFContext();
  const { theme } = useTheme();

  const isDark = theme.mode === "dark";

  // 🎨 THEME COLORS
  const colors = useMemo(() => ({
    bg: isDark ? "#060d1a" : "#f5f7fb",
    border: isDark ? "#0e2a45" : "#d6dee8",
    text: isDark ? "#e2f0ff" : "#111827",
    muted: isDark ? "#8ba3c0" : "#374151",
    headerBg: isDark ? "rgba(0,229,255,0.04)" : "#eef2ff",
    rowAlt: isDark ? "rgba(11,26,46,0.5)" : "#f3f4f6",
  }), [isDark]);

  // Show latest 100 records sorted by timestamp desc
  const rows = useMemo(
    () =>
      [...filteredRecords]
        .sort((a, b) =>
          (b.timestamp ?? "").localeCompare(a.timestamp ?? "")
        )
        .slice(0, 100),
    [filteredRecords]
  );

  const activeCount =
    selectedSystems.length > 0
      ? selectedSystems.length
      : systemIds.length;

  // ✅ FIXED TYPES (sticky issue resolved)
  const TH: React.CSSProperties = {
    padding: "7px 12px",
    textAlign: "left",
    fontSize: 10,
    fontWeight: 700,
    fontFamily: "'Inter', system-ui, sans-serif",
    letterSpacing: "0.6px",
    color: colors.text,
    borderBottom: `1px solid ${colors.border}`,
    background: colors.bg,
    whiteSpace: "nowrap",
    position: "sticky" as const,   // ✅ FIX HERE
    top: 0,
    zIndex: 2,
  };

  const TD: React.CSSProperties = {
    padding: "6px 12px",
    fontSize: 12,
    fontFamily: "'Inter', system-ui, sans-serif",
    color: colors.text,
    borderBottom: `1px solid ${colors.border}50`,
    whiteSpace: "nowrap",
    fontWeight: 500,
  };

  return (
    <div
      style={{
        background: colors.bg,
        border: `1px solid ${colors.border}`,
        borderRadius: 10,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* HEADER */}
      <div
        style={{
          padding: "9px 16px",
          borderBottom: `1px solid ${colors.border}`,
          background: colors.headerBg,
          display: "flex",
          alignItems: "center",
          gap: 8,
        }}
      >
        <div
          style={{
            width: 6,
            height: 6,
            borderRadius: "50%",
            background: "#00e5ff",
            boxShadow: "0 0 6px #00e5ff",
          }}
        />

        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: colors.text,
            letterSpacing: "1px",
            fontFamily: "'Inter', system-ui, sans-serif",
          }}
        >
          FREQUENCY INTERCEPT LOG
        </span>

        <span
          style={{
            marginLeft: "auto",
            fontSize: 11,
            fontFamily: "'Inter', system-ui, sans-serif",
            color: colors.muted,
            fontWeight: 500,
          }}
        >
          {rows.length} RECORDS · {activeCount} SYSTEM
          {activeCount !== 1 ? "S" : ""}
        </span>
      </div>

      {/* TABLE */}
      <div
        style={{
          overflowX: "auto",
          maxHeight: 190,
          overflowY: "auto",
        }}
      >
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            minWidth: 700,
          }}
        >
          <thead>
            <tr>
              {[
                "SYSTEM",
                "FREQUENCY",
                "POWER",
                "SNR",
                "DOA",
                "LAT",
                "LON",
                "TIME",
              ].map((h) => (
                <th key={h} style={TH}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {rows.length === 0 && (
              <tr>
                <td
                  colSpan={8}
                  style={{
                    ...TD,
                    textAlign: "center",
                    color: colors.muted,
                    padding: 20,
                  }}
                >
                  No data — waiting for WebSocket stream
                </td>
              </tr>
            )}

            {rows.map((r, i) => {
              const color = systemColor(r.system_id, systemIds);

              return (
                <tr
                  key={`${r.id}-${i}`}
                  style={{
                    background:
                      i % 2 === 0 ? colors.rowAlt : "transparent",
                    borderLeft: `2px solid ${color}50`,
                  }}
                >
                  <td style={{ ...TD, fontWeight: 700, color }}>
                    {r.system_id}
                  </td>

                  <td style={{ ...TD, color: "#7dd3fc", fontWeight: 700 }}>
                    {r.freq.toFixed(1)} MHz
                  </td>

                  <td
                    style={{
                      ...TD,
                      color:
                        r.power > -75
                          ? "#4ade80"
                          : r.power > -85
                          ? "#fbbf24"
                          : "#f87171",
                      fontWeight: 700,
                    }}
                  >
                    {r.power.toFixed(0)} dBm
                  </td>

                  <td style={{ ...TD, color: colors.text }}>
                    {r.snr.toFixed(0)} dB
                  </td>

                  <td style={{ ...TD, fontWeight: 600, color: colors.text }}>
                    {isNaN(r.doa) ? "—" : `${r.doa.toFixed(0)}°`}
                  </td>

                  <td style={{ ...TD, color: colors.muted }}>
                    {r.lat.toFixed(4)}
                  </td>

                  <td style={{ ...TD, color: colors.muted }}>
                    {r.lon.toFixed(4)}
                  </td>

                  <td style={{ ...TD, color: colors.muted }}>
                    {r.timestamp
                      ? new Date(r.timestamp).toLocaleTimeString()
                      : "—"}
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
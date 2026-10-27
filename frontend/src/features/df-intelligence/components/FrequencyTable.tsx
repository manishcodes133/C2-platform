// // import React, { useMemo } from "react";
// // import { useDFContext } from "../context/DFContext";
// // import { systemColor } from "../utils/triangulation";

// // const C = { bg: "#060d1a", border: "#0e2a45" };

// // const TH: React.CSSProperties = {
// //   padding: "7px 12px", textAlign: "left", fontSize: 10, fontWeight: 700,
// //   fontFamily: "'Inter', system-ui, sans-serif", letterSpacing: "0.6px", color: "#e0f7ff",
// //   borderBottom: `1px solid ${C.border}`, background: "#060d1a",
// //   whiteSpace: "nowrap", position: "sticky", top: 0, zIndex: 2,
// // };
// // const TD: React.CSSProperties = {
// //   padding: "6px 12px", fontSize: 12, fontFamily: "'Inter', system-ui, sans-serif",
// //   color: "#d0e8f8", borderBottom: `1px solid rgba(14,42,69,0.5)`, whiteSpace: "nowrap", fontWeight: 500,
// // };

// // export default function FrequencyTable() {
// //   const { filteredRecords, systemIds, selectedSystems } = useDFContext();

// //   // Show latest 100 records sorted by timestamp desc
// //   const rows = useMemo(() =>
// //     [...filteredRecords]
// //       .sort((a, b) => (b.timestamp ?? "").localeCompare(a.timestamp ?? ""))
// //       .slice(0, 100),
// //     [filteredRecords]
// //   );

// //   const activeCount = selectedSystems.length > 0 ? selectedSystems.length : systemIds.length;

// //   return (
// //     <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden", display: "flex", flexDirection: "column" }}>
// //       <div style={{ padding: "9px 16px", borderBottom: `1px solid ${C.border}`, background: "rgba(0,229,255,0.04)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
// //         <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#00e5ff", boxShadow: "0 0 6px #00e5ff" }} />
// //         <span style={{ fontSize: 11, fontWeight: 700, color: "#e0f7ff", letterSpacing: "1px", fontFamily: "'Inter', system-ui, sans-serif" }}>
// //           FREQUENCY INTERCEPT LOG
// //         </span>
// //         <span style={{ marginLeft: "auto", fontSize: 11, fontFamily: "'Inter', system-ui, sans-serif", color: "#8ba3c0", fontWeight: 500 }}>
// //           {rows.length} RECORDS · {activeCount} SYSTEM{activeCount !== 1 ? "S" : ""}
// //         </span>
// //       </div>
// //       <div style={{ overflowX: "auto", maxHeight: 190, overflowY: "auto" }}>
// //         <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 700 }}>
// //           <thead>
// //             <tr>
// //               {["SYSTEM", "FREQUENCY", "POWER", "SNR", "DOA", "LAT", "LON", "TIME"].map((h) => (
// //                 <th key={h} style={TH}>{h}</th>
// //               ))}
// //             </tr>
// //           </thead>
// //           <tbody>
// //             {rows.length === 0 && (
// //               <tr>
// //                 <td colSpan={8} style={{ ...TD, textAlign: "center", color: "#8ba3c0", padding: 20 }}>
// //                   No data — waiting for WebSocket stream
// //                 </td>
// //               </tr>
// //             )}
// //             {rows.map((r, i) => {
// //               const color = systemColor(r.system_id, systemIds);
// //               return (
// //                 <tr key={`${r.id}-${i}`} style={{
// //                   background: i % 2 === 0 ? "rgba(11,26,46,0.5)" : "transparent",
// //                   borderLeft: `2px solid ${color}50`,
// //                   transition: "background 0.15s",
// //                 }}>
// //                   <td style={{ ...TD, fontWeight: 700, color }}>{r.system_id}</td>
// //                   <td style={{ ...TD, color: "#7dd3fc", fontWeight: 700 }}>{r.freq.toFixed(1)} MHz</td>
// //                   <td style={{ ...TD, color: r.power > -75 ? "#4ade80" : r.power > -85 ? "#fbbf24" : "#f87171", fontWeight: 700 }}>
// //                     {r.power.toFixed(0)} dBm
// //                   </td>
// //                   <td style={{ ...TD, color: r.snr > 15 ? "#4ade80" : "#d0e8f8" }}>{r.snr.toFixed(0)} dB</td>
// //                   <td style={{ ...TD, color: "#d0e8f8", fontWeight: 600 }}>{isNaN(r.doa) ? "—" : `${r.doa.toFixed(0)}°`}</td>
// //                   <td style={{ ...TD, color: "#8ba3c0" }}>{r.lat.toFixed(4)}</td>
// //                   <td style={{ ...TD, color: "#8ba3c0" }}>{r.lon.toFixed(4)}</td>
// //                   <td style={{ ...TD, color: "#8ba3c0" }}>
// //                     {r.timestamp ? new Date(r.timestamp).toLocaleTimeString() : "—"}
// //                   </td>
// //                 </tr>
// //               );
// //             })}
// //           </tbody>
// //         </table>
// //       </div>
// //     </div>
// //   );
// // }

// import React, { useMemo, useState, useRef, useEffect } from "react";
// import { createPortal } from "react-dom";
// import { useDFContext } from "../context/DFContext";
// import { systemColor } from "../utils/triangulation";
// import { useTheme } from "../../../context/ThemeContext";

// export default function FrequencyTable() {
//   const { frequencyFilteredRecords, systemIds, selectedSystems } = useDFContext();
//   const { theme } = useTheme();

//   const isDark = theme.mode === "dark";

//   const ALL_COLUMNS = [
//     { id: "SYSTEM ID", label: "System ID" },
//     { id: "FREQUENCY", label: "Frequency" },
//     { id: "BW", label: "BW" },
//     { id: "POWER", label: "Power" },
//     { id: "SNR", label: "SNR" },
//     { id: "DOA", label: "DOA" },
//     { id: "DOA AVG", label: "DOA Avg" },
//     { id: "DOA STD", label: "DOA Std" },
//     { id: "PEAK", label: "Peak" },
//     { id: "DURATION", label: "Duration" },
//     { id: "STATUS", label: "Status" },
//     { id: "LAT", label: "Latitude" },
//     { id: "LON", label: "Longitude" },
//     { id: "TIME", label: "Time" },
//   ];

//   const [visibleCols, setVisibleCols] = useState<Record<string, boolean>>(
//     ALL_COLUMNS.reduce((acc, col) => ({ ...acc, [col.id]: true }), {})
//   );
//   const [showFilter, setShowFilter] = useState(false);

//   // 🎨 THEME COLORS
//   const colors = useMemo(() => ({
//     bg: isDark ? "#060d1a" : "#f5f7fb",
//     border: isDark ? "#0e2a45" : "#d6dee8",
//     text: isDark ? "#e2f0ff" : "#111827",
//     muted: isDark ? "#8ba3c0" : "#374151",
//     headerBg: isDark ? "rgba(0,229,255,0.04)" : "#eef2ff",
//     rowAlt: isDark ? "rgba(11,26,46,0.5)" : "#f3f4f6",
//     primary: theme?.colors?.primary || (isDark ? "#00e5ff" : "#0284c7"),
//   }), [isDark, theme]);

//   const rows = useMemo(
//     () =>
//       [...frequencyFilteredRecords]
//         .sort((a, b) =>
//           (b.timestamp ?? "").localeCompare(a.timestamp ?? "")
//         )
//         .slice(0, 100),
//     [frequencyFilteredRecords]
//   );

//   const buttonRef = useRef<HTMLButtonElement>(null);
//   const dropdownRef = useRef<HTMLDivElement>(null);
//   const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({});

//   const updatePosition = () => {
//     if (!buttonRef.current || !showFilter) return;
//     const rect = buttonRef.current.getBoundingClientRect();
//     const spaceBelow = window.innerHeight - rect.bottom;
//     const spaceAbove = rect.top;

//     // Open upwards if not enough space below AND there is more space above
//     const openUp = spaceBelow < 300 && spaceAbove > spaceBelow;

//     setPopoverStyle({
//       position: "fixed",
//       left: rect.right - 150, // Right-align (width 150)
//       ...(openUp
//         ? { bottom: window.innerHeight - rect.top + 6 }
//         : { top: rect.bottom + 6 }),
//       zIndex: 9999,
//       width: 150,
//       background: colors.bg,
//       border: `1px solid ${colors.border}`,
//       borderRadius: 6,
//       padding: 8,
//       display: "flex",
//       flexDirection: "column",
//       gap: 6,
//       boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
//       maxHeight: "min(400px, 60vh)",
//       overflowY: "auto",
//     });
//   };

//   useEffect(() => {
//     if (showFilter) {
//       updatePosition();
//       // Listen to capture phase to catch scrolls on any container
//       window.addEventListener("scroll", updatePosition, true);
//       window.addEventListener("resize", updatePosition);
//       return () => {
//         window.removeEventListener("scroll", updatePosition, true);
//         window.removeEventListener("resize", updatePosition);
//       };
//     }
//   }, [showFilter, colors]); // colors dependency to update background on theme change

//   useEffect(() => {
//     const handleClick = (e: MouseEvent) => {
//       if (
//         dropdownRef.current &&
//         !dropdownRef.current.contains(e.target as Node) &&
//         buttonRef.current &&
//         !buttonRef.current.contains(e.target as Node)
//       ) {
//         setShowFilter(false);
//       }
//     };
//     if (showFilter) {
//       document.addEventListener("mousedown", handleClick);
//     }
//     return () => document.removeEventListener("mousedown", handleClick);
//   }, [showFilter]);

//   const activeCount =
//     selectedSystems.length > 0
//       ? selectedSystems.length
//       : systemIds.length;

//   // ✅ FIXED TYPES (sticky issue resolved)
//   const TH: React.CSSProperties = {
//     padding: "7px 12px",
//     textAlign: "left",
//     fontSize: 10,
//     fontWeight: 700,
//     fontFamily: "'Inter', system-ui, sans-serif",
//     letterSpacing: "0.6px",
//     color: colors.text,
//     borderBottom: `1px solid ${colors.border}`,
//     background: colors.bg,
//     whiteSpace: "nowrap",
//     position: "sticky" as const,   // ✅ FIX HERE
//     top: 0,
//     zIndex: 2,
//   };

//   const TD: React.CSSProperties = {
//     padding: "6px 12px",
//     fontSize: 12,
//     fontFamily: "'Inter', system-ui, sans-serif",
//     color: colors.text,
//     borderBottom: `1px solid ${colors.border}50`,
//     whiteSpace: "nowrap",
//     fontWeight: 500,
//   };

//   return (
//     <div
//       style={{
//         background: colors.bg,
//         border: `1px solid ${colors.border}`,
//         borderRadius: 10,
//         overflow: "hidden",
//         display: "flex",
//         flexDirection: "column",
//       }}
//     >
//       {/* HEADER */}
//       <div
//         style={{
//           padding: "9px 16px",
//           borderBottom: `1px solid ${colors.border}`,
//           background: colors.headerBg,
//           display: "flex",
//           alignItems: "center",
//           gap: 8,
//         }}
//       >
//         <div
//           style={{
//             width: 6,
//             height: 6,
//             borderRadius: "50%",
//             background: "#00e5ff",
//             boxShadow: "0 0 6px #00e5ff",
//           }}
//         />

//         <span
//           style={{
//             fontSize: 11,
//             fontWeight: 700,
//             color: colors.text,
//             letterSpacing: "1px",
//             fontFamily: "'Inter', system-ui, sans-serif",
//           }}
//         >
//           FREQUENCY INTERCEPT LOG
//         </span>

//         <span
//           style={{
//             marginLeft: "auto",
//             fontSize: 11,
//             fontFamily: "'Inter', system-ui, sans-serif",
//             color: colors.muted,
//             fontWeight: 500,
//             display: "flex",
//             alignItems: "center",
//             gap: 12,
//           }}
//         >
//           <span>
//             {rows.length} RECORDS · {activeCount} SYSTEM
//             {activeCount !== 1 ? "S" : ""}
//           </span>
//           <div style={{ position: "relative" }}>
//             <button
//               ref={buttonRef}
//               onClick={() => setShowFilter((p) => !p)}
//               style={{
//                 background: showFilter ? (theme.mode === "light" ? `${colors.primary}15` : "rgba(0, 229, 255, 0.15)") : "transparent",
//                 border: `1px solid ${showFilter ? (theme.mode === "light" ? colors.primary : "#00e5ff") : colors.border}`,
//                 color: theme.mode === "light" ? colors.primary : "#00e5ff",
//                 padding: "4px 10px",
//                 borderRadius: 6,
//                 cursor: "pointer",
//                 fontSize: 10,
//                 display: "flex",
//                 alignItems: "center",
//                 justifyContent: "center",
//                 gap: 6
//               }}
//             >
//               <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon></svg>
//               Filter {showFilter ? '⥣' : '⥣'}
//             </button>
//             {showFilter && createPortal(
//               <div ref={dropdownRef} style={popoverStyle}>
//                 {ALL_COLUMNS.map(col => (
//                   <label key={col.id} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: colors.text, cursor: "pointer" }}>
//                     <input
//                       type="checkbox"
//                       checked={visibleCols[col.id]}
//                       onChange={(e) => setVisibleCols(p => ({ ...p, [col.id]: e.target.checked }))}
//                     />
//                     {col.label}
//                   </label>
//                 ))}
//               </div>,
//               document.body
//             )}
//           </div>
//         </span>
//       </div>

//       {/* TABLE */}
//       <div
//         style={{
//           overflowX: "auto",
//           maxHeight: 190,
//           overflowY: "auto",
//         }}
//       >
//         <table
//           style={{
//             width: "100%",
//             borderCollapse: "collapse",
//             minWidth: 700,
//           }}
//         >
//           <thead>
//             <tr>
//               {ALL_COLUMNS.filter(col => visibleCols[col.id]).map((col) => (
//                 <th key={col.id} style={TH}>
//                   {col.id}
//                 </th>
//               ))}
//             </tr>
//           </thead>

//           <tbody>
//             {rows.length === 0 && (
//               <tr>
//                 <td
//                   colSpan={Object.values(visibleCols).filter(Boolean).length}
//                   style={{
//                     ...TD,
//                     textAlign: "center",
//                     color: colors.muted,
//                     padding: 20,
//                   }}
//                 >
//                   No data — waiting for WebSocket stream
//                 </td>
//               </tr>
//             )}

//             {rows.map((r, i) => {
//               const color = systemColor(r.system_id, systemIds);

//               return (
//                 <tr
//                   key={`${r.id}-${i}`}
//                   style={{
//                     background:
//                       i % 2 === 0 ? colors.rowAlt : "transparent",
//                     borderLeft: `2px solid ${color}50`,
//                   }}
//                 >
//                   {visibleCols["SYSTEM ID"] && (
//                     <td style={{ ...TD, fontWeight: 700, color }}>
//                       {r.system_id}
//                     </td>
//                   )}
//                   {visibleCols["FREQUENCY"] && (
//                     <td style={{ ...TD, color: "#7dd3fc", fontWeight: 700 }}>
//                       {r.freq.toFixed(1)} MHz
//                     </td>
//                   )}
//                   {visibleCols["BW"] && (
//                     <td style={{ ...TD, color: colors.text }}>
//                       {r.bw !== undefined ? `${r.bw.toFixed(1)} kHz` : "—"}
//                     </td>
//                   )}
//                   {visibleCols["POWER"] && (
//                     <td
//                       style={{
//                         ...TD,
//                         color:
//                           r.power > -75
//                             ? "#4ade80"
//                             : r.power > -85
//                               ? "#fbbf24"
//                               : "#f87171",
//                         fontWeight: 700,
//                       }}
//                     >
//                       {r.power.toFixed(0)} dBm
//                     </td>
//                   )}
//                   {visibleCols["SNR"] && (
//                     <td style={{ ...TD, color: colors.text }}>
//                       {r.snr.toFixed(0)} dB
//                     </td>
//                   )}
//                   {visibleCols["DOA"] && (
//                     <td style={{ ...TD, fontWeight: 600, color: colors.text }}>
//                       {isNaN(r.doa) ? "—" : `${r.doa.toFixed(0)}°`}
//                     </td>
//                   )}
//                   {visibleCols["DOA AVG"] && (
//                     <td style={{ ...TD, color: colors.text }}>
//                       {r.doa_avg !== undefined ? `${r.doa_avg.toFixed(1)}°` : "—"}
//                     </td>
//                   )}
//                   {visibleCols["DOA STD"] && (
//                     <td style={{ ...TD, color: colors.text }}>
//                       {r.doa_std !== undefined ? `${r.doa_std.toFixed(1)}°` : "—"}
//                     </td>
//                   )}
//                   {visibleCols["PEAK"] && (
//                     <td style={{ ...TD, color: colors.text }}>
//                       {r.peak !== undefined ? r.peak.toFixed(1) : "—"}
//                     </td>
//                   )}
//                   {visibleCols["DURATION"] && (
//                     <td style={{ ...TD, color: colors.text }}>
//                       {r.duration !== undefined ? `${r.duration} ms` : "—"}
//                     </td>
//                   )}
//                   {visibleCols["STATUS"] && (
//                     <td style={{ ...TD, color: colors.text }}>
//                       {r.status || "—"}
//                     </td>
//                   )}
//                   {visibleCols["LAT"] && (
//                     <td style={{ ...TD, color: colors.muted }}>
//                       {r.lat.toFixed(4)}
//                     </td>
//                   )}
//                   {visibleCols["LON"] && (
//                     <td style={{ ...TD, color: colors.muted }}>
//                       {r.lon.toFixed(4)}
//                     </td>
//                   )}
//                   {visibleCols["TIME"] && (
//                     <td style={{ ...TD, color: colors.muted }}>
//                       {r.timestamp
//                         ? new Date(r.timestamp).toLocaleTimeString()
//                         : "—"}
//                     </td>
//                   )}
//                 </tr>
//               );
//             })}
//           </tbody>
//         </table>
//       </div>
//     </div>
//   );
// }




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


// import React, { useMemo, useState, useRef, useEffect } from "react";
// import { createPortal } from "react-dom";
// import { useDFContext } from "../context/DFContext";
// import { systemColor } from "../utils/triangulation";
// import { useTheme } from "../../../context/ThemeContext";
// import api from "../../../api/axios";
// import { apuApi, apuErrorMessage, type ApuTrackStatus } from "../../../api/apu";
// import { Radio, ChevronDown, Filter, Zap } from "lucide-react";

// export default function FrequencyTable() {
//   const { frequencyFilteredRecords, systemIds, selectedSystems } = useDFContext();
//   const { theme } = useTheme();

//   const isDark = theme.mode === "dark";

//   const ALL_COLUMNS = [
//     { id: "SYSTEM ID", label: "System ID" },
//     { id: "TARGET ID", label: "Target ID" },
//     { id: "MODULATION", label: "Modulation" },
//     { id: "TARGET TYPE", label: "Target Type" },
//     { id: "CATEGORY", label: "Category" },
//     { id: "COUNTRY", label: "Country" },
//     { id: "PROFILE ID", label: "Profile ID" },
//     { id: "SOURCE", label: "Source" },
//     { id: "SEQ", label: "Sequence" },
//     { id: "SCHEMA", label: "Schema" },
//     { id: "FREQUENCY", label: "Frequency" },
//     { id: "BW", label: "BW" },
//     { id: "POWER", label: "Power" },
//     { id: "SNR", label: "SNR" },
//     { id: "DOA", label: "DOA" },
//     { id: "DOA AVG", label: "DOA Avg" },
//     { id: "DOA STD", label: "DOA Std" },
//     { id: "PEAK", label: "Peak" },
//     { id: "DURATION", label: "Duration" },
//     { id: "STATUS", label: "Status" },
//     { id: "LAT", label: "Latitude" },
//     { id: "LON", label: "Longitude" },
//     { id: "TIME", label: "Time" },
//     { id: "PACKET TIME", label: "Packet Time" },
//   ];

//   const [visibleCols, setVisibleCols] = useState<Record<string, boolean>>(
//     ALL_COLUMNS.reduce((acc, col) => ({ ...acc, [col.id]: true }), {})
//   );
//   const [showFilter, setShowFilter] = useState(false);
//   const [selectedTargetId, setSelectedTargetId] = useState("ALL");
//   const [jammerLoading, setJammerLoading] = useState(false);

//   // Enable TCP forwarding for the selected target when Jammer Simulator is clicked.
//   const handleJammerSimulatorClick = async () => {
//     if (selectedTargetId === "ALL") {
//       window.alert("Please select a specific Target ID before opening the Jammer Simulator.");
//       return;
//     }

//     const matchingRecord = rows.find(
//       (row) => row.target_id === selectedTargetId
//     );
//     const systemId =
//       matchingRecord?.system_id ||
//       selectedSystems[0] ||
//       systemIds[0];

//     if (!systemId) {
//       window.alert("No DF system is available for the selected target.");
//       return;
//     }

//     setJammerLoading(true);
//     try {
//       const response = await api.post(
//         "http://localhost:8000/direction-finders/tcp-forwarder/toggle",
//         {
//           system_id: systemId,
//           enabled: true,
//           target_id: selectedTargetId,
//         }
//       );

//       setSimulatorMenuOpen(false);
//       window.alert(
//         `Jammer TCP forwarding enabled for ${selectedTargetId}.`
//       );
//     } catch (error: any) {
//       const detail =
//         error?.response?.data?.detail ||
//         error?.response?.data?.message ||
//         error?.message ||
//         "Unknown error";
//       window.alert(`Failed to enable Jammer TCP forwarding: ${detail}`);
//     } finally {
//       setJammerLoading(false);
//     }
//   };
//   const [apuLoading, setApuLoading] = useState(false);
//   const [apuTrack, setApuTrack] = useState<ApuTrackStatus | null>(null);
//   const isTrackingSelected =
//     !!apuTrack?.enabled && apuTrack.target_id === selectedTargetId;

//   useEffect(() => {
//     apuApi.trackStatus().then(setApuTrack).catch(() => {});
//   }, []);

//   // Point the APU at the selected target's DOA; the backend keeps following
//   // the target's live DOA until tracking is stopped.
//   const handleApuSimulatorClick = async () => {
//     if (isTrackingSelected) {
//       setApuLoading(true);
//       try {
//         setApuTrack(await apuApi.trackStop());
//         setSimulatorMenuOpen(false);
//         window.alert(`APU tracking stopped for ${selectedTargetId}.`);
//       } catch (error) {
//         window.alert(`Failed to stop APU tracking: ${apuErrorMessage(error)}`);
//       } finally {
//         setApuLoading(false);
//       }
//       return;
//     }

//     if (selectedTargetId === "ALL") {
//       window.alert("Please select a specific Target ID before opening the APU Simulator.");
//       return;
//     }

//     const matchingRecord = rows.find(
//       (row) => row.target_id === selectedTargetId
//     );
//     if (!matchingRecord) {
//       window.alert(`No live reading for ${selectedTargetId}.`);
//       return;
//     }

//     setApuLoading(true);
//     try {
//       const status = await apuApi.trackTarget(
//         selectedTargetId,
//         matchingRecord.system_id,
//         isNaN(matchingRecord.doa) ? undefined : matchingRecord.doa
//       );
//       setApuTrack(status);
//       setSimulatorMenuOpen(false);
//       window.alert(
//         status.last_error
//           ? `APU tracking ${selectedTargetId}, but the APU refused the move: ${status.last_error}`
//           : `APU now tracking ${selectedTargetId} (DOA ${matchingRecord.doa.toFixed(0)}°).`
//       );
//     } catch (error) {
//       window.alert(`Failed to start APU tracking: ${apuErrorMessage(error)}`);
//     } finally {
//       setApuLoading(false);
//     }
//   };

//   const [simulatorMenuOpen, setSimulatorMenuOpen] = useState(false);
//   const simulatorButtonRef = useRef<HTMLButtonElement>(null);
//   const [simulatorPosition, setSimulatorPosition] = useState({ top: 0, left: 0 });

//   // 🎨 THEME COLORS
//   const colors = useMemo(() => ({
//     bg: isDark ? "#060d1a" : "#f5f7fb",
//     border: isDark ? "#0e2a45" : "#d6dee8",
//     text: isDark ? "#e2f0ff" : "#111827",
//     muted: isDark ? "#8ba3c0" : "#374151",
//     headerBg: isDark ? "rgba(0,229,255,0.04)" : "#eef2ff",
//     rowAlt: isDark ? "rgba(11,26,46,0.5)" : "#f3f4f6",
//     primary: theme?.colors?.primary || (isDark ? "#00e5ff" : "#0284c7"),
//   }), [isDark, theme]);

//   // Re-evaluate target expiry every second
//   const [nowTick, setNowTick] = useState(() => Date.now());
//   useEffect(() => {
//     const t = setInterval(() => setNowTick(Date.now()), 1000);
//     return () => clearInterval(t);
//   }, []);

//   // One row per station + target, showing its latest reading (updated in place).
//   // A target that has not reported for TARGET_TTL_MS is dropped.
//   const rows = useMemo(() => {
//     const TARGET_TTL_MS = 10000;
//     const latest = new Map<string, (typeof frequencyFilteredRecords)[number]>();
//     for (const rec of frequencyFilteredRecords) {
//       const key = `${rec.system_id}|${rec.target_id ?? ""}`;
//       const prev = latest.get(key);
//       if (!prev || (rec.timestamp ?? "") > (prev.timestamp ?? "")) latest.set(key, rec);
//     }
//     return [...latest.values()]
//       .filter((r) => {
//         const t = r.timestamp ? new Date(r.timestamp).getTime() : 0;
//         return nowTick - t <= TARGET_TTL_MS;
//       })
//       .sort(
//         (a, b) =>
//           a.system_id.localeCompare(b.system_id) ||
//           (a.target_id ?? "").localeCompare(b.target_id ?? "")
//       );
//   }, [frequencyFilteredRecords, nowTick]);

//   const targetOptions = useMemo(
//     () =>
//       [...new Set(rows.map((row) => row.target_id).filter(
//         (targetId): targetId is string => Boolean(targetId)
//       ))].sort((a, b) => a.localeCompare(b)),
//     [rows]
//   );

//   const displayedRows = useMemo(
//     () =>
//       selectedTargetId === "ALL"
//         ? rows
//         : rows.filter((row) => row.target_id === selectedTargetId),
//     [rows, selectedTargetId]
//   );

//   // Keep the simulator menu inside the viewport and align it with its button.
//   const updateSimulatorPosition = () => {
//     if (!simulatorButtonRef.current) return;

//     const rect = simulatorButtonRef.current.getBoundingClientRect();
//     const menuWidth = 205;
//     const menuHeight = 150;
//     const gap = 6;
//     const viewportPadding = 8;

//     const spaceBelow = window.innerHeight - rect.bottom;
//     const spaceAbove = rect.top;
//     const openUp = spaceBelow < menuHeight + gap && spaceAbove > spaceBelow;

//     const left = Math.max(
//       viewportPadding,
//       Math.min(
//         rect.right - menuWidth,
//         window.innerWidth - menuWidth - viewportPadding
//       )
//     );

//     const top = openUp
//       ? Math.max(viewportPadding, rect.top - menuHeight - gap)
//       : Math.min(
//           rect.bottom + gap,
//           window.innerHeight - menuHeight - viewportPadding
//         );

//     setSimulatorPosition({ top, left });
//   };

//   const openSimulatorMenu = () => {
//     if (!simulatorMenuOpen) {
//       updateSimulatorPosition();
//     }
//     setSimulatorMenuOpen((previous) => !previous);
//   };

//   useEffect(() => {
//     if (!simulatorMenuOpen) return;

//     updateSimulatorPosition();
//     window.addEventListener("resize", updateSimulatorPosition);
//     window.addEventListener("scroll", updateSimulatorPosition, true);

//     return () => {
//       window.removeEventListener("resize", updateSimulatorPosition);
//       window.removeEventListener("scroll", updateSimulatorPosition, true);
//     };
//   }, [simulatorMenuOpen]);

//   const buttonRef = useRef<HTMLButtonElement>(null);
//   const dropdownRef = useRef<HTMLDivElement>(null);
//   const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({});

//   const updatePosition = () => {
//     if (!buttonRef.current || !showFilter) return;
//     const rect = buttonRef.current.getBoundingClientRect();
//     const spaceBelow = window.innerHeight - rect.bottom;
//     const spaceAbove = rect.top;

//     // Open upwards if not enough space below AND there is more space above
//     const openUp = spaceBelow < 300 && spaceAbove > spaceBelow;

//     setPopoverStyle({
//       position: "fixed",
//       left: rect.right - 150, // Right-align (width 150)
//       ...(openUp
//         ? { bottom: window.innerHeight - rect.top + 6 }
//         : { top: rect.bottom + 6 }),
//       zIndex: 9999,
//       width: 150,
//       background: colors.bg,
//       border: `1px solid ${colors.border}`,
//       borderRadius: 6,
//       padding: 8,
//       display: "flex",
//       flexDirection: "column",
//       gap: 6,
//       boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
//       maxHeight: "min(400px, 60vh)",
//       overflowY: "auto",
//     });
//   };

//   useEffect(() => {
//     if (showFilter) {
//       updatePosition();
//       // Listen to capture phase to catch scrolls on any container
//       window.addEventListener("scroll", updatePosition, true);
//       window.addEventListener("resize", updatePosition);
//       return () => {
//         window.removeEventListener("scroll", updatePosition, true);
//         window.removeEventListener("resize", updatePosition);
//       };
//     }
//   }, [showFilter, colors]); // colors dependency to update background on theme change

//   useEffect(() => {
//     const handleClick = (e: MouseEvent) => {
//       if (
//         dropdownRef.current &&
//         !dropdownRef.current.contains(e.target as Node) &&
//         buttonRef.current &&
//         !buttonRef.current.contains(e.target as Node)
//       ) {
//         setShowFilter(false);
//       }
//     };
//     if (showFilter) {
//       document.addEventListener("mousedown", handleClick);
//     }
//     return () => document.removeEventListener("mousedown", handleClick);
//   }, [showFilter]);

//   const activeCount =
//     selectedSystems.length > 0
//       ? selectedSystems.length
//       : systemIds.length;

//   // ✅ FIXED TYPES (sticky issue resolved)
//   const TH: React.CSSProperties = {
//     padding: "7px 12px",
//     textAlign: "left",
//     fontSize: 10,
//     fontWeight: 700,
//     fontFamily: "'Inter', system-ui, sans-serif",
//     letterSpacing: "0.6px",
//     color: colors.text,
//     borderBottom: `1px solid ${colors.border}`,
//     background: colors.bg,
//     whiteSpace: "nowrap",
//     position: "sticky" as const,   // ✅ FIX HERE
//     top: 0,
//     zIndex: 2,
//   };

//   const TD: React.CSSProperties = {
//     padding: "6px 12px",
//     fontSize: 12,
//     fontFamily: "'Inter', system-ui, sans-serif",
//     color: colors.text,
//     borderBottom: `1px solid ${colors.border}50`,
//     whiteSpace: "nowrap",
//     fontWeight: 500,
//   };

//   return (
//     <div
//       style={{
//         background: colors.bg,
//         border: `1px solid ${colors.border}`,
//         borderRadius: 10,
//         overflow: "hidden",
//         display: "flex",
//         flexDirection: "column",
//       }}
//     >
//       {/* HEADER */}
//       <div
//         style={{
//           padding: "9px 16px",
//           borderBottom: `1px solid ${colors.border}`,
//           background: colors.headerBg,
//           display: "flex",
//           alignItems: "center",
//           gap: 8,
//         }}
//       >
//         <div
//           style={{
//             width: 6,
//             height: 6,
//             borderRadius: "50%",
//             background: "#00e5ff",
//             boxShadow: "0 0 6px #00e5ff",
//           }}
//         />

//         <span
//           style={{
//             fontSize: 11,
//             fontWeight: 700,
//             color: colors.text,
//             letterSpacing: "1px",
//             fontFamily: "'Inter', system-ui, sans-serif",
//           }}
//         >
//           FREQUENCY INTERCEPT LOG
//         </span>



//         <div
//           style={{
//             marginLeft: "auto",
//             display: "flex",
//             alignItems: "center",
//             gap: 8,
//             minWidth: 0,
//           }}
//         >
//           <span
//             style={{
//               fontSize: 11,
//               fontFamily: "'Inter', system-ui, sans-serif",
//               color: colors.muted,
//               fontWeight: 500,
//               whiteSpace: "nowrap",
//             }}
//           >
//             {displayedRows.length} TARGET{displayedRows.length !== 1 ? "S" : ""} · {activeCount} SYSTEM
//             {activeCount !== 1 ? "S" : ""}
//           </span>

//           {/* TARGET ID FILTER */}
//           <select
//             aria-label="Filter records by target ID"
//             value={selectedTargetId}
//             onChange={(e) => setSelectedTargetId(e.target.value)}
//             style={{
//               height: 29,
//               maxWidth: 150,
//               minWidth: 110,
//               padding: "4px 8px",
//               borderRadius: 6,
//               border: `1px solid ${
//                 selectedTargetId !== "ALL" ? colors.primary : colors.border
//               }`,
//               background: colors.bg,
//               color: colors.text,
//               fontSize: 10,
//               fontWeight: 600,
//               outline: "none",
//               cursor: "pointer",
//               flexShrink: 0,
//             }}
//           >
//             <option value="ALL">All Targets</option>
//             {targetOptions.map((targetId) => (
//               <option key={targetId} value={targetId}>
//                 {targetId}
//               </option>
//             ))}
//           </select>

//           {/* SIMULATORS BUTTON */}
//           <button
//             ref={simulatorButtonRef}
//             type="button"
//             aria-haspopup="menu"
//             aria-expanded={simulatorMenuOpen}
//             onClick={openSimulatorMenu}
//             style={{
//               display: "flex",
//               alignItems: "center",
//               justifyContent: "center",
//               gap: 5,
//               padding: "4px 10px",
//               borderRadius: 6,
//               cursor: "pointer",
//               fontSize: 10,
//               whiteSpace: "nowrap",
//               border: `1px solid ${
//                 simulatorMenuOpen ? colors.primary : colors.border
//               }`,
//               background: simulatorMenuOpen
//                 ? `${colors.primary}18`
//                 : "transparent",
//               color: colors.primary,
//             }}
//           >
//             <Radio size={13} />
//             Simulators
//             <ChevronDown size={12} />
//           </button>

//           {/* COLUMN FILTER BUTTON */}
//           <button
//             ref={buttonRef}
//             type="button"
//             aria-expanded={showFilter}
//             onClick={() => setShowFilter((previous) => !previous)}
//             style={{
//               background: showFilter
//                 ? (theme.mode === "light" ? `${colors.primary}15` : "rgba(0, 229, 255, 0.15)")
//                 : "transparent",
//               border: `1px solid ${
//                 showFilter
//                   ? (theme.mode === "light" ? colors.primary : "#00e5ff")
//                   : colors.border
//               }`,
//               color: theme.mode === "light" ? colors.primary : "#00e5ff",
//               padding: "4px 10px",
//               borderRadius: 6,
//               cursor: "pointer",
//               fontSize: 10,
//               display: "flex",
//               alignItems: "center",
//               justifyContent: "center",
//               gap: 6,
//               whiteSpace: "nowrap",
//             }}
//           >
//             <Filter size={12} />
//             Filter
//             <ChevronDown size={12} />
//           </button>
//         </div>
//       </div>

//       {/* COLUMN FILTER DROPDOWN */}
//       {showFilter &&
//         createPortal(
//           <div ref={dropdownRef} style={popoverStyle}>
//             {ALL_COLUMNS.map((col) => (
//               <label
//                 key={col.id}
//                 style={{
//                   display: "flex",
//                   alignItems: "center",
//                   gap: 6,
//                   fontSize: 11,
//                   color: colors.text,
//                   cursor: "pointer",
//                 }}
//               >
//                 <input
//                   type="checkbox"
//                   checked={visibleCols[col.id]}
//                   onChange={(e) =>
//                     setVisibleCols((previous) => ({
//                       ...previous,
//                       [col.id]: e.target.checked,
//                     }))
//                   }
//                 />
//                 {col.label}
//               </label>
//             ))}
//           </div>,
//           document.body
//         )}

//       {/* SIMULATOR MENU */}
//       {simulatorMenuOpen &&
//         createPortal(
//           <>
//             <button
//               type="button"
//               aria-label="Close simulator menu"
//               onClick={() => setSimulatorMenuOpen(false)}
//               style={{
//                 position: "fixed",
//                 inset: 0,
//                 zIndex: 9998,
//                 border: 0,
//                 padding: 0,
//                 background: "transparent",
//               }}
//             />

//             <div
//               role="menu"
//               aria-label="Simulator options"
//               style={{
//                 position: "fixed",
//                 top: simulatorPosition.top,
//                 left: simulatorPosition.left,
//                 width: 205,
//                 maxWidth: "calc(100vw - 16px)",
//                 maxHeight: "calc(100vh - 16px)",
//                 overflowY: "auto",
//                 boxSizing: "border-box",
//                 padding: 8,
//                 display: "flex",
//                 flexDirection: "column",
//                 gap: 8,
//                 border: `1px solid ${colors.border}`,
//                 borderRadius: 10,
//                 background: isDark ? "#0b1728" : "#ffffff",
//                 boxShadow: "0 12px 32px rgba(0,0,0,0.35)",
//                 zIndex: 9999,
//               }}
//             >
//               <div
//                 style={{
//                   padding: "4px 5px 8px",
//                   color: colors.muted,
//                   fontSize: 10,
//                   fontWeight: 800,
//                   letterSpacing: "1px",
//                   borderBottom: `1px solid ${colors.border}`,
//                 }}
//               >
//                 SELECT SIMULATOR
//               </div>

//               <button
//                 type="button"
//                 role="menuitem"
//                 onClick={handleApuSimulatorClick}
//                 disabled={apuLoading}
//                 style={{
//                   display: "flex",
//                   alignItems: "center",
//                   gap: 9,
//                   width: "100%",
//                   padding: 10,
//                   borderRadius: 7,
//                   border: "1px solid rgba(17,193,202,0.4)",
//                   background: "rgba(17,193,202,0.10)",
//                   color: isDark ? "#67e8f9" : "#087f8c",
//                   textAlign: "left",
//                   fontSize: 12,
//                   fontWeight: 700,
//                   cursor: "pointer",
//                 }}
//               >
//                 <Radio size={16} />
//                 {apuLoading
//                   ? "Sending DOA..."
//                   : isTrackingSelected
//                     ? "Stop APU Tracking"
//                     : "APU Simulator"}
//               </button>

//               <button
//                 type="button"
//                 role="menuitem"
//                 onClick={handleJammerSimulatorClick}
//                 disabled={jammerLoading}
//                 style={{
//                   display: "flex",
//                   alignItems: "center",
//                   gap: 9,
//                   width: "100%",
//                   padding: 10,
//                   borderRadius: 7,
//                   border: "1px solid rgba(168,85,247,0.4)",
//                   background: "rgba(168,85,247,0.10)",
//                   color: isDark ? "#d8b4fe" : "#7e22ce",
//                   textAlign: "left",
//                   fontSize: 12,
//                   fontWeight: 700,
//                   cursor: "pointer",
//                 }}
//               >
//                 <Zap size={16} />
//                 {jammerLoading ? "Enabling TCP..." : "Jammer Simulator"}
//               </button>
//             </div>
//           </>,
//           document.body
//         )}

//       {/* TABLE */}
//       <div
//         style={{
//           overflowX: "auto",
//           maxHeight: 190,
//           overflowY: "auto",
//         }}
//       >
//         <table
//           style={{
//             width: "100%",
//             borderCollapse: "collapse",
//             minWidth: 700,
//           }}
//         >
//           <thead>
//             <tr>
//               {ALL_COLUMNS.filter(col => visibleCols[col.id]).map((col) => (
//                 <th key={col.id} style={TH}>
//                   {col.id}
//                 </th>
//               ))}
//             </tr>
//           </thead>

//           <tbody>
//             {displayedRows.length === 0 && (
//               <tr>
//                 <td
//                   colSpan={Object.values(visibleCols).filter(Boolean).length}
//                   style={{
//                     ...TD,
//                     textAlign: "center",
//                     color: colors.muted,
//                     padding: 20,
//                   }}
//                 >
//                   No data — waiting for WebSocket stream
//                 </td>
//               </tr>
//             )}

//             {displayedRows.map((r, i) => {
//               const color = systemColor(r.system_id, systemIds);

//               return (
//                 <tr
//                   key={`${r.system_id}|${r.target_id ?? ""}`}
//                   style={{
//                     background:
//                       i % 2 === 0 ? colors.rowAlt : "transparent",
//                     borderLeft: `2px solid ${color}50`,
//                   }}
//                 >
//                   {visibleCols["SYSTEM ID"] && (
//                     <td style={{ ...TD, fontWeight: 700, color }}>
//                       {r.system_id}
//                     </td>
//                   )}
//                   {visibleCols["TARGET ID"] && (
//                     <td style={{ ...TD, color: colors.text }}>
//                       {r.target_id ?? "—"}
//                     </td>
//                   )}
//                   {visibleCols["MODULATION"] && (
//                     <td style={{ ...TD, color: colors.text }}>
//                       {r.modulation ?? "—"}
//                     </td>
//                   )}
//                   {([
//                     ["TARGET TYPE", r.target_type],
//                     ["CATEGORY", r.category],
//                     ["COUNTRY", r.country],
//                     ["PROFILE ID", r.profile_id],
//                     ["SOURCE", r.source],
//                     ["SEQ", r.sequence],
//                     ["SCHEMA", r.schema_version],
//                   ] as [string, string | number | undefined][]).map(([col, val]) =>
//                     visibleCols[col] ? (
//                       <td key={col} style={{ ...TD, color: colors.text }}>
//                         {val ?? "—"}
//                       </td>
//                     ) : null
//                   )}
//                   {visibleCols["FREQUENCY"] && (
//                     <td style={{ ...TD, color: "#7dd3fc", fontWeight: 700 }}>
//                       {r.freq.toFixed(1)} MHz
//                     </td>
//                   )}
//                   {visibleCols["BW"] && (
//                     <td style={{ ...TD, color: colors.text }}>
//                       {r.bw !== undefined ? `${r.bw.toFixed(1)} kHz` : "—"}
//                     </td>
//                   )}
//                   {visibleCols["POWER"] && (
//                     <td
//                       style={{
//                         ...TD,
//                         color:
//                           r.power > -75
//                             ? "#4ade80"
//                             : r.power > -85
//                               ? "#fbbf24"
//                               : "#f87171",
//                         fontWeight: 700,
//                       }}
//                     >
//                       {r.power.toFixed(0)} dBm
//                     </td>
//                   )}
//                   {visibleCols["SNR"] && (
//                     <td style={{ ...TD, color: colors.text }}>
//                       {r.snr.toFixed(0)} dB
//                     </td>
//                   )}
//                   {visibleCols["DOA"] && (
//                     <td style={{ ...TD, fontWeight: 600, color: colors.text }}>
//                       {isNaN(r.doa) ? "—" : `${r.doa.toFixed(0)}°`}
//                     </td>
//                   )}
//                   {visibleCols["DOA AVG"] && (
//                     <td style={{ ...TD, color: colors.text }}>
//                       {r.doa_avg !== undefined ? `${r.doa_avg.toFixed(1)}°` : "—"}
//                     </td>
//                   )}
//                   {visibleCols["DOA STD"] && (
//                     <td style={{ ...TD, color: colors.text }}>
//                       {r.doa_std !== undefined ? `${r.doa_std.toFixed(1)}°` : "—"}
//                     </td>
//                   )}
//                   {visibleCols["PEAK"] && (
//                     <td style={{ ...TD, color: colors.text }}>
//                       {r.peak !== undefined ? r.peak.toFixed(1) : "—"}
//                     </td>
//                   )}
//                   {visibleCols["DURATION"] && (
//                     <td style={{ ...TD, color: colors.text }}>
//                       {r.duration !== undefined ? `${r.duration} ms` : "—"}
//                     </td>
//                   )}
//                   {visibleCols["STATUS"] && (
//                     <td style={{ ...TD, color: colors.text }}>
//                       {r.status || "—"}
//                     </td>
//                   )}
//                   {visibleCols["LAT"] && (
//                     <td style={{ ...TD, color: colors.muted }}>
//                       {r.lat.toFixed(4)}
//                     </td>
//                   )}
//                   {visibleCols["LON"] && (
//                     <td style={{ ...TD, color: colors.muted }}>
//                       {r.lon.toFixed(4)}
//                     </td>
//                   )}
//                   {visibleCols["TIME"] && (
//                     <td style={{ ...TD, color: colors.muted }}>
//                       {r.timestamp
//                         ? new Date(r.timestamp).toLocaleTimeString()
//                         : "—"}
//                     </td>
//                   )}
//                   {visibleCols["PACKET TIME"] && (
//                     <td style={{ ...TD, color: colors.muted }}>
//                       {r.packet_time && !isNaN(new Date(r.packet_time).getTime())
//                         ? new Date(r.packet_time).toLocaleTimeString()
//                         : "—"}
//                     </td>
//                   )}
//                 </tr>
//               );
//             })}
//           </tbody>
//         </table>
//       </div>
//     </div>
//   );
// }





import React, { useMemo, useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { useDFContext } from "../context/DFContext";
import { systemColor } from "../utils/triangulation";
import { useTheme } from "../../../context/ThemeContext";
import api from "../../../api/axios";
import { sendDfForwarderNow } from "../services/dfForwarderApi";
import { apuApi, apuErrorMessage, type ApuTrackStatus } from "../../../api/apuApi";
import { Radio, ChevronDown, Filter, Zap } from "lucide-react";
import toast from "react-hot-toast";
// import { GameToast } from "../components/";
import { X, ShieldAlert } from "lucide-react";
import { GameToast } from "../../../components/layout/GameToast";

export default function FrequencyTable() {
  const { frequencyFilteredRecords, systemIds, selectedSystems } =
    useDFContext();
  const { theme } = useTheme();

  const isDark = theme.mode === "dark";
  const [selectedTargetId, setSelectedTargetId] = useState("ALL");

  const ALL_COLUMNS = [
    { id: "SYSTEM ID", label: "System ID" },
    { id: "TARGET ID", label: "Target ID" },
    { id: "MODULATION", label: "Modulation" },
    { id: "TARGET TYPE", label: "Target Type" },
    { id: "CATEGORY", label: "Category" },
    { id: "COUNTRY", label: "Country" },
    { id: "PROFILE ID", label: "Profile ID" },
    { id: "SOURCE", label: "Source" },
    { id: "SEQ", label: "Sequence" },
    { id: "SCHEMA", label: "Schema" },
    { id: "FREQUENCY", label: "Frequency" },
    { id: "BW", label: "BW" },
    { id: "POWER", label: "Power" },
    { id: "SNR", label: "SNR" },
    { id: "DOA", label: "DOA" },
    { id: "DOA AVG", label: "DOA Avg" },
    { id: "DOA STD", label: "DOA Std" },
    { id: "PEAK", label: "Peak" },
    { id: "DURATION", label: "Duration" },
    { id: "STATUS", label: "Status" },
    { id: "LAT", label: "Latitude" },
    { id: "LON", label: "Longitude" },
    { id: "TIME", label: "Time" },
    { id: "PACKET TIME", label: "Packet Time" },
  ];

  const [visibleCols, setVisibleCols] = useState<Record<string, boolean>>(
    Object.fromEntries(ALL_COLUMNS.map((col) => [col.id, true]))
  );

  const [showFilter, setShowFilter] = useState(false);
  const [jammerLoading, setJammerLoading] = useState(false);
  // Tracks whether the jammer has been started (controls Start/Stop toggle)
  const [jammerActive, setJammerActive] = useState(false);

  // Reusable custom toast matching APU simulator design
  const showToast = (
    type: "save" | "edit" | "delete" | "error",
    title: string,
    message: string
  ) => {
    toast.custom(
      (t) => (
        <GameToast
          t={t}
          type={type}
          title={title}
          message={message}
        />
      ),
      {
        duration: 4000,
        position: "top-right",
      }
    );
  };

  // Stop the jammer: send a single packet containing only action:false
  const handleStopJammerClick = async () => {
    const matchingRecord =
      rows.find((row) => row.target_id === selectedTargetId) ||
      frequencyFilteredRecords.find((row) => row.target_id === selectedTargetId);

    const systemId =
      (matchingRecord && matchingRecord.system_id) ||
      selectedSystems[0] ||
      systemIds[0];

    if (!systemId) {
      showToast(
        "error",
        "NO SYSTEM AVAILABLE",
        "No DF system is available to stop the jammer."
      );
      return;
    }

    // Stop Jammer: send ONLY the action flag set to false.
    const nullPayload: Record<string, any> = { action: false };

    setJammerLoading(true);
    try {
      const res = await sendDfForwarderNow({
        system_id: systemId,
        reading: nullPayload,
      });

      setJammerActive(false);
      setSimulatorMenuOpen(false);
      const clientsCount = res?.clients_count ?? 0;
      showToast(
        "save",
        "JAMMER STOPPED",
        `Jammer stopped${selectedTargetId !== "ALL" ? ` for ${selectedTargetId}` : ""}.${clientsCount > 0
          ? ` Dispatched to ${clientsCount} connected TCP client(s).`
          : " Listening on port 9300."
        }`
      );
    } catch (error: any) {
      const detail =
        error?.response?.data?.detail ||
        error?.response?.data?.message ||
        error?.message ||
        "Unknown error";
      showToast(
        "error",
        "STOP JAMMER FAILED",
        `Failed to stop Jammer: ${detail}`
      );
    } finally {
      setJammerLoading(false);
    }
  };

  // Send exactly one data packet for the selected target to Jammer Simulator (one click = one data share)
  const handleJammerSimulatorClick = async () => {
    // When already started, this click acts as Stop Jammer
    if (jammerActive) {
      await handleStopJammerClick();
      return;
    }

    if (selectedTargetId === "ALL") {
      showToast(
        "error",
        "TARGET SELECTION REQUIRED",
        "Please select a specific Target ID before sharing data with Jammer Simulator."
      );
      return;
    }

    const matchingRecord =
      rows.find((row) => row.target_id === selectedTargetId) ||
      frequencyFilteredRecords.find((row) => row.target_id === selectedTargetId);

    if (!matchingRecord) {
      showToast(
        "error",
        "LIVE TARGET NOT FOUND",
        `No live reading available for ${selectedTargetId}.`
      );
      return;
    }

    const systemId =
      matchingRecord.system_id ||
      selectedSystems[0] ||
      systemIds[0];

    if (!systemId) {
      showToast(
        "error",
        "NO SYSTEM AVAILABLE",
        "No DF system is available for the selected target."
      );
      return;
    }

    // Forward the EXACT data received from the DF, adding only action: true.
    const raw = matchingRecord.raw && typeof matchingRecord.raw === "object" ? matchingRecord.raw : {};

    let rawDataToSend: Record<string, any>;
    if (Object.keys(raw).length > 0) {
      // Authentic DF packet available — send it as-is plus the action flag.
      rawDataToSend = { ...raw, action: true };
    } else {
      // Fallback: no raw packet, reconstruct the fields from the row.
      rawDataToSend = {
        schema_version: matchingRecord.schema_version ?? 1,
        source: matchingRecord.source ?? "simulation",
        country: matchingRecord.country,
        station_id: (matchingRecord as any).station_id || systemId,
        target_id: matchingRecord.target_id,
        profile_id: matchingRecord.profile_id,
        target_type: matchingRecord.target_type,
        category: matchingRecord.category,
        sequence: matchingRecord.sequence,
        timestamp: matchingRecord.packet_time ?? matchingRecord.timestamp,
        frequency_hz: matchingRecord.freq ? Number(matchingRecord.freq) * 1e6 : undefined,
        bandwidth_hz: matchingRecord.bw !== undefined ? Number(matchingRecord.bw) * 1e3 : undefined,
        modulation: matchingRecord.modulation,
        azimuth_deg:
          matchingRecord.doa !== undefined && !isNaN(matchingRecord.doa)
            ? Number(matchingRecord.doa)
            : undefined,
        rssi_dbm: matchingRecord.power !== undefined ? Number(matchingRecord.power) : undefined,
        snr_db: matchingRecord.snr !== undefined ? Number(matchingRecord.snr) : undefined,
        bearing_stddev_deg: matchingRecord.doa_std !== undefined ? Number(matchingRecord.doa_std) : 0.0,
        detected: true,
        action: true,
      };
    }

    // Remove any undefined keys so only authentic DF fields are forwarded
    Object.keys(rawDataToSend).forEach((k) => {
      if (rawDataToSend[k] === undefined) {
        delete rawDataToSend[k];
      }
    });

    setJammerLoading(true);
    try {
      const res = await sendDfForwarderNow({
        system_id: systemId,
        reading: rawDataToSend,
      });

      setJammerActive(true);
      setSimulatorMenuOpen(false);
      const clientsCount = res?.clients_count ?? 0;
      const doaVal = matchingRecord.doa ?? rawDataToSend.azimuth_deg;
      const doaStr =
        doaVal !== undefined && !isNaN(doaVal)
          ? ` (Azimuth ${Number(doaVal).toFixed(0)}°)`
          : "";
      showToast(
        "save",
        "JAMMER STARTED",
        `Jammer activated for ${selectedTargetId}${doaStr}.${clientsCount > 0
          ? ` Dispatched to ${clientsCount} connected TCP client(s).`
          : " Listening on port 9300."
        }`
      );
    } catch (error: any) {
      const detail =
        error?.response?.data?.detail ||
        error?.response?.data?.message ||
        error?.message ||
        "Unknown error";
      showToast(
        "error",
        "START JAMMER FAILED",
        `Failed to send data to Jammer Simulator: ${detail}`
      );
    } finally {
      setJammerLoading(false);
    }
  };
  const [apuLoading, setApuLoading] = useState(false);
  const [apuTrack, setApuTrack] = useState<ApuTrackStatus | null>(null);
  const isTrackingSelected =
    !!apuTrack?.enabled && apuTrack.target_id === selectedTargetId;

  useEffect(() => {
    apuApi.trackStatus().then(setApuTrack).catch(() => { });
  }, []);

  // Point the APU at the selected target's DOA; the backend keeps following
  // the target's live DOA until tracking is stopped.
  const handleApuSimulatorClick = async () => {
    const showApuToast = showToast;

    // Stop existing APU tracking
    if (isTrackingSelected) {
      setApuLoading(true);

      try {
        setApuTrack(await apuApi.trackStop());
        setSimulatorMenuOpen(false);

        showApuToast(
          "save",
          "APU TRACKING STOPPED",
          `APU tracking stopped for ${selectedTargetId}.`
        );
      } catch (error) {
        showApuToast(
          "error",
          "STOP FAILED",
          `Failed to stop APU tracking: ${apuErrorMessage(error)}`
        );
      } finally {
        setApuLoading(false);
      }

      return;
    }

    // Require a specific Target ID
    if (selectedTargetId === "ALL") {
      showApuToast(
        "error",
        "TARGET SELECTION REQUIRED",
        "Please select a specific Target ID before opening the APU Simulator."
      );

      return;
    }

    // Find the live target record
    const matchingRecord = rows.find(
      (row) => row.target_id === selectedTargetId
    );

    if (!matchingRecord) {
      showApuToast(
        "error",
        "LIVE TARGET NOT FOUND",
        `No live reading for ${selectedTargetId}.`
      );

      return;
    }

    // Start APU tracking
    setApuLoading(true);

    try {
      const status = await apuApi.trackTarget(
        selectedTargetId,
        matchingRecord.system_id,
        isNaN(matchingRecord.doa)
          ? undefined
          : matchingRecord.doa
      );

      setApuTrack(status);
      setSimulatorMenuOpen(false);

      if (status.last_error) {
        showApuToast(
          "error",
          "APU MOVEMENT REFUSED",
          `APU tracking ${selectedTargetId}, but the APU refused the move: ${status.last_error}`
        );
      } else {
        showApuToast(
          "save",
          "APU TRACKING STARTED",
          `APU now tracking ${selectedTargetId} (DOA ${matchingRecord.doa.toFixed(0)}°).`
        );
      }
    } catch (error) {
      showApuToast(
        "error",
        "TRACKING FAILED",
        `Failed to start APU tracking: ${apuErrorMessage(error)}`
      );
    } finally {
      setApuLoading(false);
    }
  };

  const [simulatorMenuOpen, setSimulatorMenuOpen] = useState(false);
  const simulatorButtonRef = useRef<HTMLButtonElement>(null);
  const [simulatorPosition, setSimulatorPosition] = useState({ top: 0, left: 0 });

  // Re-evaluate target expiry every second
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // One row per station + target, showing its latest reading (updated in place).
  // A target that has not reported for TARGET_TTL_MS is dropped.
  const rows = useMemo(() => {
    const TARGET_TTL_MS = 10000;
    const latest = new Map<string, (typeof frequencyFilteredRecords)[number]>();
    for (const rec of frequencyFilteredRecords) {
      const key = `${rec.system_id}|${rec.target_id ?? ""}`;
      const prev = latest.get(key);
      if (!prev || (rec.timestamp ?? "") > (prev.timestamp ?? "")) latest.set(key, rec);
    }
    return [...latest.values()]
      .filter((r) => {
        const t = r.timestamp ? new Date(r.timestamp).getTime() : 0;
        return nowTick - t <= TARGET_TTL_MS;
      })
      .sort(
        (a, b) =>
          a.system_id.localeCompare(b.system_id) ||
          (a.target_id ?? "").localeCompare(b.target_id ?? "")
      );
  }, [frequencyFilteredRecords, nowTick]);

  const targetOptions = useMemo(
    () =>
      [...new Set(rows.map((row) => row.target_id).filter(
        (targetId): targetId is string => Boolean(targetId)
      ))].sort((a, b) => a.localeCompare(b)),
    [rows]
  );

  const displayedRows = useMemo(
    () =>
      selectedTargetId === "ALL"
        ? rows
        : rows.filter((row) => row.target_id === selectedTargetId),
    [rows, selectedTargetId]
  );

  // Keep the simulator menu inside the viewport and align it with its button.
  const updateSimulatorPosition = () => {
    if (!simulatorButtonRef.current) return;

    const rect = simulatorButtonRef.current.getBoundingClientRect();
    const menuWidth = 205;
    const menuHeight = 150;
    const gap = 6;
    const viewportPadding = 8;

    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openUp = spaceBelow < menuHeight + gap && spaceAbove > spaceBelow;

    const left = Math.max(
      viewportPadding,
      Math.min(
        rect.right - menuWidth,
        window.innerWidth - menuWidth - viewportPadding
      )
    );

    const top = openUp
      ? Math.max(viewportPadding, rect.top - menuHeight - gap)
      : Math.min(
        rect.bottom + gap,
        window.innerHeight - menuHeight - viewportPadding
      );

    setSimulatorPosition({ top, left });
  };

  const openSimulatorMenu = () => {
    if (!simulatorMenuOpen) {
      updateSimulatorPosition();
    }
    setSimulatorMenuOpen((previous) => !previous);
  };

  useEffect(() => {
    if (!simulatorMenuOpen) return;

    updateSimulatorPosition();
    window.addEventListener("resize", updateSimulatorPosition);
    window.addEventListener("scroll", updateSimulatorPosition, true);

    return () => {
      window.removeEventListener("resize", updateSimulatorPosition);
      window.removeEventListener("scroll", updateSimulatorPosition, true);
    };
  }, [simulatorMenuOpen]);

  const filterButtonRef = useRef<HTMLButtonElement>(null);
  const filterDropdownRef = useRef<HTMLDivElement>(null);
  const [filterPosition, setFilterPosition] = useState<React.CSSProperties>({});

  const colors = useMemo(
    () => ({
      bg: isDark ? "#060d1a" : "#ffffff",
      border: isDark ? "#18324c" : "#d6dee8",
      text: isDark ? "#e2f0ff" : "#111827",
      muted: isDark ? "#8ba3c0" : "#64748b",
      headerBg: isDark ? "#0a1727" : "#f3f6fc",
      rowAlt: isDark ? "rgba(11,26,46,0.5)" : "#f8fafc",
      primary: theme?.colors?.primary || (isDark ? "#00e5ff" : "#0284c7"),
      menuBg: isDark ? "#101c2b" : "#ffffff",
    }),
    [isDark, theme]
  );

  const activeCount =
    selectedSystems.length > 0 ? selectedSystems.length : systemIds.length;

  const TH: React.CSSProperties = {
    padding: "8px 12px",
    textAlign: "left",
    fontSize: 10,
    fontWeight: 800,
    fontFamily: "'Inter', system-ui, sans-serif",
    letterSpacing: "0.5px",
    color: colors.text,
    borderBottom: `1px solid ${colors.border}`,
    background: colors.bg,
    whiteSpace: "nowrap",
    position: "sticky",
    top: 0,
    zIndex: 2,
  };

  const TD: React.CSSProperties = {
    padding: "7px 12px",
    fontSize: 12,
    fontFamily: "'Inter', system-ui, sans-serif",
    color: colors.text,
    borderBottom: `1px solid ${colors.border}`,
    whiteSpace: "nowrap",
    fontWeight: 500,
  };

  const toolbarButton: React.CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    padding: "5px 10px",
    borderRadius: 6,
    fontSize: 10,
    fontWeight: 700,
    whiteSpace: "nowrap",
    cursor: "pointer",
    transition: "all 150ms ease",
  };

  const updateFilterPosition = () => {
    const rect = filterButtonRef.current?.getBoundingClientRect();
    if (!rect) return;

    const width = 180;
    const maxHeight = Math.min(400, window.innerHeight * 0.6);
    const openAbove =
      window.innerHeight - rect.bottom < maxHeight &&
      rect.top > window.innerHeight - rect.bottom;

    setFilterPosition({
      position: "fixed",
      width,
      left: Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8)),
      ...(openAbove
        ? { bottom: window.innerHeight - rect.top + 6 }
        : { top: rect.bottom + 6 }),
      zIndex: 99999,
      maxHeight,
      overflowY: "auto",
      padding: 10,
      display: "flex",
      flexDirection: "column",
      gap: 8,
      background: colors.menuBg,
      border: `1px solid ${colors.border}`,
      borderRadius: 8,
      boxShadow: "0 10px 28px rgba(0,0,0,0.25)",
    });
  };

  useEffect(() => {
    if (!showFilter) return;

    updateFilterPosition();

    window.addEventListener("resize", updateFilterPosition);
    window.addEventListener("scroll", updateFilterPosition, true);

    return () => {
      window.removeEventListener("resize", updateFilterPosition);
      window.removeEventListener("scroll", updateFilterPosition, true);
    };
  }, [showFilter, colors]);

  useEffect(() => {
    if (!simulatorMenuOpen) return;

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSimulatorMenuOpen(false);
    };

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [simulatorMenuOpen]);

  return (
    <div
      style={{
        background: colors.bg,
        border: `1px solid ${colors.border}`,
        borderRadius: 10,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        minWidth: 0,
      }}
    >
      {/* HEADER */}
      <div
        style={{
          padding: "9px 14px",
          borderBottom: `1px solid ${colors.border}`,
          background: colors.headerBg,
          display: "flex",
          alignItems: "center",
          gap: 8,
          minHeight: 42,
        }}
      >
        <span
          style={{
            width: 7,
            height: 7,
            flexShrink: 0,
            borderRadius: "50%",
            background: "#00e5ff",
            boxShadow: "0 0 7px #00e5ff",
          }}
        />

        <span
          style={{
            fontSize: 11,
            fontWeight: 800,
            color: colors.text,
            letterSpacing: "0.8px",
            fontFamily: "'Inter', system-ui, sans-serif",
          }}
        >
          FREQUENCY INTERCEPT LOG
        </span>



        <div
          style={{
            marginLeft: "auto",
            display: "flex",
            alignItems: "center",
            gap: 8,
            minWidth: 0,
          }}
        >
          <span
            style={{
              fontSize: 11,
              fontFamily: "'Inter', system-ui, sans-serif",
              color: colors.muted,
              fontWeight: 500,
              whiteSpace: "nowrap",
            }}
          >
            {displayedRows.length} TARGET{displayedRows.length !== 1 ? "S" : ""} · {activeCount} SYSTEM
            {activeCount !== 1 ? "S" : ""}
          </span>

          {/* TARGET ID FILTER */}
          <select
            aria-label="Filter records by target ID"
            value={selectedTargetId}
            onChange={(e) => setSelectedTargetId(e.target.value)}
            style={{
              height: 29,
              maxWidth: 150,
              minWidth: 110,
              padding: "4px 8px",
              borderRadius: 6,
              border: `1px solid ${selectedTargetId !== "ALL" ? colors.primary : colors.border
                }`,
              background: colors.bg,
              color: colors.text,
              fontSize: 10,
              fontWeight: 600,
              outline: "none",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <option value="ALL">All Targets</option>
            {targetOptions.map((targetId) => (
              <option key={targetId} value={targetId}>
                {targetId}
              </option>
            ))}
          </select>

          {/* SIMULATORS BUTTON */}
          <button
            ref={simulatorButtonRef}
            type="button"
            aria-haspopup="menu"
            aria-expanded={simulatorMenuOpen}
            onClick={openSimulatorMenu}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 5,
              padding: "4px 10px",
              borderRadius: 6,
              cursor: "pointer",
              fontSize: 10,
              whiteSpace: "nowrap",
              border: `1px solid ${simulatorMenuOpen ? colors.primary : colors.border
                }`,
              background: simulatorMenuOpen
                ? `${colors.primary}18`
                : "transparent",
              color: colors.primary,
            }}
          >
            <Radio size={13} />
            Simulators
            <ChevronDown size={12} />
          </button>

          {/* COLUMN FILTER BUTTON */}
          <button
            ref={filterButtonRef}
            type="button"
            aria-expanded={showFilter}
            onClick={() => setShowFilter((previous) => !previous)}
            style={{
              background: showFilter
                ? (theme.mode === "light" ? `${colors.primary}15` : "rgba(0, 229, 255, 0.15)")
                : "transparent",
              border: `1px solid ${showFilter
                ? (theme.mode === "light" ? colors.primary : "#00e5ff")
                : colors.border
                }`,
              color: theme.mode === "light" ? colors.primary : "#00e5ff",
              padding: "4px 10px",
              borderRadius: 6,
              cursor: "pointer",
              fontSize: 10,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              whiteSpace: "nowrap",
            }}
          >
            <Filter size={12} />
            Filter
            <ChevronDown size={12} />
          </button>
        </div>
      </div>

      {/* COLUMN FILTER DROPDOWN */}
      {showFilter &&
        createPortal(
          <div ref={filterDropdownRef} style={filterPosition}>
            {ALL_COLUMNS.map((col) => (
              <label
                key={col.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 11,
                  color: colors.text,
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={visibleCols[col.id]}
                  onChange={(e) =>
                    setVisibleCols((previous) => ({
                      ...previous,
                      [col.id]: e.target.checked,
                    }))
                  }
                />
                {col.label}
              </label>
            ))}
          </div>,
          document.body
        )}

      {/* SIMULATOR MENU */}
      {simulatorMenuOpen &&
        createPortal(
          <>
            {/* Close menu overlay */}
            <button
              type="button"
              aria-label="Close simulator menu"
              onClick={() => setSimulatorMenuOpen(false)}
              style={{
                position: "fixed",
                inset: 0,
                zIndex: 9998,
                border: 0,
                padding: 0,
                background: "transparent",
              }}
            />

            {/* Simulator menu */}
            <div
              role="menu"
              aria-label="Simulator options"
              style={{
                position: "fixed",
                top: simulatorPosition.top,
                left: simulatorPosition.left,
                width: 205,
                maxWidth: "calc(100vw - 16px)",
                maxHeight: "calc(100vh - 16px)",
                overflowY: "auto",
                boxSizing: "border-box",
                padding: 8,
                display: "flex",
                flexDirection: "column",
                gap: 8,
                border: `1px solid ${colors.border}`,
                borderRadius: 10,
                background: isDark ? "#0b1728" : "#ffffff",
                boxShadow: "0 12px 32px rgba(0,0,0,0.35)",
                zIndex: 9999,
              }}
            >
              {/* Menu heading */}
              <div
                style={{
                  padding: "4px 5px 8px",
                  color: colors.muted,
                  fontSize: 10,
                  fontWeight: 800,
                  letterSpacing: "1px",
                  borderBottom: `1px solid ${colors.border}`,
                }}
              >
                SELECT ACTION
              </div>

              {/* APU button */}
              <button
                type="button"
                role="menuitem"
                onClick={handleApuSimulatorClick}
                disabled={apuLoading}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 9,
                  width: "100%",
                  padding: 10,
                  boxSizing: "border-box",
                  borderRadius: 7,
                  border: "1px solid rgba(17,193,202,0.4)",
                  background: "rgba(17,193,202,0.10)",
                  color: isDark ? "#67e8f9" : "#087f8c",
                  textAlign: "left",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: apuLoading ? "not-allowed" : "pointer",
                  opacity: apuLoading ? 0.6 : 1,
                }}
              >
                <Radio size={16} />

                {apuLoading
                  ? "Sending DOA..."
                  : isTrackingSelected
                    ? "Stop APU Tracking"
                    : "APU"}
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={handleJammerSimulatorClick}
                disabled={jammerLoading}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 9,
                  width: "100%",
                  padding: 10,
                  borderRadius: 7,
                  border: "1px solid rgba(168,85,247,0.4)",
                  background: "rgba(168,85,247,0.10)",
                  color: isDark ? "#d8b4fe" : "#7e22ce",
                  textAlign: "left",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                <Zap size={16} />
                {jammerLoading
                  ? jammerActive
                    ? "Stopping Jammer..."
                    : "Starting Jammer..."
                  : jammerActive
                    ? "Stop Jammer"
                    : "Start Jammer"}
              </button>
            </div>
          </>,
          document.body
        )}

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
              {ALL_COLUMNS.filter((col) => visibleCols[col.id]).map((col) => (
                <th key={col.id} style={TH}>
                  {col.id}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {displayedRows.length === 0 && (
              <tr>
                <td
                  colSpan={Math.max(
                    1,
                    Object.values(visibleCols).filter(Boolean).length
                  )}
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

            {displayedRows.map((r, i) => {
              const color = systemColor(r.system_id, systemIds);

              return (
                <tr
                  key={`${r.system_id}|${r.target_id ?? ""}`}
                  style={{
                    background: i % 2 === 0 ? colors.rowAlt : "transparent",
                    borderLeft: `2px solid ${color}70`,
                  }}
                >
                  {visibleCols["SYSTEM ID"] && (
                    <td style={{ ...TD, fontWeight: 700, color }}>
                      {r.system_id}
                    </td>
                  )}

                  {visibleCols["TARGET ID"] && (
                    <td style={TD}>{r.target_id ?? "—"}</td>
                  )}

                  {visibleCols["MODULATION"] && (
                    <td style={TD}>{r.modulation ?? "—"}</td>
                  )}

                  {(
                    [
                      ["TARGET TYPE", r.target_type],
                      ["CATEGORY", r.category],
                      ["COUNTRY", r.country],
                      ["PROFILE ID", r.profile_id],
                      ["SOURCE", r.source],
                      ["SEQ", r.sequence],
                      ["SCHEMA", r.schema_version],
                    ] as [string, string | number | undefined][]
                  ).map(([col, val]) =>
                    visibleCols[col] ? (
                      <td key={col} style={TD}>
                        {val ?? "—"}
                      </td>
                    ) : null
                  )}

                  {visibleCols["FREQUENCY"] && (
                    <td style={{ ...TD, color: "#38bdf8", fontWeight: 700 }}>
                      {r.freq.toFixed(1)} MHz
                    </td>
                  )}

                  {visibleCols["BW"] && (
                    <td style={TD}>
                      {r.bw !== undefined ? `${r.bw.toFixed(1)} kHz` : "—"}
                    </td>
                  )}

                  {visibleCols["POWER"] && (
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
                  )}

                  {visibleCols["SNR"] && (
                    <td style={TD}>{r.snr.toFixed(0)} dB</td>
                  )}

                  {visibleCols["DOA"] && (
                    <td style={{ ...TD, fontWeight: 600 }}>
                      {isNaN(r.doa) ? "—" : `${r.doa.toFixed(0)}°`}
                    </td>
                  )}

                  {visibleCols["DOA AVG"] && (
                    <td style={TD}>
                      {r.doa_avg !== undefined
                        ? `${r.doa_avg.toFixed(1)}°`
                        : "—"}
                    </td>
                  )}

                  {visibleCols["DOA STD"] && (
                    <td style={TD}>
                      {r.doa_std !== undefined
                        ? `${r.doa_std.toFixed(1)}°`
                        : "—"}
                    </td>
                  )}

                  {visibleCols["PEAK"] && (
                    <td style={TD}>
                      {r.peak !== undefined ? r.peak.toFixed(1) : "—"}
                    </td>
                  )}

                  {visibleCols["DURATION"] && (
                    <td style={TD}>
                      {r.duration !== undefined ? `${r.duration} ms` : "—"}
                    </td>
                  )}

                  {visibleCols["STATUS"] && (
                    <td style={TD}>{r.status || "—"}</td>
                  )}

                  {visibleCols["LAT"] && (
                    <td style={{ ...TD, color: colors.muted }}>
                      {r.lat.toFixed(4)}
                    </td>
                  )}

                  {visibleCols["LON"] && (
                    <td style={{ ...TD, color: colors.muted }}>
                      {r.lon.toFixed(4)}
                    </td>
                  )}

                  {visibleCols["TIME"] && (
                    <td style={{ ...TD, color: colors.muted }}>
                      {r.timestamp
                        ? new Date(r.timestamp).toLocaleTimeString()
                        : "—"}
                    </td>
                  )}

                  {visibleCols["PACKET TIME"] && (
                    <td style={{ ...TD, color: colors.muted }}>
                      {r.packet_time &&
                        !isNaN(new Date(r.packet_time).getTime())
                        ? new Date(r.packet_time).toLocaleTimeString()
                        : "—"}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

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
import { apuApi, apuErrorMessage, type ApuTrackStatus } from "../../../api/apu";
import { Radio, ChevronDown, Filter, Zap } from "lucide-react";
import toast from "react-hot-toast";
// import { GameToast } from "../components/";
import { X, ShieldAlert } from "lucide-react";
import { GameToast } from "../../../components/layout/GameToast";

export default function FrequencyTable() {
  const { frequencyFilteredRecords, systemIds, selectedSystems } = useDFContext();
  const { theme } = useTheme();

  const isDark = theme.mode === "dark";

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
    ALL_COLUMNS.reduce((acc, col) => ({ ...acc, [col.id]: true }), {})
  );
  const [showFilter, setShowFilter] = useState(false);
  const [selectedTargetId, setSelectedTargetId] = useState("ALL");
  const [jammerLoading, setJammerLoading] = useState(false);
  // Tracks the target this component most recently enabled/disabled.
  const [jammerEnabledTargetId, setJammerEnabledTargetId] = useState<string | null>(null);
  const isJammerEnabledForSelected =
    jammerEnabledTargetId !== null && jammerEnabledTargetId === selectedTargetId;
const [apuSimulationSending, setApuSimulationSending] = useState(false);
  // Toggle Jammer TCP forwarding for the selected target.
  // Clicking again while the same target is enabled sends enabled=false.
  const handleJammerSimulatorClick = async () => {
  if (selectedTargetId === "ALL") {
  toast.custom(
    (t) => (
      <div
        style={{
          position: "relative",
          width: "370px",
          maxWidth: "calc(100vw - 32px)",
          minHeight: "82px",
          display: "flex",
          alignItems: "stretch",
          overflow: "hidden",
          background:
            "linear-gradient(135deg, rgba(18,25,32,.98), rgba(7,13,18,.98))",
          border: "1px solid rgba(255,59,92,.38)",
          borderLeft: "3px solid #FF3B5C",
          clipPath:
            "polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 10px 100%, 0 calc(100% - 10px))",
          boxShadow:
            "0 10px 35px rgba(0,0,0,.45), 0 0 18px rgba(255,59,92,.13)",
          backdropFilter: "blur(18px)",
          WebkitBackdropFilter: "blur(18px)",
          color: "#fff",
          fontFamily: "Rajdhani, sans-serif",
          boxSizing: "border-box",
        }}
      >
        {/* Neon top edge */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: "1px",
            background:
              "linear-gradient(90deg, transparent, #FF3B5C, transparent)",
            boxShadow: "0 0 8px #FF3B5C",
            pointerEvents: "none",
          }}
        />

        {/* Icon */}
        <div
          style={{
            width: "64px",
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background:
              "linear-gradient(90deg, rgba(255,59,92,.10), transparent)",
          }}
        >
          <div
            style={{
              width: "38px",
              height: "38px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              border: "1px solid rgba(255,59,92,.5)",
              background: "rgba(255,59,92,.10)",
              boxShadow: "0 0 15px rgba(255,59,92,.15)",
              clipPath:
                "polygon(20% 0, 100% 0, 100% 80%, 80% 100%, 0 100%, 0 20%)",
            }}
          >
            <ShieldAlert
              size={21}
              color="#FF3B5C"
              strokeWidth={2}
            />
          </div>
        </div>

        {/* Warning content */}
        <div
          style={{
            flex: 1,
            minWidth: 0,
            padding: "14px 28px 14px 2px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              fontSize: "10px",
              fontWeight: 700,
              letterSpacing: "2px",
              color: "#FF3B5C",
              textShadow: "0 0 8px rgba(255,59,92,.4)",
            }}
          >
            SYSTEM WARNING
          </div>

          <div
            style={{
              marginTop: "4px",
              fontSize: "16px",
              lineHeight: "20px",
              fontWeight: 700,
              color: "#F5FAFC",
              letterSpacing: ".4px",
            }}
          >
            TARGET SELECTION REQUIRED
          </div>

          <div
            style={{
              marginTop: "4px",
              fontSize: "12px",
              lineHeight: "17px",
              color: "rgba(220,235,240,.75)",
              whiteSpace: "normal",
              overflowWrap: "anywhere",
            }}
          >
            Please select a specific Target ID before starting or stopping
            Jammer TCP forwarding.
          </div>
        </div>

        {/* Close button */}
        <button
          type="button"
          aria-label="Dismiss notification"
          onClick={() => toast.dismiss(t.id)}
          style={{
            position: "absolute",
            top: "7px",
            right: "7px",
            width: "20px",
            height: "20px",
            padding: 0,
            border: "1px solid rgba(255,255,255,.10)",
            borderRadius: "3px",
            background: "rgba(255,255,255,.04)",
            color: "rgba(255,255,255,.55)",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <X size={13} />
        </button>

        {/* Bottom neon edge */}
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: "12px",
            right: "12px",
            height: "1px",
            background:
              "linear-gradient(90deg, transparent, rgba(255,59,92,.55), transparent)",
            pointerEvents: "none",
          }}
        />
      </div>
    ),
    {
      duration: 4500,
      position: "top-right",
    }
  );

  return;
}

    const matchingRecord = rows.find(
      (row) => row.target_id === selectedTargetId
    );
    const systemId =
      matchingRecord?.system_id ||
      selectedSystems[0] ||
      systemIds[0];

    if (!systemId) {
      window.alert("No DF system is available for the selected target.");
      return;
    }

    const shouldEnable = !isJammerEnabledForSelected;
    setJammerLoading(true);
    try {
      await api.post(
        "http://localhost:8000/direction-finders/tcp-forwarder/toggle",
        {
          system_id: systemId,
          enabled: shouldEnable,
          target_id: selectedTargetId,
        }
      );

      setJammerEnabledTargetId(shouldEnable ? selectedTargetId : null);
      setSimulatorMenuOpen(false);
      window.alert(
        shouldEnable
          ? `Jammer TCP forwarding enabled for ${selectedTargetId}.`
          : `Jammer TCP forwarding stopped for ${selectedTargetId}.`
      );
    } catch (error: any) {
      const detail =
        error?.response?.data?.detail ||
        error?.response?.data?.message ||
        error?.message ||
        "Unknown error";
      window.alert(
        `Failed to ${shouldEnable ? "enable" : "stop"} Jammer TCP forwarding: ${detail}`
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
    apuApi.trackStatus().then(setApuTrack).catch(() => {});
  }, []);

  // Point the APU at the selected target's DOA; the backend keeps following
  // the target's live DOA until tracking is stopped.
const handleApuSimulatorClick = async () => {
  const showApuToast = (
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

  // 🎨 THEME COLORS
  const colors = useMemo(() => ({
    bg: isDark ? "#060d1a" : "#f5f7fb",
    border: isDark ? "#0e2a45" : "#d6dee8",
    text: isDark ? "#e2f0ff" : "#111827",
    muted: isDark ? "#8ba3c0" : "#374151",
    headerBg: isDark ? "rgba(0,229,255,0.04)" : "#eef2ff",
    rowAlt: isDark ? "rgba(11,26,46,0.5)" : "#f3f4f6",
    primary: theme?.colors?.primary || (isDark ? "#00e5ff" : "#0284c7"),
  }), [isDark, theme]);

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

  const buttonRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({});

  const updatePosition = () => {
    if (!buttonRef.current || !showFilter) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;

    // Open upwards if not enough space below AND there is more space above
    const openUp = spaceBelow < 300 && spaceAbove > spaceBelow;

    setPopoverStyle({
      position: "fixed",
      left: rect.right - 150, // Right-align (width 150)
      ...(openUp
        ? { bottom: window.innerHeight - rect.top + 6 }
        : { top: rect.bottom + 6 }),
      zIndex: 9999,
      width: 150,
      background: colors.bg,
      border: `1px solid ${colors.border}`,
      borderRadius: 6,
      padding: 8,
      display: "flex",
      flexDirection: "column",
      gap: 6,
      boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
      maxHeight: "min(400px, 60vh)",
      overflowY: "auto",
    });
  };

  useEffect(() => {
    if (showFilter) {
      updatePosition();
      // Listen to capture phase to catch scrolls on any container
      window.addEventListener("scroll", updatePosition, true);
      window.addEventListener("resize", updatePosition);
      return () => {
        window.removeEventListener("scroll", updatePosition, true);
        window.removeEventListener("resize", updatePosition);
      };
    }
  }, [showFilter, colors]); // colors dependency to update background on theme change

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(e.target as Node)
      ) {
        setShowFilter(false);
      }
    };
    if (showFilter) {
      document.addEventListener("mousedown", handleClick);
    }
    return () => document.removeEventListener("mousedown", handleClick);
  }, [showFilter]);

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
              border: `1px solid ${
                selectedTargetId !== "ALL" ? colors.primary : colors.border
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
    border: `1px solid ${
      simulatorMenuOpen ? colors.primary : colors.border
    }`,
    background: simulatorMenuOpen
      ? `${colors.primary}18`
      : "transparent",
    color: colors.primary,
  }}
>
  <Radio size={13} />
  Actions
  <ChevronDown size={12} />
</button>
          {/* COLUMN FILTER BUTTON */}
          <button
            ref={buttonRef}
            type="button"
            aria-expanded={showFilter}
            onClick={() => setShowFilter((previous) => !previous)}
            style={{
              background: showFilter
                ? (theme.mode === "light" ? `${colors.primary}15` : "rgba(0, 229, 255, 0.15)")
                : "transparent",
              border: `1px solid ${
                showFilter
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
          <div ref={dropdownRef} style={popoverStyle}>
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

        {/* Jammer button — disabled during APU transmission */}
      <button
  type="button"
  role="menuitem"
  onClick={handleJammerSimulatorClick}
  disabled={jammerLoading || apuSimulationSending || apuLoading}
  title={
    apuSimulationSending || apuLoading
      ? "Jammer is disabled while APU is running"
      : jammerLoading
        ? "Please wait for the Jammer operation to finish"
        : isJammerEnabledForSelected
          ? "Stop Jammer"
          : "Start Jammer"
  }
  style={{
    display: "flex",
    alignItems: "center",
    gap: 9,
    width: "100%",
    padding: 10,
    boxSizing: "border-box",
    borderRadius: 7,
    border: "1px solid rgba(168,85,247,0.3)",
    background:
      apuSimulationSending || apuLoading
        ? "rgba(120,120,120,0.10)"
        : "rgba(168,85,247,0.10)",
    color:
      apuSimulationSending || apuLoading
        ? isDark
          ? "#64748b"
          : "#9ca3af"
        : isDark
          ? "#d8b4fe"
          : "#7e22ce",
    textAlign: "left",
    fontSize: 12,
    fontWeight: 700,
    cursor:
      jammerLoading || apuSimulationSending || apuLoading
        ? "not-allowed"
        : "pointer",
    opacity:
      jammerLoading || apuSimulationSending || apuLoading
        ? 0.45
        : 1,
    pointerEvents:
      apuSimulationSending || apuLoading ? "none" : "auto",
    transition: "all 0.2s ease",
  }}
>
  <Zap size={16} />

  {apuSimulationSending || apuLoading
    ? "Jammer Disabled — APU Running"
    : jammerLoading
      ? isJammerEnabledForSelected
        ? "Stopping Jammer..."
        : "Enabling TCP..."
      : isJammerEnabledForSelected
        ? "Stop Jammer"
        : "Jammer"}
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
              {ALL_COLUMNS.filter(col => visibleCols[col.id]).map((col) => (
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
                  colSpan={Object.values(visibleCols).filter(Boolean).length}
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
                    background:
                      i % 2 === 0 ? colors.rowAlt : "transparent",
                    borderLeft: `2px solid ${color}50`,
                  }}
                >
                  {visibleCols["SYSTEM ID"] && (
                    <td style={{ ...TD, fontWeight: 700, color }}>
                      {r.system_id}
                    </td>
                  )}
                  {visibleCols["TARGET ID"] && (
                    <td style={{ ...TD, color: colors.text }}>
                      {r.target_id ?? "—"}
                    </td>
                  )}
                  {visibleCols["MODULATION"] && (
                    <td style={{ ...TD, color: colors.text }}>
                      {r.modulation ?? "—"}
                    </td>
                  )}
                  {([
                    ["TARGET TYPE", r.target_type],
                    ["CATEGORY", r.category],
                    ["COUNTRY", r.country],
                    ["PROFILE ID", r.profile_id],
                    ["SOURCE", r.source],
                    ["SEQ", r.sequence],
                    ["SCHEMA", r.schema_version],
                  ] as [string, string | number | undefined][]).map(([col, val]) =>
                    visibleCols[col] ? (
                      <td key={col} style={{ ...TD, color: colors.text }}>
                        {val ?? "—"}
                      </td>
                    ) : null
                  )}
                  {visibleCols["FREQUENCY"] && (
                    <td style={{ ...TD, color: "#7dd3fc", fontWeight: 700 }}>
                      {r.freq.toFixed(1)} MHz
                    </td>
                  )}
                  {visibleCols["BW"] && (
                    <td style={{ ...TD, color: colors.text }}>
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
                    <td style={{ ...TD, color: colors.text }}>
                      {r.snr.toFixed(0)} dB
                    </td>
                  )}
                  {visibleCols["DOA"] && (
                    <td style={{ ...TD, fontWeight: 600, color: colors.text }}>
                      {isNaN(r.doa) ? "—" : `${r.doa.toFixed(0)}°`}
                    </td>
                  )}
                  {visibleCols["DOA AVG"] && (
                    <td style={{ ...TD, color: colors.text }}>
                      {r.doa_avg !== undefined ? `${r.doa_avg.toFixed(1)}°` : "—"}
                    </td>
                  )}
                  {visibleCols["DOA STD"] && (
                    <td style={{ ...TD, color: colors.text }}>
                      {r.doa_std !== undefined ? `${r.doa_std.toFixed(1)}°` : "—"}
                    </td>
                  )}
                  {visibleCols["PEAK"] && (
                    <td style={{ ...TD, color: colors.text }}>
                      {r.peak !== undefined ? r.peak.toFixed(1) : "—"}
                    </td>
                  )}
                  {visibleCols["DURATION"] && (
                    <td style={{ ...TD, color: colors.text }}>
                      {r.duration !== undefined ? `${r.duration} ms` : "—"}
                    </td>
                  )}
                  {visibleCols["STATUS"] && (
                    <td style={{ ...TD, color: colors.text }}>
                      {r.status || "—"}
                    </td>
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
                      {r.packet_time && !isNaN(new Date(r.packet_time).getTime())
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
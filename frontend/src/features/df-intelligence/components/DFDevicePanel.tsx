// import React from "react";
// import { useDFContext } from "../context/DFContext";
// import { systemColor } from "../utils/triangulation";

// const C = {
//   bg: "#060d1a", card: "#0b1a2e", border: "#0e2a45",
//   text: "#e2f0ff", muted: "#8ba3c0",
// };

// export interface DFRemote {
//   id: string;
//   label: string;
//   location: string;
//   clientId: string;
//   online: boolean;
// }

// export const DF_REMOTES: DFRemote[] = [
//   { id: "df1", label: "DF1", location: "Bangalore", clientId: "MQBjAHBvc3RncmVzcWw=", online: true  },
//   { id: "df2", label: "DF2", location: "Delhi",     clientId: "MQBjAHBvc3RncmVzcWw=", online: true  },
//   { id: "df3", label: "DF3", location: "Border",    clientId: "MQBjAHBvc3RncmVzcWw=", online: false },
// ];

// interface Props {
//   activeDFs: string[];
//   onToggleDF: (id: string) => void;
// }

// export default function DFDevicePanel({ activeDFs, onToggleDF }: Props) {
//   const { systemIds, selectedSystems, toggleSystem, selectAll, rfData, wsStatus, latestBySystem } = useDFContext();

//   const wsColor = wsStatus === "live" ? "#4ade80" : wsStatus === "connecting" ? "#fbbf24" : "#f87171";
//   const wsLabel = wsStatus === "live" ? "LIVE" : wsStatus === "connecting" ? "CONNECTING" : "OFFLINE";

//   return (
//     <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 10, display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>

//       {/* Header */}
//       <div style={{ padding: "10px 14px", borderBottom: `1px solid ${C.border}`, background: "rgba(0,229,255,0.04)", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
//         <div style={{ width: 6, height: 6, borderRadius: "50%", background: wsColor, boxShadow: `0 0 6px ${wsColor}` }} />
//         <span style={{ fontSize: 11, fontWeight: 600, color: "#e0f7ff", letterSpacing: "0.8px", fontFamily: "'Inter', system-ui, sans-serif" }}>
//           DF DEVICES
//         </span>
//         <span style={{ marginLeft: "auto", fontSize: 9, fontWeight: 700, color: wsColor, fontFamily: "monospace" }}>{wsLabel}</span>
//       </div>

//       {/* Select All / Clear */}
//       <div style={{ padding: "6px 10px", borderBottom: `1px solid ${C.border}`, display: "flex", gap: 6 }}>
//         <button
//           onClick={selectAll}
//           style={{
//             flex: 1, padding: "4px 0", borderRadius: 5, fontSize: 10, fontWeight: 600, cursor: "pointer",
//             border: `1px solid ${selectedSystems.length === 0 ? "rgba(0,229,255,0.5)" : C.border}`,
//             background: selectedSystems.length === 0 ? "rgba(0,229,255,0.12)" : "transparent",
//             color: selectedSystems.length === 0 ? "#00e5ff" : C.muted,
//             fontFamily: "'Inter', system-ui, sans-serif",
//           }}
//         >
//           ALL
//         </button>
//         {systemIds.map((sid) => {
//           const isSelected = selectedSystems.includes(sid);
//           const color = systemColor(sid, systemIds);
//           const latest = latestBySystem[sid];
//           return (
//             <button
//               key={sid}
//               onClick={() => toggleSystem(sid)}
//               style={{
//                 flex: 1, padding: "4px 0", borderRadius: 5, fontSize: 10, fontWeight: 600, cursor: "pointer",
//                 border: `1px solid ${isSelected ? color : C.border}`,
//                 background: isSelected ? `${color}18` : "transparent",
//                 color: isSelected ? color : C.muted,
//                 fontFamily: "monospace",
//                 transition: "all 0.15s ease",
//               }}
//             >
//               {sid}
//             </button>
//           );
//         })}
//       </div>

//       {/* Device list */}
//       <div style={{ flex: 1, overflowY: "auto", padding: "8px" }}>
//         {systemIds.length === 0 && (
//           <div style={{ textAlign: "center", color: C.muted, fontSize: 11, padding: 20, fontFamily: "'Inter', system-ui, sans-serif" }}>
//             Waiting for data…
//           </div>
//         )}
//         {systemIds.map((sid) => {
//           const isSelected = selectedSystems.length === 0 || selectedSystems.includes(sid);
//           const color = systemColor(sid, systemIds);
//           const latest = latestBySystem[sid];
//           const records = rfData[sid] ?? [];

//           return (
//             <div
//               key={sid}
//               onClick={() => toggleSystem(sid)}
//               style={{
//                 padding: "10px 12px", borderRadius: 8, marginBottom: 6, cursor: "pointer",
//                 border: `1px solid ${isSelected ? color + "60" : C.border}`,
//                 background: isSelected ? `${color}0d` : C.card,
//                 opacity: isSelected ? 1 : 0.45,
//                 transition: "all 0.18s ease",
//               }}
//             >
//               <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 5 }}>
//                 <span style={{ fontSize: 12, fontWeight: 700, color: isSelected ? color : C.text, fontFamily: "monospace" }}>
//                   {sid}
//                 </span>
//                 <span style={{
//                   fontSize: 9, fontWeight: 700, color: isSelected ? color : C.muted,
//                   background: isSelected ? `${color}18` : "transparent",
//                   border: `1px solid ${isSelected ? color + "40" : "transparent"}`,
//                   padding: "1px 6px", borderRadius: 8,
//                 }}>
//                   {records.length} REC
//                 </span>
//               </div>

//               {latest && (
//                 <div style={{ fontSize: 10, color: C.muted, display: "flex", flexDirection: "column", gap: 2, fontFamily: "'Inter', system-ui, sans-serif" }}>
//                   <div style={{ display: "flex", justifyContent: "space-between" }}>
//                     <span>FREQ</span>
//                     <span style={{ color: isSelected ? "#d0e8f8" : C.muted, fontWeight: 600 }}>{latest.freq.toFixed(1)} MHz</span>
//                   </div>
//                   <div style={{ display: "flex", justifyContent: "space-between" }}>
//                     <span>PWR</span>
//                     <span style={{ color: latest.power > -75 ? "#4ade80" : latest.power > -85 ? "#fbbf24" : "#f87171", fontWeight: 600 }}>
//                       {latest.power.toFixed(0)} dBm
//                     </span>
//                   </div>
//                   <div style={{ display: "flex", justifyContent: "space-between" }}>
//                     <span>DOA</span>
//                     <span style={{ color: isSelected ? "#d0e8f8" : C.muted, fontWeight: 600 }}>{isNaN(latest.doa) ? "—" : `${latest.doa.toFixed(0)}°`}</span>
//                   </div>
//                   {/* Signal bar */}
//                   <div style={{ height: 3, borderRadius: 2, background: "rgba(255,255,255,0.08)", marginTop: 3 }}>
//                     <div style={{
//                       height: "100%", borderRadius: 2,
//                       width: `${Math.max(4, Math.min(100, (latest.power + 110) / 50 * 100))}%`,
//                       background: color,
//                       transition: "width 0.4s ease",
//                     }} />
//                   </div>
//                 </div>
//               )}
//             </div>
//           );
//         })}
//       </div>

//       {/* ── DF Systems card ─────────────────────────────────────────────── */}
//       <div style={{ flexShrink: 0, borderTop: `1px solid ${C.border}`, padding: 8 }}>
//         <div style={{ fontSize: 9, fontWeight: 700, color: C.muted, letterSpacing: "0.8px", marginBottom: 6, paddingLeft: 2, fontFamily: "'Inter', system-ui, sans-serif" }}>
//           DF SYSTEMS
//         </div>
//         {DF_REMOTES.map((sys) => {
//           const isActive = activeDFs.includes(sys.id);
//           const statusColor = sys.online ? "#4ade80" : "#f87171";
//           return (
//             <button
//               key={sys.id}
//               onClick={() => sys.online && onToggleDF(sys.id)}
//               title={sys.online ? undefined : "System offline"}
//               style={{
//                 width: "100%", padding: "7px 10px", borderRadius: 6, marginBottom: 4,
//                 border: `1px solid ${isActive ? "#00e5ff66" : C.border}`,
//                 background: isActive ? "rgba(0,229,255,0.12)" : C.card,
//                 color: sys.online ? (isActive ? "#00e5ff" : "#d0e8f8") : C.muted,
//                 fontSize: 11, fontWeight: 600, cursor: sys.online ? "pointer" : "not-allowed",
//                 textAlign: "left", fontFamily: "'Inter', system-ui, sans-serif",
//                 display: "flex", alignItems: "center", gap: 7,
//                 opacity: sys.online ? 1 : 0.5,
//                 transition: "all 0.15s ease",
//               }}
//             >
//               {/* Status dot */}
//               <div style={{ width: 7, height: 7, borderRadius: "50%", background: statusColor, boxShadow: sys.online ? `0 0 5px ${statusColor}` : "none", flexShrink: 0 }} />
//               <span style={{ flex: 1 }}>{sys.label} {sys.location}</span>
//               {isActive && (
//                 <span style={{ fontSize: 8, fontWeight: 700, color: "#00e5ff", background: "rgba(0,229,255,0.15)", border: "1px solid rgba(0,229,255,0.3)", padding: "1px 5px", borderRadius: 4 }}>
//                   OPEN
//                 </span>
//               )}
//               {!sys.online && (
//                 <span style={{ fontSize: 8, fontWeight: 700, color: "#f87171" }}>OFFLINE</span>
//               )}
//             </button>
//           );
//         })}
//         {/* View mode hint */}
//         {activeDFs.length > 1 && (
//           <div style={{ fontSize: 9, color: C.muted, textAlign: "center", marginTop: 4, fontFamily: "'Inter', system-ui, sans-serif" }}>
//             {activeDFs.length} systems · grid view
//           </div>
//         )}
//       </div>
//     </div>
//   );
// }

// import React from "react";
// import { useDFContext } from "../context/DFContext";
// import { systemColor } from "../utils/triangulation";
// import { useTheme } from "../../../context/ThemeContext";

// export interface DFRemote {
//   id: string;
//   label: string;
//   location: string;
//   clientId: string;
//   online: boolean;
// }

// export const DF_REMOTES: DFRemote[] = [
//   { id: "df1", label: "DF1", location: "Bangalore", clientId: "MQBjAHBvc3RncmVzcWw=", online: true },
//   { id: "df2", label: "DF2", location: "Delhi", clientId: "MQBjAHBvc3RncmVzcWw=", online: true },
//   { id: "df3", label: "DF3", location: "Border", clientId: "MQBjAHBvc3RncmVzcWw=", online: false },
// ];

// interface Props {
//   activeDFs: string[];
//   onToggleDF: (id: string) => void;
// }

// export default function DFDevicePanel({ activeDFs, onToggleDF }: Props) {
//   const {
//     systemIds,
//     selectedSystems,
//     toggleSystem,
//     selectAll,
//     rfData,
//     wsStatus,
//     latestBySystem,
//   } = useDFContext();

//   const { theme } = useTheme();

//   /* ---------------- SAFE THEME ADAPTER ---------------- */
//   const colors = theme?.colors || {
//     background: "#060d1a",
//     surface: "#0b1a2e",
//     surfaceAlt: "#0c223d",
//     border: "#0e2a45",
//     textPrimary: "#e2f0ff",
//     textSecondary: "#9fb3c8",
//     textMuted: "#8ba3c0",
//     primary: "#00e5ff",
//     primaryHover: "#00c8e6",
//     success: "#4ade80",
//     warning: "#fbbf24",
//     danger: "#f87171",
//     info: "#60a5fa",
//   };

//   const C = {
//     bg: colors.background,
//     card: colors.surface,
//     border: colors.border,

//     text: colors.textPrimary,
//     textSecondary: colors.textSecondary,
//     muted: colors.textMuted,

//     primary: colors.primary,
//     success: colors.success,
//     warning: colors.warning,
//     danger: colors.danger,
//   };

//   const wsColor =
//     wsStatus === "live"
//       ? C.success
//       : wsStatus === "connecting"
//       ? C.warning
//       : C.danger;

//   const wsLabel =
//     wsStatus === "live"
//       ? "LIVE"
//       : wsStatus === "connecting"
//       ? "CONNECTING"
//       : "OFFLINE";

//   return (
//     <div
//       style={{
//         background: C.bg,
//         border: `1px solid ${C.border}`,
//         borderRadius: 10,
//         display: "flex",
//         flexDirection: "column",
//         height: "100%",
//         overflow: "hidden",
//       }}
//     >
//       {/* HEADER */}
//       <div
//         style={{
//           padding: "10px 14px",
//           borderBottom: `1px solid ${C.border}`,
//           background: "rgba(0,229,255,0.04)",
//           display: "flex",
//           alignItems: "center",
//           gap: 8,
//           flexShrink: 0,
//         }}
//       >
//         <div
//           style={{
//             width: 6,
//             height: 6,
//             borderRadius: "50%",
//             background: wsColor,
//             boxShadow: `0 0 6px ${wsColor}`,
//           }}
//         />

//         <span
//           style={{
//             fontSize: 11,
//             fontWeight: 600,
//             color: C.text,
//             letterSpacing: "0.8px",
//             fontFamily: "'Inter', system-ui, sans-serif",
//           }}
//         >
//           DF DEVICES
//         </span>

//         <span
//           style={{
//             marginLeft: "auto",
//             fontSize: 9,
//             fontWeight: 700,
//             color: wsColor,
//             fontFamily: "monospace",
//           }}
//         >
//           {wsLabel}
//         </span>
//       </div>

//       {/* SELECT ALL */}
//       <div
//         style={{
//           padding: "6px 10px",
//           borderBottom: `1px solid ${C.border}`,
//           display: "flex",
//           gap: 6,
//         }}
//       >
//         <button
//           onClick={selectAll}
//           style={{
//             flex: 1,
//             padding: "4px 0",
//             borderRadius: 5,
//             fontSize: 10,
//             fontWeight: 600,
//             cursor: "pointer",
//             border: `1px solid ${
//               selectedSystems.length === 0 ? C.primary : C.border
//             }`,
//             background:
//               selectedSystems.length === 0
//                 ? `${C.primary}22`
//                 : "transparent",
//             color:
//               selectedSystems.length === 0 ? C.primary : C.textSecondary,
//             fontFamily: "'Inter', system-ui, sans-serif",
//           }}
//         >
//           ALL
//         </button>

//         {systemIds.map((sid) => {
//           const isSelected = selectedSystems.includes(sid);
//           const color = systemColor(sid, systemIds);

//           return (
//             <button
//               key={sid}
//               onClick={() => toggleSystem(sid)}
//               style={{
//                 flex: 1,
//                 padding: "4px 0",
//                 borderRadius: 5,
//                 fontSize: 10,
//                 fontWeight: 600,
//                 cursor: "pointer",
//                 border: `1px solid ${isSelected ? color : C.border}`,
//                 background: isSelected ? `${color}18` : "transparent",
//                 color: isSelected ? color : C.textSecondary,
//                 fontFamily: "monospace",
//               }}
//             >
//               {sid}
//             </button>
//           );
//         })}
//       </div>

//       {/* DEVICE LIST */}
//       <div style={{ flex: 1, overflowY: "auto", padding: "8px" }}>
//         {systemIds.length === 0 && (
//           <div
//             style={{
//               textAlign: "center",
//               color: C.muted,
//               fontSize: 11,
//               padding: 20,
//             }}
//           >
//             Waiting for data…
//           </div>
//         )}

//         {systemIds.map((sid) => {
//           const isSelected =
//             selectedSystems.length === 0 ||
//             selectedSystems.includes(sid);

//           const color = systemColor(sid, systemIds);
//           const latest = latestBySystem[sid];
//           const records = rfData[sid] ?? [];

//           return (
//             <div
//               key={sid}
//               onClick={() => toggleSystem(sid)}
//               style={{
//                 padding: "10px 12px",
//                 borderRadius: 8,
//                 marginBottom: 6,
//                 cursor: "pointer",
//                 border: `1px solid ${
//                   isSelected ? color + "60" : C.border
//                 }`,
//                 background: isSelected
//                   ? `${color}0d`
//                   : C.card,
//                 opacity: isSelected ? 1 : 0.45,
//               }}
//             >
//               <div
//                 style={{
//                   display: "flex",
//                   justifyContent: "space-between",
//                   marginBottom: 5,
//                 }}
//               >
//                 <span
//                   style={{
//                     fontSize: 12,
//                     fontWeight: 700,
//                     color: isSelected ? color : C.text,
//                     fontFamily: "monospace",
//                   }}
//                 >
//                   {sid}
//                 </span>

//                 <span
//                   style={{
//                     fontSize: 9,
//                     fontWeight: 700,
//                     color: isSelected ? color : C.muted,
//                   }}
//                 >
//                   {records.length} REC
//                 </span>
//               </div>

//               {latest && (
//                 <div style={{ fontSize: 10, color: C.muted }}>
//                   <div>FREQ: {latest.freq.toFixed(1)} MHz</div>
//                   <div>PWR: {latest.power.toFixed(0)} dBm</div>
//                   <div>
//                     DOA:{" "}
//                     {isNaN(latest.doa)
//                       ? "—"
//                       : `${latest.doa.toFixed(0)}°`}
//                   </div>
//                 </div>
//               )}
//             </div>
//           );
//         })}
//       </div>

//       {/* DF SYSTEMS */}
//       <div
//         style={{
//           borderTop: `1px solid ${C.border}`,
//           padding: 8,
//         }}
//       >
//         {DF_REMOTES.map((sys) => {
//           const isActive = activeDFs.includes(sys.id);

//           return (
//             <button
//               key={sys.id}
//               onClick={() => onToggleDF(sys.id)}
//               style={{
//                 width: "100%",
//                 padding: "7px 10px",
//                 marginBottom: 4,
//                 borderRadius: 6,
//                 border: `1px solid ${
//                   isActive ? C.primary + "66" : C.border
//                 }`,
//                 background: isActive
//                   ? `${C.primary}18`
//                   : C.card,
//                 color: isActive ? C.primary : C.muted,
//               }}
//             >
//               {sys.label} {sys.location}
//             </button>
//           );
//         })}
//       </div>
//     </div>
//   );
// }

import React from "react";
import { useDFContext } from "../context/DFContext";
import { systemColor } from "../utils/triangulation";
import { useTheme } from "../../../context/ThemeContext";

export interface DFRemote {
  id: string;
  label: string;
  location: string;
  clientId: string;
  online: boolean;
}

export const DF_REMOTES: DFRemote[] = [
  { id: "df1", label: "DF1", location: "Bangalore", clientId: "MQBjAHBvc3RncmVzcWw=", online: true },
  { id: "df2", label: "DF2", location: "Delhi", clientId: "MQBjAHBvc3RncmVzcWw=", online: true },
  { id: "df3", label: "DF3", location: "Border", clientId: "MQBjAHBvc3RncmVzcWw=", online: false },
];

interface Props {
  activeDFs: string[];
  onToggleDF: (id: string) => void;
}

export default function DFDevicePanel({ activeDFs, onToggleDF }: Props) {
  const {
    systemIds,
    selectedSystems,
    toggleSystem,
    selectAll,
    rfData,
    wsStatus,
    latestBySystem,
  } = useDFContext();

  const { theme } = useTheme();

  /* SAFE THEME FALLBACK */
  const colors = theme?.colors || {
    background: "#060d1a",
    surface: "#0b1a2e",
    border: "#0e2a45",
    primary: "#00e5ff",
    textPrimary: "#e8f3ff",
    textSecondary: "#b8c7d9",
    textMuted: "#7f93aa",
  };

  const C = {
    bg: colors.background,
    card: colors.surface,
    border: colors.border,
    text: colors.textPrimary,
    muted: colors.textMuted,
    accent: colors.primary,
  };

  const wsColor =
    wsStatus === "live"
      ? "#4ade80"
      : wsStatus === "connecting"
      ? "#fbbf24"
      : "#f87171";

  const wsLabel =
    wsStatus === "live"
      ? "LIVE"
      : wsStatus === "connecting"
      ? "CONNECTING"
      : "OFFLINE";

  return (
    <div
      style={{
        background: C.bg,
        border: `1px solid ${C.border}`,
        borderRadius: 10,
        display: "flex",
        flexDirection: "column",
        height: "100%",
        overflow: "hidden",
      }}
    >
      {/* HEADER */}
      <div
        style={{
          padding: "10px 14px",
          borderBottom: `1px solid ${C.border}`,
          background: "rgba(0,229,255,0.03)",
          display: "flex",
          alignItems: "center",
        }}
      >
        <div
          style={{
            width: 7,
            height: 7,
            borderRadius: "50%",
            background: wsColor,
            boxShadow: `0 0 8px ${wsColor}`,
          }}
        />
        <span
          style={{
            marginLeft: 8,
            fontSize: 12,
            fontWeight: 700,
            color: C.text,
          }}
        >
          DF DEVICES
        </span>

        <span
          style={{
            marginLeft: "auto",
            fontSize: 10,
            fontWeight: 700,
            color: wsColor,
          }}
        >
          {wsLabel}
        </span>
      </div>

      {/* SYSTEM BUTTONS */}
      <div
        style={{
          padding: "6px 10px",
          borderBottom: `1px solid ${C.border}`,
          display: "flex",
          gap: 6,
        }}
      >
        <button
          onClick={selectAll}
          style={{
            flex: 1,
            padding: "4px 0",
            borderRadius: 5,
            fontSize: 10,
            fontWeight: 700,
            cursor: "pointer",
            border: `1px solid ${C.border}`,
            background:
              selectedSystems.length === 0
                ? `${C.accent}22`
                : "transparent",
            color:
              selectedSystems.length === 0 ? C.accent : C.text,
          }}
        >
          ALL
        </button>

        {systemIds.map((sid) => {
          const isSelected = selectedSystems.includes(sid);
          const color = systemColor(sid, systemIds);

          return (
            <button
              key={sid}
              onClick={() => toggleSystem(sid)}
              style={{
                flex: 1,
                padding: "4px 0",
                borderRadius: 5,
                fontSize: 10,
                fontWeight: 700,
                cursor: "pointer",
                border: `1px solid ${
                  isSelected ? color : C.border
                }`,
                background: isSelected
                  ? `${color}18`
                  : "transparent",
                color: isSelected ? color : C.muted,
                fontFamily: "monospace",
              }}
            >
              {sid}
            </button>
          );
        })}
      </div>

      {/* DEVICE LIST */}
      <div style={{ flex: 1, overflowY: "auto", padding: 8 }}>
        {systemIds.length === 0 && (
          <div
            style={{
              textAlign: "center",
              color: C.muted,
              fontSize: 12,
              padding: 20,
            }}
          >
            Waiting for data...
          </div>
        )}

        {systemIds.map((sid) => {
          const isSelected =
            selectedSystems.length === 0 ||
            selectedSystems.includes(sid);

          const color = systemColor(sid, systemIds);
          const latest = latestBySystem[sid];
          const records = rfData[sid] ?? [];

          return (
            <div
              key={sid}
              style={{
                padding: "10px",
                borderRadius: 8,
                marginBottom: 6,
                cursor: "pointer",
                border: `1px solid ${
                  isSelected ? color + "55" : C.border
                }`,
                background: isSelected
                  ? `${color}10`
                  : C.card,
              }}
              onClick={() => toggleSystem(sid)}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  marginBottom: 5,
                }}
              >
                <span
                  style={{
                    color: isSelected ? color : C.text,
                    fontWeight: 700,
                    fontSize: 12,
                  }}
                >
                  {sid}
                </span>

                <span
                  style={{
                    color: C.muted,
                    fontSize: 10,
                  }}
                >
                  {records.length} REC
                </span>
              </div>

              {latest && (
                <div
                  style={{
                    fontSize: 11,
                    color: C.text,
                    opacity: 0.9,
                  }}
                >
                  FREQ: {latest.freq.toFixed(1)} MHz <br />
                  PWR: {latest.power.toFixed(0)} dBm <br />
                  DOA:{" "}
                  {isNaN(latest.doa)
                    ? "—"
                    : `${latest.doa.toFixed(0)}°`}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* DF SYSTEMS */}
      <div
        style={{
          borderTop: `1px solid ${C.border}`,
          padding: 8,
        }}
      >
       {DF_REMOTES.map((sys) => {
  const isActive = activeDFs.includes(sys.id);

  const isOnline = sys.online;

  const statusColor = isOnline ? "#22c55e" : "#ef4444";

  return (
    <button
      key={sys.id}
      onClick={() => onToggleDF(sys.id)}
      style={{
        width: "100%",
        padding: "7px 10px",
        marginBottom: 4,
        borderRadius: 6,
        border: `1px solid ${
          isActive ? C.accent + "66" : C.border
        }`,
        background: isActive
          ? C.accent + "15"
          : C.card,
        color: isActive ? C.accent : C.text,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
      }}
    >
      {/* TEXT */}
      <span>
        {sys.label} {sys.location}
      </span>

      {/* BLINKING DOT */}
     <span
  style={{
    width: 8,
    height: 8,
    borderRadius: "50%",
    background: sys.online ? "#22c55e" : "#ef4444",

    // softer glow
    boxShadow: sys.online
      ? "0 0 6px #22c55e66"
      : "0 0 4px #ef444466",

    // ultra smooth slow animation
    animation: "breathe 3.2s ease-in-out infinite",

    // make offline feel weaker
    opacity: sys.online ? 1 : 0.5,
  }}
/>
    </button>
  );
})}
      </div>
    </div>
  );
}
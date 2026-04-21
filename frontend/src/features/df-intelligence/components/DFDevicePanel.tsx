
// import React from "react";
// import { useDFContext } from "../context/DFContext";
// import { systemColor } from "../utils/triangulation";
// import { useTheme } from "../../../context/ThemeContext";


// const C = {
//   bg: "#060d1a",
//   card: "#0b1a2e",
//   border: "#0e2a45",
//   text: "#e2f0ff",
//   muted: "#8ba3c0",
// };

// // const role = localStorage.getItem("user.role") || "guest";

// const userData = localStorage.getItem("user");
// const role = userData ? JSON.parse(userData).role : null;

// export interface DFRemote {
//   id: string;
//   label: string;
//   location: string;
//   clientId: string;
//   online: boolean;
//   role: string;
// }

// // export const DF_REMOTES: DFRemote[] = [
// //   { id: "df1", label: "DF1", location: "Bangalore", clientId: "MQBjAHBvc3RncmVzcWw=", online: true },
// //   { id: "df2", label: "DF2", location: "Delhi", clientId: "MQBjAHBvc3RncmVzcWw=", online: true },
// //   { id: "df3", label: "DF3", location: "Border", clientId: "MQBjAHBvc3RncmVzcWw=", online: false },
// // ];


// export const DF_REMOTES: DFRemote[] = [
//   {
//     id: "df1",
//     label: "DF1",
//     location: "Bangalore",
//     clientId: "MQBjAHBvc3RncmVzcWw=",
//     online:  role === "SUPERVISOR" || role === "OPERATOR" ? true : false,
//     role,
//   },
//   {
//     id: "df2",
//     label: "DF2",
//     location: "Delhi",
//     clientId: "MQBjAHBvc3RncmVzcWw=",
//     online: role === "OPERATOR2" || role=== "SUPERVISOR" ? true : false,
//     role,
//   },
//   {
//     id: "df3",
//     label: "DF3",
//     location: "Border",
//     clientId: "MQBjAHBvc3RncmVzcWw=",
//     online: role === "SUPERVISOR"  ? true : false,
//     role,
//   },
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

//   /* SAFE THEME FALLBACK */
//   const colors = theme?.colors || {
//     background: "#060d1a",
//     surface: "#0b1a2e",
//     border: "#0e2a45",
//     primary: "#00e5ff",
//     textPrimary: "#e8f3ff",
//     textSecondary: "#b8c7d9",
//     textMuted: "#7f93aa",
//   };

//   const C = {
//     bg: colors.background,
//     card: colors.surface,
//     border: colors.border,
//     text: colors.textPrimary,
//     muted: colors.textMuted,
//     accent: colors.primary,
//   };

//   const wsColor =
//     wsStatus === "live"
//       ? "#4ade80"
//       : wsStatus === "connecting"
//       ? "#fbbf24"
//       : "#f87171";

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
//           background: "rgba(0,229,255,0.03)",
//           display: "flex",
//           alignItems: "center",
//         }}
//       >
//         <div
//           style={{
//             width: 7,
//             height: 7,
//             borderRadius: "50%",
//             background: wsColor,
//             boxShadow: `0 0 8px ${wsColor}`,
//           }}
//         />
//         <span
//           style={{
//             marginLeft: 8,
//             fontSize: 12,
//             fontWeight: 700,
//             color: C.text,
//           }}
//         >
//           DF DEVICES
//         </span>

//         <span
//           style={{
//             marginLeft: "auto",
//             fontSize: 10,
//             fontWeight: 700,
//             color: wsColor,
//           }}
//         >
//           {wsLabel}
//         </span>
//       </div>

//       {/* SYSTEM BUTTONS */}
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
//             fontWeight: 700,
//             cursor: "pointer",
//             border: `1px solid ${C.border}`,
//             background:
//               selectedSystems.length === 0
//                 ? `${C.accent}22`
//                 : "transparent",
//             color:
//               selectedSystems.length === 0 ? C.accent : C.text,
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
//                 fontWeight: 700,
//                 cursor: "pointer",
//                 border: `1px solid ${
//                   isSelected ? color : C.border
//                 }`,
//                 background: isSelected
//                   ? `${color}18`
//                   : "transparent",
//                 color: isSelected ? color : C.muted,
//                 fontFamily: "monospace",
//               }}
//             >
//               {sid}
//             </button>
//           );
//         })}
//       </div>

//       {/* DEVICE LIST */}
//       <div style={{ flex: 1, overflowY: "auto", padding: 8 }}>
//         {systemIds.length === 0 && (
//           <div
//             style={{
//               textAlign: "center",
//               color: C.muted,
//               fontSize: 12,
//               padding: 20,
//             }}
//           >
//             Waiting for data...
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
//               style={{
//                 padding: "10px",
//                 borderRadius: 8,
//                 marginBottom: 6,
//                 cursor: "pointer",
//                 border: `1px solid ${
//                   isSelected ? color + "55" : C.border
//                 }`,
//                 background: isSelected
//                   ? `${color}10`
//                   : C.card,
//               }}
//               onClick={() => toggleSystem(sid)}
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
//                     color: isSelected ? color : C.text,
//                     fontWeight: 700,
//                     fontSize: 12,
//                   }}
//                 >
//                   {sid}
//                 </span>

//                 <span
//                   style={{
//                     color: C.muted,
//                     fontSize: 10,
//                   }}
//                 >
//                   {records.length} REC
//                 </span>
//               </div>

//               {latest && (
//                 <div
//                   style={{
//                     fontSize: 11,
//                     color: C.text,
//                     opacity: 0.9,
//                   }}
//                 >
//                   FREQ: {latest.freq.toFixed(1)} MHz <br />
//                   PWR: {latest.power.toFixed(0)} dBm <br />
//                   DOA:{" "}
//                   {isNaN(latest.doa)
//                     ? "—"
//                     : `${latest.doa.toFixed(0)}°`}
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
//        {DF_REMOTES.map((sys) => {
//   const isActive = activeDFs.includes(sys.id);

//   const isOnline = sys.online;

//   const statusColor = isOnline ? "#22c55e" : "#ef4444";

//   return (
//     <button
//       key={sys.id}
//       // onClick={() => onToggleDF(sys.id)}
//       //  onClick={() => sys.online && userRole == 'OPERATOR2' && onToggleDF(sys.id) }
//       onClick={() => {
//   console.log("CLICKED", { role, online: sys.online });

//   if (sys.online ) {
//     onToggleDF(sys.id);
//   }
// }}
//       style={{
//         width: "100%",
//         padding: "7px 10px",
//         marginBottom: 4,
//         borderRadius: 6,
//         border: `1px solid ${
//           isActive ? C.accent + "66" : C.border
//         }`,
//         background: isActive
//           ? C.accent + "15"
//           : C.card,
//         color: isActive ? C.accent : C.text,
//         display: "flex",
//         alignItems: "center",
//         justifyContent: "space-between",
//       }}
//     >
//       {/* TEXT */}
//       <span>
//         {sys.label} {sys.location}
//       </span>

//       {/* BLINKING DOT */}
//      <span
//   style={{
//     width: 8,
//     height: 8,
//     borderRadius: "50%",
//     background: sys.online ? "#22c55e" : "#ef4444",

//     // softer glow
//     boxShadow: sys.online
//       ? "0 0 6px #22c55e66"
//       : "0 0 4px #ef444466",

//     // ultra smooth slow animation
//     animation: "breathe 3.2s ease-in-out infinite",

//     // make offline feel weaker
//     opacity: sys.online ? 1 : 0.5,
//   }}
// />
//     </button>
//   );
// })}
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

export const getDFRemotes = (role: string | null): DFRemote[] => [
  {
    id: "df1",
    label: "DF1",
    location: "Bangalore",
    clientId: "MQBjAHBvc3RncmVzcWw=",
    online: role === "SUPERVISOR" || role === "OPERATOR",
  },
  {
    id: "df2",
    label: "DF2",
    location: "Delhi",
    clientId: "MQBjAHBvc3RncmVzcWw=",
    online: role === "OPERATOR2" || role === "SUPERVISOR",
  },
  {
    id: "df3",
    label: "DF3",
    location: "Border",
    clientId: "MQBjAHBvc3RncmVzcWw=",
    online: role === "SUPERVISOR",
  },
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

  const [role, setRole] = React.useState<string | null>(null);

  React.useEffect(() => {
    const updateRole = () => {
      const userData = localStorage.getItem("user");
      const parsed = userData ? JSON.parse(userData) : null;
      setRole(parsed?.role ?? null);
    };

    updateRole();
    window.addEventListener("focus", updateRole);
    window.addEventListener("storage", updateRole);

    return () => {
      window.removeEventListener("focus", updateRole);
      window.removeEventListener("storage", updateRole);
    };
  }, []);

  const DF_REMOTES = getDFRemotes(role);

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
    borderBottom: `1px solid ${C.border}`,
    background: "rgba(0,229,255,0.03)",
    padding: "8px 10px",
  }}
>
  {/* TOP ROW */}
  <div
    style={{
      display: "flex",
      alignItems: "center",
      marginBottom: 6,
    }}
  >
    {/* DOT */}
    <div
      style={{
        width: 6,
        height: 6,
        borderRadius: "50%",
        background: wsColor,
        boxShadow: `0 0 6px ${wsColor}`,
      }}
    />

    {/* TITLE */}
    <span
      style={{
        marginLeft: 6,
        fontSize: 11,
        fontWeight: 600,
        color: C.text,
      }}
    >
      DF DEVICES
    </span>

    {/* WS STATUS */}
    <div
      style={{
        marginLeft: "auto",
        padding: "2px 8px",
        borderRadius: 12,
        background: `${wsColor}15`,
        border: `1px solid ${wsColor}40`,
        fontSize: 9,
        color: wsColor,
        fontWeight: 600,
        whiteSpace: "nowrap",
      }}
    >
      WS: {wsStatus.toUpperCase()}
    </div>
  </div>

  {/* STATS ROW */}
  <div
    style={{
      display: "flex",
      justifyContent: "space-between",
      gap: 6,
    }}
  >
    {[
      {
        label: "SYSTEMS",
        value: systemIds.length,
        color: C.accent,
      },
      {
        label: "SELECTED",
        value:
          selectedSystems.length === 0
            ? systemIds.length
            : selectedSystems.length,
        color: "#4ade80",
      },
      {
        label: "RECORDS",
        value: Object.values(rfData).reduce(
          (acc, arr) => acc + arr.length,
          0
        ),
        color: "#fbbf24",
      },
    ].map((item) => (
      <div
        key={item.label}
        style={{
          flex: 1,
          textAlign: "center",
          minWidth: 0, 
        }}
      >
        <div
          style={{
            fontSize: 13,
            fontWeight: 700,
            color: item.color,
            lineHeight: "14px",
          }}
        >
          {item.value}
        </div>

        <div
          style={{
            fontSize: 9,
            color: C.muted,
            whiteSpace: "nowrap", 
            overflow: "hidden",
            textOverflow: "ellipsis", 
          }}
        >
          {item.label}
        </div>
      </div>
    ))}
  </div>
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
              selectedSystems.length === 0 ? `${C.accent}22` : "transparent",
            color: selectedSystems.length === 0 ? C.accent : C.text,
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
                border: `1px solid ${isSelected ? color : C.border}`,
                background: isSelected ? `${color}18` : "transparent",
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
            selectedSystems.length === 0 || selectedSystems.includes(sid);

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
                border: `1px solid ${isSelected ? color + "55" : C.border}`,
                background: isSelected ? `${color}10` : C.card,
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

                <span style={{ color: C.muted, fontSize: 10 }}>
                  {records.length} REC
                </span>
              </div>

              {latest && (
                <div style={{ fontSize: 11, color: C.text }}>
                  FREQ: {latest.freq.toFixed(1)} MHz <br />
                  PWR: {latest.power.toFixed(0)} dBm <br />
                  DOA: {isNaN(latest.doa)
                    ? "—"
                    : `${latest.doa.toFixed(0)}°`}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* DF SYSTEMS */}
      <div style={{ borderTop: `1px solid ${C.border}`, padding: 8 }}>
        {DF_REMOTES.map((sys) => {
          const isActive = activeDFs.includes(sys.id);

          return (
            <button
              key={sys.id}
              onClick={() => {
                console.log("CLICKED", { role, online: sys.online });
                if (sys.online) onToggleDF(sys.id);
              }}
              style={{
                width: "100%",
                padding: "7px 10px",
                marginBottom: 4,
                borderRadius: 6,
                border: `1px solid ${
                  isActive ? C.accent + "66" : C.border
                }`,
                background: isActive ? C.accent + "15" : C.card,
                color: isActive ? C.accent : C.text,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <span>
                {sys.label} {sys.location}
              </span>

              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  background: sys.online ? "#22c55e" : "#ef4444",
                  boxShadow: sys.online
                    ? "0 0 6px #22c55e66"
                    : "0 0 4px #ef444466",
                  animation: "breathe 3.2s ease-in-out infinite",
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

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
import React, { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { apuApi, apuErrorMessage } from "../../../api/apuApi";
import {
  getDfForwarderStatus,
  toggleDfForwarder,
  sendDfForwarderNow,
  type DFTcpTargetStatus,
} from "../services/dfForwarderApi";
import { useDFContext } from "../context/DFContext";
import { systemColor } from "../utils/triangulation";
import { useTheme } from "../../../context/ThemeContext";
import { Loader2, Maximize, Radio, Zap } from "lucide-react";

interface Props {
  onToggleFullscreen?: () => void;
}

export default function DFDevicePanel({ onToggleFullscreen }: Props) {
  const {
    systemIds,
    selectedSystems,
    toggleSystem,
    selectAll,
    rfData,
    wsStatus,
    latestBySystem,
    allLatestBySystem,
    filteredRecords,
  } = useDFContext();

  const { theme } = useTheme();

  const [apuLoading, setApuLoading] = useState<Record<string, boolean>>({});
  const [forwarderLoading, setForwarderLoading] = useState<Record<string, boolean>>({});
  const [forwarderTargets, setForwarderTargets] = useState<Record<string, DFTcpTargetStatus>>({});

  // Sync active forwarder status from backend
  const refreshForwarderStatus = useCallback(async () => {
    try {
      const data = await getDfForwarderStatus();
      setForwarderTargets(data.targets || {});
    } catch {
      // background poll
    }
  }, []);

  useEffect(() => {
    refreshForwarderStatus();
    const timer = setInterval(refreshForwarderStatus, 4000);
    return () => clearInterval(timer);
  }, [refreshForwarderStatus]);

  // Handle APU Goto angle
  const handleApuGoto = async (sid: string) => {
    const latest = allLatestBySystem?.[sid] ?? latestBySystem[sid];
    if (!latest || latest.doa === undefined || isNaN(latest.doa)) {
      toast.error(`No valid DOA angle received for ${sid} yet`);
      return;
    }

    const angle = Number(latest.doa);
    setApuLoading((prev) => ({ ...prev, [sid]: true }));
    try {
      await apuApi.goto(angle);
      toast.success(`APU positioning to ${angle.toFixed(0)}° (${sid})`);
    } catch (err: unknown) {
      toast.error(`APU: ${apuErrorMessage(err)}`);
    } finally {
      setApuLoading((prev) => ({ ...prev, [sid]: false }));
    }
  };

  // Handle toggling Jammer TCP Sender
  const handleJammerToggle = async (sid: string) => {
    const current = forwarderTargets[sid];
    const nextEnabled = !Boolean(current?.enabled);

    setForwarderLoading((prev) => ({ ...prev, [sid]: true }));
    try {
      const updated = await toggleDfForwarder({
        system_id: sid,
        enabled: nextEnabled,
      });

      setForwarderTargets((prev) => ({
        ...prev,
        [sid]: updated,
      }));

      if (nextEnabled) {
        toast.success(
          `Jammer TCP Sender ENABLED for ${sid} → ${updated.host}:${updated.port}`
        );
        // Immediately push current reading if available
        const latest = allLatestBySystem?.[sid] ?? latestBySystem[sid];
        if (latest) {
          try {
            await sendDfForwarderNow({
              system_id: sid,
              reading: latest as unknown as Record<string, unknown>,
            });
          } catch {
            // logged on backend
          }
        }
      } else {
        toast(`Jammer TCP Sender DISABLED for ${sid}`, {
          icon: "🔌",
        });
      }
    } catch (err: unknown) {
      toast.error(
        `Failed to toggle TCP sender: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    } finally {
      setForwarderLoading((prev) => ({ ...prev, [sid]: false }));
    }
  };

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

  const displayedSystems =
    selectedSystems.length > 0
      ? systemIds.filter((sid) => selectedSystems.includes(sid))
      : systemIds;



// Inside your component:
const [simulatorMenu, setSimulatorMenu] = useState<{
  sid: string;
  type: "APU" | "JAMMER";
} | null>(null);

const handleSimulatorAction = (
  action: "START" | "PAUSE" | "STOP",
  type: "APU" | "JAMMER",
  sid: string
) => {
  // Connect these actions to the appropriate simulator API.
  console.log(`${action} ${type} simulator for ${sid}`);

  // Navigate to the operator page.
  window.location.href = "/operator/jammer";
};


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
              value: filteredRecords.length,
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
          flexWrap: "wrap",
        }}
      >
        <button
          id="df-filter-btn-all"
          onClick={selectAll}
          style={{
            flex: 1,
            minWidth: 38,
            padding: "5px 0",
            borderRadius: 5,
            fontSize: 10,
            fontWeight: 700,
            cursor: "pointer",
            border: `1px solid ${
              selectedSystems.length === 0 ? C.accent : C.border
            }`,
            background:
              selectedSystems.length === 0 ? `${C.accent}22` : "transparent",
            color: selectedSystems.length === 0 ? C.accent : C.text,
            transition: "all 0.15s ease",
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
              id={`df-filter-btn-${sid}`}
              onClick={() => toggleSystem(sid)}
              style={{
                flex: 1,
                minWidth: 44,
                padding: "5px 0",
                borderRadius: 5,
                fontSize: 10,
                fontWeight: 700,
                cursor: "pointer",
                border: `1px solid ${isSelected ? color : C.border}`,
                background: isSelected ? `${color}25` : "transparent",
                color: isSelected ? color : C.muted,
                fontFamily: "monospace",
                transition: "all 0.15s ease",
              }}
            >
              {sid}
            </button>
          );
        })}
      </div>

      

      {/* DEVICE LIST */}
      {/* <div style={{ flex: 1, overflowY: "auto", padding: 8 }}>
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

        {displayedSystems.map((sid) => {
          const isSelected =
            selectedSystems.length === 0 || selectedSystems.includes(sid);

          const color = systemColor(sid, systemIds);
          const latest = allLatestBySystem?.[sid] ?? latestBySystem[sid];
          const records = rfData[sid] ?? [];

          return (
            <div
              key={sid}
              id={`df-device-card-${sid}`}
              style={{
                padding: "10px",
                borderRadius: 8,
                marginBottom: 6,
                cursor: "pointer",
                border: `1px solid ${isSelected ? color + "55" : C.border}`,
                background: isSelected ? `${color}10` : C.card,
                transition: "all 0.15s ease",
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
   
      </div> */}

      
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

  {displayedSystems.map((sid) => {
    const isSelected =
      selectedSystems.length === 0 || selectedSystems.includes(sid);

    const color = systemColor(sid, systemIds);
    const latest = allLatestBySystem?.[sid] ?? latestBySystem[sid];
    const records = rfData[sid] ?? [];

    const isApuBusy = Boolean(apuLoading[sid]);
    const isForwarderBusy = Boolean(forwarderLoading[sid]);
    const fwdTarget = forwarderTargets[sid];
    const isForwardingActive = Boolean(fwdTarget?.enabled);

    return (
      <div
        key={sid}
        id={`df-device-card-${sid}`}
        style={{
          padding: "10px",
          borderRadius: 8,
          marginBottom: 6,
          cursor: "pointer",
          border: `1px solid ${isSelected ? color + "55" : C.border}`,
          background: isSelected ? `${color}10` : C.card,
          transition: "all 0.15s ease",
        }}
        onClick={() => toggleSystem(sid)}
      >
        {/* DEVICE NAME + SIMULATOR ICONS */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            marginBottom: 5,
          }}
        >
          <span
            style={{
              color: isSelected ? color : C.text,
              fontWeight: 700,
              fontSize: 12,
              minWidth: 0,
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {sid}
          </span>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 5,
              flexShrink: 0,
            }}
          >
            {/* APU SIMULATOR ICON */}
            {/* <button
              type="button"
              disabled={isApuBusy}
              title={
                latest && !isNaN(latest.doa)
                  ? `${sid} - APU Simulator: Send ${latest.doa.toFixed(0)}° to APU`
                  : `${sid} - APU Simulator: No valid DOA angle yet`
              }
              aria-label={`${sid} APU Simulator`}
              onClick={(e) => {
                e.stopPropagation();
                handleApuGoto(sid);
              }}
              style={{
                width: 27,
                height: 27,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: 0,
                borderRadius: 6,
                border: isApuBusy
                  ? "1px solid #fbbf24"
                  : "1px solid rgba(17,193,202,0.5)",
                background: isApuBusy
                  ? "rgba(251,191,36,0.15)"
                  : "rgba(17,193,202,0.10)",
                color: isApuBusy ? "#fbbf24" : "#11C1CA",
                cursor: isApuBusy ? "wait" : "pointer",
                transition: "all 0.15s ease",
              }}
            >
              {isApuBusy ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Radio size={15} strokeWidth={2} />
              )}
            </button> */}

            {/* JAMMER SIMULATOR ICON */}
            {/* <button
              type="button"
              disabled={isForwarderBusy}
              title={
                isForwardingActive
                  ? `${sid} - Jammer TCP Sender ACTIVE (Sending to ${fwdTarget?.host}:${fwdTarget?.port}) — Click to DISABLE`
                  : `${sid} - Jammer TCP Sender OFF — Click to ENABLE sending DF data to TCP`
              }
              aria-label={`${sid} Jammer Simulator`}
              onClick={(e) => {
                e.stopPropagation();
                handleJammerToggle(sid);
              }}
              style={{
                width: 27,
                height: 27,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: 0,
                borderRadius: 6,
                border: isForwardingActive
                  ? "1px solid #10b981"
                  : isForwarderBusy
                    ? "1px solid #fbbf24"
                    : "1px solid rgba(17,193,202,0.5)",
                background: isForwardingActive
                  ? "rgba(16,185,129,0.22)"
                  : isForwarderBusy
                    ? "rgba(251,191,36,0.15)"
                    : "rgba(17,193,202,0.10)",
                color: isForwardingActive
                  ? "#34d399"
                  : isForwarderBusy
                    ? "#fbbf24"
                    : "#11C1CA",
                boxShadow: isForwardingActive
                  ? "0 0 8px rgba(16,185,129,0.5)"
                  : "none",
                cursor: isForwarderBusy ? "wait" : "pointer",
                transition: "all 0.15s ease",
              }}
            >
              {isForwarderBusy ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Zap
                  size={15}
                  strokeWidth={2}
                  fill={isForwardingActive ? "#34d399" : "none"}
                />
              )}
            </button> */}

            <span
              style={{
                color: C.muted,
                fontSize: 10,
                marginLeft: 3,
                whiteSpace: "nowrap",
              }}
            >
              {records.length} REC
            </span>
          </div>
        </div>

        {/* DEVICE TELEMETRY */}
        {latest && (
          <div style={{ fontSize: 11, color: C.text }}>
            FREQ: {latest.freq.toFixed(1)} MHz <br />
            PWR: {latest.power.toFixed(0)} dBm <br />
            DOA: {isNaN(latest.doa)
              ? "—"
              : `${latest.doa.toFixed(0)}°`}
            {isForwardingActive && (
              <div
                style={{
                  marginTop: 4,
                  fontSize: 10,
                  fontWeight: 600,
                  color: "#34d399",
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    backgroundColor: "#34d399",
                    boxShadow: "0 0 6px #34d399",
                    display: "inline-block",
                  }}
                />
                TCP SENDER ACTIVE
                {typeof fwdTarget?.packets_sent === "number" && (
                  <span style={{ color: C.muted, fontWeight: 400 }}>
                    ({fwdTarget.packets_sent} pkts)
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  })}
  
</div>
</div>
  );
}

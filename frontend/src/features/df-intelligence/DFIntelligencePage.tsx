// import React, { useState,useEffect } from "react";
// import { DFProvider, useDFContext } from "./context/DFContext";
// import DFDevicePanel, { DF_REMOTES } from "./components/DFDevicePanel";
// import MapView from "./components/MapView";
// import SpectrumChart from "./components/SpectrumChart";
// import WaterfallChart from "./components/WaterfallChart";
// import FrequencyTable from "./components/FrequencyTable";
// import { useTheme } from "../../context/ThemeContext";

// const BG = "#04080f";
// const CARD = "#060d1a";
// const BORDER = "#0e2a45";
// const CYAN = "#00e5ff";
// const MUTED = "#8ba3c0";
// function iframeGridStyle(count: number): React.CSSProperties {
//   if (count === 1)
//     return {
//       display: "grid",
//       gridTemplateColumns: "1fr",
//       gridTemplateRows: "1fr",
//       gap: 4,
//       height: "100%",
//     };
//   if (count === 2)
//     return {
//       display: "grid",
//       gridTemplateColumns: "1fr 1fr",
//       gridTemplateRows: "1fr",
//       gap: 4,
//       height: "100%",
//     };
//   return {
//     display: "grid",
//     gridTemplateColumns: "1fr 1fr",
//     gridTemplateRows: "1fr 1fr",
//     gap: 4,
//     height: "100%",
//   };
// }

// function RemotePanel({
//   activeDFs,
//   onClose,
//   isFullScreen,
//   setIsFullScreen,
// }: {
//   activeDFs: string[];
//   onClose: (id: string) => void;
//   isFullScreen: boolean;
//   setIsFullScreen: React.Dispatch<React.SetStateAction<boolean>>;
// }) {
//   const systems = DF_REMOTES.filter((s) => activeDFs.includes(s.id));

  
//   return (
//     <div
//      style={{
//     position: isFullScreen ? "fixed" : "relative",
//     top: isFullScreen ? 0 : undefined,
//     left: isFullScreen ? 0 : undefined,

//     width: "100%", //
//     height: isFullScreen ? "100vh" : "100%",
//     minHeight: 0, // 

//     zIndex: isFullScreen ? 9999 : "auto",

//     background: BG,
//     borderRadius: isFullScreen ? 0 : 10,
//     overflow: "hidden",

//     display: "flex",
//     flexDirection: "column",
//   }}
//     >
//       {/* HEADER */}
//       <div
//         style={{
//           padding: "8px 14px",
//           borderBottom: `1px solid ${BORDER}`,
//           background: "rgba(0,229,255,0.04)",
//           display: "flex",
//           alignItems: "center",
//           gap: 8,
//           flexShrink: 0,
//           flexWrap: "wrap",
//         }}
//       >
//         <div
//           style={{
//             width: 6,
//             height: 6,
//             borderRadius: "50%",
//             background: "#4ade80",
//             boxShadow: "0 0 6px #4ade80",
//           }}
//         />

//         <span
//           style={{
//             fontSize: 11,
//             fontWeight: 600,
//             color: "#e0f7ff",
//             letterSpacing: "0.8px",
//             fontFamily: "'Inter', system-ui, sans-serif",
//           }}
//         >
//           DF REMOTE VIEW
//         </span>

//         <div
//           style={{
//             display: "flex",
//             gap: 5,
//             marginLeft: "auto",
//             flexWrap: "wrap",
//             alignItems: "center",
//           }}
//         >
//           {systems.map((sys) => (
//             <button
//               key={sys.id}
//               onClick={() => onClose(sys.id)}
//               style={{
//                 padding: "2px 9px",
//                 borderRadius: 4,
//                 border: "1px solid rgba(0,229,255,0.3)",
//                 background: "rgba(0,229,255,0.1)",
//                 color: "#00e5ff",
//                 fontSize: 10,
//                 fontWeight: 700,
//                 cursor: "pointer",
//                 fontFamily: "'Inter', system-ui, sans-serif",
//               }}
//             >
//               {sys.label} {sys.location} ×
//             </button>
//           ))}

//           {/* FULLSCREEN BUTTON */}
//           <button
//             onClick={() => setIsFullScreen((prev) => !prev)}
//             style={{
//               marginLeft: 8,
//               padding: "3px 10px",
//               borderRadius: 6,
//               border: `1px solid ${BORDER}`,
//               background: "rgba(0,229,255,0.1)",
//               color: "#00e5ff",
//               fontSize: 10,
//               fontWeight: 600,
//               cursor: "pointer",
//             }}
//           >
//             {isFullScreen ? "Exit Fullscreen" : "Fullscreen"}
//           </button>
//         </div>
//       </div>

//       {/* IFRAME GRID */}
//       <div
//         style={{
//           flex: 1,
//           padding: isFullScreen ? 8 : 4,
//           minHeight: 0,
//           ...iframeGridStyle(systems.length),
//         }}
//       >
//         {systems.map((sys) => (
//           <div
//             key={sys.id}
//             style={{
//               position: "relative",
//               borderRadius: 6,
//               overflow: "hidden",
//               border: `1px solid ${BORDER}`,
//             }}
//           >
//             <div
//               style={{
//                 position: "absolute",
//                 top: 6,
//                 left: 8,
//                 zIndex: 10,
//                 background: "rgba(6,13,26,0.85)",
//                 border: `1px solid ${BORDER}`,
//                 borderRadius: 4,
//                 padding: "2px 8px",
//                 fontSize: 10,
//                 fontWeight: 700,
//                 color: "#00e5ff",
//                 fontFamily: "'Inter', system-ui, sans-serif",
//                 pointerEvents: "none",
//               }}
//             >
//               {sys.label} - {sys.location}
//             </div>

//             <iframe
//               src={`http://localhost:8080/guacamole/#/client/${sys.clientId}`}
//               style={{
//                 width: "100%",
//                 height: "100%",
//                 border: "none",
//                 display: "block",
//               }}
//               title={`${sys.label} ${sys.location}`}
//               allow="fullscreen"
//             />
//           </div>
//         ))}
//       </div>
//     </div>
//   );
// }

// function Dashboard() {
//   const { filteredRecords, systemIds, selectedSystems, wsStatus } =
//     useDFContext();
//   const [activeDFs, setActiveDFs] = useState<string[]>([]);
//   const [isFullScreen, setIsFullScreen] = useState(false);
//   const [showHint, setShowHint] = useState(false);
// const { theme } = useTheme();

//   useEffect(() => {
//   if (isFullScreen) {
//     setShowHint(true);
//     const timer = setTimeout(() => setShowHint(false), 2500);
//     return () => clearTimeout(timer);
//   }
// }, [isFullScreen]);



// useEffect(() => {
//   const handleEsc = (e: KeyboardEvent) => {
//     if (e.key === "Escape" && isFullScreen) {
//       setIsFullScreen(false);
//     }
//   };

//   window.addEventListener("keydown", handleEsc);

//   return () => {
//     window.removeEventListener("keydown", handleEsc);
//   };
// }, [isFullScreen]);


//   const toggleDF = (id: string) =>
//     setActiveDFs((prev) =>
//       prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
//     );

//   const closeDF = (id: string) =>
//     setActiveDFs((prev) => prev.filter((x) => x !== id));

//   const activeIds = selectedSystems.length > 0 ? selectedSystems : systemIds;

//   const wsColor =
//     wsStatus === "live"
//       ? "#4ade80"
//       : wsStatus === "connecting"
//         ? "#fbbf24"
//         : "#f87171";

//   const showRemote = activeDFs.length > 0;

  
//   return (
//     <div
//       style={{
//         background: BG,
//         display: "flex",
//         flexDirection: "column",
//         height: "100%",
//         minHeight: 0,
//         gap: 12,
//         padding: 14,
//         fontFamily: "'Inter', system-ui, sans-serif",
//         boxSizing: "border-box",
//         overflow: "hidden",
//       }}
//     >
//       {/* HEADER */}
//       <div
//         style={{
//           flexShrink: 0,
//           display: "flex",
//           alignItems: "center",
//           gap: 12,
//           flexWrap: "wrap",
//           padding: "10px 16px",
//           background: CARD,
//           border: `1px solid ${BORDER}`,
//           borderRadius: 10,
//         }}
//       >
//         <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
//           <div
//             style={{
//               width: 8,
//               height: 8,
//               borderRadius: "50%",
//               background: wsColor,
//               boxShadow: `0 0 8px ${wsColor}`,
//             }}
//           />
//           <span
//             style={{
//               fontSize: 13,
//               fontWeight: 700,
//               color: CYAN,
//               letterSpacing: "1px",
//             }}
//           >
//             DF INTELLIGENCE
//           </span>
//           <span style={{ fontSize: 11, color: MUTED }}>
//             DIRECTION FINDER COMMAND CENTER
//           </span>
//         </div>

//         <div
//           style={{
//             display: "flex",
//             gap: 20,
//             marginLeft: "auto",
//             flexWrap: "wrap",
//           }}
//         >
//           {[
//             { label: "SYSTEMS", value: systemIds.length, color: CYAN },
//             { label: "SELECTED", value: activeIds.length, color: "#4ade80" },
//             {
//               label: "RECORDS",
//               value: filteredRecords.length,
//               color: "#fbbf24",
//             },
//           ].map((item) => (
//             <div key={item.label} style={{ textAlign: "center" }}>
//               <div
//                 style={{
//                   fontSize: 20,
//                   fontWeight: 700,
//                   color: item.color,
//                 }}
//               >
//                 {item.value}
//               </div>
//               <div style={{ fontSize: 10, color: MUTED }}>{item.label}</div>
//             </div>
//           ))}
//         </div>

//         {/* FULLSCREEN BUTTON */}
//         {/* <button
//           onClick={() => setIsFullScreen((prev) => !prev)}
//           style={{
//             padding: "6px 14px",
//             borderRadius: 6,
//             border: `1px solid ${BORDER}`,
//             background: "rgba(0,229,255,0.08)",
//             color: CYAN,
//             fontSize: 11,
//             cursor: "pointer",
//           }}
//         >
//           {isFullScreen ? "Exit Fullscreen" : "Fullscreen"}
//         </button> */}

//         <div
//           style={{
//             padding: "5px 14px",
//             borderRadius: 20,
//             background: `${wsColor}15`,
//             border: `1px solid ${wsColor}40`,
//             fontSize: 11,
//             color: wsColor,
//           }}
//         >
//           WS: {wsStatus.toUpperCase()}
//         </div>
//       </div>

//       {/* MAIN GRID */}
//       <div
//         style={{
//           flex: 1,
//           minHeight: 0,
//           display: "grid",
//           gridTemplateColumns: isFullScreen ? "1fr" : "220px 1fr 300px",
//           gap: 12,
//           position: "relative",
//         }}
//       >
//         {/* LEFT PANEL */}
//         {!isFullScreen && (
//           <DFDevicePanel activeDFs={activeDFs} onToggleDF={toggleDF} />
//         )}

//         {/* CENTER PANEL (FIXED HERE) */}
//         <div
//        style={{
//     position: isFullScreen ? "fixed" : "relative",
//     top: isFullScreen ? 0 : undefined,
//     left: isFullScreen ? 0 : undefined,

//     width: "100%",
//     height: isFullScreen ? "100vh" : "100%", // ✅ FINAL FIX
//     minHeight: 0,

//     zIndex: isFullScreen ? 9999 : "auto",

//     background: CARD,
//     border: isFullScreen ? "none" : `1px solid ${BORDER}`,
//     borderRadius: isFullScreen ? 0 : 10,
//     overflow: "hidden",

//     display: "flex",
//     flexDirection: "column",
//   }}
//         >
//           {showHint && (
//   <div
//     style={{
//       position: "absolute",
//       top: 20,
//       left: "50%",
//       transform: "translateX(-50%)",
//       background: "rgba(0,0,0,0.7)",
//       color: "#fff",
//       padding: "8px 14px",
//       borderRadius: 6,
//       fontSize: 13,
//       zIndex: 10000,
//     }}
//   >
//     Press Esc to exit full screen
//   </div>
// )}

//           {showRemote ? (
//             <RemotePanel
//               activeDFs={activeDFs}
//               onClose={closeDF}
//               isFullScreen={isFullScreen}
//               setIsFullScreen={setIsFullScreen}
//             />
//           ) : (
//             <MapView />
//           )}
//         </div>

//         {/* RIGHT PANEL */}
//         {!isFullScreen && (
//           <div
//             style={{
//               display: "flex",
//               flexDirection: "column",
//               gap: 12,
//               minHeight: 0,
//             }}
//           >
//             <div style={{ height: 220 }}>
//               <SpectrumChart />
//             </div>
//             <div style={{ flex: 1 }}>
//               <WaterfallChart />
//             </div>
//           </div>
//         )}
//       </div>

//       {/* TABLE */}
//       {!isFullScreen && (
//         <div
//           style={{
//             flexShrink: 0,
//             maxHeight: 240,
//             display: "flex",
//             flexDirection: "column",
//           }}
//         >
//           <FrequencyTable />
//         </div>
//       )}

//       <style>{`
//         @keyframes dfPulse { 0%,100%{opacity:1} 50%{opacity:0.35} }
//         @keyframes dfDash { to { stroke-dashoffset: -20; } }
//         .df-line { animation: dfDash 1.2s linear infinite; }
//       `}</style>
//     </div>
//   );
// }

// export default function DFIntelligencePage() {
//   return (
//     <DFProvider>
//       <Dashboard />
//     </DFProvider>
//   );
// }



// import React, { useState, useEffect } from "react";
// import { DFProvider, useDFContext } from "./context/DFContext";
// import DFDevicePanel, { DF_REMOTES } from "./components/DFDevicePanel";
// import MapView from "./components/MapView";
// import SpectrumChart from "./components/SpectrumChart";
// import WaterfallChart from "./components/WaterfallChart";
// import FrequencyTable from "./components/FrequencyTable";
// import { useTheme } from "../../context/ThemeContext";

// function iframeGridStyle(count: number): React.CSSProperties {
//   if (count === 1)
//     return {
//       display: "grid",
//       gridTemplateColumns: "1fr",
//       gridTemplateRows: "1fr",
//       gap: 4,
//       height: "100%",
//     };

//   if (count === 2)
//     return {
//       display: "grid",
//       gridTemplateColumns: "1fr 1fr",
//       gridTemplateRows: "1fr",
//       gap: 4,
//       height: "100%",
//     };

//   return {
//     display: "grid",
//     gridTemplateColumns: "1fr 1fr",
//     gridTemplateRows: "1fr 1fr",
//     gap: 4,
//     height: "100%",
//   };
// }

// function RemotePanel({
//   activeDFs,
//   onClose,
//   isFullScreen,
//   setIsFullScreen,
// }: {
//   activeDFs: string[];
//   onClose: (id: string) => void;
//   isFullScreen: boolean;
//   setIsFullScreen: React.Dispatch<React.SetStateAction<boolean>>;
// }) {
//   const { theme } = useTheme();
//   const colors = theme.colors;

//   const BG = colors.background;
//   const CARD = colors.surface;
//   const BORDER = colors.border;
//   const CYAN = colors.primary;

//   const systems = DF_REMOTES.filter((s) => activeDFs.includes(s.id));

//   return (
//     <div
//       style={{
//         position: isFullScreen ? "fixed" : "relative",
//         top: isFullScreen ? 0 : undefined,
//         left: isFullScreen ? 0 : undefined,
//         width: "100%",
//         height: isFullScreen ? "100vh" : "100%",
//         minHeight: 0,
//         zIndex: isFullScreen ? 9999 : "auto",
//         background: BG,
//         borderRadius: isFullScreen ? 0 : 10,
//         overflow: "hidden",
//         display: "flex",
//         flexDirection: "column",
//       }}
//     >
//       {/* HEADER */}
//       <div
//         style={{
//           padding: "8px 14px",
//           borderBottom: `1px solid ${BORDER}`,
//           background: "rgba(0,229,255,0.04)",
//           display: "flex",
//           alignItems: "center",
//           gap: 8,
//         }}
//       >
//         <span style={{ fontSize: 11, fontWeight: 600, color: CYAN }}>
//           DF REMOTE VIEW
//         </span>

//         <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
//           {systems.map((sys) => (
//             <button
//               key={sys.id}
//               onClick={() => onClose(sys.id)}
//               style={{
//                 padding: "2px 9px",
//                 borderRadius: 4,
//                 border: `1px solid ${BORDER}`,
//                 background: CARD,
//                 color: CYAN,
//                 fontSize: 10,
//                 cursor: "pointer",
//               }}
//             >
//               {sys.label} ×
//             </button>
//           ))}

//           <button
//             onClick={() => setIsFullScreen((p) => !p)}
//             style={{
//               padding: "3px 10px",
//               borderRadius: 6,
//               border: `1px solid ${BORDER}`,
//               background: CARD,
//               color: CYAN,
//               fontSize: 10,
//               cursor: "pointer",
//             }}
//           >
//             {isFullScreen ? "Exit" : "Fullscreen"}
//           </button>
//         </div>
//       </div>

//       {/* GRID */}
//       <div
//         style={{
//           flex: 1,
//           padding: 6,
//           ...iframeGridStyle(systems.length),
//         }}
//       >
//         {systems.map((sys) => (
//           <div
//             key={sys.id}
//             style={{
//               border: `1px solid ${BORDER}`,
//               borderRadius: 6,
//               overflow: "hidden",
//             }}
//           >
//             <iframe
//               src={`http://localhost:8080/guacamole/#/client/${sys.clientId}`}
//               style={{ width: "100%", height: "100%", border: "none" }}
//               title={sys.label}
//             />
//           </div>
//         ))}
//       </div>
//     </div>
//   );
// }

// function Dashboard() {
//   const { filteredRecords, systemIds, selectedSystems, wsStatus } =
//     useDFContext();

//   const { theme, mode } = useTheme();
//   const colors = theme.colors;

//   const BG = colors.background;
//   const CARD = colors.surface;
//   const BORDER = colors.border;
//   const CYAN = colors.primary;
//   const MUTED = colors.textMuted;

//   const [activeDFs, setActiveDFs] = useState<string[]>([]);
//   const [isFullScreen, setIsFullScreen] = useState(false);
//   const [showHint, setShowHint] = useState(false);

//   useEffect(() => {
//     if (isFullScreen) {
//       setShowHint(true);
//       const t = setTimeout(() => setShowHint(false), 2500);
//       return () => clearTimeout(t);
//     }
//   }, [isFullScreen]);

//   useEffect(() => {
//     const handleEsc = (e: KeyboardEvent) => {
//       if (e.key === "Escape") setIsFullScreen(false);
//     };
//     window.addEventListener("keydown", handleEsc);
//     return () => window.removeEventListener("keydown", handleEsc);
//   }, []);

//   const toggleDF = (id: string) =>
//     setActiveDFs((p) =>
//       p.includes(id) ? p.filter((x) => x !== id) : [...p, id]
//     );

//   const closeDF = (id: string) =>
//     setActiveDFs((p) => p.filter((x) => x !== id));

//   const activeIds =
//     selectedSystems.length > 0 ? selectedSystems : systemIds;

//   const wsColor =
//     wsStatus === "live"
//       ? "#4ade80"
//       : wsStatus === "connecting"
//       ? "#fbbf24"
//       : "#f87171";

//   const showRemote = activeDFs.length > 0;

//   return (
//     <div
//       style={{
//         background: BG,
//         display: "flex",
//         flexDirection: "column",
//         height: "100%",
//         padding: 14,
//         gap: 12,
//       }}
//     >
//       {/* HEADER */}
//       <div
//         style={{
//           display: "flex",
//           alignItems: "center",
//           padding: 12,
//           background: CARD,
//           border: `1px solid ${BORDER}`,
//           borderRadius: 10,
//         }}
//       >
//         <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
//           <div
//             style={{
//               width: 8,
//               height: 8,
//               borderRadius: "50%",
//               background: wsColor,
//               boxShadow: `0 0 8px ${wsColor}`,
//             }}
//           />
//           <span
//             style={{
//               fontSize: 13,
//               fontWeight: 700,
//               color: CYAN,
//               letterSpacing: "1px",
//             }}
//           >
//             DF INTELLIGENCE
//           </span>
//           <span style={{ fontSize: 11, color: MUTED }}>
//             DIRECTION FINDER COMMAND CENTER
//           </span>
//         </div>

//         <div
//           style={{
//             display: "flex",
//             gap: 20,
//             marginLeft: "auto",
//             flexWrap: "wrap",
//           }}
//         >
//           {[
//             { label: "SYSTEMS", value: systemIds.length, color: CYAN },
//             { label: "SELECTED", value: activeIds.length, color: "#4ade80" },
//             {
//               label: "RECORDS",
//               value: filteredRecords.length,
//               color: "#fbbf24",
//             },
//           ].map((item) => (
//             <div key={item.label} style={{ textAlign: "center" }}>
//               <div
//                 style={{
//                   fontSize: 20,
//                   fontWeight: 700,
//                   color: item.color,
//                 }}
//               >
//                 {item.value}
//               </div>
//               <div style={{ fontSize: 10, color: MUTED }}>{item.label}</div>
//             </div>
//           ))}
//         </div>

//         {/* FULLSCREEN BUTTON */}
//         {/* <button
//           onClick={() => setIsFullScreen((prev) => !prev)}
//           style={{
//             padding: "6px 14px",
//             borderRadius: 6,
//             border: `1px solid ${BORDER}`,
//             background: "rgba(0,229,255,0.08)",
//             color: CYAN,
//             fontSize: 11,
//             cursor: "pointer",
//           }}
//         >
//           {isFullScreen ? "Exit Fullscreen" : "Fullscreen"}
//         </button> */}

//         <div
//           style={{
//             padding: "5px 14px",
//             borderRadius: 20,
//             background: `${wsColor}15`,
//             border: `1px solid ${wsColor}40`,
//             fontSize: 11,
//             color: wsColor,
//           }}
//         >
//           WS: {wsStatus.toUpperCase()}
//         </div>
//       </div>

//       {/* MAIN */}
//       <div
//         style={{
//           flex: 1,
//           display: "grid",
//           gridTemplateColumns: isFullScreen
//             ? "1fr"
//             : "220px 1fr 300px",
//           gap: 12,
//         }}
//       >
//         {!isFullScreen && (
//           <DFDevicePanel
//             activeDFs={activeDFs}
//             onToggleDF={toggleDF}
//           />
//         )}

//         <div
//           style={{
//             background: CARD,
//             border: `1px solid ${BORDER}`,
//             borderRadius: 10,
//             overflow: "hidden",
//           }}
//         >
//           {showHint && (
//   <div
//     style={{
//       position: "absolute",
//       top: 20,
//       left: "50%",
//       transform: "translateX(-50%)",
//       background: "rgba(0,0,0,0.75)",
//       color: "#fff",
//       padding: "8px 14px",
//       borderRadius: 6,
//       fontSize: 13,
//       zIndex: 10000,
//       pointerEvents: "none",
//     }}
//   >
//     Press Esc to exit full screen
//   </div>
// )}

//           {showRemote ? (
//             <RemotePanel
//               activeDFs={activeDFs}
//               onClose={closeDF}
//               isFullScreen={isFullScreen}
//               setIsFullScreen={setIsFullScreen}
//             />
//           ) : (
//             <MapView />
//           )}
//         </div>

//         {!isFullScreen && (
//           <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
//             <SpectrumChart />
//             <WaterfallChart />
//           </div>
//         )}
//       </div>

//       {!isFullScreen && <FrequencyTable />}
//     </div>
//   );
// }

// export default function DFIntelligencePage() {
//   return (
//     <DFProvider>
//       <Dashboard />
//     </DFProvider>
//   );
// }



import React, { useState, useEffect } from "react";
import { DFProvider, useDFContext } from "./context/DFContext";
// import DFDevicePanel, { DF_REMOTES } from "./components/DFDevicePanel";
import DFDevicePanel from "./components/DFDevicePanel";
import MapView from "./components/MapView";
import SpectrumChart from "./components/SpectrumChart";
import WaterfallChart from "./components/WaterfallChart";
import FrequencyTable from "./components/FrequencyTable";
import { useTheme } from "../../context/ThemeContext";
 
function iframeGridStyle(count: number): React.CSSProperties {
  if (count === 1)
    return {
      display: "grid",
      gridTemplateColumns: "1fr",
      gridTemplateRows: "1fr",
      gap: 4,
      height: "100%",
    };
 
  if (count === 2)
    return {
      display: "grid",
      gridTemplateColumns: "1fr 1fr",
      gridTemplateRows: "1fr",
      gap: 4,
      height: "100%",
    };
 
  return {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gridTemplateRows: "1fr 1fr",
    gap: 4,
    height: "100%",
  };
}
 
//Df Remote Device
const DF_REMOTES = [
  {
    id: "df1",
    label: "DF1",
    location: "Bangalore",
    clientId: "MQBjAHBvc3RncmVzcWw=",
  },
  {
    id: "df2",
    label: "DF2",
    location: "Delhi",
    clientId: "MQBjAHBvc3RncmVzcWw=",
  },
  {
    id: "df3",
    label: "DF3",
    location: "Border",
    clientId: "MQBjAHBvc3RncmVzcWw=",
  },
];
 
 
function RemotePanel({
  activeDFs,
  onClose,
  isFullScreen,
  setIsFullScreen,
}: {
  activeDFs: string[];
  onClose: (id: string) => void;
  isFullScreen: boolean;
  setIsFullScreen: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const { theme } = useTheme();
  const colors = theme.colors;
 
  const BG = colors.background;
  const CARD = colors.surface;
  const BORDER = colors.border;
  const CYAN = colors.primary;
 
  // const systems = DF_REMOTES.filter((s) => activeDFs.includes(s.id));
 
  const systems = DF_REMOTES.filter((s: any) =>
  activeDFs.includes(s.id)
);
 
  return (
    <div
      style={{
        position: isFullScreen ? "fixed" : "relative",
        top: isFullScreen ? 0 : undefined,
        left: isFullScreen ? 0 : undefined,
        width: "100%",
        height: isFullScreen ? "100vh" : "100%",
        minHeight: 0,
        zIndex: isFullScreen ? 9999 : "auto",
        background: BG,
        borderRadius: isFullScreen ? 0 : 10,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* HEADER */}
      <div
        style={{
          padding: "8px 14px",
          borderBottom: `1px solid ${BORDER}`,
          background: "rgba(0,229,255,0.04)",
          display: "flex",
          alignItems: "center",
          gap: 8,
        }}
      >
        <span style={{ fontSize: 11, fontWeight: 600, color: CYAN }}>
          DF REMOTE VIEW
        </span>
 
        <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
          {systems.map((sys) => (
            <button
              key={sys.id}
              onClick={() => onClose(sys.id)}
              style={{
                padding: "2px 9px",
                borderRadius: 4,
                border: `1px solid ${BORDER}`,
                background: CARD,
                color: CYAN,
                fontSize: 10,
                cursor: "pointer",
              }}
            >
              {sys.label} ×
            </button>
          ))}
 
          <button
            onClick={() => setIsFullScreen((p) => !p)}
            style={{
              padding: "3px 10px",
              borderRadius: 6,
              border: `1px solid ${BORDER}`,
              background: CARD,
              color: CYAN,
              fontSize: 10,
              cursor: "pointer",
            }}
          >
            {isFullScreen ? "Exit" : "Fullscreen"}
          </button>
        </div>
      </div>
 
      {/* GRID */}
      <div
        style={{
          flex: 1,
          padding: 6,
          ...iframeGridStyle(systems.length),
        }}
      >
        {systems.map((sys) => (
          <div
            key={sys.id}
            style={{
              border: `1px solid ${BORDER}`,
              borderRadius: 6,
              overflow: "hidden",
            }}
          >
            <iframe
              src={`http://localhost:8080/guacamole/#/client/${sys.clientId}`}
              style={{ width: "100%", height: "100%", border: "none" }}
              title={sys.label}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
 
function Dashboard() {
  const { filteredRecords, systemIds, selectedSystems, wsStatus } =
    useDFContext();
 
  const { theme, mode } = useTheme();
  const colors = theme.colors;
 
  const BG = colors.background;
  const CARD = colors.surface;
  const BORDER = colors.border;
  const CYAN = colors.primary;
  const MUTED = colors.textMuted;
 
  const [activeDFs, setActiveDFs] = useState<string[]>([]);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [showHint, setShowHint] = useState(false);
 
  useEffect(() => {
    if (isFullScreen) {
      setShowHint(true);
      const t = setTimeout(() => setShowHint(false), 2500);
      return () => clearTimeout(t);
    }
  }, [isFullScreen]);
 
useEffect(() => {
  const handleEsc = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      setIsFullScreen(false);
      setActiveDFs([]); //
    }
  };
 
  window.addEventListener("keydown", handleEsc, true); //
 
  return () => {
    window.removeEventListener("keydown", handleEsc, true);
  };
}, []);
 
 
  useEffect(() => {
  const handleClick = () => {
    window.focus();
  };
 
  document.addEventListener("click", handleClick);
  return () => document.removeEventListener("click", handleClick);
}, []);
 
useEffect(() => {
  if (activeDFs.length === 0) {
    setIsFullScreen(false);
  }
}, [activeDFs]);



 
//  const toggleDF = (id: string) =>
//   setActiveDFs((prev) => {
//     const isAdding = !prev.includes(id);
 
//     if (isAdding) {
//       setIsFullScreen(true); // AUTO fullscreen
//       return [...prev, id];
//     } else {
//       const updated = prev.filter((x) => x !== id);
//       if (updated.length === 0) setIsFullScreen(false);
//       return updated;
//     }
//   });
 
  
   const toggleDF = (id: string) =>
    setActiveDFs((p) =>
      p.includes(id) ? p.filter((x) => x !== id) : [...p, id]
    );


const closeDF = (id: string) =>
    setActiveDFs((p) => p.filter((x) => x !== id));
 
  const activeIds =
    selectedSystems.length > 0 ? selectedSystems : systemIds;
 
  const wsColor =
    wsStatus === "live"
      ? "#4ade80"
      : wsStatus === "connecting"
      ? "#fbbf24"
      : "#f87171";
 
  const showRemote = activeDFs.length > 0;
 
  return (
  <div
    style={
      isFullScreen
        ? {
            position: "fixed",
            inset: 0,
            background: BG,
            zIndex: 9999,
          }
        : {
            background: BG,
            display: "flex",
            flexDirection: "column",
            height: "100%",
            padding: 14,
            gap: 12,
          }
    }
  >
    {/* ================= FULLSCREEN MODE ================= */}
    {isFullScreen ? (
      <>
        {/* ESC HINT */}
        {showHint && (
          <div
            style={{
              position: "fixed",
              top: 20,
              left: "50%",
              transform: "translateX(-50%)",
              background: "rgba(0,0,0,0.75)",
              color: "#fff",
              padding: "8px 14px",
              borderRadius: 6,
              fontSize: 13,
              zIndex: 10000,
            }}
          >
            Press Esc to exit full screen
          </div>
        )}
 
        {/* FULLSCREEN REMOTE ONLY */}
        <RemotePanel
          activeDFs={activeDFs}
          onClose={closeDF}
          isFullScreen={true}
          setIsFullScreen={setIsFullScreen}
        />
      </>
    ) : (
      <>
        {/* ================= HEADER ================= */}
        {/* <div
          style={{
            display: "flex",
            alignItems: "center",
            padding: 12,
            background: CARD,
            border: `1px solid ${BORDER}`,
            borderRadius: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div
              style={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                background: wsColor,
                boxShadow: `0 0 8px ${wsColor}`,
              }}
            />
            <span
              style={{
                fontSize: 13,
                fontWeight: 700,
                color: CYAN,
                letterSpacing: "1px",
              }}
            >
              DF INTELLIGENCE
            </span>
            <span style={{ fontSize: 11, color: MUTED }}>
              DIRECTION FINDER COMMAND CENTER
            </span>
          </div>
 
          <div
            style={{
              display: "flex",
              gap: 20,
              marginLeft: "auto",
              flexWrap: "wrap",
            }}
          >
            {[
              { label: "SYSTEMS", value: systemIds.length, color: CYAN },
              { label: "SELECTED", value: activeIds.length, color: "#4ade80" },
              {
                label: "RECORDS",
                value: filteredRecords.length,
                color: "#fbbf24",
              },
            ].map((item) => (
              <div key={item.label} style={{ textAlign: "center" }}>
                <div
                  style={{
                    fontSize: 20,
                    fontWeight: 700,
                    color: item.color,
                  }}
                >
                  {item.value}
                </div>
                <div style={{ fontSize: 10, color: MUTED }}>
                  {item.label}
                </div>
              </div>
            ))}
          </div>
 
          <div
            style={{
              padding: "5px 14px",
              borderRadius: 20,
              background: `${wsColor}15`,
              border: `1px solid ${wsColor}40`,
              fontSize: 11,
              color: wsColor,
            }}
          >
            WS: {wsStatus.toUpperCase()}
          </div>
        </div> */}
 
        {/* ================= MAIN GRID ================= */}
        <div
          style={{
            flex: 1,
            display: "grid",
            gridTemplateColumns: "220px 1fr 300px",
            gap: 12,
          }}
        >
          {/* LEFT PANEL */}
          <DFDevicePanel
            activeDFs={activeDFs}
            onToggleDF={toggleDF}
          />
 
          {/* CENTER */}
          <div
            style={{
              background: CARD,
              border: `1px solid ${BORDER}`,
              borderRadius: 10,
              overflow: "hidden",
            }}
          >
            {showRemote ? (
              <RemotePanel
                activeDFs={activeDFs}
                onClose={closeDF}
                isFullScreen={false}
                setIsFullScreen={setIsFullScreen}
              />
            ) : (
              <MapView />
            )}
          </div>
          

 
          {/* RIGHT PANEL */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <SpectrumChart />
            <WaterfallChart />
          </div>
        </div>
 
        {/* BOTTOM */}
        <FrequencyTable />
      </>
    )}
  </div>
);
}
 
export default function DFIntelligencePage() {
  return (
    <DFProvider>
      <Dashboard />
    </DFProvider>
  );
}
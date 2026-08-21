// import React, { useMemo, useState } from "react";

// import {
//   Search,
//   Filter,
//   ChevronLeft,
//   ChevronRight,
//   MapPin,
//   CheckCircle2,
//   RotateCcw,
//   CheckCheck,
//   X,
//   Activity,
// } from "lucide-react";

// import { useTheme } from "../context/ThemeContext";
// import { useDFContextSafe } from "../features/df-intelligence/context/DFContext";

// import type { AssetRecord } from "../api/assets";
// interface Props {
//   isDfIntelligence?: boolean;
//   assets: AssetRecord[];

//   isDark: boolean;

//   searchText: string;
//   setSearchText: React.Dispatch<React.SetStateAction<string>>;

//   selectedTypes: string[];
//   setSelectedTypes: React.Dispatch<
//     React.SetStateAction<string[]>
//   >;

//   selectedStatuses: string[];
//   setSelectedStatuses: React.Dispatch<
//     React.SetStateAction<string[]>
//   >;

//   onlyLocatedAssets: boolean;
//   setOnlyLocatedAssets: React.Dispatch<
//     React.SetStateAction<boolean>
//   >;

//   filteredCount: number;

//   latitude: string;
// setLatitude: React.Dispatch<React.SetStateAction<string>>;

// longitude: string;
// setLongitude: React.Dispatch<React.SetStateAction<string>>;

// radius: string;
// setRadius: React.Dispatch<React.SetStateAction<string>>;






  
// }

// const PremiumNumberInput = ({ value, min, max, onChange, unit, colors }: any) => {
//   const [localVal, setLocalVal] = React.useState(value.toString());
//   const [isFocused, setIsFocused] = React.useState(false);

//   React.useEffect(() => {
//     if (!isFocused) setLocalVal(value.toString());
//   }, [value, isFocused]);

//   const handleBlur = () => {
//     setIsFocused(false);
//     let num = Number(localVal);
//     if (isNaN(num)) num = min;
//     num = Math.max(min, Math.min(max, num));
//     setLocalVal(num.toString());
//     onChange(num);
//   };

//   const handleChange = (e: any) => {
//     setLocalVal(e.target.value);
//     const num = Number(e.target.value);
//     if (!isNaN(num) && e.target.value.trim() !== "" && e.target.value !== "-") {
//        if (num >= min && num <= max) onChange(num);
//     }
//   };

//   return (
//     <div style={{ position: "relative", width: 100 }}>
//       <input
//         type="text"
//         value={localVal}
//         onFocus={() => setIsFocused(true)}
//         onBlur={handleBlur}
//         onChange={handleChange}
//         style={{
//           width: "100%", background: colors.card, border: `1px solid ${isFocused ? "#0ea5e9" : colors.border}`,
//           boxShadow: isFocused ? "0 0 0 1px rgba(14,165,233,0.3)" : "none",
//           padding: "6px 40px 6px 10px", borderRadius: 8, fontWeight: 600, textAlign: "left",
//           color: colors.text, outline: "none", transition: "all 0.2s", fontSize: 13,
//         }}
//       />
//       <span style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", color: colors.subtext, fontSize: 13, fontWeight: 600, pointerEvents: "none" }}>
//         {unit}
//       </span>
//     </div>
//   );
// };

// export default function AssetMapFilterSidebar({
//   isDfIntelligence,
//   assets,
//   isDark,

//   searchText,
//   setSearchText,

//   selectedTypes,
//   setSelectedTypes,

//   selectedStatuses,
//   setSelectedStatuses,

//   onlyLocatedAssets,
//   setOnlyLocatedAssets,

//   latitude,
//   setLatitude,

//   longitude,
//   setLongitude,

//   radius,
//   setRadius,

//   filteredCount,

// }: Props) {
//     const [collapsed, setCollapsed] = useState(false);

//     const { theme } = useTheme();
//   const { frequencyFilter, setFrequencyFilter } = useDFContextSafe();

//    const colors = {
//   background: theme.colors.surface,
//   card: theme.colors.surfaceAlt,
//   border: theme.colors.border,

//   text: theme.colors.textPrimary,
//   subtext: theme.colors.textSecondary,

//   primary: theme.colors.primary,
//   success: theme.colors.success,
//   danger: theme.colors.danger,

//   input: theme.colors.surfaceAlt,
// };



// const assetTypes = useMemo(() => {
//   return [
//     ...new Set(
//       assets
//         .map((a) => a.type)
//         .filter(
//           (type): type is string => Boolean(type)
//         )
//     ),
//   ].sort();
// }, [assets]);
// const assetStatuses = useMemo(() => {
//   return [
//     ...new Set(
//       assets
//         .map((a) => a.status)
//         .filter(
//           (status): status is string => Boolean(status)
//         )
//     ),
//   ].sort();
// }, [assets]);


// // const [selectedTypes, setSelectedTypes] = useState<string[]>([]);





// const resetFilters = () => {
//  setSearchText("");
//   setSelectedTypes([]);
//   setSelectedStatuses([]);
//   setOnlyLocatedAssets(false);

//   setLatitude("");
//   setLongitude("");
//   setRadius("");
// };


// const getDistanceKm = (
//   lat1: number,
//   lon1: number,
//   lat2: number,
//   lon2: number
// ) => {
//   const R = 6371;

//   const dLat = ((lat2 - lat1) * Math.PI) / 180;
//   const dLon = ((lon2 - lon1) * Math.PI) / 180;

//   const a =
//     Math.sin(dLat / 2) ** 2 +
//     Math.cos((lat1 * Math.PI) / 180) *
//       Math.cos((lat2 * Math.PI) / 180) *
//       Math.sin(dLon / 2) ** 2;

//   return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
// };







// return (
// <>
//     {collapsed && (
//       <button
//         onClick={() => setCollapsed(false)}
//         style={{
//           position: "absolute",
//           left: 0,
//           top: 0,
//           width: 48,
//           height: 49,
//           borderRadius: 14,
//           border: `1px solid ${colors.border}`,
//         background: isDark
// ? "linear-gradient(180deg,#07111f,#020617)"
// : "#ffffff",
//           color: colors.primary,
//           cursor: "pointer",
//           zIndex: 1500,
//           display: "flex",
//           alignItems: "center",
//           justifyContent: "center",
//         }}
//       >
//         <ChevronRight size={22} />
//       </button>
//     )}

//     <div
//       style={{
//         position: "absolute",
//         left: collapsed ? (isDfIntelligence ? -300 : -340) : 18,
//         top: isDfIntelligence ? 16 : 16,
//         width: isDfIntelligence ? 280 : 320,
//         height: "auto",
//         maxHeight: "calc(100% - 32px)",
//         zIndex: 1400,
//         transition: "left .35s ease",
//         display: "flex",
//         flexDirection: "column",
//         borderRadius: 20,
//         overflow: "hidden",
//       background: theme.colors.surface,

// backdropFilter: "blur(25px)",
// WebkitBackdropFilter: "blur(25px)",

// border: `1px solid ${theme.colors.border}`,

// boxShadow:
//   theme.mode === "dark"
//     ? "0 12px 40px rgba(0,0,0,.35)"
//     : "0 10px 25px rgba(0,0,0,.08)",

// transition: "all .3s ease",

//       }}
//     >
//       {/* Header */}
//       <div
//         style={{
//           padding: "18px 20px",
//           display: "flex",
//           alignItems: "center",
//           justifyContent: "space-between",
//           borderBottom: `1px solid ${colors.border}`,
//         }}
//       >
//         <div>
//           <div
//             style={{
//               color: colors.text,
//               fontWeight: 700,
//               fontSize: 18,
//             }}
//           >
//             Asset Filters
//           </div>

//           <div
//             style={{
//               color: colors.subtext,
//               fontSize: 13,
//               marginTop: 4,
//             }}
//           >
//             {isDfIntelligence ? "DF Management" : "Asset Management"}
//           </div>
//         </div>

//         <button
//           onClick={() => setCollapsed(true)}
//           style={{
//             width: 38,
//             height: 38,
//             borderRadius: 10,
//       background: theme.colors.surfaceAlt,

// color: theme.colors.textPrimary,

// border: `1px solid ${theme.colors.primary}`,

// boxShadow: `0 0 0 3px ${theme.colors.primary}22`,
//             cursor: "pointer",
//             display: "flex",
//             alignItems: "center",
//             justifyContent: "center",
//           }}
//         >
//           <ChevronLeft size={20} />
//         </button>
//       </div>

//       {/* Counter */}
//       <div
//         style={{
//           padding: "16px 20px",
//           display: "flex",
//           justifyContent: "space-between",
//           alignItems: "center",
//           borderBottom: `1px solid ${colors.border}`,
//         }}
//       >
//         <div>
//           <div
//             style={{
//               color: colors.subtext,
//               fontSize: 13,
//             }}
//           >
//             Matching Assets
//           </div>

//           <div
//             style={{
//               color: colors.text,
//               fontWeight: 700,
//               fontSize: 28,
//             }}
//           >
//             {filteredCount}
//           </div>
//         </div>

//         <div
//           style={{
//             width: 54,
//             height: 54,
//             borderRadius: 14,
//             background: "rgba(14,165,233,.15)",
//             display: "flex",
//             alignItems: "center",
//             justifyContent: "center",
//           }}
//         >
//           <Filter
//             size={26}
//             color="#0ea5e9"
//           />
//         </div>
//       </div>

//       {/* Scroll Body */}
//       <div
//         style={{
//           flex: 1,
//           overflowY: "auto",
//           padding: isDfIntelligence ? "18px 14px 18px 18px" : 18,
//           display: "flex",
//           flexDirection: "column",
//           gap: 20,
//           minHeight: 0,
//         }}
//       >
        
//         {/* === DF Intelligence Order === */}
//         {isDfIntelligence && (
//           <>
            
//             <style>{`
//               .custom-range-slider::-webkit-slider-thumb {
//                 -webkit-appearance: none; pointer-events: auto; width: 18px; height: 18px;
//                 border-radius: 50%; background: #0ea5e9; border: 2px solid #fff; cursor: pointer;
//                 box-shadow: 0 2px 10px rgba(14, 165, 233, 0.5); transition: transform 0.1s, box-shadow 0.1s;
//               }
//               .custom-range-slider::-webkit-slider-thumb:hover { transform: scale(1.15); box-shadow: 0 4px 14px rgba(14, 165, 233, 0.8); }
//               .custom-range-slider::-moz-range-thumb {
//                 pointer-events: auto; width: 18px; height: 18px; border-radius: 50%; background: #0ea5e9;
//                 border: 2px solid #fff; cursor: pointer; box-shadow: 0 2px 10px rgba(14, 165, 233, 0.5);
//                 transition: transform 0.1s, box-shadow 0.1s;
//               }
//               .custom-range-slider::-moz-range-thumb:hover { transform: scale(1.15); box-shadow: 0 4px 14px rgba(14, 165, 233, 0.8); }
//             `}</style>

//             <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
//               <div style={{ display: "flex", alignItems: "center", gap: 8, color: colors.text, fontWeight: 700, fontSize: 15 }}>
//                 <Activity size={18} color="#0ea5e9" />
//                 Frequency Range
//               </div>

//               <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", color: colors.text, fontSize: 13 }}>
//                 <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
//                   <span style={{ color: colors.subtext, fontSize: 13, fontWeight: 600 }}>FROM</span>
//                   <PremiumNumberInput 
//                     value={frequencyFilter[0]} min={10} max={frequencyFilter[1]}
//                     onChange={(val) => setFrequencyFilter(prev => [val, prev[1]])}
//                     unit="MHz" colors={colors} 
//                   />
//                 </div>
//                 <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-end" }}>
//                   <span style={{ color: colors.subtext, fontSize: 13, fontWeight: 600 }}>TO</span>
//                   <PremiumNumberInput 
//                     value={frequencyFilter[1]} min={frequencyFilter[0]} max={60000}
//                     onChange={(val) => setFrequencyFilter(prev => [prev[0], val])}
//                     unit="MHz" colors={colors} 
//                   />
//                 </div>
//               </div>

//               <div style={{ position: "relative", height: 24, display: "flex", alignItems: "center", marginTop: 4 }}>
//                 <div style={{ position: "absolute", width: "100%", height: 6, background: "rgba(148, 163, 184, 0.2)", borderRadius: 3 }} />
//                 <div style={{ position: "absolute", height: 6, background: "#0ea5e9", borderRadius: 3, 
//                    left: `${((frequencyFilter[0] - 10) / (60000 - 10)) * 100}%`, 
//                    width: `${((frequencyFilter[1] - frequencyFilter[0]) / (60000 - 10)) * 100}%` 
//                 }} />
//                 <input type="range" min={10} max={60000} step={1} value={frequencyFilter[0]}
//                   onChange={(e) => setFrequencyFilter(prev => [Math.min(Number(e.target.value), prev[1]), prev[1]])}
//                   style={{ position: "absolute", width: "100%", WebkitAppearance: "none", background: "transparent", pointerEvents: "none", outline: "none", margin: 0, height: "100%", zIndex: 3 }}
//                   className="custom-range-slider"
//                 />
//                 <input type="range" min={10} max={60000} step={1} value={frequencyFilter[1]}
//                   onChange={(e) => setFrequencyFilter(prev => [prev[0], Math.max(Number(e.target.value), prev[0])])}
//                   style={{ position: "absolute", width: "100%", WebkitAppearance: "none", background: "transparent", pointerEvents: "none", outline: "none", margin: 0, height: "100%", zIndex: 4 }}
//                   className="custom-range-slider"
//                 />
//               </div>
//             </div>

//             <div style={{ height: 1, background: colors.border, marginTop: 4, marginBottom: 4 }} />

//             {/* Asset Status */}

//         <div
//           style={{
//             display: "flex",
//             flexDirection: "column",
//             gap: 16,
//           }}
//         >
//           {/* Header */}
//           <div
//             style={{
//               display: "flex",
//               justifyContent: "space-between",
//               alignItems: "center",
//             }}
//           >
//             <div
//               style={{
//                 display: "flex",
//                 alignItems: "center",
//                 gap: 8,
//                 color: colors.text,
//                 fontWeight: 700,
//                 fontSize: 15,
//               }}
//             >
//               <CheckCircle2
//                 size={18}
//                 color="#0ea5e9"
//               />
//               Asset Status
//             </div>

//             <span
//               style={{
//                 color: colors.subtext,
//                 fontSize: 13,
//               }}
//             >
//               {selectedStatuses.length}/{assetStatuses.length}
//             </span>
//           </div>

//           {/* Status List */}

//           <div
//             style={{
//               display: "flex",
//               flexDirection: "column",
//               gap: 10,
//             }}
//           >
//             {assetStatuses.map((status) => {
//               const checked =
//                 selectedStatuses.includes(status);

//               const total = assets.filter(
//                 (a) => a.status === status
//               ).length;

//               return (
//                 <label
//                   key={status}
//                   style={{
//                     display: "flex",
//                     justifyContent: "space-between",
//                     alignItems: "center",
//                     padding: "12px 14px",
//                     borderRadius: 12,
//                     cursor: "pointer",
//                     transition: ".25s",
//                     background: checked
//                       ? "rgba(14,165,233,.12)"
//                       : colors.card,
//                     border: checked
//                       ? "1px solid #0ea5e9"
//                       : `1px solid ${colors.border}`,
//                   }}
//                 >
//                   <div
//                     style={{
//                       display: "flex",
//                       alignItems: "center",
//                       gap: 12,
//                     }}
//                   >
//                     <input
//                       type="checkbox"
//                       checked={checked}
//                       onChange={(e) => {
//                         if (e.target.checked) {
//                           setSelectedStatuses((prev) => [
//                             ...prev,
//                             status,
//                           ]);
//                         } else {
//                           setSelectedStatuses((prev) =>
//                             prev.filter(
//                               (s) => s !== status
//                             )
//                           );
//                         }
//                       }}
//                       style={{
//                         width: 18,
//                         height: 18,
//                         accentColor: "#0ea5e9",
//                       }}
//                     />

//                     <span
//                       style={{
//                         color: colors.text,
//                         fontWeight: checked
//                           ? 700
//                           : 500,
//                         fontSize: 14,
//                       }}
//                     >
//                       {status}
//                     </span>
//                   </div>

//                   <div
//                     style={{
//                       minWidth: 34,
//                       height: 24,
//                       borderRadius: 999,
//                       display: "flex",
//                       justifyContent: "center",
//                       alignItems: "center",
//                       background: checked
//                         ? "#0ea5e9"
//                         : "rgba(255,255,255,.08)",
//                       color: "#fff",
//                       fontWeight: 700,
//                       fontSize: 13,
//                     }}
//                   >
//                     {total}
//                   </div>
//                 </label>
//               );
//             })}
//           </div>

//           {/* Buttons */}

//           <div
//   style={{
//     display: "flex",
//     justifyContent: "space-between",
//     alignItems: "center",
//     marginTop: 4,
//   }}
// >
//   <button
//     onClick={() =>
//       setSelectedStatuses(assetStatuses)
//     }
//     disabled={
//       selectedStatuses.length === assetStatuses.length
//     }
//     style={{
//       display: "flex",
//       alignItems: "center",
//       gap: 6,
//       padding: "7px 14px",
//       borderRadius: 999,
//       border: `1px solid ${
//         selectedStatuses.length === assetStatuses.length
//           ? colors.border
//           : colors.primary
//       }`,
//       background:
//         selectedStatuses.length === assetStatuses.length
//           ? colors.card
//           : `${colors.primary}15`,
//       color:
//         selectedStatuses.length === assetStatuses.length
//           ? colors.subtext
//           : colors.primary,
//       fontWeight: 600,
//       cursor:
//         selectedStatuses.length === assetStatuses.length
//           ? "default"
//           : "pointer",
//       transition: ".25s",
//     }}
//   >
//     <CheckCheck size={16} />
//     All
//   </button>

//   <button
//     onClick={() =>
//       setSelectedStatuses([])
//     }
//     disabled={selectedStatuses.length === 0}
//     style={{
//       display: "flex",
//       alignItems: "center",
//       gap: 6,
//       padding: "7px 14px",
//       borderRadius: 999,
//       border: `1px solid ${
//         selectedStatuses.length === 0
//           ? colors.border
//           : "#ef4444"
//       }`,
//       background:
//         selectedStatuses.length === 0
//           ? colors.card
//           : "rgba(239,68,68,.12)",
//       color:
//         selectedStatuses.length === 0
//           ? colors.subtext
//           : "#ef4444",
//       fontWeight: 600,
//       cursor:
//         selectedStatuses.length === 0
//           ? "default"
//           : "pointer",
//       transition: ".25s",
//     }}
//   >
//     <X size={16} />
//     None
//   </button>
// </div>
//         </div>

//         <div
//           style={{
//             height: 1,
//             background: colors.border,
//           }}
//         />     

      
//             {/* Location Search */}

// <div
//   style={{
//     display: "flex",
//     flexDirection: "column",
//     gap: 16,
//   }}
// >
//   <div
//     style={{
//       display: "flex",
//       alignItems: "center",
//       gap: 8,
//       color: colors.text,
//       fontWeight: 700,
//       fontSize: 15,
//     }}
//   >
//     <MapPin size={18} color="#0ea5e9" />
//     Location Search
//   </div>

//   <input
//     type="number"
//     placeholder="Latitude"
//     value={latitude}
//     onChange={(e) => setLatitude(e.target.value)}
//     style={{
//       width: "100%",
//       height: 42,
//       borderRadius: 10,
//       border: `1px solid ${colors.border}`,
//       background: colors.card,
//       color: colors.text,
//       padding: "0 12px",
//       outline: "none",
//     }}
//   />

//   <input
//     type="number"
//     placeholder="Longitude"
//     value={longitude}
//     onChange={(e) => setLongitude(e.target.value)}
//     style={{
//       width: "100%",
//       height: 42,
//       borderRadius: 10,
//       border: `1px solid ${colors.border}`,
//       background: colors.card,
//       color: colors.text,
//       padding: "0 12px",
//       outline: "none",
//     }}
//   />

//   <input
//     type="number"
//     placeholder="Radius (km)"
//     value={radius}
//     onChange={(e) => setRadius(e.target.value)}
//     style={{
//       width: "100%",
//       height: 42,
//       borderRadius: 10,
//       border: `1px solid ${colors.border}`,
//       background: colors.card,
//       color: colors.text,
//       padding: "0 12px",
//       outline: "none",
//     }}
//   />

//   <label
//     style={{
//       display: "flex",
//       alignItems: "center",
//       gap: 12,
//       padding: "12px",
//       borderRadius: 10,
//       background: colors.card,
//       border: `1px solid ${colors.border}`,
//     }}
//   >
//     <input
//       type="checkbox"
//       checked={onlyLocatedAssets}
//       onChange={(e) =>
//         setOnlyLocatedAssets(e.target.checked)
//       }
//     />
//     <span style={{ color: colors.text }}>
//       Only assets with coordinates
//     </span>
//   </label>
// </div>

        
//             {/* Search */}
//         <div
//           style={{
//             display: "flex",
//             flexDirection: "column",
//             gap: 10,
//           }}
//         >
//           <div
//             style={{
//               display: "flex",
//               alignItems: "center",
//               gap: 8,
//               color: colors.text,
//               fontWeight: 700,
//               fontSize: 15,
//             }}
//           >
//             <Search
//               size={18}
//               color="#0ea5e9"
//             />
//             Search Assets
//           </div>

//           <div
//             style={{
//               position: "relative",
//             }}
//           >
//             <Search
//               size={18}
//               color={colors.subtext}
//               style={{
//                 position: "absolute",
//                 left: 12,
//                 top: "50%",
//                 transform: "translateY(-50%)",
//               }}
//             />

//             <input
//               type="text"
//               placeholder="Search asset name..."
//               value={searchText}
//               onChange={(e) =>
//                 setSearchText(e.target.value)
//               }
//               style={{
//                 width: "100%",
//                 height: 44,
//                 paddingLeft: 40,
//                 paddingRight: searchText ? 40 : 14,
//                 borderRadius: 12,
//                 border: `1px solid ${colors.border}`,
//                 background: colors.card,
//                 color: colors.text,
//                 outline: "none",
//               }}
//             />

//             {searchText && (
//               <button
//                 onClick={() => setSearchText("")}
//                 style={{
//                   position: "absolute",
//                   right: 10,
//                   top: "50%",
//                   transform: "translateY(-50%)",
//                   width: 22,
//                   height: 22,
//                   border: "none",
//                   borderRadius: "50%",
//                   cursor: "pointer",
//                   background: "#ef4444",
//                   color: "#fff",
//                 }}
//               >
//                 ×
//               </button>
//             )}
//           </div>

//           <div
//             style={{
//               color: colors.subtext,
//               fontSize: 13,
//             }}
//           >
//             Search by asset name, type or status.
//           </div>
//         </div>

//         <div
//           style={{
//             height: 1,
//             background: colors.border,
//           }}
//         />

        
        
//           </>
//         )}

//         {/* === Main Tactical Map Order === */}
//         {!isDfIntelligence && (
//           <>
//             {/* Search */}
//         <div
//           style={{
//             display: "flex",
//             flexDirection: "column",
//             gap: 10,
//           }}
//         >
//           <div
//             style={{
//               display: "flex",
//               alignItems: "center",
//               gap: 8,
//               color: colors.text,
//               fontWeight: 700,
//               fontSize: 15,
//             }}
//           >
//             <Search
//               size={18}
//               color="#0ea5e9"
//             />
//             Search Assets
//           </div>

//           <div
//             style={{
//               position: "relative",
//             }}
//           >
//             <Search
//               size={18}
//               color={colors.subtext}
//               style={{
//                 position: "absolute",
//                 left: 12,
//                 top: "50%",
//                 transform: "translateY(-50%)",
//               }}
//             />

//             <input
//               type="text"
//               placeholder="Search asset name..."
//               value={searchText}
//               onChange={(e) =>
//                 setSearchText(e.target.value)
//               }
//               style={{
//                 width: "100%",
//                 height: 44,
//                 paddingLeft: 40,
//                 paddingRight: searchText ? 40 : 14,
//                 borderRadius: 12,
//                 border: `1px solid ${colors.border}`,
//                 background: colors.card,
//                 color: colors.text,
//                 outline: "none",
//               }}
//             />

//             {searchText && (
//               <button
//                 onClick={() => setSearchText("")}
//                 style={{
//                   position: "absolute",
//                   right: 10,
//                   top: "50%",
//                   transform: "translateY(-50%)",
//                   width: 22,
//                   height: 22,
//                   border: "none",
//                   borderRadius: "50%",
//                   cursor: "pointer",
//                   background: "#ef4444",
//                   color: "#fff",
//                 }}
//               >
//                 ×
//               </button>
//             )}
//           </div>

//           <div
//             style={{
//               color: colors.subtext,
//               fontSize: 13,
//             }}
//           >
//             Search by asset name, type or status.
//           </div>
//         </div>

//         <div
//           style={{
//             height: 1,
//             background: colors.border,
//           }}
//         />

        
        
//             {/* Asset Types */}

//         <div
//           style={{
//             display: "flex",
//             flexDirection: "column",
//             gap: 16,
//           }}
//         >
//           <div
//             style={{
//               display: "flex",
//               alignItems: "center",
//               justifyContent: "space-between",
//             }}
//           >
//             <div
//               style={{
//                 display: "flex",
//                 alignItems: "center",
//                 gap: 8,
//                 color: colors.text,
//                 fontWeight: 700,
//                 fontSize: 15,
//               }}
//             >
//               <Filter
//                 size={18}
//                 color="#0ea5e9"
//               />
//               Asset Types
//             </div>

//             <span
//               style={{
//                 color: colors.subtext,
//                 fontSize: 13,
//               }}
//             >
//               {selectedTypes.length}/{assetTypes.length}
//             </span>
//           </div>

//           <div
//             style={{
//               display: "flex",
//               flexDirection: "column",
//               gap: 10,
//             }}
//           >
//             {assetTypes.map((type) => {
//               const checked =
//                 selectedTypes.includes(type);

//               const total = assets.filter(
//                 (a) => a.type === type
//               ).length;

//               return (
//                 <label
//                   key={type}
//                   style={{
//                     display: "flex",
//                     justifyContent: "space-between",
//                     alignItems: "center",
//                     padding: "12px 14px",
//                     borderRadius: 12,
//                     cursor: "pointer",
//                     transition: ".25s",
//                     border: checked
//                       ? "1px solid #0ea5e9"
//                       : `1px solid ${colors.border}`,
//                   background:checked
// ? "rgba(14,165,233,.18)"
// : colors.card,
//                   }}
//                 >
//                   <div
//                     style={{
//                       display: "flex",
//                       alignItems: "center",
//                       gap: 12,
//                     }}
//                   >
//                     <input
//                       type="checkbox"
//                       checked={checked}
//                       onChange={(e) => {
//                         if (e.target.checked) {
//                           setSelectedTypes((prev) => [
//                             ...prev,
//                             type,
//                           ]);
//                         } else {
//                           setSelectedTypes((prev) =>
//                             prev.filter(
//                               (t) => t !== type
//                             )
//                           );
//                         }
//                       }}
//                       style={{
//                         width: 18,
//                         height: 18,
//                         accentColor: "#0ea5e9",
//                       }}
//                     />

//                     <span
//                       style={{
//                         color: colors.text,
//                         fontWeight: checked
//                           ? 700
//                           : 500,
//                       }}
//                     >
//                       {type}
//                     </span>
//                   </div>

//                   <div
//                     style={{
//                       minWidth: 34,
//                       height: 24,
//                       borderRadius: 999,
//                       background: checked
//                         ? "#0ea5e9"
//                         : "rgba(255,255,255,.08)",
//                       color: "#fff",
//                       display: "flex",
//                       alignItems: "center",
//                       justifyContent: "center",
//                       fontSize: 13,
//                       fontWeight: 700,
//                     }}
//                   >
//                     {total}
//                   </div>
//                 </label>
//               );
//             })}
//           </div>

//           <div
//   style={{
//     display: "flex",
//     justifyContent: "space-between",
//     alignItems: "center",
//     marginTop: 4,
//   }}
// >
//   <button
//     onClick={() => setSelectedTypes(assetTypes)}
//     disabled={selectedTypes.length === assetTypes.length}
//     style={{
//       display: "flex",
//       alignItems: "center",
//       gap: 6,
//       padding: "7px 14px",
//       borderRadius: 999,
//       border: `1px solid ${
//         selectedTypes.length === assetTypes.length
//           ? colors.border
//           : colors.primary
//       }`,
//       background:
//         selectedTypes.length === assetTypes.length
//           ? colors.card
//           : `${colors.primary}15`,
//       color:
//         selectedTypes.length === assetTypes.length
//           ? colors.subtext
//           : colors.primary,
//       fontWeight: 600,
//       cursor:
//         selectedTypes.length === assetTypes.length
//           ? "default"
//           : "pointer",
//       transition: ".25s",
//     }}
//   >
//     <CheckCheck size={16} />
//     All
//   </button>

//   <button
//     onClick={() => setSelectedTypes([])}
//     disabled={selectedTypes.length === 0}
//     style={{
//       display: "flex",
//       alignItems: "center",
//       gap: 6,
//       padding: "7px 14px",
//       borderRadius: 999,
//       border: `1px solid ${
//         selectedTypes.length === 0
//           ? colors.border
//           : "#ef4444"
//       }`,
//       background:
//         selectedTypes.length === 0
//           ? colors.card
//           : "rgba(239,68,68,.12)",
//       color:
//         selectedTypes.length === 0
//           ? colors.subtext
//           : "#ef4444",
//       fontWeight: 600,
//       cursor:
//         selectedTypes.length === 0
//           ? "default"
//           : "pointer",
//       transition: ".25s",
//     }}
//   >
//     <X size={16} />
//     None
//   </button>
// </div>
//         </div>

//         <div
//           style={{
//             height: 1,
//             background: colors.border,
//           }}
//         />
                
//             {/* Asset Status */}

//         <div
//           style={{
//             display: "flex",
//             flexDirection: "column",
//             gap: 16,
//           }}
//         >
//           {/* Header */}
//           <div
//             style={{
//               display: "flex",
//               justifyContent: "space-between",
//               alignItems: "center",
//             }}
//           >
//             <div
//               style={{
//                 display: "flex",
//                 alignItems: "center",
//                 gap: 8,
//                 color: colors.text,
//                 fontWeight: 700,
//                 fontSize: 15,
//               }}
//             >
//               <CheckCircle2
//                 size={18}
//                 color="#0ea5e9"
//               />
//               Asset Status
//             </div>

//             <span
//               style={{
//                 color: colors.subtext,
//                 fontSize: 13,
//               }}
//             >
//               {selectedStatuses.length}/{assetStatuses.length}
//             </span>
//           </div>

//           {/* Status List */}

//           <div
//             style={{
//               display: "flex",
//               flexDirection: "column",
//               gap: 10,
//             }}
//           >
//             {assetStatuses.map((status) => {
//               const checked =
//                 selectedStatuses.includes(status);

//               const total = assets.filter(
//                 (a) => a.status === status
//               ).length;

//               return (
//                 <label
//                   key={status}
//                   style={{
//                     display: "flex",
//                     justifyContent: "space-between",
//                     alignItems: "center",
//                     padding: "12px 14px",
//                     borderRadius: 12,
//                     cursor: "pointer",
//                     transition: ".25s",
//                     background: checked
//                       ? "rgba(14,165,233,.12)"
//                       : colors.card,
//                     border: checked
//                       ? "1px solid #0ea5e9"
//                       : `1px solid ${colors.border}`,
//                   }}
//                 >
//                   <div
//                     style={{
//                       display: "flex",
//                       alignItems: "center",
//                       gap: 12,
//                     }}
//                   >
//                     <input
//                       type="checkbox"
//                       checked={checked}
//                       onChange={(e) => {
//                         if (e.target.checked) {
//                           setSelectedStatuses((prev) => [
//                             ...prev,
//                             status,
//                           ]);
//                         } else {
//                           setSelectedStatuses((prev) =>
//                             prev.filter(
//                               (s) => s !== status
//                             )
//                           );
//                         }
//                       }}
//                       style={{
//                         width: 18,
//                         height: 18,
//                         accentColor: "#0ea5e9",
//                       }}
//                     />

//                     <span
//                       style={{
//                         color: colors.text,
//                         fontWeight: checked
//                           ? 700
//                           : 500,
//                         fontSize: 14,
//                       }}
//                     >
//                       {status}
//                     </span>
//                   </div>

//                   <div
//                     style={{
//                       minWidth: 34,
//                       height: 24,
//                       borderRadius: 999,
//                       display: "flex",
//                       justifyContent: "center",
//                       alignItems: "center",
//                       background: checked
//                         ? "#0ea5e9"
//                         : "rgba(255,255,255,.08)",
//                       color: "#fff",
//                       fontWeight: 700,
//                       fontSize: 13,
//                     }}
//                   >
//                     {total}
//                   </div>
//                 </label>
//               );
//             })}
//           </div>

//           {/* Buttons */}

//           <div
//   style={{
//     display: "flex",
//     justifyContent: "space-between",
//     alignItems: "center",
//     marginTop: 4,
//   }}
// >
//   <button
//     onClick={() =>
//       setSelectedStatuses(assetStatuses)
//     }
//     disabled={
//       selectedStatuses.length === assetStatuses.length
//     }
//     style={{
//       display: "flex",
//       alignItems: "center",
//       gap: 6,
//       padding: "7px 14px",
//       borderRadius: 999,
//       border: `1px solid ${
//         selectedStatuses.length === assetStatuses.length
//           ? colors.border
//           : colors.primary
//       }`,
//       background:
//         selectedStatuses.length === assetStatuses.length
//           ? colors.card
//           : `${colors.primary}15`,
//       color:
//         selectedStatuses.length === assetStatuses.length
//           ? colors.subtext
//           : colors.primary,
//       fontWeight: 600,
//       cursor:
//         selectedStatuses.length === assetStatuses.length
//           ? "default"
//           : "pointer",
//       transition: ".25s",
//     }}
//   >
//     <CheckCheck size={16} />
//     All
//   </button>

//   <button
//     onClick={() =>
//       setSelectedStatuses([])
//     }
//     disabled={selectedStatuses.length === 0}
//     style={{
//       display: "flex",
//       alignItems: "center",
//       gap: 6,
//       padding: "7px 14px",
//       borderRadius: 999,
//       border: `1px solid ${
//         selectedStatuses.length === 0
//           ? colors.border
//           : "#ef4444"
//       }`,
//       background:
//         selectedStatuses.length === 0
//           ? colors.card
//           : "rgba(239,68,68,.12)",
//       color:
//         selectedStatuses.length === 0
//           ? colors.subtext
//           : "#ef4444",
//       fontWeight: 600,
//       cursor:
//         selectedStatuses.length === 0
//           ? "default"
//           : "pointer",
//       transition: ".25s",
//     }}
//   >
//     <X size={16} />
//     None
//   </button>
// </div>
//         </div>

//         <div
//           style={{
//             height: 1,
//             background: colors.border,
//           }}
//         />     

      
//             {/* Location Search */}

// <div
//   style={{
//     display: "flex",
//     flexDirection: "column",
//     gap: 16,
//   }}
// >
//   <div
//     style={{
//       display: "flex",
//       alignItems: "center",
//       gap: 8,
//       color: colors.text,
//       fontWeight: 700,
//       fontSize: 15,
//     }}
//   >
//     <MapPin size={18} color="#0ea5e9" />
//     Location Search
//   </div>

//   <input
//     type="number"
//     placeholder="Latitude"
//     value={latitude}
//     onChange={(e) => setLatitude(e.target.value)}
//     style={{
//       width: "100%",
//       height: 42,
//       borderRadius: 10,
//       border: `1px solid ${colors.border}`,
//       background: colors.card,
//       color: colors.text,
//       padding: "0 12px",
//       outline: "none",
//     }}
//   />

//   <input
//     type="number"
//     placeholder="Longitude"
//     value={longitude}
//     onChange={(e) => setLongitude(e.target.value)}
//     style={{
//       width: "100%",
//       height: 42,
//       borderRadius: 10,
//       border: `1px solid ${colors.border}`,
//       background: colors.card,
//       color: colors.text,
//       padding: "0 12px",
//       outline: "none",
//     }}
//   />

//   <input
//     type="number"
//     placeholder="Radius (km)"
//     value={radius}
//     onChange={(e) => setRadius(e.target.value)}
//     style={{
//       width: "100%",
//       height: 42,
//       borderRadius: 10,
//       border: `1px solid ${colors.border}`,
//       background: colors.card,
//       color: colors.text,
//       padding: "0 12px",
//       outline: "none",
//     }}
//   />

//   <label
//     style={{
//       display: "flex",
//       alignItems: "center",
//       gap: 12,
//       padding: "12px",
//       borderRadius: 10,
//       background: colors.card,
//       border: `1px solid ${colors.border}`,
//     }}
//   >
//     <input
//       type="checkbox"
//       checked={onlyLocatedAssets}
//       onChange={(e) =>
//         setOnlyLocatedAssets(e.target.checked)
//       }
//     />
//     <span style={{ color: colors.text }}>
//       Only assets with coordinates
//     </span>
//   </label>
// </div>

        
//           </>
//         )}
// {/* Divider */}

//         <div
//           style={{
//             height: 1,
//             background: colors.border,
//           }}
//         />

//         {/* Reset Button */}

//         <button
//           onClick={resetFilters}
//           style={{
//             width: "100%",
//             height: 46,
//             border: "none",
//             borderRadius: 12,
//             background: "#ef4444",
//             color: "#fff",
//             cursor: "pointer",
//             fontWeight: 700,
//             fontSize: 15,
//             display: "flex",
//             alignItems: "center",
//             justifyContent: "center",
//             gap: 10,
//           }}
//         >
//           <RotateCcw size={18} />
//           Reset Filters
//         </button>
//       </div>
//     </div>
//   </>
// );
// }


import React, { useEffect, useMemo, useState } from "react";

import {
  Search,
  Filter,
  ChevronLeft,
  ChevronRight,
  MapPin,
  CheckCircle2,
  CheckCheck,
  X,
  Activity,
  Crosshair,
  Radio,
  Navigation,
} from "lucide-react";

import { useTheme } from "../context/ThemeContext";
import { useDFContextSafe } from "../features/df-intelligence/context/DFContext";

import type { AssetRecord } from "../api/assets";

interface Props {
  isDfIntelligence?: boolean;

  assets: AssetRecord[];

  isDark: boolean;

  searchText: string;
  setSearchText: React.Dispatch<React.SetStateAction<string>>;

  selectedTypes: string[];
  setSelectedTypes: React.Dispatch<React.SetStateAction<string[]>>;

  selectedStatuses: string[];
  setSelectedStatuses: React.Dispatch<React.SetStateAction<string[]>>;

  onlyLocatedAssets: boolean;
  setOnlyLocatedAssets: React.Dispatch<React.SetStateAction<boolean>>;

  filteredCount: number;

  latitude: string;
  setLatitude: React.Dispatch<React.SetStateAction<string>>;

  longitude: string;
  setLongitude: React.Dispatch<React.SetStateAction<string>>;

  radius: string;
  setRadius: React.Dispatch<React.SetStateAction<string>>;

  // NEW: called when the user clicks the map
  onMapLocationSelect?: (
    latitude: number,
    longitude: number
  ) => void;
}

/* ============================================================
   PREMIUM NUMBER INPUT
============================================================ */

const PremiumNumberInput = ({
  value,
  min,
  max,
  onChange,
  unit,
  colors,
}: any) => {
  const [localVal, setLocalVal] = useState(String(value));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setLocalVal(String(value));
    }
  }, [value, isFocused]);

  const handleBlur = () => {
    setIsFocused(false);

    let num = Number(localVal);

    if (Number.isNaN(num)) {
      num = min;
    }

    num = Math.max(min, Math.min(max, num));

    setLocalVal(String(num));
    onChange(num);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextValue = e.target.value;

    setLocalVal(nextValue);

    const num = Number(nextValue);

    if (
      !Number.isNaN(num) &&
      nextValue.trim() !== "" &&
      nextValue !== "-"
    ) {
      if (num >= min && num <= max) {
        onChange(num);
      }
    }
  };

  return (
    <div
      style={{
        position: "relative",
        width: 105,
      }}
    >
      <input
        type="text"
        value={localVal}
        onFocus={() => setIsFocused(true)}
        onBlur={handleBlur}
        onChange={handleChange}
        style={{
          width: "100%",
          height: 38,
          boxSizing: "border-box",
          background: colors.input,
          border: `1px solid ${
            isFocused ? colors.primary : colors.border
          }`,
          boxShadow: isFocused
            ? `0 0 0 2px ${colors.primary}22`
            : "none",
          padding: "6px 42px 6px 10px",
          borderRadius: 9,
          fontWeight: 700,
          color: colors.text,
          outline: "none",
          transition: "all .2s ease",
          fontSize: 13,
        }}
      />

      <span
        style={{
          position: "absolute",
          right: 9,
          top: "50%",
          transform: "translateY(-50%)",
          color: colors.subtext,
          fontSize: 13,
          fontWeight: 700,
          pointerEvents: "none",
        }}
      >
        {unit}
      </span>
    </div>
  );
};

/* ============================================================
   MAIN COMPONENT
============================================================ */

export default function AssetMapFilterSidebar({
   isDfIntelligence,
  assets,
  isDark,

  searchText,
  setSearchText,

  selectedTypes,
  setSelectedTypes,

  selectedStatuses,
  setSelectedStatuses,

  onlyLocatedAssets,
  setOnlyLocatedAssets,

  latitude,
  setLatitude,

  longitude,
  setLongitude,

  radius,
  setRadius,

  filteredCount,

  onMapLocationSelect,
}: Props) {
  const [collapsed, setCollapsed] = useState(false);

  /*
   * IMPORTANT:
   * Keep the active tab local to this component.
   * Changing tabs NEVER changes the actual filters.
   */
  const [activeTab, setActiveTab] = useState(
    isDfIntelligence ? "frequency" : "search"
  );

  const { theme } = useTheme();

  const {
    frequencyFilter,
    setFrequencyFilter,
  } = useDFContextSafe();

  /* ==========================================================
     THEME
  ========================================================== */

  const darkMode =
    isDark ||
    theme.mode === "dark";

  const colors = useMemo(() => {
    if (darkMode) {
      return {
        panel:
          "linear-gradient(145deg, rgba(4,18,31,.97) 0%, rgba(2,10,20,.985) 48%, rgba(3,15,27,.98) 100%)",

        panelSolid: "#061321",

        card:
          "linear-gradient(145deg, rgba(11,32,50,.82), rgba(5,20,34,.92))",

        cardHover:
          "linear-gradient(145deg, rgba(13,45,67,.92), rgba(5,24,40,.96))",

        input:
          "rgba(2,13,24,.88)",

        border:
          "rgba(32,211,238,.20)",

        borderStrong:
          "rgba(32,211,238,.55)",

        text: "#E8F7FF",

        subtext: "#7E9CAF",

        muted: "#587284",

        primary: "#12D8F3",

        primarySoft:
          "rgba(18,216,243,.12)",

        primaryGlow:
          "rgba(18,216,243,.30)",

        success: "#18E7A0",

        danger: "#FF4D67",

        tab:
          "rgba(5,20,34,.78)",

        activeTab:
          "linear-gradient(145deg, rgba(10,65,84,.88), rgba(5,35,52,.95))",

        divider:
          "rgba(63,112,136,.18)",

        shadow:
          "0 22px 60px rgba(0,0,0,.55), 0 0 35px rgba(0,185,220,.07)",
      };
    }

    return {
      panel:
        "linear-gradient(145deg, rgba(255,255,255,.96), rgba(240,248,251,.94), rgba(255,255,255,.97))",

      panelSolid: "#F7FBFD",

      card:
        "linear-gradient(145deg, rgba(255,255,255,.88), rgba(238,247,250,.90))",

      cardHover:
        "linear-gradient(145deg, rgba(239,250,253,.98), rgba(226,243,248,.98))",

      input:
        "rgba(255,255,255,.90)",

      border:
        "rgba(21,105,130,.18)",

      borderStrong:
        "rgba(14,165,233,.55)",

      text: "#102A3A",

      subtext: "#66808E",

      muted: "#8BA0AA",

      primary: "#079CC5",

      primarySoft:
        "rgba(14,165,233,.10)",

      primaryGlow:
        "rgba(14,165,233,.20)",

      success: "#08A86F",

      danger: "#E53950",

      tab:
        "rgba(245,250,252,.90)",

      activeTab:
        "linear-gradient(145deg, rgba(221,247,253,.98), rgba(237,249,252,.98))",

      divider:
        "rgba(20,83,105,.12)",

      shadow:
        "0 20px 50px rgba(18,67,82,.15), 0 0 25px rgba(14,165,233,.05)",
    };
  }, [darkMode, theme.mode]);

  /* ==========================================================
     ASSET TYPES / STATUS
  ========================================================== */

  const assetTypes = useMemo(() => {
    return [
      ...new Set(
        (assets ?? [])
          .map((a) => a.type)
          .filter(
            (type): type is string =>
              Boolean(type)
          )
      ),
    ].sort();
  }, [assets]);

  const assetStatuses = useMemo(() => {
    return [
      ...new Set(
        (assets ?? [])
          .map((a) => a.status)
          .filter(
            (status): status is string =>
              Boolean(status)
          )
      ),
    ].sort();
  }, [assets]);

  /* ==========================================================
     LOCATION VALIDATION
  ========================================================== */

  const locationValues = useMemo(() => {
    const lat =
      latitude.trim() === ""
        ? null
        : Number(latitude);

    const lon =
      longitude.trim() === ""
        ? null
        : Number(longitude);

    const rad =
      radius.trim() === ""
        ? null
        : Number(radius);

    const latitudeValid =
      lat !== null &&
      Number.isFinite(lat) &&
      lat >= -90 &&
      lat <= 90;

    const longitudeValid =
      lon !== null &&
      Number.isFinite(lon) &&
      lon >= -180 &&
      lon <= 180;

    const radiusValid =
      rad !== null &&
      Number.isFinite(rad) &&
      rad > 0;

    const hasAny =
      latitude.trim() !== "" ||
      longitude.trim() !== "" ||
      radius.trim() !== "";

    const complete =
      latitudeValid &&
      longitudeValid &&
      radiusValid;

    return {
      lat,
      lon,
      rad,
      hasAny,
      latitudeValid,
      longitudeValid,
      radiusValid,
      complete,
    };
  }, [latitude, longitude, radius]);

  /* ==========================================================
     LOCATION INPUT HELPERS
  ========================================================== */

  const handleLatitudeChange = (
    value: string
  ) => {
    /*
     * Allow empty value so user can clear the field.
     * Do not block typing.
     */
    setLatitude(value);
  };

  const handleLongitudeChange = (
    value: string
  ) => {
    setLongitude(value);
  };

  const handleRadiusChange = (
    value: string
  ) => {
    setRadius(value);
  };

  const clearLocation = () => {
    setLatitude("");
    setLongitude("");
    setRadius("");
    setOnlyLocatedAssets(false);
  };

const handleMapLocationSelect = (
  clickedLatitude: number,
  clickedLongitude: number
) => {
  setLatitude(clickedLatitude.toFixed(6));
  setLongitude(clickedLongitude.toFixed(6));

  if (radius.trim() === "") {
    setRadius("5");
  }

  onMapLocationSelect?.(
    clickedLatitude,
    clickedLongitude
  );
};
  /* ==========================================================
     TABS
  ========================================================== */

 const tabs = isDfIntelligence
  ? [
      {
        id: "frequency",
        label: "Frequency",
        shortLabel: "FREQ",
        icon: Activity,
      },
      {
        id: "search",
        label: "Search",
        shortLabel: "SEARCH",
        icon: Search,
      },
      {
        id: "status",
        label: "Status",
        shortLabel: "STATUS",
        icon: CheckCircle2,
      },
      {
        id: "location",
        label: "Location",
        shortLabel: "LOC",
        icon: MapPin,
      },
    ]
  : [
      {
        id: "search",
        label: "Search",
        shortLabel: "SEARCH",
        icon: Search,
      },
      {
        id: "types",
        label: "Types",
        shortLabel: "TYPES",
        icon: Filter,
      },
      {
        id: "status",
        label: "Status",
        shortLabel: "STATUS",
        icon: CheckCircle2,
      },
      {
        id: "location",
        label: "Location",
        shortLabel: "LOC",
        icon: MapPin,
      },
    ];

  /* ==========================================================
     SAFE ACTIVE TAB
  ========================================================== */

  useEffect(() => {
    const exists = tabs.some(
      (tab) => tab.id === activeTab
    );

    if (!exists) {
      setActiveTab(tabs[0].id);
    }
  }, [isDfIntelligence]);

  /* ==========================================================
     SELECT ALL / NONE
  ========================================================== */

  const allTypesSelected =
    assetTypes.length > 0 &&
    selectedTypes.length ===
      assetTypes.length;

  const noTypesSelected =
    selectedTypes.length === 0;

  const allStatusesSelected =
    assetStatuses.length > 0 &&
    selectedStatuses.length ===
      assetStatuses.length;

  const noStatusesSelected =
    selectedStatuses.length === 0;

  /* ==========================================================
     GENERIC BUTTON STYLE
  ========================================================== */

  const smallActionButton = (
    active: boolean,
    danger = false
  ): React.CSSProperties => {
    const color = danger
      ? colors.danger
      : colors.primary;

    return {
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      padding: "7px 13px",
      minWidth: 74,
      borderRadius: 8,
      border: `1px solid ${
        active
          ? `${color}66`
          : colors.border
      }`,
      background: active
        ? `${color}12`
        : colors.input,
      color: active
        ? color
        : colors.muted,
      fontWeight: 700,
      fontSize: 13,
      letterSpacing: ".3px",
      cursor: active
        ? "pointer"
        : "default",
      transition: "all .2s ease",
    };
  };

  /* ==========================================================
     TAB COUNTS
  ========================================================== */

  const getTabMeta = (tabId: string) => {
    if (tabId === "search") {
      return searchText
        ? "ACTIVE"
        : "READY";
    }

    if (tabId === "types") {
      return `${selectedTypes.length}/${assetTypes.length}`;
    }

    if (tabId === "status") {
      return `${selectedStatuses.length}/${assetStatuses.length}`;
    }

    if (tabId === "location") {
      return locationValues.complete
        ? "ACTIVE"
        : "READY";
    }

    if (tabId === "frequency") {
      return "ACTIVE";
    }

    return "";
  };

  /* ==========================================================
     SHARED SECTION HEADER
  ========================================================== */

  const SectionHeader = ({
    icon: Icon,
    title,
    subtitle,
    count,
  }: {
    icon: any;
    title: string;
    subtitle?: string;
    count?: string;
  }) => {
    return (
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          marginBottom: 14,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            minWidth: 0,
          }}
        >
          <div
            style={{
              width: 34,
              height: 34,
              flexShrink: 0,
              borderRadius: 9,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: colors.primarySoft,
              border: `1px solid ${colors.primary}35`,
              boxShadow: `0 0 18px ${colors.primary}10`,
            }}
          >
            <Icon
              size={17}
              color={colors.primary}
            />
          </div>

          <div>
            <div
              style={{
                color: colors.text,
                fontWeight: 800,
                fontSize: 14,
                letterSpacing: ".2px",
              }}
            >
              {title}
            </div>

            {subtitle && (
              <div
                style={{
                  color: colors.subtext,
                  fontSize: 13,
                  fontWeight: 700,
                  letterSpacing: ".7px",
                  marginTop: 2,
                }}
              >
                {subtitle}
              </div>
            )}
          </div>
        </div>

        {count && (
          <span
            style={{
              padding: "5px 8px",
              borderRadius: 999,
              background: colors.primarySoft,
              color: colors.primary,
              border: `1px solid ${colors.primary}25`,
              fontSize: 13,
              fontWeight: 800,
              whiteSpace: "nowrap",
            }}
          >
            {count}
          </span>
        )}
      </div>
    );
  };

  /* ==========================================================
     CHECKBOX ROW
  ========================================================== */

  const CheckboxRow = ({
    label,
    checked,
    total,
    onChange,
  }: {
    label: string;
    checked: boolean;
    total: number;
    onChange: (
      checked: boolean
    ) => void;
  }) => {
    return (
      <label
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          padding: "10px 11px",
          minHeight: 44,
          boxSizing: "border-box",
          borderRadius: 10,
          cursor: "pointer",
          transition:
            "background .2s ease, border .2s ease, transform .2s ease",
          background: checked
            ? colors.primarySoft
            : colors.card,
          border: `1px solid ${
            checked
              ? colors.primary + "70"
              : colors.border
          }`,
          boxShadow: checked
            ? `inset 3px 0 0 ${colors.primary}, 0 4px 15px ${colors.primary}08`
            : "none",
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background =
            checked
              ? colors.primarySoft
              : colors.cardHover;
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background =
            checked
              ? colors.primarySoft
              : colors.card;
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            minWidth: 0,
          }}
        >
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) =>
              onChange(e.target.checked)
            }
            style={{
              width: 16,
              height: 16,
              flexShrink: 0,
              accentColor: colors.primary,
              cursor: "pointer",
            }}
          />

          <span
            style={{
              color: colors.text,
              fontWeight: checked
                ? 750
                : 550,
              fontSize: 13,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {label}
          </span>
        </div>

        <div
          style={{
            minWidth: 30,
            height: 22,
            padding: "0 7px",
            borderRadius: 999,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            background: checked
              ? colors.primary
              : darkMode
              ? "rgba(255,255,255,.06)"
              : "rgba(20,80,100,.06)",
            color: checked
              ? "#02151D"
              : colors.subtext,
            fontWeight: 800,
            fontSize: 13,
          }}
        >
          {total}
        </div>
      </label>
    );
  };

  /* ==========================================================
     SEARCH TAB
  ========================================================== */

  const renderSearchTab = () => {
    return (
      <div>
        <SectionHeader
          icon={Search}
          title="Search Assets"
          subtitle="LIVE ASSET SEARCH"
        />

        <div
          style={{
            position: "relative",
          }}
        >
          <Search
            size={17}
            color={colors.primary}
            style={{
              position: "absolute",
              left: 13,
              top: "50%",
              transform:
                "translateY(-50%)",
              pointerEvents: "none",
            }}
          />

          <input
            type="text"
            value={searchText}
            onChange={(e) =>
              setSearchText(e.target.value)
            }
            placeholder="Search asset name, type..."
            autoComplete="off"
            spellCheck={false}
            style={{
              width: "100%",
              height: 46,
              boxSizing: "border-box",
              padding:
                "0 42px 0 40px",
              borderRadius: 11,
              border: `1px solid ${
                searchText
                  ? colors.primary + "80"
                  : colors.border
              }`,
              background: colors.input,
              color: colors.text,
              outline: "none",
              fontSize: 13,
              fontWeight: 600,
              boxShadow: searchText
                ? `0 0 0 2px ${colors.primary}12, inset 0 0 18px ${colors.primary}05`
                : "inset 0 0 18px rgba(0,0,0,.05)",
              transition: "all .2s ease",
            }}
            onFocus={(e) => {
              e.currentTarget.style.borderColor =
                colors.primary;
              e.currentTarget.style.boxShadow =
                `0 0 0 2px ${colors.primary}16`;
            }}
            onBlur={(e) => {
              e.currentTarget.style.borderColor =
                searchText
                  ? colors.primary + "80"
                  : colors.border;
              e.currentTarget.style.boxShadow =
                searchText
                  ? `0 0 0 2px ${colors.primary}12`
                  : "none";
            }}
          />

          {searchText && (
            <button
              type="button"
              onClick={() =>
                setSearchText("")
              }
              style={{
                position: "absolute",
                right: 10,
                top: "50%",
                transform:
                  "translateY(-50%)",
                width: 24,
                height: 24,
                border: "none",
                borderRadius: 7,
                cursor: "pointer",
                background:
                  colors.danger + "18",
                color: colors.danger,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div
          style={{
            marginTop: 12,
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "8px 10px",
            borderRadius: 8,
            background: searchText
              ? colors.primarySoft
              : colors.card,
            border: `1px solid ${
              searchText
                ? colors.primary + "30"
                : colors.border
            }`,
          }}
        >
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: "50%",
              background: searchText
                ? colors.success
                : colors.muted,
              boxShadow: searchText
                ? `0 0 8px ${colors.success}`
                : "none",
            }}
          />

          <span
            style={{
              color: searchText
                ? colors.primary
                : colors.subtext,
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            {searchText
              ? `SEARCHING • "${searchText}"`
              : "READY FOR SEARCH"}
          </span>
        </div>

      
      </div>
    );
  };

  /* ==========================================================
     TYPES TAB
  ========================================================== */

  const renderTypesTab = () => {
    return (
      <div>
        <SectionHeader
          icon={Filter}
          title="Asset Types"
          subtitle="FILTER BY ASSET CLASS"
          count={`${selectedTypes.length}/${assetTypes.length}`}
        />

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          {assetTypes.length === 0 ? (
            <EmptyState text="No asset types available" />
          ) : (
            assetTypes.map((type) => {
              const checked =
                selectedTypes.includes(
                  type
                );

              const total = assets.filter(
                (a) => a.type === type
              ).length;

              return (
                <CheckboxRow
                  key={type}
                  label={type}
                  checked={checked}
                  total={total}
                  onChange={(next) => {
                    if (next) {
                      setSelectedTypes(
                        (prev) =>
                          prev.includes(type)
                            ? prev
                            : [...prev, type]
                      );
                    } else {
                      setSelectedTypes(
                        (prev) =>
                          prev.filter(
                            (t) => t !== type
                          )
                      );
                    }
                  }}
                />
              );
            })
          )}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns:
              "1fr 1fr",
            gap: 8,
            marginTop: 12,
          }}
        >
          <button
            type="button"
            onClick={() =>
              setSelectedTypes(
                assetTypes
              )
            }
            disabled={allTypesSelected}
            style={smallActionButton(
              !allTypesSelected
            )}
          >
            <CheckCheck size={14} />
            ALL
          </button>

          <button
            type="button"
            onClick={() =>
              setSelectedTypes([])
            }
            disabled={noTypesSelected}
            style={smallActionButton(
              !noTypesSelected,
              true
            )}
          >
            <X size={14} />
            NONE
          </button>
        </div>
      </div>
    );
  };

  /* ==========================================================
     STATUS TAB
  ========================================================== */

  const renderStatusTab = () => {
    return (
      <div>
        <SectionHeader
          icon={CheckCircle2}
          title="Asset Status"
          subtitle="LIVE  STATUS"
          count={`${selectedStatuses.length}/${assetStatuses.length}`}
        />

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          {assetStatuses.length === 0 ? (
            <EmptyState text="No asset statuses available" />
          ) : (
            assetStatuses.map((status) => {
              const checked =
                selectedStatuses.includes(
                  status
                );

              const total = assets.filter(
                (a) => a.status === status
              ).length;

              return (
                <CheckboxRow
                  key={status}
                  label={status}
                  checked={checked}
                  total={total}
                  onChange={(next) => {
                    if (next) {
                      setSelectedStatuses(
                        (prev) =>
                          prev.includes(status)
                            ? prev
                            : [...prev, status]
                      );
                    } else {
                      setSelectedStatuses(
                        (prev) =>
                          prev.filter(
                            (s) =>
                              s !== status
                          )
                      );
                    }
                  }}
                />
              );
            })
          )}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns:
              "1fr 1fr",
            gap: 8,
            marginTop: 12,
          }}
        >
          <button
            type="button"
            onClick={() =>
              setSelectedStatuses(
                assetStatuses
              )
            }
            disabled={
              allStatusesSelected
            }
            style={smallActionButton(
              !allStatusesSelected
            )}
          >
            <CheckCheck size={14} />
            ALL
          </button>

          <button
            type="button"
            onClick={() =>
              setSelectedStatuses([])
            }
            disabled={
              noStatusesSelected
            }
            style={smallActionButton(
              !noStatusesSelected,
              true
            )}
          >
            <X size={14} />
            NONE
          </button>
        </div>
      </div>
    );
  };

  /* ==========================================================
     LOCATION TAB
  ========================================================== */

  const renderLocationTab = () => {
    return (
      <div>
        <SectionHeader
          icon={MapPin}
          title="Location Search"
          subtitle="GEO-SPATIAL FILTER"
          count={
            locationValues.complete
              ? "ACTIVE"
              : "READY"
          }
        />

        {/* Coordinates */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns:
              "1fr 1fr",
            gap: 9,
          }}
        >
          <LocationInput
            label="LATITUDE"
            placeholder="e.g. 18.5204"
            value={latitude}
            onChange={
              handleLatitudeChange
            }
            valid={
              latitude.trim() === ""
                ? undefined
                : locationValues.latitudeValid
            }
            colors={colors}
          />

          <LocationInput
            label="LONGITUDE"
            placeholder="e.g. 73.8567"
            value={longitude}
            onChange={
              handleLongitudeChange
            }
            valid={
              longitude.trim() === ""
                ? undefined
                : locationValues.longitudeValid
            }
            colors={colors}
          />
        </div>

        <div style={{ marginTop: 10 }}>
          <LocationInput
            label="RADIUS"
            placeholder="Search radius in km"
            value={radius}
            onChange={handleRadiusChange}
            valid={
              radius.trim() === ""
                ? undefined
                : locationValues.radiusValid
            }
            suffix="KM"
            colors={colors}
          />
        </div>

        {/* Location state */}
        <div
          style={{
            marginTop: 12,
            padding: "10px 11px",
            borderRadius: 9,
            background:
              locationValues.complete
                ? colors.primarySoft
                : colors.card,
            border: `1px solid ${
              locationValues.complete
                ? colors.primary + "45"
                : colors.border
            }`,
            display: "flex",
            alignItems: "center",
            gap: 9,
          }}
        >
          <div
            style={{
              width: 8,
              height: 8,
              flexShrink: 0,
              borderRadius: "50%",
              background:
                locationValues.complete
                  ? colors.success
                  : colors.muted,
              boxShadow:
                locationValues.complete
                  ? `0 0 10px ${colors.success}`
                  : "none",
            }}
          />

          <div style={{ minWidth: 0 }}>
            <div
              style={{
                color:
                  locationValues.complete
                    ? colors.success
                    : colors.subtext,
                fontSize: 13,
                fontWeight: 800,
                letterSpacing: ".4px",
              }}
            >
              {locationValues.complete
                ? "LOCATION FILTER ACTIVE"
                : locationValues.hasAny
                ? "ENTER VALID LOCATION"
                : "LOCATION SEARCH READY"}
            </div>

            {/* <div
              style={{
                marginTop: 2,
                color: colors.muted,
                fontSize: 13,
              }}
            >
              {locationValues.complete
                ? `${latitude}, ${longitude} • ${radius} km`
                : "Latitude + longitude + radius are required"}
            </div> */}
          </div>
        </div>

        {/* Only located */}
        <label
          style={{
            marginTop: 10,
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "11px",
            borderRadius: 9,
            cursor: "pointer",
            background:
              onlyLocatedAssets
                ? colors.primarySoft
                : colors.card,
            border: `1px solid ${
              onlyLocatedAssets
                ? colors.primary + "55"
                : colors.border
            }`,
            transition: "all .2s ease",
          }}
        >
          <input
            type="checkbox"
            checked={onlyLocatedAssets}
            onChange={(e) =>
              setOnlyLocatedAssets(
                e.target.checked
              )
            }
            style={{
              width: 16,
              height: 16,
              accentColor: colors.primary,
            }}
          />

          <div style={{ flex: 1 }}>
            <div
              style={{
                color: colors.text,
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              Only assets with coordinates
            </div>

            <div
              style={{
                color: colors.muted,
                fontSize: 13,
                marginTop: 2,
              }}
            >
              Hide assets without GPS position
            </div>
          </div>

          <Navigation
            size={15}
            color={
              onlyLocatedAssets
                ? colors.primary
                : colors.muted
            }
          />
        </label>

        {/* Clear location */}
        {(latitude ||
          longitude ||
          radius ||
          onlyLocatedAssets) && (
          <button
            type="button"
            onClick={clearLocation}
            style={{
              width: "100%",
              height: 38,
              marginTop: 10,
              borderRadius: 9,
              border: `1px solid ${colors.danger}35`,
              background:
                colors.danger + "0D",
              color: colors.danger,
              fontSize: 13,
              fontWeight: 800,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 7,
              transition: "all .2s ease",
            }}
          >
            <X size={14} />
            CLEAR LOCATION FILTER
          </button>
        )}
      </div>
    );
  };

  /* ==========================================================
     FREQUENCY TAB
  ========================================================== */

  const renderFrequencyTab = () => {
    const minFrequency = 10;
    const maxFrequency = 60000;

    const fromPercent =
      ((frequencyFilter[0] -
        minFrequency) /
        (maxFrequency -
          minFrequency)) *
      100;

    const toPercent =
      ((frequencyFilter[1] -
        minFrequency) /
        (maxFrequency -
          minFrequency)) *
      100;

    return (
      <div>
        <SectionHeader
          icon={Activity}
          title="Frequency Range"
          subtitle="DF FREQUENCY FILTER"
          count={`${frequencyFilter[0]}-${frequencyFilter[1]} MHz`}
        />

        <div
          style={{
            display: "flex",
            justifyContent:
              "space-between",
            alignItems: "center",
            gap: 12,
          }}
        >
          <div>
            <div
              style={{
                color: colors.muted,
                fontSize: 13,
                fontWeight: 800,
                marginBottom: 5,
              }}
            >
              FROM
            </div>

            <PremiumNumberInput
              value={frequencyFilter[0]}
              min={10}
              max={frequencyFilter[1]}
              onChange={(val: number) =>
                setFrequencyFilter(
                  (prev) => [
                    val,
                    prev[1],
                  ]
                )
              }
              unit="MHz"
              colors={colors}
            />
          </div>

          <div>
            <div
              style={{
                color: colors.muted,
                fontSize: 13,
                fontWeight: 800,
                marginBottom: 5,
                textAlign: "right",
              }}
            >
              TO
            </div>

            <PremiumNumberInput
              value={frequencyFilter[1]}
              min={frequencyFilter[0]}
              max={60000}
              onChange={(val: number) =>
                setFrequencyFilter(
                  (prev) => [
                    prev[0],
                    val,
                  ]
                )
              }
              unit="MHz"
              colors={colors}
            />
          </div>
        </div>

        {/* Slider */}
        <div
          style={{
            position: "relative",
            height: 34,
            marginTop: 15,
          }}
        >
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 14,
              height: 5,
              borderRadius: 999,
              background:
                darkMode
                  ? "rgba(255,255,255,.09)"
                  : "rgba(20,80,100,.12)",
            }}
          />

          <div
            style={{
              position: "absolute",
              top: 14,
              height: 5,
              borderRadius: 999,
              background:
                colors.primary,
              left: `${fromPercent}%`,
              width: `${Math.max(
                0,
                toPercent -
                  fromPercent
              )}%`,
              boxShadow: `0 0 12px ${colors.primary}55`,
            }}
          />

          <input
            type="range"
            min={10}
            max={60000}
            step={1}
            value={frequencyFilter[0]}
            onChange={(e) =>
              setFrequencyFilter(
                (prev) => [
                  Math.min(
                    Number(
                      e.target.value
                    ),
                    prev[1]
                  ),
                  prev[1],
                ]
              )
            }
            className="asset-filter-range"
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: 34,
              WebkitAppearance:
                "none",
              appearance: "none",
              background:
                "transparent",
              pointerEvents:
                "none",
              margin: 0,
              zIndex: 3,
            }}
          />

          <input
            type="range"
            min={10}
            max={60000}
            step={1}
            value={frequencyFilter[1]}
            onChange={(e) =>
              setFrequencyFilter(
                (prev) => [
                  prev[0],
                  Math.max(
                    Number(
                      e.target.value
                    ),
                    prev[0]
                  ),
                ]
              )
            }
            className="asset-filter-range"
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: 34,
              WebkitAppearance:
                "none",
              appearance: "none",
              background:
                "transparent",
              pointerEvents:
                "none",
              margin: 0,
              zIndex: 4,
            }}
          />
        </div>

        <div
          style={{
            display: "flex",
            justifyContent:
              "space-between",
            color: colors.muted,
            fontSize: 13,
            fontWeight: 700,
          }}
        >
          <span>10 MHz</span>
          <span>60 GHz</span>
        </div>
      </div>
    );
  };

  /* ==========================================================
     EMPTY STATE
  ========================================================== */

  function EmptyState({
    text,
  }: {
    text: string;
  }) {
    return (
      <div
        style={{
          padding: "25px 12px",
          textAlign: "center",
          borderRadius: 10,
          border: `1px dashed ${colors.border}`,
          background: colors.card,
          color: colors.subtext,
          fontSize: 13,
          fontWeight: 600,
        }}
      >
        {text}
      </div>
    );
  }

  /* ==========================================================
     CONTENT SWITCHER
  ========================================================== */

  const renderActiveContent = () => {
    switch (activeTab) {
      case "search":
        return renderSearchTab();

      case "types":
        return renderTypesTab();

      case "status":
        return renderStatusTab();

      case "location":
        return renderLocationTab();

      case "frequency":
        return renderFrequencyTab();

      default:
        return renderSearchTab();
    }
  };

  /* ==========================================================
     MAIN RETURN
  ========================================================== */

  return (
    <>
      {/* ======================================================
          RANGE SLIDER CSS
      ====================================================== */}

      <style>
        {`
          .asset-filter-range::-webkit-slider-thumb {
            -webkit-appearance: none;
            appearance: none;
            pointer-events: auto;
            width: 15px;
            height: 15px;
            border-radius: 50%;
            background: ${colors.primary};
            border: 2px solid ${
              darkMode
                ? "#03141F"
                : "#FFFFFF"
            };
            cursor: pointer;
            box-shadow: 0 0 10px ${colors.primary}80;
          }

          .asset-filter-range::-moz-range-thumb {
            pointer-events: auto;
            width: 15px;
            height: 15px;
            border-radius: 50%;
            background: ${colors.primary};
            border: 2px solid ${
              darkMode
                ? "#03141F"
                : "#FFFFFF"
            };
            cursor: pointer;
            box-shadow: 0 0 10px ${colors.primary}80;
          }

          .asset-filter-range::-webkit-slider-runnable-track {
            background: transparent;
          }

          .asset-filter-range::-moz-range-track {
            background: transparent;
          }

          .asset-filter-scroll::-webkit-scrollbar {
            width: 5px;
          }

          .asset-filter-scroll::-webkit-scrollbar-track {
            background: transparent;
          }

          .asset-filter-scroll::-webkit-scrollbar-thumb {
            background: ${colors.primary}35;
            border-radius: 10px;
          }

          .asset-filter-scroll::-webkit-scrollbar-thumb:hover {
            background: ${colors.primary}65;
          }

          .asset-filter-input::placeholder {
            color: ${colors.muted};
            opacity: 1;
          }
        `}
      </style>

      {/* ======================================================
          COLLAPSED BUTTON
      ====================================================== */}

      {collapsed && (
        <button
          type="button"
          onClick={() =>
            setCollapsed(false)
          }
          style={{
            position: "absolute",
            left: 18,
            top: 16,
            width: 48,
            height: 48,
            borderRadius: 13,
            border: `1px solid ${colors.borderStrong}`,
            background: colors.panel,
            backdropFilter:
              "blur(22px)",
            WebkitBackdropFilter:
              "blur(22px)",
            color: colors.primary,
            cursor: "pointer",
            zIndex: 1500,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: colors.shadow,
          }}
        >
          <ChevronRight size={21} />
        </button>
      )}

      {/* ======================================================
          PANEL
      ====================================================== */}

      <div
        style={{
          position: "absolute",
          left: collapsed
            ? isDfIntelligence
              ? -330
              : -370
            : 18,

          top: 16,

          width: isDfIntelligence
            ? 300
            : 330,

          maxWidth:
            "calc(100vw - 36px)",

          height: "auto",

          maxHeight:
            "calc(100% - 32px)",

          zIndex: 1400,

          display: "flex",
          flexDirection: "column",

          borderRadius: 18,

          overflow: "hidden",

          background:
            colors.panel,

          backdropFilter:
            "blur(26px) saturate(140%)",

          WebkitBackdropFilter:
            "blur(26px) saturate(140%)",

          border: `1px solid ${colors.border}`,

          boxShadow:
            colors.shadow,

          transition:
            "left .32s cubic-bezier(.22,1,.36,1)",

          color: colors.text,
        }}
      >
        {/* ====================================================
            HEADER
        ==================================================== */}

        <div
          style={{
            padding:
              "15px 16px 12px",
            borderBottom: `1px solid ${colors.divider}`,
            background: darkMode
              ? "linear-gradient(180deg, rgba(12,44,63,.28), transparent)"
              : "linear-gradient(180deg, rgba(255,255,255,.7), transparent)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent:
                "space-between",
              alignItems: "center",
              gap: 10,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                minWidth: 0,
              }}
            >
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  flexShrink: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background:
                    colors.primarySoft,
                  border: `1px solid ${colors.primary}45`,
                  boxShadow: `0 0 20px ${colors.primary}12`,
                }}
              >
                <Crosshair
                  size={19}
                  color={colors.primary}
                />
              </div>

              <div
                style={{
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    color: colors.text,
                    fontWeight: 850,
                    fontSize: 16,
                    letterSpacing: ".2px",
                  }}
                >
                  Asset Filters
                </div>

                <div
                  style={{
                    color: colors.subtext,
                    fontSize: 10,
                    fontWeight: 800,
                    letterSpacing:
                      "1.1px",
                    marginTop: 2,
                    textTransform:
                      "uppercase",
                  }}
                >
                  {isDfIntelligence
                    ? "DF INTELLIGENCE"
                    : "ASSET Management SYSTEM"}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                setCollapsed(true)
              }
              style={{
                width: 34,
                height: 34,
                flexShrink: 0,
                borderRadius: 9,
                border: `1px solid ${colors.border}`,
                background:
                  colors.card,
                color: colors.text,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                transition:
                  "all .2s ease",
              }}
            >
              <ChevronLeft size={18} />
            </button>
          </div>
        </div>

        {/* ====================================================
            COUNTER
        ==================================================== */}

        <div
          style={{
            margin:
              "10px 12px 8px",
            padding:
              "10px 12px",
            borderRadius: 11,
            display: "flex",
            justifyContent:
              "space-between",
            alignItems: "center",
            background:
              darkMode
                ? "linear-gradient(135deg, rgba(9,43,61,.72), rgba(4,21,35,.72))"
                : "linear-gradient(135deg, rgba(240,249,252,.9), rgba(255,255,255,.9))",
            border: `1px solid ${colors.border}`,
            boxShadow: darkMode
              ? `inset 0 0 25px ${colors.primary}05`
              : "none",
          }}
        >
          <div>
            <div
              style={{
                color: colors.subtext,
                fontSize: 10,
                fontWeight: 800,
                letterSpacing:
                  ".8px",
              }}
            >
              MATCHING ASSETS
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "baseline",
                gap: 7,
                marginTop: 1,
              }}
            >
              <span
                style={{
                  color: colors.text,
                  fontWeight: 850,
                  fontSize: 25,
                  lineHeight: 1,
                }}
              >
                {filteredCount}
              </span>

              <span
                style={{
                  color: colors.success,
                  fontSize: 10,
                  fontWeight: 800,
                  letterSpacing:
                    ".6px",
                }}
              >
                ● LIVE
              </span>
            </div>
          </div>

          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 9,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background:
                colors.primarySoft,
              border: `1px solid ${colors.primary}28`,
            }}
          >
            <Radio
              size={18}
              color={colors.primary}
            />
          </div>
        </div>
{/* ====================================================
    TABS
==================================================== */}

<div
  style={{
    padding: "0 12px 10px",
  }}
>
  <div
    style={{
      display: "grid",
      gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))`,
      gap: 5,
      padding: 4,
      borderRadius: 11,
      background: darkMode
        ? "rgba(1,10,18,.70)"
        : "rgba(226,239,244,.70)",
      border: `1px solid ${colors.border}`,
    }}
  >
    {tabs.map((tab) => {
      const Icon = tab.icon;
      const active = activeTab === tab.id;

      return (
        <button
          key={tab.id}
          type="button"
          onClick={() => setActiveTab(tab.id)}
          title={tab.label}
          style={{
            minWidth: 0,
            height: 50,
            borderRadius: 8,

            border: `1px solid ${
              active
                ? colors.primary + "50"
                : "transparent"
            }`,

            background: active
              ? colors.activeTab
              : "transparent",

            color: active
              ? colors.primary
              : colors.subtext,

            cursor: "pointer",

            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",

            gap: 4,

            transition: "all .2s ease",

            boxShadow: active
              ? `0 0 18px ${colors.primary}12,
                 inset 0 -2px 0 ${colors.primary}`
              : "none",

            padding: "4px 2px",
          }}
          onMouseEnter={(e) => {
            if (!active) {
              e.currentTarget.style.background =
                colors.cardHover;

              e.currentTarget.style.color =
                colors.text;
            }
          }}
          onMouseLeave={(e) => {
            if (!active) {
              e.currentTarget.style.background =
                "transparent";

              e.currentTarget.style.color =
                colors.subtext;
            }
          }}
        >
          {/* ICON */}
          <Icon
            size={17}
            strokeWidth={active ? 2.5 : 2}
          />

          {/* MAIN TAB LABEL */}
          <span
            style={{
              fontSize: 9,
              fontWeight: 850,
              letterSpacing: ".45px",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              maxWidth: "100%",
              padding: "0 2px",
              lineHeight: 1.1,
            }}
          >
            {tab.shortLabel}
          </span>

          {/* STATUS */}
          <span
            style={{
              fontSize: 8,
              fontWeight: 800,
              color: active
                ? colors.primary
                : colors.muted,
              lineHeight: 1,
              whiteSpace: "nowrap",
            }}
          >
            {getTabMeta(tab.id)}
          </span>
        </button>
      );
    })}
  </div>
</div>

        {/* ====================================================
            ACTIVE TAB CONTENT
        ==================================================== */}

        <div
          className="asset-filter-scroll"
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            padding:
              "4px 14px 15px",
          }}
        >
          <div
            style={{
              padding:
                "12px 2px 2px",
              minHeight: 150,
            }}
          >
            {renderActiveContent()}
          </div>
        </div>

        {/* ====================================================
            BOTTOM STATUS BAR
        ==================================================== */}

        <div
          style={{
            padding:
              "8px 13px",
            borderTop: `1px solid ${colors.divider}`,
            background:
              darkMode
                ? "rgba(1,10,18,.55)"
                : "rgba(248,252,253,.75)",
            display: "flex",
            alignItems: "center",
            justifyContent:
              "space-between",
          }}
        >
         
        </div>
      </div>
    </>
  );
}

/* ============================================================
   LOCATION INPUT
============================================================ */

function LocationInput({
  label,
  placeholder,
  value,
  onChange,
  valid,
  suffix,
  colors,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  valid?: boolean;
  suffix?: string;
  colors: any;
}) {
  const focusedBorder = colors.primary;

  return (
    <div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 6,
        }}
      >
        <span
          style={{
            color: colors.muted,
            fontSize: 10,
            fontWeight: 850,
            letterSpacing: ".7px",
          }}
        >
          {label}
        </span>

        {valid !== undefined && (
          <span
            style={{
              color: valid
                ? colors.success
                : colors.danger,
              fontSize: 9,
              fontWeight: 800,
            }}
          >
            {valid ? "VALID" : "INVALID"}
          </span>
        )}
      </div>

      <div
        style={{
          position: "relative",
        }}
      >
        <input
          type="number"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="asset-filter-input"
          style={{
            width: "100%",
            height: 44,
            boxSizing: "border-box",
            borderRadius: 9,
            border: `1px solid ${
              valid === false
                ? colors.danger + "80"
                : valid === true
                ? colors.success + "65"
                : colors.border
            }`,
            background: colors.input,
            color: colors.text,
            outline: "none",
            padding: suffix
              ? "0 44px 0 12px"
              : "0 12px",
            fontSize: 13,
            fontWeight: 650,
            transition: "all .2s ease",
          }}
          onFocus={(e) => {
            e.currentTarget.style.borderColor =
              focusedBorder;

            e.currentTarget.style.boxShadow =
              `0 0 0 2px ${colors.primary}12`;
          }}
          onBlur={(e) => {
            e.currentTarget.style.borderColor =
              valid === false
                ? colors.danger + "80"
                : valid === true
                ? colors.success + "65"
                : colors.border;

            e.currentTarget.style.boxShadow =
              "none";
          }}
        />

        {suffix && (
          <span
            style={{
              position: "absolute",
              right: 11,
              top: "50%",
              transform: "translateY(-50%)",
              color: colors.muted,
              fontSize: 10,
              fontWeight: 850,
              pointerEvents: "none",
            }}
          >
            {suffix}
          </span>
        )}
      </div>
    </div>
  );
}
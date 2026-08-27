// import React, { useEffect, useMemo, useState } from "react";
// import {
//   Activity,
//   CheckCircle2,
//   Crosshair,
//   MapPin,
//   Radio,
//   Satellite,
//   Navigation,
//   X,
// } from "lucide-react";
// import { useTheme } from "../../context/ThemeContext";

// /* ============================================================
//    TYPES
// ============================================================ */

// interface Props {
//   /**
//    * IMPORTANT:
//    * Pass filteredAssets from the parent here.
//    *
//    * This component does NOT perform asset filtering.
//    * The parent remains the single source of truth.
//    */
//   assets: any[];

//   selectedAssetId: string | null;

//   setSelectedAssetId: (id: string) => void;

//   /**
//    * Called when an asset is selected.
//    * Parent can use this to move/focus the map.
//    */
//   onAssetClick?: (asset: any) => void;

//   /**
//    * Node health information.
//    */
//   nodeHealthList: any[];

//   /**
//    * Kept here intentionally so the parent component
//    * does not need to change its existing props.
//    */
//   jammerLifecycleByAssetId?: Record<string, string>;
//   jammerTreeControlByAssetId?: Record<string, any>;
//   setJammerTreeControlField?: any;
//   handleJammerToggle?: any;
// }

// /* ============================================================
//    COMPONENT
// ============================================================ */

// export default function AssetDetailsPanel({
//   assets,
//   selectedAssetId,
//   setSelectedAssetId,
//   onAssetClick,
//   nodeHealthList,
// }: Props) {
//   const { theme } = useTheme();

// const [detailsVisible, setDetailsVisible] = useState(true);
// const [panelOpen, setPanelOpen] = useState(true);
// const [assetListVisible, setAssetListVisible] = useState(true);
//   /* ============================================================
//      SAFE ASSET LIST

//      The parent sends filteredAssets.

//      We do NOT filter anything here.
//   ============================================================ */

//   const visibleAssets = useMemo(() => {
//     return Array.isArray(assets) ? assets : [];
//   }, [assets]);

//   /* ============================================================
//      SELECTED ASSET

//      The selected asset MUST come from visibleAssets.

//      If the previously selected asset is no longer visible,
//      the first visible asset is used temporarily until the
//      synchronization effect updates the parent.
//   ============================================================ */

//   const selectedAsset = useMemo(() => {
//     if (visibleAssets.length === 0) {
//       return null;
//     }

//     const matchingAsset = visibleAssets.find(
//       (asset) =>
//         String(asset?.id) === String(selectedAssetId),
//     );

//     return matchingAsset ?? visibleAssets[0];
//   }, [visibleAssets, selectedAssetId]);

//   /* ============================================================
//      KEEP SELECTED ASSET IN SYNC WITH FILTER

//      Example:

//      Selected:
//        RADAR-01

//      User filters:
//        VMS

//      RADAR-01 disappears.

//      This automatically selects the first visible asset.
//   ============================================================ */

//   useEffect(() => {
//     if (visibleAssets.length === 0) {
//       return;
//     }

//     const selectedStillVisible = visibleAssets.some(
//       (asset) =>
//         String(asset?.id) === String(selectedAssetId),
//     );

//     if (!selectedStillVisible && selectedAsset?.id != null) {
//       setSelectedAssetId(String(selectedAsset.id));
//     }
//   }, [
//     visibleAssets,
//     selectedAssetId,
//     selectedAsset,
//     setSelectedAssetId,
//   ]);

//   /* ============================================================
//      NODE HEALTH

//      Match health data using the selected asset name.
//   ============================================================ */

//   const nodeHealth = useMemo(() => {
//     if (!selectedAsset) {
//       return null;
//     }

//     if (!Array.isArray(nodeHealthList)) {
//       return null;
//     }

//     const assetName = String(
//       selectedAsset.name ?? "",
//     )
//       .trim()
//       .toLowerCase();

//     if (!assetName) {
//       return null;
//     }

//     return (
//       nodeHealthList.find((node) => {
//         const sourceNode = String(
//           node?.source_node ?? "",
//         )
//           .trim()
//           .toLowerCase();

//         return (
//           sourceNode === assetName ||
//           sourceNode.includes(assetName)
//         );
//       }) ?? null
//     );
//   }, [selectedAsset, nodeHealthList]);

//   /* ============================================================
//      SELECTED ASSET ANIMATION
//   ============================================================ */

//   useEffect(() => {
//     if (!selectedAsset) {
//       return;
//     }

//     setDetailsVisible(false);

//     const timer = window.setTimeout(() => {
//       setDetailsVisible(true);
//     }, 80);

//     return () => {
//       window.clearTimeout(timer);
//     };
//   }, [selectedAsset?.id]);

//   /* ============================================================
//      ASSET SELECTION

//      Functionality intentionally preserved:

//      1. Select asset.
//      2. Convert coordinates to numbers.
//      3. If coordinates are valid, send normalized asset.
//      4. Otherwise still notify parent.
//   ============================================================ */

//   const handleAssetSelect = (asset: any) => {
//     if (!asset?.id) {
//       return;
//     }

//     const assetId = String(asset.id);

//     setSelectedAssetId(assetId);

//     const latitude = Number(asset.latitude);
//     const longitude = Number(asset.longitude);

//     const hasValidCoordinates =
//       Number.isFinite(latitude) &&
//       Number.isFinite(longitude);

//     if (hasValidCoordinates) {
//       onAssetClick?.({
//         ...asset,
//         latitude,
//         longitude,
//       });

//       return;
//     }

//     onAssetClick?.(asset);
//   };


//   /* ============================================================
//      FLY TO LOCATION

//      The panel only requests the map movement. The parent owns
//      the Leaflet map and performs the actual flyTo operation.
//   ============================================================ */

//   const handleFlyToLocation = (asset: any) => {
//     if (!asset?.id || !hasValidCoordinates(asset)) {
//       return;
//     }

//     const latitude = Number(asset.latitude);
//     const longitude = Number(asset.longitude);

//     setSelectedAssetId(String(asset.id));

//     onAssetClick?.({
//       ...asset,
//       latitude,
//       longitude,
//     });
//   };

//   /* ============================================================
//      SELECTED ASSET STATUS
//   ============================================================ */

//   const selectedStatus = String(
//     selectedAsset?.status ?? "UNKNOWN",
//   ).toUpperCase();

//   const isActive = selectedStatus === "ACTIVE";

//   const isOnline = nodeHealth
//     ? Boolean(nodeHealth.online)
//     : isActive;

//   /* ============================================================
//      EMPTY STATE

//      This happens when the parent's filteredAssets is empty.

//      This is intentionally NOT handled by another filter here.
//   ============================================================ */

//   if (visibleAssets.length === 0) {
//     return (
//       <div
//         style={{
//           width: 360,
//           height: "100%",

//           display: "flex",
//           flexDirection: "column",
//           alignItems: "center",
//           justifyContent: "center",

//           gap: 14,

//           background: theme.colors.surface,

//           borderLeft: `1px solid ${theme.colors.border}`,

//           fontFamily: theme.typography.fontFamily,

//           color: theme.colors.textPrimary,

//           boxShadow:
//             theme.mode === "dark"
//               ? "0 12px 40px rgba(0,0,0,.35)"
//               : "0 10px 25px rgba(0,0,0,.08)",

//           overflow: "hidden",
//         }}
//       >
//         <style>
//           {`
//             @keyframes assetEmptyPulse {
//               0%,
//               100% {
//                 opacity: .45;
//                 transform: scale(1);
//               }

//               50% {
//                 opacity: 1;
//                 transform: scale(1.06);
//               }
//             }
//           `}
//         </style>

//         <div
//           style={{
//             width: 58,
//             height: 58,

//             borderRadius: "50%",

//             display: "flex",
//             alignItems: "center",
//             justifyContent: "center",

//             background: `${theme.colors.primary}12`,

//             border: `1px solid ${theme.colors.primary}35`,

//             color: theme.colors.primary,

//             animation:
//               "assetEmptyPulse 2s ease-in-out infinite",
//           }}
//         >
//           <Satellite size={26} />
//         </div>

//         <div
//           style={{
//             fontSize: 14,
//             fontWeight: 900,
//             letterSpacing: 0.5,
//           }}
//         >
//           No Assets Found
//         </div>

//         <div
//           style={{
//             fontSize: 11,

//             color: theme.colors.textSecondary,

//             textAlign: "center",

//             maxWidth: 240,

//             lineHeight: 1.6,
//           }}
//         >
//           No assets match the current filter or search criteria.
//         </div>
//       </div>
//     );
//   }

//   /* ============================================================
//      MAIN PANEL
//   ============================================================ */

//   return (
//     <div
//       style={{
//         width: 360,
//         height: "100%",

//         display: "flex",
//         flexDirection: "column",

//         background: theme.colors.surface,

//         backdropFilter: "blur(25px)",
//         WebkitBackdropFilter: "blur(25px)",

//         borderLeft: `1px solid ${theme.colors.border}`,

//         fontFamily: theme.typography.fontFamily,

//         color: theme.colors.textPrimary,

//         boxShadow:
//           theme.mode === "dark"
//             ? "0 12px 40px rgba(0,0,0,.35)"
//             : "0 10px 25px rgba(0,0,0,.08)",

//         overflow: "hidden",

//         transition: "all .3s ease",
//       }}
//     >
//       {/* ========================================================
//           ANIMATIONS / SCROLLBAR
//       ======================================================== */}

//       <style>
//         {`
//           @keyframes assetPanelFade {
//             from {
//               opacity: 0;
//               transform: translateY(8px);
//             }

//             to {
//               opacity: 1;
//               transform: translateY(0);
//             }
//           }

//           @keyframes assetPinPulse {
//             0% {
//               transform: scale(.8);
//               opacity: .45;
//               box-shadow:
//                 0 0 0 0 ${theme.colors.primary}55;
//             }

//             50% {
//               transform: scale(1);
//               opacity: 1;
//               box-shadow:
//                 0 0 0 8px ${theme.colors.primary}12;
//             }

//             100% {
//               transform: scale(.8);
//               opacity: .45;
//               box-shadow:
//                 0 0 0 0 ${theme.colors.primary}55;
//             }
//           }

//           @keyframes assetPing {
//             0% {
//               transform: scale(.7);
//               opacity: .8;
//             }

//             80% {
//               transform: scale(1.6);
//               opacity: 0;
//             }

//             100% {
//               opacity: 0;
//             }
//           }

//           .asset-details-scroll::-webkit-scrollbar,
//           .asset-list-scroll::-webkit-scrollbar {
//             width: 4px;
//           }

//           .asset-details-scroll::-webkit-scrollbar-thumb,
//           .asset-list-scroll::-webkit-scrollbar-thumb {
//             background: ${theme.colors.primary}35;
//             border-radius: 10px;
//           }

//           .asset-details-scroll::-webkit-scrollbar-track,
//           .asset-list-scroll::-webkit-scrollbar-track {
//             background: transparent;
//           }

//           .asset-list-item:hover {
//             transform: translateX(-2px);
//             border-color: ${theme.colors.primary}55 !important;
//           }

//           .asset-info-row:hover {
//             border-color: ${theme.colors.primary}45 !important;
//             transform: translateY(-1px);
//           }
//         `}
//       </style>

//       {/* ========================================================
//           HEADER
//       ======================================================== */}

//       <div
//         style={{
//           padding: "17px 17px 15px",

//           background: `linear-gradient(
//             135deg,
//             ${theme.colors.primary}22,
//             ${theme.colors.surface}
//           )`,

//           backdropFilter: "blur(20px)",

//           borderBottom:
//             `1px solid ${theme.colors.border}`,

//           position: "relative",

//           overflow: "hidden",
//         }}
//       >
//         {/* Decorative glow */}

//         <div
//           style={{
//             position: "absolute",

//             width: 100,
//             height: 100,

//             right: -35,
//             top: -45,

//             borderRadius: "50%",

//             background:
//               `${theme.colors.primary}12`,

//             filter: "blur(5px)",

//             pointerEvents: "none",
//           }}
//         />

//         <div
//           style={{
//             display: "flex",

//             alignItems: "center",

//             justifyContent:
//               "space-between",

//             position: "relative",

//             zIndex: 1,
//           }}
//         >
//           {/* TITLE */}

//           <div
//             style={{
//               display: "flex",

//               alignItems: "center",

//               gap: 11,
//             }}
//           >
//             <div
//               style={{
//                 width: 38,
//                 height: 38,

//                 borderRadius: 12,

//                 display: "flex",

//                 alignItems: "center",

//                 justifyContent:
//                   "center",

//                 background:
//                   `${theme.colors.primary}15`,

//                 border:
//                   `1px solid ${theme.colors.primary}35`,

//                 color:
//                   theme.colors.primary,
//               }}
//             >
//               <Activity size={19} />
//             </div>

//             <div>
//               <div
//                 style={{
//                   fontSize: 17,

//                   fontWeight: 900,

//                   color:
//                     theme.colors.textPrimary,

//                   letterSpacing: 0.2,
//                 }}
//               >
//                 Asset Details
//               </div>

//               <div
//                 style={{
//                   fontSize: 10,

//                   marginTop: 3,

//                   color:
//                     theme.colors.textSecondary,

//                   letterSpacing: 0.7,

//                   textTransform:
//                     "uppercase",
//                 }}
//               >
//                 Filtered Asset Registry
//               </div>
//             </div>
//           </div>

//           {/* ONLINE / OFFLINE */}

//           <div
//             style={{
//               display: "flex",

//               alignItems: "center",

//               gap: 7,

//               padding: "6px 10px",

//               borderRadius: 30,

//               background: isOnline
//                 ? "rgba(34,197,94,.10)"
//                 : "rgba(239,68,68,.10)",

//               border: isOnline
//                 ? "1px solid rgba(34,197,94,.28)"
//                 : "1px solid rgba(239,68,68,.28)",

//               color: isOnline
//                 ? theme.colors.success
//                 : theme.colors.danger,

//               fontSize: 9,

//               fontWeight: 900,

//               letterSpacing: 0.8,
//             }}
//           >
//             <span
//               style={{
//                 width: 6,
//                 height: 6,

//                 borderRadius: "50%",

//                 background: isOnline
//                   ? theme.colors.success
//                   : theme.colors.danger,

//                 boxShadow: isOnline
//                   ? `0 0 8px ${theme.colors.success}`
//                   : `0 0 8px ${theme.colors.danger}`,
//               }}
//             />

//             {isOnline
//               ? "ONLINE"
//               : "OFFLINE"}
//           </div>
//         </div>

     
       
//       </div>

//   {/* ========================================================
//     ASSET LIST
// ======================================================== */}

// <div
//   style={{
//     flex: assetListVisible ? 1 : "0 0 auto",
//     minHeight: 0,

//     display: "flex",
//     flexDirection: "column",

//     padding: "18px 16px",

//     borderBottom:
//       `1px solid ${theme.colors.border}`,

//     background:
//       theme.colors.surface,

//     transition:
//       "flex .25s ease, padding .25s ease",
//   }}
// >
//   {/* ======================================================
//       LIST HEADER
//   ====================================================== */}

//   <div
//     style={{
//       display: "flex",

//       alignItems: "center",

//       justifyContent:
//         "space-between",

//       marginBottom:
//         assetListVisible ? 14 : 0,
//     }}
//   >
//     <div
//       style={{
//         display: "flex",

//         alignItems: "center",

//         gap: 9,
//       }}
//     >
//       <div
//         style={{
//           width: 4,
//           height: 18,

//           borderRadius: 5,

//           background:
//             theme.colors.primary,

//           boxShadow:
//             `0 0 10px ${theme.colors.primary}`,
//         }}
//       />

//       <div
//         style={{
//           fontSize: 13,

//           fontWeight: 900,

//           letterSpacing: 1,

//           color:
//             theme.colors.textPrimary,
//         }}
//       >
//         ASSETS
//       </div>

//       {/* COUNT */}

//       <div
//         style={{
//           minWidth: 24,
//           height: 22,

//           padding:
//             "0 7px",

//           display: "flex",

//           alignItems: "center",

//           justifyContent:
//             "center",

//           borderRadius: 20,

//           background:
//             `${theme.colors.primary}12`,

//           border:
//             `1px solid ${theme.colors.primary}30`,

//           color:
//             theme.colors.primary,

//           fontSize: 9,

//           fontWeight: 900,
//         }}
//       >
//         {visibleAssets.length}
//       </div>
//     </div>

//     <div
//       style={{
//         display: "flex",

//         alignItems: "center",

//         gap: 7,
//       }}
//     >
//       {/* LIVE */}

//       <div
//         style={{
//           display: "flex",

//           alignItems: "center",

//           gap: 6,

//           padding:
//             "6px 10px",

//           borderRadius: 20,

//           background:
//             `${theme.colors.primary}12`,

//           border:
//             `1px solid ${theme.colors.primary}30`,

//           color:
//             theme.colors.primary,

//           fontSize: 10,

//           fontWeight: 900,

//           letterSpacing: 0.8,
//         }}
//       >
//         <Radio size={12} />

//         LIVE
//       </div>

//       {/* COLLAPSE / EXPAND */}

//       <button
//         type="button"
//         onClick={() =>
//           setAssetListVisible(
//             (previous) => !previous,
//           )
//         }
//         aria-label={
//           assetListVisible
//             ? "Collapse asset list"
//             : "Expand asset list"
//         }
//         title={
//           assetListVisible
//             ? "Collapse asset list"
//             : "Expand asset list"
//         }
//         style={{
//           width: 30,
//           height: 30,

//           display: "flex",

//           alignItems: "center",

//           justifyContent:
//             "center",

//           borderRadius: 9,

//           border:
//             `1px solid ${theme.colors.border}`,

//           background:
//             theme.colors.surfaceAlt,

//           color:
//             theme.colors.textSecondary,

//           cursor: "pointer",

//           transition:
//             "all .18s ease",

//           fontFamily:
//             theme.typography.fontFamily,
//         }}
//         onMouseEnter={(event) => {
//           event.currentTarget.style.color =
//             theme.colors.primary;

//           event.currentTarget.style.borderColor =
//             `${theme.colors.primary}55`;

//           event.currentTarget.style.background =
//             `${theme.colors.primary}12`;
//         }}
//         onMouseLeave={(event) => {
//           event.currentTarget.style.color =
//             theme.colors.textSecondary;

//           event.currentTarget.style.borderColor =
//             theme.colors.border;

//           event.currentTarget.style.background =
//             theme.colors.surfaceAlt;
//         }}
//       >
//         <span
//           style={{
//             fontSize: 17,

//             lineHeight: 1,

//             transform:
//               assetListVisible
//                 ? "rotate(0deg)"
//                 : "rotate(180deg)",

//             transition:
//               "transform .2s ease",
//           }}
//         >
//           ▾
//         </span>
//       </button>
//     </div>
//   </div>

//   {/* ======================================================
//       COLLAPSIBLE CONTENT
//   ====================================================== */}

//   {assetListVisible && (
//     <>
//       <div
//         style={{
//           marginTop: -6,

//           marginBottom: 10,

//           fontSize: 10,

//           color:
//             theme.colors.textSecondary,

//           lineHeight: 1.4,

//           flexShrink: 0,
//         }}
//       >
//         Select an asset to open details and focus its map
//         location.
//       </div>

//       {/* ==================================================
//           SCROLLABLE LIST
//       ================================================== */}

//       <div
//         className="asset-list-scroll"
//         style={{
//           flex: 1,

//           minHeight: 0,

//           maxHeight: "100%",

//           overflowY: "auto",

//           overflowX: "hidden",

//           display: "flex",

//           flexDirection: "column",

//           gap: 10,

//           paddingRight: 5,

//           paddingBottom: 4,

//           scrollbarWidth: "thin",

//           WebkitOverflowScrolling:
//             "touch",
//         }}
//       >
//         {visibleAssets.map((asset) => {
//           const assetId =
//             String(asset?.id ?? "");

//           const active =
//             assetId ===
//             String(
//               selectedAsset?.id ?? "",
//             );

//           const status = String(
//             asset?.status ?? "UNKNOWN",
//           ).toUpperCase();

//           const assetIsActive =
//             status === "ACTIVE";

//           const latitude =
//             Number(asset?.latitude);

//           const longitude =
//             Number(asset?.longitude);

//           const hasCoordinates =
//             Number.isFinite(latitude) &&
//             Number.isFinite(longitude);

//           return (
//             <div
//               key={assetId}
//               className="asset-list-item"
//               onClick={() =>
//                 handleAssetSelect(asset)
//               }
//               role="button"
//               tabIndex={0}
//               onKeyDown={(event) => {
//                 if (
//                   event.key === "Enter" ||
//                   event.key === " "
//                 ) {
//                   event.preventDefault();

//                   handleAssetSelect(asset);
//                 }
//               }}
//               style={{
//                 position: "relative",

//                 minHeight: 68,

//                 flexShrink: 0,

//                 padding:
//                   "13px 13px 13px 15px",

//                 borderRadius: 15,

//                 cursor: "pointer",

//                 display: "flex",

//                 alignItems: "center",

//                 gap: 12,

//                 background: active
//                   ? `linear-gradient(
//                       135deg,
//                       ${theme.colors.primary}25,
//                       ${theme.colors.primary}0c
//                     )`
//                   : theme.colors.surfaceAlt,

//                 border: active
//                   ? `1px solid ${theme.colors.primary}65`
//                   : `1px solid ${theme.colors.border}`,

//                 boxShadow: active
//                   ? `0 8px 22px ${theme.colors.primary}18`
//                   : "0 4px 12px rgba(0,0,0,.06)",

//                 transition:
//                   "transform .18s ease, " +
//                   "border-color .18s ease, " +
//                   "background .18s ease",

//                 overflow: "hidden",
//               }}
//             >
//               {/* ACTIVE INDICATOR */}

//               {active && (
//                 <div
//                   style={{
//                     position: "absolute",

//                     left: 0,

//                     top: 8,

//                     bottom: 8,

//                     width: 4,

//                     borderRadius:
//                       "0 6px 6px 0",

//                     background:
//                       theme.colors.primary,

//                     boxShadow:
//                       `0 0 12px ${theme.colors.primary}`,
//                   }}
//                 />
//               )}

//               {/* STATUS DOT */}

//               <div
//                 style={{
//                   width: 12,
//                   height: 12,

//                   borderRadius: "50%",

//                   background:
//                     assetIsActive
//                       ? theme.colors.success
//                       : theme.colors.danger,

//                   boxShadow:
//                     assetIsActive
//                       ? `0 0 10px ${theme.colors.success}`
//                       : `0 0 10px ${theme.colors.danger}`,

//                   flexShrink: 0,

//                   marginLeft:
//                     active ? 2 : 0,
//                 }}
//               />

//               {/* ASSET INFORMATION */}

//               <div
//                 style={{
//                   flex: 1,

//                   minWidth: 0,
//                 }}
//               >
//                 <div
//                   style={{
//                     fontSize: 14,

//                     lineHeight: 1.25,

//                     fontWeight: 900,

//                     color:
//                       theme.colors.textPrimary,

//                     overflow: "hidden",

//                     textOverflow:
//                       "ellipsis",

//                     whiteSpace:
//                       "nowrap",
//                   }}
//                 >
//                   {asset?.name ||
//                     "Unnamed Asset"}
//                 </div>

//                 <div
//                   style={{
//                     marginTop: 6,

//                     display: "flex",

//                     alignItems: "center",

//                     gap: 7,
//                   }}
//                 >
//                   <span
//                     style={{
//                       fontSize: 10,

//                       lineHeight: 1,

//                       fontWeight: 800,

//                       letterSpacing: 0.7,

//                       color: active
//                         ? theme.colors.primary
//                         : theme.colors.textSecondary,

//                       textTransform:
//                         "uppercase",
//                     }}
//                   >
//                     {asset?.type ||
//                       "UNKNOWN"}
//                   </span>

//                   <span
//                     style={{
//                       width: 3,
//                       height: 3,

//                       borderRadius: "50%",

//                       background:
//                         theme.colors.textSecondary,

//                       opacity: 0.5,
//                     }}
//                   />

//                   <span
//                     style={{
//                       fontSize: 9,

//                       color:
//                         hasCoordinates
//                           ? theme.colors.success
//                           : theme.colors.textSecondary,

//                       fontWeight: 700,
//                     }}
//                   >
//                     {hasCoordinates
//                       ? "LOCATED"
//                       : "NO LOCATION"}
//                   </span>
//                 </div>
//               </div>

//               {/* STATUS */}

//               <div
//                 style={{
//                   flexShrink: 0,

//                   padding:
//                     "6px 9px",

//                   borderRadius: 20,

//                   fontSize: 9,

//                   fontWeight: 900,

//                   letterSpacing: 0.6,

//                   background:
//                     assetIsActive
//                       ? "rgba(34,197,94,.12)"
//                       : "rgba(239,68,68,.12)",

//                   border:
//                     assetIsActive
//                       ? "1px solid rgba(34,197,94,.28)"
//                       : "1px solid rgba(239,68,68,.28)",

//                   color:
//                     assetIsActive
//                       ? theme.colors.success
//                       : theme.colors.danger,
//                 }}
//               >
//                 {status}
//               </div>
//             </div>
//           );
//         })}
//       </div>
//     </>
//   )}
// </div>

//       {/* ========================================================
//           DETAILS
//       ======================================================== */}

//       {selectedAsset && (
//         <div
//           role="dialog"
//           aria-modal="true"
//           aria-label="Asset details"
//           onClick={() => setDetailsVisible(false)}
//           style={{
//             position: "fixed",
//             inset: 0,
//             zIndex: 100000,
//             display: "flex",
//             alignItems: "center",
//             justifyContent: "center",
//             padding: 24,
//             background:
//               theme.mode === "dark"
//                 ? "rgba(2, 8, 15, .58)"
//                 : "rgba(15, 23, 42, .22)",
//             backdropFilter: "blur(8px)",
//             WebkitBackdropFilter: "blur(8px)",
//             opacity: detailsVisible ? 1 : 0,
//             pointerEvents: detailsVisible ? "auto" : "none",
//             transition: "opacity .22s ease",
//           }}
//         >
//           <div
//             className="asset-details-scroll"
//             onClick={(event) => event.stopPropagation()}
//             style={{
//               width: "min(470px, calc(100vw - 36px))",
//               maxHeight: "min(760px, calc(100vh - 36px))",
//               overflowY: "auto",
//               padding: 16,
//               borderRadius: 22,
//               background:
//                 theme.mode === "dark"
//                   ? "linear-gradient(145deg, rgba(13, 24, 35, .92), rgba(8, 16, 25, .82))"
//                   : "linear-gradient(145deg, rgba(255,255,255,.90), rgba(241,248,250,.82))",
//               border: `1px solid ${theme.colors.primary}45`,
//               boxShadow:
//                 theme.mode === "dark"
//                   ? `0 24px 80px rgba(0,0,0,.58), 0 0 45px ${theme.colors.primary}12`
//                   : "0 24px 70px rgba(15,23,42,.22)",
//               backdropFilter: "blur(28px) saturate(145%)",
//               WebkitBackdropFilter: "blur(28px) saturate(145%)",
//               opacity: detailsVisible ? 1 : 0,
//               transform: detailsVisible
//                 ? "translateY(0) scale(1)"
//                 : "translateY(10px) scale(.98)",
//               transition:
//                 "opacity .22s ease, transform .22s ease",
//             }}
//           >
//           {/* POPUP HEADER */}
//           <div
//             style={{
//               display: "flex",
//               alignItems: "center",
//               justifyContent: "space-between",
//               marginBottom: 10,
//               padding: "2px 2px 0",
//             }}
//           >
//             <div
//               style={{
//                 fontSize: 10,
//                 fontWeight: 900,
//                 letterSpacing: 1.2,
//                 textTransform: "uppercase",
//                 color: theme.colors.textSecondary,
//               }}
//             >
//               Asset Details
//             </div>

//             <button
//               type="button"
//               aria-label="Close asset details"
//               onClick={() => setDetailsVisible(false)}
//               style={{
//                 width: 32,
//                 height: 32,
//                 display: "flex",
//                 alignItems: "center",
//                 justifyContent: "center",
//                 borderRadius: 10,
//                 border: `1px solid ${theme.colors.border}`,
//                 background: theme.colors.surfaceAlt,
//                 color: theme.colors.textSecondary,
//                 cursor: "pointer",
//                 transition: "all .18s ease",
//               }}
//               onMouseEnter={(event) => {
//                 event.currentTarget.style.color = theme.colors.primary;
//                 event.currentTarget.style.borderColor =
//                   `${theme.colors.primary}55`;
//                 event.currentTarget.style.background =
//                   `${theme.colors.primary}12`;
//               }}
//               onMouseLeave={(event) => {
//                 event.currentTarget.style.color =
//                   theme.colors.textSecondary;
//                 event.currentTarget.style.borderColor =
//                   theme.colors.border;
//                 event.currentTarget.style.background =
//                   theme.colors.surfaceAlt;
//               }}
//             >
//               <X size={16} />
//             </button>
//           </div>

//           {/* ====================================================
//               ASSET HERO CARD
//           ==================================================== */}

//           <div
//             style={{
//               position: "relative",

//               overflow: "hidden",

//               padding: 16,

//               borderRadius: 18,

//               background: `linear-gradient(
//                 135deg,
//                 ${theme.colors.primary}25,
//                 ${theme.colors.surfaceAlt}
//               )`,

//               border:
//                 `1px solid ${theme.colors.primary}35`,

//               backdropFilter:
//                 "blur(20px)",

//               boxShadow:
//                 theme.mode === "dark"
//                   ? `0 12px 35px ${theme.colors.primary}10`
//                   : "0 10px 25px rgba(0,0,0,.06)",
//             }}
//           >
//             {/* Decorative glow */}

//             <div
//               style={{
//                 position: "absolute",

//                 width: 130,
//                 height: 130,

//                 right: -65,
//                 top: -70,

//                 borderRadius: "50%",

//                 background:
//                   `${theme.colors.primary}12`,

//                 filter: "blur(5px)",

//                 pointerEvents: "none",
//               }}
//             />

//             <div
//               style={{
//                 display: "flex",

//                 alignItems: "center",

//                 gap: 12,

//                 position: "relative",

//                 zIndex: 1,
//               }}
//             >
//               {/* ANIMATED PIN */}

//               <div
//                 style={{
//                   position: "relative",

//                   width: 42,
//                   height: 42,

//                   display: "flex",

//                   alignItems: "center",

//                   justifyContent:
//                     "center",

//                   borderRadius: 13,

//                   background:
//                     `${theme.colors.primary}15`,

//                   border:
//                     `1px solid ${theme.colors.primary}45`,

//                   color:
//                     theme.colors.primary,

//                   flexShrink: 0,
//                 }}
//               >
//                 <div
//                   style={{
//                     position: "absolute",

//                     inset: 7,

//                     borderRadius: "50%",

//                     border:
//                       `1px solid ${theme.colors.primary}55`,

//                     animation:
//                       "assetPing 2s ease-out infinite",
//                   }}
//                 />

//                 <MapPin
//                   size={20}
//                   strokeWidth={2.5}
//                   style={{
//                     animation:
//                       "assetPinPulse 2s ease-in-out infinite",
//                   }}
//                 />
//               </div>

//               {/* NAME / ID */}

//               <div
//                 style={{
//                   minWidth: 0,
//                 }}
//               >
//                 <div
//                   style={{
//                     fontSize: 17,

//                     fontWeight: 900,

//                     color:
//                       theme.colors.textPrimary,

//                     overflow: "hidden",

//                     textOverflow:
//                       "ellipsis",

//                     whiteSpace:
//                       "nowrap",
//                   }}
//                 >
//                   {selectedAsset.name ||
//                     "Unnamed Asset"}
//                 </div>

//                 <div
//                   style={{
//                     marginTop: 4,

//                     fontSize: 9,

//                     color:
//                       theme.colors.textSecondary,

//                     wordBreak:
//                       "break-all",
//                   }}
//                 >
//                   ID:{" "}
//                   {selectedAsset.id ?? "--"}
//                 </div>
//               </div>
//             </div>

//             {/* COORDINATES */}

//             <div
//               style={{
//                 marginTop: 14,

//                 display: "flex",

//                 alignItems: "center",

//                 justifyContent:
//                   "space-between",

//                 padding: "8px 10px",

//                 borderRadius: 10,

//                 background:
//                   theme.mode === "dark"
//                     ? "rgba(0,0,0,.14)"
//                     : "rgba(255,255,255,.45)",

//                 border:
//                   `1px solid ${theme.colors.border}`,
//               }}
//             >
//               <div
//                 style={{
//                   display: "flex",

//                   alignItems: "center",

//                   gap: 6,
//                 }}
//               >
//                 <Crosshair
//                   size={12}
//                   color={
//                     theme.colors.primary
//                   }
//                 />

//                 <span
//                   style={{
//                     fontSize: 9,

//                     fontWeight: 800,

//                     color:
//                       theme.colors.textSecondary,
//                   }}
//                 >
//                   POSITION
//                 </span>
//               </div>

//               <span
//                 style={{
//                   fontSize: 9,

//                   fontWeight: 900,

//                   color:
//                     theme.colors.primary,
//                 }}
//               >
//                 {hasValidCoordinates(
//                   selectedAsset,
//                 )
//                   ? `${Number(
//                       selectedAsset.latitude,
//                     ).toFixed(4)}, ${Number(
//                       selectedAsset.longitude,
//                     ).toFixed(4)}`
//                   : "NO LOCATION"}
//               </span>
//             </div>

//             {/* FLY TO LOCATION ACTION */}
//             <button
//               type="button"
//               onClick={() => handleFlyToLocation(selectedAsset)}
//               disabled={!hasValidCoordinates(selectedAsset)}
//               title={
//                 hasValidCoordinates(selectedAsset)
//                   ? "Fly to this asset location on the map"
//                   : "This asset does not have valid coordinates"
//               }
//               style={{
//                 width: "100%",
//                 marginTop: 12,
//                 minHeight: 42,
//                 display: "flex",
//                 alignItems: "center",
//                 justifyContent: "center",
//                 gap: 9,
//                 borderRadius: 11,
//                 border: hasValidCoordinates(selectedAsset)
//                   ? `1px solid ${theme.colors.primary}65`
//                   : `1px solid ${theme.colors.border}`,
//                 background: hasValidCoordinates(selectedAsset)
//                   ? `linear-gradient(135deg, ${theme.colors.primary}28, ${theme.colors.primary}10)`
//                   : theme.colors.surfaceAlt,
//                 color: hasValidCoordinates(selectedAsset)
//                   ? theme.colors.primary
//                   : theme.colors.textSecondary,
//                 fontFamily: theme.typography.fontFamily,
//                 fontSize: 11,
//                 fontWeight: 900,
//                 letterSpacing: 0.8,
//                 textTransform: "uppercase",
//                 cursor: hasValidCoordinates(selectedAsset)
//                   ? "pointer"
//                   : "not-allowed",
//                 opacity: hasValidCoordinates(selectedAsset) ? 1 : 0.55,
//                 boxShadow: hasValidCoordinates(selectedAsset)
//                   ? `0 6px 18px ${theme.colors.primary}12`
//                   : "none",
//                 transition:
//                   "transform .18s ease, box-shadow .18s ease, border-color .18s ease, background .18s ease",
//               }}
//               onMouseEnter={(event) => {
//                 if (!hasValidCoordinates(selectedAsset)) return;

//                 event.currentTarget.style.transform = "translateY(-1px)";
//                 event.currentTarget.style.boxShadow =
//                   `0 9px 24px ${theme.colors.primary}22`;
//                 event.currentTarget.style.background =
//                   `linear-gradient(135deg, ${theme.colors.primary}35, ${theme.colors.primary}16)`;
//               }}
//               onMouseLeave={(event) => {
//                 event.currentTarget.style.transform = "translateY(0)";
//                 event.currentTarget.style.boxShadow =
//                   hasValidCoordinates(selectedAsset)
//                     ? `0 6px 18px ${theme.colors.primary}12`
//                     : "none";
//                 event.currentTarget.style.background =
//                   hasValidCoordinates(selectedAsset)
//                     ? `linear-gradient(135deg, ${theme.colors.primary}28, ${theme.colors.primary}10)`
//                     : theme.colors.surfaceAlt;
//               }}
//             >
//               <Navigation size={15} strokeWidth={2.5} />
//               <span>
//                 {hasValidCoordinates(selectedAsset)
//                   ? "Fly to Location"
//                   : "Location Unavailable"}
//               </span>
//             </button>
//           </div>

//           {/* ====================================================
//               ASSET INFORMATION TITLE
//           ==================================================== */}

//           <SectionTitle
//             title="ASSET INFORMATION"
//             theme={theme}
//             color={theme.colors.primary}
//           />

//           {/* ====================================================
//               INFORMATION ROWS
//           ==================================================== */}

//           <div
//             style={{
//               display: "flex",

//               flexDirection: "column",

//               gap: 7,
//             }}
//           >
//             <InfoRow
//               label="Type"
//               value={selectedAsset.type}
//               theme={theme}
//             />

//             <InfoRow
//               label="Status"
//               value={selectedAsset.status}
//               theme={theme}
//               valueColor={
//                 isActive
//                   ? theme.colors.success
//                   : theme.colors.danger
//               }
//             />

//             <InfoRow
//               label="Latitude"
//               value={formatNumber(
//                 selectedAsset.latitude,
//                 5,
//               )}
//               theme={theme}
//             />

//             <InfoRow
//               label="Longitude"
//               value={formatNumber(
//                 selectedAsset.longitude,
//                 5,
//               )}
//               theme={theme}
//             />

//             <InfoRow
//               label="Height"
//               value={formatWithUnit(
//                 selectedAsset.height_m,
//                 "m",
//               )}
//               theme={theme}
//             />

//             <InfoRow
//               label="Range"
//               value={formatWithUnit(
//                 selectedAsset.range_m,
//                 "m",
//               )}
//               theme={theme}
//             />

//             <InfoRow
//               label="Bearing"
//               value={formatWithUnit(
//                 selectedAsset.bearing_deg,
//                 "°",
//               )}
//               theme={theme}
//             />
//           </div>

//           {/* ====================================================
//               NODE HEALTH
//           ==================================================== */}

//           {nodeHealth && (
//             <>
//               <SectionTitle
//                 title="NODE HEALTH"
//                 theme={theme}
//                 color={theme.colors.success}
//               />

//               <div
//                 style={{
//                   padding: 13,

//                   borderRadius: 15,

//                   background:
//                     `${theme.colors.primary}0c`,

//                   border:
//                     `1px solid ${theme.colors.primary}30`,

//                   backdropFilter:
//                     "blur(15px)",
//                 }}
//               >
//                 {/* CONNECTION */}

//                 <div
//                   style={{
//                     display: "flex",

//                     alignItems: "center",

//                     justifyContent:
//                       "space-between",

//                     marginBottom: 10,
//                   }}
//                 >
//                   <div
//                     style={{
//                       display: "flex",

//                       alignItems: "center",

//                       gap: 7,
//                     }}
//                   >
//                     <CheckCircle2
//                       size={14}
//                       color={
//                         nodeHealth.online
//                           ? theme.colors.success
//                           : theme.colors.danger
//                       }
//                     />

//                     <span
//                       style={{
//                         fontSize: 11,

//                         color:
//                           theme.colors.textSecondary,

//                         fontWeight: 700,
//                       }}
//                     >
//                       Connection
//                     </span>
//                   </div>

//                   <span
//                     style={{
//                       fontSize: 10,

//                       fontWeight: 900,

//                       color:
//                         nodeHealth.online
//                           ? theme.colors.success
//                           : theme.colors.danger,
//                     }}
//                   >
//                     {nodeHealth.online
//                       ? "ONLINE"
//                       : "OFFLINE"}
//                   </span>
//                 </div>

//                 <HealthRow
//                   label="CPU"
//                   value={
//                     nodeHealth.metrics
//                       ?.cpu !== undefined
//                       ? `${nodeHealth.metrics.cpu}%`
//                       : "--"
//                   }
//                   theme={theme}
//                 />

//                 <HealthRow
//                   label="Temperature"
//                   value={
//                     nodeHealth.metrics
//                       ?.temperature_c !==
//                     undefined
//                       ? `${nodeHealth.metrics.temperature_c}°C`
//                       : "--"
//                   }
//                   theme={theme}
//                 />
//               </div>
//             </>
//           )}
//           </div>
//         </div>
//       )}
//     </div>
//   );
// }

// /* ============================================================
//    SECTION TITLE
// ============================================================ */

// function SectionTitle({
//   title,
//   theme,
//   color,
// }: {
//   title: string;
//   theme: any;
//   color: string;
// }) {
//   return (
//     <div
//       style={{
//         marginTop: 18,

//         marginBottom: 10,

//         display: "flex",

//         alignItems: "center",

//         gap: 8,
//       }}
//     >
//       <div
//         style={{
//           width: 3,

//           height: 15,

//           borderRadius: 5,

//           background: color,

//           boxShadow: `0 0 8px ${color}`,
//         }}
//       />

//       <div
//         style={{
//           fontSize: 10,

//           fontWeight: 900,

//           letterSpacing: 1.2,

//           color,
//         }}
//       >
//         {title}
//       </div>
//     </div>
//   );
// }

// /* ============================================================
//    INFO ROW
// ============================================================ */

// function InfoRow({
//   label,
//   value,
//   theme,
//   valueColor,
// }: {
//   label: string;
//   value: any;
//   theme: any;
//   valueColor?: string;
// }) {
//   return (
//     <div
//       className="asset-info-row"
//       style={{
//         display: "grid",

//         gridTemplateColumns:
//           "105px minmax(0, 1fr)",

//         alignItems: "center",

//         minHeight: 48,

//         padding: "10px 13px",

//         borderRadius: 12,

//         background:
//           theme.colors.surfaceAlt,

//         border:
//           `1px solid ${theme.colors.border}`,

//         transition:
//           "transform .18s ease, border-color .18s ease",

//         gap: 10,
//       }}
//     >
//       <div
//         style={{
//           fontSize: 11,

//           color:
//             theme.colors.textSecondary,

//           fontWeight: 800,

//           letterSpacing: 0.3,

//           whiteSpace: "nowrap",
//         }}
//       >
//         {label}
//       </div>

//       <div
//         style={{
//           textAlign: "right",

//           fontWeight: 900,

//           fontSize: 12,

//           lineHeight: 1.3,

//           color:
//             valueColor ??
//             theme.colors.textPrimary,

//           overflow: "hidden",

//           textOverflow:
//             "ellipsis",

//           whiteSpace:
//             "nowrap",
//         }}
//       >
//         {value !== null &&
//         value !== undefined &&
//         value !== ""
//           ? String(value)
//           : "--"}
//       </div>
//     </div>
//   );
// }

// /* ============================================================
//    HEALTH ROW
// ============================================================ */

// function HealthRow({
//   label,
//   value,
//   theme,
// }: {
//   label: string;
//   value: any;
//   theme: any;
// }) {
//   return (
//     <div
//       style={{
//         display: "flex",

//         alignItems: "center",

//         justifyContent:
//           "space-between",

//         padding: "7px 0",

//         borderTop:
//           `1px solid ${theme.colors.border}`,
//       }}
//     >
//       <span
//         style={{
//           fontSize: 10,

//           color:
//             theme.colors.textSecondary,

//           fontWeight: 700,
//         }}
//       >
//         {label}
//       </span>

//       <span
//         style={{
//           fontSize: 10,

//           color:
//             theme.colors.textPrimary,

//           fontWeight: 900,
//         }}
//       >
//         {value ?? "--"}
//       </span>
//     </div>
//   );
// }

// /* ============================================================
//    HELPERS
// ============================================================ */

// function hasValidCoordinates(
//   asset: any,
// ): boolean {
//   if (!asset) {
//     return false;
//   }

//   const latitude = Number(
//     asset.latitude,
//   );

//   const longitude = Number(
//     asset.longitude,
//   );

//   return (
//     Number.isFinite(latitude) &&
//     Number.isFinite(longitude)
//   );
// }

// function formatNumber(
//   value: any,
//   decimals: number,
// ): string {
//   const number = Number(value);

//   if (!Number.isFinite(number)) {
//     return "--";
//   }

//   return number.toFixed(decimals);
// }

// function formatWithUnit(
//   value: any,
//   unit: string,
// ): string {
//   if (
//     value === null ||
//     value === undefined ||
//     value === ""
//   ) {
//     return "--";
//   }

//   return `${value} ${unit}`;
// }



import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Crosshair,
  MapPin,
  Radio,
  Satellite,
  Navigation,
  X,
  Search,
  ChevronDown,
  RotateCcw,
  Map,
} from "lucide-react";
import { useTheme } from "../../context/ThemeContext";

/* ============================================================
   TYPES
============================================================ */

interface Props {
  /**
   * Pass the COMPLETE assets array here.
   *
   * This component now owns:
   * - Asset search
   * - Asset type filtering
   * - Asset status filtering
   * - Location filtering
   * - Radius filtering
   * - Only located filtering
   */
  assets: any[];

  selectedAssetId: string | null;

  setSelectedAssetId: (id: string) => void;

  /**
   * Called when an asset is selected.
   * Parent owns the actual Leaflet map and flyTo logic.
   */
  onAssetClick?: (asset: any) => void;

  /**
   * Node health information.
   */
  nodeHealthList: any[];

  /**
   * Existing props kept intentionally so your parent
   * does not need to change immediately.
   */
  jammerLifecycleByAssetId?: Record<string, string>;
  jammerTreeControlByAssetId?: Record<string, any>;
  setJammerTreeControlField?: any;
  handleJammerToggle?: any;
}

/* ============================================================
   COMPONENT
============================================================ */

export default function AssetDetailsPanel({
  assets,
  selectedAssetId,
  setSelectedAssetId,
  onAssetClick,
  nodeHealthList,
}: Props) {
  const { theme } = useTheme();

  /* ==========================================================
     PANEL STATE
  ========================================================== */

  const [detailsVisible, setDetailsVisible] = useState(true);
  const [assetListVisible, setAssetListVisible] = useState(true);

  /* ==========================================================
     FILTER STATE
  ========================================================== */

  const [searchText, setSearchText] = useState("");

  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);

  const [selectedStatuses, setSelectedStatuses] = useState<string[]>(
    [],
  );

  const [onlyLocatedAssets, setOnlyLocatedAssets] =
    useState(false);

  const [latitude, setLatitude] = useState("");

  const [longitude, setLongitude] = useState("");

  const [radius, setRadius] = useState("");

  const [filterOpen, setFilterOpen] = useState(true);

  /* ==========================================================
     SAFE ASSET LIST
  ========================================================== */

  const allAssets = useMemo(() => {
    return Array.isArray(assets) ? assets : [];
  }, [assets]);

  /* ==========================================================
     ASSET TYPES
  ========================================================== */

  const assetTypes = useMemo(() => {
    const types = new Set<string>();

    allAssets.forEach((asset) => {
      const type = String(
        asset?.type ?? "UNKNOWN",
      )
        .trim()
        .toUpperCase();

      types.add(type || "UNKNOWN");
    });

    return Array.from(types).sort();
  }, [allAssets]);

  /* ==========================================================
     ASSET STATUSES
  ========================================================== */

  const assetStatuses = useMemo(() => {
    const statuses = new Set<string>();

    allAssets.forEach((asset) => {
      const status = String(
        asset?.status ?? "UNKNOWN",
      )
        .trim()
        .toUpperCase();

      statuses.add(status || "UNKNOWN");
    });

    return Array.from(statuses).sort();
  }, [allAssets]);

  /* ==========================================================
     DEFAULT FILTER SELECTION
     
     IMPORTANT:
     Initially ALL types and statuses are selected.
  ========================================================== */

  useEffect(() => {
    setSelectedTypes((previous) => {
      if (previous.length === 0 && assetTypes.length > 0) {
        return assetTypes;
      }

      const validTypes = previous.filter((type) =>
        assetTypes.includes(type),
      );

      return validTypes.length === 0 && assetTypes.length > 0
        ? assetTypes
        : validTypes;
    });
  }, [assetTypes]);

  useEffect(() => {
    setSelectedStatuses((previous) => {
      if (
        previous.length === 0 &&
        assetStatuses.length > 0
      ) {
        return assetStatuses;
      }

      const validStatuses = previous.filter((status) =>
        assetStatuses.includes(status),
      );

      return validStatuses.length === 0 &&
        assetStatuses.length > 0
        ? assetStatuses
        : validStatuses;
    });
  }, [assetStatuses]);

  /* ==========================================================
     DISTANCE HELPER
     
     Calculates distance between:
       filter latitude/longitude
       and asset latitude/longitude
     
     Returns KM.
  ========================================================== */

  const getDistanceKm = (
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number,
  ) => {
    const earthRadiusKm = 6371;

    const dLat =
      ((lat2 - lat1) * Math.PI) / 180;

    const dLon =
      ((lon2 - lon1) * Math.PI) / 180;

    const a =
      Math.sin(dLat / 2) *
        Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);

    const c =
      2 *
      Math.atan2(
        Math.sqrt(a),
        Math.sqrt(1 - a),
      );

    return earthRadiusKm * c;
  };

  /* ==========================================================
     LOCATION FILTER VALIDATION
  ========================================================== */

  const hasLocationSearch =
    latitude.trim() !== "" ||
    longitude.trim() !== "" ||
    radius.trim() !== "";

  const parsedLatitude = Number(latitude);
  const parsedLongitude = Number(longitude);

  const parsedRadius =
    radius.trim() === ""
      ? 5
      : Number(radius);

  const locationFilterValid =
    Number.isFinite(parsedLatitude) &&
    Number.isFinite(parsedLongitude) &&
    Number.isFinite(parsedRadius) &&
    parsedRadius >= 0;

  /* ==========================================================
     MAIN FILTER
     
     THIS IS THE ONLY filteredAssets.
     
     Order:
       1. Search
       2. Type
       3. Status
       4. Coordinates
       5. Radius
  ========================================================== */

  const filteredAssets = useMemo(() => {
    const normalizedSearch =
      searchText.trim().toLowerCase();

    return allAssets.filter((asset) => {
      /* ------------------------------------------------------
         SEARCH
      ------------------------------------------------------ */

      if (normalizedSearch) {
        const name = String(
          asset?.name ?? "",
        ).toLowerCase();

        const id = String(
          asset?.id ?? "",
        ).toLowerCase();

        const type = String(
          asset?.type ?? "",
        ).toLowerCase();

        const status = String(
          asset?.status ?? "",
        ).toLowerCase();

        const matchesSearch =
          name.includes(normalizedSearch) ||
          id.includes(normalizedSearch) ||
          type.includes(normalizedSearch) ||
          status.includes(normalizedSearch);

        if (!matchesSearch) {
          return false;
        }
      }

      /* ------------------------------------------------------
         TYPE
      ------------------------------------------------------ */

      const typeKey = String(
        asset?.type ?? "UNKNOWN",
      )
        .trim()
        .toUpperCase();

      if (
        selectedTypes.length > 0 &&
        !selectedTypes.includes(typeKey)
      ) {
        return false;
      }

      /* ------------------------------------------------------
         STATUS
      ------------------------------------------------------ */

      const statusKey = String(
        asset?.status ?? "UNKNOWN",
      )
        .trim()
        .toUpperCase();

      if (
        selectedStatuses.length > 0 &&
        !selectedStatuses.includes(statusKey)
      ) {
        return false;
      }

      /* ------------------------------------------------------
         COORDINATES
      ------------------------------------------------------ */

      const assetLatitude = Number(
        asset?.latitude,
      );

      const assetLongitude = Number(
        asset?.longitude,
      );

      const hasCoordinates =
        Number.isFinite(assetLatitude) &&
        Number.isFinite(assetLongitude);

      if (
        onlyLocatedAssets &&
        !hasCoordinates
      ) {
        return false;
      }

      /* ------------------------------------------------------
         LOCATION / RADIUS
         
         If user enters location:
         - empty radius = 5 KM
         - asset must be inside radius
      ------------------------------------------------------ */

      if (hasLocationSearch) {
        if (!locationFilterValid) {
          return false;
        }

        if (!hasCoordinates) {
          return false;
        }

        const distance = getDistanceKm(
          parsedLatitude,
          parsedLongitude,
          assetLatitude,
          assetLongitude,
        );

        if (distance > parsedRadius) {
          return false;
        }
      }

      return true;
    });
  }, [
    allAssets,
    searchText,
    selectedTypes,
    selectedStatuses,
    onlyLocatedAssets,
    latitude,
    longitude,
    radius,
    hasLocationSearch,
    locationFilterValid,
    parsedLatitude,
    parsedLongitude,
    parsedRadius,
  ]);

  /* ==========================================================
     RESET FILTERS
  ========================================================== */

  const resetFilters = () => {
    setSearchText("");

    setSelectedTypes(assetTypes);

    setSelectedStatuses(assetStatuses);

    setOnlyLocatedAssets(false);

    setLatitude("");

    setLongitude("");

    setRadius("");
  };

  /* ==========================================================
     SELECT ALL TYPES
  ========================================================== */

  const selectAllTypes = () => {
    setSelectedTypes(assetTypes);
  };

  /* ==========================================================
     CLEAR TYPES
  ========================================================== */

  const clearTypes = () => {
    setSelectedTypes([]);
  };

  /* ==========================================================
     SELECT ALL STATUSES
  ========================================================== */

  const selectAllStatuses = () => {
    setSelectedStatuses(assetStatuses);
  };

  /* ==========================================================
     CLEAR STATUSES
  ========================================================== */

  const clearStatuses = () => {
    setSelectedStatuses([]);
  };

  /* ==========================================================
     TOGGLE TYPE
  ========================================================== */

  const toggleType = (type: string) => {
    setSelectedTypes((previous) => {
      if (previous.includes(type)) {
        return previous.filter(
          (item) => item !== type,
        );
      }

      return [...previous, type];
    });
  };

  /* ==========================================================
     TOGGLE STATUS
  ========================================================== */

  const toggleStatus = (status: string) => {
    setSelectedStatuses((previous) => {
      if (previous.includes(status)) {
        return previous.filter(
          (item) => item !== status,
        );
      }

      return [...previous, status];
    });
  };

  /* ==========================================================
     SELECTED ASSET
  ========================================================== */

  const selectedAsset = useMemo(() => {
    if (filteredAssets.length === 0) {
      return null;
    }

    const matchingAsset =
      filteredAssets.find(
        (asset) =>
          String(asset?.id) ===
          String(selectedAssetId),
      );

    return (
      matchingAsset ??
      filteredAssets[0]
    );
  }, [
    filteredAssets,
    selectedAssetId,
  ]);

  /* ==========================================================
     KEEP SELECTED ASSET IN SYNC WITH FILTER
  ========================================================== */

  useEffect(() => {
    if (filteredAssets.length === 0) {
      return;
    }

    const selectedStillVisible =
      filteredAssets.some(
        (asset) =>
          String(asset?.id) ===
          String(selectedAssetId),
      );

    if (
      !selectedStillVisible &&
      selectedAsset?.id != null
    ) {
      setSelectedAssetId(
        String(selectedAsset.id),
      );
    }
  }, [
    filteredAssets,
    selectedAssetId,
    selectedAsset,
    setSelectedAssetId,
  ]);

  /* ==========================================================
     NODE HEALTH
  ========================================================== */

  const nodeHealth = useMemo(() => {
    if (!selectedAsset) {
      return null;
    }

    if (!Array.isArray(nodeHealthList)) {
      return null;
    }

    const assetName = String(
      selectedAsset.name ?? "",
    )
      .trim()
      .toLowerCase();

    if (!assetName) {
      return null;
    }

    return (
      nodeHealthList.find((node) => {
        const sourceNode = String(
          node?.source_node ?? "",
        )
          .trim()
          .toLowerCase();

        return (
          sourceNode === assetName ||
          sourceNode.includes(assetName)
        );
      }) ?? null
    );
  }, [
    selectedAsset,
    nodeHealthList,
  ]);

  /* ==========================================================
     SELECTED ASSET ANIMATION
  ========================================================== */

  useEffect(() => {
    if (!selectedAsset) {
      return;
    }

    setDetailsVisible(false);

    const timer = window.setTimeout(() => {
      setDetailsVisible(true);
    }, 80);

    return () => {
      window.clearTimeout(timer);
    };
  }, [selectedAsset?.id]);

  /* ==========================================================
     ASSET SELECTION
  ========================================================== */

  const handleAssetSelect = (
    asset: any,
  ) => {
    if (!asset?.id) {
      return;
    }

    const assetId = String(asset.id);

    setSelectedAssetId(assetId);

    const assetLatitude = Number(
      asset.latitude,
    );

    const assetLongitude = Number(
      asset.longitude,
    );

    const hasCoordinates =
      Number.isFinite(assetLatitude) &&
      Number.isFinite(assetLongitude);

    if (hasCoordinates) {
      onAssetClick?.({
        ...asset,
        latitude: assetLatitude,
        longitude: assetLongitude,
      });

      return;
    }

    onAssetClick?.(asset);
  };

  /* ==========================================================
     FLY TO LOCATION
  ========================================================== */

  const handleFlyToLocation = (
    asset: any,
  ) => {
    if (
      !asset?.id ||
      !hasValidCoordinates(asset)
    ) {
      return;
    }

    const assetLatitude = Number(
      asset.latitude,
    );

    const assetLongitude = Number(
      asset.longitude,
    );

    setSelectedAssetId(
      String(asset.id),
    );

    onAssetClick?.({
      ...asset,
      latitude: assetLatitude,
      longitude: assetLongitude,
    });
  };

  /* ==========================================================
     STATUS
  ========================================================== */

  const selectedStatus = String(
    selectedAsset?.status ??
      "UNKNOWN",
  ).toUpperCase();

  const isActive =
    selectedStatus === "ACTIVE";

  const isOnline = nodeHealth
    ? Boolean(nodeHealth.online)
    : isActive;

  /* ==========================================================
     MAIN PANEL
  ========================================================== */

  return (
    <div
      style={{
        width: 360,
        height: "100%",

        display: "flex",
        flexDirection: "column",

        background:
          theme.colors.surface,

        backdropFilter:
          "blur(25px)",

        WebkitBackdropFilter:
          "blur(25px)",

        borderLeft:
          `1px solid ${theme.colors.border}`,

        fontFamily:
          theme.typography.fontFamily,

        color:
          theme.colors.textPrimary,

        boxShadow:
          theme.mode === "dark"
            ? "0 12px 40px rgba(0,0,0,.35)"
            : "0 10px 25px rgba(0,0,0,.08)",

        overflow: "hidden",

        transition:
          "all .3s ease",
      }}
    >
      {/* ======================================================
          STYLES
      ====================================================== */}

      <style>
        {`
          @keyframes assetPanelFade {
            from {
              opacity: 0;
              transform: translateY(8px);
            }

            to {
              opacity: 1;
              transform: translateY(0);
            }
          }

          @keyframes assetPinPulse {
            0% {
              transform: scale(.8);
              opacity: .45;
            }

            50% {
              transform: scale(1);
              opacity: 1;
            }

            100% {
              transform: scale(.8);
              opacity: .45;
            }
          }

          @keyframes assetPing {
            0% {
              transform: scale(.7);
              opacity: .8;
            }

            80% {
              transform: scale(1.6);
              opacity: 0;
            }

            100% {
              opacity: 0;
            }
          }

          .asset-details-scroll::-webkit-scrollbar,
          .asset-list-scroll::-webkit-scrollbar,
          .asset-filter-scroll::-webkit-scrollbar {
            width: 4px;
          }

          .asset-details-scroll::-webkit-scrollbar-thumb,
          .asset-list-scroll::-webkit-scrollbar-thumb,
          .asset-filter-scroll::-webkit-scrollbar-thumb {
            background: ${theme.colors.primary}35;
            border-radius: 10px;
          }

          .asset-details-scroll::-webkit-scrollbar-track,
          .asset-list-scroll::-webkit-scrollbar-track,
          .asset-filter-scroll::-webkit-scrollbar-track {
            background: transparent;
          }

          .asset-list-item:hover {
            transform: translateX(-2px);
            border-color: ${theme.colors.primary}55 !important;
          }

          .asset-info-row:hover {
            border-color: ${theme.colors.primary}45 !important;
            transform: translateY(-1px);
          }

          .asset-filter-checkbox {
            accent-color: ${theme.colors.primary};
          }
        `}
      </style>

      {/* ======================================================
          HEADER
      ====================================================== */}

      <div
        style={{
          padding:
            "17px 17px 15px",

          background:
            `linear-gradient(
              135deg,
              ${theme.colors.primary}22,
              ${theme.colors.surface}
            )`,

          borderBottom:
            `1px solid ${theme.colors.border}`,

          position: "relative",

          overflow: "hidden",

          flexShrink: 0,
        }}
      >
        <div
          style={{
            position: "absolute",

            width: 100,
            height: 100,

            right: -35,
            top: -45,

            borderRadius: "50%",

            background:
              `${theme.colors.primary}12`,

            filter: "blur(5px)",

            pointerEvents: "none",
          }}
        />

        <div
          style={{
            display: "flex",

            alignItems: "center",

            justifyContent:
              "space-between",

            position: "relative",

            zIndex: 1,
          }}
        >
          <div
            style={{
              display: "flex",

              alignItems: "center",

              gap: 11,
            }}
          >
            <div
              style={{
                width: 38,
                height: 38,

                borderRadius: 12,

                display: "flex",

                alignItems: "center",

                justifyContent:
                  "center",

                background:
                  `${theme.colors.primary}15`,

                border:
                  `1px solid ${theme.colors.primary}35`,

                color:
                  theme.colors.primary,
              }}
            >
              <Activity size={19} />
            </div>

            <div>
              <div
                style={{
                  fontSize: 17,

                  fontWeight: 900,

                  color:
                    theme.colors.textPrimary,

                  letterSpacing: 0.2,
                }}
              >
                Asset Details
              </div>

              <div
                style={{
                  fontSize: 10,

                  marginTop: 3,

                  color:
                    theme.colors.textSecondary,

                  letterSpacing: 0.7,

                  textTransform:
                    "uppercase",
                }}
              >
                Filtered Asset Registry
              </div>
            </div>
          </div>

          <div
            style={{
              display: "flex",

              alignItems: "center",

              gap: 7,

              padding:
                "6px 10px",

              borderRadius: 30,

              background: isOnline
                ? "rgba(34,197,94,.10)"
                : "rgba(239,68,68,.10)",

              border: isOnline
                ? "1px solid rgba(34,197,94,.28)"
                : "1px solid rgba(239,68,68,.28)",

              color: isOnline
                ? theme.colors.success
                : theme.colors.danger,

              fontSize: 9,

              fontWeight: 900,

              letterSpacing: 0.8,
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,

                borderRadius: "50%",

                background: isOnline
                  ? theme.colors.success
                  : theme.colors.danger,

                boxShadow: isOnline
                  ? `0 0 8px ${theme.colors.success}`
                  : `0 0 8px ${theme.colors.danger}`,
              }}
            />

            {isOnline
              ? "ONLINE"
              : "OFFLINE"}
          </div>
        </div>
      </div>

      {/* ======================================================
          BUILT-IN ASSET FILTER
      ====================================================== */}

      <div
        style={{
          flexShrink: 0,

          borderBottom:
            `1px solid ${theme.colors.border}`,

          background:
            theme.colors.surface,
        }}
      >
        {/* FILTER HEADER */}

        <button
          type="button"
          onClick={() =>
            setFilterOpen(
              (previous) => !previous,
            )
          }
          style={{
            width: "100%",

            minHeight: 48,

            display: "flex",

            alignItems: "center",

            justifyContent:
              "space-between",

            padding:
              "10px 16px",

            border: "none",

            background:
              "transparent",

            color:
              theme.colors.textPrimary,

            cursor: "pointer",

            fontFamily:
              theme.typography.fontFamily,
          }}
        >
          <div
            style={{
              display: "flex",

              alignItems: "center",

              gap: 9,
            }}
          >
            <Crosshair
              size={15}
              color={
                theme.colors.primary
              }
            />

            <span
              style={{
                fontSize: 12,

                fontWeight: 900,

                letterSpacing: 0.9,
              }}
            >
              ASSET FILTER
            </span>

            <span
              style={{
                minWidth: 24,
                height: 20,

                padding:
                  "0 6px",

                display: "flex",

                alignItems: "center",

                justifyContent:
                  "center",

                borderRadius: 20,

                background:
                  `${theme.colors.primary}12`,

                border:
                  `1px solid ${theme.colors.primary}30`,

                color:
                  theme.colors.primary,

                fontSize: 9,

                fontWeight: 900,
              }}
            >
              {filteredAssets.length}
            </span>
          </div>

          <ChevronDown
            size={17}
            style={{
              transform:
                filterOpen
                  ? "rotate(0deg)"
                  : "rotate(-90deg)",

              transition:
                "transform .2s ease",
            }}
          />
        </button>

        {filterOpen && (
          <div
            className="asset-filter-scroll"
            style={{
              maxHeight: 390,

              overflowY: "auto",

              padding:
                "0 14px 14px",
            }}
          >
            {/* ==================================================
                SEARCH
            ================================================== */}

            <div
              style={{
                position: "relative",

                marginBottom: 12,
              }}
            >
              <Search
                size={15}
                style={{
                  position:
                    "absolute",

                  left: 11,

                  top: "50%",

                  transform:
                    "translateY(-50%)",

                  color:
                    theme.colors.textSecondary,
                }}
              />

              <input
                type="text"
                value={searchText}
                onChange={(event) =>
                  setSearchText(
                    event.target.value,
                  )
                }
                placeholder="Search asset, ID, type..."
                style={{
                  width: "100%",

                  height: 38,

                  boxSizing:
                    "border-box",

                  padding:
                    "0 12px 0 34px",

                  borderRadius: 10,

                  border:
                    `1px solid ${theme.colors.border}`,

                  outline: "none",

                  background:
                    theme.colors.surfaceAlt,

                  color:
                    theme.colors.textPrimary,

                  fontFamily:
                    theme.typography.fontFamily,

                  fontSize: 11,

                  fontWeight: 700,
                }}
              />
            </div>

            {/* ==================================================
                TYPE FILTER
            ================================================== */}

            <FilterGroup
              title="ASSET TYPES"
              theme={theme}
              onSelectAll={
                selectAllTypes
              }
              onClear={
                clearTypes
              }
              allSelected={
                assetTypes.length > 0 &&
                selectedTypes.length ===
                  assetTypes.length
              }
            >
              {assetTypes.map(
                (type) => (
                  <FilterCheckbox
                    key={type}
                    label={type}
                    checked={selectedTypes.includes(
                      type,
                    )}
                    onChange={() =>
                      toggleType(type)
                    }
                    theme={theme}
                  />
                ),
              )}
            </FilterGroup>

            {/* ==================================================
                STATUS FILTER
            ================================================== */}

            <FilterGroup
              title="ASSET STATUS"
              theme={theme}
              onSelectAll={
                selectAllStatuses
              }
              onClear={
                clearStatuses
              }
              allSelected={
                assetStatuses.length > 0 &&
                selectedStatuses.length ===
                  assetStatuses.length
              }
            >
              {assetStatuses.map(
                (status) => (
                  <FilterCheckbox
                    key={status}
                    label={status}
                    checked={selectedStatuses.includes(
                      status,
                    )}
                    onChange={() =>
                      toggleStatus(
                        status,
                      )
                    }
                    theme={theme}
                  />
                ),
              )}
            </FilterGroup>

            {/* ==================================================
                LOCATION FILTER
            ================================================== */}

            <div
              style={{
                marginTop: 12,

                padding: 12,

                borderRadius: 12,

                background:
                  theme.colors.surfaceAlt,

                border:
                  `1px solid ${theme.colors.border}`,
              }}
            >
              <div
                style={{
                  display: "flex",

                  alignItems: "center",

                  gap: 7,

                  marginBottom: 10,
                }}
              >
                <Map
                  size={14}
                  color={
                    theme.colors.primary
                  }
                />

                <span
                  style={{
                    fontSize: 10,

                    fontWeight: 900,

                    letterSpacing: 0.8,

                    color:
                      theme.colors.textPrimary,
                  }}
                >
                  LOCATION SEARCH
                </span>
              </div>

              <div
                style={{
                  display: "grid",

                  gridTemplateColumns:
                    "1fr 1fr",

                  gap: 8,
                }}
              >
                <FilterInput
                  value={latitude}
                  onChange={setLatitude}
                  placeholder="Latitude"
                  theme={theme}
                />

                <FilterInput
                  value={longitude}
                  onChange={setLongitude}
                  placeholder="Longitude"
                  theme={theme}
                />
              </div>

              <div
                style={{
                  display: "grid",

                  gridTemplateColumns:
                    "1fr auto",

                  gap: 8,

                  marginTop: 8,
                }}
              >
                <FilterInput
                  value={radius}
                  onChange={setRadius}
                  placeholder="Radius in KM"
                  type="number"
                  theme={theme}
                />

                <div
                  style={{
                    minWidth: 90,

                    display: "flex",

                    alignItems: "center",

                    justifyContent:
                      "center",

                    padding:
                      "0 8px",

                    borderRadius: 9,

                    background:
                      `${theme.colors.primary}10`,

                    border:
                      `1px solid ${theme.colors.primary}25`,

                    color:
                      theme.colors.primary,

                    fontSize: 9,

                    fontWeight: 900,
                  }}
                >
                  {radius.trim()
                    ? `${radius} KM`
                    : "DEFAULT 5 KM"}
                </div>
              </div>

              {hasLocationSearch &&
                !locationFilterValid && (
                  <div
                    style={{
                      marginTop: 7,

                      fontSize: 9,

                      color:
                        theme.colors.danger,

                      lineHeight: 1.4,
                    }}
                  >
                    Enter valid latitude,
                    longitude and radius.
                    Empty radius uses 5 KM.
                  </div>
                )}
            </div>

            {/* ==================================================
                ONLY LOCATED
            ================================================== */}

            <label
              style={{
                display: "flex",

                alignItems: "center",

                gap: 9,

                marginTop: 11,

                padding:
                  "9px 10px",

                borderRadius: 10,

                background:
                  theme.colors.surfaceAlt,

                border:
                  `1px solid ${theme.colors.border}`,

                cursor: "pointer",
              }}
            >
              <input
                className="asset-filter-checkbox"
                type="checkbox"
                checked={
                  onlyLocatedAssets
                }
                onChange={(event) =>
                  setOnlyLocatedAssets(
                    event.target.checked,
                  )
                }
                style={{
                  width: 15,
                  height: 15,

                  cursor:
                    "pointer",
                }}
              />

              <div>
                <div
                  style={{
                    fontSize: 10,

                    fontWeight: 900,

                    color:
                      theme.colors.textPrimary,
                  }}
                >
                  ONLY ASSETS WITH COORDINATES
                </div>

                <div
                  style={{
                    marginTop: 2,

                    fontSize: 8,

                    color:
                      theme.colors.textSecondary,
                  }}
                >
                  Hide assets without a valid
                  location.
                </div>
              </div>
            </label>

            {/* ==================================================
                FILTER FOOTER
            ================================================== */}

            <div
              style={{
                display: "flex",

                alignItems: "center",

                justifyContent:
                  "space-between",

                marginTop: 11,
              }}
            >
              <div
                style={{
                  fontSize: 9,

                  color:
                    theme.colors.textSecondary,

                  fontWeight: 700,
                }}
              >
                Showing{" "}
                <strong
                  style={{
                    color:
                      theme.colors.primary,
                  }}
                >
                  {filteredAssets.length}
                </strong>{" "}
                of{" "}
                {allAssets.length}
              </div>

              <button
                type="button"
                onClick={
                  resetFilters
                }
                style={{
                  display: "flex",

                  alignItems: "center",

                  gap: 5,

                  padding:
                    "7px 10px",

                  borderRadius: 8,

                  border:
                    `1px solid ${theme.colors.border}`,

                  background:
                    theme.colors.surfaceAlt,

                  color:
                    theme.colors.textSecondary,

                  cursor: "pointer",

                  fontFamily:
                    theme.typography.fontFamily,

                  fontSize: 9,

                  fontWeight: 900,
                }}
              >
                <RotateCcw
                  size={11}
                />

                RESET
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ======================================================
          ASSET LIST
      ====================================================== */}

      <div
        style={{
          flex: assetListVisible
            ? 1
            : "0 0 auto",

          minHeight: 0,

          display: "flex",

          flexDirection:
            "column",

          padding:
            "18px 16px",

          borderBottom:
            `1px solid ${theme.colors.border}`,

          background:
            theme.colors.surface,

          transition:
            "flex .25s ease, padding .25s ease",
        }}
      >
        {/* LIST HEADER */}

        <div
          style={{
            display: "flex",

            alignItems: "center",

            justifyContent:
              "space-between",

            marginBottom:
              assetListVisible
                ? 14
                : 0,
          }}
        >
          <div
            style={{
              display: "flex",

              alignItems: "center",

              gap: 9,
            }}
          >
            <div
              style={{
                width: 4,
                height: 18,

                borderRadius: 5,

                background:
                  theme.colors.primary,

                boxShadow:
                  `0 0 10px ${theme.colors.primary}`,
              }}
            />

            <div
              style={{
                fontSize: 13,

                fontWeight: 900,

                letterSpacing: 1,

                color:
                  theme.colors.textPrimary,
              }}
            >
              ASSETS
            </div>

            <div
              style={{
                minWidth: 24,
                height: 22,

                padding:
                  "0 7px",

                display: "flex",

                alignItems: "center",

                justifyContent:
                  "center",

                borderRadius: 20,

                background:
                  `${theme.colors.primary}12`,

                border:
                  `1px solid ${theme.colors.primary}30`,

                color:
                  theme.colors.primary,

                fontSize: 9,

                fontWeight: 900,
              }}
            >
              {filteredAssets.length}
            </div>
          </div>

          <div
            style={{
              display: "flex",

              alignItems: "center",

              gap: 7,
            }}
          >
            <div
              style={{
                display: "flex",

                alignItems: "center",

                gap: 6,

                padding:
                  "6px 10px",

                borderRadius: 20,

                background:
                  `${theme.colors.primary}12`,

                border:
                  `1px solid ${theme.colors.primary}30`,

                color:
                  theme.colors.primary,

                fontSize: 10,

                fontWeight: 900,

                letterSpacing: 0.8,
              }}
            >
              <Radio size={12} />

              LIVE
            </div>

            <button
              type="button"
              onClick={() =>
                setAssetListVisible(
                  (previous) =>
                    !previous,
                )
              }
              aria-label={
                assetListVisible
                  ? "Collapse asset list"
                  : "Expand asset list"
              }
              style={{
                width: 30,
                height: 30,

                display: "flex",

                alignItems: "center",

                justifyContent:
                  "center",

                borderRadius: 9,

                border:
                  `1px solid ${theme.colors.border}`,

                background:
                  theme.colors.surfaceAlt,

                color:
                  theme.colors.textSecondary,

                cursor: "pointer",

                fontFamily:
                  theme.typography.fontFamily,
              }}
            >
              <span
                style={{
                  fontSize: 17,

                  lineHeight: 1,

                  transform:
                    assetListVisible
                      ? "rotate(0deg)"
                      : "rotate(180deg)",

                  transition:
                    "transform .2s ease",
                }}
              >
                ▾
              </span>
            </button>
          </div>
        </div>

        {/* LIST */}

        {assetListVisible && (
          <>
            <div
              style={{
                marginTop: -6,

                marginBottom: 10,

                fontSize: 10,

                color:
                  theme.colors.textSecondary,

                lineHeight: 1.4,

                flexShrink: 0,
              }}
            >
              Select an asset to open details
              and focus its map location.
            </div>

            <div
              className="asset-list-scroll"
              style={{
                flex: 1,

                minHeight: 0,

                overflowY: "auto",

                overflowX: "hidden",

                display: "flex",

                flexDirection:
                  "column",

                gap: 10,

                paddingRight: 5,

                paddingBottom: 4,

                scrollbarWidth: "thin",

                WebkitOverflowScrolling:
                  "touch",
              }}
            >
              {filteredAssets.length ===
              0 ? (
                <div
                  style={{
                    flex: 1,

                    minHeight: 180,

                    display: "flex",

                    flexDirection:
                      "column",

                    alignItems:
                      "center",

                    justifyContent:
                      "center",

                    gap: 10,

                    textAlign: "center",

                    padding: 20,
                  }}
                >
                  <div
                    style={{
                      width: 52,
                      height: 52,

                      borderRadius:
                        "50%",

                      display: "flex",

                      alignItems:
                        "center",

                      justifyContent:
                        "center",

                      background:
                        `${theme.colors.primary}12`,

                      border:
                        `1px solid ${theme.colors.primary}30`,

                      color:
                        theme.colors.primary,
                    }}
                  >
                    <Satellite
                      size={24}
                    />
                  </div>

                  <div
                    style={{
                      fontSize: 13,

                      fontWeight: 900,

                      color:
                        theme.colors.textPrimary,
                    }}
                  >
                    No Assets Found
                  </div>

                  <div
                    style={{
                      fontSize: 10,

                      color:
                        theme.colors.textSecondary,

                      lineHeight: 1.5,

                      maxWidth: 230,
                    }}
                  >
                    No assets match the
                    current filter or
                    search criteria.
                  </div>
                </div>
              ) : (
                filteredAssets.map(
                  (asset) => {
                    const assetId =
                      String(
                        asset?.id ?? "",
                      );

                    const active =
                      assetId ===
                      String(
                        selectedAsset?.id ??
                          "",
                      );

                    const status =
                      String(
                        asset?.status ??
                          "UNKNOWN",
                      ).toUpperCase();

                    const assetIsActive =
                      status === "ACTIVE";

                    const assetLatitude =
                      Number(
                        asset?.latitude,
                      );

                    const assetLongitude =
                      Number(
                        asset?.longitude,
                      );

                    const hasCoordinates =
                      Number.isFinite(
                        assetLatitude,
                      ) &&
                      Number.isFinite(
                        assetLongitude,
                      );

                    return (
                      <div
                        key={assetId}
                        className="asset-list-item"
                        onClick={() =>
                          handleAssetSelect(
                            asset,
                          )
                        }
                        role="button"
                        tabIndex={0}
                        onKeyDown={(
                          event,
                        ) => {
                          if (
                            event.key ===
                              "Enter" ||
                            event.key ===
                              " "
                          ) {
                            event.preventDefault();

                            handleAssetSelect(
                              asset,
                            );
                          }
                        }}
                        style={{
                          position:
                            "relative",

                          minHeight: 68,

                          flexShrink: 0,

                          padding:
                            "13px 13px 13px 15px",

                          borderRadius: 15,

                          cursor:
                            "pointer",

                          display:
                            "flex",

                          alignItems:
                            "center",

                          gap: 12,

                          background:
                            active
                              ? `linear-gradient(
                                  135deg,
                                  ${theme.colors.primary}25,
                                  ${theme.colors.primary}0c
                                )`
                              : theme
                                  .colors
                                  .surfaceAlt,

                          border:
                            active
                              ? `1px solid ${theme.colors.primary}65`
                              : `1px solid ${theme.colors.border}`,

                          boxShadow:
                            active
                              ? `0 8px 22px ${theme.colors.primary}18`
                              : "0 4px 12px rgba(0,0,0,.06)",

                          transition:
                            "transform .18s ease, border-color .18s ease, background .18s ease",

                          overflow:
                            "hidden",
                        }}
                      >
                        {active && (
                          <div
                            style={{
                              position:
                                "absolute",

                              left: 0,

                              top: 8,

                              bottom: 8,

                              width: 4,

                              borderRadius:
                                "0 6px 6px 0",

                              background:
                                theme.colors.primary,

                              boxShadow:
                                `0 0 12px ${theme.colors.primary}`,
                            }}
                          />
                        )}

                        <div
                          style={{
                            width: 12,
                            height: 12,

                            borderRadius:
                              "50%",

                            background:
                              assetIsActive
                                ? theme.colors.success
                                : theme.colors.danger,

                            boxShadow:
                              assetIsActive
                                ? `0 0 10px ${theme.colors.success}`
                                : `0 0 10px ${theme.colors.danger}`,

                            flexShrink: 0,

                            marginLeft:
                              active
                                ? 2
                                : 0,
                          }}
                        />

                        <div
                          style={{
                            flex: 1,

                            minWidth: 0,
                          }}
                        >
                          <div
                            style={{
                              fontSize: 14,

                              lineHeight:
                                1.25,

                              fontWeight: 900,

                              color:
                                theme
                                  .colors
                                  .textPrimary,

                              overflow:
                                "hidden",

                              textOverflow:
                                "ellipsis",

                              whiteSpace:
                                "nowrap",
                            }}
                          >
                            {asset?.name ||
                              "Unnamed Asset"}
                          </div>

                          <div
                            style={{
                              marginTop: 6,

                              display:
                                "flex",

                              alignItems:
                                "center",

                              gap: 7,
                            }}
                          >
                            <span
                              style={{
                                fontSize: 10,

                                lineHeight:
                                  1,

                                fontWeight: 800,

                                letterSpacing:
                                  0.7,

                                color:
                                  active
                                    ? theme
                                        .colors
                                        .primary
                                    : theme
                                        .colors
                                        .textSecondary,

                                textTransform:
                                  "uppercase",
                              }}
                            >
                              {asset?.type ||
                                "UNKNOWN"}
                            </span>

                            <span
                              style={{
                                width: 3,
                                height: 3,

                                borderRadius:
                                  "50%",

                                background:
                                  theme
                                    .colors
                                    .textSecondary,

                                opacity:
                                  0.5,
                              }}
                            />

                            <span
                              style={{
                                fontSize: 9,

                                color:
                                  hasCoordinates
                                    ? theme
                                        .colors
                                        .success
                                    : theme
                                        .colors
                                        .textSecondary,

                                fontWeight: 700,
                              }}
                            >
                              {hasCoordinates
                                ? "LOCATED"
                                : "NO LOCATION"}
                            </span>
                          </div>
                        </div>

                        <div
                          style={{
                            flexShrink: 0,

                            padding:
                              "6px 9px",

                            borderRadius:
                              20,

                            fontSize: 9,

                            fontWeight: 900,

                            letterSpacing:
                              0.6,

                            background:
                              assetIsActive
                                ? "rgba(34,197,94,.12)"
                                : "rgba(239,68,68,.12)",

                            border:
                              assetIsActive
                                ? "1px solid rgba(34,197,94,.28)"
                                : "1px solid rgba(239,68,68,.28)",

                            color:
                              assetIsActive
                                ? theme
                                    .colors
                                    .success
                                : theme
                                    .colors
                                    .danger,
                          }}
                        >
                          {status}
                        </div>
                      </div>
                    );
                  },
                )
              )}
            </div>
          </>
        )}
      </div>

      {/* ======================================================
          DETAILS MODAL
      ====================================================== */}

      {selectedAsset && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Asset details"
          onClick={() =>
            setDetailsVisible(false)
          }
          style={{
            position: "fixed",

            inset: 0,

            zIndex: 100000,

            display: "flex",

            alignItems: "center",

            justifyContent: "center",

            padding: 24,

            background:
              theme.mode === "dark"
                ? "rgba(2, 8, 15, .58)"
                : "rgba(15, 23, 42, .22)",

            backdropFilter:
              "blur(8px)",

            WebkitBackdropFilter:
              "blur(8px)",

            opacity:
              detailsVisible
                ? 1
                : 0,

            pointerEvents:
              detailsVisible
                ? "auto"
                : "none",

            transition:
              "opacity .22s ease",
          }}
        >
          <div
            className="asset-details-scroll"
            onClick={(event) =>
              event.stopPropagation()
            }
            style={{
              width:
                "min(470px, calc(100vw - 36px))",

              maxHeight:
                "min(760px, calc(100vh - 36px))",

              overflowY: "auto",

              padding: 16,

              borderRadius: 22,

              background:
                theme.mode === "dark"
                  ? "linear-gradient(145deg, rgba(13, 24, 35, .92), rgba(8, 16, 25, .82))"
                  : "linear-gradient(145deg, rgba(255,255,255,.90), rgba(241,248,250,.82))",

              border:
                `1px solid ${theme.colors.primary}45`,

              boxShadow:
                theme.mode === "dark"
                  ? `0 24px 80px rgba(0,0,0,.58), 0 0 45px ${theme.colors.primary}12`
                  : "0 24px 70px rgba(15,23,42,.22)",

              backdropFilter:
                "blur(28px) saturate(145%)",

              WebkitBackdropFilter:
                "blur(28px) saturate(145%)",

              opacity:
                detailsVisible
                  ? 1
                  : 0,

              transform:
                detailsVisible
                  ? "translateY(0) scale(1)"
                  : "translateY(10px) scale(.98)",

              transition:
                "opacity .22s ease, transform .22s ease",
            }}
          >
            {/* ==================================================
                POPUP HEADER
            ================================================== */}

            <div
              style={{
                display: "flex",

                alignItems: "center",

                justifyContent:
                  "space-between",

                marginBottom: 10,

                padding:
                  "2px 2px 0",
              }}
            >
              <div
                style={{
                  fontSize: 10,

                  fontWeight: 900,

                  letterSpacing: 1.2,

                  textTransform:
                    "uppercase",

                  color:
                    theme.colors.textSecondary,
                }}
              >
                Asset Details
              </div>

              <button
                type="button"
                aria-label="Close asset details"
                onClick={() =>
                  setDetailsVisible(
                    false,
                  )
                }
                style={{
                  width: 32,
                  height: 32,

                  display: "flex",

                  alignItems: "center",

                  justifyContent:
                    "center",

                  borderRadius: 10,

                  border:
                    `1px solid ${theme.colors.border}`,

                  background:
                    theme.colors.surfaceAlt,

                  color:
                    theme.colors.textSecondary,

                  cursor: "pointer",
                }}
              >
                <X size={16} />
              </button>
            </div>

            {/* ==================================================
                HERO CARD
            ================================================== */}

            <div
              style={{
                position:
                  "relative",

                overflow:
                  "hidden",

                padding: 16,

                borderRadius: 18,

                background:
                  `linear-gradient(
                    135deg,
                    ${theme.colors.primary}25,
                    ${theme.colors.surfaceAlt}
                  )`,

                border:
                  `1px solid ${theme.colors.primary}35`,

                backdropFilter:
                  "blur(20px)",

                boxShadow:
                  theme.mode ===
                  "dark"
                    ? `0 12px 35px ${theme.colors.primary}10`
                    : "0 10px 25px rgba(0,0,0,.06)",
              }}
            >
              <div
                style={{
                  position:
                    "absolute",

                  width: 130,
                  height: 130,

                  right: -65,
                  top: -70,

                  borderRadius:
                    "50%",

                  background:
                    `${theme.colors.primary}12`,

                  filter:
                    "blur(5px)",

                  pointerEvents:
                    "none",
                }}
              />

              <div
                style={{
                  display:
                    "flex",

                  alignItems:
                    "center",

                  gap: 12,

                  position:
                    "relative",

                  zIndex: 1,
                }}
              >
                <div
                  style={{
                    position:
                      "relative",

                    width: 42,
                    height: 42,

                    display:
                      "flex",

                    alignItems:
                      "center",

                    justifyContent:
                      "center",

                    borderRadius: 13,

                    background:
                      `${theme.colors.primary}15`,

                    border:
                      `1px solid ${theme.colors.primary}45`,

                    color:
                      theme.colors.primary,

                    flexShrink: 0,
                  }}
                >
                  <div
                    style={{
                      position:
                        "absolute",

                      inset: 7,

                      borderRadius:
                        "50%",

                      border:
                        `1px solid ${theme.colors.primary}55`,

                      animation:
                        "assetPing 2s ease-out infinite",
                    }}
                  />

                  <MapPin
                    size={20}
                    strokeWidth={
                      2.5
                    }
                    style={{
                      animation:
                        "assetPinPulse 2s ease-in-out infinite",
                    }}
                  />
                </div>

                <div
                  style={{
                    minWidth: 0,
                  }}
                >
                  <div
                    style={{
                      fontSize: 17,

                      fontWeight: 900,

                      color:
                        theme.colors.textPrimary,

                      overflow:
                        "hidden",

                      textOverflow:
                        "ellipsis",

                      whiteSpace:
                        "nowrap",
                    }}
                  >
                    {selectedAsset.name ||
                      "Unnamed Asset"}
                  </div>

                  <div
                    style={{
                      marginTop: 4,

                      fontSize: 9,

                      color:
                        theme.colors.textSecondary,

                      wordBreak:
                        "break-all",
                    }}
                  >
                    ID:{" "}
                    {selectedAsset.id ??
                      "--"}
                  </div>
                </div>
              </div>

              {/* POSITION */}

              <div
                style={{
                  marginTop: 14,

                  display:
                    "flex",

                  alignItems:
                    "center",

                  justifyContent:
                    "space-between",

                  padding:
                    "8px 10px",

                  borderRadius: 10,

                  background:
                    theme.mode ===
                    "dark"
                      ? "rgba(0,0,0,.14)"
                      : "rgba(255,255,255,.45)",

                  border:
                    `1px solid ${theme.colors.border}`,
                }}
              >
                <div
                  style={{
                    display:
                      "flex",

                    alignItems:
                      "center",

                    gap: 6,
                  }}
                >
                  <Crosshair
                    size={12}
                    color={
                      theme.colors
                        .primary
                    }
                  />

                  <span
                    style={{
                      fontSize: 9,

                      fontWeight: 800,

                      color:
                        theme.colors
                          .textSecondary,
                    }}
                  >
                    POSITION
                  </span>
                </div>

                <span
                  style={{
                    fontSize: 9,

                    fontWeight: 900,

                    color:
                      theme.colors
                        .primary,
                  }}
                >
                  {hasValidCoordinates(
                    selectedAsset,
                  )
                    ? `${Number(
                        selectedAsset.latitude,
                      ).toFixed(
                        4,
                      )}, ${Number(
                        selectedAsset.longitude,
                      ).toFixed(
                        4,
                      )}`
                    : "NO LOCATION"}
                </span>
              </div>

              {/* FLY TO */}

              <button
                type="button"
                onClick={() =>
                  handleFlyToLocation(
                    selectedAsset,
                  )
                }
                disabled={
                  !hasValidCoordinates(
                    selectedAsset,
                  )
                }
                style={{
                  width: "100%",

                  marginTop: 12,

                  minHeight: 42,

                  display:
                    "flex",

                  alignItems:
                    "center",

                  justifyContent:
                    "center",

                  gap: 9,

                  borderRadius: 11,

                  border:
                    hasValidCoordinates(
                      selectedAsset,
                    )
                      ? `1px solid ${theme.colors.primary}65`
                      : `1px solid ${theme.colors.border}`,

                  background:
                    hasValidCoordinates(
                      selectedAsset,
                    )
                      ? `linear-gradient(135deg, ${theme.colors.primary}28, ${theme.colors.primary}10)`
                      : theme.colors.surfaceAlt,

                  color:
                    hasValidCoordinates(
                      selectedAsset,
                    )
                      ? theme.colors.primary
                      : theme.colors.textSecondary,

                  fontFamily:
                    theme.typography
                      .fontFamily,

                  fontSize: 11,

                  fontWeight: 900,

                  letterSpacing:
                    0.8,

                  textTransform:
                    "uppercase",

                  cursor:
                    hasValidCoordinates(
                      selectedAsset,
                    )
                      ? "pointer"
                      : "not-allowed",

                  opacity:
                    hasValidCoordinates(
                      selectedAsset,
                    )
                      ? 1
                      : 0.55,
                }}
              >
                <Navigation
                  size={15}
                  strokeWidth={2.5}
                />

                {hasValidCoordinates(
                  selectedAsset,
                )
                  ? "Fly to Location"
                  : "Location Unavailable"}
              </button>
            </div>

            {/* ==================================================
                ASSET INFORMATION
            ================================================== */}

            <SectionTitle
              title="ASSET INFORMATION"
              theme={theme}
              color={
                theme.colors.primary
              }
            />

            <div
              style={{
                display:
                  "flex",

                flexDirection:
                  "column",

                gap: 7,
              }}
            >
              <InfoRow
                label="Type"
                value={
                  selectedAsset.type
                }
                theme={theme}
              />

              <InfoRow
                label="Status"
                value={
                  selectedAsset.status
                }
                theme={theme}
                valueColor={
                  isActive
                    ? theme.colors
                        .success
                    : theme.colors
                        .danger
                }
              />

              <InfoRow
                label="Latitude"
                value={formatNumber(
                  selectedAsset.latitude,
                  5,
                )}
                theme={theme}
              />

              <InfoRow
                label="Longitude"
                value={formatNumber(
                  selectedAsset.longitude,
                  5,
                )}
                theme={theme}
              />

              <InfoRow
                label="Height"
                value={formatWithUnit(
                  selectedAsset.height_m,
                  "m",
                )}
                theme={theme}
              />

              <InfoRow
                label="Range"
                value={formatWithUnit(
                  selectedAsset.range_m,
                  "m",
                )}
                theme={theme}
              />

              <InfoRow
                label="Bearing"
                value={formatWithUnit(
                  selectedAsset.bearing_deg,
                  "°",
                )}
                theme={theme}
              />
            </div>

            {/* ==================================================
                NODE HEALTH
            ================================================== */}

            {nodeHealth && (
              <>
                <SectionTitle
                  title="NODE HEALTH"
                  theme={theme}
                  color={
                    theme.colors
                      .success
                  }
                />

                <div
                  style={{
                    padding: 13,

                    borderRadius: 15,

                    background:
                      `${theme.colors.primary}0c`,

                    border:
                      `1px solid ${theme.colors.primary}30`,

                    backdropFilter:
                      "blur(15px)",
                  }}
                >
                  <div
                    style={{
                      display:
                        "flex",

                      alignItems:
                        "center",

                      justifyContent:
                        "space-between",

                      marginBottom: 10,
                    }}
                  >
                    <div
                      style={{
                        display:
                          "flex",

                        alignItems:
                          "center",

                        gap: 7,
                      }}
                    >
                      <CheckCircle2
                        size={14}
                        color={
                          nodeHealth.online
                            ? theme
                                .colors
                                .success
                            : theme
                                .colors
                                .danger
                        }
                      />

                      <span
                        style={{
                          fontSize: 11,

                          color:
                            theme.colors
                              .textSecondary,

                          fontWeight: 700,
                        }}
                      >
                        Connection
                      </span>
                    </div>

                    <span
                      style={{
                        fontSize: 10,

                        fontWeight: 900,

                        color:
                          nodeHealth.online
                            ? theme
                                .colors
                                .success
                            : theme
                                .colors
                                .danger,
                      }}
                    >
                      {nodeHealth.online
                        ? "ONLINE"
                        : "OFFLINE"}
                    </span>
                  </div>

                  <HealthRow
                    label="CPU"
                    value={
                      nodeHealth
                        .metrics
                        ?.cpu !==
                      undefined
                        ? `${nodeHealth.metrics.cpu}%`
                        : "--"
                    }
                    theme={theme}
                  />

                  <HealthRow
                    label="Temperature"
                    value={
                      nodeHealth
                        .metrics
                        ?.temperature_c !==
                      undefined
                        ? `${nodeHealth.metrics.temperature_c}°C`
                        : "--"
                    }
                    theme={theme}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================
   FILTER GROUP
============================================================ */

function FilterGroup({
  title,
  theme,
  children,
  onSelectAll,
  onClear,
  allSelected,
}: {
  title: string;
  theme: any;
  children: React.ReactNode;
  onSelectAll: () => void;
  onClear: () => void;
  allSelected: boolean;
}) {
  return (
    <div
      style={{
        marginBottom: 12,

        padding: 11,

        borderRadius: 12,

        background:
          theme.colors.surfaceAlt,

        border:
          `1px solid ${theme.colors.border}`,
      }}
    >
      <div
        style={{
          display: "flex",

          alignItems: "center",

          justifyContent:
            "space-between",

          marginBottom: 8,
        }}
      >
        <span
          style={{
            fontSize: 10,

            fontWeight: 900,

            letterSpacing: 0.8,

            color:
              theme.colors.textPrimary,
          }}
        >
          {title}
        </span>

        <div
          style={{
            display: "flex",

            gap: 5,
          }}
        >
          <button
            type="button"
            onClick={onSelectAll}
            style={{
              padding:
                "4px 7px",

              borderRadius: 6,

              border:
                allSelected
                  ? `1px solid ${theme.colors.primary}45`
                  : `1px solid ${theme.colors.border}`,

              background:
                allSelected
                  ? `${theme.colors.primary}12`
                  : "transparent",

              color:
                allSelected
                  ? theme.colors.primary
                  : theme.colors.textSecondary,

              cursor: "pointer",

              fontSize: 8,

              fontWeight: 900,
            }}
          >
            ALL
          </button>

          <button
            type="button"
            onClick={onClear}
            style={{
              padding:
                "4px 7px",

              borderRadius: 6,

              border:
                `1px solid ${theme.colors.border}`,

              background:
                "transparent",

              color:
                theme.colors.textSecondary,

              cursor: "pointer",

              fontSize: 8,

              fontWeight: 900,
            }}
          >
            CLEAR
          </button>
        </div>
      </div>

      <div
        style={{
          display: "flex",

          flexDirection:
            "column",

          gap: 5,
        }}
      >
        {children}
      </div>
    </div>
  );
}

/* ============================================================
   FILTER CHECKBOX
============================================================ */

function FilterCheckbox({
  label,
  checked,
  onChange,
  theme,
}: {
  label: string;
  checked: boolean;
  onChange: () => void;
  theme: any;
}) {
  return (
    <label
      style={{
        display: "flex",

        alignItems: "center",

        gap: 8,

        minHeight: 28,

        padding:
          "3px 6px",

        borderRadius: 7,

        background:
          checked
            ? `${theme.colors.primary}08`
            : "transparent",

        cursor: "pointer",
      }}
    >
      <input
        className="asset-filter-checkbox"
        type="checkbox"
        checked={checked}
        onChange={onChange}
        style={{
          width: 14,
          height: 14,

          cursor: "pointer",

          flexShrink: 0,
        }}
      />

      <span
        style={{
          fontSize: 10,

          fontWeight: 800,

          color: checked
            ? theme.colors.textPrimary
            : theme.colors.textSecondary,

          textTransform:
            "uppercase",
        }}
      >
        {label}
      </span>
    </label>
  );
}

/* ============================================================
   FILTER INPUT
============================================================ */

function FilterInput({
  value,
  onChange,
  placeholder,
  type = "text",
  theme,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  type?: string;
  theme: any;
}) {
  return (
    <input
      type={type}
      value={value}
      onChange={(event) =>
        onChange(event.target.value)
      }
      placeholder={placeholder}
      style={{
        width: "100%",

        height: 36,

        boxSizing:
          "border-box",

        padding:
          "0 9px",

        borderRadius: 9,

        border:
          `1px solid ${theme.colors.border}`,

        outline: "none",

        background:
          theme.colors.surface,

        color:
          theme.colors.textPrimary,

        fontFamily:
          theme.typography.fontFamily,

        fontSize: 10,

        fontWeight: 800,
      }}
    />
  );
}

/* ============================================================
   SECTION TITLE
============================================================ */

function SectionTitle({
  title,
  theme,
  color,
}: {
  title: string;
  theme: any;
  color: string;
}) {
  return (
    <div
      style={{
        marginTop: 18,

        marginBottom: 10,

        display: "flex",

        alignItems: "center",

        gap: 8,
      }}
    >
      <div
        style={{
          width: 3,

          height: 15,

          borderRadius: 5,

          background: color,

          boxShadow:
            `0 0 8px ${color}`,
        }}
      />

      <div
        style={{
          fontSize: 10,

          fontWeight: 900,

          letterSpacing: 1.2,

          color,
        }}
      >
        {title}
      </div>
    </div>
  );
}

/* ============================================================
   INFO ROW
============================================================ */

function InfoRow({
  label,
  value,
  theme,
  valueColor,
}: {
  label: string;
  value: any;
  theme: any;
  valueColor?: string;
}) {
  return (
    <div
      className="asset-info-row"
      style={{
        display: "grid",

        gridTemplateColumns:
          "105px minmax(0, 1fr)",

        alignItems: "center",

        minHeight: 48,

        padding:
          "10px 13px",

        borderRadius: 12,

        background:
          theme.colors.surfaceAlt,

        border:
          `1px solid ${theme.colors.border}`,

        transition:
          "transform .18s ease, border-color .18s ease",

        gap: 10,
      }}
    >
      <div
        style={{
          fontSize: 11,

          color:
            theme.colors.textSecondary,

          fontWeight: 800,

          letterSpacing: 0.3,

          whiteSpace: "nowrap",
        }}
      >
        {label}
      </div>

      <div
        style={{
          textAlign: "right",

          fontWeight: 900,

          fontSize: 12,

          lineHeight: 1.3,

          color:
            valueColor ??
            theme.colors.textPrimary,

          overflow: "hidden",

          textOverflow:
            "ellipsis",

          whiteSpace:
            "nowrap",
        }}
      >
        {value !== null &&
        value !== undefined &&
        value !== ""
          ? String(value)
          : "--"}
      </div>
    </div>
  );
}

/* ============================================================
   HEALTH ROW
============================================================ */

function HealthRow({
  label,
  value,
  theme,
}: {
  label: string;
  value: any;
  theme: any;
}) {
  return (
    <div
      style={{
        display: "flex",

        alignItems: "center",

        justifyContent:
          "space-between",

        padding:
          "7px 0",

        borderTop:
          `1px solid ${theme.colors.border}`,
      }}
    >
      <span
        style={{
          fontSize: 10,

          color:
            theme.colors.textSecondary,

          fontWeight: 700,
        }}
      >
        {label}
      </span>

      <span
        style={{
          fontSize: 10,

          color:
            theme.colors.textPrimary,

          fontWeight: 900,
        }}
      >
        {value ?? "--"}
      </span>
    </div>
  );
}

/* ============================================================
   COORDINATE VALIDATION
============================================================ */

function hasValidCoordinates(
  asset: any,
): boolean {
  if (!asset) {
    return false;
  }

  const latitude = Number(
    asset.latitude,
  );

  const longitude = Number(
    asset.longitude,
  );

  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude)
  );
}

/* ============================================================
   FORMAT NUMBER
============================================================ */

function formatNumber(
  value: any,
  decimals: number,
): string {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return "--";
  }

  return number.toFixed(decimals);
}

/* ============================================================
   FORMAT WITH UNIT
============================================================ */

function formatWithUnit(
  value: any,
  unit: string,
): string {
  if (
    value === null ||
    value === undefined ||
    value === ""
  ) {
    return "--";
  }

  return `${value} ${unit}`;
}
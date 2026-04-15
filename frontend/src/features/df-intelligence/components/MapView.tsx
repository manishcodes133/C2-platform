// // import React, { useEffect, useRef } from "react";
// // import {
// //   MapContainer,
// //   TileLayer,
// //   Marker,
// //   Popup,
// //   Circle,
// //   useMap,
// // } from "react-leaflet";
// // import L from "leaflet";
// // import "leaflet/dist/leaflet.css";
// // import { useDFContext } from "../context/DFContext";
// // import {
// //   triangulate,
// //   getBearingLine,
// //   systemColor,
// //   type Station,
// // } from "../utils/triangulation";

// // delete (L.Icon.Default.prototype as any)._getIconUrl;
// // L.Icon.Default.mergeOptions({
// //   iconRetinaUrl:
// //     "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
// //   iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
// //   shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
// // });

// // const C = {
// //   bg: "#060d1a",
// //   border: "#0e2a45",
// //   cyan: "#00e5ff",
// //   muted: "#7a9ab8",
// // };

// // function makeStationIcon(color: string, isSelected: boolean) {
// //   const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
// //     <circle cx="16" cy="16" r="14" fill="${color}22" stroke="${color}" stroke-width="${isSelected ? 2.5 : 1.5}"/>
// //     <circle cx="16" cy="16" r="6" fill="${color}" stroke="white" stroke-width="1.5"/>
// //     ${isSelected ? `<circle cx="16" cy="16" r="14" fill="none" stroke="${color}" stroke-width="1" stroke-dasharray="4 3" opacity="0.6"/>` : ""}
// //   </svg>`;
// //   return L.divIcon({
// //     html: svg,
// //     className: "",
// //     iconSize: [32, 32],
// //     iconAnchor: [16, 16],
// //     popupAnchor: [0, -16],
// //   });
// // }

// // function makeCentroidIcon() {
// //   const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36">
// //     <circle cx="18" cy="18" r="16" fill="rgba(239,68,68,0.15)" stroke="#ef4444" stroke-width="2"/>
// //     <circle cx="18" cy="18" r="8" fill="rgba(239,68,68,0.3)" stroke="#ef4444" stroke-width="1.5"/>
// //     <circle cx="18" cy="18" r="3" fill="#ef4444"/>
// //     <line x1="18" y1="2" x2="18" y2="10" stroke="#ef4444" stroke-width="1.5"/>
// //     <line x1="18" y1="26" x2="18" y2="34" stroke="#ef4444" stroke-width="1.5"/>
// //     <line x1="2" y1="18" x2="10" y2="18" stroke="#ef4444" stroke-width="1.5"/>
// //     <line x1="26" y1="18" x2="34" y2="18" stroke="#ef4444" stroke-width="1.5"/>
// //   </svg>`;
// //   return L.divIcon({
// //     html: svg,
// //     className: "",
// //     iconSize: [36, 36],
// //     iconAnchor: [18, 18],
// //     popupAnchor: [0, -18],
// //   });
// // }

// // let _animInjected = false;
// // function injectAnim() {
// //   if (_animInjected || typeof document === "undefined") return;
// //   _animInjected = true;
// //   const s = document.createElement("style");
// //   s.textContent = `@keyframes dfDash { to { stroke-dashoffset: -20; } } .df-line { animation: dfDash 1.2s linear infinite; }`;
// //   document.head.appendChild(s);
// // }

// // function DFLines({
// //   stations,
// //   systemIds,
// // }: {
// //   stations: Station[];
// //   systemIds: string[];
// // }) {
// //   const map = useMap();
// //   const groupRef = useRef<L.LayerGroup | null>(null);

// //   useEffect(() => {
// //     injectAnim();
// //     if (groupRef.current) map.removeLayer(groupRef.current);
// //     const group = L.layerGroup().addTo(map);
// //     groupRef.current = group;

// //     // ── 1. Geodesic bearing lines per station ─────────────────────────────
// //     stations.forEach((st) => {
// //       if (isNaN(st.bearing)) return;
// //       const color = systemColor(st.system_id, systemIds);
// //       const coords = getBearingLine(st.lat, st.lon, st.bearing, 150);

// //       const line = L.polyline(coords, {
// //         color,
// //         weight: 2.5,
// //         opacity: 0.9,
// //         dashArray: "8 5",
// //       });
// //       line.on("add", () => {
// //         const el = (line as any)._path as SVGPathElement | undefined;
// //         if (el) el.classList.add("df-line");
// //       });
// //       line.addTo(group);
// //     });

// //     // ── 2. Triangulation ──────────────────────────────────────────────────
// //     const validStations = stations.filter((st) => !isNaN(st.bearing));
// //     if (validStations.length >= 2) {
// //       const { intersections, centroid } = triangulate(validStations);

// //       // Yellow circle markers at each pairwise intersection
// //       intersections.forEach((pt) => {
// //         L.circleMarker([pt.lat, pt.lng], {
// //           radius: 6,
// //           color: "#facc15",
// //           fillColor: "#facc15",
// //           fillOpacity: 0.85,
// //           weight: 2,
// //         })
// //           .bindTooltip("Intersection", { className: "df-tooltip" })
// //           .addTo(group);
// //       });

// //       if (centroid) {
// //         // Dashed lines from each station to centroid
// //         validStations.forEach((st) => {
// //           L.polyline(
// //             [
// //               [st.lat, st.lon],
// //               [centroid.lat, centroid.lng],
// //             ],
// //             {
// //               color: "#ef444466",
// //               weight: 1.5,
// //               dashArray: "4 6",
// //             },
// //           ).addTo(group);
// //         });

// //         // Triangle polygon when 3 stations
// //         if (validStations.length >= 3 && intersections.length >= 3) {
// //           L.polygon(
// //             intersections.map((p) => [p.lat, p.lng] as [number, number]),
// //             {
// //               color: "#ef4444",
// //               weight: 1.5,
// //               fillColor: "#ef4444",
// //               fillOpacity: 0.07,
// //             },
// //           ).addTo(group);
// //         }
// //       }
// //     }

// //     return () => {
// //       map.removeLayer(group);
// //     };
// //   }, [stations, systemIds, map]);

// //   return null;
// // }

// // function ResizeMap({ isFullScreen }: { isFullScreen: boolean }) {
// //   const map = useMap();

// //   useEffect(() => {
// //     setTimeout(() => {
// //       map.invalidateSize();
// //     }, 100); // small delay ensures DOM is ready
// //   }, [isFullScreen, map]);

// //   return null;
// // }

// // export default function MapView() {
// //   const { latestBySystem, systemIds, selectedSystems } = useDFContext();
// //   const activeIds = selectedSystems.length > 0 ? selectedSystems : systemIds;
// //   const [isFullScreen, setIsFullScreen] = React.useState(false);

// //   const stations: Station[] = activeIds
// //     .map((sid) => {
// //       const r = latestBySystem[sid];
// //       if (!r) return null;
// //       const lat = Number(r.lat);
// //       const lon = Number(r.lon);
// //       // Reject NaN or (0,0) — backend uses 0 as default when position unknown
// //       if (isNaN(lat) || isNaN(lon) || (lat === 0 && lon === 0)) return null;
// //       return { system_id: sid, lat, lon, bearing: r.doa }; // bearing may be NaN — handled in DFLines
// //     })
// //     .filter(Boolean) as Station[];

// //   // Only triangulate stations that have a valid DOA bearing
// //   const triangulationStations = stations.filter((st) => !isNaN(st.bearing));
// //   const { intersections, centroid } =
// //     triangulationStations.length >= 2
// //       ? triangulate(triangulationStations)
// //       : {
// //           intersections: [] as import("../utils/triangulation").LatLng[],
// //           centroid: null,
// //         };

// //   // Map center: average of station positions or default India center
// //   const validStations = stations.filter(
// //     (st) => !isNaN(st.lat) && !isNaN(st.lon),
// //   );
// //   const center: [number, number] = validStations.length
// //     ? [
// //         validStations.reduce((s, st) => s + st.lat, 0) / validStations.length,
// //         validStations.reduce((s, st) => s + st.lon, 0) / validStations.length,
// //       ]
// //     : [20.5937, 78.9629];

// //   return (
// //     <>
// //       {/* FULLSCREEN OVERLAY BACKDROP */}
// //       {isFullScreen && (
// //         <div
// //           style={{
// //             position: "fixed",
// //             inset: 0,
// //             background: "rgba(0,0,0,0.65)",
// //             backdropFilter: "blur(4px)",
// //             zIndex: 9998,
// //           }}
// //         />
// //       )}

// //       <div
// //         style={{
// //           position: isFullScreen ? "fixed" : "relative",
// //           inset: isFullScreen ? 0 : undefined,
// //           width: isFullScreen ? "100vw" : "100%",
// //           height: isFullScreen ? "100vh" : "100%",
// //           zIndex: isFullScreen ? 9999 : "auto",
// //           background: C.bg,
// //           border: isFullScreen ? "none" : `1px solid ${C.border}`,
// //           borderRadius: isFullScreen ? 0 : 10,
// //           overflow: "hidden",
// //           display: "flex",
// //           flexDirection: "column",
// //           boxShadow: isFullScreen ? "0 0 40px rgba(0,0,0,0.6)" : undefined,
// //         }}
// //       >
// //         {/* HEADER */}
// //         <div
// //           style={{
// //             padding: "8px 14px",
// //             borderBottom: `1px solid ${C.border}`,
// //             background: "rgba(0,229,255,0.04)",
// //             display: "flex",
// //             alignItems: "center",
// //             gap: 8,
// //             flexShrink: 0,
// //           }}
// //         >
// //           <div
// //             style={{
// //               width: 6,
// //               height: 6,
// //               borderRadius: "50%",
// //               background: C.cyan,
// //               boxShadow: `0 0 6px ${C.cyan}`,
// //             }}
// //           />

// //           <span
// //             style={{
// //               fontSize: 11,
// //               fontWeight: 600,
// //               color: "#e0f7ff",
// //               letterSpacing: "0.8px",
// //               fontFamily: "'Inter', system-ui, sans-serif",
// //             }}
// //           >
// //             TACTICAL MAP · DF TRIANGULATION
// //           </span>

// //           <span
// //             style={{
// //               marginLeft: "auto",
// //               fontSize: 10,
// //               fontFamily: "'Inter', system-ui, sans-serif",
// //               color: C.muted,
// //             }}
// //           >
// //             {stations.length} STATIONS
// //             {triangulationStations.length >= 2 && centroid
// //               ? " · TRIANGULATED"
// //               : ""}
// //           </span>

// //           {/* FULLSCREEN BUTTON */}
// //           <button
// //             onClick={() => setIsFullScreen((prev) => !prev)}
// //             style={{
// //               marginLeft: 10,
// //               padding: "4px 10px",
// //               fontSize: 10,
// //               borderRadius: 6,
// //               border: `1px solid ${C.border}`,
// //               background: "rgba(0,229,255,0.08)",
// //               color: "#e0f7ff",
// //               cursor: "pointer",
// //             }}
// //           >
// //             {isFullScreen ? "Exit Fullscreen" : "Fullscreen"}
// //           </button>
// //         </div>

// //         {/* MAP */}
// //         <div style={{ flex: 1, position: "relative" }}>
// //           <MapContainer
// //             center={center}
// //             zoom={6}
// //             style={{ width: "100%", height: "100%" }}
// //             zoomControl
// //           >
// //             <ResizeMap isFullScreen={isFullScreen} />

// //             <TileLayer
// //               url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
// //               attribution=""
// //             />
// //             <DFLines stations={stations} systemIds={systemIds} />

// //             {stations.map((st) => {
// //               const color = systemColor(st.system_id, systemIds);
// //               const isSelected =
// //                 selectedSystems.length === 0 ||
// //                 selectedSystems.includes(st.system_id);
// //               const r = latestBySystem[st.system_id];

// //               return (
// //                 <React.Fragment key={st.system_id}>
// //                   <Circle
// //                     center={[st.lat, st.lon]}
// //                     radius={50000}
// //                     pathOptions={{
// //                       color,
// //                       weight: 1,
// //                       fillOpacity: 0.04,
// //                       opacity: 0.35,
// //                     }}
// //                   />

// //                   <Marker
// //                     position={[st.lat, st.lon]}
// //                     icon={makeStationIcon(color, isSelected)}
// //                   >
// //                     <Popup>
// //                       <div
// //                         style={{
// //                           fontSize: 12,
// //                           lineHeight: 1.8,
// //                           minWidth: 150,
// //                           background: "#0b1a2e",
// //                           color: "#c8dff0",
// //                           padding: 8,
// //                           borderRadius: 6,
// //                         }}
// //                       >
// //                         <b style={{ color }}>{st.system_id}</b>
// //                         <br />
// //                         {r && (
// //                           <>
// //                             Freq: <b>{r.freq.toFixed(1)} MHz</b>
// //                             <br />
// //                             Power: <b>{r.power.toFixed(0)} dBm</b>
// //                             <br />
// //                             DOA:{" "}
// //                             <b>{isNaN(r.doa) ? "—" : `${r.doa.toFixed(0)}°`}</b>
// //                           </>
// //                         )}
// //                       </div>
// //                     </Popup>
// //                   </Marker>
// //                 </React.Fragment>
// //               );
// //             })}

// //             {centroid && (
// //               <Marker
// //                 position={[centroid.lat, centroid.lng]}
// //                 icon={makeCentroidIcon()}
// //               >
// //                 <Popup>
// //                   <div
// //                     style={{
// //                       fontSize: 12,
// //                       background: "#0b1a2e",
// //                       color: "#c8dff0",
// //                       padding: 8,
// //                       borderRadius: 6,
// //                     }}
// //                   >
// //                     <b style={{ color: "#ef4444" }}>⚠ TRIANGULATED TARGET</b>
// //                     <br />
// //                     Stations: {triangulationStations.length}
// //                     <br />
// //                     Intersections: {intersections.length}
// //                     <br />
// //                     Lat: {centroid.lat.toFixed(5)}
// //                     <br />
// //                     Lon: {centroid.lng.toFixed(5)}
// //                   </div>
// //                 </Popup>
// //               </Marker>
// //             )}
// //           </MapContainer>

// //           {/* LEGEND */}
// //           <div
// //             style={{
// //               position: "absolute",
// //               bottom: 12,
// //               right: 12,
// //               zIndex: 1000,
// //               background: "rgba(6,13,26,0.92)",
// //               border: `1px solid ${C.border}`,
// //               borderRadius: 8,
// //               padding: "8px 12px",
// //               fontSize: 10,
// //               fontFamily: "'Inter', system-ui, sans-serif",
// //               display: "flex",
// //               flexDirection: "column",
// //               gap: 5,
// //             }}
// //           >
// //             {activeIds.map((sid) => (
// //               <div key={sid} style={{ display: "flex", gap: 6 }}>
// //                 <div
// //                   style={{
// //                     width: 8,
// //                     height: 8,
// //                     borderRadius: "50%",
// //                     background: systemColor(sid, systemIds),
// //                   }}
// //                 />
// //                 <span style={{ color: C.muted }}>{sid}</span>
// //               </div>
// //             ))}
// //           </div>
// //         </div>
// //       </div>
// //     </>
// //   );
// // }


// import React, { useEffect, useRef } from "react";
// import {
//   MapContainer,
//   TileLayer,
//   Marker,
//   Popup,
//   Circle,
//   useMap,
// } from "react-leaflet";
// import L from "leaflet";
// import "leaflet/dist/leaflet.css";

// import { useDFContext } from "../context/DFContext";
// import {
//   triangulate,
//   getBearingLine,
//   systemColor,
//   type Station,
// } from "../utils/triangulation";

// import { useTheme } from "../../../context/ThemeContext";

// /* ---------------- LEAFLET FIX ---------------- */
// delete (L.Icon.Default.prototype as any)._getIconUrl;
// L.Icon.Default.mergeOptions({
//   iconRetinaUrl:
//     "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
//   iconUrl:
//     "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
//   shadowUrl:
//     "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
// });

// /* ---------------- ICONS ---------------- */
// function makeStationIcon(color: string) {
//   const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32">
//     <circle cx="16" cy="16" r="14" fill="${color}22" stroke="${color}" stroke-width="2"/>
//     <circle cx="16" cy="16" r="6" fill="${color}" stroke="white" stroke-width="1"/>
//   </svg>`;

//   return L.divIcon({
//     html: svg,
//     className: "",
//     iconSize: [32, 32],
//     iconAnchor: [16, 16],
//   });
// }

// function makeCentroidIcon() {
//   const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36">
//     <circle cx="18" cy="18" r="16" fill="rgba(239,68,68,0.15)" stroke="#ef4444" stroke-width="2"/>
//     <circle cx="18" cy="18" r="6" fill="#ef4444"/>
//   </svg>`;

//   return L.divIcon({
//     html: svg,
//     className: "",
//     iconSize: [36, 36],
//     iconAnchor: [18, 18],
//   });
// }

// let _animInjected = false;
// function injectAnim() {
//   if (_animInjected || typeof document === "undefined") return;
//   _animInjected = true;
//   const s = document.createElement("style");
//   s.textContent = `@keyframes dfDash { to { stroke-dashoffset: -20; } } .df-line { animation: dfDash 1.2s linear infinite; }`;
//   document.head.appendChild(s);
// }

// function DFLines({
//   stations,
//   systemIds,
// }: {
//   stations: Station[];
//   systemIds: string[];
// }) {
//   const map = useMap();

//   useEffect(() => {
//     injectAnim();
//     if (groupRef.current) map.removeLayer(groupRef.current);
//     const group = L.layerGroup().addTo(map);
//     groupRef.current = group;

//     // ── 1. Geodesic bearing lines per station ─────────────────────────────
//     stations.forEach((st) => {
//       if (isNaN(st.bearing)) return;
//       const color = systemColor(st.system_id, systemIds);
//       const coords = getBearingLine(st.lat, st.lon, st.bearing, 150);

//       const line = L.polyline(coords, {
//         color,
//         weight: 2.5,
//         opacity: 0.9,
//         dashArray: "8 5",
//       });
//       line.on("add", () => {
//         const el = (line as any)._path as SVGPathElement | undefined;
//         if (el) el.classList.add("df-line");
//       });
//       line.addTo(group);
//     });

//     // ── 2. Triangulation ──────────────────────────────────────────────────
//     const validStations = stations.filter((st) => !isNaN(st.bearing));
//     if (validStations.length >= 2) {
//       const { intersections, centroid } = triangulate(validStations);

//       // Yellow circle markers at each pairwise intersection
//       intersections.forEach((pt) => {
//         L.circleMarker([pt.lat, pt.lng], {
//           radius: 6,
//           color: "#facc15",
//           fillColor: "#facc15",
//           fillOpacity: 0.85,
//           weight: 2,
//         })
//           .bindTooltip("Intersection", { className: "df-tooltip" })
//           .addTo(group);
//       });

//       if (centroid) {
//         // Dashed lines from each station to centroid
//         validStations.forEach((st) => {
//           L.polyline(
//             [
//               [st.lat, st.lon],
//               [centroid.lat, centroid.lng],
//             ],
//             {
//               color: "#ef444466",
//               weight: 1.5,
//               dashArray: "4 6",
//             },
//           ).addTo(group);
//         });

//         // Triangle polygon when 3 stations
//         if (validStations.length >= 3 && intersections.length >= 3) {
//           L.polygon(
//             intersections.map((p) => [p.lat, p.lng] as [number, number]),
//             {
//               color: "#ef4444",
//               weight: 1.5,
//               fillColor: "#ef4444",
//               fillOpacity: 0.07,
//             },
//           ).addTo(group);
//         }
//       }
//     }

//     return () => {
//       map.removeLayer(group);
//     };
//   }, [stations, systemIds, map]);

//   return null;
// }

// function ResizeMap({ isFullScreen }: { isFullScreen: boolean }) {
//   const map = useMap();

//   useEffect(() => {
//     setTimeout(() => {
//       map.invalidateSize();
//     }, 100); // small delay ensures DOM is ready
//   }, [isFullScreen, map]);

//   return null;
// }

// export default function MapView() {
//   const { latestBySystem, systemIds, selectedSystems } =
//     useDFContext();

//   const { theme } = useTheme();

//   const colors = theme?.colors || {
//     background: "#060d1a",
//     surface: "#0b1220",
//     border: "#0e2a45",
//     primary: "#00e5ff",
//   };

//   const [isFullScreen, setIsFullScreen] = React.useState(false);

//   /* ESC KEY EXIT (FIXED GLOBAL LISTENER) */
//   useEffect(() => {
//     const onKeyDown = (e: KeyboardEvent) => {
//       if (e.key === "Escape") setIsFullScreen(false);
//     };

//     window.addEventListener("keydown", onKeyDown);
//     return () => window.removeEventListener("keydown", onKeyDown);
//   }, []);

//   const activeIds =
//     selectedSystems.length > 0 ? selectedSystems : systemIds;

//   const stations: Station[] = activeIds
//     .map((sid) => {
//       const r = latestBySystem[sid];
//       if (!r) return null;

//       const lat = Number(r.lat);
//       const lon = Number(r.lon);

//       if (isNaN(lat) || isNaN(lon)) return null;

//       return {
//         system_id: sid,
//         lat,
//         lon,
//         bearing: r.doa,
//       };
//     })
//     .filter(Boolean) as Station[];

//   // Only triangulate stations that have a valid DOA bearing
//   const triangulationStations = stations.filter((st) => !isNaN(st.bearing));
//   const { intersections, centroid } =
//     triangulationStations.length >= 2
//       ? triangulate(triangulationStations)
//       : {
//           intersections: [] as import("../utils/triangulation").LatLng[],
//           centroid: null,
//         };

//   // Map center: average of station positions or default India center
//   const validStations = stations.filter(
//     (st) => !isNaN(st.lat) && !isNaN(st.lon),
//   );
//   const center: [number, number] = validStations.length
//   const center: [number, number] = stations.length
//     ? [
//         stations.reduce((a, b) => a + b.lat, 0) / stations.length,
//         stations.reduce((a, b) => a + b.lon, 0) / stations.length,
//       ]
//     : [20.5937, 78.9629];

//   const triangulationStations = stations.filter(
//     (s) => !isNaN(s.bearing)
//   );

//   const { centroid } =
//     triangulationStations.length >= 2
//       ? triangulate(triangulationStations)
//       : { centroid: null };

//   return (
//     <>
//       {/* BACKDROP (IMPORTANT LIKE OLD CODE) */}
//       {isFullScreen && (
//         <div
//           style={{
//             position: "fixed",
//             inset: 0,
//             background: "rgba(0,0,0,0.6)",
//             zIndex: 9998,
//           }}
//         />
//       )}

//       {/* MAP WRAPPER */}
//       <div
//         style={{
//           position: isFullScreen ? "fixed" : "relative",
//           inset: isFullScreen ? 0 : undefined,
//           width: isFullScreen ? "100vw" : "100%",
//           height: isFullScreen ? "100vh" : "100%",
//           zIndex: isFullScreen ? 9999 : "auto",
//           display: "flex",
//           flexDirection: "column",
//           background: colors.background,
//         }}
//       >
//         {/* HEADER */}
//         <div
//           style={{
//             padding: "8px 14px",
//             display: "flex",
//             alignItems: "center",
//             borderBottom: `1px solid ${colors.border}`,
//             background: colors.surface,
//           }}
//         >
//           <span style={{ color: colors.primary, fontSize: 12 }}>
//            TACTICAL MAP · DF TRIANGULATION
//           </span>
//       <div
//         style={{
//           position: isFullScreen ? "fixed" : "relative",
//           inset: isFullScreen ? 0 : undefined,
//           width: isFullScreen ? "100vw" : "100%",
//           height: isFullScreen ? "100vh" : "100%",
//           zIndex: isFullScreen ? 9999 : "auto",
//           background: C.bg,
//           border: isFullScreen ? "none" : `1px solid ${C.border}`,
//           borderRadius: isFullScreen ? 0 : 10,
//           overflow: "hidden",
//           display: "flex",
//           flexDirection: "column",
//           boxShadow: isFullScreen ? "0 0 40px rgba(0,0,0,0.6)" : undefined,
//         }}
//       >
//         {/* HEADER */}
//         <div
//           style={{
//             padding: "8px 14px",
//             borderBottom: `1px solid ${C.border}`,
//             background: "rgba(0,229,255,0.04)",
//             display: "flex",
//             alignItems: "center",
//             gap: 8,
//             flexShrink: 0,
//           }}
//         >
//           <div
//             style={{
//               width: 6,
//               height: 6,
//               borderRadius: "50%",
//               background: C.cyan,
//               boxShadow: `0 0 6px ${C.cyan}`,
//             }}
//           />

//           <span
//             style={{
//               fontSize: 11,
//               fontWeight: 600,
//               color: "#e0f7ff",
//               letterSpacing: "0.8px",
//               fontFamily: "'Inter', system-ui, sans-serif",
//             }}
//           >
//             TACTICAL MAP · DF TRIANGULATION
//           </span>

//           <span
//             style={{
//               marginLeft: "auto",
//               fontSize: 10,
//               fontFamily: "'Inter', system-ui, sans-serif",
//               color: C.muted,
//             }}
//           >
//             {stations.length} STATIONS
//             {triangulationStations.length >= 2 && centroid
//               ? " · TRIANGULATED"
//               : ""}
//           </span>

//           {/* FULLSCREEN BUTTON */}
//           <button
//             onClick={() => setIsFullScreen((prev) => !prev)}
//             style={{
//               marginLeft: 10,
//               padding: "4px 10px",
//               fontSize: 10,
//               borderRadius: 6,
//               border: `1px solid ${C.border}`,
//               background: "rgba(0,229,255,0.08)",
//               color: "#e0f7ff",
//               cursor: "pointer",
//             }}
//           >
//             {isFullScreen ? "Exit Fullscreen" : "Fullscreen"}
//           </button>
//         </div>

//         {/* MAP */}
//         <div style={{ flex: 1, position: "relative" }}>
//           <MapContainer
//             center={center}
//             zoom={6}
//             style={{ width: "100%", height: "100%" }}
//             zoomControl
//           >
//             <ResizeMap isFullScreen={isFullScreen} />

//             <TileLayer
//               url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
//               attribution=""
//             />
//             <DFLines stations={stations} systemIds={systemIds} />

//             {stations.map((st) => {
//               const color = systemColor(st.system_id, systemIds);
//               const isSelected =
//                 selectedSystems.length === 0 ||
//                 selectedSystems.includes(st.system_id);
//               const r = latestBySystem[st.system_id];

//               return (
//                 <React.Fragment key={st.system_id}>
//                   <Circle
//                     center={[st.lat, st.lon]}
//                     radius={50000}
//                     pathOptions={{
//                       color,
//                       weight: 1,
//                       fillOpacity: 0.04,
//                       opacity: 0.35,
//                     }}
//                   />

//                   <Marker
//                     position={[st.lat, st.lon]}
//                     icon={makeStationIcon(color, isSelected)}
//                   >
//                     <Popup>
//                       <div
//                         style={{
//                           fontSize: 12,
//                           lineHeight: 1.8,
//                           minWidth: 150,
//                           background: "#0b1a2e",
//                           color: "#c8dff0",
//                           padding: 8,
//                           borderRadius: 6,
//                         }}
//                       >
//                         <b style={{ color }}>{st.system_id}</b>
//                         <br />
//                         {r && (
//                           <>
//                             Freq: <b>{r.freq.toFixed(1)} MHz</b>
//                             <br />
//                             Power: <b>{r.power.toFixed(0)} dBm</b>
//                             <br />
//                             DOA:{" "}
//                             <b>{isNaN(r.doa) ? "—" : `${r.doa.toFixed(0)}°`}</b>
//                           </>
//                         )}
//                       </div>
//                     </Popup>
//                   </Marker>
//                 </React.Fragment>
//               );
//             })}

//             {centroid && (
//               <Marker
//                 position={[centroid.lat, centroid.lng]}
//                 icon={makeCentroidIcon()}
//               >
//                 <Popup>
//                   <div
//                     style={{
//                       fontSize: 12,
//                       background: "#0b1a2e",
//                       color: "#c8dff0",
//                       padding: 8,
//                       borderRadius: 6,
//                     }}
//                   >
//                     <b style={{ color: "#ef4444" }}>⚠ TRIANGULATED TARGET</b>
//                     <br />
//                     Stations: {triangulationStations.length}
//                     <br />
//                     Intersections: {intersections.length}
//                     <br />
//                     Lat: {centroid.lat.toFixed(5)}
//                     <br />
//                     Lon: {centroid.lng.toFixed(5)}
//                   </div>
//                 </Popup>
//               </Marker>
//             )}
//           </MapContainer>

//           {/* LEGEND */}
//           <div
//             style={{
//               position: "absolute",
//               bottom: 12,
//               right: 12,
//               zIndex: 1000,
//               background: "rgba(6,13,26,0.92)",
//               border: `1px solid ${C.border}`,
//               borderRadius: 8,
//               padding: "8px 12px",
//               fontSize: 10,
//               fontFamily: "'Inter', system-ui, sans-serif",
//               display: "flex",
//               flexDirection: "column",
//               gap: 5,
//             }}
//           >
//             {activeIds.map((sid) => (
//               <div key={sid} style={{ display: "flex", gap: 6 }}>
//                 <div
//                   style={{
//                     width: 8,
//                     height: 8,
//                     borderRadius: "50%",
//                     background: systemColor(sid, systemIds),
//                   }}
//                 />
//                 <span style={{ color: C.muted }}>{sid}</span>
//               </div>
//             ))}
//           </div>
//         </div>
//       </div>
//     </>
//   );
// }




import React, { useEffect, useRef } from "react";
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Circle,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
 
import { useDFContext } from "../context/DFContext";
import {
  triangulate,
  getBearingLine,
  systemColor,
  type Station,
} from "../utils/triangulation";
 
import { useTheme } from "../../../context/ThemeContext";
 
/* ---------------- LEAFLET FIX ---------------- */
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl:
    "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl:
    "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl:
    "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});
 
/* ---------------- ICONS ---------------- */
function makeStationIcon(color: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32">
    <circle cx="16" cy="16" r="14" fill="${color}22" stroke="${color}" stroke-width="2"/>
    <circle cx="16" cy="16" r="6" fill="${color}" stroke="white" stroke-width="1"/>
  </svg>`;
 
  return L.divIcon({
    html: svg,
    className: "",
    iconSize: [32, 32],
    iconAnchor: [16, 16],
  });
}
 
function makeCentroidIcon() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36">
    <circle cx="18" cy="18" r="16" fill="rgba(239,68,68,0.15)" stroke="#ef4444" stroke-width="2"/>
    <circle cx="18" cy="18" r="8" fill="rgba(239,68,68,0.3)" stroke="#ef4444" stroke-width="1.5"/>
    <circle cx="18" cy="18" r="3" fill="#ef4444"/>
    <line x1="18" y1="2" x2="18" y2="10" stroke="#ef4444" stroke-width="1.5"/>
    <line x1="18" y1="26" x2="18" y2="34" stroke="#ef4444" stroke-width="1.5"/>
    <line x1="2" y1="18" x2="10" y2="18" stroke="#ef4444" stroke-width="1.5"/>
    <line x1="26" y1="18" x2="34" y2="18" stroke="#ef4444" stroke-width="1.5"/>
  </svg>`;
  return L.divIcon({
    html: svg,
    className: "",
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -18],
  });
}
 
let _animInjected = false;
function injectAnim() {
  if (_animInjected || typeof document === "undefined") return;
  _animInjected = true;
  const s = document.createElement("style");
  s.textContent = `@keyframes dfDash { to { stroke-dashoffset: -20; } } .df-line { animation: dfDash 1.2s linear infinite; }`;
  document.head.appendChild(s);
}
 
function DFLines({
  stations,
  systemIds,
}: {
  stations: Station[];
  systemIds: string[];
}) {
  const map = useMap();
  const groupRef = useRef<L.LayerGroup | null>(null);
 
  useEffect(() => {
    injectAnim();
    if (groupRef.current) map.removeLayer(groupRef.current);
    const group = L.layerGroup().addTo(map);
    groupRef.current = group;
 
    // ── 1. Geodesic bearing lines per station ─────────────────────────────
    stations.forEach((st) => {
      if (isNaN(st.bearing)) return;
      const color = systemColor(st.system_id, systemIds);
      const coords = getBearingLine(st.lat, st.lon, st.bearing, 150);
 
      const line = L.polyline(coords, {
        color,
        weight: 2.5,
        opacity: 0.9,
        dashArray: "8 5",
      });
      line.on("add", () => {
        const el = (line as any)._path as SVGPathElement | undefined;
        if (el) el.classList.add("df-line");
      });
      line.addTo(group);
    });
 
    // ── 2. Triangulation ──────────────────────────────────────────────────
    const validStations = stations.filter((st) => !isNaN(st.bearing));
    if (validStations.length >= 2) {
      const { intersections, centroid } = triangulate(validStations);
 
      // Yellow circle markers at each pairwise intersection
      intersections.forEach((pt) => {
        L.circleMarker([pt.lat, pt.lng], {
          radius: 6,
          color: "#facc15",
          fillColor: "#facc15",
          fillOpacity: 0.85,
          weight: 2,
        })
          .bindTooltip("Intersection", { className: "df-tooltip" })
          .addTo(group);
      });
 
      if (centroid) {
        // Dashed lines from each station to centroid
        validStations.forEach((st) => {
          L.polyline(
            [
              [st.lat, st.lon],
              [centroid.lat, centroid.lng],
            ],
            {
              color: "#ef444466",
              weight: 1.5,
              dashArray: "4 6",
            },
          ).addTo(group);
        });
 
        // Triangle polygon when 3 stations
        if (validStations.length >= 3 && intersections.length >= 3) {
          L.polygon(
            intersections.map((p) => [p.lat, p.lng] as [number, number]),
            {
              color: "#ef4444",
              weight: 1.5,
              fillColor: "#ef4444",
              fillOpacity: 0.07,
            },
          ).addTo(group);
        }
      }
    }
 
    return () => {
      map.removeLayer(group);
    };
  }, [stations, systemIds, map]);
 
  return null;
}
 

/* ---------------- RESIZE FIX ---------------- */
function ResizeMap({ isFullScreen }: { isFullScreen: boolean }) {
  const map = useMap();
 
  useEffect(() => {
    const t = setTimeout(() => {
      map.invalidateSize();
    }, 200);
 
    return () => clearTimeout(t);
  }, [isFullScreen, map]);
 
  return null;
}
 
/* ---------------- MAIN MAP ---------------- */
export default function MapView() {
  const { latestBySystem, systemIds, selectedSystems } =
    useDFContext();
 
  const { theme } = useTheme();
 
  const colors = theme?.colors || {
    background: "#060d1a",
    surface: "#0b1220",
    border: "#0e2a45",
    primary: "#00e5ff",
  };
 
  const [isFullScreen, setIsFullScreen] = React.useState(false);
 
  /* ESC KEY EXIT (FIXED GLOBAL LISTENER) */
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsFullScreen(false);
    };
 
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
 
  const activeIds =
    selectedSystems.length > 0 ? selectedSystems : systemIds;
 
  const stations: Station[] = activeIds
    .map((sid) => {
      const r = latestBySystem[sid];
      if (!r) return null;
 
      const lat = Number(r.lat);
      const lon = Number(r.lon);
 
      if (isNaN(lat) || isNaN(lon)) return null;
 
      return {
        system_id: sid,
        lat,
        lon,
        bearing: r.doa,
      };
    })
    .filter(Boolean) as Station[];
 
  const center: [number, number] = stations.length
    ? [
        stations.reduce((a, b) => a + b.lat, 0) / stations.length,
        stations.reduce((a, b) => a + b.lon, 0) / stations.length,
      ]
    : [20.5937, 78.9629];
 
  const triangulationStations = stations.filter(
    (s) => !isNaN(s.bearing)
  );
 
  const { centroid } =
    triangulationStations.length >= 2
      ? triangulate(triangulationStations)
      : { centroid: null };
 
  return (
    <>
      {/* BACKDROP (IMPORTANT LIKE OLD CODE) */}
      {isFullScreen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.6)",
            zIndex: 9998,
          }}
        />
      )}
 
      {/* MAP WRAPPER */}
      <div
        style={{
          position: isFullScreen ? "fixed" : "relative",
          inset: isFullScreen ? 0 : undefined,
          width: isFullScreen ? "100vw" : "100%",
          height: isFullScreen ? "100vh" : "100%",
          zIndex: isFullScreen ? 9999 : "auto",
          display: "flex",
          flexDirection: "column",
          background: colors.background,
        }}
      >
        {/* HEADER */}
        <div
          style={{
            padding: "8px 14px",
            display: "flex",
            alignItems: "center",
            borderBottom: `1px solid ${colors.border}`,
            background: colors.surface,
          }}
        >
          <span style={{ color: colors.primary, fontSize: 12 }}>
           TACTICAL MAP · DF TRIANGULATION
          </span>
 
          <button
            onClick={() => setIsFullScreen((p) => !p)}
            style={{
              marginLeft: "auto",
              padding: "4px 10px",
              fontSize: 11,
              border: `1px solid ${colors.border}`,
              background: colors.surface,
              color: colors.primary,
              cursor: "pointer",
            }}
          >
            {isFullScreen ? "Exit (ESC)" : "Fullscreen"}
          </button>
        </div>
 
        {/* MAP */}
        <div style={{ flex: 1 }}>
          <MapContainer
            center={center}
            zoom={6}
            style={{ width: "100%", height: "100%" }}
          >
            <ResizeMap isFullScreen={isFullScreen} />
 
            <TileLayer
              url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
            />

            <DFLines stations={stations} systemIds={systemIds} />

 
            {stations.map((st) => (
              <React.Fragment key={st.system_id}>
                <Circle
                  center={[st.lat, st.lon]}
                  radius={50000}
                  pathOptions={{
                    color: systemColor(st.system_id, systemIds),
                    weight: 1,
                    fillOpacity: 0.05,
                  }}
                />
 
                <Marker
                  position={[st.lat, st.lon]}
                  icon={makeStationIcon(
                    systemColor(st.system_id, systemIds)
                  )}
                >
                  <Popup>
                    <b>{st.system_id}</b>
                  </Popup>
                </Marker>
              </React.Fragment>
            ))}
 
            {centroid && (
              <Marker
                position={[centroid.lat, centroid.lng]}
                icon={makeCentroidIcon()}
              >
                <Popup>Target</Popup>
              </Marker>
            )}
          </MapContainer>
        </div>
      </div>
    </>
  );
}
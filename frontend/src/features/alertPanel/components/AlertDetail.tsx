// import { getApiBaseUrl } from "../../../api/endpoints";
// import { useContext, useMemo, useState, CSSProperties, useEffect } from "react";
// import { ThemeContext } from "../../../context/ThemeContext";
// import { Alert } from "../types/alert.types";
// import { formatLabel } from "../../../utils/alertTitle";
// import {
//   acknowledgeAlert,
//   progressAlert,
//   resolveAlert,
//   launchSop,
//   completeSopStep,
//   addSopStepNote,
// } from "../services/alertApi";
// import { getSopByAlert } from "../services/alertApi";
// import { getAlerts } from "../services/alertService";
// import { useAlertStore } from "../store/alertStore";
// import { getAssets, AssetRecord } from "../../../api/assets";

// type StepStatus = "pending" | "active" | "completed" | "skipped";
// type AlertStatus =
//   | "NEW"
//   | "ACKNOWLEDGED"
//   | "IN_PROGRESS"
//   | "RESOLVED"
//   | "CLOSED";

// type AlertDetailProps = {
//   selectedAlert: Alert | null;
//   onUpdated?: () => void | Promise<void>;
// };

// type Step = {
//   id: string;
//   stepOrder: number;
//   title: string;
//   desc: string;
//   status: StepStatus;
//   assigned?: string;
//   startedAt?: string;
//   completedAt?: string;
//   duration?: string;
//   note?: string;
// };

// function getUI(isDark: boolean) {
//   return {
//     isDark,

//     bg: isDark
//       ? "linear-gradient(180deg, rgba(2,12,27,0.98), rgba(3,18,36,0.96))"
//       : "linear-gradient(180deg, #ffffff, #f8fafc)",

//     panel: isDark ? "rgba(2,12,27,0.5)" : "#ffffff",
//     panelSoft: isDark ? "rgba(15,23,42,0.68)" : "#f8fafc",
//     card: isDark ? "rgba(15,23,42,0.62)" : "#ffffff",

//     text: isDark ? "#e5eefc" : "#0f172a",
//     textSoft: isDark ? "#cbd5e1" : "#334155",
//     muted: isDark ? "#94a3b8" : "#475569",
//     muted2: isDark ? "#7c8aa3" : "#64748b",

//     border: isDark ? "rgba(14,165,233,0.22)" : "rgba(14,165,233,0.25)",
//     borderSoft: isDark ? "rgba(148,163,184,0.14)" : "rgba(15,23,42,0.12)",

//     accent: isDark ? "#38bdf8" : "#0284c7",
//     danger: "#ef4444",
//     warning: "#f59e0b",
//     success: "#22c55e",

//     railPending: isDark ? "#1e293b" : "#cbd5e1",

//     inputBg: isDark ? "rgba(15,23,42,0.9)" : "#ffffff",
//     secondaryBtnBg: isDark ? "rgba(15,23,42,0.72)" : "#ffffff",

//     shadow: isDark ? "none" : "0 8px 24px rgba(15,23,42,0.08)",
//   };
// }

// function normalizeStatus(status?: string): AlertStatus {
//   const s = status?.toUpperCase().replace("-", "_");

//   if (s === "ACKNOWLEDGED") return "ACKNOWLEDGED";
//   if (s === "IN_PROGRESS") return "IN_PROGRESS";
//   if (s === "RESOLVED") return "RESOLVED";
//   if (s === "CLOSED") return "CLOSED";

//   return "NEW";
// }

// function getCurrentTime() {
//   return new Date().toLocaleTimeString("en-IN", {
//     hour12: false,
//     hour: "2-digit",
//     minute: "2-digit",
//     second: "2-digit",
//   });
// }

// function getCurrentDateTime() {
//   return new Date().toLocaleString("en-IN", {
//     day: "2-digit",
//     month: "2-digit",
//     year: "numeric",
//     hour: "2-digit",
//     minute: "2-digit",
//     second: "2-digit",
//     hour12: false,
//   });
// }

// function formatDateIST(isoString?: string | null) {
//   if (!isoString) return "-";
//   const date = new Date(isoString);
//   if (isNaN(date.getTime())) return "-";
//   return date.toLocaleString("en-IN", {
//     day: "2-digit",
//     month: "2-digit",
//     year: "numeric",
//     hour: "2-digit",
//     minute: "2-digit",
//     second: "2-digit",
//     hour12: true,
//   });
// }

// function createPendingSteps(): Step[] {
//   return [
//     {
//       id: "local-step-1",
//       stepOrder: 1,
//       title: "VERIFY SIGNAL DATA",
//       desc: "Validate incoming signal, alert source, location and severity.",
//       status: "pending",
//     },
//     {
//       id: "local-step-2",
//       stepOrder: 2,
//       title: "CROSS-CHECK RF / DF / JAMMER DATA",
//       desc: "Check related module data before taking operational action.",
//       status: "pending",
//     },
//     {
//       id: "local-step-3",
//       stepOrder: 3,
//       title: "CONFIRM OPERATIONAL IMPACT",
//       desc: "Confirm whether the alert impacts active operations.",
//       status: "pending",
//     },
//     {
//       id: "local-step-4",
//       stepOrder: 4,
//       title: "RESOLVE ALERT",
//       desc: "Resolve the alert after SOP verification is completed.",
//       status: "pending",
//     },
//   ];
// }

// function mapBackendSopSteps(sop: any): Step[] {
//   return (sop?.steps || []).map((step: any) => ({
//     id: step.id,
//     stepOrder: step.step_order,
//     title: step.title,
//     desc: step.description,
//     status: (step.status || "PENDING").toLowerCase() as StepStatus,

//     assigned: step.assigned_to || "Operator 1",

//     startedAt: step.started_at
//       ? new Date(step.started_at).toLocaleTimeString("en-IN")
//       : undefined,

//     completedAt: step.completed_at
//       ? new Date(step.completed_at).toLocaleTimeString("en-IN")
//       : undefined,

//     duration:
//       step.completed_at && step.started_at
//         ? `${Math.max(
//           1,
//           Math.round(
//             (new Date(step.completed_at).getTime() -
//               new Date(step.started_at).getTime()) /
//             60000
//           )
//         )} min`
//         : step.status === "ACTIVE"
//           ? "LIVE"
//           : undefined,

//     note: step.note || "",
//   }));
// }

// export default function AlertDetail({
//   selectedAlert,
//   onUpdated,
// }: AlertDetailProps) {
//   const theme = useContext(ThemeContext);
//   const isDark = theme?.mode !== "light";
//   const ui = getUI(isDark);
//   const setAlerts = useAlertStore((s) => s.setAlerts);
//   const [alertStatus, setAlertStatus] = useState<AlertStatus>(
//     normalizeStatus(selectedAlert?.status)
//   );

//   const [sopLaunched, setSopLaunched] = useState(false);
//   const [steps, setSteps] = useState<Step[]>(createPendingSteps());
//   const [openNote, setOpenNote] = useState<string | null>(null);
//   const [noteInput, setNoteInput] = useState<Record<string, string>>({});
//   const [isActionLoading, setIsActionLoading] = useState(false);
//   const [previewImage, setPreviewImage] = useState<string | null>(null);
//   const [dfAssets, setDfAssets] = useState<AssetRecord[]>([]);

//   useEffect(() => {
//     let isMounted = true;
//     getAssets()
//       .then((res) => {
//         if (!isMounted) return;
//         const list = Array.isArray(res?.data) ? res.data : [];
//         setDfAssets(list);
//       })
//       .catch((err) => {
//         console.error("Failed to load assets for alert details:", err);
//       });
//     return () => {
//       isMounted = false;
//     };
//   }, []);

//   useEffect(() => {
//     const loadSop = async () => {
//       if (!selectedAlert) return;

//       try {
//         const nextStatus = normalizeStatus(selectedAlert.status);

//         setAlertStatus(nextStatus);
//         setSopLaunched(false);
//         setSteps(createPendingSteps());
//         setOpenNote(null);
//         setNoteInput({});

//         // If SOP has not started yet
//         if (
//           nextStatus !== "ACKNOWLEDGED" &&
//           nextStatus !== "IN_PROGRESS" &&
//           nextStatus !== "RESOLVED"
//         ) {
//           return;
//         }

//         const sop = await getSopByAlert(selectedAlert.id);

//         if (!sop) return;

//         setSopLaunched(true);

//         const backendSteps = mapBackendSopSteps(sop);

//         setSteps(backendSteps);

//         const completedSteps = backendSteps.filter(
//           (step) => step.status === "completed"
//         ).length;

//         const totalSteps = backendSteps.length;

//         if (completedSteps === totalSteps && totalSteps > 0) {
//           if (nextStatus !== "RESOLVED") {
//             await resolveAlert(selectedAlert.id);
//           }

//           setAlertStatus("RESOLVED");

//           const res = await getAlerts();
//           setAlerts(res.items);

//           return;
//         }

//         setAlertStatus(
//           sop.status === "COMPLETED"
//             ? "RESOLVED"
//             : "IN_PROGRESS"
//         );
//       } catch (error) {
//         console.log("No SOP launched yet", error);
//       }
//     };

//     loadSop();
//   }, [selectedAlert?.id, selectedAlert?.status]);
//   const progress = useMemo(() => {
//     if (!sopLaunched) return 0;

//     const completed = steps.filter(
//       (s) => s.status === "completed" || s.status === "skipped"
//     ).length;

//     return Math.round((completed / steps.length) * 100);
//   }, [steps, sopLaunched]);

//   const currentActiveStep = steps.find((s) => s.status === "active");

//   // Derives the camera/MQTT-sourced alert detail (event data + evidence images)
//   // from the raw `other` payload the backend preserves on module alerts.
//   const cameraDetails = useMemo(() => {
//     const other = (selectedAlert?.other || {}) as Record<string, any>;

//     const isBase64Image = (val: any): boolean => {
//       if (typeof val !== "string") return false;
//       if (val.startsWith("data:image/")) return true;
//       if (val.length > 500 && /^[A-Za-z0-9+/=]+$/.test(val.replace(/\s/g, ""))) {
//         const prefix = val.substring(0, 15);
//         if (prefix.includes("/9j/") || prefix.includes("iVBORw0KGgo") || prefix.includes("R0lGODlh")) {
//           return true;
//         }
//       }
//       return false;
//     };

//     const imageKeys = [
//       "snapshot", "snapshoturl", "snapshotapacheurl",
//       "plateimgpath", "violationimgpath", "driverimgpath",
//       "plateimg", "violationimg", "driverimg", "image", "img",
//     ];

//     const isImageEntry = (key: string, val: any): boolean => {
//       if (typeof val !== "string" || val.trim() === "") return false;
//       const kLower = key.toLowerCase();
//       if (kLower.includes("playback")) return false; // video link, not an image
//       const isImgKey = imageKeys.some((ik) => kLower.includes(ik));
//       return isImgKey || isBase64Image(val) || val.startsWith("http") || val.startsWith("/");
//     };

//     const isRawJson = (val: any): boolean => {
//       if (typeof val !== "string") return false;
//       const trimmed = val.trim();
//       return (trimmed.startsWith("{") && trimmed.endsWith("}")) || (trimmed.startsWith("[") && trimmed.endsWith("]"));
//     };

//     const isAccessControl =
//       String(selectedAlert?.module || (selectedAlert as any)?.module_id || "").toLowerCase() === "access_control" ||
//       String(selectedAlert?.module || (selectedAlert as any)?.module_id || "").toLowerCase() === "accesscontrol" ||
//       Boolean(other.employee_name || other.employee_code || other.door_name || other.event_category === "access_control");

//     const persistedSeverity = (selectedAlert?.severity || "").toUpperCase();

//     const envelope = isAccessControl
//       ? {
//           eventName: other.result ? formatLabel(String(other.result)) : "—",
//           alertType: "ACCESS CONTROL",
//           cameraName: other.door_name || "—",
//           cameraId: other.employee_name || other.employee_code || "—",
//           alertTime: other.occurred_at ? new Date(other.occurred_at).toLocaleTimeString() : "—",
//           severity: persistedSeverity || (other.result && other.result !== "GRANTED" ? "HIGH" : "LOW"),
//           deviceIp: other.device_name || "—",
//           taskName: other.method || "—",
//           zoneId: other.zone_name || "—",
//         }
//       : {
//           eventName: other.event_name || "—",
//           alertType: other.alert_type || "—",
//           cameraName: other.camera_name || "—",
//           cameraId: other.camera_id || "—",
//           alertTime: other.alert_time ? new Date(other.alert_time).toLocaleTimeString() : "—",
//           severity: persistedSeverity || (other.severity ? String(other.severity).toUpperCase() : "—"),
//           deviceIp: other.device_ip || "—",
//           taskName: other.task_name || "—",
//           zoneId: other.zone_id || "—",
//         };

//     const metadata = (other.metadata || {}) as Record<string, any>;
//     const detectionAttributes: { label: string; value: string }[] = [];
//     const images: { label: string; url: string }[] = [];
//     const seenUrls = new Set<string>();

//     const resolveEvidenceUrl = (url: string): string => {
//       if (!url) return url;
//       const trimmed = url.trim();
//       if (trimmed.startsWith("data:")) return trimmed;

//       const configuredBase = (import.meta as any).env?.VITE_API_BASE_URL as string | undefined;
//       const base = configuredBase && configuredBase.trim().length > 0
//         ? configuredBase
//         : getApiBaseUrl();

//       if (trimmed.startsWith("/api/")) {
//         return `${base}${trimmed}`;
//       }

//       return `${base}/api/vms/image-proxy?url=${encodeURIComponent(trimmed)}`;
//     };

//     for (const [key, val] of Object.entries({ ...other, ...metadata })) {
//       if (isImageEntry(key, val)) {
//         const isBase64 = isBase64Image(val);
//         const rawSrc =
//           isBase64 && !(val as string).startsWith("data:")
//             ? `data:image/jpeg;base64,${(val as string).trim()}`
//             : (val as string).trim();
//         const src = resolveEvidenceUrl(rawSrc);
//         if (seenUrls.has(src)) continue;
//         seenUrls.add(src);
//         images.push({ label: formatLabel(key), url: src });
//       }
//     }

//     if (isAccessControl) {
//       const accessAttrKeys = [
//         "attendance_type",
//         "office_name",
//         "department_name",
//         "shift_name",
//         "temperature",
//       ];
//       for (const key of accessAttrKeys) {
//         const val = other[key];
//         if (
//           val === null ||
//           val === undefined ||
//           val === "" ||
//           String(val).toLowerCase() === "unknown"
//         ) {
//           continue;
//         }
//         const renderedVal = key === "temperature" ? `${val}°` : String(val);
//         detectionAttributes.push({ label: formatLabel(key), value: renderedVal });
//       }
//     } else {
//       for (const [key, val] of Object.entries(metadata)) {
//         if (isImageEntry(key, val)) continue;
//         const kLower = key.toLowerCase();
//         if (kLower === "plateid" || kLower === "plate_id") continue;
//         if (
//           val === null ||
//           val === undefined ||
//           val === "" ||
//           val === -1 ||
//           String(val).toLowerCase() === "unknown" ||
//           String(val) === "-1" ||
//           val === false ||
//           String(val).toLowerCase() === "false" ||
//           (key.toLowerCase() === "categorydataid" && String(val) === "0")
//         ) {
//           continue;
//         }
//         const numVal = Number(val);
//         let renderedVal: string;
//         if (kLower === "confidence" && !isNaN(numVal)) {
//           renderedVal = `${(numVal * 100).toFixed(1)}%`;
//         } else if (kLower === "frametimestamp" && !isNaN(numVal)) {
//           renderedVal = new Date(numVal).toLocaleTimeString();
//         } else {
//           renderedVal = String(val);
//         }
//         detectionAttributes.push({ label: formatLabel(key), value: renderedVal });
//       }
//     }

//     const rawMsg = other.message || "";
//     const isMessageValid =
//       rawMsg && !isRawJson(rawMsg) && String(rawMsg).toLowerCase() !== "unknown" && String(rawMsg) !== "—";

//     const hasData = Boolean(
//       other.event_name ||
//         other.camera_name ||
//         other.device_ip ||
//         other.task_name ||
//         (isAccessControl && (other.employee_name || other.door_name)) ||
//         detectionAttributes.length ||
//         images.length
//     );

//     return { hasData, isAccessControl, envelope, detectionAttributes, images, rawMsg, isMessageValid };
//   }, [selectedAlert]);

//   const dfAlertDetails = useMemo(() => {
//     if (!selectedAlert) return null;

//     const alertType = (selectedAlert.type || "").toUpperCase();
//     const alertTitle = (selectedAlert.title || "").toUpperCase();

//     const isDfIntersection =
//       alertType === "DF_INTERSECTION" || alertTitle.includes("DF INTERSECTION");
//     const isRfTriangulation =
//       alertType === "RF_TRIANGULATION" ||
//       alertType === "RF_GEOLOCATION" ||
//       alertTitle.includes("RF TRIANGULATION") ||
//       alertTitle.includes("TRIANGULATION");

//     if (!isDfIntersection && !isRfTriangulation) return null;

//     const other = (selectedAlert.other || {}) as Record<string, any>;

//     // 1. LOCATION (selectedAlert.location.lat/lon)
//     let lat: number | null = null;
//     let lon: number | null = null;

//     if (
//       typeof selectedAlert.location?.lat === "number" &&
//       typeof selectedAlert.location?.lon === "number" &&
//       Number.isFinite(selectedAlert.location.lat) &&
//       Number.isFinite(selectedAlert.location.lon)
//     ) {
//       lat = selectedAlert.location.lat;
//       lon = selectedAlert.location.lon;
//     } else if (
//       typeof other.lat === "number" &&
//       typeof other.lon === "number" &&
//       Number.isFinite(other.lat) &&
//       Number.isFinite(other.lon)
//     ) {
//       lat = other.lat;
//       lon = other.lon;
//     }

//     const coordsFormatted =
//       lat !== null && lon !== null
//         ? `Lat: ${lat.toFixed(4)}, Lon: ${lon.toFixed(4)}`
//         : "Coordinates unavailable";

//     // 2. PARTICIPATING DFS & DISTANCES
//     let dfChain = "";
//     let distances: { name: string; distanceKm: number }[] = [];
//     const distancesUnavailableText = "Distance data unavailable";
//     const participantsUnavailableText = "Participant data unavailable";

//     if (isDfIntersection) {
//       // Priority 1: Persisted other.dfDistances
//       if (Array.isArray(other.dfDistances) && other.dfDistances.length > 0) {
//         const validDistances = other.dfDistances.filter(
//           (d: any) =>
//             d &&
//             typeof d.name === "string" &&
//             typeof d.distanceKm === "number" &&
//             !isNaN(d.distanceKm)
//         );
//         if (validDistances.length > 0) {
//           distances = validDistances;
//           dfChain = validDistances.map((d: any) => d.name.trim()).join(" ↔ ");
//         }
//       }

//       // Priority 2: Fallback to description participant parsing for legacy alerts
//       if (!dfChain && selectedAlert.description) {
//         const match = selectedAlert.description.match(/(?:between|from)\s+([^.]+)/i);
//         if (match && match[1]) {
//           const parts = match[1]
//             .split(/\s+(?:&|↔)\s+|,\s*/)
//             .map((s) => s.trim())
//             .filter(Boolean);
//           if (parts.length >= 2) {
//             dfChain = parts.join(" ↔ ");
//           } else if (parts.length === 1) {
//             dfChain = parts[0];
//           }

//           // Fallback distance calculation using currently available DF coordinates
//           if (distances.length === 0 && dfAssets.length > 0 && lat !== null && lon !== null) {
//             const R = 6371;
//             for (const name of parts) {
//               const asset = dfAssets.find((a) => {
//                 const aName = (a.name || a.id || "").trim().toLowerCase();
//                 const target = name.trim().toLowerCase();
//                 return aName === target || aName.includes(target) || target.includes(aName);
//               });
//               if (
//                 asset &&
//                 typeof asset.latitude === "number" &&
//                 typeof asset.longitude === "number" &&
//                 Number.isFinite(asset.latitude) &&
//                 Number.isFinite(asset.longitude)
//               ) {
//                 const dLat = ((lat - asset.latitude) * Math.PI) / 180;
//                 const dLon = ((lon - asset.longitude) * Math.PI) / 180;
//                 const a =
//                   Math.sin(dLat / 2) * Math.sin(dLat / 2) +
//                   Math.cos((asset.latitude * Math.PI) / 180) *
//                     Math.cos((lat * Math.PI) / 180) *
//                     Math.sin(dLon / 2) *
//                     Math.sin(dLon / 2);
//                 const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
//                 distances.push({ name: asset.name || name, distanceKm: R * c });
//               }
//             }
//           }
//         }
//       }
//     } else if (isRfTriangulation) {
//       // Priority 1: Persisted other.stationChain or other.stations
//       if (typeof other.stationChain === "string" && other.stationChain.trim()) {
//         dfChain = other.stationChain.trim();
//       } else if (Array.isArray(other.stations) && other.stations.length > 0) {
//         const names = other.stations
//           .map((st: any) =>
//             st.system_id || st.id || st.name
//               ? String(st.system_id || st.id || st.name).trim()
//               : ""
//           )
//           .filter(Boolean);
//         if (names.length >= 2) {
//           dfChain = names.join(" ↔ ");
//         } else if (names.length === 1) {
//           dfChain = names[0];
//         }
//       }

//       // Distance calculation from persisted station coordinates to centroid
//       if (
//         Array.isArray(other.stations) &&
//         other.stations.length > 0 &&
//         lat !== null &&
//         lon !== null
//       ) {
//         const R = 6371;
//         for (const st of other.stations) {
//           const stLat = st.lat ?? st.latitude;
//           const stLon = st.lon ?? st.longitude;
//           const stName = st.system_id || st.id || st.name;
//           if (
//             typeof stLat === "number" &&
//             typeof stLon === "number" &&
//             Number.isFinite(stLat) &&
//             Number.isFinite(stLon) &&
//             stName
//           ) {
//             const dLat = ((lat - stLat) * Math.PI) / 180;
//             const dLon = ((lon - stLon) * Math.PI) / 180;
//             const a =
//               Math.sin(dLat / 2) * Math.sin(dLat / 2) +
//               Math.cos((stLat * Math.PI) / 180) *
//                 Math.cos((lat * Math.PI) / 180) *
//                 Math.sin(dLon / 2) *
//                 Math.sin(dLon / 2);
//             const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
//             distances.push({ name: String(stName), distanceKm: R * c });
//           }
//         }
//       }
//     }

//     return {
//       isDfIntersection,
//       isRfTriangulation,
//       dfChain: dfChain || participantsUnavailableText,
//       coordsFormatted,
//       distances,
//       hasDistances: distances.length > 0,
//       distancesUnavailableText,
//     };
//   }, [selectedAlert, dfAssets]);

//   const handleAcknowledge = async () => {
//     if (!selectedAlert) return;

//     try {
//       setIsActionLoading(true);
//       await acknowledgeAlert(selectedAlert.id);

//       const res = await getAlerts();
//       setAlerts(res.items);

//       setAlertStatus("ACKNOWLEDGED");
//       setSopLaunched(false);
//       setSteps(createPendingSteps());

//       await onUpdated?.();
//     } catch (error) {
//       console.error(error);
//       window.alert("Failed to acknowledge alert");
//     } finally {
//       setIsActionLoading(false);
//     }
//   };

//   const handleLaunchSop = async () => {
//     if (!selectedAlert) return;

//     try {
//       setIsActionLoading(true);
//       const sop = await launchSop(selectedAlert.id);

//       // Update FastAPI status
//       await progressAlert(selectedAlert.id);

//       const res = await getAlerts();
//       setAlerts(res.items);
//       await onUpdated?.();

//       // Update React state
//       setSopLaunched(true);
//       setAlertStatus("IN_PROGRESS");

//       setSteps(mapBackendSopSteps(sop));



//     } catch (error) {
//       console.error(error);
//       window.alert("Failed to launch SOP");
//     } finally {
//       setIsActionLoading(false);
//     }
//   };

//   const handleResolve = async () => {
//     if (!selectedAlert) return;

//     try {
//       setIsActionLoading(true);
//       await resolveAlert(selectedAlert.id);

//       const res = await getAlerts();
//       setAlerts(res.items);

//       setAlertStatus("RESOLVED");

//       setSteps((prev) =>
//         prev.map((step) => ({
//           ...step,
//           status: "completed",
//           completedAt: step.completedAt || getCurrentTime(),
//           duration:
//             step.duration === "LIVE" ? "00:40" : step.duration || "00:40",
//         }))
//       );

//       await onUpdated?.();
//     } catch (error) {
//       console.error(error);
//       window.alert("Failed to resolve alert");
//     } finally {
//       setIsActionLoading(false);
//     }
//   };

//   const moveToNextStep = async (index: number) => {
//     const step = steps[index];

//     if (!step || step.status !== "active") return;

//     try {
//       setIsActionLoading(true);

//       const sop = await completeSopStep(step.id, step.note);

//       const mappedSteps = mapBackendSopSteps(sop);

//       setSteps(mappedSteps);

//       const completed = mappedSteps.filter(
//         (s) => s.status === "completed"
//       ).length;

//       if (completed === mappedSteps.length) {
//         await handleResolve();
//       }
//     } catch (err) {
//       console.error(err);
//       alert("Failed to complete SOP step");
//     } finally {
//       setIsActionLoading(false);
//     }
//   };

//   const saveNote = async (stepId: string) => {
//     const note = noteInput[stepId]?.trim();
//     if (!note) return;

//     try {
//       await addSopStepNote(stepId, note);

//       setSteps((prev) =>
//         prev.map((s) => (s.id === stepId ? { ...s, note } : s))
//       );

//       setOpenNote(null);
//     } catch (error) {
//       console.error(error);
//       window.alert("Failed to save note");
//     }
//   };

//   if (!selectedAlert) {
//     return (
//       <section style={container(ui)}>
//         <div style={emptyState}>
//           <h3 style={placeholderTitle(ui)}>No Alert Selected</h3>
//           <p style={placeholderText(ui)}>Select an alert from the left panel.</p>
//         </div>
//       </section>
//     );
//   }

//   return (
//     <section style={container(ui)}>
//       {/* PAGE HEADER */}
//       <div style={pageHeader(ui)}>
//         <div>
//           <div style={pageTitle(ui)}>
//             ALERT SOP PROCESS
//           </div>

//           <div style={pageSubtitle(ui)}>
//             Standard Operating Procedure • Incident Response Workflow
//           </div>
//         </div>

//         <div style={pageBadge(ui)}>
//           ACTIVE SOP
//         </div>
//       </div>

//       <div style={alertHeader(ui)}>
//         <div style={alertIconBox}>⌖</div>

//         <div style={alertMainInfo}>
//           <div style={titleRow}>
//             <h2 style={title(ui)}>{selectedAlert.title}</h2>
//             <span style={severityBadge}>
//               {selectedAlert.severity?.toUpperCase() || "N/A"}
//             </span>
//           </div>

//           <div style={subText(ui)}>
//             {`${selectedAlert.id} • ${selectedAlert.sourceDevice || "-"} • ${selectedAlert.sector || "-"
//               }`}
//           </div>
//         </div>
//       </div>

//       {cameraDetails.hasData && (
//         <div style={cameraSection(ui)}>
//           <div style={cameraSectionTitle(ui)}>ALERT DETAILS</div>
//           <div style={cameraGrid}>
//             <Meta ui={ui} label={cameraDetails.isAccessControl ? "RESULT" : "EVENT"} value={cameraDetails.envelope.eventName} />
//             <Meta ui={ui} label="ALERT TYPE" value={cameraDetails.envelope.alertType} />
//             <Meta ui={ui} label={cameraDetails.isAccessControl ? "DOOR" : "CAMERA"} value={cameraDetails.envelope.cameraName} />
//             <Meta ui={ui} label={cameraDetails.isAccessControl ? "EMPLOYEE" : "CAMERA ID"} value={cameraDetails.envelope.cameraId} />
//             <Meta ui={ui} label="TIME" value={cameraDetails.envelope.alertTime} />
//             <Meta ui={ui} label="SEVERITY" value={cameraDetails.envelope.severity} color={ui.danger} />
//           </div>

//           <div style={cameraSectionTitle(ui, true)}>EVENT DATA</div>
//           <div style={cameraGrid}>
//             {cameraDetails.detectionAttributes.map((attr, idx) => (
//               <Meta key={`${attr.label}-${idx}`} ui={ui} label={attr.label.toUpperCase()} value={attr.value} />
//             ))}
//             <Meta ui={ui} label={cameraDetails.isAccessControl ? "METHOD" : "TASK"} value={cameraDetails.envelope.taskName} />
//             <Meta ui={ui} label="ZONE" value={cameraDetails.envelope.zoneId} />
//           </div>

//           {cameraDetails.isMessageValid && (
//             <>
//               <div style={cameraSectionTitle(ui, true)}>MESSAGE</div>
//               <div style={{ color: ui.textSoft, fontSize: 11.5, lineHeight: 1.4 }}>
//                 {cameraDetails.rawMsg}
//               </div>
//             </>
//           )}

//           {cameraDetails.images.length > 0 && (
//             <>
//               <div style={cameraSectionTitle(ui, true)}>EVIDENCE</div>
//               <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
//                 {cameraDetails.images.map((img, idx) => (
//                   <div key={`${img.label}-${idx}`} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
//                     <span style={{ fontSize: 9, color: ui.muted }}>{img.label}</span>
//                     <img
//                       src={img.url}
//                       alt={img.label}
//                       style={{
//                         width: 110,
//                         height: 70,
//                         objectFit: "cover",
//                         borderRadius: 6,
//                         border: `1px solid ${ui.borderSoft}`,
//                         cursor: "pointer",
//                       }}
//                       onError={(e) => {
//                         (e.target as HTMLElement).style.display = "none";
//                       }}
//                       onClick={() => setPreviewImage(img.url)}
//                     />
//                   </div>
//                 ))}
//               </div>
//             </>
//           )}
//         </div>
//       )}

//       {dfAlertDetails && (
//         <div style={cameraSection(ui)}>
//           <div style={cameraSectionTitle(ui)}>ALERT DETAILS</div>
//           <div
//             style={{
//               display: "grid",
//               gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
//               gap: 10,
//             }}
//           >
//             <div style={metaItem(ui)}>
//               <div style={metaLabel(ui)}>
//                 {dfAlertDetails.isDfIntersection ? "INTERSECTION DFS" : "TRIANGULATION DFS"}
//               </div>
//               <div style={metaValue(ui)} title={dfAlertDetails.dfChain}>
//                 {dfAlertDetails.dfChain}
//               </div>
//             </div>

//             <div style={metaItem(ui)}>
//               <div style={metaLabel(ui)}>
//                 {dfAlertDetails.isDfIntersection ? "INTERSECTION LOCATION" : "CENTROID LOCATION"}
//               </div>
//               <div style={metaValue(ui)} title={dfAlertDetails.coordsFormatted}>
//                 {dfAlertDetails.coordsFormatted}
//               </div>
//             </div>

//             <div style={metaItem(ui)}>
//               <div style={metaLabel(ui)}>DISTANCE FROM DFS</div>
//               <div
//                 style={{
//                   ...metaValue(ui),
//                   whiteSpace: "normal",
//                   display: "flex",
//                   flexDirection: "column",
//                   gap: 3,
//                 }}
//               >
//                 {dfAlertDetails.hasDistances ? (
//                   dfAlertDetails.distances.map((d, idx) => (
//                     <div key={idx} style={{ fontSize: 11, lineHeight: 1.3 }}>
//                       Distance from {d.name}: {d.distanceKm.toFixed(1)} km
//                     </div>
//                   ))
//                 ) : (
//                   <div style={{ fontSize: 11, color: ui.muted }}>
//                     {dfAlertDetails.distancesUnavailableText}
//                   </div>
//                 )}
//               </div>
//             </div>
//           </div>
//         </div>
//       )}

//       <div style={summaryGrid(ui)}>
//         <Meta ui={ui} label="STATUS" value={alertStatus.replace("_", " ")} color={ui.accent} />
//         <Meta ui={ui} label="SOP STATUS" value={sopLaunched ? "LAUNCHED" : "NOT LAUNCHED"} color={ui.success} />
//         <Meta ui={ui} label="PROGRESS" value={`${progress}%`} color={ui.success} />
//         <Meta ui={ui} label="PRIORITY" value={selectedAlert.severity?.toUpperCase() || "-"} color={ui.warning} />
//         <Meta ui={ui} label="TYPE" value={selectedAlert.type?.toUpperCase() || "-"} />
//         <Meta ui={ui} label="FIRST SEEN" value={formatDateIST(selectedAlert.created_at || selectedAlert.timestamp)} />
//         <Meta ui={ui} label="LAST UPDATE" value={selectedAlert.updated_at ? formatDateIST(selectedAlert.updated_at) : "—"} />
//         <Meta ui={ui} label="SOURCE DEVICE" value={selectedAlert.sourceDevice || "—"} />
//         <Meta
//           ui={ui}
//           label="LOCATION"
//           value={
//             typeof selectedAlert.location?.lat === "number" &&
//             typeof selectedAlert.location?.lon === "number"
//               ? `Lat: ${selectedAlert.location.lat.toFixed(4)}, Lon: ${selectedAlert.location.lon.toFixed(4)}`
//               : "—"
//           }
//         />
//         <Meta ui={ui} label="ASSIGNED TO" value={selectedAlert.assignedTo || "-"} />
//       </div>

//       <div style={contentPanel}>
//         <div style={sopHeader(ui)}>
//           <div>
//             <span style={sopLabel(ui)}>SOP:</span>{" "}
//             <span style={sopName(ui)}>
//               ALERT RESPONSE PROTOCOL{" "}
//               <span style={sopCode(ui)}>(SOP_ALERT_RESPONSE)</span>
//             </span>
//           </div>

//           <div style={progressBox}>
//             <div style={progressTop(ui)}>
//               <span>PROGRESS</span>
//               <strong>{progress}%</strong>
//             </div>
//             <div style={progressTrack}>
//               <div style={progressFill(progress)} />
//             </div>
//           </div>
//         </div>

//         {alertStatus === "NEW" && (
//           <div style={gateBox(ui)}>
//             <h3 style={gateTitle(ui)}>Alert is NEW</h3>
//             <p style={gateText(ui)}>
//               Operator must acknowledge this alert before launching the SOP.
//             </p>

//             <button
//               style={primaryBtn}
//               disabled={isActionLoading}
//               onClick={handleAcknowledge}
//             >
//               {isActionLoading ? "ACKNOWLEDGING..." : "✓ ACKNOWLEDGE ALERT"}
//             </button>
//           </div>
//         )}

//         {alertStatus === "ACKNOWLEDGED" && !sopLaunched && (
//           <div style={gateBox(ui)}>
//             <h3 style={gateTitle(ui)}>Alert Acknowledged</h3>
//             <p style={gateText(ui)}>
//               The alert is accepted by the operator. Now launch SOP to start the
//               response process.
//             </p>

//             <button
//               style={primaryBtn}
//               disabled={isActionLoading}
//               onClick={handleLaunchSop}
//             >
//               {isActionLoading ? "LAUNCHING..." : "🚀 LAUNCH SOP"}
//             </button>
//           </div>
//         )}

//         {(sopLaunched || alertStatus === "RESOLVED") && (
//           <>
//             <div style={timeline}>
//               {steps.map((step, index) => (
//                 <div key={step.id} style={timelineRow}>
//                   <div style={rail}>
//                     <div style={circle(step.status)}>
//                       {step.status === "completed" ? "✓" : step.stepOrder}
//                     </div>

//                     {index !== steps.length - 1 && (
//                       <div style={railLine(step.status, ui)} />
//                     )}
//                   </div>

//                   <div style={stepCard(step.status, ui)}>
//                     <div style={stepTop}>
//                       <div style={stepIcon(step.status)}>
//                         {step.status === "completed"
//                           ? "✓"
//                           : step.status === "active"
//                             ? "〽"
//                             : step.status === "skipped"
//                               ? "⏭"
//                               : "🔔"}
//                       </div>

//                       <div style={stepContent}>
//                         <div style={stepTitleRow}>
//                           <h3 style={stepTitle(step.status, ui)}>{step.title}</h3>
//                           <span style={stepStatusBadge(step.status)}>
//                             {step.status.toUpperCase()}
//                           </span>
//                         </div>

//                         <p style={stepDesc(ui)}>{step.desc}</p>

//                         <div style={stepMetaRow(ui)}>
//                           {step.status === "completed" && (
//                             <>
//                               <span>Completed by {step.assigned || "Operator 1"}</span>
//                               <span>Completed at {step.completedAt}</span>
//                             </>
//                           )}

//                           {step.status === "active" && (
//                             <>
//                               <span>Assigned to {step.assigned}</span>
//                               <span>Started at {step.startedAt}</span>
//                               <strong style={liveTime}>{step.duration}</strong>
//                             </>
//                           )}

//                           {step.status === "pending" && (
//                             <span>Waiting for previous step completion</span>
//                           )}

//                           {step.status === "skipped" && (
//                             <span>Skipped at {step.completedAt}</span>
//                           )}
//                         </div>

//                         {step.note && <div style={noteBox(ui)}>📝 {step.note}</div>}

//                         {step.status === "active" && alertStatus !== "RESOLVED" && (
//                           <>
//                             <div style={actionsRow}>
//                               <button
//                                 style={primaryBtn}
//                                 disabled={isActionLoading}
//                                 onClick={() => moveToNextStep(index)}
//                               >
//                                 {step.stepOrder === 4
//                                   ? "✓ COMPLETE & RESOLVE"
//                                   : "✓ MARK COMPLETE"}
//                               </button>

//                               <button
//                                 style={secondaryBtn(ui)}
//                                 onClick={() => setOpenNote(step.id)}
//                                 disabled={isActionLoading}
//                               >
//                                 ▣ ADD NOTE
//                               </button>

//                               <button style={secondaryBtn(ui)} disabled>
//                                 ⇄ FORWARD
//                               </button>

//                               <button style={secondaryBtn(ui)} disabled>
//                                 ▷ SKIP STEP
//                               </button>
//                             </div>

//                             {openNote === step.id && (
//                               <div style={noteEditor(ui)}>
//                                 <textarea
//                                   style={textarea(ui)}
//                                   placeholder="Add operational note..."
//                                   value={noteInput[step.id] || ""}
//                                   onChange={(e) =>
//                                     setNoteInput((prev) => ({
//                                       ...prev,
//                                       [step.id]: e.target.value,
//                                     }))
//                                   }
//                                 />

//                                 <div style={noteActionRow}>
//                                   <button
//                                     style={primaryBtnSmall}
//                                     onClick={() => saveNote(step.id)}
//                                   >
//                                     SAVE NOTE
//                                   </button>

//                                   <button
//                                     style={secondaryBtnSmall(ui)}
//                                     onClick={() => setOpenNote(null)}
//                                   >
//                                     CANCEL
//                                   </button>
//                                 </div>
//                               </div>
//                             )}
//                           </>
//                         )}
//                       </div>

//                       {step.duration && step.status !== "active" && (
//                         <div style={durationText(ui)}>{step.duration}</div>
//                       )}
//                     </div>
//                   </div>
//                 </div>
//               ))}
//             </div>

//             <div style={sopNotes(ui)}>
//               <div>
//                 <div style={sopNotesTitle(ui)}>SOP NOTES</div>
//                 <div style={sopNotesText(ui)}>
//                   {currentActiveStep
//                     ? `Currently executing: ${currentActiveStep.title}`
//                     : "All SOP steps completed."}
//                 </div>
//               </div>

//               <button
//                 style={addNoteMainBtn(ui)}
//                 onClick={() =>
//                   currentActiveStep && setOpenNote(currentActiveStep.id)
//                 }
//                 disabled={!currentActiveStep}
//               >
//                 ▣ ADD NOTE
//               </button>
//             </div>
//           </>
//         )}
//       </div>

//       {previewImage && (
//         <div
//           style={{
//             position: "fixed",
//             inset: 0,
//             zIndex: 99999,
//             background: "rgba(0,0,0,0.85)",
//             display: "flex",
//             alignItems: "center",
//             justifyContent: "center",
//             cursor: "zoom-out",
//           }}
//           onClick={() => setPreviewImage(null)}
//         >
//           <img
//             src={previewImage}
//             alt="Evidence Zoomed"
//             style={{
//               maxHeight: "90%",
//               maxWidth: "90%",
//               objectFit: "contain",
//               borderRadius: 8,
//               boxShadow: "0 8px 32px rgba(0,0,0,0.8)",
//               border: `1px solid ${ui.borderSoft}`,
//             }}
//           />
//         </div>
//       )}
//     </section>
//   );
// }

// function Meta({
//   label,
//   value,
//   color,
//   ui,
// }: {
//   label: string;
//   value: string;
//   color?: string;
//   ui: ReturnType<typeof getUI>;
// }) {
//   return (
//     <div style={metaItem(ui)} title={`${label}: ${value}`}>
//       <div style={metaLabel(ui)}>{label}</div>
//       <div style={{ ...metaValue(ui), color: color || ui.text }}>{value}</div>
//     </div>
//   );
// }

// /* ================= STYLES ================= */

// const container = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   width: "100%",
//   height: "100%",
//   minHeight: 0,
//   overflowY: "auto",
//   overflowX: "hidden",
//   display: "flex",
//   flexDirection: "column",
//   borderRadius: 12,
//   background: ui.bg,
//   border: `1px solid ${ui.border}`,
//   boxSizing: "border-box",
//   boxShadow: ui.shadow,
// });

// const emptyState: CSSProperties = {
//   flex: 1,
//   display: "flex",
//   flexDirection: "column",
//   justifyContent: "center",
//   alignItems: "center",
//   textAlign: "center",
//   padding: 24,
// };

// const alertHeader = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   display: "grid",
//   gridTemplateColumns: "44px minmax(0, 1fr)",
//   alignItems: "center",
//   gap: 12,
//   padding: "12px 20px",
//   borderBottom: `1px solid ${ui.borderSoft}`,
//   flexShrink: 0,
// });

// const pageHeader = (
//   ui: ReturnType<typeof getUI>
// ): CSSProperties => ({
//   display: "flex",
//   justifyContent: "space-between",
//   alignItems: "center",
//   padding: "14px 20px",
//   borderBottom: `1px solid ${ui.borderSoft}`,
//   background: ui.isDark
//     ? "linear-gradient(90deg, rgba(2,12,27,.98), rgba(15,23,42,.94))"
//     : "linear-gradient(90deg,#ffffff,#f8fafc)",
//   flexShrink: 0,
// });

// const pageTitle = (
//   ui: ReturnType<typeof getUI>
// ): CSSProperties => ({
//   fontSize: 18,
//   fontWeight: 800,
//   letterSpacing: "0.06em",
//   color: ui.text,
//   textTransform: "uppercase",
//   margin: 0,
//   lineHeight: 1.2,
// });

// const pageSubtitle = (
//   ui: ReturnType<typeof getUI>
// ): CSSProperties => ({
//   marginTop: 3,
//   fontSize: 12,
//   color: ui.muted,
//   lineHeight: 1.2,
// });

// const pageBadge = (
//   ui: ReturnType<typeof getUI>
// ): CSSProperties => ({
//   padding: "6px 14px",
//   borderRadius: 999,
//   background: "rgba(14,165,233,.12)",
//   border: `1px solid ${ui.accent}`,
//   color: ui.accent,
//   fontWeight: 800,
//   fontSize: 11,
//   letterSpacing: ".06em",
//   lineHeight: 1,
// });

// const alertIconBox: CSSProperties = {
//   width: 44,
//   height: 44,
//   borderRadius: 8,
//   display: "flex",
//   alignItems: "center",
//   justifyContent: "center",
//   background: "rgba(239,68,68,0.13)",
//   color: "#ef4444",
//   fontSize: 24,
// };

// const alertMainInfo: CSSProperties = { minWidth: 0 };

// const titleRow: CSSProperties = {
//   display: "flex",
//   alignItems: "center",
//   gap: 10,
// };

// const title = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   margin: 0,
//   color: ui.text,
//   fontSize: 17,
//   fontWeight: 800,
//   overflow: "hidden",
//   textOverflow: "ellipsis",
//   whiteSpace: "nowrap",
//   lineHeight: 1.2,
// });

// const severityBadge: CSSProperties = {
//   color: "#ef4444",
//   border: "1px solid rgba(239,68,68,0.6)",
//   background: "rgba(239,68,68,0.12)",
//   borderRadius: 4,
//   padding: "3px 8px",
//   fontSize: 10.5,
//   fontWeight: 900,
//   lineHeight: 1,
// };

// const subText = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   color: ui.muted,
//   fontSize: 11.5,
//   marginTop: 3,
//   lineHeight: 1.2,
// });

// const cameraSection = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   margin: "12px 20px 0",
//   padding: "12px 16px 14px",
//   borderRadius: 8,
//   background: ui.panel,
//   border: `1px solid ${ui.borderSoft}`,
//   flexShrink: 0,
// });

// const cameraSectionTitle = (
//   ui: ReturnType<typeof getUI>,
//   withDivider = false
// ): CSSProperties => ({
//   fontSize: 10.5,
//   fontWeight: 900,
//   color: ui.accent,
//   letterSpacing: "0.06em",
//   textTransform: "uppercase",
//   marginTop: withDivider ? 12 : 0,
//   marginBottom: 6,
//   paddingTop: withDivider ? 10 : 0,
//   borderTop: withDivider ? `1px solid ${ui.borderSoft}` : "none",
// });

// const cameraGrid: CSSProperties = {
//   display: "grid",
//   gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
//   gap: "6px 12px",
// };

// const summaryGrid = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   display: "grid",
//   gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
//   gap: 8,
//   padding: "12px 20px",
//   borderBottom: `1px solid ${ui.borderSoft}`,
//   background: ui.isDark ? "rgba(15,23,42,0.35)" : "rgba(241,245,249,0.45)",
//   flexShrink: 0,
// });

// const metaItem = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   minWidth: 0,
//   padding: "7px 10px",
//   borderRadius: 6,
//   background: ui.isDark ? "rgba(255,255,255,0.03)" : "#ffffff",
//   border: `1px solid ${ui.borderSoft}`,
//   display: "flex",
//   flexDirection: "column",
//   justifyContent: "center",
// });

// const metaLabel = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   color: ui.muted,
//   fontSize: 9,
//   fontWeight: 800,
//   letterSpacing: "0.5px",
//   textTransform: "uppercase",
//   marginBottom: 3,
//   whiteSpace: "nowrap",
//   overflow: "hidden",
//   textOverflow: "ellipsis",
// });

// const metaValue = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   color: ui.text,
//   fontSize: 11.5,
//   fontWeight: 800,
//   overflow: "hidden",
//   textOverflow: "ellipsis",
//   whiteSpace: "nowrap",
//   lineHeight: 1.2,
// });

// const contentPanel: CSSProperties = {
//   flexShrink: 0,
//   padding: "14px 20px",
//   display: "flex",
//   flexDirection: "column",
// };

// const sopHeader = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   display: "grid",
//   gridTemplateColumns: "minmax(0, 1fr) 210px",
//   alignItems: "center",
//   gap: 16,
//   padding: "10px 14px",
//   borderRadius: 8,
//   background: ui.panel,
//   border: `1px solid ${ui.borderSoft}`,
//   flexShrink: 0,
//   marginBottom: 12,
// });

// const sopLabel = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   color: ui.accent,
//   fontWeight: 900,
//   fontSize: 12,
// });

// const sopName = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   color: ui.text,
//   fontWeight: 900,
//   fontSize: 12,
// });

// const sopCode = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   color: ui.muted,
//   fontWeight: 700,
// });

// const progressBox: CSSProperties = { minWidth: 0 };

// const progressTop = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   display: "flex",
//   justifyContent: "space-between",
//   color: ui.muted,
//   fontSize: 10,
//   fontWeight: 900,
//   marginBottom: 5,
// });

// const progressTrack: CSSProperties = {
//   height: 6,
//   background: "rgba(148,163,184,0.18)",
//   borderRadius: 10,
//   overflow: "hidden",
// };

// const progressFill = (value: number): CSSProperties => ({
//   width: `${value}%`,
//   height: "100%",
//   background: "linear-gradient(90deg, #0284c7, #38bdf8)",
//   borderRadius: 10,
//   transition: "width 0.25s ease",
// });

// const gateBox = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   margin: "24px auto",
//   maxWidth: 480,
//   width: "100%",
//   padding: "24px 20px",
//   borderRadius: 10,
//   background: ui.panelSoft,
//   border: `1px solid ${ui.border}`,
//   display: "flex",
//   flexDirection: "column",
//   alignItems: "center",
//   justifyContent: "center",
//   textAlign: "center",
//   boxSizing: "border-box",
// });

// const gateTitle = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   color: ui.accent,
//   fontSize: 17,
//   fontWeight: 900,
//   margin: 0,
//   lineHeight: 1.2,
// });

// const gateText = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   color: ui.muted,
//   fontSize: 12.5,
//   margin: "8px 0 18px",
//   maxWidth: 380,
//   lineHeight: 1.4,
// });

// const timeline: CSSProperties = {
//   flex: 1,
//   minHeight: 0,
//   overflowY: "auto",
//   display: "flex",
//   flexDirection: "column",
//   gap: 14,
//   padding: "14px 4px 10px 0",
// };

// const timelineRow: CSSProperties = {
//   display: "grid",
//   gridTemplateColumns: "44px minmax(0, 1fr)",
//   gap: 12,
// };

// const rail: CSSProperties = {
//   display: "flex",
//   flexDirection: "column",
//   alignItems: "center",
// };

// const circle = (status: StepStatus): CSSProperties => {
//   const color =
//     status === "completed"
//       ? "#22c55e"
//       : status === "active"
//         ? "#38bdf8"
//         : status === "skipped"
//           ? "#f59e0b"
//           : "#64748b";

//   return {
//     width: 30,
//     height: 30,
//     borderRadius: "50%",
//     border: `2px solid ${color}`,
//     color,
//     background: "transparent",
//     display: "flex",
//     alignItems: "center",
//     justifyContent: "center",
//     fontSize: 12,
//     fontWeight: 900,
//   };
// };

// const railLine = (
//   status: StepStatus,
//   ui: ReturnType<typeof getUI>
// ): CSSProperties => ({
//   width: 2,
//   flex: 1,
//   minHeight: 44,
//   background: status === "completed" ? "#22c55e" : ui.railPending,
// });

// const stepCard = (
//   status: StepStatus,
//   ui: ReturnType<typeof getUI>
// ): CSSProperties => ({
//   padding: 13,
//   borderRadius: 9,
//   background:
//     status === "completed"
//       ? "rgba(34,197,94,0.08)"
//       : status === "active"
//         ? "rgba(14,165,233,0.1)"
//         : status === "skipped"
//           ? "rgba(245,158,11,0.08)"
//           : ui.card,
//   border:
//     status === "active"
//       ? "1px solid rgba(14,165,233,0.75)"
//       : `1px solid ${ui.borderSoft}`,
//   boxShadow: ui.isDark ? "none" : "0 4px 14px rgba(15,23,42,0.05)",
// });

// const stepTop: CSSProperties = {
//   display: "grid",
//   gridTemplateColumns: "42px minmax(0, 1fr) auto",
//   gap: 12,
// };

// const stepIcon = (status: StepStatus): CSSProperties => {
//   const color =
//     status === "completed"
//       ? "#22c55e"
//       : status === "active"
//         ? "#38bdf8"
//         : status === "skipped"
//           ? "#f59e0b"
//           : "#64748b";

//   return {
//     width: 38,
//     height: 38,
//     borderRadius: 8,
//     background: `${color}18`,
//     border: `1px solid ${color}33`,
//     color,
//     display: "flex",
//     alignItems: "center",
//     justifyContent: "center",
//   };
// };

// const stepContent: CSSProperties = { minWidth: 0 };

// const stepTitleRow: CSSProperties = {
//   display: "grid",
//   gridTemplateColumns: "minmax(0, 1fr) auto",
//   gap: 10,
// };

// const stepTitle = (
//   status: StepStatus,
//   ui: ReturnType<typeof getUI>
// ): CSSProperties => ({
//   margin: 0,
//   color:
//     status === "completed"
//       ? "#22c55e"
//       : status === "active"
//         ? ui.accent
//         : status === "skipped"
//           ? "#f59e0b"
//           : ui.text,
//   fontSize: 14,
//   fontWeight: 900,
// });

// const stepStatusBadge = (status: StepStatus): CSSProperties => {
//   const color =
//     status === "completed"
//       ? "#22c55e"
//       : status === "active"
//         ? "#38bdf8"
//         : status === "skipped"
//           ? "#f59e0b"
//           : "#94a3b8";

//   return {
//     color,
//     background: `${color}18`,
//     border: `1px solid ${color}28`,
//     borderRadius: 6,
//     padding: "4px 9px",
//     fontSize: 10,
//     fontWeight: 900,
//   };
// };

// const stepDesc = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   color: ui.muted,
//   fontSize: 12,
//   margin: "6px 0 0",
// });

// const stepMetaRow = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   display: "flex",
//   flexWrap: "wrap",
//   gap: "8px 18px",
//   color: ui.muted,
//   fontSize: 11,
//   marginTop: 10,
// });

// const liveTime: CSSProperties = {
//   color: "#38bdf8",
//   marginLeft: "auto",
// };

// const actionsRow: CSSProperties = {
//   display: "grid",
//   gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
//   gap: 10,
//   marginTop: 14,
// };

// const primaryBtn: CSSProperties = {
//   height: 40,
//   borderRadius: 6,
//   border: "1px solid rgba(14,165,233,0.65)",
//   background: "linear-gradient(135deg, #0284c7, #1d4ed8)",
//   color: "#e0f2fe",
//   fontSize: 12.5,
//   fontWeight: 800,
//   letterSpacing: "0.4px",
//   cursor: "pointer",
//   padding: "0 24px",
//   display: "inline-flex",
//   alignItems: "center",
//   justifyContent: "center",
//   gap: 6,
//   transition: "all 0.2s ease",
// };

// const secondaryBtn = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   height: 38,
//   borderRadius: 6,
//   border: `1px solid ${ui.borderSoft}`,
//   background: ui.secondaryBtnBg,
//   color: ui.textSoft,
//   fontSize: 12,
//   fontWeight: 900,
//   cursor: "pointer",
// });

// const primaryBtnSmall: CSSProperties = {
//   ...primaryBtn,
//   height: 34,
// };

// const secondaryBtnSmall = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   ...secondaryBtn(ui),
//   height: 34,
// });

// const noteBox = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   marginTop: 10,
//   padding: 9,
//   borderRadius: 7,
//   color: ui.textSoft,
//   fontSize: 12,
//   background: ui.isDark ? "rgba(148,163,184,0.09)" : "#f1f5f9",
//   border: `1px solid ${ui.borderSoft}`,
// });

// const noteEditor = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   marginTop: 12,
//   padding: 10,
//   borderRadius: 8,
//   background: ui.isDark ? "rgba(2,12,27,0.7)" : "#f8fafc",
//   border: `1px solid ${ui.borderSoft}`,
// });

// const textarea = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   width: "100%",
//   minHeight: 68,
//   borderRadius: 7,
//   border: `1px solid ${ui.borderSoft}`,
//   background: ui.inputBg,
//   color: ui.text,
//   padding: 10,
//   outline: "none",
//   resize: "vertical",
// });

// const noteActionRow: CSSProperties = {
//   display: "flex",
//   gap: 8,
//   justifyContent: "flex-end",
//   marginTop: 8,
// };

// const durationText = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   color: ui.muted,
//   fontSize: 11,
// });

// const sopNotes = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   marginTop: 10,
//   padding: 12,
//   borderRadius: 8,
//   background: ui.panel,
//   border: `1px solid ${ui.borderSoft}`,
//   display: "flex",
//   justifyContent: "space-between",
//   gap: 12,
// });

// const sopNotesTitle = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   color: ui.textSoft,
//   fontSize: 12,
//   fontWeight: 900,
// });

// const sopNotesText = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   color: ui.muted,
//   fontSize: 11,
//   marginTop: 4,
// });

// const addNoteMainBtn = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   height: 34,
//   borderRadius: 6,
//   border: `1px solid ${ui.borderSoft}`,
//   background: ui.secondaryBtnBg,
//   color: ui.textSoft,
//   fontSize: 11,
//   fontWeight: 900,
//   padding: "0 14px",
//   cursor: "pointer",
// });

// const placeholderTitle = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   color: ui.accent,
//   fontSize: 16,
//   margin: 0,
// });

// const placeholderText = (ui: ReturnType<typeof getUI>): CSSProperties => ({
//   color: ui.muted,
//   fontSize: 12,
// });





import { getApiBaseUrl } from "../../../api/endpoints";
import { useContext, useMemo, useState, CSSProperties, useEffect } from "react";
import { ThemeContext } from "../../../context/ThemeContext";
import { Alert } from "../types/alert.types";
import { formatLabel } from "../../../utils/alertTitle";
import {
  acknowledgeAlert,
  progressAlert,
  resolveAlert,
  launchSop,
  completeSopStep,
  addSopStepNote,
} from "../services/alertApi";
import { getSopByAlert } from "../services/alertApi";
import { getAlerts, getUsers, assignAlert } from "../services/alertService";
import { useAlertStore } from "../store/alertStore";
import { getAssets, AssetRecord } from "../../../api/assets";
import { useMilestoneAlertFrame } from "../../../modules/vms/hooks/useMilestoneAlertFrame";
import { openAlertPlayback } from "../../../modules/vms/utils/alertPlayback";
import { useNavigate } from "react-router-dom";

type StepStatus = "pending" | "active" | "completed" | "skipped";
type AlertStatus =
  | "NEW"
  | "ACKNOWLEDGED"
  | "IN_PROGRESS"
  | "RESOLVED"
  | "CLOSED";

type AlertDetailProps = {
  selectedAlert: Alert | null;
  onUpdated?: () => void | Promise<void>;
};

type AlertUser = {
  id: string;
  username: string;
  email: string;
  is_active: boolean;
  role_id?: number | null;
};

type Step = {
  id: string;
  stepOrder: number;
  title: string;
  desc: string;
  status: StepStatus;
  assigned?: string;
  startedAt?: string;
  completedAt?: string;
  duration?: string;
  note?: string;
};

function getUI(isDark: boolean) {
  return {
    isDark,

    bg: isDark
      ? "linear-gradient(180deg, rgba(2,12,27,0.98), rgba(3,18,36,0.96))"
      : "linear-gradient(180deg, #ffffff, #f8fafc)",

    panel: isDark ? "rgba(2,12,27,0.5)" : "#ffffff",
    panelSoft: isDark ? "rgba(15,23,42,0.68)" : "#f8fafc",
    card: isDark ? "rgba(15,23,42,0.62)" : "#ffffff",

    text: isDark ? "#e5eefc" : "#0f172a",
    textSoft: isDark ? "#cbd5e1" : "#334155",
    muted: isDark ? "#94a3b8" : "#475569",
    muted2: isDark ? "#7c8aa3" : "#64748b",

    border: isDark ? "rgba(14,165,233,0.22)" : "rgba(14,165,233,0.25)",
    borderSoft: isDark ? "rgba(148,163,184,0.14)" : "rgba(15,23,42,0.12)",

    accent: isDark ? "#38bdf8" : "#0284c7",
    danger: "#ef4444",
    warning: "#f59e0b",
    success: "#22c55e",

    railPending: isDark ? "#1e293b" : "#cbd5e1",

    inputBg: isDark ? "rgba(15,23,42,0.9)" : "#ffffff",
    secondaryBtnBg: isDark ? "rgba(15,23,42,0.72)" : "#ffffff",

    shadow: isDark ? "none" : "0 8px 24px rgba(15,23,42,0.08)",
  };
}

function normalizeStatus(status?: string): AlertStatus {
  const s = status?.toUpperCase().replace("-", "_");

  if (s === "ACKNOWLEDGED") return "ACKNOWLEDGED";
  if (s === "IN_PROGRESS") return "IN_PROGRESS";
  if (s === "RESOLVED") return "RESOLVED";
  if (s === "CLOSED") return "CLOSED";

  return "NEW";
}

function getCurrentTime() {
  return new Date().toLocaleTimeString("en-IN", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function getCurrentDateTime() {
  return new Date().toLocaleString("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function formatDateIST(isoString?: string | null) {
  if (!isoString) return "-";
  const date = new Date(isoString);
  if (isNaN(date.getTime())) return "-";
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
}

function createPendingSteps(): Step[] {
  return [
    {
      id: "local-step-1",
      stepOrder: 1,
      title: "VERIFY SIGNAL DATA",
      desc: "Validate incoming signal, alert source, location and severity.",
      status: "pending",
    },
    {
      id: "local-step-2",
      stepOrder: 2,
      title: "CROSS-CHECK RF / DF / JAMMER DATA",
      desc: "Check related module data before taking operational action.",
      status: "pending",
    },
    {
      id: "local-step-3",
      stepOrder: 3,
      title: "CONFIRM OPERATIONAL IMPACT",
      desc: "Confirm whether the alert impacts active operations.",
      status: "pending",
    },
    {
      id: "local-step-4",
      stepOrder: 4,
      title: "RESOLVE ALERT",
      desc: "Resolve the alert after SOP verification is completed.",
      status: "pending",
    },
  ];
}

function mapBackendSopSteps(sop: any): Step[] {
  return (sop?.steps || []).map((step: any) => ({
    id: step.id,
    stepOrder: step.step_order,
    title: step.title,
    desc: step.description,
    status: (step.status || "PENDING").toLowerCase() as StepStatus,

    assigned: step.assigned_to || "Operator 1",

    startedAt: step.started_at
      ? new Date(step.started_at).toLocaleTimeString("en-IN")
      : undefined,

    completedAt: step.completed_at
      ? new Date(step.completed_at).toLocaleTimeString("en-IN")
      : undefined,

    duration:
      step.completed_at && step.started_at
        ? `${Math.max(
          1,
          Math.round(
            (new Date(step.completed_at).getTime() -
              new Date(step.started_at).getTime()) /
            60000
          )
        )} min`
        : step.status === "ACTIVE"
          ? "LIVE"
          : undefined,

    note: step.note || "",
  }));
}

export default function AlertDetail({
  selectedAlert,
  onUpdated,
}: AlertDetailProps) {
  const theme = useContext(ThemeContext);
  const isDark = theme?.mode !== "light";
  const ui = getUI(isDark);
  const setAlerts = useAlertStore((s) => s.setAlerts);
  const [alertStatus, setAlertStatus] = useState<AlertStatus>(
    normalizeStatus(selectedAlert?.status)
  );

  const [sopLaunched, setSopLaunched] = useState(false);
  const [steps, setSteps] = useState<Step[]>(createPendingSteps());
  const [openNote, setOpenNote] = useState<string | null>(null);
  const [noteInput, setNoteInput] = useState<Record<string, string>>({});
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [dfAssets, setDfAssets] = useState<AssetRecord[]>([]);
  const [users, setUsers] = useState<AlertUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [assignedUsers, setAssignedUsers] = useState<AlertUser[]>([]);
  const [isAssigning, setIsAssigning] = useState(false);
  const [assignmentError, setAssignmentError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    getAssets()
      .then((res) => {
        if (!isMounted) return;
        const list = Array.isArray(res?.data) ? res.data : [];
        setDfAssets(list);
      })
      .catch((err) => {
        console.error("Failed to load assets for alert details:", err);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  // Load the assignable users from GET /users.
  useEffect(() => {
    let isMounted = true;
    setUsersLoading(true);
    getUsers()
      .then((res) => {
        if (!isMounted) return;
        const list = Array.isArray(res?.data) ? res.data : [];
        setUsers(list.filter((user: AlertUser) => user.is_active));
      })
      .catch((error) => {
        console.error("Failed to load users for alert assignment:", error);
        if (isMounted) setAssignmentError("Unable to load users. Please try again.");
      })
      .finally(() => {
        if (isMounted) setUsersLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Keep the selection in sync when the operator opens a different alert.
  useEffect(() => {
    const existing = (selectedAlert as any)?.assigned_users;
    const legacy = (selectedAlert as any)?.assigned_user;
    const assigned = Array.isArray(existing)
      ? existing
      : legacy
        ? [legacy]
        : [];
    setAssignedUsers(assigned);
    setSelectedUserIds(assigned.map((user: AlertUser) => user.id).filter(Boolean));
    setUserSearch("");
    setAssignmentError(null);
  }, [selectedAlert?.id]);

  useEffect(() => {
    const loadSop = async () => {
      if (!selectedAlert) return;

      try {
        const nextStatus = normalizeStatus(selectedAlert.status);

        setAlertStatus(nextStatus);
        setSopLaunched(false);
        setSteps(createPendingSteps());
        setOpenNote(null);
        setNoteInput({});

        // If SOP has not started yet
        if (
          nextStatus !== "ACKNOWLEDGED" &&
          nextStatus !== "IN_PROGRESS" &&
          nextStatus !== "RESOLVED"
        ) {
          return;
        }

        const sop = await getSopByAlert(selectedAlert.id);

        if (!sop) return;

        setSopLaunched(true);

        const backendSteps = mapBackendSopSteps(sop);

        setSteps(backendSteps);

        const completedSteps = backendSteps.filter(
          (step) => step.status === "completed"
        ).length;

        const totalSteps = backendSteps.length;

        if (completedSteps === totalSteps && totalSteps > 0) {
          if (nextStatus !== "RESOLVED") {
            await resolveAlert(selectedAlert.id);
          }

          setAlertStatus("RESOLVED");

          const res = await getAlerts();
          setAlerts(res.items);

          return;
        }

        setAlertStatus(
          sop.status === "COMPLETED"
            ? "RESOLVED"
            : "IN_PROGRESS"
        );
      } catch (error) {
        console.log("No SOP launched yet", error);
      }
    };

    loadSop();
  }, [selectedAlert?.id, selectedAlert?.status]);
  const progress = useMemo(() => {
    if (!sopLaunched) return 0;

    const completed = steps.filter(
      (s) => s.status === "completed" || s.status === "skipped"
    ).length;

    return Math.round((completed / steps.length) * 100);
  }, [steps, sopLaunched]);

  const currentActiveStep = steps.find((s) => s.status === "active");

  // Derives the camera/MQTT-sourced alert detail (event data + evidence images)
  // from the raw `other` payload the backend preserves on module alerts.
  const cameraDetails = useMemo(() => {
    const other = (selectedAlert?.other || {}) as Record<string, any>;

    const isBase64Image = (val: any): boolean => {
      if (typeof val !== "string") return false;
      if (val.startsWith("data:image/")) return true;
      if (val.length > 500 && /^[A-Za-z0-9+/=]+$/.test(val.replace(/\s/g, ""))) {
        const prefix = val.substring(0, 15);
        if (prefix.includes("/9j/") || prefix.includes("iVBORw0KGgo") || prefix.includes("R0lGODlh")) {
          return true;
        }
      }
      return false;
    };

    const imageKeys = [
      "snapshot", "snapshoturl", "snapshotapacheurl",
      "plateimgpath", "violationimgpath", "driverimgpath",
      "plateimg", "violationimg", "driverimg", "image", "img",
    ];

    const isImageEntry = (key: string, val: any): boolean => {
      if (typeof val !== "string" || val.trim() === "") return false;
      const kLower = key.toLowerCase();
      if (kLower.includes("playback")) return false; // video link, not an image
      const isImgKey = imageKeys.some((ik) => kLower.includes(ik));
      return isImgKey || isBase64Image(val) || val.startsWith("http") || val.startsWith("/");
    };

    const isRawJson = (val: any): boolean => {
      if (typeof val !== "string") return false;
      const trimmed = val.trim();
      return (trimmed.startsWith("{") && trimmed.endsWith("}")) || (trimmed.startsWith("[") && trimmed.endsWith("]"));
    };

    const isAccessControl =
      String(selectedAlert?.module || (selectedAlert as any)?.module_id || "").toLowerCase() === "access_control" ||
      String(selectedAlert?.module || (selectedAlert as any)?.module_id || "").toLowerCase() === "accesscontrol" ||
      Boolean(other.employee_name || other.employee_code || other.door_name || other.event_category === "access_control");

    const persistedSeverity = (selectedAlert?.severity || "").toUpperCase();

    const envelope = isAccessControl
      ? {
          eventName: other.result ? formatLabel(String(other.result)) : "—",
          alertType: "ACCESS CONTROL",
          cameraName: other.door_name || "—",
          cameraId: other.employee_name || other.employee_code || "—",
          alertTime: other.occurred_at ? new Date(other.occurred_at).toLocaleTimeString() : "—",
          severity: persistedSeverity || (other.result && other.result !== "GRANTED" ? "HIGH" : "LOW"),
          deviceIp: other.device_name || "—",
          taskName: other.method || "—",
          zoneId: other.zone_name || "—",
        }
      : {
          eventName: other.event_name || "—",
          alertType: other.alert_type || "—",
          cameraName: other.camera_name || "—",
          cameraId: other.camera_id || "—",
          alertTime: other.alert_time ? new Date(other.alert_time).toLocaleTimeString() : "—",
          severity: persistedSeverity || (other.severity ? String(other.severity).toUpperCase() : "—"),
          deviceIp: other.device_ip || "—",
          taskName: other.task_name || "—",
          zoneId: other.zone_id || "—",
        };

    const metadata = (other.metadata || {}) as Record<string, any>;
    const detectionAttributes: { label: string; value: string }[] = [];
    const images: { label: string; url: string }[] = [];
    const seenUrls = new Set<string>();

    const resolveEvidenceUrl = (url: string): string => {
      if (!url) return url;
      const trimmed = url.trim();
      if (trimmed.startsWith("data:")) return trimmed;

      const configuredBase = (import.meta as any).env?.VITE_API_BASE_URL as string | undefined;
      const base = configuredBase && configuredBase.trim().length > 0
        ? configuredBase
        : getApiBaseUrl();

      if (trimmed.startsWith("/api/")) {
        return `${base}${trimmed}`;
      }

      return `${base}/api/vms/image-proxy?url=${encodeURIComponent(trimmed)}`;
    };

    for (const [key, val] of Object.entries({ ...other, ...metadata })) {
      if (isImageEntry(key, val)) {
        const isBase64 = isBase64Image(val);
        const rawSrc =
          isBase64 && !(val as string).startsWith("data:")
            ? `data:image/jpeg;base64,${(val as string).trim()}`
            : (val as string).trim();
        const src = resolveEvidenceUrl(rawSrc);
        if (seenUrls.has(src)) continue;
        seenUrls.add(src);
        images.push({ label: formatLabel(key), url: src });
      }
    }

    if (isAccessControl) {
      const accessAttrKeys = [
        "attendance_type",
        "office_name",
        "department_name",
        "shift_name",
        "temperature",
      ];
      for (const key of accessAttrKeys) {
        const val = other[key];
        if (
          val === null ||
          val === undefined ||
          val === "" ||
          String(val).toLowerCase() === "unknown"
        ) {
          continue;
        }
        const renderedVal = key === "temperature" ? `${val}°` : String(val);
        detectionAttributes.push({ label: formatLabel(key), value: renderedVal });
      }
    } else {
      for (const [key, val] of Object.entries(metadata)) {
        if (isImageEntry(key, val)) continue;
        const kLower = key.toLowerCase();
        if (kLower === "plateid" || kLower === "plate_id") continue;
        if (
          val === null ||
          val === undefined ||
          val === "" ||
          val === -1 ||
          String(val).toLowerCase() === "unknown" ||
          String(val) === "-1" ||
          val === false ||
          String(val).toLowerCase() === "false" ||
          (key.toLowerCase() === "categorydataid" && String(val) === "0")
        ) {
          continue;
        }
        const numVal = Number(val);
        let renderedVal: string;
        if (kLower === "confidence" && !isNaN(numVal)) {
          renderedVal = `${(numVal * 100).toFixed(1)}%`;
        } else if (kLower === "frametimestamp" && !isNaN(numVal)) {
          renderedVal = new Date(numVal).toLocaleTimeString();
        } else {
          renderedVal = String(val);
        }
        detectionAttributes.push({ label: formatLabel(key), value: renderedVal });
      }
    }

    const rawMsg = other.message || "";
    const isMessageValid =
      rawMsg && !isRawJson(rawMsg) && String(rawMsg).toLowerCase() !== "unknown" && String(rawMsg) !== "—";

    const hasData = Boolean(
      other.event_name ||
        other.camera_name ||
        other.device_ip ||
        other.task_name ||
        (isAccessControl && (other.employee_name || other.door_name)) ||
        detectionAttributes.length ||
        images.length
    );

    return { hasData, isAccessControl, envelope, detectionAttributes, images, rawMsg, isMessageValid };
  }, [selectedAlert]);

  // Milestone alarms carry no snapshot — capture one recorded frame at the alarm time.
  const alertOther = (selectedAlert?.other || {}) as Record<string, any>;
  const needsRecordedFrame =
    // event_service stores the VMS provider as other.provider ("source" is "VMS CAMERA" on alerts)
    String(alertOther.provider || "").toLowerCase() === "milestone" &&
    Boolean(alertOther.camera_id) &&
    cameraDetails.images.length === 0;
  const { frameUrl: recordedFrameUrl, status: recordedFrameStatus } = useMilestoneAlertFrame(
    needsRecordedFrame ? String(alertOther.camera_id) : null,
    alertOther.alert_time,
    `${alertOther.camera_id}|${alertOther.alert_time}`,
  );

  // "View Playback": open the VMS Playback tab with a 3-hour window, playing from the alarm time.
  const navigate = useNavigate();
  const canViewPlayback = needsRecordedFrame && Boolean(alertOther.alert_time);
  const handleViewPlayback = () => {
    if (!canViewPlayback) return;
    openAlertPlayback(String(alertOther.camera_id), String(alertOther.alert_time), selectedAlert?.title);
    navigate("/vms");
  };

  const dfAlertDetails = useMemo(() => {
    if (!selectedAlert) return null;

    const alertType = (selectedAlert.type || "").toUpperCase();
    const alertTitle = (selectedAlert.title || "").toUpperCase();

    const isDfIntersection =
      alertType === "DF_INTERSECTION" || alertTitle.includes("DF INTERSECTION");
    const isRfTriangulation =
      alertType === "RF_TRIANGULATION" ||
      alertType === "RF_GEOLOCATION" ||
      alertTitle.includes("RF TRIANGULATION") ||
      alertTitle.includes("TRIANGULATION");

    if (!isDfIntersection && !isRfTriangulation) return null;

    const other = (selectedAlert.other || {}) as Record<string, any>;

    // 1. LOCATION (selectedAlert.location.lat/lon)
    let lat: number | null = null;
    let lon: number | null = null;

    if (
      typeof selectedAlert.location?.lat === "number" &&
      typeof selectedAlert.location?.lon === "number" &&
      Number.isFinite(selectedAlert.location.lat) &&
      Number.isFinite(selectedAlert.location.lon)
    ) {
      lat = selectedAlert.location.lat;
      lon = selectedAlert.location.lon;
    } else if (
      typeof other.lat === "number" &&
      typeof other.lon === "number" &&
      Number.isFinite(other.lat) &&
      Number.isFinite(other.lon)
    ) {
      lat = other.lat;
      lon = other.lon;
    }

    const coordsFormatted =
      lat !== null && lon !== null
        ? `Lat: ${lat.toFixed(4)}, Lon: ${lon.toFixed(4)}`
        : "Coordinates unavailable";

    // 2. PARTICIPATING DFS & DISTANCES
    let dfChain = "";
    let distances: { name: string; distanceKm: number }[] = [];
    const distancesUnavailableText = "Distance data unavailable";
    const participantsUnavailableText = "Participant data unavailable";

    if (isDfIntersection) {
      // Priority 1: Persisted other.dfDistances
      if (Array.isArray(other.dfDistances) && other.dfDistances.length > 0) {
        const validDistances = other.dfDistances.filter(
          (d: any) =>
            d &&
            typeof d.name === "string" &&
            typeof d.distanceKm === "number" &&
            !isNaN(d.distanceKm)
        );
        if (validDistances.length > 0) {
          distances = validDistances;
          dfChain = validDistances.map((d: any) => d.name.trim()).join(" ↔ ");
        }
      }

      // Priority 2: Fallback to description participant parsing for legacy alerts
      if (!dfChain && selectedAlert.description) {
        const match = selectedAlert.description.match(/(?:between|from)\s+([^.]+)/i);
        if (match && match[1]) {
          const parts = match[1]
            .split(/\s+(?:&|↔)\s+|,\s*/)
            .map((s) => s.trim())
            .filter(Boolean);
          if (parts.length >= 2) {
            dfChain = parts.join(" ↔ ");
          } else if (parts.length === 1) {
            dfChain = parts[0];
          }

          // Fallback distance calculation using currently available DF coordinates
          if (distances.length === 0 && dfAssets.length > 0 && lat !== null && lon !== null) {
            const R = 6371;
            for (const name of parts) {
              const asset = dfAssets.find((a) => {
                const aName = (a.name || a.id || "").trim().toLowerCase();
                const target = name.trim().toLowerCase();
                return aName === target || aName.includes(target) || target.includes(aName);
              });
              if (
                asset &&
                typeof asset.latitude === "number" &&
                typeof asset.longitude === "number" &&
                Number.isFinite(asset.latitude) &&
                Number.isFinite(asset.longitude)
              ) {
                const dLat = ((lat - asset.latitude) * Math.PI) / 180;
                const dLon = ((lon - asset.longitude) * Math.PI) / 180;
                const a =
                  Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                  Math.cos((asset.latitude * Math.PI) / 180) *
                    Math.cos((lat * Math.PI) / 180) *
                    Math.sin(dLon / 2) *
                    Math.sin(dLon / 2);
                const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
                distances.push({ name: asset.name || name, distanceKm: R * c });
              }
            }
          }
        }
      }
    } else if (isRfTriangulation) {
      // Priority 1: Persisted other.stationChain or other.stations
      if (typeof other.stationChain === "string" && other.stationChain.trim()) {
        dfChain = other.stationChain.trim();
      } else if (Array.isArray(other.stations) && other.stations.length > 0) {
        const names = other.stations
          .map((st: any) =>
            st.system_id || st.id || st.name
              ? String(st.system_id || st.id || st.name).trim()
              : ""
          )
          .filter(Boolean);
        if (names.length >= 2) {
          dfChain = names.join(" ↔ ");
        } else if (names.length === 1) {
          dfChain = names[0];
        }
      }

      // Distance calculation from persisted station coordinates to centroid
      if (
        Array.isArray(other.stations) &&
        other.stations.length > 0 &&
        lat !== null &&
        lon !== null
      ) {
        const R = 6371;
        for (const st of other.stations) {
          const stLat = st.lat ?? st.latitude;
          const stLon = st.lon ?? st.longitude;
          const stName = st.system_id || st.id || st.name;
          if (
            typeof stLat === "number" &&
            typeof stLon === "number" &&
            Number.isFinite(stLat) &&
            Number.isFinite(stLon) &&
            stName
          ) {
            const dLat = ((lat - stLat) * Math.PI) / 180;
            const dLon = ((lon - stLon) * Math.PI) / 180;
            const a =
              Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos((stLat * Math.PI) / 180) *
                Math.cos((lat * Math.PI) / 180) *
                Math.sin(dLon / 2) *
                Math.sin(dLon / 2);
            const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
            distances.push({ name: String(stName), distanceKm: R * c });
          }
        }
      }
    }

    return {
      isDfIntersection,
      isRfTriangulation,
      dfChain: dfChain || participantsUnavailableText,
      coordsFormatted,
      distances,
      hasDistances: distances.length > 0,
      distancesUnavailableText,
    };
  }, [selectedAlert, dfAssets]);

  const filteredUsers = users.filter((user) => {
    const query = userSearch.trim().toLowerCase();
    if (!query) return true;
    return `${user.username} ${user.email}`.toLowerCase().includes(query);
  });

  const toggleUser = (userId: string) => {
    setSelectedUserIds((current) =>
      current.includes(userId)
        ? current.filter((id) => id !== userId)
        : [...current, userId]
    );
  };

  const toggleAllFilteredUsers = () => {
    const visibleIds = filteredUsers.map((user) => user.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedUserIds.includes(id));
    setSelectedUserIds((current) =>
      allSelected
        ? current.filter((id) => !visibleIds.includes(id))
        : Array.from(new Set([...current, ...visibleIds]))
    );
  };

  // const handleAssignUsers = async () => {
  //   if (!selectedAlert) return;
  //   if (selectedUserIds.length === 0) {
  //     setAssignmentError("Select at least one user before assigning this alert.");
  //     return;
  //   }

  //   try {
  //     setIsAssigning(true);
  //     setAssignmentError(null);
  //     await assignAlert(selectedAlert.id, { user_ids: selectedUserIds });

  //     const newlyAssigned = users.filter((user) => selectedUserIds.includes(user.id));
  //     setAssignedUsers(newlyAssigned);

  //     // Refresh the alert list and parent detail view after successful assignment.
  //     const refreshed = await getAlerts();
  //     setAlerts((refreshed as any).items ?? (refreshed as any).data ?? []);
  //     await onUpdated?.();
  //     window.alert("Alert assigned successfully.");
  //   } catch (error) {
  //     console.error("Failed to assign alert:", error);
  //     setAssignmentError("Failed to assign alert. Please check the API response and try again.");
  //   } finally {
  //     setIsAssigning(false);
  //   }
  // };


  const handleAssignUsers = async () => {
  if (!selectedAlert?.id || selectedUserIds.length === 0) {
    return;
  }

  try {
    setIsAssigning(true);
    setAssignmentError("");

    await assignAlert(selectedAlert.id, {
      user_ids: selectedUserIds,
    });

    // Refresh alerts after successful assignment
    const refreshed = await getAlerts();

    setAlerts(
      (refreshed as any).items ??
      (refreshed as any).data ??
      []
    );

    onUpdated?.();
  } catch (error: any) {
    console.error("Error assigning alert:", error);

    setAssignmentError(
      error?.response?.data?.detail ||
      "Failed to assign alert."
    );
  } finally {
    setIsAssigning(false);
  }
};
  const handleAcknowledge = async () => {
    if (!selectedAlert) return;

    try {
      setIsActionLoading(true);
      await acknowledgeAlert(selectedAlert.id);

      const res = await getAlerts();
      setAlerts(res.items);

      setAlertStatus("ACKNOWLEDGED");
      setSopLaunched(false);
      setSteps(createPendingSteps());

      await onUpdated?.();
    } catch (error) {
      console.error(error);
      window.alert("Failed to acknowledge alert");
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleLaunchSop = async () => {
    if (!selectedAlert) return;

    try {
      setIsActionLoading(true);
      const sop = await launchSop(selectedAlert.id);

      // Update FastAPI status
      await progressAlert(selectedAlert.id);

      const res = await getAlerts();
      setAlerts(res.items);
      await onUpdated?.();

      // Update React state
      setSopLaunched(true);
      setAlertStatus("IN_PROGRESS");

      setSteps(mapBackendSopSteps(sop));



    } catch (error) {
      console.error(error);
      window.alert("Failed to launch SOP");
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleResolve = async () => {
    if (!selectedAlert) return;

    try {
      setIsActionLoading(true);
      await resolveAlert(selectedAlert.id);

      const res = await getAlerts();
      setAlerts(res.items);

      setAlertStatus("RESOLVED");

      setSteps((prev) =>
        prev.map((step) => ({
          ...step,
          status: "completed",
          completedAt: step.completedAt || getCurrentTime(),
          duration:
            step.duration === "LIVE" ? "00:40" : step.duration || "00:40",
        }))
      );

      await onUpdated?.();
    } catch (error) {
      console.error(error);
      window.alert("Failed to resolve alert");
    } finally {
      setIsActionLoading(false);
    }
  };

  const moveToNextStep = async (index: number) => {
    const step = steps[index];

    if (!step || step.status !== "active") return;

    try {
      setIsActionLoading(true);

      const sop = await completeSopStep(step.id, step.note);

      const mappedSteps = mapBackendSopSteps(sop);

      setSteps(mappedSteps);

      const completed = mappedSteps.filter(
        (s) => s.status === "completed"
      ).length;

      if (completed === mappedSteps.length) {
        await handleResolve();
      }
    } catch (err) {
      console.error(err);
      alert("Failed to complete SOP step");
    } finally {
      setIsActionLoading(false);
    }
  };

  const saveNote = async (stepId: string) => {
    const note = noteInput[stepId]?.trim();
    if (!note) return;

    try {
      await addSopStepNote(stepId, note);

      setSteps((prev) =>
        prev.map((s) => (s.id === stepId ? { ...s, note } : s))
      );

      setOpenNote(null);
    } catch (error) {
      console.error(error);
      window.alert("Failed to save note");
    }
  };

  if (!selectedAlert) {
    return (
      <section style={container(ui)}>
        <div style={emptyState}>
          <h3 style={placeholderTitle(ui)}>No Alert Selected</h3>
          <p style={placeholderText(ui)}>Select an alert from the left panel.</p>
        </div>
      </section>
    );
  }

  return (
    <section style={container(ui)}>
      {/* PAGE HEADER */}
      <div style={pageHeader(ui)}>
        <div>
          <div style={pageTitle(ui)}>
            ALERT SOP PROCESS
          </div>

          <div style={pageSubtitle(ui)}>
            Standard Operating Procedure • Incident Response Workflow
          </div>
        </div>

        <div style={pageBadge(ui)}>
          ACTIVE SOP
        </div>
      </div>

      <div style={alertHeader(ui)}>
        <div style={alertIconBox}>⌖</div>

        <div style={alertMainInfo}>
          <div style={titleRow}>
            <h2 style={title(ui)}>{selectedAlert.title}</h2>
            <span style={severityBadge}>
              {selectedAlert.severity?.toUpperCase() || "N/A"}
            </span>
          </div>

          <div style={subText(ui)}>
            {`${selectedAlert.id} • ${selectedAlert.sourceDevice || "-"} • ${selectedAlert.sector || "-"
              }`}
          </div>
        </div>
      </div>

      {cameraDetails.hasData && (
        <div style={cameraSection(ui)}>
          <div style={cameraSectionTitle(ui)}>ALERT DETAILS</div>
          <div style={cameraGrid}>
            <Meta ui={ui} label={cameraDetails.isAccessControl ? "RESULT" : "EVENT"} value={cameraDetails.envelope.eventName} />
            <Meta ui={ui} label="ALERT TYPE" value={cameraDetails.envelope.alertType} />
            <Meta ui={ui} label={cameraDetails.isAccessControl ? "DOOR" : "CAMERA"} value={cameraDetails.envelope.cameraName} />
            <Meta ui={ui} label={cameraDetails.isAccessControl ? "EMPLOYEE" : "CAMERA ID"} value={cameraDetails.envelope.cameraId} />
            <Meta ui={ui} label="TIME" value={cameraDetails.envelope.alertTime} />
            <Meta ui={ui} label="SEVERITY" value={cameraDetails.envelope.severity} color={ui.danger} />
          </div>

          <div style={cameraSectionTitle(ui, true)}>EVENT DATA</div>
          <div style={cameraGrid}>
            {cameraDetails.detectionAttributes.map((attr, idx) => (
              <Meta key={`${attr.label}-${idx}`} ui={ui} label={attr.label.toUpperCase()} value={attr.value} />
            ))}
            <Meta ui={ui} label={cameraDetails.isAccessControl ? "METHOD" : "TASK"} value={cameraDetails.envelope.taskName} />
            <Meta ui={ui} label="ZONE" value={cameraDetails.envelope.zoneId} />
          </div>

          {cameraDetails.isMessageValid && (
            <>
              <div style={cameraSectionTitle(ui, true)}>MESSAGE</div>
              <div style={{ color: ui.textSoft, fontSize: 11.5, lineHeight: 1.4 }}>
                {cameraDetails.rawMsg}
              </div>
            </>
          )}

          {cameraDetails.images.length > 0 && (
            <>
              <div style={cameraSectionTitle(ui, true)}>EVIDENCE</div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {cameraDetails.images.map((img, idx) => (
                  <div key={`${img.label}-${idx}`} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <span style={{ fontSize: 9, color: ui.muted }}>{img.label}</span>
                    <img
                      src={img.url}
                      alt={img.label}
                      style={{
                        width: 110,
                        height: 70,
                        objectFit: "cover",
                        borderRadius: 6,
                        border: `1px solid ${ui.borderSoft}`,
                        cursor: "pointer",
                      }}
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = "none";
                      }}
                      onClick={() => setPreviewImage(img.url)}
                    />
                  </div>
                ))}
              </div>
            </>
          )}

          {needsRecordedFrame && (
            <>
              <div style={cameraSectionTitle(ui, true)}>EVIDENCE</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ fontSize: 9, color: ui.muted }}>Recorded Frame</span>
                {recordedFrameStatus === "ready" && recordedFrameUrl ? (
                  <img
                    src={recordedFrameUrl}
                    alt="Recorded frame at alarm time"
                    style={{
                      width: 200,
                      height: 112,
                      objectFit: "cover",
                      borderRadius: 6,
                      border: `1px solid ${ui.borderSoft}`,
                      cursor: "pointer",
                    }}
                    onClick={() => setPreviewImage(recordedFrameUrl)}
                  />
                ) : (
                  <div
                    style={{
                      width: 200,
                      height: 112,
                      borderRadius: 6,
                      border: `1px dashed ${ui.borderSoft}`,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 10,
                      color: ui.muted,
                    }}
                  >
                    {recordedFrameStatus === "unavailable" ? "No recording at alarm time" : "Loading frame…"}
                  </div>
                )}
                {canViewPlayback && (
                  <button
                    type="button"
                    onClick={handleViewPlayback}
                    title="Open recorded video (3 hours around the alarm), starting at the alarm time"
                    style={{
                      marginTop: 6,
                      width: 200,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                      padding: "6px 10px",
                      borderRadius: 6,
                      border: `1px solid ${ui.borderSoft}`,
                      background: "rgba(0,229,255,0.10)",
                      color: "#00E5FF",
                      fontSize: 11,
                      fontWeight: 700,
                      letterSpacing: 0.3,
                      cursor: "pointer",
                    }}
                  >
                    ▶ View Playback
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {dfAlertDetails && (
        <div style={cameraSection(ui)}>
          <div style={cameraSectionTitle(ui)}>ALERT DETAILS</div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
              gap: 10,
            }}
          >
            <div style={metaItem(ui)}>
              <div style={metaLabel(ui)}>
                {dfAlertDetails.isDfIntersection ? "INTERSECTION DFS" : "TRIANGULATION DFS"}
              </div>
              <div style={metaValue(ui)} title={dfAlertDetails.dfChain}>
                {dfAlertDetails.dfChain}
              </div>
            </div>

            <div style={metaItem(ui)}>
              <div style={metaLabel(ui)}>
                {dfAlertDetails.isDfIntersection ? "INTERSECTION LOCATION" : "CENTROID LOCATION"}
              </div>
              <div style={metaValue(ui)} title={dfAlertDetails.coordsFormatted}>
                {dfAlertDetails.coordsFormatted}
              </div>
            </div>

            <div style={metaItem(ui)}>
              <div style={metaLabel(ui)}>DISTANCE FROM DFS</div>
              <div
                style={{
                  ...metaValue(ui),
                  whiteSpace: "normal",
                  display: "flex",
                  flexDirection: "column",
                  gap: 3,
                }}
              >
                {dfAlertDetails.hasDistances ? (
                  dfAlertDetails.distances.map((d, idx) => (
                    <div key={idx} style={{ fontSize: 11, lineHeight: 1.3 }}>
                      Distance from {d.name}: {d.distanceKm.toFixed(1)} km
                    </div>
                  ))
                ) : (
                  <div style={{ fontSize: 11, color: ui.muted }}>
                    {dfAlertDetails.distancesUnavailableText}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <div style={summaryGrid(ui)}>
        <Meta ui={ui} label="STATUS" value={alertStatus.replace("_", " ")} color={ui.accent} />
        <Meta ui={ui} label="SOP STATUS" value={sopLaunched ? "LAUNCHED" : "NOT LAUNCHED"} color={ui.success} />
        <Meta ui={ui} label="PROGRESS" value={`${progress}%`} color={ui.success} />
        <Meta ui={ui} label="PRIORITY" value={selectedAlert.severity?.toUpperCase() || "-"} color={ui.warning} />
        <Meta ui={ui} label="TYPE" value={selectedAlert.type?.toUpperCase() || "-"} />
        <Meta ui={ui} label="FIRST SEEN" value={formatDateIST(selectedAlert.created_at || selectedAlert.timestamp)} />
        <Meta ui={ui} label="LAST UPDATE" value={selectedAlert.updated_at ? formatDateIST(selectedAlert.updated_at) : "—"} />
        <Meta ui={ui} label="SOURCE DEVICE" value={selectedAlert.sourceDevice || "—"} />
        <Meta
          ui={ui}
          label="LOCATION"
          value={
            typeof selectedAlert.location?.lat === "number" &&
            typeof selectedAlert.location?.lon === "number"
              ? `Lat: ${selectedAlert.location.lat.toFixed(4)}, Lon: ${selectedAlert.location.lon.toFixed(4)}`
              : "—"
          }
        />
        <Meta
          ui={ui}
          label="ASSIGNED TO"
          value={
            assignedUsers.length
              ? assignedUsers.map((user) => user.username).join(", ")
              : selectedAlert.assignedTo || "-"
          }
        />
      </div>

      <div style={{ margin: "12px 20px 0", padding: 14, borderRadius: 8, background: ui.panel, border: `1px solid ${ui.borderSoft}` }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 10 }}>
          <div>
            <div style={{ color: ui.text, fontSize: 12, fontWeight: 900 }}>ASSIGN ALERT TO USERS</div>
            <div style={{ color: ui.muted, fontSize: 11, marginTop: 3 }}>Select one or more active users.</div>
          </div>
          <span style={{ color: ui.accent, fontSize: 11, fontWeight: 800 }}>{selectedUserIds.length} selected</span>
        </div>

        <input
          type="search"
          value={userSearch}
          onChange={(event) => setUserSearch(event.target.value)}
          placeholder="Search by username or email..."
          style={{ width: "100%", boxSizing: "border-box", padding: "9px 10px", borderRadius: 6, border: `1px solid ${ui.borderSoft}`, background: ui.inputBg, color: ui.text, outline: "none", marginBottom: 8 }}
        />

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
          <span style={{ color: ui.muted, fontSize: 10 }}>{filteredUsers.length} users</span>
          <button type="button" onClick={toggleAllFilteredUsers} disabled={usersLoading || filteredUsers.length === 0} style={{ ...secondaryBtn(ui), height: 28, padding: "0 10px", fontSize: 10 }}>
            {filteredUsers.length > 0 && filteredUsers.every((user) => selectedUserIds.includes(user.id)) ? "DESELECT VISIBLE" : "SELECT VISIBLE"}
          </button>
        </div>

        <div style={{ maxHeight: 180, overflowY: "auto", border: `1px solid ${ui.borderSoft}`, borderRadius: 6 }}>
          {usersLoading ? (
            <div style={{ padding: 12, color: ui.muted, fontSize: 11 }}>Loading users...</div>
          ) : filteredUsers.length === 0 ? (
            <div style={{ padding: 12, color: ui.muted, fontSize: 11 }}>{users.length ? "No users match your search." : "No active users found."}</div>
          ) : filteredUsers.map((user) => (
            <label key={user.id} style={{ display: "flex", alignItems: "center", gap: 9, padding: "8px 10px", borderBottom: `1px solid ${ui.borderSoft}`, cursor: "pointer", color: ui.text }}>
              <input type="checkbox" checked={selectedUserIds.includes(user.id)} onChange={() => toggleUser(user.id)} />
              <span style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ fontSize: 11, fontWeight: 800 }}>{user.username}</span>
                <span style={{ fontSize: 10, color: ui.muted }}>{user.email}</span>
              </span>
            </label>
          ))}
        </div>

        {assignmentError && <div role="alert" style={{ color: ui.danger, fontSize: 11, marginTop: 8 }}>{assignmentError}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}>
          <button type="button" onClick={handleAssignUsers} disabled={isAssigning || usersLoading || selectedUserIds.length === 0} style={{ ...primaryBtn, height: 36, opacity: isAssigning || usersLoading || selectedUserIds.length === 0 ? 0.55 : 1 }}>
            {isAssigning ? "ASSIGNING..." : `ASSIGN TO ${selectedUserIds.length || ""} USER${selectedUserIds.length === 1 ? "" : "S"}`}
          </button>
        </div>
      </div>

      <div style={contentPanel}>
        <div style={sopHeader(ui)}>
          <div>
            <span style={sopLabel(ui)}>SOP:</span>{" "}
            <span style={sopName(ui)}>
              ALERT RESPONSE PROTOCOL{" "}
              <span style={sopCode(ui)}>(SOP_ALERT_RESPONSE)</span>
            </span>
          </div>

          <div style={progressBox}>
            <div style={progressTop(ui)}>
              <span>PROGRESS</span>
              <strong>{progress}%</strong>
            </div>
            <div style={progressTrack}>
              <div style={progressFill(progress)} />
            </div>
          </div>
        </div>

        {alertStatus === "NEW" && (
          <div style={gateBox(ui)}>
            <h3 style={gateTitle(ui)}>Alert is NEW</h3>
            <p style={gateText(ui)}>
              Operator must acknowledge this alert before launching the SOP.
            </p>

            <button
              style={primaryBtn}
              disabled={isActionLoading}
              onClick={handleAcknowledge}
            >
              {isActionLoading ? "ACKNOWLEDGING..." : "✓ ACKNOWLEDGE ALERT"}
            </button>
          </div>
        )}

        {alertStatus === "ACKNOWLEDGED" && !sopLaunched && (
          <div style={gateBox(ui)}>
            <h3 style={gateTitle(ui)}>Alert Acknowledged</h3>
            <p style={gateText(ui)}>
              The alert is accepted by the operator. Now launch SOP to start the
              response process.
            </p>

            <button
              style={primaryBtn}
              disabled={isActionLoading}
              onClick={handleLaunchSop}
            >
              {isActionLoading ? "LAUNCHING..." : "🚀 LAUNCH SOP"}
            </button>
          </div>
        )}

        {(sopLaunched || alertStatus === "RESOLVED") && (
          <>
            <div style={timeline}>
              {steps.map((step, index) => (
                <div key={step.id} style={timelineRow}>
                  <div style={rail}>
                    <div style={circle(step.status)}>
                      {step.status === "completed" ? "✓" : step.stepOrder}
                    </div>

                    {index !== steps.length - 1 && (
                      <div style={railLine(step.status, ui)} />
                    )}
                  </div>

                  <div style={stepCard(step.status, ui)}>
                    <div style={stepTop}>
                      <div style={stepIcon(step.status)}>
                        {step.status === "completed"
                          ? "✓"
                          : step.status === "active"
                            ? "〽"
                            : step.status === "skipped"
                              ? "⏭"
                              : "🔔"}
                      </div>

                      <div style={stepContent}>
                        <div style={stepTitleRow}>
                          <h3 style={stepTitle(step.status, ui)}>{step.title}</h3>
                          <span style={stepStatusBadge(step.status)}>
                            {step.status.toUpperCase()}
                          </span>
                        </div>

                        <p style={stepDesc(ui)}>{step.desc}</p>

                        <div style={stepMetaRow(ui)}>
                          {step.status === "completed" && (
                            <>
                              <span>Completed by {step.assigned || "Operator 1"}</span>
                              <span>Completed at {step.completedAt}</span>
                            </>
                          )}

                          {step.status === "active" && (
                            <>
                              <span>Assigned to {step.assigned}</span>
                              <span>Started at {step.startedAt}</span>
                              <strong style={liveTime}>{step.duration}</strong>
                            </>
                          )}

                          {step.status === "pending" && (
                            <span>Waiting for previous step completion</span>
                          )}

                          {step.status === "skipped" && (
                            <span>Skipped at {step.completedAt}</span>
                          )}
                        </div>

                        {step.note && <div style={noteBox(ui)}>📝 {step.note}</div>}

                        {step.status === "active" && alertStatus !== "RESOLVED" && (
                          <>
                            <div style={actionsRow}>
                              <button
                                style={primaryBtn}
                                disabled={isActionLoading}
                                onClick={() => moveToNextStep(index)}
                              >
                                {step.stepOrder === 4
                                  ? "✓ COMPLETE & RESOLVE"
                                  : "✓ MARK COMPLETE"}
                              </button>

                              <button
                                style={secondaryBtn(ui)}
                                onClick={() => setOpenNote(step.id)}
                                disabled={isActionLoading}
                              >
                                ▣ ADD NOTE
                              </button>

                              <button style={secondaryBtn(ui)} disabled>
                                ⇄ FORWARD
                              </button>

                              <button style={secondaryBtn(ui)} disabled>
                                ▷ SKIP STEP
                              </button>
                            </div>

                            {openNote === step.id && (
                              <div style={noteEditor(ui)}>
                                <textarea
                                  style={textarea(ui)}
                                  placeholder="Add operational note..."
                                  value={noteInput[step.id] || ""}
                                  onChange={(e) =>
                                    setNoteInput((prev) => ({
                                      ...prev,
                                      [step.id]: e.target.value,
                                    }))
                                  }
                                />

                                <div style={noteActionRow}>
                                  <button
                                    style={primaryBtnSmall}
                                    onClick={() => saveNote(step.id)}
                                  >
                                    SAVE NOTE
                                  </button>

                                  <button
                                    style={secondaryBtnSmall(ui)}
                                    onClick={() => setOpenNote(null)}
                                  >
                                    CANCEL
                                  </button>
                                </div>
                              </div>
                            )}
                          </>
                        )}
                      </div>

                      {step.duration && step.status !== "active" && (
                        <div style={durationText(ui)}>{step.duration}</div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div style={sopNotes(ui)}>
              <div>
                <div style={sopNotesTitle(ui)}>SOP NOTES</div>
                <div style={sopNotesText(ui)}>
                  {currentActiveStep
                    ? `Currently executing: ${currentActiveStep.title}`
                    : "All SOP steps completed."}
                </div>
              </div>

              <button
                style={addNoteMainBtn(ui)}
                onClick={() =>
                  currentActiveStep && setOpenNote(currentActiveStep.id)
                }
                disabled={!currentActiveStep}
              >
                ▣ ADD NOTE
              </button>
            </div>
          </>
        )}
      </div>

      {previewImage && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 99999,
            background: "rgba(0,0,0,0.85)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "zoom-out",
          }}
          onClick={() => setPreviewImage(null)}
        >
          <img
            src={previewImage}
            alt="Evidence Zoomed"
            style={{
              maxHeight: "90%",
              maxWidth: "90%",
              objectFit: "contain",
              borderRadius: 8,
              boxShadow: "0 8px 32px rgba(0,0,0,0.8)",
              border: `1px solid ${ui.borderSoft}`,
            }}
          />
        </div>
      )}
    </section>
  );
}

function Meta({
  label,
  value,
  color,
  ui,
}: {
  label: string;
  value: string;
  color?: string;
  ui: ReturnType<typeof getUI>;
}) {
  return (
    <div style={metaItem(ui)} title={`${label}: ${value}`}>
      <div style={metaLabel(ui)}>{label}</div>
      <div style={{ ...metaValue(ui), color: color || ui.text }}>{value}</div>
    </div>
  );
}

/* ================= STYLES ================= */

const container = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  width: "100%",
  height: "100%",
  minHeight: 0,
  overflowY: "auto",
  overflowX: "hidden",
  display: "flex",
  flexDirection: "column",
  borderRadius: 12,
  background: ui.bg,
  border: `1px solid ${ui.border}`,
  boxSizing: "border-box",
  boxShadow: ui.shadow,
});

const emptyState: CSSProperties = {
  flex: 1,
  display: "flex",
  flexDirection: "column",
  justifyContent: "center",
  alignItems: "center",
  textAlign: "center",
  padding: 24,
};

const alertHeader = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  display: "grid",
  gridTemplateColumns: "44px minmax(0, 1fr)",
  alignItems: "center",
  gap: 12,
  padding: "12px 20px",
  borderBottom: `1px solid ${ui.borderSoft}`,
  flexShrink: 0,
});

const pageHeader = (
  ui: ReturnType<typeof getUI>
): CSSProperties => ({
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  padding: "14px 20px",
  borderBottom: `1px solid ${ui.borderSoft}`,
  background: ui.isDark
    ? "linear-gradient(90deg, rgba(2,12,27,.98), rgba(15,23,42,.94))"
    : "linear-gradient(90deg,#ffffff,#f8fafc)",
  flexShrink: 0,
});

const pageTitle = (
  ui: ReturnType<typeof getUI>
): CSSProperties => ({
  fontSize: 18,
  fontWeight: 800,
  letterSpacing: "0.06em",
  color: ui.text,
  textTransform: "uppercase",
  margin: 0,
  lineHeight: 1.2,
});

const pageSubtitle = (
  ui: ReturnType<typeof getUI>
): CSSProperties => ({
  marginTop: 3,
  fontSize: 12,
  color: ui.muted,
  lineHeight: 1.2,
});

const pageBadge = (
  ui: ReturnType<typeof getUI>
): CSSProperties => ({
  padding: "6px 14px",
  borderRadius: 999,
  background: "rgba(14,165,233,.12)",
  border: `1px solid ${ui.accent}`,
  color: ui.accent,
  fontWeight: 800,
  fontSize: 11,
  letterSpacing: ".06em",
  lineHeight: 1,
});

const alertIconBox: CSSProperties = {
  width: 44,
  height: 44,
  borderRadius: 8,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  background: "rgba(239,68,68,0.13)",
  color: "#ef4444",
  fontSize: 24,
};

const alertMainInfo: CSSProperties = { minWidth: 0 };

const titleRow: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 10,
};

const title = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  margin: 0,
  color: ui.text,
  fontSize: 17,
  fontWeight: 800,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
  lineHeight: 1.2,
});

const severityBadge: CSSProperties = {
  color: "#ef4444",
  border: "1px solid rgba(239,68,68,0.6)",
  background: "rgba(239,68,68,0.12)",
  borderRadius: 4,
  padding: "3px 8px",
  fontSize: 10.5,
  fontWeight: 900,
  lineHeight: 1,
};

const subText = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  color: ui.muted,
  fontSize: 11.5,
  marginTop: 3,
  lineHeight: 1.2,
});

const cameraSection = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  margin: "12px 20px 0",
  padding: "12px 16px 14px",
  borderRadius: 8,
  background: ui.panel,
  border: `1px solid ${ui.borderSoft}`,
  flexShrink: 0,
});

const cameraSectionTitle = (
  ui: ReturnType<typeof getUI>,
  withDivider = false
): CSSProperties => ({
  fontSize: 10.5,
  fontWeight: 900,
  color: ui.accent,
  letterSpacing: "0.06em",
  textTransform: "uppercase",
  marginTop: withDivider ? 12 : 0,
  marginBottom: 6,
  paddingTop: withDivider ? 10 : 0,
  borderTop: withDivider ? `1px solid ${ui.borderSoft}` : "none",
});

const cameraGrid: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
  gap: "6px 12px",
};

const summaryGrid = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  display: "grid",
  gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
  gap: 8,
  padding: "12px 20px",
  borderBottom: `1px solid ${ui.borderSoft}`,
  background: ui.isDark ? "rgba(15,23,42,0.35)" : "rgba(241,245,249,0.45)",
  flexShrink: 0,
});

const metaItem = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  minWidth: 0,
  padding: "7px 10px",
  borderRadius: 6,
  background: ui.isDark ? "rgba(255,255,255,0.03)" : "#ffffff",
  border: `1px solid ${ui.borderSoft}`,
  display: "flex",
  flexDirection: "column",
  justifyContent: "center",
});

const metaLabel = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  color: ui.muted,
  fontSize: 9,
  fontWeight: 800,
  letterSpacing: "0.5px",
  textTransform: "uppercase",
  marginBottom: 3,
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
});

const metaValue = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  color: ui.text,
  fontSize: 11.5,
  fontWeight: 800,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
  lineHeight: 1.2,
});

const contentPanel: CSSProperties = {
  flexShrink: 0,
  padding: "14px 20px",
  display: "flex",
  flexDirection: "column",
};

const sopHeader = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) 210px",
  alignItems: "center",
  gap: 16,
  padding: "10px 14px",
  borderRadius: 8,
  background: ui.panel,
  border: `1px solid ${ui.borderSoft}`,
  flexShrink: 0,
  marginBottom: 12,
});

const sopLabel = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  color: ui.accent,
  fontWeight: 900,
  fontSize: 12,
});

const sopName = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  color: ui.text,
  fontWeight: 900,
  fontSize: 12,
});

const sopCode = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  color: ui.muted,
  fontWeight: 700,
});

const progressBox: CSSProperties = { minWidth: 0 };

const progressTop = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  display: "flex",
  justifyContent: "space-between",
  color: ui.muted,
  fontSize: 10,
  fontWeight: 900,
  marginBottom: 5,
});

const progressTrack: CSSProperties = {
  height: 6,
  background: "rgba(148,163,184,0.18)",
  borderRadius: 10,
  overflow: "hidden",
};

const progressFill = (value: number): CSSProperties => ({
  width: `${value}%`,
  height: "100%",
  background: "linear-gradient(90deg, #0284c7, #38bdf8)",
  borderRadius: 10,
  transition: "width 0.25s ease",
});

const gateBox = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  margin: "24px auto",
  maxWidth: 480,
  width: "100%",
  padding: "24px 20px",
  borderRadius: 10,
  background: ui.panelSoft,
  border: `1px solid ${ui.border}`,
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  textAlign: "center",
  boxSizing: "border-box",
});

const gateTitle = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  color: ui.accent,
  fontSize: 17,
  fontWeight: 900,
  margin: 0,
  lineHeight: 1.2,
});

const gateText = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  color: ui.muted,
  fontSize: 12.5,
  margin: "8px 0 18px",
  maxWidth: 380,
  lineHeight: 1.4,
});

const timeline: CSSProperties = {
  flex: 1,
  minHeight: 0,
  overflowY: "auto",
  display: "flex",
  flexDirection: "column",
  gap: 14,
  padding: "14px 4px 10px 0",
};

const timelineRow: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "44px minmax(0, 1fr)",
  gap: 12,
};

const rail: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
};

const circle = (status: StepStatus): CSSProperties => {
  const color =
    status === "completed"
      ? "#22c55e"
      : status === "active"
        ? "#38bdf8"
        : status === "skipped"
          ? "#f59e0b"
          : "#64748b";

  return {
    width: 30,
    height: 30,
    borderRadius: "50%",
    border: `2px solid ${color}`,
    color,
    background: "transparent",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 12,
    fontWeight: 900,
  };
};

const railLine = (
  status: StepStatus,
  ui: ReturnType<typeof getUI>
): CSSProperties => ({
  width: 2,
  flex: 1,
  minHeight: 44,
  background: status === "completed" ? "#22c55e" : ui.railPending,
});

const stepCard = (
  status: StepStatus,
  ui: ReturnType<typeof getUI>
): CSSProperties => ({
  padding: 13,
  borderRadius: 9,
  background:
    status === "completed"
      ? "rgba(34,197,94,0.08)"
      : status === "active"
        ? "rgba(14,165,233,0.1)"
        : status === "skipped"
          ? "rgba(245,158,11,0.08)"
          : ui.card,
  border:
    status === "active"
      ? "1px solid rgba(14,165,233,0.75)"
      : `1px solid ${ui.borderSoft}`,
  boxShadow: ui.isDark ? "none" : "0 4px 14px rgba(15,23,42,0.05)",
});

const stepTop: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "42px minmax(0, 1fr) auto",
  gap: 12,
};

const stepIcon = (status: StepStatus): CSSProperties => {
  const color =
    status === "completed"
      ? "#22c55e"
      : status === "active"
        ? "#38bdf8"
        : status === "skipped"
          ? "#f59e0b"
          : "#64748b";

  return {
    width: 38,
    height: 38,
    borderRadius: 8,
    background: `${color}18`,
    border: `1px solid ${color}33`,
    color,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  };
};

const stepContent: CSSProperties = { minWidth: 0 };

const stepTitleRow: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) auto",
  gap: 10,
};

const stepTitle = (
  status: StepStatus,
  ui: ReturnType<typeof getUI>
): CSSProperties => ({
  margin: 0,
  color:
    status === "completed"
      ? "#22c55e"
      : status === "active"
        ? ui.accent
        : status === "skipped"
          ? "#f59e0b"
          : ui.text,
  fontSize: 14,
  fontWeight: 900,
});

const stepStatusBadge = (status: StepStatus): CSSProperties => {
  const color =
    status === "completed"
      ? "#22c55e"
      : status === "active"
        ? "#38bdf8"
        : status === "skipped"
          ? "#f59e0b"
          : "#94a3b8";

  return {
    color,
    background: `${color}18`,
    border: `1px solid ${color}28`,
    borderRadius: 6,
    padding: "4px 9px",
    fontSize: 10,
    fontWeight: 900,
  };
};

const stepDesc = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  color: ui.muted,
  fontSize: 12,
  margin: "6px 0 0",
});

const stepMetaRow = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  display: "flex",
  flexWrap: "wrap",
  gap: "8px 18px",
  color: ui.muted,
  fontSize: 11,
  marginTop: 10,
});

const liveTime: CSSProperties = {
  color: "#38bdf8",
  marginLeft: "auto",
};

const actionsRow: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
  gap: 10,
  marginTop: 14,
};

const primaryBtn: CSSProperties = {
  height: 40,
  borderRadius: 6,
  border: "1px solid rgba(14,165,233,0.65)",
  background: "linear-gradient(135deg, #0284c7, #1d4ed8)",
  color: "#e0f2fe",
  fontSize: 12.5,
  fontWeight: 800,
  letterSpacing: "0.4px",
  cursor: "pointer",
  padding: "0 24px",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 6,
  transition: "all 0.2s ease",
};

const secondaryBtn = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  height: 38,
  borderRadius: 6,
  border: `1px solid ${ui.borderSoft}`,
  background: ui.secondaryBtnBg,
  color: ui.textSoft,
  fontSize: 12,
  fontWeight: 900,
  cursor: "pointer",
});

const primaryBtnSmall: CSSProperties = {
  ...primaryBtn,
  height: 34,
};

const secondaryBtnSmall = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  ...secondaryBtn(ui),
  height: 34,
});

const noteBox = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  marginTop: 10,
  padding: 9,
  borderRadius: 7,
  color: ui.textSoft,
  fontSize: 12,
  background: ui.isDark ? "rgba(148,163,184,0.09)" : "#f1f5f9",
  border: `1px solid ${ui.borderSoft}`,
});

const noteEditor = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  marginTop: 12,
  padding: 10,
  borderRadius: 8,
  background: ui.isDark ? "rgba(2,12,27,0.7)" : "#f8fafc",
  border: `1px solid ${ui.borderSoft}`,
});

const textarea = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  width: "100%",
  minHeight: 68,
  borderRadius: 7,
  border: `1px solid ${ui.borderSoft}`,
  background: ui.inputBg,
  color: ui.text,
  padding: 10,
  outline: "none",
  resize: "vertical",
});

const noteActionRow: CSSProperties = {
  display: "flex",
  gap: 8,
  justifyContent: "flex-end",
  marginTop: 8,
};

const durationText = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  color: ui.muted,
  fontSize: 11,
});

const sopNotes = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  marginTop: 10,
  padding: 12,
  borderRadius: 8,
  background: ui.panel,
  border: `1px solid ${ui.borderSoft}`,
  display: "flex",
  justifyContent: "space-between",
  gap: 12,
});

const sopNotesTitle = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  color: ui.textSoft,
  fontSize: 12,
  fontWeight: 900,
});

const sopNotesText = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  color: ui.muted,
  fontSize: 11,
  marginTop: 4,
});

const addNoteMainBtn = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  height: 34,
  borderRadius: 6,
  border: `1px solid ${ui.borderSoft}`,
  background: ui.secondaryBtnBg,
  color: ui.textSoft,
  fontSize: 11,
  fontWeight: 900,
  padding: "0 14px",
  cursor: "pointer",
});

const placeholderTitle = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  color: ui.accent,
  fontSize: 16,
  margin: 0,
});

const placeholderText = (ui: ReturnType<typeof getUI>): CSSProperties => ({
  color: ui.muted,
  fontSize: 12,
});
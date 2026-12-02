// import { getWsBaseUrl } from "../../../api/endpoints";
// /**
//  * DFContext — single WebSocket connection + global state for DF Intelligence.
//  * One WS, one store, all panels subscribe here.
//  */
// import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
// import { getAssets, type AssetRecord } from "../../../api/assets";
// import { getDirectionFinderProfiles, type DirectionFinderProfileRecord } from "../../../api/directionFinders";

// // ── Types ─────────────────────────────────────────────────────────────────────

// export interface RFRecord {
//   id: number;
//   system_id: string;
//   network_node_id?: string;
//   freq: number;
//   power: number;
//   snr: number;
//   doa: number;
//   lat: number;
//   lon: number;
//   status?: string;
//   bw?: number;
//   duration?: number;
//   doa_avg?: number;
//   doa_std?: number;
//   peak?: number;
//   isStale?: boolean;
//   timestamp?: string;
//   // Calibration fields
//   raw_doa?: number;
//   calibrated_doa?: number;
//   calibration_applied?: boolean;
//   calibration_version?: string;
//   calibration_status?: string;
//   // Quality fields
//   quality_score?: number;
//   measurement_quality?: string;
//   quality_reasons?: string[];
//   quality_version?: string;
//   quality_factors?: Record<string, string>;
//   quality?: {
//     level?: string;
//     score?: number;
//     version?: string;
//     reasons?: string[];
//     factors?: Record<string, string>;
//   };
// }

// export type WsStatus = "connecting" | "live" | "offline";

// export interface SensorAssetInfo {
//   id: string;
//   name: string;
//   status?: string;
//   latitude?: number;
//   longitude?: number;
//   altitude?: number;
// }

// interface DFState {
//   // Raw data grouped by system_id, capped at 200 per system
//   rfData: Record<string, RFRecord[]>;
//   // All known system IDs seen so far (canonical asset names)
//   systemIds: string[];
//   // Which systems are selected (empty = show all)
//   selectedSystems: string[];
//   wsStatus: WsStatus;
//   // Sensor asset info from backend
//   sensors: SensorAssetInfo[];
//   // Actions
//   toggleSystem: (id: string) => void;
//   selectSystem: (id: string | null) => void;
//   selectAll: () => void;
//   clearSelection: () => void;
//   // Derived: filtered records (respects selectedSystems)
//   filteredRecords: RFRecord[];
//   // Latest record per system (for map / bearing - respects selectedSystems)
//   latestBySystem: Record<string, RFRecord>;
//   // Latest record per system unfiltered (for device panels / card telemetry)
//   allLatestBySystem: Record<string, RFRecord>;

//   // ── DF Intelligence Specific Frequency Filtering ──
//   frequencyFilter: [number, number];
//   setFrequencyFilter: React.Dispatch<React.SetStateAction<[number, number]>>;
//   // Frequency filtered subset of filteredRecords
//   frequencyFilteredRecords: RFRecord[];
//   // Frequency filtered subset of latestBySystem
//   filteredLatestBySystem: Record<string, RFRecord>;
// }

// const DFContext = createContext<DFState | null>(null);

// const MAX_PER_SYSTEM = 200;
// const WS_URL = `${getWsBaseUrl()}/ws/rf`;
// const RF_STALE_TIMEOUT_MS = 2000;

// // ── Provider ──────────────────────────────────────────────────────────────────

// export function DFProvider({ children }: { children: React.ReactNode }) {
//   const [rfData, setRfData] = useState<Record<string, RFRecord[]>>({});
//   const [systemIds, setSystemIds] = useState<string[]>([]);
//   const [selectedSystems, setSelectedSystems] = useState<string[]>([]);
//   const [wsStatus, setWsStatus] = useState<WsStatus>("connecting");
//   const [sensors, setSensors] = useState<SensorAssetInfo[]>([]);
//   const [frequencyFilter, setFrequencyFilter] = useState<[number, number]>([10, 60000]);

//   const wsRef = useRef<WebSocket | null>(null);
//   const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
//   const pendingRef = useRef<Record<string, RFRecord>>({});
//   const schedulerRef = useRef<ReturnType<typeof setInterval> | null>(null);
//   const lastAcceptedRef = useRef<Record<string, RFRecord>>({});
//   const timeoutRefs = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
//   const systemNameMapRef = useRef<Record<string, string>>({});

//   // ── Initial & periodic sync of Direction Finder assets from Backend ────────
//   useEffect(() => {
//     let isCancelled = false;

//     const syncDfAssets = async () => {
//       try {
//         const [assetsRes, profilesRes] = await Promise.all([
//           getAssets().catch(() => ({ data: [] as AssetRecord[] })),
//           getDirectionFinderProfiles().catch(() => ({ data: [] as DirectionFinderProfileRecord[] })),
//         ]);

//         if (isCancelled) return;

//         const allAssets = assetsRes.data || [];
//         const dfAssets = allAssets.filter(
//           (a) => (a.type ?? "").trim().toUpperCase() === "DIRECTION_FINDER"
//         );
//         const profiles = profilesRes.data || [];

//         // Map profiles by asset_id
//         const profileByAssetId = new Map<string, DirectionFinderProfileRecord>();
//         profiles.forEach((p) => {
//           if (p.asset_id) profileByAssetId.set(p.asset_id, p);
//         });

//         const newMap: Record<string, string> = {};
//         const canonicalNames: string[] = [];
//         const sensorInfos: SensorAssetInfo[] = [];

//         dfAssets.forEach((asset) => {
//           const canonical = asset.name || asset.signal_source || asset.id;
//           if (canonical && !canonicalNames.includes(canonical)) {
//             canonicalNames.push(canonical);
//           }
//           if (asset.id) newMap[asset.id] = canonical;
//           if (asset.name) newMap[asset.name] = canonical;
//           if (asset.signal_source) newMap[asset.signal_source] = canonical;

//           sensorInfos.push({
//             id: asset.id,
//             name: canonical,
//             status: (asset as Record<string, any>).status,
//             latitude: (asset as Record<string, any>).latitude,
//             longitude: (asset as Record<string, any>).longitude,
//             altitude: (asset as Record<string, any>).altitude,
//           });

//           const prof = profileByAssetId.get(asset.id);
//           if (prof?.network_node_id) {
//             newMap[String(prof.network_node_id)] = canonical;
//           }
//         });

//         // Also map profiles that may have network_node_id and an asset match
//         profiles.forEach((p) => {
//           if (p.network_node_id && !newMap[String(p.network_node_id)]) {
//             const matchedAsset = allAssets.find((a) => a.id === p.asset_id);
//             if (matchedAsset?.name) {
//               newMap[String(p.network_node_id)] = matchedAsset.name;
//               if (!canonicalNames.includes(matchedAsset.name)) {
//                 canonicalNames.push(matchedAsset.name);
//               }
//             }
//           }
//         });

//         systemNameMapRef.current = { ...systemNameMapRef.current, ...newMap };
//         setSensors(sensorInfos);

//         if (canonicalNames.length > 0) {
//           setSystemIds((prev) => {
//             const set = new Set([...canonicalNames, ...prev]);
//             return Array.from(set).sort();
//           });
//         }
//       } catch (err) {
//         console.error("Failed to load DF assets in DFContext", err);
//       }
//     };

//     syncDfAssets();
//     const interval = setInterval(syncDfAssets, 15000);

//     return () => {
//       isCancelled = true;
//       clearInterval(interval);
//     };
//   }, []);

//   const markStale = useCallback((sid: string) => {
//     setRfData((prev) => {
//       const arr = prev[sid];
//       if (!arr || arr.length === 0 || arr[0].isStale) return prev;
      
//       const now = Date.now();
//       const lastTimestamp = new Date(arr[0].timestamp!).getTime();
//       if (now - lastTimestamp >= RF_STALE_TIMEOUT_MS) {
//         const next = { ...prev };
//         const newArr = [...arr];
//         newArr[0] = { ...newArr[0], isStale: true };
//         next[sid] = newArr;
//         return next;
//       }
//       return prev;
//     });
//   }, []);

//   // ── Fixed flush scheduler — publish latest packets to React state ─────────
//   const flush = useCallback(() => {
//     const pendingKeys = Object.keys(pendingRef.current);
//     if (pendingKeys.length === 0) return;

//     // Extract all latest packets and clear the buffer immediately
//     const latestPackets: RFRecord[] = Object.values(pendingRef.current);
//     pendingRef.current = {};

//     latestPackets.forEach((rec) => {
//       const sid = rec.system_id;
//       if (timeoutRefs.current[sid]) {
//         clearTimeout(timeoutRefs.current[sid]);
//       }
//       if (rec.status !== "OBSOLETE") {
//         timeoutRefs.current[sid] = setTimeout(() => markStale(sid), RF_STALE_TIMEOUT_MS + 500);
//       }
//     });

//     setRfData((prev) => {
//       let changed = false;
//       const next = { ...prev };
//       const newIds: string[] = [];

//       latestPackets.forEach((rec) => {
//         const sid = rec.system_id;

//         if (!next[sid]) {
//           next[sid] = [];
//           newIds.push(sid);
//         }

//         const arr = next[sid];

//         if (rec.status === "OBSOLETE") {
//           const filtered = arr.filter((r) => r.id !== rec.id);
//           if (filtered.length !== arr.length) {
//             next[sid] = filtered;
//             changed = true;
//           }
//         } else {
//           const currentLatest = arr[0];

//           if (
//             currentLatest &&
//             currentLatest.isStale === rec.isStale &&
//             currentLatest.doa === rec.doa &&
//             currentLatest.power === rec.power &&
//             currentLatest.status === rec.status &&
//             currentLatest.lat === rec.lat &&
//             currentLatest.lon === rec.lon
//           ) {
//             // Visual state is identical. 
//             // Mutate the timestamp directly to keep the 2-second timeout alive,
//             // but skip updating React state to save huge GC/render pauses.
//             currentLatest.timestamp = rec.timestamp;
//           } else {
//             // Genuine visual change. Update state.
//             const newArr = [...arr];
//             newArr.unshift(rec);
//             next[sid] = newArr.slice(0, MAX_PER_SYSTEM);
//             changed = true;
//           }
//         }
//       });

//       if (newIds.length) {
//         setSystemIds((prevIds) => {
//           const s = new Set(prevIds);
//           newIds.forEach((id) => s.add(id));
//           return [...s].sort();
//         });
//       }

//       return changed ? next : prev;
//     });
//   }, [markStale]);

//   // ── WebSocket connection ───────────────────────────────────────────────────
//   const connect = useCallback(() => {
//     if (wsRef.current) wsRef.current.close();
//     setWsStatus("connecting");

//     const ws = new WebSocket(WS_URL);
//     wsRef.current = ws;

//     ws.onopen = () => setWsStatus("live");

//     ws.onmessage = (event) => {
//       try {
//         // Handle both NDJSON (multiple lines) and single JSON object
//         const raw: string = event.data;
//         const lines: string[] = raw.includes("\n")
//           ? raw.split("\n").filter(Boolean)
//           : [raw.trim()].filter(Boolean);

//         lines.forEach((line) => {
//           let parsed: any;
//           try { parsed = JSON.parse(line); } catch { return; }

//           // Support wrapped format: { type: "df_reading", data: {...} } or flat format
//           const det = parsed.data ?? parsed;

//           // Skip keepalive / heartbeat frames
//           if (parsed.type === "ping" || parsed.type === "pong" || parsed.type === "connected") return;
//           // Skip anti-drone demo rf_update frames (they carry signals[], not DF data)
//           if (parsed.type === "rf_update") return;
//           // Skip any message with no identifiable DF source
//           if (!det.system_id && !det.source_node && !det.network_node_id) return;

//           // ── Safe extraction with canonical asset name mapping ──────────
//           const rawSid = String(det.system_id ?? det.source_node ?? "UNKNOWN");
//           const rawNodeId = det.network_node_id !== undefined && det.network_node_id !== null
//             ? String(det.network_node_id)
//             : undefined;

//           // Resolve canonical System ID (e.g. "11" -> "Guru1", "Guru1" -> "Guru1")
//           const sid: string = systemNameMapRef.current[rawSid]
//             || (rawNodeId && systemNameMapRef.current[rawNodeId])
//             || rawSid;

//           if (rawNodeId && sid && sid !== rawNodeId) {
//             systemNameMapRef.current[rawNodeId] = sid;
//           }
//           if (sid && sid !== "UNKNOWN") {
//             systemNameMapRef.current[sid] = sid;
//           }

//           // freq: GNU Radio sends Hz (e.g. 136000000.0), convert to MHz if > 100000
//           const rawFreq = Number(det.freq ?? det.frequency_hz ?? NaN);
//           const freq = !isNaN(rawFreq) && rawFreq > 100000 ? rawFreq / 1e6 : rawFreq;
//           // power: GNU Radio often sends null — treat null/missing as 0 (not required)
//           const powerRaw = det.power ?? det.power_dbm;
//           const power = (powerRaw !== null && powerRaw !== undefined) ? Number(powerRaw) : 0;
//           const snr = Number(det.snr ?? 0);
//           const lat = Number(det.lat ?? det.latitude ?? 0);
//           const lon = Number(det.lon ?? det.longitude ?? 0);
//           // doa: backend sends "DOA" (uppercase) OR "doa" (lowercase) — check both
//           const doaRaw = det.DOA ?? det.doa ?? det.doa_azimuth_deg ?? det.doa_deg;
//           const doa = (doaRaw !== undefined && doaRaw !== null) ? Number(doaRaw) : NaN;

//           // bw: also convert Hz → MHz if > 100000
//           const rawBw = det.bw !== undefined ? Number(det.bw) : undefined;
//           const bw = rawBw !== undefined ? (!isNaN(rawBw) && rawBw > 100000 ? rawBw / 1e6 : rawBw) : undefined;
//           const duration = det.duration !== undefined ? Number(det.duration) : undefined;
//           const doa_avg = det.doa_avg !== undefined ? Number(det.doa_avg) : undefined;
//           const doa_std = det.doa_std !== undefined ? Number(det.doa_std) : undefined;
//           const peak = det.peak !== undefined ? Number(det.peak) : undefined;

//           // ── Validation — only require a valid frequency ────────────
//           if (isNaN(freq)) {
//             return;
//           }

//           const rec: RFRecord = {
//             id: Number(det.id) || Date.now() + Math.random(),
//             system_id: sid,
//             network_node_id: rawNodeId ?? (rawSid !== sid ? rawSid : undefined),
//             freq,
//             power,
//             snr,
//             doa,
//             lat,
//             lon,
//             status: det.status,
//             bw,
//             duration,
//             doa_avg,
//             doa_std,
//             peak,
//             isStale: false,
//             timestamp: new Date().toISOString(),
//           };
//           pendingRef.current[rec.system_id] = rec;
//         });
//       } catch { /* ignore top-level parse errors */ }
//     };

//     ws.onerror = () => setWsStatus("offline");
//     ws.onclose = () => {
//       setWsStatus("offline");
//       retryRef.current = setTimeout(connect, 3000);
//     };
//   }, []);

//   useEffect(() => {
//     connect();

//     // Start fixed interval scheduler (e.g., 500ms for 2 FPS)
//     schedulerRef.current = setInterval(flush, 500);

//     return () => {
//       wsRef.current?.close();
//       if (retryRef.current) clearTimeout(retryRef.current);
//       if (schedulerRef.current) clearInterval(schedulerRef.current);
//       Object.values(timeoutRefs.current).forEach((t) => clearTimeout(t));
//     };
//   }, [connect, flush]);

//   // ── Selection actions ──────────────────────────────────────────────────────
//   const selectAll = useCallback(() => {
//     setSelectedSystems([]);
//   }, []);

//   const selectSystem = useCallback((id: string | null) => {
//     if (!id || id === "ALL") {
//       setSelectedSystems([]);
//     } else {
//       setSelectedSystems([id]);
//     }
//   }, []);

//   const toggleSystem = useCallback((id: string) => {
//     if (!id || id === "ALL") {
//       setSelectedSystems([]);
//     } else {
//       setSelectedSystems((prev) => (prev.length === 1 && prev[0] === id ? [] : [id]));
//     }
//   }, []);

//   const clearSelection = useCallback(() => {
//     setSelectedSystems(["NONE"]);
//   }, []);

//   // ── Derived data ───────────────────────────────────────────────────────────
//   const filteredRecords = useMemo<RFRecord[]>(() => {
//     const active = selectedSystems.includes("NONE") ? [] : (selectedSystems.length > 0 ? selectedSystems : systemIds);
//     return active.flatMap((sid) => rfData[sid] ?? []);
//   }, [rfData, selectedSystems, systemIds]);

//   // ── Provide Context ────────────────────────────────────────────────────────
//   // latestBySystem is filtered to active systems (for map / bearing filtering)
//   const latestBySystem = useMemo<Record<string, RFRecord>>(() => {
//     const result: Record<string, RFRecord> = {};
//     const active = selectedSystems.includes("NONE") ? [] : (selectedSystems.length > 0 ? selectedSystems : systemIds);
//     active.forEach((sid) => {
//       const arr = rfData[sid];
//       if (arr?.length && !arr[0].isStale) result[sid] = arr[0];
//     });
//     return result;
//   }, [rfData, selectedSystems, systemIds]);

//   // allLatestBySystem provides telemetry for all systems (unfiltered)
//   const allLatestBySystem = useMemo<Record<string, RFRecord>>(() => {
//     const result: Record<string, RFRecord> = {};
//     systemIds.forEach((sid) => {
//       const arr = rfData[sid];
//       if (arr?.length && !arr[0].isStale) result[sid] = arr[0];
//     });
//     return result;
//   }, [rfData, systemIds]);

//   // ── DF Intelligence Specific Derived Data ───────────────────────────────────
//   const frequencyFilteredRecords = useMemo<RFRecord[]>(() => {
//     return filteredRecords.filter((rec) => rec.freq >= frequencyFilter[0] && rec.freq <= frequencyFilter[1]);
//   }, [filteredRecords, frequencyFilter]);

//   const filteredLatestBySystem = useMemo<Record<string, RFRecord>>(() => {
//     const currentAccepted = { ...lastAcceptedRef.current };
//     const result: Record<string, RFRecord> = {};

//     // 1. Cleanup genuinely stale/dead systems from the cache
//     for (const sid of Object.keys(currentAccepted)) {
//       if (!latestBySystem[sid]) {
//         delete currentAccepted[sid];
//       }
//     }

//     // 2. Process live systems
//     Object.entries(latestBySystem).forEach(([sid, rec]) => {
//       // Is the latest packet in range?
//       if (rec.freq >= frequencyFilter[0] && rec.freq <= frequencyFilter[1]) {
//         currentAccepted[sid] = rec;
//       } else {
//         // The latest packet is OUT of range.
//         // Check if we have a cached packet that is STILL valid under the *current* filter range.
//         if (currentAccepted[sid]) {
//           const cached = currentAccepted[sid];
//           if (cached.freq < frequencyFilter[0] || cached.freq > frequencyFilter[1]) {
//              delete currentAccepted[sid];
//           }
//         }
//       }
      
//       // If we have an accepted packet (either just now, or cached), include it in the result.
//       if (currentAccepted[sid]) {
//         result[sid] = currentAccepted[sid];
//       }
//     });

//     // Commit changes back to the ref
//     lastAcceptedRef.current = currentAccepted;

//     return result;
//   }, [latestBySystem, frequencyFilter]);

//   const value: DFState = {
//     rfData, systemIds, selectedSystems, wsStatus, sensors,
//     toggleSystem, selectSystem, selectAll, clearSelection,
//     filteredRecords, latestBySystem, allLatestBySystem,
//     frequencyFilter, setFrequencyFilter,
//     frequencyFilteredRecords, filteredLatestBySystem,
//   };

//   return <DFContext.Provider value={value}>{children}</DFContext.Provider>;
// }

// export function useDFContext(): DFState {
//   const ctx = useContext(DFContext);
//   if (!ctx) throw new Error("useDFContext must be used inside DFProvider");
//   return ctx;
// }

// export function useDFContextSafe(): DFState {
//   const ctx = useContext(DFContext);
//   if (!ctx) {
//     return {
//       rfData: {},
//       systemIds: [],
//       selectedSystems: [],
//       wsStatus: "offline",
//       sensors: [],
//       toggleSystem: () => { },
//       selectSystem: () => { },
//       selectAll: () => { },
//       clearSelection: () => { },
//       filteredRecords: [],
//       latestBySystem: {},
//       allLatestBySystem: {},
//       frequencyFilter: [10, 60000],
//       setFrequencyFilter: () => { },
//       frequencyFilteredRecords: [],
//       filteredLatestBySystem: {},
//     };
//   }
//   return ctx;
// }


import { getWsBaseUrl } from "../../../api/endpoints";
/**
 * DFContext — single WebSocket connection + global state for DF Intelligence.
 * One WS, one store, all panels subscribe here.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { getAssets, type AssetRecord } from "../../../api/assets";
import { getDirectionFinderProfiles, type DirectionFinderProfileRecord } from "../../../api/directionFinders";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface RFRecord {
  raw?: Record<string, any>;
  id: number;
  system_id: string;
  network_node_id?: string;
  freq: number;
  power: number;
  snr: number;
  doa: number;
  lat: number;
  lon: number;
  status?: string;
  bw?: number;
  duration?: number;
  doa_avg?: number;
  doa_std?: number;
  peak?: number;
  target_id?: string;
  modulation?: string;
  target_type?: string;
  category?: string;
  country?: string;
  profile_id?: string;
  source?: string;
  sequence?: number;
  schema_version?: number;
  packet_time?: string;
  isStale?: boolean;
  timestamp?: string;
  // Calibration fields
  raw_doa?: number;
  calibrated_doa?: number;
  calibration_applied?: boolean;
  calibration_version?: string;
  calibration_status?: string;
  // Quality fields
  quality_score?: number;
  measurement_quality?: string;
  quality_reasons?: string[];
  quality_version?: string;
  quality_factors?: Record<string, string>;
  quality?: {
    level?: string;
    score?: number;
    version?: string;
    reasons?: string[];
    factors?: Record<string, string>;
  };
}

export type WsStatus = "connecting" | "live" | "offline";

export interface SensorAssetInfo {
  id: string;
  name: string;
  status?: string;
  latitude?: number;
  longitude?: number;
  altitude?: number;
}

interface DFState {
  // Raw data grouped by system_id, capped at 200 per system
  rfData: Record<string, RFRecord[]>;
  // All known system IDs seen so far (canonical asset names)
  systemIds: string[];
  // Which systems are selected (empty = show all)
  selectedSystems: string[];
  wsStatus: WsStatus;
  // Sensor asset info from backend
  sensors: SensorAssetInfo[];
  // Actions
  toggleSystem: (id: string) => void;
  selectSystem: (id: string | null) => void;
  selectAll: () => void;
  clearSelection: () => void;
  // Derived: filtered records (respects selectedSystems)
  filteredRecords: RFRecord[];
  // Latest record per system (for map / bearing - respects selectedSystems)
  latestBySystem: Record<string, RFRecord>;
  // Latest record per system unfiltered (for device panels / card telemetry)
  allLatestBySystem: Record<string, RFRecord>;

  // ── DF Intelligence Specific Frequency Filtering ──
  frequencyFilter: [number, number];
  setFrequencyFilter: React.Dispatch<React.SetStateAction<[number, number]>>;
  // Frequency filtered subset of filteredRecords
  frequencyFilteredRecords: RFRecord[];
  // Frequency filtered subset of latestBySystem
  filteredLatestBySystem: Record<string, RFRecord>;
}

const DFContext = createContext<DFState | null>(null);

const MAX_PER_SYSTEM = 200;
const WS_URL = `${getWsBaseUrl()}/ws/rf`;
const RF_STALE_TIMEOUT_MS = 2000;

// ── Provider ──────────────────────────────────────────────────────────────────

export function DFProvider({ children }: { children: React.ReactNode }) {
  const [rfData, setRfData] = useState<Record<string, RFRecord[]>>({});
  const [systemIds, setSystemIds] = useState<string[]>([]);
  const [selectedSystems, setSelectedSystems] = useState<string[]>([]);
  const [wsStatus, setWsStatus] = useState<WsStatus>("connecting");
  const [sensors, setSensors] = useState<SensorAssetInfo[]>([]);
  const [frequencyFilter, setFrequencyFilter] = useState<[number, number]>([10, 60000]);

  const wsRef = useRef<WebSocket | null>(null);
  const unmountedRef = useRef(false);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef<Record<string, RFRecord>>({});
  const schedulerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastAcceptedRef = useRef<Record<string, RFRecord>>({});
  const timeoutRefs = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const systemNameMapRef = useRef<Record<string, string>>({});

  // ── Initial & periodic sync of Direction Finder assets from Backend ────────
  useEffect(() => {
    let isCancelled = false;

    const syncDfAssets = async () => {
      try {
        const [assetsRes, profilesRes] = await Promise.all([
          getAssets().catch(() => ({ data: [] as AssetRecord[] })),
          getDirectionFinderProfiles().catch(() => ({ data: [] as DirectionFinderProfileRecord[] })),
        ]);

        if (isCancelled) return;

        const allAssets = assetsRes.data || [];
        const dfAssets = allAssets.filter(
          (a) => (a.type ?? "").trim().toUpperCase() === "DIRECTION_FINDER"
        );
        const profiles = profilesRes.data || [];

        // Map profiles by asset_id
        const profileByAssetId = new Map<string, DirectionFinderProfileRecord>();
        profiles.forEach((p) => {
          if (p.asset_id) profileByAssetId.set(p.asset_id, p);
        });

        const newMap: Record<string, string> = {};
        const canonicalNames: string[] = [];
        const sensorInfos: SensorAssetInfo[] = [];

        dfAssets.forEach((asset) => {
          const canonical = asset.name || asset.signal_source || asset.id;
          if (canonical && !canonicalNames.includes(canonical)) {
            canonicalNames.push(canonical);
          }
          if (asset.id) newMap[asset.id] = canonical;
          if (asset.name) newMap[asset.name] = canonical;
          if (asset.signal_source) newMap[asset.signal_source] = canonical;

          sensorInfos.push({
            id: asset.id,
            name: canonical,
            status: (asset as Record<string, any>).status,
            latitude: (asset as Record<string, any>).latitude,
            longitude: (asset as Record<string, any>).longitude,
            altitude: (asset as Record<string, any>).altitude,
          });

          const prof = profileByAssetId.get(asset.id);
          if (prof?.network_node_id) {
            newMap[String(prof.network_node_id)] = canonical;
          }
        });

        // Also map profiles that may have network_node_id and an asset match
        profiles.forEach((p) => {
          if (p.network_node_id && !newMap[String(p.network_node_id)]) {
            const matchedAsset = allAssets.find((a) => a.id === p.asset_id);
            if (matchedAsset?.name) {
              newMap[String(p.network_node_id)] = matchedAsset.name;
              if (!canonicalNames.includes(matchedAsset.name)) {
                canonicalNames.push(matchedAsset.name);
              }
            }
          }
        });

        systemNameMapRef.current = { ...systemNameMapRef.current, ...newMap };
        setSensors(sensorInfos);

        if (canonicalNames.length > 0) {
          setSystemIds((prev) => {
            const set = new Set([...canonicalNames, ...prev]);
            return Array.from(set).sort();
          });
        }
      } catch (err) {
        console.error("Failed to load DF assets in DFContext", err);
      }
    };

    syncDfAssets();
    const interval = setInterval(syncDfAssets, 15000);

    return () => {
      isCancelled = true;
      clearInterval(interval);
    };
  }, []);

  const markStale = useCallback((sid: string) => {
    setRfData((prev) => {
      const arr = prev[sid];
      if (!arr || arr.length === 0 || arr[0].isStale) return prev;
      
      const now = Date.now();
      const lastTimestamp = new Date(arr[0].timestamp!).getTime();
      if (now - lastTimestamp >= RF_STALE_TIMEOUT_MS) {
        const next = { ...prev };
        const newArr = [...arr];
        newArr[0] = { ...newArr[0], isStale: true };
        next[sid] = newArr;
        return next;
      }
      return prev;
    });
  }, []);

  // ── Fixed flush scheduler — publish latest packets to React state ─────────
  const flush = useCallback(() => {
    const pendingKeys = Object.keys(pendingRef.current);
    if (pendingKeys.length === 0) return;

    // Extract all latest packets and clear the buffer immediately
    const latestPackets: RFRecord[] = Object.values(pendingRef.current);
    pendingRef.current = {};

    latestPackets.forEach((rec) => {
      const sid = rec.system_id;
      if (timeoutRefs.current[sid]) {
        clearTimeout(timeoutRefs.current[sid]);
      }
      if (rec.status !== "OBSOLETE") {
        timeoutRefs.current[sid] = setTimeout(() => markStale(sid), RF_STALE_TIMEOUT_MS + 500);
      }
    });

    setRfData((prev) => {
      let changed = false;
      const next = { ...prev };
      const newIds: string[] = [];

      latestPackets.forEach((rec) => {
        const sid = rec.system_id;

        if (!next[sid]) {
          next[sid] = [];
          newIds.push(sid);
        }

        const arr = next[sid];

        if (rec.status === "OBSOLETE") {
          const filtered = arr.filter((r) => r.id !== rec.id);
          if (filtered.length !== arr.length) {
            next[sid] = filtered;
            changed = true;
          }
        } else {
          const currentLatest = arr[0];

          if (
            currentLatest &&
            currentLatest.isStale === rec.isStale &&
            currentLatest.doa === rec.doa &&
            currentLatest.power === rec.power &&
            currentLatest.status === rec.status &&
            currentLatest.target_id === rec.target_id &&
            currentLatest.modulation === rec.modulation &&
            currentLatest.lat === rec.lat &&
            currentLatest.lon === rec.lon
          ) {
            // Visual state is identical. 
            // Mutate the timestamp directly to keep the 2-second timeout alive,
            // but skip updating React state to save huge GC/render pauses.
            currentLatest.timestamp = rec.timestamp;
          } else {
            // Genuine visual change. Update state.
            const newArr = [...arr];
            newArr.unshift(rec);
            next[sid] = newArr.slice(0, MAX_PER_SYSTEM);
            changed = true;
          }
        }
      });

      if (newIds.length) {
        setSystemIds((prevIds) => {
          const s = new Set(prevIds);
          newIds.forEach((id) => s.add(id));
          return [...s].sort();
        });
      }

      return changed ? next : prev;
    });
  }, [markStale]);

  // ── WebSocket connection ───────────────────────────────────────────────────
  const connect = useCallback(() => {
    if (unmountedRef.current) return;
    if (retryRef.current) {
      clearTimeout(retryRef.current);
      retryRef.current = null;
    }
    // Detach the old socket's handlers first: its onclose would otherwise
    // schedule yet another reconnect and spawn duplicate sockets.
    if (wsRef.current) {
      const old = wsRef.current;
      old.onopen = old.onmessage = old.onerror = old.onclose = null;
      old.close();
    }
    setWsStatus("connecting");

    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => setWsStatus("live");

    ws.onmessage = (event) => {
      try {
        // Handle both NDJSON (multiple lines) and single JSON object
        const raw: string = event.data;
        const lines: string[] = raw.includes("\n")
          ? raw.split("\n").filter(Boolean)
          : [raw.trim()].filter(Boolean);

        lines.forEach((line) => {
          let parsed: any;
          try { parsed = JSON.parse(line); } catch { return; }

          // Support wrapped format: { type: "df_reading", data: {...} } or flat format
          const det = parsed.data ?? parsed;

          // Skip keepalive / heartbeat frames
          if (parsed.type === "ping" || parsed.type === "pong" || parsed.type === "connected") return;
          // Skip anti-drone demo rf_update frames (they carry signals[], not DF data)
          if (parsed.type === "rf_update") return;
          // Skip any message with no identifiable DF source
          if (!det.system_id && !det.source_node && !det.network_node_id && !det.station_id) return;

          // ── Safe extraction with canonical asset name mapping ──────────
          const rawSid = String(det.system_id ?? det.station_id ?? det.source_node ?? "UNKNOWN");
          const rawNodeId = det.network_node_id !== undefined && det.network_node_id !== null
            ? String(det.network_node_id)
            : undefined;

          // Resolve canonical System ID (e.g. "11" -> "Guru1", "Guru1" -> "Guru1")
          const sid: string = systemNameMapRef.current[rawSid]
            || (rawNodeId && systemNameMapRef.current[rawNodeId])
            || rawSid;

          if (rawNodeId && sid && sid !== rawNodeId) {
            systemNameMapRef.current[rawNodeId] = sid;
          }
          if (sid && sid !== "UNKNOWN") {
            systemNameMapRef.current[sid] = sid;
          }

          // freq: GNU Radio sends Hz (e.g. 136000000.0), convert to MHz if > 100000
          const rawFreq = Number(det.freq ?? det.frequency_hz ?? NaN);
          const freq = !isNaN(rawFreq) && rawFreq > 100000 ? rawFreq / 1e6 : rawFreq;
          // power: GNU Radio often sends null — treat null/missing as 0 (not required)
          const powerRaw = det.power ?? det.power_dbm ?? det.rssi_dbm;
          const power = (powerRaw !== null && powerRaw !== undefined) ? Number(powerRaw) : 0;
          const snr = Number(det.snr ?? det.snr_db ?? 0);
          const lat = Number(det.lat ?? det.latitude ?? 0);
          const lon = Number(det.lon ?? det.longitude ?? 0);
          // doa: backend sends "DOA" (uppercase) OR "doa" (lowercase) — check both
          const doaRaw = det.DOA ?? det.doa ?? det.doa_azimuth_deg ?? det.doa_deg ?? det.azimuth_deg;
          const doa = (doaRaw !== undefined && doaRaw !== null) ? Number(doaRaw) : NaN;

          // bw: also convert Hz → MHz if > 100000
          const rawBw = det.bw !== undefined ? Number(det.bw) : det.bandwidth_hz !== undefined ? Number(det.bandwidth_hz) : undefined;
          const bw = rawBw !== undefined ? (!isNaN(rawBw) && rawBw > 100000 ? rawBw / 1e6 : rawBw) : undefined;
          const duration = det.duration !== undefined ? Number(det.duration) : undefined;
          const doa_avg = det.doa_avg !== undefined ? Number(det.doa_avg) : undefined;
          const doa_std = det.doa_std !== undefined ? Number(det.doa_std) : det.bearing_stddev_deg !== undefined ? Number(det.bearing_stddev_deg) : undefined;
          const peak = det.peak !== undefined ? Number(det.peak) : undefined;

          // ── Validation — only require a valid frequency ────────────
          if (isNaN(freq)) {
            return;
          }

          const rec: RFRecord = {
            raw: det.raw ?? det.raw_df_payload ?? det,
            id: Number(det.id) || Date.now() + Math.random(),
            system_id: sid,
            network_node_id: rawNodeId ?? (rawSid !== sid ? rawSid : undefined),
            freq,
            power,
            snr,
            doa,
            lat,
            lon,
            status: det.status,
            bw,
            duration,
            doa_avg,
            doa_std,
            peak,
            target_id: det.target_id != null ? String(det.target_id) : undefined,
            modulation: det.modulation != null ? String(det.modulation) : undefined,
            target_type: det.target_type != null ? String(det.target_type) : undefined,
            category: det.category != null ? String(det.category) : undefined,
            country: det.country != null ? String(det.country) : undefined,
            profile_id: det.profile_id != null ? String(det.profile_id) : undefined,
            source: det.source != null ? String(det.source) : undefined,
            sequence: det.sequence != null ? Number(det.sequence) : undefined,
            schema_version: det.schema_version != null ? Number(det.schema_version) : undefined,
            packet_time: det.timestamp ? String(det.timestamp) : undefined,
            isStale: false,
            timestamp: new Date().toISOString(),
          };
          // Keep one pending packet per station + target so simultaneous targets are not overwritten
          pendingRef.current[`${rec.system_id}|${rec.target_id ?? ""}`] = rec;
        });
      } catch { /* ignore top-level parse errors */ }
    };

    ws.onerror = () => setWsStatus("offline");
    ws.onclose = () => {
      if (unmountedRef.current || wsRef.current !== ws) return;
      setWsStatus("offline");
      if (retryRef.current) clearTimeout(retryRef.current);
      retryRef.current = setTimeout(connect, 3000);
    };
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    connect();

    // Start fixed interval scheduler (e.g., 500ms for 2 FPS)
    schedulerRef.current = setInterval(flush, 500);

    return () => {
      unmountedRef.current = true;
      if (wsRef.current) {
        const old = wsRef.current;
        old.onopen = old.onmessage = old.onerror = old.onclose = null;
        old.close();
      }
      if (retryRef.current) clearTimeout(retryRef.current);
      if (schedulerRef.current) clearInterval(schedulerRef.current);
      Object.values(timeoutRefs.current).forEach((t) => clearTimeout(t));
    };
  }, [connect, flush]);

  // ── Selection actions ──────────────────────────────────────────────────────
  const selectAll = useCallback(() => {
    setSelectedSystems([]);
  }, []);

  const selectSystem = useCallback((id: string | null) => {
    if (!id || id === "ALL") {
      setSelectedSystems([]);
    } else {
      setSelectedSystems([id]);
    }
  }, []);

  const toggleSystem = useCallback((id: string) => {
    if (!id || id === "ALL") {
      setSelectedSystems([]);
    } else {
      setSelectedSystems((prev) => (prev.length === 1 && prev[0] === id ? [] : [id]));
    }
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedSystems(["NONE"]);
  }, []);

  // ── Derived data ───────────────────────────────────────────────────────────
  const filteredRecords = useMemo<RFRecord[]>(() => {
    const active = selectedSystems.includes("NONE") ? [] : (selectedSystems.length > 0 ? selectedSystems : systemIds);
    return active.flatMap((sid) => rfData[sid] ?? []);
  }, [rfData, selectedSystems, systemIds]);

  // ── Provide Context ────────────────────────────────────────────────────────
  // latestBySystem is filtered to active systems (for map / bearing filtering)
  const latestBySystem = useMemo<Record<string, RFRecord>>(() => {
    const result: Record<string, RFRecord> = {};
    const active = selectedSystems.includes("NONE") ? [] : (selectedSystems.length > 0 ? selectedSystems : systemIds);
    active.forEach((sid) => {
      const arr = rfData[sid];
      if (arr?.length && !arr[0].isStale) result[sid] = arr[0];
    });
    return result;
  }, [rfData, selectedSystems, systemIds]);

  // allLatestBySystem provides telemetry for all systems (unfiltered)
  const allLatestBySystem = useMemo<Record<string, RFRecord>>(() => {
    const result: Record<string, RFRecord> = {};
    systemIds.forEach((sid) => {
      const arr = rfData[sid];
      if (arr?.length && !arr[0].isStale) result[sid] = arr[0];
    });
    return result;
  }, [rfData, systemIds]);

  // ── DF Intelligence Specific Derived Data ───────────────────────────────────
  const frequencyFilteredRecords = useMemo<RFRecord[]>(() => {
    return filteredRecords.filter((rec) => rec.freq >= frequencyFilter[0] && rec.freq <= frequencyFilter[1]);
  }, [filteredRecords, frequencyFilter]);

  const filteredLatestBySystem = useMemo<Record<string, RFRecord>>(() => {
    const currentAccepted = { ...lastAcceptedRef.current };
    const result: Record<string, RFRecord> = {};

    // 1. Cleanup genuinely stale/dead systems from the cache
    for (const sid of Object.keys(currentAccepted)) {
      if (!latestBySystem[sid]) {
        delete currentAccepted[sid];
      }
    }

    // 2. Process live systems
    Object.entries(latestBySystem).forEach(([sid, rec]) => {
      // Is the latest packet in range?
      if (rec.freq >= frequencyFilter[0] && rec.freq <= frequencyFilter[1]) {
        currentAccepted[sid] = rec;
      } else {
        // The latest packet is OUT of range.
        // Check if we have a cached packet that is STILL valid under the *current* filter range.
        if (currentAccepted[sid]) {
          const cached = currentAccepted[sid];
          if (cached.freq < frequencyFilter[0] || cached.freq > frequencyFilter[1]) {
             delete currentAccepted[sid];
          }
        }
      }
      
      // If we have an accepted packet (either just now, or cached), include it in the result.
      if (currentAccepted[sid]) {
        result[sid] = currentAccepted[sid];
      }
    });

    // Commit changes back to the ref
    lastAcceptedRef.current = currentAccepted;

    return result;
  }, [latestBySystem, frequencyFilter]);

  const value: DFState = {
    rfData, systemIds, selectedSystems, wsStatus, sensors,
    toggleSystem, selectSystem, selectAll, clearSelection,
    filteredRecords, latestBySystem, allLatestBySystem,
    frequencyFilter, setFrequencyFilter,
    frequencyFilteredRecords, filteredLatestBySystem,
  };

  return <DFContext.Provider value={value}>{children}</DFContext.Provider>;
}

export function useDFContext(): DFState {
  const ctx = useContext(DFContext);
  if (!ctx) throw new Error("useDFContext must be used inside DFProvider");
  return ctx;
}

export function useDFContextSafe(): DFState {
  const ctx = useContext(DFContext);
  if (!ctx) {
    return {
      rfData: {},
      systemIds: [],
      selectedSystems: [],
      wsStatus: "offline",
      sensors: [],
      toggleSystem: () => { },
      selectSystem: () => { },
      selectAll: () => { },
      clearSelection: () => { },
      filteredRecords: [],
      latestBySystem: {},
      allLatestBySystem: {},
      frequencyFilter: [10, 60000],
      setFrequencyFilter: () => { },
      frequencyFilteredRecords: [],
      filteredLatestBySystem: {},
    };
  }
  return ctx;
}



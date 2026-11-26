// import { useCallback, useEffect, useMemo, useState } from "react";
// import { Camera, CheckCircle2, RefreshCw, Search, XCircle } from "lucide-react";

// import { useTheme } from "../../../context/ThemeContext";
// import {
//   type VMSCamera,
//   type VMSCameraCatalogCounts,
//   vmsCameraCatalog,
//   vmsCameraCatalogCounts,
//   vmsDeselectCamera,
//   vmsSelectCamera,
//   vmsSelectCameraFromCatalog,
//   vmsSyncCameras,
// } from "../../vms/api";
// import { listVMSConfigurations, type VMSConfiguration } from "../../../api/vmsConfig";

// type ManagedFilter = "all" | "managed" | "unmanaged";

// const PAGE_SIZE_OPTIONS = [25, 50, 100];

// export default function CamerasManagementPage() {
//   const { theme } = useTheme();

//   const [items, setItems] = useState<VMSCamera[]>([]);
//   const [counts, setCounts] = useState<VMSCameraCatalogCounts>({ provider_cameras: 0, managed_cameras: 0 });

//   const [configs, setConfigs] = useState<VMSConfiguration[]>([]);
//   const [configsLoaded, setConfigsLoaded] = useState(false);
//   const [isSynchronized, setIsSynchronized] = useState(true);

//   const [loading, setLoading] = useState(true);
//   const [updatingIds, setUpdatingIds] = useState<Set<string>>(new Set());
//   const [error, setError] = useState<string | null>(null);

//   const [page, setPage] = useState(1);
//   const [pageSize, setPageSize] = useState(50);
//   const [total, setTotal] = useState(0);

//   const [search, setSearch] = useState("");
//   const [providerFilter, setProviderFilter] = useState("");
//   const [statusFilter, setStatusFilter] = useState("");
//   const [managedFilter, setManagedFilter] = useState<ManagedFilter>("all");

//   const totalPages = useMemo(() => Math.max(1, Math.ceil(total / pageSize)), [total, pageSize]);

//   const selectedConfig = useMemo(() => {
//     if (!providerFilter) return null;
//     return configs.find((c) => c.provider === providerFilter && c.is_enabled);
//   }, [configs, providerFilter]);

//   const fetchData = useCallback(async () => {
//     setLoading(true);
//     setError(null);

//     try {
//       const isSelected = managedFilter === "all" ? undefined : managedFilter === "managed";
//       const configId = selectedConfig?.id;
      
//       const [catalogRes, countsRes] = await Promise.all([
//         vmsCameraCatalog({
//           page,
//           page_size: pageSize,
//           search: search.trim() || undefined,
//           provider: providerFilter || undefined,
//           config_id: configId,
//           status: statusFilter || undefined,
//           is_selected: isSelected,
//         }),
//         vmsCameraCatalogCounts({
//           provider: providerFilter || undefined,
//           config_id: configId,
//         }),
//       ]);

//       setItems(catalogRes.data.items || []);
//       setTotal(catalogRes.data.total || 0);
//       setCounts(countsRes.data);
//       setIsSynchronized(catalogRes.data.is_synchronized !== false);
//     } catch (err) {
//       setError(err instanceof Error ? err.message : "Failed to load camera catalog");
//     } finally {
//       setLoading(false);
//     }
//   }, [managedFilter, page, pageSize, providerFilter, search, statusFilter, selectedConfig]);

//   useEffect(() => {
//     listVMSConfigurations()
//       .then((res) => {
//         const list = res.configurations || [];
//         setConfigs(list);
        
//         const defaultCfg = list.find((c) => c.is_default && c.is_enabled);
//         if (defaultCfg) {
//           setProviderFilter(defaultCfg.provider);
//         } else if (list.length > 0) {
//           setProviderFilter(list[0].provider);
//         }
//       })
//       .catch((err) => {
//         console.error("Failed to load VMS configurations", err);
//       })
//       .finally(() => {
//         setConfigsLoaded(true);
//       });
//   }, []);

//   useEffect(() => {
//     if (configsLoaded) {
//       fetchData();
//     }
//   }, [fetchData, configsLoaded]);

//   const handleSync = useCallback(async () => {
//     setLoading(true);
//     setError(null);
//     try {
//       await vmsSyncCameras(selectedConfig?.id);
//       await fetchData();
//     } catch (err) {
//       setError(err instanceof Error ? err.message : "Failed to sync provider cameras");
//     } finally {
//       setLoading(false);
//     }
//   }, [fetchData, selectedConfig]);

//   const handleRefresh = useCallback(async () => {
//     setLoading(true);
//     setError(null);
//     try {
//       await fetchData();
//     } catch (err) {
//       setError(err instanceof Error ? err.message : "Failed to refresh camera catalog");
//     } finally {
//       setLoading(false);
//     }
//   }, [fetchData]);

//   const updateSelection = useCallback(async (cameraId: string, shouldSelect: boolean) => {
//     const camera = items.find((item) => item.id === cameraId || item.provider_camera_id === cameraId);
//     if (!camera) return;

//     setUpdatingIds((prev) => new Set(prev).add(cameraId));
//     setError(null);

//     try {
//       if (shouldSelect) {
//         const camProvider = camera.provider || providerFilter;
//         const cfg = configs.find((c) => c.provider === camProvider && c.is_enabled);
//         if (!cfg) {
//           throw new Error(`No active VMS configuration found for provider ${camProvider}`);
//         }
//         await vmsSelectCameraFromCatalog(cfg.id, camera.provider_camera_id || camera.id, camera);
//       } else {
//         await vmsDeselectCamera(cameraId);
//       }
//       await fetchData();
//     } catch (err) {
//       setError(err instanceof Error ? err.message : "Failed to update camera selection");
//     } finally {
//       setUpdatingIds((prev) => {
//         const next = new Set(prev);
//         next.delete(cameraId);
//         return next;
//       });
//     }
//   }, [fetchData, items, configs, providerFilter]);

//   const handleSelectAllVisible = useCallback(async () => {
//     const candidates = items.filter((cam) => !cam.is_selected);
//     if (!candidates.length) return;

//     try {
//       setError(null);
//       const ids = candidates.map((c) => c.id);
//       setUpdatingIds(new Set(ids));
      
//       await Promise.all(
//         candidates.map(async (camera) => {
//           const camProvider = camera.provider || providerFilter;
//           const cfg = configs.find((c) => c.provider === camProvider && c.is_enabled);
//           if (!cfg) {
//             throw new Error(`No active VMS configuration found for provider ${camProvider}`);
//           }
//           await vmsSelectCameraFromCatalog(cfg.id, camera.provider_camera_id || camera.id, camera);
//         })
//       );
//       await fetchData();
//     } catch (err) {
//       setError(err instanceof Error ? err.message : "Failed to select visible cameras");
//     } finally {
//       setUpdatingIds(new Set());
//     }
//   }, [fetchData, items, configs, providerFilter]);

//   const handleDeselectAllVisible = useCallback(async () => {
//     const candidates = items.filter((cam) => cam.is_selected);
//     if (!candidates.length) return;

//     try {
//       setError(null);
//       const ids = candidates.map((c) => c.id);
//       setUpdatingIds(new Set(ids));
//       await Promise.all(ids.map((id) => vmsDeselectCamera(id)));
//       await fetchData();
//     } catch (err) {
//       setError(err instanceof Error ? err.message : "Failed to deselect visible cameras");
//     } finally {
//       setUpdatingIds(new Set());
//     }
//   }, [fetchData, items]);

//   return (
//     <>
//       <div style={{ fontSize: 18, fontWeight: 600 }}>Camera Management</div>
//       <div style={{ color: theme.colors.textSecondary, marginTop: 4, marginBottom: 10 }}>
//         Select the provider cameras that should be managed by C2.
//       </div>
//       <div
//         style={{
//           display: "grid",
//           gap: 14,
//           background: theme.colors.card,
//           border: `1px solid ${theme.colors.border}`,
//           borderRadius: 10,
//           padding: 14,
//         }}
//       >
//         <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
//           <div style={{ fontWeight: 600, color: theme.colors.textPrimary }}>Provider Cameras: {counts.provider_cameras}</div>
//           <div style={{ fontWeight: 600, color: theme.colors.textPrimary }}>Managed Cameras: {counts.managed_cameras}</div>
//           <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
//             <button
//               onClick={handleSync}
//               disabled={loading}
//               style={{
//                 display: "inline-flex",
//                 alignItems: "center",
//                 gap: 6,
//                 borderRadius: 8,
//                 border: `1px solid ${theme.colors.border}`,
//                 background: theme.colors.surface,
//                 color: theme.colors.textPrimary,
//                 padding: "8px 12px",
//                 cursor: loading ? "not-allowed" : "pointer",
//                 opacity: loading ? 0.7 : 1,
//                 fontWeight: 500,
//               }}
//             >
//               <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
//               Sync Cameras
//             </button>
//             <button
//               onClick={handleRefresh}
//               disabled={loading}
//               style={{
//                 display: "inline-flex",
//                 alignItems: "center",
//                 gap: 6,
//                 borderRadius: 8,
//                 border: `1px solid ${theme.colors.border}`,
//                 background: theme.colors.surface,
//                 color: theme.colors.textPrimary,
//                 padding: "8px 12px",
//                 cursor: loading ? "not-allowed" : "pointer",
//                 opacity: loading ? 0.7 : 1,
//               }}
//             >
//               <RefreshCw size={14} />
//               Refresh
//             </button>
//           </div>
//         </div>

//         <div style={{ display: "grid", gap: 10, gridTemplateColumns: "1.2fr repeat(4, minmax(120px, 1fr))" }}>
//           <label style={{ display: "grid", gap: 6 }}>
//             <span style={{ fontSize: 12, color: theme.colors.textSecondary }}>Search Camera / ID</span>
//             <div style={{ display: "flex", alignItems: "center", gap: 6, border: `1px solid ${theme.colors.border}`, borderRadius: 8, padding: "0 8px" }}>
//               <Search size={14} color={theme.colors.textSecondary} />
//               <input
//                 value={search}
//                 onChange={(e) => {
//                   setPage(1);
//                   setSearch(e.target.value);
//                 }}
//                 placeholder="Name or external ID"
//                 style={{
//                   width: "100%",
//                   border: "none",
//                   outline: "none",
//                   background: "transparent",
//                   color: theme.colors.textPrimary,
//                   padding: "8px 0",
//                 }}
//               />
//             </div>
//           </label>

//           <label style={{ display: "grid", gap: 6 }}>
//             <span style={{ fontSize: 12, color: theme.colors.textSecondary }}>Provider</span>
//             <select
//               value={providerFilter}
//               onChange={(e) => {
//                 setPage(1);
//                 setProviderFilter(e.target.value);
//               }}
//               style={{ border: `1px solid ${theme.colors.border}`, borderRadius: 8, padding: "8px 10px", background: theme.colors.surface, color: theme.colors.textPrimary }}
//             >
//               <option value="">All</option>
//               {configs.map((cfg) => (
//                 <option key={cfg.id} value={cfg.provider}>
//                   {cfg.provider}
//                 </option>
//               ))}
//             </select>
//           </label>

//           <label style={{ display: "grid", gap: 6 }}>
//             <span style={{ fontSize: 12, color: theme.colors.textSecondary }}>Status</span>
//             <select
//               value={statusFilter}
//               onChange={(e) => {
//                 setPage(1);
//                 setStatusFilter(e.target.value);
//               }}
//               style={{ border: `1px solid ${theme.colors.border}`, borderRadius: 8, padding: "8px 10px", background: theme.colors.surface, color: theme.colors.textPrimary }}
//             >
//               <option value="">All</option>
//               <option value="online">online</option>
//               <option value="offline">offline</option>
//               <option value="error">error</option>
//               <option value="unknown">unknown</option>
//               <option value="inactive">inactive</option>
//             </select>
//           </label>

//           <label style={{ display: "grid", gap: 6 }}>
//             <span style={{ fontSize: 12, color: theme.colors.textSecondary }}>Managed</span>
//             <select
//               value={managedFilter}
//               onChange={(e) => {
//                 setPage(1);
//                 setManagedFilter(e.target.value as ManagedFilter);
//               }}
//               style={{ border: `1px solid ${theme.colors.border}`, borderRadius: 8, padding: "8px 10px", background: theme.colors.surface, color: theme.colors.textPrimary }}
//             >
//               <option value="all">All</option>
//               <option value="managed">Managed</option>
//               <option value="unmanaged">Unmanaged</option>
//             </select>
//           </label>

//           <label style={{ display: "grid", gap: 6 }}>
//             <span style={{ fontSize: 12, color: theme.colors.textSecondary }}>Page Size</span>
//             <select
//               value={String(pageSize)}
//               onChange={(e) => {
//                 setPage(1);
//                 setPageSize(Number(e.target.value));
//               }}
//               style={{ border: `1px solid ${theme.colors.border}`, borderRadius: 8, padding: "8px 10px", background: theme.colors.surface, color: theme.colors.textPrimary }}
//             >
//               {PAGE_SIZE_OPTIONS.map((size) => (
//                 <option key={size} value={String(size)}>{size}</option>
//               ))}
//             </select>
//           </label>
//         </div>

//         <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
//           <button
//             onClick={handleSelectAllVisible}
//             disabled={loading}
//             style={{
//               display: "inline-flex",
//               alignItems: "center",
//               gap: 6,
//               borderRadius: 8,
//               border: `1px solid ${theme.colors.border}`,
//               background: theme.colors.surface,
//               color: theme.colors.textPrimary,
//               padding: "8px 10px",
//               cursor: loading ? "not-allowed" : "pointer",
//               opacity: loading ? 0.7 : 1,
//             }}
//           >
//             <CheckCircle2 size={14} />
//             Select All Visible
//           </button>
//           <button
//             onClick={handleDeselectAllVisible}
//             disabled={loading}
//             style={{
//               display: "inline-flex",
//               alignItems: "center",
//               gap: 6,
//               borderRadius: 8,
//               border: `1px solid ${theme.colors.border}`,
//               background: theme.colors.surface,
//               color: theme.colors.textPrimary,
//               padding: "8px 10px",
//               cursor: loading ? "not-allowed" : "pointer",
//               opacity: loading ? 0.7 : 1,
//             }}
//           >
//             <XCircle size={14} />
//             Deselect All Visible
//           </button>
//         </div>

//         {error ? (
//           <div style={{ color: "#ef4444", fontSize: 13 }}>{error}</div>
//         ) : null}

//         <div style={{ overflowX: "auto" }}>
//           <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 860 }}>
//             <thead>
//               <tr style={{ textAlign: "left", borderBottom: `1px solid ${theme.colors.border}` }}>
//                 <th style={{ padding: "10px 8px" }}>Camera</th>
//                 <th style={{ padding: "10px 8px" }}>External ID</th>
//                 <th style={{ padding: "10px 8px" }}>Provider</th>
//                 <th style={{ padding: "10px 8px" }}>Status</th>
//                 <th style={{ padding: "10px 8px" }}>Managed</th>
//                 <th style={{ padding: "10px 8px" }}>Action</th>
//               </tr>
//             </thead>
//             <tbody>
//               {loading ? (
//                 <tr>
//                   <td colSpan={6} style={{ padding: "18px 8px", color: theme.colors.textSecondary }}>Loading cameras...</td>
//                 </tr>
//               ) : !isSynchronized ? (
//                 <tr>
//                   <td colSpan={6} style={{ padding: "18px 8px", color: theme.colors.textSecondary, textAlign: "center" }}>
//                     Provider catalog is unavailable. Click Sync Cameras to refresh the catalog.
//                   </td>
//                 </tr>
//               ) : items.length === 0 ? (
//                 <tr>
//                   <td colSpan={6} style={{ padding: "18px 8px", color: theme.colors.textSecondary }}>No cameras found.</td>
//                 </tr>
//               ) : (
//                 items.map((camera) => {
//                   const selected = Boolean(camera.is_selected);
//                   const busy = updatingIds.has(camera.id);
//                   return (
//                     <tr key={camera.id} style={{ borderBottom: `1px solid ${theme.colors.border}` }}>
//                       <td style={{ padding: "10px 8px" }}>
//                         <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
//                           <Camera size={14} color={theme.colors.textSecondary} />
//                           <span>{camera.name}</span>
//                         </div>
//                       </td>
//                       <td style={{ padding: "10px 8px", color: theme.colors.textSecondary }}>{camera.provider_camera_id || "-"}</td>
//                       <td style={{ padding: "10px 8px", color: theme.colors.textSecondary }}>{camera.provider || "-"}</td>
//                       <td style={{ padding: "10px 8px" }}>{camera.status}</td>
//                       <td style={{ padding: "10px 8px", color: selected ? "#16a34a" : theme.colors.textSecondary }}>
//                         {selected ? "Yes" : "No"}
//                       </td>
//                       <td style={{ padding: "10px 8px" }}>
//                         <button
//                           disabled={busy}
//                           onClick={() => updateSelection(camera.id, !selected)}
//                           style={{
//                             borderRadius: 8,
//                             border: `1px solid ${theme.colors.border}`,
//                             background: selected ? "rgba(239,68,68,0.1)" : "rgba(34,197,94,0.1)",
//                             color: selected ? "#dc2626" : "#16a34a",
//                             padding: "6px 10px",
//                             cursor: busy ? "not-allowed" : "pointer",
//                             opacity: busy ? 0.7 : 1,
//                           }}
//                         >
//                           {selected ? "Deselect" : "Select"}
//                         </button>
//                       </td>
//                     </tr>
//                   );
//                 })
//               )}
//             </tbody>
//           </table>
//         </div>

//         <div style={{ display: "flex", alignItems: "center", gap: 10, justifyContent: "space-between", flexWrap: "wrap" }}>
//           <div style={{ color: theme.colors.textSecondary, fontSize: 13 }}>
//             Showing {items.length} of {total} cameras
//           </div>
//           <div style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
//             <button
//               disabled={page <= 1}
//               onClick={() => setPage((p) => Math.max(1, p - 1))}
//               style={{
//                 borderRadius: 8,
//                 border: `1px solid ${theme.colors.border}`,
//                 background: theme.colors.surface,
//                 color: theme.colors.textPrimary,
//                 padding: "6px 10px",
//                 cursor: page <= 1 ? "not-allowed" : "pointer",
//                 opacity: page <= 1 ? 0.6 : 1,
//               }}
//             >
//               Previous
//             </button>
//             <span style={{ fontSize: 13, color: theme.colors.textSecondary }}>
//               Page {page} / {totalPages}
//             </span>
//             <button
//               disabled={page >= totalPages}
//               onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
//               style={{
//                 borderRadius: 8,
//                 border: `1px solid ${theme.colors.border}`,
//                 background: theme.colors.surface,
//                 color: theme.colors.textPrimary,
//                 padding: "6px 10px",
//                 cursor: page >= totalPages ? "not-allowed" : "pointer",
//                 opacity: page >= totalPages ? 0.6 : 1,
//               }}
//             >
//               Next
//             </button>
//           </div>
//         </div>
//       </div>
//     </>
//   );
// }





import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  Camera,
  CheckCircle2,
  Copy,
  MapPin,
  RefreshCw,
  Search,
  X,
  XCircle,
} from "lucide-react";

import L from "leaflet";
import "leaflet/dist/leaflet.css";

import { useTheme } from "../../../context/ThemeContext";

import {
  type VMSCamera,
  type VMSCameraCatalogCounts,
  vmsCameraCatalog,
  vmsCameraCatalogCounts,
  vmsDeselectCamera,
  vmsSelectCameraFromCatalog,
  vmsSyncCameras,
} from "../../vms/api";

import ManagedCamerasPanel from "../../vms/components/ManagedCamerasPanel";

import {
  listVMSConfigurations,
  type VMSConfiguration,
} from "../../../api/vmsConfig";

type ManagedFilter = "all" | "managed" | "unmanaged";

const PAGE_SIZE_OPTIONS = [25, 50, 100];

/*
 * Default map position.
 * India center.
 */
const DEFAULT_LAT = 20.5937;
const DEFAULT_LON = 78.9629;
const DEFAULT_ZOOM = 5;

/*
 * Location type used by the picker.
 */
type CameraLocation = {
  latitude: number;
  longitude: number;
};

/*
 * Safely get latitude from different possible API shapes.
 *
 * Your VMSCamera currently appears to use:
 *   lat
 *   lon
 *
 * This also supports:
 *   latitude
 *   longitude
 */
const getCameraLatitude = (camera: VMSCamera): number | null => {
  const value = (camera as any).lat ?? (camera as any).latitude;

  if (
    value === null ||
    value === undefined ||
    value === ""
  ) {
    return null;
  }

  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : null;
};

const getCameraLongitude = (camera: VMSCamera): number | null => {
  const value = (camera as any).lon ?? (camera as any).longitude;

  if (
    value === null ||
    value === undefined ||
    value === ""
  ) {
    return null;
  }

  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : null;
};

const isValidLatitude = (value: number) =>
  Number.isFinite(value) && value >= -90 && value <= 90;

const isValidLongitude = (value: number) =>
  Number.isFinite(value) && value >= -180 && value <= 180;

export default function CamerasManagementPage() {
  const { theme } = useTheme();

  /*
   * ============================================================
   * CAMERA DATA
   * ============================================================
   */

  const [items, setItems] = useState<VMSCamera[]>([]);

  const [counts, setCounts] =
    useState<VMSCameraCatalogCounts>({
      provider_cameras: 0,
      managed_cameras: 0,
    });

  const [configs, setConfigs] =
    useState<VMSConfiguration[]>([]);

  const [configsLoaded, setConfigsLoaded] =
    useState(false);

  const [isSynchronized, setIsSynchronized] =
    useState(true);

  const [loading, setLoading] =
    useState(true);

  const [updatingIds, setUpdatingIds] =
    useState<Set<string>>(new Set());

  const [error, setError] =
    useState<string | null>(null);

  const [page, setPage] =
    useState(1);

  const [pageSize, setPageSize] =
    useState(50);

  const [total, setTotal] =
    useState(0);

  const [search, setSearch] =
    useState("");

  const [providerFilter, setProviderFilter] =
    useState("");

  const [statusFilter, setStatusFilter] =
    useState("");

  const [managedFilter, setManagedFilter] =
    useState<ManagedFilter>("all");

  /*
   * ============================================================
   * LOCATION PICKER STATE
   * ============================================================
   */

  const [locationModalOpen, setLocationModalOpen] =
    useState(false);

  const [locationCamera, setLocationCamera] =
    useState<VMSCamera | null>(null);

  const [selectedLocation, setSelectedLocation] =
    useState<CameraLocation | null>(null);

  const [savingLocation, setSavingLocation] =
    useState(false);

  const [locationError, setLocationError] =
    useState<string | null>(null);

  const [locationMessage, setLocationMessage] =
    useState<string | null>(null);

  /*
   * Leaflet references.
   */
  const mapRef = useRef<L.Map | null>(null);

  const markerRef =
    useRef<L.Marker | null>(null);

  const mapContainerRef =
    useRef<HTMLDivElement | null>(null);

  /*
   * ============================================================
   * PAGINATION
   * ============================================================
   */

  const totalPages = useMemo(
    () =>
      Math.max(
        1,
        Math.ceil(total / pageSize)
      ),
    [total, pageSize]
  );

  /*
   * ============================================================
   * SELECTED VMS CONFIGURATION
   * ============================================================
   */

  const selectedConfig = useMemo(() => {
    if (!providerFilter) {
      return null;
    }

    return (
      configs.find(
        (c) =>
          c.provider === providerFilter &&
          c.is_enabled
      ) ||
      configs.find(
        (c) =>
          c.provider === providerFilter
      ) ||
      null
    );
  }, [configs, providerFilter]);

  /*
   * ============================================================
   * FETCH CAMERA DATA
   * ============================================================
   */

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const isSelected =
        managedFilter === "all"
          ? undefined
          : managedFilter === "managed";

      const configId =
        selectedConfig?.id;

      const [
        catalogRes,
        countsRes,
      ] = await Promise.all([
        vmsCameraCatalog({
          page,
          page_size: pageSize,
          search:
            search.trim() || undefined,
          provider:
            providerFilter || undefined,
          config_id:
            configId,
          status:
            statusFilter || undefined,
          is_selected:
            isSelected,
        }),

        vmsCameraCatalogCounts({
          provider:
            providerFilter || undefined,
          config_id:
            configId,
        }),
      ]);

      setItems(
        catalogRes.data.items || []
      );

      setTotal(
        catalogRes.data.total || 0
      );

      setCounts(
        countsRes.data
      );

      setIsSynchronized(
        catalogRes.data
          .is_synchronized !== false
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load camera catalog"
      );
    } finally {
      setLoading(false);
    }
  }, [
    managedFilter,
    page,
    pageSize,
    providerFilter,
    search,
    statusFilter,
    selectedConfig,
  ]);

  /*
   * ============================================================
   * LOAD VMS CONFIGURATIONS
   * ============================================================
   */

  useEffect(() => {
    listVMSConfigurations()
      .then((res) => {
        const list =
          res.configurations || [];

        setConfigs(list);

        const enabledCfg =
          list.find((c) => c.is_enabled);

        if (enabledCfg) {
          setProviderFilter(
            enabledCfg.provider
          );
        } else if (list.length > 0) {
          setProviderFilter(
            list[0].provider
          );
        }
      })
      .catch((err) => {
        console.error(
          "Failed to load VMS configurations",
          err
        );
      })
      .finally(() => {
        setConfigsLoaded(true);
      });
  }, []);

  /*
   * ============================================================
   * LOAD CAMERA DATA AFTER CONFIG LOAD
   * ============================================================
   */

  useEffect(() => {
    if (configsLoaded) {
      fetchData();
    }
  }, [
    fetchData,
    configsLoaded,
  ]);

  /*
   * ============================================================
   * SYNC CAMERAS
   * ============================================================
   */

  const handleSync =
    useCallback(async () => {
      setLoading(true);
      setError(null);

      try {
        await vmsSyncCameras(
          selectedConfig?.id
        );

        await fetchData();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to sync provider cameras"
        );
      } finally {
        setLoading(false);
      }
    }, [
      fetchData,
      selectedConfig,
    ]);

  /*
   * ============================================================
   * REFRESH
   * ============================================================
   */

  const handleRefresh =
    useCallback(async () => {
      setLoading(true);
      setError(null);

      try {
        await fetchData();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to refresh camera catalog"
        );
      } finally {
        setLoading(false);
      }
    }, [fetchData]);

  /*
   * ============================================================
   * CAMERA SELECT / DESELECT
   * ============================================================
   */

  const updateSelection =
    useCallback(
      async (
        cameraId: string,
        shouldSelect: boolean
      ) => {
        const camera = items.find(
          (item) =>
            item.id === cameraId ||
            item.provider_camera_id ===
              cameraId
        );

        if (!camera) {
          return;
        }

        const identifier = camera.id || cameraId;
        if (updatingIds.has(identifier) || (camera.provider_camera_id && updatingIds.has(camera.provider_camera_id))) {
          return;
        }

        setUpdatingIds(
          (prev) => {
            const next = new Set(prev);
            next.add(identifier);
            if (camera.provider_camera_id) {
              next.add(camera.provider_camera_id);
            }
            return next;
          }
        );

        setError(null);

        try {
          if (shouldSelect) {
            const camProvider =
              camera.provider ||
              providerFilter;

            const cfg =
              configs.find(
                (c) =>
                  c.provider ===
                    camProvider &&
                  c.is_enabled
              ) ||
              configs.find(
                (c) =>
                  c.provider ===
                    camProvider
              );

            if (!cfg) {
              throw new Error(
                `No active VMS configuration found for provider ${camProvider}`
              );
            }

            const res = await vmsSelectCameraFromCatalog(
              cfg.id,
              camera.provider_camera_id ||
                camera.id,
              camera
            );

            const selectedCamera = res.data;
            setItems((prev) =>
              prev.map((c) => {
                if (
                  c.id === camera.id ||
                  (camera.provider_camera_id && c.provider_camera_id === camera.provider_camera_id)
                ) {
                  return {
                    ...c,
                    ...selectedCamera,
                    id: selectedCamera?.id || c.id,
                    is_selected: true,
                  };
                }
                return c;
              })
            );

            setCounts((prev) => ({
              ...prev,
              managed_cameras: prev.managed_cameras + 1,
            }));
          } else {
            await vmsDeselectCamera(
              camera.id
            );

            setItems((prev) =>
              prev.map((c) => {
                if (
                  c.id === camera.id ||
                  (camera.provider_camera_id && c.provider_camera_id === camera.provider_camera_id)
                ) {
                  return {
                    ...c,
                    is_selected: false,
                  };
                }
                return c;
              })
            );

            setCounts((prev) => ({
              ...prev,
              managed_cameras: Math.max(0, prev.managed_cameras - 1),
            }));
          }

          // Silently sync latest counts in background without showing full table spinner
          vmsCameraCatalogCounts({
            provider: providerFilter || undefined,
            config_id: selectedConfig?.id,
          })
            .then((res) => {
              if (res.data) setCounts(res.data);
            })
            .catch(() => {});
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to update camera selection"
          );
        } finally {
          setUpdatingIds(
            (prev) => {
              const next =
                new Set(prev);

              next.delete(identifier);
              if (camera.provider_camera_id) {
                next.delete(camera.provider_camera_id);
              }

              return next;
            }
          );
        }
      },
      [
        items,
        configs,
        providerFilter,
        selectedConfig,
        updatingIds,
      ]
    );

  /*
   * ============================================================
   * SELECT ALL
   * ============================================================
   */

  const handleSelectAllVisible =
    useCallback(async () => {
      const candidates = items.filter(
        (cam) => !cam.is_selected
      );

      if (candidates.length === 0) {
        return;
      }

      const ids = candidates.map(
        (c) =>
          c.provider_camera_id || c.id
      );

      setError(null);
      setUpdatingIds((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.add(id));
        return next;
      });

      try {
        const updatedMap = new Map<string, VMSCamera>();

        await Promise.all(
          candidates.map(
            async (camera) => {
              const camProvider =
                camera.provider ||
                providerFilter;

              const cfg =
                configs.find(
                  (c) =>
                    c.provider ===
                      camProvider &&
                    c.is_enabled
                ) ||
                configs.find(
                  (c) =>
                    c.provider ===
                      camProvider
                );

              if (!cfg) {
                throw new Error(
                  `No active VMS configuration found for provider ${camProvider}`
                );
              }

              const res = await vmsSelectCameraFromCatalog(
                cfg.id,
                camera.provider_camera_id ||
                  camera.id,
                camera
              );
              if (res.data) {
                updatedMap.set(camera.id, res.data);
                if (camera.provider_camera_id) {
                  updatedMap.set(camera.provider_camera_id, res.data);
                }
              }
            }
          )
        );

        setItems((prev) =>
          prev.map((c) => {
            const updated =
              updatedMap.get(c.id) ||
              (c.provider_camera_id ? updatedMap.get(c.provider_camera_id) : undefined);
            if (updated) {
              return {
                ...c,
                ...updated,
                id: updated.id || c.id,
                is_selected: true,
              };
            }
            return c;
          })
        );

        setCounts((prev) => ({
          ...prev,
          managed_cameras: prev.managed_cameras + candidates.length,
        }));

        vmsCameraCatalogCounts({
          provider: providerFilter || undefined,
          config_id: selectedConfig?.id,
        })
          .then((res) => {
            if (res.data) setCounts(res.data);
          })
          .catch(() => {});
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to select visible cameras"
        );
      } finally {
        setUpdatingIds((prev) => {
          const next = new Set(prev);
          ids.forEach((id) => next.delete(id));
          return next;
        });
      }
    }, [
      items,
      configs,
      providerFilter,
      selectedConfig,
    ]);

  /*
   * ============================================================
   * DESELECT ALL
   * ============================================================
   */

  const handleDeselectAllVisible =
    useCallback(async () => {
      const candidates =
        items.filter(
          (cam) =>
            cam.is_selected
        );

      if (!candidates.length) {
        return;
      }

      const ids =
        candidates.map(
          (c) => c.id
        );

      setError(null);
      setUpdatingIds((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.add(id));
        return next;
      });

      try {
        await Promise.all(
          ids.map(
            (id) =>
              vmsDeselectCamera(id)
          )
        );

        const deselectSet = new Set(ids);
        setItems((prev) =>
          prev.map((c) => {
            if (deselectSet.has(c.id)) {
              return {
                ...c,
                is_selected: false,
              };
            }
            return c;
          })
        );

        setCounts((prev) => ({
          ...prev,
          managed_cameras: Math.max(0, prev.managed_cameras - candidates.length),
        }));

        vmsCameraCatalogCounts({
          provider: providerFilter || undefined,
          config_id: selectedConfig?.id,
        })
          .then((res) => {
            if (res.data) setCounts(res.data);
          })
          .catch(() => {});
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to deselect visible cameras"
        );
      } finally {
        setUpdatingIds((prev) => {
          const next = new Set(prev);
          ids.forEach((id) => next.delete(id));
          return next;
        });
      }
    }, [
      items,
      selectedConfig,
      providerFilter,
    ]);

  /*
   * ============================================================
   * OPEN LOCATION PICKER
   * ============================================================
   */

  const openLocationPicker =
    useCallback(
      (camera: VMSCamera) => {
        setLocationCamera(
          camera
        );

        const lat =
          getCameraLatitude(
            camera
          );

        const lon =
          getCameraLongitude(
            camera
          );

        if (
          lat !== null &&
          lon !== null &&
          isValidLatitude(lat) &&
          isValidLongitude(lon)
        ) {
          setSelectedLocation({
            latitude: lat,
            longitude: lon,
          });
        } else {
          setSelectedLocation(
            null
          );
        }

        setLocationError(null);
        setLocationMessage(null);

        setLocationModalOpen(
          true
        );
      },
      []
    );

  /*
   * ============================================================
   * CLOSE LOCATION PICKER
   * ============================================================
   */

  const closeLocationPicker =
    useCallback(() => {
      if (savingLocation) {
        return;
      }

      setLocationModalOpen(
        false
      );

      setLocationCamera(
        null
      );

      setSelectedLocation(
        null
      );

      setLocationError(
        null
      );

      setLocationMessage(
        null
      );

      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }

      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    }, [savingLocation]);

  /*
   * ============================================================
   * SET MAP MARKER
   * ============================================================
   */

  const updateMarker =
    useCallback(
      (
        latitude: number,
        longitude: number
      ) => {
        if (!mapRef.current) {
          return;
        }

        const latLng =
          L.latLng(
            latitude,
            longitude
          );

        if (!markerRef.current) {
          markerRef.current =
            L.marker(latLng, {
              draggable: true,
            }).addTo(
              mapRef.current
            );

          markerRef.current.on(
            "dragend",
            () => {
              const position =
                markerRef.current?.getLatLng();

              if (!position) {
                return;
              }

              setSelectedLocation({
                latitude:
                  position.lat,
                longitude:
                  position.lng,
              });
            }
          );
        } else {
          markerRef.current.setLatLng(
            latLng
          );
        }

        mapRef.current.setView(
          latLng,
          Math.max(
            mapRef.current.getZoom(),
            12
          )
        );
      },
      []
    );

  /*
   * ============================================================
   * INITIALIZE MAP
   * ============================================================
   */

  useEffect(() => {
    if (
      !locationModalOpen ||
      !mapContainerRef.current
    ) {
      return;
    }

    /*
     * Small delay ensures the modal has been
     * rendered before Leaflet calculates dimensions.
     */
    const timer =
      window.setTimeout(() => {
        if (
          !mapContainerRef.current
        ) {
          return;
        }

        if (!mapRef.current) {
          const initialLat =
            selectedLocation?.latitude ??
            DEFAULT_LAT;

          const initialLon =
            selectedLocation?.longitude ??
            DEFAULT_LON;

          const initialZoom =
            selectedLocation
              ? 13
              : DEFAULT_ZOOM;

          const map =
            L.map(
              mapContainerRef.current,
              {
                center: [
                  initialLat,
                  initialLon,
                ],
                zoom: initialZoom,
                zoomControl: true,
              }
            );

          mapRef.current =
            map;

          /*
           * OpenStreetMap tiles.
           */
          L.tileLayer(
            "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
            {
              maxZoom: 19,
              attribution:
                '&copy; OpenStreetMap contributors',
            }
          ).addTo(map);

          /*
           * Click anywhere on the map.
           */
          map.on(
            "click",
            (event: L.LeafletMouseEvent) => {
              const {
                lat,
                lng,
              } = event.latlng;

              setSelectedLocation({
                latitude: lat,
                longitude: lng,
              });

              updateMarker(
                lat,
                lng
              );
            }
          );

          /*
           * Existing camera location.
           */
          if (
            selectedLocation &&
            isValidLatitude(
              selectedLocation.latitude
            ) &&
            isValidLongitude(
              selectedLocation.longitude
            )
          ) {
            updateMarker(
              selectedLocation.latitude,
              selectedLocation.longitude
            );
          }
        }

        /*
         * Critical for maps inside modals.
         */
        mapRef.current?.invalidateSize();
      }, 150);

    return () => {
      window.clearTimeout(
        timer
      );
    };
  }, [
    locationModalOpen,
    selectedLocation,
    updateMarker,
  ]);

  /*
   * ============================================================
   * MY LOCATION
   * ============================================================
   */

  const handleMyLocation =
    useCallback(() => {
      if (
        !navigator.geolocation
      ) {
        setLocationError(
          "Geolocation is not supported by this browser."
        );

        return;
      }

      setLocationError(null);
      setLocationMessage(
        "Getting your current location..."
      );

      navigator.geolocation.getCurrentPosition(
        (position) => {
          const latitude =
            position.coords.latitude;

          const longitude =
            position.coords.longitude;

          setSelectedLocation({
            latitude,
            longitude,
          });

          updateMarker(
            latitude,
            longitude
          );

          setLocationMessage(
            "Current location selected."
          );
        },
        (err) => {
          setLocationMessage(
            null
          );

          setLocationError(
            err.message ||
              "Unable to get your current location."
          );
        },
        {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 0,
        }
      );
    }, [updateMarker]);

  /*
   * ============================================================
   * COPY COORDINATES
   * ============================================================
   */

  const handleCopyCoordinates =
    useCallback(async () => {
      if (
        !selectedLocation
      ) {
        return;
      }

      const value =
        `${selectedLocation.latitude}, ${selectedLocation.longitude}`;

      try {
        await navigator.clipboard.writeText(
          value
        );

        setLocationMessage(
          "Coordinates copied."
        );

        window.setTimeout(
          () => {
            setLocationMessage(
              null
            );
          },
          2000
        );
      } catch {
        setLocationError(
          "Unable to copy coordinates."
        );
      }
    }, [selectedLocation]);

  /*
   * ============================================================
   * RESET LOCATION
   * ============================================================
   */

  const handleResetLocation =
    useCallback(() => {
      setSelectedLocation(
        null
      );

      setLocationMessage(
        null
      );

      setLocationError(
        null
      );

      if (
        markerRef.current
      ) {
        markerRef.current.remove();

        markerRef.current =
          null;
      }

      if (
        mapRef.current
      ) {
        mapRef.current.setView(
          [
            DEFAULT_LAT,
            DEFAULT_LON,
          ],
          DEFAULT_ZOOM
        );
      }
    }, []);

  /*
   * ============================================================
   * SAVE CAMERA LOCATION
   * ============================================================
   *
   * Backend endpoint expected:
   *
   * PATCH /api/vms/cameras/{cameraId}/location
   *
   * Body:
   * {
   *   "lat": 18.5204,
   *   "lon": 73.8567
   * }
   *
   * If your backend endpoint is different,
   * change only the URL below.
   */

  const handleSaveLocation =
    useCallback(async () => {
      if (
        !locationCamera
      ) {
        return;
      }

      if (
        !selectedLocation
      ) {
        setLocationError(
          "Please select a location on the map."
        );

        return;
      }

      if (
        !isValidLatitude(
          selectedLocation.latitude
        )
      ) {
        setLocationError(
          "Latitude must be between -90 and 90."
        );

        return;
      }

      if (
        !isValidLongitude(
          selectedLocation.longitude
        )
      ) {
        setLocationError(
          "Longitude must be between -180 and 180."
        );

        return;
      }

      setSavingLocation(
        true
      );

      setLocationError(
        null
      );

      setLocationMessage(
        null
      );

      try {
        const response =
          await fetch(
            `/api/vms/cameras/${locationCamera.id}/location`,
            {
              method: "PATCH",
              headers: {
                "Content-Type":
                  "application/json",
              },
              credentials:
                "include",
              body: JSON.stringify({
                latitude: selectedLocation.latitude,
                longitude: selectedLocation.longitude,
              }),
            }
          );

        if (!response.ok) {
          let message =
            "Failed to save camera location.";

          try {
            const data =
              await response.json();

            if (
              typeof data?.detail ===
              "string"
            ) {
              message =
                data.detail;
            }
          } catch {
            // Ignore JSON parsing error.
          }

          throw new Error(
            message
          );
        }

        /*
         * Close map and reload camera
         * data so the table immediately
         * displays the new location.
         */
        closeLocationPicker();

        await fetchData();
      } catch (err) {
        setLocationError(
          err instanceof Error
            ? err.message
            : "Failed to save camera location."
        );
      } finally {
        setSavingLocation(
          false
        );
      }
    }, [
      locationCamera,
      selectedLocation,
      closeLocationPicker,
      fetchData,
    ]);

  /*
   * ============================================================
   * RENDER
   * ============================================================
   */

  return (
    <>
      <div
        style={{
          fontSize: 18,
          fontWeight: 600,
          color: theme.colors.textPrimary,
        }}
      >
        Camera Management
      </div>

      <div
        style={{
          color:
            theme.colors.textSecondary,
          marginTop: 4,
          marginBottom: 10,
        }}
      >
        Select the provider cameras that
        should be managed by C2 and assign
        their locations.
      </div>

      <div
        style={{
          display: "grid",
          gap: 14,
          background:
            theme.colors.surface,
          border:
            `1px solid ${theme.colors.border}`,
          borderRadius: 10,
          padding: 14,
        }}
      >
        {/* =====================================================
            HEADER
        ====================================================== */}

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div
            style={{
              fontWeight: 600,
              color:
                theme.colors.textPrimary,
            }}
          >
            Provider Cameras:{" "}
            {counts.provider_cameras}
          </div>

          <div
            style={{
              fontWeight: 600,
              color:
                theme.colors.textPrimary,
            }}
          >
            Managed Cameras:{" "}
            {counts.managed_cameras}
          </div>

          <div
            style={{
              marginLeft: "auto",
              display: "flex",
              gap: 8,
            }}
          >
            <button
              type="button"
              onClick={handleSync}
              disabled={loading}
              style={{
                display:
                  "inline-flex",
                alignItems:
                  "center",
                gap: 6,
                borderRadius: 8,
                border:
                  `1px solid ${theme.colors.border}`,
                background:
                  theme.colors.surface,
                color:
                  theme.colors.textPrimary,
                padding:
                  "8px 12px",
                cursor:
                  loading
                    ? "not-allowed"
                    : "pointer",
                opacity:
                  loading
                    ? 0.7
                    : 1,
                fontWeight: 500,
              }}
            >
              <RefreshCw
                size={14}
                className={
                  loading
                    ? "animate-spin"
                    : ""
                }
              />

              Sync Cameras
            </button>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={loading}
              style={{
                display:
                  "inline-flex",
                alignItems:
                  "center",
                gap: 6,
                borderRadius: 8,
                border:
                  `1px solid ${theme.colors.border}`,
                background:
                  theme.colors.surface,
                color:
                  theme.colors.textPrimary,
                padding:
                  "8px 12px",
                cursor:
                  loading
                    ? "not-allowed"
                    : "pointer",
                opacity:
                  loading
                    ? 0.7
                    : 1,
              }}
            >
              <RefreshCw
                size={14}
              />

              Refresh
            </button>
          </div>
        </div>

        {/* =====================================================
            FILTERS
        ====================================================== */}

        <div
          style={{
            display: "grid",
            gap: 10,
            gridTemplateColumns:
              "1.2fr repeat(4, minmax(120px, 1fr))",
          }}
        >
          <label
            style={{
              display: "grid",
              gap: 6,
            }}
          >
            <span
              style={{
                fontSize: 12,
                color:
                  theme.colors.textSecondary,
              }}
            >
              Search Camera / ID
            </span>

            <div
              style={{
                display: "flex",
                alignItems:
                  "center",
                gap: 6,
                border:
                  `1px solid ${theme.colors.border}`,
                borderRadius: 8,
                padding:
                  "0 8px",
              }}
            >
              <Search
                size={14}
                color={
                  theme.colors.textSecondary
                }
              />

              <input
                value={search}
                onChange={(e) => {
                  setPage(1);
                  setSearch(
                    e.target.value
                  );
                }}
                placeholder="Name or external ID"
                style={{
                  width: "100%",
                  border: "none",
                  outline: "none",
                  background:
                    "transparent",
                  color:
                    theme.colors.textPrimary,
                  padding:
                    "8px 0",
                }}
              />
            </div>
          </label>

          <label
            style={{
              display: "grid",
              gap: 6,
            }}
          >
            <span
              style={{
                fontSize: 12,
                color:
                  theme.colors.textSecondary,
              }}
            >
              Provider
            </span>

            <select
              value={providerFilter}
              onChange={(e) => {
                setPage(1);
                setProviderFilter(
                  e.target.value
                );
              }}
              style={{
                border:
                  `1px solid ${theme.colors.border}`,
                borderRadius: 8,
                padding:
                  "8px 10px",
                background:
                  theme.colors.surface,
                color:
                  theme.colors.textPrimary,
              }}
            >
              <option value="">
                All
              </option>

              {configs.map(
                (cfg) => (
                  <option
                    key={cfg.id}
                    value={
                      cfg.provider
                    }
                  >
                    {cfg.provider}
                  </option>
                )
              )}
            </select>
          </label>

          <label
            style={{
              display: "grid",
              gap: 6,
            }}
          >
            <span
              style={{
                fontSize: 12,
                color:
                  theme.colors.textSecondary,
              }}
            >
              Status
            </span>

            <select
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(
                  e.target.value
                );
              }}
              style={{
                border:
                  `1px solid ${theme.colors.border}`,
                borderRadius: 8,
                padding:
                  "8px 10px",
                background:
                  theme.colors.surface,
                color:
                  theme.colors.textPrimary,
              }}
            >
              <option value="">
                All
              </option>

              <option value="online">
                online
              </option>

              <option value="offline">
                offline
              </option>

              <option value="error">
                error
              </option>

              <option value="unknown">
                unknown
              </option>

              <option value="inactive">
                inactive
              </option>
            </select>
          </label>

          <label
            style={{
              display: "grid",
              gap: 6,
            }}
          >
            <span
              style={{
                fontSize: 12,
                color:
                  theme.colors.textSecondary,
              }}
            >
              Managed
            </span>

            <select
              value={managedFilter}
              onChange={(e) => {
                setPage(1);
                setManagedFilter(
                  e.target.value as ManagedFilter
                );
              }}
              style={{
                border:
                  `1px solid ${theme.colors.border}`,
                borderRadius: 8,
                padding:
                  "8px 10px",
                background:
                  theme.colors.surface,
                color:
                  theme.colors.textPrimary,
              }}
            >
              <option value="all">
                All
              </option>

              <option value="managed">
                Managed
              </option>

              <option value="unmanaged">
                Unmanaged
              </option>
            </select>
          </label>

          <label
            style={{
              display: "grid",
              gap: 6,
            }}
          >
            <span
              style={{
                fontSize: 12,
                color:
                  theme.colors.textSecondary,
              }}
            >
              Page Size
            </span>

            <select
              value={String(
                pageSize
              )}
              onChange={(e) => {
                setPage(1);
                setPageSize(
                  Number(
                    e.target.value
                  )
                );
              }}
              style={{
                border:
                  `1px solid ${theme.colors.border}`,
                borderRadius: 8,
                padding:
                  "8px 10px",
                background:
                  theme.colors.surface,
                color:
                  theme.colors.textPrimary,
              }}
            >
              {PAGE_SIZE_OPTIONS.map(
                (size) => (
                  <option
                    key={size}
                    value={String(
                      size
                    )}
                  >
                    {size}
                  </option>
                )
              )}
            </select>
          </label>
        </div>

        {/* =====================================================
            BULK ACTIONS
        ====================================================== */}

        <div
          style={{
            display: "flex",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <button
            type="button"
            onClick={
              handleSelectAllVisible
            }
            disabled={loading}
            style={{
              display:
                "inline-flex",
              alignItems:
                "center",
              gap: 6,
              borderRadius: 8,
              border:
                `1px solid ${theme.colors.border}`,
              background:
                theme.colors.surface,
              color:
                theme.colors.textPrimary,
              padding:
                "8px 10px",
              cursor:
                loading
                  ? "not-allowed"
                  : "pointer",
              opacity:
                loading
                  ? 0.7
                  : 1,
            }}
          >
            <CheckCircle2
              size={14}
            />

            Select All Visible
          </button>

          <button
            type="button"
            onClick={
              handleDeselectAllVisible
            }
            disabled={loading}
            style={{
              display:
                "inline-flex",
              alignItems:
                "center",
              gap: 6,
              borderRadius: 8,
              border:
                `1px solid ${theme.colors.border}`,
              background:
                theme.colors.surface,
              color:
                theme.colors.textPrimary,
              padding:
                "8px 10px",
              cursor:
                loading
                  ? "not-allowed"
                  : "pointer",
              opacity:
                loading
                  ? 0.7
                  : 1,
            }}
          >
            <XCircle
              size={14}
            />

            Deselect All Visible
          </button>
        </div>

        {error ? (
          <div
            style={{
              color: "#ef4444",
              fontSize: 13,
            }}
          >
            {error}
          </div>
        ) : null}

        {!loading && !isSynchronized ? (
          <div
            style={{
              border:
                "1px solid rgba(234,179,8,0.4)",
              background:
                "rgba(234,179,8,0.1)",
              color: "#ca8a04",
              borderRadius: 8,
              padding: "8px 12px",
              fontSize: 13,
            }}
          >
            Provider is unavailable.
            Already-managed cameras are
            listed below under Managed
            Cameras (Database).
          </div>
        ) : null}

        {/* =====================================================
            CAMERA TABLE
        ====================================================== */}

        <div
          style={{
            overflowX: "auto",
          }}
        >
          <table
            style={{
              width: "100%",
              borderCollapse:
                "collapse",
              minWidth: 1050,
            }}
          >
            <thead>
              <tr
                style={{
                  textAlign: "left",
                  borderBottom:
                    `1px solid ${theme.colors.border}`,
                }}
              >
                <th
                  style={{
                    padding:
                      "10px 8px",
                  }}
                >
                  Camera
                </th>

                <th
                  style={{
                    padding:
                      "10px 8px",
                  }}
                >
                  External ID
                </th>

                <th
                  style={{
                    padding:
                      "10px 8px",
                  }}
                >
                  Provider
                </th>

                <th
                  style={{
                    padding:
                      "10px 8px",
                  }}
                >
                  Status
                </th>

                <th
                  style={{
                    padding:
                      "10px 8px",
                  }}
                >
                  Location
                </th>

                <th
                  style={{
                    padding:
                      "10px 8px",
                  }}
                >
                  Managed
                </th>

                <th
                  style={{
                    padding:
                      "10px 8px",
                  }}
                >
                  Action
                </th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td
                    colSpan={7}
                    style={{
                      padding:
                        "18px 8px",
                      color:
                        theme.colors.textSecondary,
                    }}
                  >
                    Loading cameras...
                  </td>
                </tr>
              ) : !isSynchronized ? (
                <tr>
                  <td
                    colSpan={7}
                    style={{
                      padding:
                        "18px 8px",
                      color:
                        theme.colors.textSecondary,
                      textAlign:
                        "center",
                    }}
                  >
                    Provider catalog is
                    unavailable. Click
                    Sync Cameras to
                    refresh the catalog.
                  </td>
                </tr>
              ) : items.length ===
                0 ? (
                <tr>
                  <td
                    colSpan={7}
                    style={{
                      padding:
                        "18px 8px",
                      color:
                        theme.colors.textSecondary,
                    }}
                  >
                    No cameras found.
                  </td>
                </tr>
              ) : (
                items.map(
                  (camera) => {
                    const selected =
                      Boolean(
                        camera.is_selected
                      );

                    const busy =
                      updatingIds.has(
                        camera.id
                      );

                    const lat =
                      getCameraLatitude(
                        camera
                      );

                    const lon =
                      getCameraLongitude(
                        camera
                      );

                    const hasLocation =
                    camera.lat != null &&
                    camera.lon != null 
                    // !(Number(camera.lat) === 0 && Number(camera.lon) === 0);

                    return (
                      <tr
                        key={
                          camera.id
                        }
                        style={{
                          borderBottom:
                            `1px solid ${theme.colors.border}`,
                        }}
                      >
                        <td
                          style={{
                            padding:
                              "10px 8px",
                          }}
                        >
                          <div
                            style={{
                              display:
                                "inline-flex",
                              alignItems:
                                "center",
                              gap: 8,
                            }}
                          >
                            <Camera
                              size={
                                14
                              }
                              color={
                                theme.colors.textSecondary
                              }
                            />

                            <span>
                              {
                                camera.name
                              }
                            </span>
                          </div>
                        </td>

                        <td
                          style={{
                            padding:
                              "10px 8px",
                            color:
                              theme.colors.textSecondary,
                          }}
                        >
                          {
                            camera.provider_camera_id ||
                            "-"
                          }
                        </td>

                        <td
                          style={{
                            padding:
                              "10px 8px",
                            color:
                              theme.colors.textSecondary,
                          }}
                        >
                          {
                            camera.provider ||
                            "-"
                          }
                        </td>

                        <td
                          style={{
                            padding:
                              "10px 8px",
                          }}
                        >
                          {
                            camera.status
                          }
                        </td>

                        {/* LOCATION */}
                        <td
                          style={{
                            padding:
                              "10px 8px",
                          }}
                        >
                          {hasLocation ? (
                            <div
                              style={{
                                display:
                                  "flex",
                                flexDirection:
                                  "column",
                                gap: 4,
                              }}
                            >
                              <div
                                style={{
                                  display:
                                    "flex",
                                  alignItems:
                                    "center",
                                  gap: 5,
                                  color:
                                    theme.colors.textPrimary,
                                  fontSize:
                                    12,
                                }}
                              >
                                <MapPin
                                  size={
                                    13
                                  }
                                />

                                <span>
                                  {lat!.toFixed(
                                    6
                                  )},{" "}
                                  {lon!.toFixed(
                                    6
                                  )}
                                </span>
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  openLocationPicker(
                                    camera
                                  )
                                }
                                style={{
                                  width:
                                    "fit-content",
                                  border:
                                    `1px solid ${theme.colors.border}`,
                                  borderRadius:
                                    6,
                                  background:
                                    theme.colors.surface,
                                  color:
                                    theme.colors.textPrimary,
                                  padding:
                                    "4px 8px",
                                  cursor:
                                    "pointer",
                                  fontSize:
                                    11,
                                }}
                              >
                                Edit Location
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                openLocationPicker(
                                  camera
                                )
                              }
                              style={{
                                display:
                                  "inline-flex",
                                alignItems:
                                  "center",
                                gap: 5,
                                border:
                                  "1px solid rgba(34,197,94,0.35)",
                                borderRadius:
                                  6,
                                background:
                                  "rgba(34,197,94,0.08)",
                                color:
                                  "#16a34a",
                                padding:
                                  "5px 8px",
                                cursor:
                                  "pointer",
                                fontSize:
                                  11,
                              }}
                            >
                              <MapPin
                                size={
                                  13
                                }
                              />

                              Set Location
                            </button>
                          )}
                        </td>

                        {/* MANAGED */}
                        <td
                          style={{
                            padding:
                              "10px 8px",
                            color:
                              selected
                                ? "#16a34a"
                                : theme.colors.textSecondary,
                          }}
                        >
                          {selected
                            ? "Yes"
                            : "No"}
                        </td>

                        {/* ACTION */}
                        <td
                          style={{
                            padding:
                              "10px 8px",
                          }}
                        >
                          <button
                            type="button"
                            disabled={
                              busy
                            }
                            onClick={() =>
                              updateSelection(
                                camera.id,
                                !selected
                              )
                            }
                            style={{
                              borderRadius:
                                8,
                              border:
                                `1px solid ${theme.colors.border}`,
                              background:
                                selected
                                  ? "rgba(239,68,68,0.1)"
                                  : "rgba(34,197,94,0.1)",
                              color:
                                selected
                                  ? "#dc2626"
                                  : "#16a34a",
                              padding:
                                "6px 10px",
                              cursor:
                                busy
                                  ? "not-allowed"
                                  : "pointer",
                              opacity:
                                busy
                                  ? 0.7
                                  : 1,
                            }}
                          >
                            {selected
                              ? "Deselect"
                              : "Select"}
                          </button>
                        </td>
                      </tr>
                    );
                  }
                )
              )}
            </tbody>
          </table>
        </div>

        {/* =====================================================
            PAGINATION
        ====================================================== */}

        <div
          style={{
            display: "flex",
            alignItems:
              "center",
            gap: 10,
            justifyContent:
              "space-between",
            flexWrap:
              "wrap",
          }}
        >
          <div
            style={{
              color:
                theme.colors.textSecondary,
              fontSize: 13,
            }}
          >
            Showing{" "}
            {items.length} of{" "}
            {total} cameras
          </div>

          <div
            style={{
              display:
                "inline-flex",
              gap: 8,
              alignItems:
                "center",
            }}
          >
            <button
              type="button"
              disabled={
                page <= 1
              }
              onClick={() =>
                setPage(
                  (p) =>
                    Math.max(
                      1,
                      p - 1
                    )
                )
              }
              style={{
                borderRadius: 8,
                border:
                  `1px solid ${theme.colors.border}`,
                background:
                  theme.colors.surface,
                color:
                  theme.colors.textPrimary,
                padding:
                  "6px 10px",
                cursor:
                  page <= 1
                    ? "not-allowed"
                    : "pointer",
                opacity:
                  page <= 1
                    ? 0.6
                    : 1,
              }}
            >
              Previous
            </button>

            <span
              style={{
                fontSize: 13,
                color:
                  theme.colors.textSecondary,
              }}
            >
              Page{" "}
              {page} /{" "}
              {totalPages}
            </span>

            <button
              type="button"
              disabled={
                page >=
                totalPages
              }
              onClick={() =>
                setPage(
                  (p) =>
                    Math.min(
                      totalPages,
                      p + 1
                    )
                )
              }
              style={{
                borderRadius: 8,
                border:
                  `1px solid ${theme.colors.border}`,
                background:
                  theme.colors.surface,
                color:
                  theme.colors.textPrimary,
                padding:
                  "6px 10px",
                cursor:
                  page >=
                  totalPages
                    ? "not-allowed"
                    : "pointer",
                opacity:
                  page >=
                  totalPages
                    ? 0.6
                    : 1,
              }}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* =======================================================
          MANAGED CAMERAS (DATABASE)
      ======================================================== */}

      <ManagedCamerasPanel
        providerFilter={providerFilter}
        providerUnavailable={!isSynchronized}
        onChanged={handleRefresh}
      />

      {/* =======================================================
          LOCATION MODAL
      ======================================================== */}

      {locationModalOpen &&
        locationCamera && (
          <div
            style={{
              position:
                "fixed",
              inset: 0,
              zIndex: 9999,
              background:
                "rgba(0,0,0,0.72)",
              display:
                "flex",
              alignItems:
                "center",
              justifyContent:
                "center",
              padding: 20,
            }}
            onMouseDown={(
              e
            ) => {
              if (
                e.target ===
                e.currentTarget
              ) {
                closeLocationPicker();
              }
            }}
          >
            <div
              style={{
                width:
                  "min(1100px, 95vw)",
                height:
                  "min(760px, 92vh)",
                background:
                 theme.colors.surface,
                border:
                  `1px solid ${theme.colors.border}`,
                borderRadius: 12,
                overflow:
                  "hidden",
                display:
                  "flex",
                flexDirection:
                  "column",
                boxShadow:
                  "0 25px 70px rgba(0,0,0,0.5)",
              }}
            >
              {/* MODAL HEADER */}
              <div
                style={{
                  display:
                    "flex",
                  alignItems:
                    "center",
                  justifyContent:
                    "space-between",
                  padding:
                    "14px 18px",
                  borderBottom:
                    `1px solid ${theme.colors.border}`,
                  background:
                    theme.colors.surface,
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize:
                        16,
                      fontWeight:
                        600,
                      color:
                        theme.colors.textPrimary,
                    }}
                  >
                    Assign Camera
                    Location
                  </div>

                  <div
                    style={{
                      marginTop: 3,
                      fontSize:
                        12,
                      color:
                        theme.colors.textSecondary,
                    }}
                  >
                    {
                      locationCamera.name
                    }{" "}
                    · ID{" "}
                    {
                      locationCamera.provider_camera_id
                    }
                  </div>
                </div>

                <button
                  type="button"
                  onClick={
                    closeLocationPicker
                  }
                  disabled={
                    savingLocation
                  }
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius:
                      8,
                    border:
                      `1px solid ${theme.colors.border}`,
                    background:
                      "transparent",
                    color:
                      theme.colors.textPrimary,
                    cursor:
                      savingLocation
                        ? "not-allowed"
                        : "pointer",
                    display:
                      "flex",
                    alignItems:
                      "center",
                    justifyContent:
                      "center",
                  }}
                >
                  <X
                    size={18}
                  />
                </button>
              </div>

              {/* BODY */}
              <div
                style={{
                  flex: 1,
                  minHeight: 0,
                  display:
                    "grid",
                  gridTemplateColumns:
                    "minmax(0, 1fr) 290px",
                }}
              >
                {/* MAP */}
                <div
                  style={{
                    position:
                      "relative",
                    minHeight: 0,
                  }}
                >
                  <div
                    ref={
                      mapContainerRef
                    }
                    style={{
                      width:
                        "100%",
                      height:
                        "100%",
                      minHeight:
                        400,
                    }}
                  />

                  {/* MAP TOP-RIGHT MY LOCATION */}
                  <button
                    type="button"
                    onClick={
                      handleMyLocation
                    }
                    style={{
                      position:
                        "absolute",
                      top: 14,
                      right: 14,
                      zIndex: 1000,
                      display:
                        "inline-flex",
                      alignItems:
                        "center",
                      gap: 7,
                      border: "none",
                      borderRadius:
                        20,
                      background:
                        "#38bdf8",
                      color:
                        "#ffffff",
                      padding:
                        "10px 16px",
                      fontWeight:
                        600,
                      cursor:
                        "pointer",
                      boxShadow:
                        "0 5px 18px rgba(0,0,0,0.35)",
                    }}
                  >
                    <MapPin
                      size={15}
                    />

                    My Location
                  </button>

                  {/* MAP INSTRUCTION */}
                  <div
                    style={{
                      position:
                        "absolute",
                      bottom: 14,
                      left: 14,
                      zIndex: 1000,
                      background:
                        "rgba(8,15,28,0.9)",
                      border:
                        "1px solid rgba(255,255,255,0.15)",
                      borderRadius:
                        8,
                      padding:
                        "8px 12px",
                      color:
                        "#ffffff",
                      fontSize:
                        12,
                    }}
                  >
                    Click anywhere on
                    the map or drag the
                    marker to set the
                    camera location.
                  </div>
                </div>

                {/* RIGHT PANEL */}
                <div
                  style={{
                    borderLeft:
                      `1px solid ${theme.colors.border}`,
                    padding: 18,
                    display:
                      "flex",
                    flexDirection:
                      "column",
                    gap: 16,
                    background:
                      theme.colors.surface,
                  }}
                >
                  {/* CAMERA */}
                  <div>
                    <div
                      style={{
                        fontSize:
                          12,
                        color:
                          theme.colors.textSecondary,
                        marginBottom:
                          5,
                      }}
                    >
                      Camera
                    </div>

                    <div
                      style={{
                        color:
                          theme.colors.textPrimary,
                        fontWeight:
                          600,
                      }}
                    >
                      {
                        locationCamera.name
                      }
                    </div>
                  </div>

                  {/* SELECTED COORDINATES */}
                  <div
                    style={{
                      border:
                        `1px solid ${theme.colors.border}`,
                      borderRadius:
                        10,
                      padding: 14,
                    }}
                  >
                    <div
                      style={{
                        display:
                          "flex",
                        alignItems:
                          "center",
                        gap: 7,
                        fontWeight:
                          600,
                        color:
                          theme.colors.textPrimary,
                        marginBottom:
                          14,
                      }}
                    >
                      <MapPin
                        size={15}
                      />

                      Selected
                      Coordinates
                    </div>

                    <div
                      style={{
                        display:
                          "grid",
                        gap: 12,
                      }}
                    >
                      <div>
                        <div
                          style={{
                            fontSize:
                              11,
                            color:
                              theme.colors.textSecondary,
                            marginBottom:
                              4,
                          }}
                        >
                          Latitude
                        </div>

                        <div
                          style={{
                            fontSize:
                              14,
                            fontWeight:
                              600,
                            color:
                              theme.colors.textPrimary,
                          }}
                        >
                          {selectedLocation
                            ? selectedLocation.latitude.toFixed(
                                8
                              )
                            : "--"}
                        </div>
                      </div>

                      <div>
                        <div
                          style={{
                            fontSize:
                              11,
                            color:
                              theme.colors.textSecondary,
                            marginBottom:
                              4,
                          }}
                        >
                          Longitude
                        </div>

                        <div
                          style={{
                            fontSize:
                              14,
                            fontWeight:
                              600,
                            color:
                              theme.colors.textPrimary,
                          }}
                        >
                          {selectedLocation
                            ? selectedLocation.longitude.toFixed(
                                8
                              )
                            : "--"}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* STATUS */}
                  {locationError && (
                    <div
                      style={{
                        color:
                          "#ef4444",
                        background:
                          "rgba(239,68,68,0.08)",
                        border:
                          "1px solid rgba(239,68,68,0.25)",
                        borderRadius:
                          8,
                        padding:
                          "9px 10px",
                        fontSize:
                          12,
                      }}
                    >
                      {
                        locationError
                      }
                    </div>
                  )}

                  {locationMessage && (
                    <div
                      style={{
                        color:
                          "#22c55e",
                        background:
                          "rgba(34,197,94,0.08)",
                        border:
                          "1px solid rgba(34,197,94,0.25)",
                        borderRadius:
                          8,
                        padding:
                          "9px 10px",
                        fontSize:
                          12,
                      }}
                    >
                      {
                        locationMessage
                      }
                    </div>
                  )}

                  {/* ACTIONS */}
                  <div
                    style={{
                      display:
                        "grid",
                      gridTemplateColumns:
                        "1fr 1fr",
                      gap: 8,
                    }}
                  >
                    <button
                      type="button"
                      onClick={
                        handleCopyCoordinates
                      }
                      disabled={
                        !selectedLocation
                      }
                      style={{
                        display:
                          "inline-flex",
                        alignItems:
                          "center",
                        justifyContent:
                          "center",
                        gap: 6,
                        borderRadius:
                          8,
                        border:
                          `1px solid ${theme.colors.border}`,
                        background:
                        theme.colors.surface,
                        color:
                          theme.colors.textPrimary,
                        padding:
                          "9px 10px",
                        cursor:
                          selectedLocation
                            ? "pointer"
                            : "not-allowed",
                        opacity:
                          selectedLocation
                            ? 1
                            : 0.5,
                      }}
                    >
                      <Copy
                        size={14}
                      />

                      Copy
                    </button>

                    <button
                      type="button"
                      onClick={
                        handleResetLocation
                      }
                      disabled={
                        !selectedLocation
                      }
                      style={{
                        borderRadius:
                          8,
                        border:
                          `1px solid ${theme.colors.border}`,
                        background:
                          theme.colors.surface,
                        color:
                          theme.colors.textPrimary,
                        padding:
                          "9px 10px",
                        cursor:
                          selectedLocation
                            ? "pointer"
                            : "not-allowed",
                        opacity:
                          selectedLocation
                            ? 1
                            : 0.5,
                      }}
                    >
                      Reset
                    </button>
                  </div>

                  {/* SAVE */}
                  <button
                    type="button"
                    onClick={
                      handleSaveLocation
                    }
                    disabled={
                      savingLocation ||
                      !selectedLocation
                    }
                    style={{
                      marginTop:
                        "auto",
                      border: "none",
                      borderRadius:
                        8,
                      background:
                        selectedLocation
                          ? "#38bdf8"
                          : "#64748b",
                      color:
                        "#ffffff",
                      padding:
                        "11px 14px",
                      fontWeight:
                        600,
                      cursor:
                        savingLocation ||
                        !selectedLocation
                          ? "not-allowed"
                          : "pointer",
                      opacity:
                        savingLocation
                          ? 0.7
                          : 1,
                    }}
                  >
                    {savingLocation
                      ? "Saving..."
                      : "Save Location"}
                  </button>

                  <div
                    style={{
                      fontSize:
                        11,
                      color:
                        theme.colors.textSecondary,
                      lineHeight:
                        1.5,
                    }}
                  >
                    Click on the map
                    to select a
                    location. You can
                    also drag the marker
                    after selecting a
                    point.
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
    </>
  );
}
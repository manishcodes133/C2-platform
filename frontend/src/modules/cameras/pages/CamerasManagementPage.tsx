import { useCallback, useEffect, useMemo, useState } from "react";
import { Camera, CheckCircle2, RefreshCw, Search, XCircle } from "lucide-react";

import { useTheme } from "../../../context/ThemeContext";
import {
  type VMSCamera,
  type VMSCameraCatalogCounts,
  vmsCameraCatalog,
  vmsCameraCatalogCounts,
  vmsDeselectCamera,
  vmsSelectCamera,
  vmsSelectCameraFromCatalog,
  vmsSyncCameras,
} from "../../vms/api";
import { listVMSConfigurations, type VMSConfiguration } from "../../../api/vmsConfig";

type ManagedFilter = "all" | "managed" | "unmanaged";

const PAGE_SIZE_OPTIONS = [25, 50, 100];

export default function CamerasManagementPage() {
  const { theme } = useTheme();

  const [items, setItems] = useState<VMSCamera[]>([]);
  const [counts, setCounts] = useState<VMSCameraCatalogCounts>({ provider_cameras: 0, managed_cameras: 0 });

  const [configs, setConfigs] = useState<VMSConfiguration[]>([]);
  const [configsLoaded, setConfigsLoaded] = useState(false);
  const [isSynchronized, setIsSynchronized] = useState(true);

  const [loading, setLoading] = useState(true);
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [total, setTotal] = useState(0);

  const [search, setSearch] = useState("");
  const [providerFilter, setProviderFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [managedFilter, setManagedFilter] = useState<ManagedFilter>("all");

  const totalPages = useMemo(() => Math.max(1, Math.ceil(total / pageSize)), [total, pageSize]);

  const selectedConfig = useMemo(() => {
    if (!providerFilter) return null;
    return configs.find((c) => c.provider === providerFilter && c.is_enabled);
  }, [configs, providerFilter]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const isSelected = managedFilter === "all" ? undefined : managedFilter === "managed";
      const configId = selectedConfig?.id;
      
      const [catalogRes, countsRes] = await Promise.all([
        vmsCameraCatalog({
          page,
          page_size: pageSize,
          search: search.trim() || undefined,
          provider: providerFilter || undefined,
          config_id: configId,
          status: statusFilter || undefined,
          is_selected: isSelected,
        }),
        vmsCameraCatalogCounts({
          provider: providerFilter || undefined,
          config_id: configId,
        }),
      ]);

      setItems(catalogRes.data.items || []);
      setTotal(catalogRes.data.total || 0);
      setCounts(countsRes.data);
      setIsSynchronized(catalogRes.data.is_synchronized !== false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load camera catalog");
    } finally {
      setLoading(false);
    }
  }, [managedFilter, page, pageSize, providerFilter, search, statusFilter, selectedConfig]);

  useEffect(() => {
    listVMSConfigurations()
      .then((res) => {
        const list = res.configurations || [];
        setConfigs(list);
        
        const defaultCfg = list.find((c) => c.is_default && c.is_enabled);
        if (defaultCfg) {
          setProviderFilter(defaultCfg.provider);
        } else if (list.length > 0) {
          setProviderFilter(list[0].provider);
        }
      })
      .catch((err) => {
        console.error("Failed to load VMS configurations", err);
      })
      .finally(() => {
        setConfigsLoaded(true);
      });
  }, []);

  useEffect(() => {
    if (configsLoaded) {
      fetchData();
    }
  }, [fetchData, configsLoaded]);

  const handleSync = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await vmsSyncCameras(selectedConfig?.id);
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to sync provider cameras");
    } finally {
      setLoading(false);
    }
  }, [fetchData, selectedConfig]);

  const handleRefresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to refresh camera catalog");
    } finally {
      setLoading(false);
    }
  }, [fetchData]);

  const updateSelection = useCallback(async (cameraId: string, shouldSelect: boolean) => {
    const camera = items.find((item) => item.id === cameraId || item.provider_camera_id === cameraId);
    if (!camera) return;

    setUpdatingIds((prev) => new Set(prev).add(cameraId));
    setError(null);

    try {
      if (shouldSelect) {
        const camProvider = camera.provider || providerFilter;
        const cfg = configs.find((c) => c.provider === camProvider && c.is_enabled);
        if (!cfg) {
          throw new Error(`No active VMS configuration found for provider ${camProvider}`);
        }
        await vmsSelectCameraFromCatalog(cfg.id, camera.provider_camera_id || camera.id, camera);
      } else {
        await vmsDeselectCamera(cameraId);
      }
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update camera selection");
    } finally {
      setUpdatingIds((prev) => {
        const next = new Set(prev);
        next.delete(cameraId);
        return next;
      });
    }
  }, [fetchData, items, configs, providerFilter]);

  const handleSelectAllVisible = useCallback(async () => {
    const candidates = items.filter((cam) => !cam.is_selected);
    if (!candidates.length) return;

    try {
      setError(null);
      const ids = candidates.map((c) => c.id);
      setUpdatingIds(new Set(ids));
      
      await Promise.all(
        candidates.map(async (camera) => {
          const camProvider = camera.provider || providerFilter;
          const cfg = configs.find((c) => c.provider === camProvider && c.is_enabled);
          if (!cfg) {
            throw new Error(`No active VMS configuration found for provider ${camProvider}`);
          }
          await vmsSelectCameraFromCatalog(cfg.id, camera.provider_camera_id || camera.id, camera);
        })
      );
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to select visible cameras");
    } finally {
      setUpdatingIds(new Set());
    }
  }, [fetchData, items, configs, providerFilter]);

  const handleDeselectAllVisible = useCallback(async () => {
    const candidates = items.filter((cam) => cam.is_selected);
    if (!candidates.length) return;

    try {
      setError(null);
      const ids = candidates.map((c) => c.id);
      setUpdatingIds(new Set(ids));
      await Promise.all(ids.map((id) => vmsDeselectCamera(id)));
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to deselect visible cameras");
    } finally {
      setUpdatingIds(new Set());
    }
  }, [fetchData, items]);

  return (
    <>
      <div style={{ fontSize: 18, fontWeight: 600 }}>Camera Management</div>
      <div style={{ color: theme.colors.textSecondary, marginTop: 4, marginBottom: 10 }}>
        Select the provider cameras that should be managed by C2.
      </div>
      <div
        style={{
          display: "grid",
          gap: 14,
          background: theme.colors.card,
          border: `1px solid ${theme.colors.border}`,
          borderRadius: 10,
          padding: 14,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ fontWeight: 600, color: theme.colors.textPrimary }}>Provider Cameras: {counts.provider_cameras}</div>
          <div style={{ fontWeight: 600, color: theme.colors.textPrimary }}>Managed Cameras: {counts.managed_cameras}</div>
          <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
            <button
              onClick={handleSync}
              disabled={loading}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                borderRadius: 8,
                border: `1px solid ${theme.colors.border}`,
                background: theme.colors.surface,
                color: theme.colors.textPrimary,
                padding: "8px 12px",
                cursor: loading ? "not-allowed" : "pointer",
                opacity: loading ? 0.7 : 1,
                fontWeight: 500,
              }}
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
              Sync Cameras
            </button>
            <button
              onClick={handleRefresh}
              disabled={loading}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                borderRadius: 8,
                border: `1px solid ${theme.colors.border}`,
                background: theme.colors.surface,
                color: theme.colors.textPrimary,
                padding: "8px 12px",
                cursor: loading ? "not-allowed" : "pointer",
                opacity: loading ? 0.7 : 1,
              }}
            >
              <RefreshCw size={14} />
              Refresh
            </button>
          </div>
        </div>

        <div style={{ display: "grid", gap: 10, gridTemplateColumns: "1.2fr repeat(4, minmax(120px, 1fr))" }}>
          <label style={{ display: "grid", gap: 6 }}>
            <span style={{ fontSize: 12, color: theme.colors.textSecondary }}>Search Camera / ID</span>
            <div style={{ display: "flex", alignItems: "center", gap: 6, border: `1px solid ${theme.colors.border}`, borderRadius: 8, padding: "0 8px" }}>
              <Search size={14} color={theme.colors.textSecondary} />
              <input
                value={search}
                onChange={(e) => {
                  setPage(1);
                  setSearch(e.target.value);
                }}
                placeholder="Name or external ID"
                style={{
                  width: "100%",
                  border: "none",
                  outline: "none",
                  background: "transparent",
                  color: theme.colors.textPrimary,
                  padding: "8px 0",
                }}
              />
            </div>
          </label>

          <label style={{ display: "grid", gap: 6 }}>
            <span style={{ fontSize: 12, color: theme.colors.textSecondary }}>Provider</span>
            <select
              value={providerFilter}
              onChange={(e) => {
                setPage(1);
                setProviderFilter(e.target.value);
              }}
              style={{ border: `1px solid ${theme.colors.border}`, borderRadius: 8, padding: "8px 10px", background: theme.colors.surface, color: theme.colors.textPrimary }}
            >
              <option value="">All</option>
              {configs.map((cfg) => (
                <option key={cfg.id} value={cfg.provider}>
                  {cfg.provider}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: "grid", gap: 6 }}>
            <span style={{ fontSize: 12, color: theme.colors.textSecondary }}>Status</span>
            <select
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(e.target.value);
              }}
              style={{ border: `1px solid ${theme.colors.border}`, borderRadius: 8, padding: "8px 10px", background: theme.colors.surface, color: theme.colors.textPrimary }}
            >
              <option value="">All</option>
              <option value="online">online</option>
              <option value="offline">offline</option>
              <option value="error">error</option>
              <option value="unknown">unknown</option>
              <option value="inactive">inactive</option>
            </select>
          </label>

          <label style={{ display: "grid", gap: 6 }}>
            <span style={{ fontSize: 12, color: theme.colors.textSecondary }}>Managed</span>
            <select
              value={managedFilter}
              onChange={(e) => {
                setPage(1);
                setManagedFilter(e.target.value as ManagedFilter);
              }}
              style={{ border: `1px solid ${theme.colors.border}`, borderRadius: 8, padding: "8px 10px", background: theme.colors.surface, color: theme.colors.textPrimary }}
            >
              <option value="all">All</option>
              <option value="managed">Managed</option>
              <option value="unmanaged">Unmanaged</option>
            </select>
          </label>

          <label style={{ display: "grid", gap: 6 }}>
            <span style={{ fontSize: 12, color: theme.colors.textSecondary }}>Page Size</span>
            <select
              value={String(pageSize)}
              onChange={(e) => {
                setPage(1);
                setPageSize(Number(e.target.value));
              }}
              style={{ border: `1px solid ${theme.colors.border}`, borderRadius: 8, padding: "8px 10px", background: theme.colors.surface, color: theme.colors.textPrimary }}
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={String(size)}>{size}</option>
              ))}
            </select>
          </label>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button
            onClick={handleSelectAllVisible}
            disabled={loading}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              borderRadius: 8,
              border: `1px solid ${theme.colors.border}`,
              background: theme.colors.surface,
              color: theme.colors.textPrimary,
              padding: "8px 10px",
              cursor: loading ? "not-allowed" : "pointer",
              opacity: loading ? 0.7 : 1,
            }}
          >
            <CheckCircle2 size={14} />
            Select All Visible
          </button>
          <button
            onClick={handleDeselectAllVisible}
            disabled={loading}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              borderRadius: 8,
              border: `1px solid ${theme.colors.border}`,
              background: theme.colors.surface,
              color: theme.colors.textPrimary,
              padding: "8px 10px",
              cursor: loading ? "not-allowed" : "pointer",
              opacity: loading ? 0.7 : 1,
            }}
          >
            <XCircle size={14} />
            Deselect All Visible
          </button>
        </div>

        {error ? (
          <div style={{ color: "#ef4444", fontSize: 13 }}>{error}</div>
        ) : null}

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 860 }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: `1px solid ${theme.colors.border}` }}>
                <th style={{ padding: "10px 8px" }}>Camera</th>
                <th style={{ padding: "10px 8px" }}>External ID</th>
                <th style={{ padding: "10px 8px" }}>Provider</th>
                <th style={{ padding: "10px 8px" }}>Status</th>
                <th style={{ padding: "10px 8px" }}>Managed</th>
                <th style={{ padding: "10px 8px" }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} style={{ padding: "18px 8px", color: theme.colors.textSecondary }}>Loading cameras...</td>
                </tr>
              ) : !isSynchronized ? (
                <tr>
                  <td colSpan={6} style={{ padding: "18px 8px", color: theme.colors.textSecondary, textAlign: "center" }}>
                    Provider catalog is unavailable. Click Sync Cameras to refresh the catalog.
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: "18px 8px", color: theme.colors.textSecondary }}>No cameras found.</td>
                </tr>
              ) : (
                items.map((camera) => {
                  const selected = Boolean(camera.is_selected);
                  const busy = updatingIds.has(camera.id);
                  return (
                    <tr key={camera.id} style={{ borderBottom: `1px solid ${theme.colors.border}` }}>
                      <td style={{ padding: "10px 8px" }}>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                          <Camera size={14} color={theme.colors.textSecondary} />
                          <span>{camera.name}</span>
                        </div>
                      </td>
                      <td style={{ padding: "10px 8px", color: theme.colors.textSecondary }}>{camera.provider_camera_id || "-"}</td>
                      <td style={{ padding: "10px 8px", color: theme.colors.textSecondary }}>{camera.provider || "-"}</td>
                      <td style={{ padding: "10px 8px" }}>{camera.status}</td>
                      <td style={{ padding: "10px 8px", color: selected ? "#16a34a" : theme.colors.textSecondary }}>
                        {selected ? "Yes" : "No"}
                      </td>
                      <td style={{ padding: "10px 8px" }}>
                        <button
                          disabled={busy}
                          onClick={() => updateSelection(camera.id, !selected)}
                          style={{
                            borderRadius: 8,
                            border: `1px solid ${theme.colors.border}`,
                            background: selected ? "rgba(239,68,68,0.1)" : "rgba(34,197,94,0.1)",
                            color: selected ? "#dc2626" : "#16a34a",
                            padding: "6px 10px",
                            cursor: busy ? "not-allowed" : "pointer",
                            opacity: busy ? 0.7 : 1,
                          }}
                        >
                          {selected ? "Deselect" : "Select"}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, justifyContent: "space-between", flexWrap: "wrap" }}>
          <div style={{ color: theme.colors.textSecondary, fontSize: 13 }}>
            Showing {items.length} of {total} cameras
          </div>
          <div style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              style={{
                borderRadius: 8,
                border: `1px solid ${theme.colors.border}`,
                background: theme.colors.surface,
                color: theme.colors.textPrimary,
                padding: "6px 10px",
                cursor: page <= 1 ? "not-allowed" : "pointer",
                opacity: page <= 1 ? 0.6 : 1,
              }}
            >
              Previous
            </button>
            <span style={{ fontSize: 13, color: theme.colors.textSecondary }}>
              Page {page} / {totalPages}
            </span>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              style={{
                borderRadius: 8,
                border: `1px solid ${theme.colors.border}`,
                background: theme.colors.surface,
                color: theme.colors.textPrimary,
                padding: "6px 10px",
                cursor: page >= totalPages ? "not-allowed" : "pointer",
                opacity: page >= totalPages ? 0.6 : 1,
              }}
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

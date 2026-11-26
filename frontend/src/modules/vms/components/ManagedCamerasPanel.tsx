/**
 * ManagedCamerasPanel
 * ===================
 * Lists cameras persisted in the C2 database (independent of the provider
 * catalog, so it works while the provider is offline) with Deselect and
 * permanent Delete actions.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, RefreshCw, Search, Trash2, X } from "lucide-react";

import { useTheme } from "../../../context/ThemeContext";
import {
  type VMSCameraDeleteImpact,
  type VMSManagedCamera,
  vmsDeselectCamera,
  vmsGetCameraDeleteImpact,
  vmsHardDeleteCamera,
  vmsListManagedCameras,
} from "../api";

type ManagedCamerasPanelProps = {
  /** Provider currently selected in the page's Provider dropdown ("" = all). */
  providerFilter: string;
  /** True when the provider catalog reports the provider as unavailable. */
  providerUnavailable: boolean;
  /** Page-level refresh (catalog + header counts). */
  onChanged: () => void | Promise<void>;
};

const getErrorMessage = (err: unknown, fallback: string): string => {
  const detail = (err as any)?.response?.data?.detail;
  if (typeof detail === "string" && detail) return detail;
  return err instanceof Error ? err.message : fallback;
};

const formatDate = (value?: string | null): string => {
  if (!value) return "-";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "-" : d.toLocaleString();
};

export default function ManagedCamerasPanel({
  providerFilter,
  providerUnavailable,
  onChanged,
}: ManagedCamerasPanelProps) {
  const { theme } = useTheme();

  const [cameras, setCameras] = useState<VMSManagedCamera[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [includeDeselected, setIncludeDeselected] = useState(false);
  const [search, setSearch] = useState("");
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<VMSManagedCamera | null>(null);
  const [impact, setImpact] = useState<VMSCameraDeleteImpact | null>(null);
  const [impactLoading, setImpactLoading] = useState(false);
  const [impactError, setImpactError] = useState<string | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const impactRequestRef = useRef<string | null>(null);

  // Only the latest request may update state: the provider filter changes right after mount
  // (configs load), and an older unfiltered response must not overwrite the filtered one.
  const loadSeqRef = useRef(0);

  const load = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await vmsListManagedCameras(providerFilter || undefined, includeDeselected);
      if (seq === loadSeqRef.current) setCameras(res.data || []);
    } catch (err) {
      if (seq === loadSeqRef.current) setError(getErrorMessage(err, "Failed to load managed cameras"));
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, [providerFilter, includeDeselected]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return cameras;
    return cameras.filter(
      (c) =>
        (c.name || "").toLowerCase().includes(q) ||
        (c.external_id || "").toLowerCase().includes(q) ||
        (c.location || "").toLowerCase().includes(q)
    );
  }, [cameras, search]);

  const setBusy = (id: string, busy: boolean) =>
    setBusyIds((prev) => {
      const next = new Set(prev);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });

  const handleDeselect = async (camera: VMSManagedCamera) => {
    setBusy(camera.id, true);
    setError(null);
    try {
      await vmsDeselectCamera(camera.id);
      await Promise.all([load(), onChanged()]);
    } catch (err) {
      setError(getErrorMessage(err, "Failed to deselect camera"));
    } finally {
      setBusy(camera.id, false);
    }
  };

  const openDelete = (camera: VMSManagedCamera) => {
    setDeleteTarget(camera);
    setImpact(null);
    setImpactError(null);
    setConfirmText("");
    setDeleteError(null);
    setImpactLoading(true);
    impactRequestRef.current = camera.id;

    vmsGetCameraDeleteImpact(camera.id)
      .then((res) => {
        if (impactRequestRef.current === camera.id) setImpact(res.data);
      })
      .catch((err) => {
        if (impactRequestRef.current === camera.id) {
          setImpactError(getErrorMessage(err, "Failed to load delete impact"));
        }
      })
      .finally(() => {
        if (impactRequestRef.current === camera.id) setImpactLoading(false);
      });
  };

  const closeDelete = () => {
    if (deleting) return;
    impactRequestRef.current = null;
    setDeleteTarget(null);
  };

  const confirmMatches = !!deleteTarget && confirmText === deleteTarget.name;
  const canDelete = confirmMatches && !!impact && !impactLoading && !deleting;

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !canDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await vmsHardDeleteCamera(deleteTarget.id);
      impactRequestRef.current = null;
      setDeleteTarget(null);
      await Promise.all([load(), onChanged()]);
    } catch (err) {
      setDeleteError(getErrorMessage(err, "Failed to delete camera"));
    } finally {
      setDeleting(false);
    }
  };

  const cellStyle = { padding: "10px 8px" } as const;
  const badgeStyle = (ok: boolean) => ({
    display: "inline-block",
    borderRadius: 999,
    padding: "2px 8px",
    fontSize: 11,
    fontWeight: 600,
    border: `1px solid ${ok ? "rgba(34,197,94,0.35)" : "rgba(239,68,68,0.35)"}`,
    background: ok ? "rgba(34,197,94,0.08)" : "rgba(239,68,68,0.1)",
    color: ok ? "#16a34a" : "#dc2626",
  });
  const buttonStyle = (disabled: boolean, danger = false) => ({
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    borderRadius: 8,
    border: `1px solid ${theme.colors.border}`,
    background: danger ? "rgba(239,68,68,0.1)" : theme.colors.surface,
    color: danger ? "#dc2626" : theme.colors.textPrimary,
    padding: "6px 10px",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.6 : 1,
  });

  const impactRows: { label: string; value: number }[] = impact
    ? [
        { label: "Camera events", value: impact.events },
        { label: "Asset alerts (incl. SOP records)", value: impact.alerts },
        { label: "Snapshots", value: impact.snapshots },
        { label: "Exports", value: impact.exports },
        { label: "Incident links", value: impact.incidents },
      ]
    : [];

  return (
    <>
      <div
        style={{
          display: "grid",
          gap: 14,
          marginTop: 14,
          background: theme.colors.surface,
          border: `1px solid ${theme.colors.border}`,
          borderRadius: 10,
          padding: 14,
        }}
      >
        {/* HEADER */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ fontWeight: 600, color: theme.colors.textPrimary }}>
            Managed Cameras (Database): {cameras.length}
          </div>

          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                border: `1px solid ${theme.colors.border}`,
                borderRadius: 8,
                padding: "0 8px",
              }}
            >
              <Search size={14} color={theme.colors.textSecondary} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, ID, location"
                style={{
                  border: "none",
                  outline: "none",
                  background: "transparent",
                  color: theme.colors.textPrimary,
                  padding: "8px 0",
                  minWidth: 200,
                }}
              />
            </div>

            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                fontSize: 13,
                color: theme.colors.textSecondary,
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={includeDeselected}
                onChange={(e) => setIncludeDeselected(e.target.checked)}
              />
              Include deselected
            </label>

            <button type="button" onClick={load} disabled={loading} style={buttonStyle(loading)}>
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
              Refresh
            </button>
          </div>
        </div>

        {error ? <div style={{ color: "#ef4444", fontSize: 13 }}>{error}</div> : null}

        {/* TABLE */}
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1050 }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: `1px solid ${theme.colors.border}` }}>
                <th style={cellStyle}>Camera</th>
                <th style={cellStyle}>External ID</th>
                <th style={cellStyle}>Provider status</th>
                <th style={cellStyle}>Location</th>
                <th style={cellStyle}>Selected</th>
                <th style={cellStyle}>Alerts</th>
                <th style={cellStyle}>Added</th>
                <th style={cellStyle}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ padding: "18px 8px", color: theme.colors.textSecondary }}>
                    Loading managed cameras...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ padding: "18px 8px", color: theme.colors.textSecondary }}>
                    No managed cameras found.
                  </td>
                </tr>
              ) : (
                filtered.map((camera) => {
                  const busy = busyIds.has(camera.id);
                  return (
                    <tr key={camera.id} style={{ borderBottom: `1px solid ${theme.colors.border}` }}>
                      <td style={cellStyle}>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                          <Camera size={14} color={theme.colors.textSecondary} />
                          <span>{camera.name}</span>
                        </div>
                      </td>
                      <td style={{ ...cellStyle, color: theme.colors.textSecondary }}>
                        {camera.external_id || "-"}
                      </td>
                      <td style={cellStyle}>
                        <span style={badgeStyle(!providerUnavailable)}>
                          {providerUnavailable ? "Unavailable" : "Available"}
                        </span>
                      </td>
                      <td style={{ ...cellStyle, color: theme.colors.textSecondary }}>
                        {camera.location || "-"}
                      </td>
                      <td
                        style={{
                          ...cellStyle,
                          color: camera.is_selected ? "#16a34a" : theme.colors.textSecondary,
                        }}
                      >
                        {camera.is_selected ? "Yes" : "No"}
                      </td>
                      <td style={cellStyle}>{camera.event_count}</td>
                      <td style={{ ...cellStyle, color: theme.colors.textSecondary, fontSize: 12 }}>
                        {formatDate(camera.created_at)}
                      </td>
                      <td style={cellStyle}>
                        <div style={{ display: "inline-flex", gap: 6 }}>
                          <button
                            type="button"
                            disabled={busy || !camera.is_selected}
                            onClick={() => handleDeselect(camera)}
                            style={buttonStyle(busy || !camera.is_selected)}
                          >
                            Deselect
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => openDelete(camera)}
                            style={buttonStyle(busy, true)}
                          >
                            <Trash2 size={13} />
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {!loading && search.trim() ? (
          <div style={{ color: theme.colors.textSecondary, fontSize: 13 }}>
            Showing {filtered.length} of {cameras.length} cameras
          </div>
        ) : null}
      </div>

      {/* DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "rgba(0,0,0,0.72)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeDelete();
          }}
        >
          <div
            style={{
              width: "min(520px, 95vw)",
              background: theme.colors.surface,
              border: `1px solid ${theme.colors.border}`,
              borderRadius: 12,
              overflow: "hidden",
              boxShadow: "0 25px 70px rgba(0,0,0,0.5)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "14px 18px",
                borderBottom: `1px solid ${theme.colors.border}`,
              }}
            >
              <div>
                <div style={{ fontSize: 16, fontWeight: 600, color: theme.colors.textPrimary }}>
                  Delete camera permanently
                </div>
                <div style={{ marginTop: 3, fontSize: 12, color: theme.colors.textSecondary }}>
                  {deleteTarget.name} · ID {deleteTarget.external_id}
                </div>
              </div>
              <button
                type="button"
                onClick={closeDelete}
                disabled={deleting}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 8,
                  border: `1px solid ${theme.colors.border}`,
                  background: "transparent",
                  color: theme.colors.textPrimary,
                  cursor: deleting ? "not-allowed" : "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: 18, display: "grid", gap: 14 }}>
              <div style={{ fontSize: 13, color: "#dc2626" }}>
                This removes the camera, its asset record and all related data from the database.
                This cannot be undone. The camera can be re-selected from the catalog after the next sync.
              </div>

              {impactLoading ? (
                <div style={{ fontSize: 13, color: theme.colors.textSecondary }}>Loading impact...</div>
              ) : impactError ? (
                <div style={{ fontSize: 13, color: "#ef4444" }}>{impactError}</div>
              ) : impact ? (
                <div
                  style={{
                    display: "grid",
                    gap: 6,
                    border: `1px solid ${theme.colors.border}`,
                    borderRadius: 8,
                    padding: 12,
                  }}
                >
                  {impactRows.map((r) => (
                    <div
                      key={r.label}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: 13,
                        color: theme.colors.textPrimary,
                      }}
                    >
                      <span>{r.label}</span>
                      <span style={{ fontWeight: 600 }}>{r.value}</span>
                    </div>
                  ))}
                </div>
              ) : null}

              <label style={{ display: "grid", gap: 6 }}>
                <span style={{ fontSize: 12, color: theme.colors.textSecondary }}>
                  Type <strong style={{ color: theme.colors.textPrimary }}>{deleteTarget.name}</strong> to confirm
                </span>
                <input
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  disabled={deleting}
                  autoFocus
                  style={{
                    border: `1px solid ${theme.colors.border}`,
                    borderRadius: 8,
                    padding: "8px 10px",
                    background: theme.colors.surface,
                    color: theme.colors.textPrimary,
                    outline: "none",
                  }}
                />
              </label>

              {deleteError ? <div style={{ fontSize: 13, color: "#ef4444" }}>{deleteError}</div> : null}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" onClick={closeDelete} disabled={deleting} style={buttonStyle(deleting)}>
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  disabled={!canDelete}
                  style={buttonStyle(!canDelete, true)}
                >
                  <Trash2 size={13} />
                  {deleting ? "Deleting..." : "Delete permanently"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

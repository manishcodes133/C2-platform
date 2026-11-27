/**
 * CameraDeleteModal
 * =================
 * Permanent camera delete confirmation: loads the delete impact, requires the
 * exact camera name to be typed, then calls DELETE /api/vms/cameras/{id}.
 */

import { useEffect, useRef, useState } from "react";
import { Trash2, X } from "lucide-react";

import { useTheme } from "../../../context/ThemeContext";
import {
  type VMSCameraDeleteImpact,
  vmsGetCameraDeleteImpact,
  vmsHardDeleteCamera,
} from "../api";

export type CameraDeleteTarget = {
  /** Database (VMSCamera) UUID. */
  id: string;
  name: string;
  externalId: string;
};

type CameraDeleteModalProps = {
  camera: CameraDeleteTarget | null;
  onClose: () => void;
  /** Called after a successful delete (modal is already closing). */
  onDeleted: () => void | Promise<void>;
};

const getErrorMessage = (err: unknown, fallback: string): string => {
  const detail = (err as any)?.response?.data?.detail;
  if (typeof detail === "string" && detail) return detail;
  return err instanceof Error ? err.message : fallback;
};

export default function CameraDeleteModal({ camera, onClose, onDeleted }: CameraDeleteModalProps) {
  const { theme } = useTheme();

  const [impact, setImpact] = useState<VMSCameraDeleteImpact | null>(null);
  const [impactLoading, setImpactLoading] = useState(false);
  const [impactError, setImpactError] = useState<string | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const requestRef = useRef<string | null>(null);

  useEffect(() => {
    setImpact(null);
    setImpactError(null);
    setConfirmText("");
    setDeleteError(null);
    requestRef.current = camera?.id ?? null;
    if (!camera) return;

    const id = camera.id;
    setImpactLoading(true);
    vmsGetCameraDeleteImpact(id)
      .then((res) => {
        if (requestRef.current === id) setImpact(res.data);
      })
      .catch((err) => {
        if (requestRef.current === id) setImpactError(getErrorMessage(err, "Failed to load delete impact"));
      })
      .finally(() => {
        if (requestRef.current === id) setImpactLoading(false);
      });
  }, [camera]);

  if (!camera) return null;

  const close = () => {
    if (deleting) return;
    requestRef.current = null;
    onClose();
  };

  const canDelete = confirmText === camera.name && !!impact && !impactLoading && !deleting;

  const handleConfirm = async () => {
    if (!canDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await vmsHardDeleteCamera(camera.id);
      requestRef.current = null;
      onClose();
      await onDeleted();
    } catch (err) {
      setDeleteError(getErrorMessage(err, "Failed to delete camera"));
    } finally {
      setDeleting(false);
    }
  };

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
        if (e.target === e.currentTarget) close();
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
              {camera.name} · ID {camera.externalId}
            </div>
          </div>
          <button
            type="button"
            onClick={close}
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
              Type <strong style={{ color: theme.colors.textPrimary }}>{camera.name}</strong> to confirm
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
            <button type="button" onClick={close} disabled={deleting} style={buttonStyle(deleting)}>
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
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
  );
}

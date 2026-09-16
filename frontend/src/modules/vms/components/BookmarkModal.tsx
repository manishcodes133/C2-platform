/**
 * BookmarkModal — Milestone XProtect Bookmark Create & Edit Dialog
 * ================================================================
 * Reusable modal dialog for creating and editing bookmarks across:
 * - Live View (quick bookmark from camera tile hover toolbar)
 * - Playback (bookmark from playhead timestamp)
 * - Bookmarks Page (new bookmark or edit existing bookmark)
 *
 * Enforces Milestone validation:
 * - Header must not be empty
 * - time_begin <= time_triggered <= time_end
 * - Milestone XProtect as single source of truth (via C2 backend)
 */

import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Bookmark,
  X,
  Clock,
  Camera,
  AlertCircle,
  Loader2,
  Check,
  Calendar,
  Sparkles,
} from "lucide-react";
import toast from "react-hot-toast";
import { useTheme } from "../../../context/ThemeContext";
import {
  vmsCreateBookmark,
  vmsUpdateBookmark,
  type VMSCamera,
  type VMSBookmark,
  type VMSBookmarkCreateRequest,
} from "../api";
import { useVmsStore } from "../store/vmsStore";

const CYAN = "#00E5FF";
const CYAN_DIM = "rgba(0, 229, 255, 0.12)";
const CYAN_BORDER = "rgba(0, 229, 255, 0.35)";
const RED = "#FF3B3B";

export interface BookmarkModalInitialData {
  id?: string;
  camera_id?: string;
  header?: string;
  description?: string;
  time_begin?: string | Date;
  time_triggered?: string | Date;
  time_end?: string | Date;
}

interface BookmarkModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (bookmark: VMSBookmark) => void;
  cameras: VMSCamera[];
  initialData?: BookmarkModalInitialData;
  mode?: "create" | "edit";
}

function toLocalInput(dt: Date | string | number): string {
  const d = new Date(dt);
  if (isNaN(d.getTime())) return "";
  const adjusted = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return adjusted.toISOString().slice(0, 19);
}

export default function BookmarkModal({
  isOpen,
  onClose,
  onSuccess,
  cameras,
  initialData,
  mode = "create",
}: BookmarkModalProps) {
  const { theme } = useTheme();

  const isEdit = mode === "edit" || Boolean(initialData?.id);

  // Filter for Milestone cameras only (safeguard i2V)
  const milestoneCameras = useMemo(() => {
    return cameras.filter((c) => (c.provider || "milestone").toLowerCase() !== "i2v");
  }, [cameras]);

  // Form State
  const [formCameraId, setFormCameraId] = useState<string>("");
  const [formHeader, setFormHeader] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formStart, setFormStart] = useState("");
  const [formTriggered, setFormTriggered] = useState("");
  const [formEnd, setFormEnd] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const prevIsOpenRef = useRef(false);
  const prevInitialIdRef = useRef<string | undefined>(undefined);

  // Populate form only when modal opens or when editing a different bookmark
  useEffect(() => {
    if (!isOpen) {
      prevIsOpenRef.current = false;
      prevInitialIdRef.current = undefined;
      setError(null);
      setSubmitting(false);
      return;
    }

    const isFirstOpen = !prevIsOpenRef.current;
    const isDifferentBookmark =
      Boolean(initialData?.id) && initialData?.id !== prevInitialIdRef.current;

    if (isFirstOpen || isDifferentBookmark) {
      prevIsOpenRef.current = true;
      prevInitialIdRef.current = initialData?.id;

      const defaultCamId =
        initialData?.camera_id ||
        (milestoneCameras.length > 0 ? milestoneCameras[0].id : "");
      setFormCameraId(defaultCamId);
      setFormHeader(initialData?.header || "");
      setFormDescription(initialData?.description || "");

      const trig = initialData?.time_triggered
        ? new Date(initialData.time_triggered)
        : new Date();
      const trigMs = isNaN(trig.getTime()) ? Date.now() : trig.getTime();

      const start = initialData?.time_begin
        ? new Date(initialData.time_begin)
        : new Date(trigMs - 15000);
      const end = initialData?.time_end
        ? new Date(initialData.time_end)
        : new Date(trigMs + 15000);

      setFormTriggered(toLocalInput(trig));
      setFormStart(toLocalInput(start));
      setFormEnd(toLocalInput(end));
      setError(null);
    }
  }, [isOpen, initialData?.id]);

  // If camera was empty when opening and milestoneCameras load later, set fallback camera without touching title/desc
  useEffect(() => {
    if (isOpen && !formCameraId && milestoneCameras.length > 0 && !initialData?.camera_id) {
      setFormCameraId(milestoneCameras[0].id);
    }
  }, [isOpen, formCameraId, milestoneCameras, initialData?.camera_id]);

  if (!isOpen) return null;

  // Quick helper to sync ±15s from current trigger input
  const handleSyncBounds = () => {
    if (!formTriggered) return;
    const t = new Date(formTriggered).getTime();
    if (isNaN(t)) return;
    setFormStart(toLocalInput(new Date(t - 15000)));
    setFormEnd(toLocalInput(new Date(t + 15000)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!formCameraId) {
      setError("Please select a camera");
      return;
    }

    const cleanHeader = formHeader.trim();
    if (!cleanHeader) {
      setError("Bookmark title is required and cannot be empty");
      return;
    }

    const tStart = new Date(formStart).getTime();
    const tTrig = new Date(formTriggered).getTime();
    const tEnd = new Date(formEnd).getTime();

    if (isNaN(tStart) || isNaN(tTrig) || isNaN(tEnd)) {
      setError("Please specify valid timestamps for start, event, and end times");
      return;
    }

    if (tStart > tTrig) {
      setError("Start time must be before or equal to event time");
      return;
    }

    if (tTrig > tEnd) {
      setError("Event time must be before or equal to end time");
      return;
    }

    const payload: VMSBookmarkCreateRequest = {
      camera_id: formCameraId,
      header: cleanHeader,
      description: formDescription.trim(),
      time_begin: new Date(formStart).toISOString(),
      time_triggered: new Date(formTriggered).toISOString(),
      time_end: new Date(formEnd).toISOString(),
    };

    setSubmitting(true);
    try {
      let savedBookmark: VMSBookmark;
      if (isEdit && initialData?.id) {
        const res = await vmsUpdateBookmark(initialData.id, payload);
        savedBookmark = res.data;
        toast.success("Bookmark updated on Milestone XProtect");
      } else {
        const res = await vmsCreateBookmark(payload);
        savedBookmark = res.data;
        toast.success("Bookmark saved to Milestone XProtect");
      }
      useVmsStore.getState().triggerBookmarkRefresh();
      onSuccess?.(savedBookmark);
      onClose();
    } catch (err: any) {
      console.error("[BookmarkModal] Save error:", err);
      const detail =
        err?.response?.data?.detail ||
        err?.message ||
        "Failed to save bookmark to Milestone XProtect";
      setError(typeof detail === "string" ? detail : JSON.stringify(detail));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(3, 7, 18, 0.85)",
        backdropFilter: "blur(6px)",
        padding: 16,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 520,
          background: theme.colors.surface || "#0a1520",
          border: `1px solid ${CYAN_BORDER}`,
          borderRadius: 12,
          boxShadow: "0 24px 64px rgba(0,0,0,0.85), 0 0 32px rgba(0,229,255,0.15)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          animation: "fadeIn 0.15s ease-out",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "16px 20px",
            borderBottom: `1px solid ${theme.colors.border}`,
            background: theme.colors.surfaceAlt || "#0e1e2e",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: CYAN_DIM,
                border: `1px solid ${CYAN_BORDER}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: CYAN,
              }}
            >
              <Bookmark size={17} />
            </div>
            <div>
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 800,
                  letterSpacing: "0.05em",
                  color: "#fff",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                {isEdit ? "Edit Bookmark" : "Create Bookmark"}
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    padding: "2px 6px",
                    borderRadius: 4,
                    background: CYAN_DIM,
                    color: CYAN,
                    border: `1px solid ${CYAN_BORDER}`,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                  }}
                >
                  Milestone
                </span>
              </div>
              <div style={{ fontSize: 11, color: theme.colors.textMuted, marginTop: 2 }}>
                {isEdit
                  ? "Update bookmark entry in Milestone XProtect"
                  : "Mark and preserve an event interval directly in Milestone XProtect"}
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={submitting}
            style={{
              background: "transparent",
              border: "none",
              color: theme.colors.textMuted,
              cursor: submitting ? "not-allowed" : "pointer",
              padding: 4,
              borderRadius: 6,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transition: "color 0.15s",
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: 14 }}>
          {error && (
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
                padding: "10px 12px",
                borderRadius: 6,
                background: "rgba(255, 59, 59, 0.12)",
                border: `1px solid ${RED}50`,
                color: "#ff8b8b",
                fontSize: 12,
                lineHeight: 1.4,
              }}
            >
              <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{error}</span>
            </div>
          )}

          {/* Camera Selection */}
          <div>
            <label
              style={{
                display: "block",
                fontSize: 11,
                fontWeight: 700,
                color: theme.colors.textMuted,
                marginBottom: 6,
                textTransform: "uppercase",
                letterSpacing: "0.06em",
              }}
            >
              Camera
            </label>
            <div style={{ position: "relative" }}>
              <select
                id="bookmark-modal-camera-select"
                value={formCameraId}
                disabled={isEdit && Boolean(initialData?.camera_id)}
                onChange={(e) => setFormCameraId(e.target.value)}
                style={{
                  width: "100%",
                  height: 38,
                  padding: "0 12px 0 34px",
                  borderRadius: 6,
                  background: theme.colors.surfaceAlt || "#07111c",
                  border: `1px solid ${theme.colors.border}`,
                  color: "#fff",
                  fontSize: 12,
                  outline: "none",
                  boxSizing: "border-box",
                  cursor: isEdit ? "not-allowed" : "pointer",
                }}
              >
                {milestoneCameras.length === 0 && (
                  <option value="">No Milestone cameras available</option>
                )}
                {milestoneCameras.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.group ? `(${c.group})` : ""}
                  </option>
                ))}
              </select>
              <Camera
                size={14}
                color={CYAN}
                style={{ position: "absolute", left: 11, top: 12, pointerEvents: "none" }}
              />
            </div>
          </div>

          {/* Title / Header */}
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
              <label
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: theme.colors.textMuted,
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                }}
              >
                Title <span style={{ color: CYAN }}>*</span>
              </label>
              <span style={{ fontSize: 10, color: theme.colors.textMuted }}>Required</span>
            </div>
            <input
              id="bookmark-modal-title-input"
              type="text"
              autoFocus
              placeholder="e.g., Perimeter Alert, Gate 4 Vehicle Check..."
              value={formHeader}
              onChange={(e) => setFormHeader(e.target.value)}
              style={{
                width: "100%",
                height: 38,
                padding: "0 12px",
                borderRadius: 6,
                background: theme.colors.surfaceAlt || "#07111c",
                border: `1px solid ${CYAN_BORDER}`,
                color: "#fff",
                fontSize: 12,
                outline: "none",
                boxSizing: "border-box",
              }}
            />
          </div>

          {/* Description */}
          <div>
            <label
              style={{
                display: "block",
                fontSize: 11,
                fontWeight: 700,
                color: theme.colors.textMuted,
                marginBottom: 6,
                textTransform: "uppercase",
                letterSpacing: "0.06em",
              }}
            >
              Description
            </label>
            <textarea
              id="bookmark-modal-desc-input"
              rows={2}
              placeholder="Add incident context, observer notes, or operational remarks..."
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              style={{
                width: "100%",
                padding: "8px 12px",
                borderRadius: 6,
                background: theme.colors.surfaceAlt || "#07111c",
                border: `1px solid ${theme.colors.border}`,
                color: "#fff",
                fontSize: 12,
                outline: "none",
                resize: "vertical",
                boxSizing: "border-box",
                fontFamily: "inherit",
              }}
            />
          </div>

          {/* Time Fields Box: Start, Event time, End */}
          <div
            style={{
              padding: "12px 14px",
              borderRadius: 8,
              background: "rgba(0,0,0,0.25)",
              border: `1px solid ${theme.colors.border}`,
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Clock size={13} color={CYAN} />
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: "0.06em",
                    color: "#fff",
                    textTransform: "uppercase",
                  }}
                >
                  Bookmark Time Interval
                </span>
              </div>
              <button
                type="button"
                onClick={handleSyncBounds}
                title="Sync Start (Event - 15s) and End (Event + 15s)"
                style={{
                  background: "transparent",
                  border: `1px solid ${CYAN_BORDER}`,
                  borderRadius: 4,
                  padding: "3px 8px",
                  fontSize: 10,
                  fontWeight: 600,
                  color: CYAN,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <Sparkles size={11} />
                ±15s from Event
              </button>
            </div>

            {/* 1. Start */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: 10,
                  fontWeight: 700,
                  color: theme.colors.textMuted,
                  marginBottom: 4,
                  letterSpacing: "0.04em",
                  textTransform: "uppercase",
                }}
              >
                Start
              </label>
              <input
                id="bookmark-modal-start-input"
                type="datetime-local"
                step="1"
                value={formStart}
                onChange={(e) => setFormStart(e.target.value)}
                style={{
                  width: "100%",
                  height: 34,
                  padding: "0 10px",
                  borderRadius: 6,
                  background: theme.colors.surfaceAlt || "#07111c",
                  border: `1px solid ${theme.colors.border}`,
                  color: "#fff",
                  fontSize: 12,
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
            </div>

            {/* 2. Event time */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: 10,
                  fontWeight: 700,
                  color: CYAN,
                  marginBottom: 4,
                  letterSpacing: "0.04em",
                  textTransform: "uppercase",
                }}
              >
                Event time <span style={{ color: CYAN }}>*</span>
              </label>
              <input
                id="bookmark-modal-trigger-input"
                type="datetime-local"
                step="1"
                value={formTriggered}
                onChange={(e) => {
                  const val = e.target.value;
                  setFormTriggered(val);
                  // Automatically sync ±15s if valid
                  const t = new Date(val).getTime();
                  if (!isNaN(t)) {
                    setFormStart(toLocalInput(new Date(t - 15000)));
                    setFormEnd(toLocalInput(new Date(t + 15000)));
                  }
                }}
                style={{
                  width: "100%",
                  height: 34,
                  padding: "0 10px",
                  borderRadius: 6,
                  background: theme.colors.surfaceAlt || "#07111c",
                  border: `1px solid ${CYAN_BORDER}`,
                  color: "#fff",
                  fontSize: 12,
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
            </div>

            {/* 3. End */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: 10,
                  fontWeight: 700,
                  color: theme.colors.textMuted,
                  marginBottom: 4,
                  letterSpacing: "0.04em",
                  textTransform: "uppercase",
                }}
              >
                End
              </label>
              <input
                id="bookmark-modal-end-input"
                type="datetime-local"
                step="1"
                value={formEnd}
                onChange={(e) => setFormEnd(e.target.value)}
                style={{
                  width: "100%",
                  height: 34,
                  padding: "0 10px",
                  borderRadius: 6,
                  background: theme.colors.surfaceAlt || "#07111c",
                  border: `1px solid ${theme.colors.border}`,
                  color: "#fff",
                  fontSize: 12,
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
            </div>

            <div style={{ fontSize: 10, color: theme.colors.textMuted, marginTop: 2 }}>
              Constraint: Start ≤ Event time ≤ End (Milestone standard)
            </div>
          </div>

          {/* Footer Actions */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-end",
              gap: 10,
              paddingTop: 8,
              borderTop: `1px solid ${theme.colors.border}`,
            }}
          >
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              style={{
                padding: "8px 16px",
                borderRadius: 6,
                background: "transparent",
                border: `1px solid ${theme.colors.border}`,
                color: theme.colors.textMuted,
                fontSize: 12,
                fontWeight: 600,
                cursor: submitting ? "not-allowed" : "pointer",
                transition: "all 0.15s",
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              id="bookmark-modal-save-btn"
              disabled={submitting}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 7,
                padding: "8px 20px",
                borderRadius: 6,
                background: submitting ? "#083344" : CYAN,
                border: "none",
                color: submitting ? "#67e8f9" : "#050B14",
                fontSize: 12,
                fontWeight: 800,
                letterSpacing: "0.04em",
                cursor: submitting ? "not-allowed" : "pointer",
                boxShadow: submitting ? "none" : "0 0 14px rgba(0,229,255,0.4)",
                transition: "all 0.15s",
              }}
            >
              {submitting ? (
                <>
                  <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} />
                  Saving bookmark…
                </>
              ) : (
                <>
                  <Check size={14} />
                  Save bookmark
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

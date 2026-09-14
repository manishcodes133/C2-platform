/**
 * BookmarkDrawer — Milestone XProtect Bookmarks Workspace
 * ========================================================
 * Right-side slide-out drawer providing:
 * - Search and list of Milestone bookmarks
 * - Camera filtering
 * - Instant "Play Bookmark" seek to exact triggered timestamp
 * - Form to create or edit bookmarks with time range validation
 * - Delete bookmark with confirmation
 */

import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Bookmark,
  Search,
  Plus,
  Play,
  Edit2,
  Trash2,
  X,
  Clock,
  Camera,
  User,
  AlertCircle,
  Loader2,
  Filter,
  Check,
  ChevronRight,
} from "lucide-react";
import toast from "react-hot-toast";
import { useTheme } from "../../../context/ThemeContext";
import {
  vmsGetBookmarks,
  vmsCreateBookmark,
  vmsUpdateBookmark,
  vmsDeleteBookmark,
  type VMSCamera,
  type VMSBookmark,
  type VMSBookmarkCreateRequest,
} from "../api";

const CYAN = "#00E5FF";
const CYAN_DIM = "rgba(0, 229, 255, 0.12)";
const CYAN_BORDER = "rgba(0, 229, 255, 0.35)";
const RED = "#FF3B3B";

interface BookmarkDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  cameras: VMSCamera[];
  selectedCameraId?: string;
  initialTriggerTime?: Date;
  onPlayBookmark: (bookmark: VMSBookmark) => void;
}

function toLocalInput(dt: Date | string | number): string {
  const d = new Date(dt);
  if (isNaN(d.getTime())) return "";
  const adjusted = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return adjusted.toISOString().slice(0, 19);
}

function formatBookmarkDate(val?: string): string {
  if (!val) return "—";
  const d = new Date(val);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export default function BookmarkDrawer({
  isOpen,
  onClose,
  cameras,
  selectedCameraId,
  initialTriggerTime,
  onPlayBookmark,
}: BookmarkDrawerProps) {
  const { theme } = useTheme();

  // Mode: "list" or "form"
  const [mode, setMode] = useState<"list" | "form">("list");
  const [editingBookmarkId, setEditingBookmarkId] = useState<string | null>(null);

  // List data
  const [bookmarks, setBookmarks] = useState<VMSBookmark[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchKeyword, setSearchKeyword] = useState("");
  const [filterCameraId, setFilterCameraId] = useState<string>("ALL");
  const [lookbackHours, setLookbackHours] = useState<number>(48);

  // Form fields
  const [formCameraId, setFormCameraId] = useState<string>(selectedCameraId || "");
  const [formHeader, setFormHeader] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formStart, setFormStart] = useState("");
  const [formTriggered, setFormTriggered] = useState("");
  const [formEnd, setFormEnd] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Load bookmarks
  const fetchBookmarks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await vmsGetBookmarks({
        hours: lookbackHours,
        camera_id: filterCameraId !== "ALL" ? filterCameraId : undefined,
      });
      setBookmarks(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      console.error("Failed to load bookmarks:", err);
      const msg = err?.response?.data?.detail || "Failed to load bookmarks from Milestone";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [lookbackHours, filterCameraId]);

  // Fetch when drawer opens or filter changes
  useEffect(() => {
    if (isOpen) {
      fetchBookmarks();
    }
  }, [isOpen, fetchBookmarks]);

  // Prepopulate form when opening in create mode from playhead
  const initCreateForm = useCallback(
    (targetCamId?: string, triggerDate?: Date) => {
      const cam = targetCamId || selectedCameraId || (cameras[0]?.id ?? "");
      const trig = triggerDate || new Date();
      const start = new Date(trig.getTime() - 15000);
      const end = new Date(trig.getTime() + 15000);

      setEditingBookmarkId(null);
      setFormCameraId(cam);
      setFormHeader("");
      setFormDescription("");
      setFormStart(toLocalInput(start));
      setFormTriggered(toLocalInput(trig));
      setFormEnd(toLocalInput(end));
      setMode("form");
    },
    [selectedCameraId, cameras]
  );

  // When initialTriggerTime is provided and drawer opens, default to create mode
  useEffect(() => {
    if (isOpen && initialTriggerTime) {
      initCreateForm(selectedCameraId, initialTriggerTime);
    }
  }, [isOpen, initialTriggerTime, selectedCameraId, initCreateForm]);

  const handleEditClick = (bm: VMSBookmark) => {
    setEditingBookmarkId(bm.id);
    setFormCameraId(bm.camera_id || selectedCameraId || "");
    setFormHeader(bm.header);
    setFormDescription(bm.description || "");
    setFormStart(toLocalInput(bm.time_begin));
    setFormTriggered(toLocalInput(bm.time_triggered));
    setFormEnd(toLocalInput(bm.time_end));
    setMode("form");
  };

  const handleDeleteClick = async (bm: VMSBookmark) => {
    if (!window.confirm(`Delete bookmark "${bm.header}"?`)) return;
    try {
      await vmsDeleteBookmark(bm.id);
      toast.success("Bookmark deleted from Milestone");
      await fetchBookmarks();
    } catch (err: any) {
      toast.error(err?.response?.data?.detail || "Failed to delete bookmark");
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formHeader.trim()) {
      toast.error("Bookmark title is required");
      return;
    }
    if (!formCameraId) {
      toast.error("Please select a camera");
      return;
    }

    const startDt = new Date(formStart);
    const trigDt = new Date(formTriggered);
    const endDt = new Date(formEnd);

    if (isNaN(startDt.getTime()) || isNaN(trigDt.getTime()) || isNaN(endDt.getTime())) {
      toast.error("Invalid start, event, or end date/time");
      return;
    }
    if (trigDt < startDt || endDt < trigDt) {
      toast.error("Bookmark event time must be between start and end times");
      return;
    }

    setSubmitting(true);
    try {
      const payload: VMSBookmarkCreateRequest = {
        camera_id: formCameraId,
        header: formHeader.trim(),
        description: formDescription.trim(),
        time_begin: startDt.toISOString(),
        time_triggered: trigDt.toISOString(),
        time_end: endDt.toISOString(),
      };

      if (editingBookmarkId) {
        await vmsUpdateBookmark(editingBookmarkId, payload);
        toast.success("Bookmark updated");
      } else {
        await vmsCreateBookmark(payload);
        toast.success("Bookmark created in Milestone");
      }

      setMode("list");
      setEditingBookmarkId(null);
      await fetchBookmarks();
    } catch (err: any) {
      console.error("Bookmark save error:", err);
      toast.error(err?.response?.data?.detail || "Failed to save bookmark");
    } finally {
      setSubmitting(false);
    }
  };

  // Filtered bookmark list
  const filteredBookmarks = useMemo(() => {
    const kw = searchKeyword.trim().toLowerCase();
    return bookmarks.filter((b) => {
      if (filterCameraId !== "ALL" && b.camera_id !== filterCameraId) {
        return false;
      }
      if (!kw) return true;
      return (
        b.header.toLowerCase().includes(kw) ||
        (b.description && b.description.toLowerCase().includes(kw)) ||
        (b.camera_name && b.camera_name.toLowerCase().includes(kw)) ||
        (b.reference && b.reference.toLowerCase().includes(kw)) ||
        (b.user && b.user.toLowerCase().includes(kw))
      );
    });
  }, [bookmarks, searchKeyword, filterCameraId]);

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        right: 0,
        bottom: 0,
        width: 420,
        maxWidth: "90vw",
        background: "#08101e",
        borderLeft: `1px solid ${theme.colors.border}`,
        boxShadow: "-8px 0 24px rgba(0,0,0,0.6)",
        zIndex: 1100,
        display: "flex",
        flexDirection: "column",
        color: theme.colors.textPrimary,
      }}
    >
      {/* ── Header ── */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "14px 18px",
          borderBottom: `1px solid ${theme.colors.border}`,
          background: theme.colors.surface,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
          <Bookmark size={18} color={CYAN} />
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: "0.04em" }}>
              Milestone Bookmarks
            </div>
            <div style={{ fontSize: 10, color: theme.colors.textMuted }}>
              XProtect REST /api/rest/v1/bookmarks
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {mode === "list" ? (
            <button
              onClick={() => initCreateForm()}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 5,
                padding: "6px 12px",
                borderRadius: 6,
                background: CYAN_DIM,
                border: `1px solid ${CYAN_BORDER}`,
                color: CYAN,
                fontSize: 11,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <Plus size={13} />
              New Bookmark
            </button>
          ) : (
            <button
              onClick={() => {
                setMode("list");
                setEditingBookmarkId(null);
              }}
              style={{
                padding: "6px 10px",
                borderRadius: 6,
                background: "transparent",
                border: `1px solid ${theme.colors.border}`,
                color: theme.colors.textMuted,
                fontSize: 11,
                cursor: "pointer",
              }}
            >
              Back to List
            </button>
          )}

          <button
            onClick={onClose}
            style={{
              background: "transparent",
              border: "none",
              color: theme.colors.textMuted,
              cursor: "pointer",
              padding: 4,
            }}
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* ── Content ── */}
      {mode === "form" ? (
        /* Form Mode */
        <form
          onSubmit={handleFormSubmit}
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "16px 18px",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, color: CYAN, textTransform: "uppercase" }}>
            {editingBookmarkId ? "Edit Bookmark" : "Create New Bookmark"}
          </div>

          {/* Camera Selection */}
          <div>
            <label style={{ fontSize: 10, color: theme.colors.textMuted, display: "block", marginBottom: 4 }}>
              TARGET CAMERA *
            </label>
            <select
              value={formCameraId}
              onChange={(e) => setFormCameraId(e.target.value)}
              required
              style={{
                width: "100%",
                padding: "8px 10px",
                borderRadius: 6,
                background: theme.colors.background,
                border: `1px solid ${theme.colors.border}`,
                color: theme.colors.textPrimary,
                fontSize: 12,
                outline: "none",
              }}
            >
              <option value="" disabled>Select Camera</option>
              {cameras.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.location ? `(${c.location})` : ""}
                </option>
              ))}
            </select>
          </div>

          {/* Header */}
          <div>
            <label style={{ fontSize: 10, color: theme.colors.textMuted, display: "block", marginBottom: 4 }}>
              HEADLINE / TITLE *
            </label>
            <input
              type="text"
              value={formHeader}
              onChange={(e) => setFormHeader(e.target.value)}
              placeholder="e.g. Intrusion near Gate 4"
              required
              maxLength={256}
              style={{
                width: "100%",
                padding: "8px 10px",
                borderRadius: 6,
                background: theme.colors.background,
                border: `1px solid ${theme.colors.border}`,
                color: theme.colors.textPrimary,
                fontSize: 12,
                outline: "none",
                boxSizing: "border-box",
              }}
            />
          </div>

          {/* Description */}
          <div>
            <label style={{ fontSize: 10, color: theme.colors.textMuted, display: "block", marginBottom: 4 }}>
              DESCRIPTION
            </label>
            <textarea
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              placeholder="Detailed notes or observations regarding this event..."
              rows={3}
              maxLength={4000}
              style={{
                width: "100%",
                padding: "8px 10px",
                borderRadius: 6,
                background: theme.colors.background,
                border: `1px solid ${theme.colors.border}`,
                color: theme.colors.textPrimary,
                fontSize: 12,
                outline: "none",
                resize: "vertical",
                boxSizing: "border-box",
              }}
            />
          </div>

          {/* Timestamps */}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div>
              <label style={{ fontSize: 10, color: theme.colors.textMuted, display: "block", marginBottom: 4 }}>
                START TIME (BEGIN) *
              </label>
              <input
                type="datetime-local"
                step="1"
                value={formStart}
                onChange={(e) => setFormStart(e.target.value)}
                required
                style={{
                  width: "100%",
                  padding: "7px 10px",
                  borderRadius: 6,
                  background: theme.colors.background,
                  border: `1px solid ${theme.colors.border}`,
                  color: theme.colors.textPrimary,
                  fontSize: 12,
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
            </div>

            <div>
              <label style={{ fontSize: 10, color: CYAN, display: "block", marginBottom: 4, fontWeight: 700 }}>
                TRIGGER / EVENT TIME * (Playback starts here)
              </label>
              <input
                type="datetime-local"
                step="1"
                value={formTriggered}
                onChange={(e) => setFormTriggered(e.target.value)}
                required
                style={{
                  width: "100%",
                  padding: "7px 10px",
                  borderRadius: 6,
                  background: theme.colors.background,
                  border: `1px solid ${CYAN_BORDER}`,
                  color: CYAN,
                  fontSize: 12,
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
            </div>

            <div>
              <label style={{ fontSize: 10, color: theme.colors.textMuted, display: "block", marginBottom: 4 }}>
                END TIME *
              </label>
              <input
                type="datetime-local"
                step="1"
                value={formEnd}
                onChange={(e) => setFormEnd(e.target.value)}
                required
                style={{
                  width: "100%",
                  padding: "7px 10px",
                  borderRadius: 6,
                  background: theme.colors.background,
                  border: `1px solid ${theme.colors.border}`,
                  color: theme.colors.textPrimary,
                  fontSize: 12,
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
            </div>
          </div>

          <div style={{ marginTop: "auto", display: "flex", gap: 10, paddingTop: 16 }}>
            <button
              type="button"
              onClick={() => {
                setMode("list");
                setEditingBookmarkId(null);
              }}
              style={{
                flex: 1,
                padding: "10px",
                borderRadius: 6,
                background: "transparent",
                border: `1px solid ${theme.colors.border}`,
                color: theme.colors.textMuted,
                fontSize: 12,
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              style={{
                flex: 1,
                padding: "10px",
                borderRadius: 6,
                background: CYAN,
                border: "none",
                color: "#05131e",
                fontWeight: 700,
                fontSize: 12,
                cursor: submitting ? "not-allowed" : "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
              }}
            >
              {submitting ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              {editingBookmarkId ? "Update Bookmark" : "Save to Milestone"}
            </button>
          </div>
        </form>
      ) : (
        /* List Mode */
        <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
          {/* Search & Filter Bar */}
          <div
            style={{
              padding: "10px 16px",
              borderBottom: `1px solid ${theme.colors.border}`,
              background: "rgba(0,0,0,0.2)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div
                style={{
                  flex: 1,
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 10px",
                  borderRadius: 6,
                  background: theme.colors.background,
                  border: `1px solid ${theme.colors.border}`,
                }}
              >
                <Search size={13} color={theme.colors.textMuted} />
                <input
                  type="text"
                  value={searchKeyword}
                  onChange={(e) => setSearchKeyword(e.target.value)}
                  placeholder="Search title, description, user..."
                  style={{
                    flex: 1,
                    background: "transparent",
                    border: "none",
                    outline: "none",
                    color: theme.colors.textPrimary,
                    fontSize: 11,
                  }}
                />
                {searchKeyword && (
                  <button
                    onClick={() => setSearchKeyword("")}
                    style={{ background: "transparent", border: "none", color: theme.colors.textMuted, cursor: "pointer", padding: 0 }}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              <select
                value={lookbackHours}
                onChange={(e) => setLookbackHours(Number(e.target.value))}
                style={{
                  padding: "6px 8px",
                  borderRadius: 6,
                  background: theme.colors.background,
                  border: `1px solid ${theme.colors.border}`,
                  color: theme.colors.textSecondary,
                  fontSize: 11,
                  outline: "none",
                }}
              >
                <option value={12}>12 hrs</option>
                <option value={24}>24 hrs</option>
                <option value={48}>48 hrs</option>
                <option value={168}>7 days</option>
                <option value={720}>30 days</option>
              </select>
            </div>

            {/* Camera Filter Dropdown */}
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Filter size={11} color={theme.colors.textMuted} />
              <select
                value={filterCameraId}
                onChange={(e) => setFilterCameraId(e.target.value)}
                style={{
                  flex: 1,
                  padding: "5px 8px",
                  borderRadius: 5,
                  background: theme.colors.background,
                  border: `1px solid ${theme.colors.border}`,
                  color: theme.colors.textSecondary,
                  fontSize: 11,
                  outline: "none",
                }}
              >
                <option value="ALL">All Cameras ({cameras.length})</option>
                {cameras.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* List Area */}
          <div style={{ flex: 1, overflowY: "auto", padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
            {loading ? (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "40px 0", gap: 8 }}>
                <Loader2 size={24} color={CYAN} className="animate-spin" />
                <span style={{ fontSize: 11, color: theme.colors.textMuted }}>Querying Milestone XProtect bookmarks...</span>
              </div>
            ) : error ? (
              <div style={{ padding: 14, borderRadius: 8, background: "rgba(255,59,59,0.1)", border: `1px solid ${RED}`, display: "flex", gap: 10 }}>
                <AlertCircle size={16} color={RED} style={{ flexShrink: 0, marginTop: 2 }} />
                <div style={{ fontSize: 11, color: RED, lineHeight: 1.4 }}>{error}</div>
              </div>
            ) : filteredBookmarks.length === 0 ? (
              <div style={{ textAlign: "center", padding: "40px 10px", color: theme.colors.textMuted, fontSize: 12 }}>
                <Bookmark size={28} style={{ opacity: 0.3, marginBottom: 8 }} />
                <div>No bookmarks found.</div>
                <div style={{ fontSize: 11, marginTop: 4, opacity: 0.7 }}>
                  Create one using the "New Bookmark" button or the player toolbar.
                </div>
              </div>
            ) : (
              filteredBookmarks.map((bm) => (
                <div
                  key={bm.id}
                  style={{
                    padding: "12px 14px",
                    borderRadius: 8,
                    background: "rgba(255, 255, 255, 0.03)",
                    border: `1px solid ${theme.colors.border}`,
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                    transition: "border 0.2s, background 0.2s",
                  }}
                >
                  {/* Top row: Title + Actions */}
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: theme.colors.textPrimary, wordBreak: "break-word" }}>
                        {bm.header}
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 3, flexWrap: "wrap" }}>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            padding: "2px 6px",
                            borderRadius: 4,
                            background: CYAN_DIM,
                            color: CYAN,
                            fontSize: 10,
                            fontWeight: 600,
                          }}
                        >
                          <Camera size={10} />
                          {bm.camera_name || "Camera"}
                        </span>
                        {bm.user && (
                          <span style={{ fontSize: 10, color: theme.colors.textMuted, display: "inline-flex", alignItems: "center", gap: 3 }}>
                            <User size={10} />
                            {bm.user}
                          </span>
                        )}
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <button
                        title="Edit Bookmark"
                        onClick={() => handleEditClick(bm)}
                        style={{
                          background: "transparent",
                          border: "none",
                          color: theme.colors.textMuted,
                          cursor: "pointer",
                          padding: 4,
                          borderRadius: 4,
                        }}
                      >
                        <Edit2 size={12} />
                      </button>
                      <button
                        title="Delete Bookmark"
                        onClick={() => handleDeleteClick(bm)}
                        style={{
                          background: "transparent",
                          border: "none",
                          color: RED,
                          cursor: "pointer",
                          padding: 4,
                          borderRadius: 4,
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>

                  {/* Description */}
                  {bm.description && (
                    <div style={{ fontSize: 11, color: theme.colors.textSecondary, lineHeight: 1.4, wordBreak: "break-word" }}>
                      {bm.description}
                    </div>
                  )}

                  {/* Timestamp & Play Action */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      paddingTop: 6,
                      borderTop: `1px solid rgba(255,255,255,0.05)`,
                      marginTop: 2,
                    }}
                  >
                    <div style={{ fontSize: 10, color: theme.colors.textMuted, display: "flex", alignItems: "center", gap: 4 }}>
                      <Clock size={10} />
                      <span>{formatBookmarkDate(bm.time_triggered || bm.time_begin)}</span>
                    </div>

                    <button
                      onClick={() => {
                        onPlayBookmark(bm);
                      }}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "4px 10px",
                        borderRadius: 5,
                        background: CYAN,
                        border: "none",
                        color: "#05131e",
                        fontSize: 10,
                        fontWeight: 800,
                        cursor: "pointer",
                        letterSpacing: "0.03em",
                      }}
                    >
                      <Play size={10} fill="#05131e" />
                      Play at Event
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

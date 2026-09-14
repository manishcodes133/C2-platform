/**
 * BookmarksPage — Milestone XProtect Dedicated Bookmarks Workspace
 * ===============================================================
 * Dedicated full-screen bookmark management workspace matching Milestone XProtect UX:
 * - Left panel: searchable bookmark list with camera/date filters, keyword search,
 *   active selection highlight, and quick metadata badges.
 * - Right panel: selected bookmark details, Milestone metadata, and live WebRTC
 *   event playback powered by the existing PlaybackPlayer / vmsPlaybackUrl pipeline.
 *
 * Source of truth: Milestone XProtect (via C2 backend REST gateway).
 * Non-Milestone providers (e.g. i2V) are gracefully shielded.
 */

import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Bookmark,
  Radio,
  Film,
  Video,
  Search,
  Plus,
  Play,
  Edit2,
  Trash2,
  Clock,
  Camera,
  User,
  AlertCircle,
  Loader2,
  Filter,
  RefreshCw,
  Calendar,
  ChevronRight,
  Sparkles,
  Info,
  CheckCircle2,
  ExternalLink,
} from "lucide-react";
import toast from "react-hot-toast";
import PageContainer from "../../../components/layout/PageContainer";
import { useTheme } from "../../../context/ThemeContext";
import {
  vmsCameras,
  vmsGetBookmarks,
  vmsDeleteBookmark,
  vmsPlaybackUrl,
  type VMSCamera,
  type VMSBookmark,
  type VMSPlaybackResponse,
} from "../api";
import { useVmsStore } from "../store/vmsStore";
import PlaybackPlayer from "../components/PlaybackPlayer";
import BookmarkModal, { BookmarkModalInitialData } from "../components/BookmarkModal";

const CYAN = "#00E5FF";
const CYAN_DIM = "rgba(0, 229, 255, 0.12)";
const CYAN_BORDER = "rgba(0, 229, 255, 0.35)";
const RED = "#FF3B3B";

function formatDateTime(val?: string | Date): string {
  if (!val) return "—";
  const d = new Date(val);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString([], {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function formatTimeOnly(val?: string | Date): string {
  if (!val) return "--:--:--";
  const d = new Date(val);
  if (isNaN(d.getTime())) return "--:--:--";
  return d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function calculateDuration(start?: string, end?: string): string {
  if (!start || !end) return "—";
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  if (isNaN(s) || isNaN(e) || e < s) return "—";
  const diffSec = Math.round((e - s) / 1000);
  if (diffSec < 60) return `${diffSec}s`;
  const m = Math.floor(diffSec / 60);
  const remS = diffSec % 60;
  return `${m}m ${remS}s`;
}

export default function BookmarksPage() {
  const { theme } = useTheme();

  // Cameras
  const [cameras, setCameras] = useState<VMSCamera[]>([]);
  const [camerasLoading, setCamerasLoading] = useState(true);

  // Bookmarks list
  const [bookmarks, setBookmarks] = useState<VMSBookmark[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchKeyword, setSearchKeyword] = useState("");
  const [filterCameraId, setFilterCameraId] = useState<string>("ALL");
  const [lookbackHours, setLookbackHours] = useState<number>(48);

  // Selection
  const [selectedBookmarkId, setSelectedBookmarkId] = useState<string | null>(null);

  // Playback state for selected bookmark
  const [playbackData, setPlaybackData] = useState<VMSPlaybackResponse | null>(null);
  const [playbackUrl, setPlaybackUrl] = useState<string>("");
  const [playbackLoading, setPlaybackLoading] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  // Modal state (Create / Edit)
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [modalInitialData, setModalInitialData] = useState<BookmarkModalInitialData | undefined>();

  // Delete Confirmation State
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  // Load cameras
  useEffect(() => {
    let mounted = true;
    const storeCameras = useVmsStore.getState().cameras;
    if (storeCameras.length > 0) {
      setCameras(storeCameras);
      setCamerasLoading(false);
    }
    (async () => {
      try {
        const res = await vmsCameras();
        if (mounted && Array.isArray(res.data)) {
          setCameras(res.data);
          useVmsStore.getState().setCameras(res.data);
        }
      } catch (err) {
        console.error("[BookmarksPage] Failed to fetch cameras:", err);
      } finally {
        if (mounted) setCamerasLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Fetch bookmarks from Milestone REST gateway
  const fetchBookmarks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await vmsGetBookmarks({
        hours: lookbackHours,
        camera_id: filterCameraId !== "ALL" ? filterCameraId : undefined,
      });
      const data = Array.isArray(res.data) ? res.data : [];
      setBookmarks(data);

      // Auto-select first bookmark if nothing selected or current selection missing
      if (data.length > 0) {
        setSelectedBookmarkId((curr) => {
          if (curr && data.some((b) => b.id === curr)) return curr;
          return data[0].id;
        });
      } else {
        setSelectedBookmarkId(null);
      }
    } catch (err: any) {
      console.error("[BookmarksPage] Fetch error:", err);
      const msg =
        err?.response?.data?.detail ||
        err?.message ||
        "Failed to retrieve bookmarks from Milestone XProtect";
      setError(typeof msg === "string" ? msg : JSON.stringify(msg));
    } finally {
      setLoading(false);
    }
  }, [lookbackHours, filterCameraId]);

  const bookmarkRevision = useVmsStore((s) => s.bookmarkRevision);

  useEffect(() => {
    fetchBookmarks();
  }, [fetchBookmarks, bookmarkRevision]);

  // Selected bookmark object
  const selectedBookmark = useMemo(() => {
    return bookmarks.find((b) => b.id === selectedBookmarkId) || null;
  }, [bookmarks, selectedBookmarkId]);

  // Filtered bookmark list by keyword
  const filteredBookmarks = useMemo(() => {
    if (!searchKeyword.trim()) return bookmarks;
    const q = searchKeyword.toLowerCase();
    return bookmarks.filter((b) => {
      return (
        b.header?.toLowerCase().includes(q) ||
        b.description?.toLowerCase().includes(q) ||
        b.camera_name?.toLowerCase().includes(q) ||
        b.user?.toLowerCase().includes(q)
      );
    });
  }, [bookmarks, searchKeyword]);

  // Load playback for selected bookmark
  const loadBookmarkPlayback = useCallback(
    async (bookmark: VMSBookmark, seekIso?: string) => {
      if (!bookmark.camera_id) {
        setPlaybackError("Bookmark has no associated camera ID");
        return;
      }

      setPlaybackLoading(true);
      setPlaybackError(null);

      try {
        const startIso = seekIso || bookmark.time_triggered || bookmark.time_begin;
        const endIso =
          bookmark.time_end ||
          new Date(new Date(startIso).getTime() + 60000).toISOString();

        console.log("[BookmarksPage] Requesting bookmark playback:", {
          cameraId: bookmark.camera_id,
          start: startIso,
          end: endIso,
        });

        const { data } = await vmsPlaybackUrl(bookmark.camera_id, startIso, endIso);
        setPlaybackData(data);
        setPlaybackUrl(data.playback_url || (data.protocol === "WebRTC" ? "webrtc" : ""));
      } catch (err: any) {
        console.error("[BookmarksPage] Playback request error:", err);
        const msg =
          err?.response?.data?.detail ||
          err?.message ||
          "Failed to establish Milestone playback stream for this bookmark";
        setPlaybackError(msg);
      } finally {
        setPlaybackLoading(false);
      }
    },
    []
  );

  // Trigger playback whenever selectedBookmark changes
  useEffect(() => {
    if (!selectedBookmark) {
      setPlaybackData(null);
      setPlaybackUrl("");
      setPlaybackError(null);
      return;
    }
    loadBookmarkPlayback(selectedBookmark);
  }, [selectedBookmark, loadBookmarkPlayback]);

  // Handle timeline seek from PlaybackPlayer
  const handleSeekRequested = useCallback(
    (newTime: Date) => {
      if (!selectedBookmark) return;
      loadBookmarkPlayback(selectedBookmark, newTime.toISOString());
    },
    [selectedBookmark, loadBookmarkPlayback]
  );

  // Handle Play Bookmark: routes directly into the main Playback workspace
  const handlePlayBookmarkInWorkspace = useCallback(
    (bm: VMSBookmark) => {
      if (!bm) return;
      useVmsStore.getState().setPlaybackTargetBookmark({
        cameraId: bm.camera_id,
        time: bm.time_triggered || bm.time_begin,
        start: bm.time_begin,
        end: bm.time_end,
        header: bm.header,
      });
      useVmsStore.getState().openPlayback(bm.camera_id);
      useVmsStore.getState().setActiveMode("playback");
    },
    []
  );

  // Handle delete action
  const handleDeleteConfirm = async () => {
    if (!deletingId) return;
    try {
      await vmsDeleteBookmark(deletingId);
      toast.success("Bookmark removed from Milestone XProtect");
      setDeleteConfirmOpen(false);
      setDeletingId(null);
      fetchBookmarks();
    } catch (err: any) {
      console.error("[BookmarksPage] Delete error:", err);
      toast.error(
        err?.response?.data?.detail || "Failed to delete bookmark from Milestone"
      );
    }
  };

  // Timeline window boundaries for player
  const { timelineStart, timelineEnd } = useMemo(() => {
    if (!selectedBookmark) {
      const now = new Date();
      return {
        timelineStart: new Date(now.getTime() - 60000),
        timelineEnd: new Date(now.getTime() + 60000),
      };
    }
    const trig = new Date(selectedBookmark.time_triggered || Date.now());
    const tBegin = new Date(selectedBookmark.time_begin || trig.getTime() - 15000);
    const tEnd = new Date(selectedBookmark.time_end || trig.getTime() + 15000);

    // Expand view interval slightly so the interval bar sits nicely in timeline
    const span = Math.max(30000, tEnd.getTime() - tBegin.getTime());
    const pad = span * 0.5;
    return {
      timelineStart: new Date(tBegin.getTime() - pad),
      timelineEnd: new Date(tEnd.getTime() + pad),
    };
  }, [selectedBookmark]);

  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        display: "flex",
        overflow: "hidden",
      }}
    >
      {/* ─ LEFT PANEL: Bookmarks List & Filters ─────────────────────── */}
      <div
        style={{
          width: 380,
          flexShrink: 0,
          borderRight: `1px solid ${theme.colors.border}`,
          background: theme.colors.surfaceAlt || "#07111c",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        {/* Header / Filter Toolbar */}
        <div
          style={{
            padding: "12px 14px",
            borderBottom: `1px solid ${theme.colors.border}`,
            display: "flex",
            flexDirection: "column",
            gap: 10,
            background: theme.colors.surface || "#0a1520",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <Bookmark size={14} color={CYAN} />
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: "#fff",
                }}
              >
                Bookmarks
              </span>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  padding: "1px 6px",
                  borderRadius: 10,
                  background: CYAN_DIM,
                  border: `1px solid ${CYAN_BORDER}`,
                  color: CYAN,
                }}
              >
                {filteredBookmarks.length}
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <button
                onClick={fetchBookmarks}
                title="Refresh Bookmarks from Milestone"
                style={{
                  background: "transparent",
                  border: `1px solid ${theme.colors.border}`,
                  color: theme.colors.textMuted,
                  cursor: "pointer",
                  padding: "4px 8px",
                  borderRadius: 4,
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 10,
                  fontWeight: 600,
                }}
              >
                <RefreshCw
                  size={11}
                  style={{ animation: loading ? "spin 1s linear infinite" : "none" }}
                />
                Sync
              </button>

              <button
                id="new-bookmark-btn"
                onClick={() => {
                  setModalMode("create");
                  setModalInitialData(undefined);
                  setModalOpen(true);
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  padding: "4px 10px",
                  background: CYAN,
                  border: "none",
                  borderRadius: 4,
                  color: "#050B14",
                  fontSize: 10,
                  fontWeight: 800,
                  letterSpacing: "0.04em",
                  cursor: "pointer",
                  boxShadow: "0 0 8px rgba(0,229,255,0.3)",
                }}
              >
                <Plus size={11} strokeWidth={3} />
                New
              </button>
            </div>
          </div>

              {/* Search Box */}
              <div style={{ position: "relative" }}>
                <Search
                  size={13}
                  color={theme.colors.textMuted}
                  style={{ position: "absolute", left: 10, top: 10, pointerEvents: "none" }}
                />
                <input
                  id="bookmark-search-input"
                  type="text"
                  placeholder="Search title, description, user…"
                  value={searchKeyword}
                  onChange={(e) => setSearchKeyword(e.target.value)}
                  style={{
                    width: "100%",
                    height: 32,
                    padding: "0 10px 0 30px",
                    borderRadius: 6,
                    background: theme.colors.surfaceAlt || "#07111c",
                    border: `1px solid ${theme.colors.border}`,
                    color: "#fff",
                    fontSize: 11,
                    outline: "none",
                    boxSizing: "border-box",
                  }}
                />
                {searchKeyword && (
                  <button
                    onClick={() => setSearchKeyword("")}
                    style={{
                      position: "absolute",
                      right: 8,
                      top: 7,
                      background: "transparent",
                      border: "none",
                      color: theme.colors.textMuted,
                      cursor: "pointer",
                      fontSize: 12,
                    }}
                  >
                    ×
                  </button>
                )}
              </div>

              {/* Filters row: Camera and Lookback Time */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {/* Camera filter */}
                <select
                  id="bookmark-filter-camera"
                  value={filterCameraId}
                  onChange={(e) => setFilterCameraId(e.target.value)}
                  style={{
                    height: 30,
                    padding: "0 8px",
                    borderRadius: 5,
                    background: theme.colors.surfaceAlt || "#07111c",
                    border: `1px solid ${theme.colors.border}`,
                    color: "#fff",
                    fontSize: 10,
                    outline: "none",
                    cursor: "pointer",
                  }}
                >
                  <option value="ALL">All Cameras</option>
                  {cameras.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                {/* Date/Time span filter */}
                <select
                  id="bookmark-filter-hours"
                  value={lookbackHours}
                  onChange={(e) => setLookbackHours(Number(e.target.value))}
                  style={{
                    height: 30,
                    padding: "0 8px",
                    borderRadius: 5,
                    background: theme.colors.surfaceAlt || "#07111c",
                    border: `1px solid ${theme.colors.border}`,
                    color: "#fff",
                    fontSize: 10,
                    outline: "none",
                    cursor: "pointer",
                  }}
                >
                  <option value={2}>Last 2 Hours</option>
                  <option value={6}>Last 6 Hours</option>
                  <option value={24}>Last 24 Hours</option>
                  <option value={48}>Last 48 Hours</option>
                  <option value={168}>Last 7 Days</option>
                  <option value={720}>Last 30 Days</option>
                </select>
              </div>
            </div>

            {/* Bookmarks List Scrollable Area */}
            <div
              style={{
                flex: 1,
                overflowY: "auto",
                padding: 10,
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              {loading ? (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    height: 240,
                    gap: 10,
                    color: theme.colors.textMuted,
                  }}
                >
                  <Loader2 size={24} style={{ animation: "spin 1s linear infinite" }} />
                  <span style={{ fontSize: 12 }}>Loading bookmarks from Milestone…</span>
                </div>
              ) : error ? (
                <div
                  style={{
                    padding: 14,
                    borderRadius: 8,
                    background: "rgba(255, 59, 59, 0.12)",
                    border: `1px solid ${RED}50`,
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#ff8b8b" }}>
                    <AlertCircle size={15} />
                    <span style={{ fontSize: 12, fontWeight: 700 }}>Failed to load bookmarks</span>
                  </div>
                  <span style={{ fontSize: 11, color: theme.colors.textMuted }}>{error}</span>
                  <button
                    onClick={fetchBookmarks}
                    style={{
                      alignSelf: "flex-start",
                      padding: "4px 10px",
                      borderRadius: 4,
                      background: "transparent",
                      border: `1px solid ${RED}80`,
                      color: "#ff8b8b",
                      fontSize: 10,
                      cursor: "pointer",
                      marginTop: 4,
                    }}
                  >
                    Retry
                  </button>
                </div>
              ) : filteredBookmarks.length === 0 ? (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    height: 240,
                    gap: 12,
                    textAlign: "center",
                    padding: 20,
                  }}
                >
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: "50%",
                      background: "rgba(255,255,255,0.04)",
                      border: `1px solid ${theme.colors.border}`,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: theme.colors.textMuted,
                    }}
                  >
                    <Bookmark size={20} />
                  </div>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#fff" }}>
                      No Bookmarks Found
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        color: theme.colors.textMuted,
                        marginTop: 4,
                        lineHeight: 1.4,
                      }}
                    >
                      {searchKeyword
                        ? "No bookmarks match your search query."
                        : "No bookmarks recorded in Milestone for the selected time range."}
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setModalMode("create");
                      setModalInitialData(undefined);
                      setModalOpen(true);
                    }}
                    style={{
                      padding: "5px 12px",
                      borderRadius: 5,
                      background: CYAN_DIM,
                      border: `1px solid ${CYAN_BORDER}`,
                      color: CYAN,
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: "pointer",
                      marginTop: 4,
                    }}
                  >
                    + Create First Bookmark
                  </button>
                </div>
              ) : (
                filteredBookmarks.map((bm) => {
                  const isSelected = bm.id === selectedBookmarkId;
                  return (
                    <div
                      key={bm.id}
                      id={`bookmark-item-${bm.id}`}
                      onClick={() => setSelectedBookmarkId(bm.id)}
                      style={{
                        padding: "11px 13px",
                        borderRadius: 8,
                        background: isSelected
                          ? "rgba(0, 229, 255, 0.09)"
                          : theme.colors.surface || "#0a1520",
                        border: isSelected
                          ? `1px solid ${CYAN}`
                          : `1px solid ${theme.colors.border}`,
                        boxShadow: isSelected
                          ? "0 0 14px rgba(0, 229, 255, 0.25)"
                          : "none",
                        cursor: "pointer",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                        transition: "all 0.15s ease",
                      }}
                    >
                      {/* Top Row: Title + Milestone Tag */}
                      <div
                        style={{
                          display: "flex",
                          alignItems: "flex-start",
                          justifyContent: "space-between",
                          gap: 8,
                        }}
                      >
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 800,
                            color: isSelected ? CYAN : "#fff",
                            lineHeight: 1.3,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {bm.header}
                        </span>
                        <span
                          style={{
                            fontSize: 9,
                            fontWeight: 700,
                            padding: "1px 5px",
                            borderRadius: 3,
                            background: "rgba(0, 229, 255, 0.12)",
                            color: CYAN,
                            border: `1px solid ${CYAN_BORDER}`,
                            letterSpacing: "0.05em",
                            textTransform: "uppercase",
                            flexShrink: 0,
                          }}
                        >
                          Milestone
                        </span>
                      </div>

                      {/* Camera Info */}
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 5,
                          fontSize: 11,
                          color: theme.colors.textMuted,
                        }}
                      >
                        <Camera size={12} color={CYAN} />
                        <span
                          style={{
                            fontWeight: 600,
                            color: "#cbd5e1",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {bm.camera_name || "Camera"}
                        </span>
                      </div>

                      {/* Event / Trigger Timestamp */}
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 5,
                          fontSize: 10,
                          color: isSelected ? "#93c5fd" : theme.colors.textMuted,
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        <Clock size={11} />
                        <span>Event: {formatDateTime(bm.time_triggered)}</span>
                      </div>

                      {/* Interval bounds */}
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          fontSize: 10,
                          color: "rgba(255,255,255,0.45)",
                          padding: "3px 6px",
                          borderRadius: 4,
                          background: "rgba(0,0,0,0.25)",
                        }}
                      >
                        <span>
                          {formatTimeOnly(bm.time_begin)} → {formatTimeOnly(bm.time_end)}
                        </span>
                        <span style={{ fontWeight: 600, color: CYAN }}>
                          {calculateDuration(bm.time_begin, bm.time_end)}
                        </span>
                      </div>

                      {/* Description snippet if present */}
                      {bm.description && (
                        <div
                          style={{
                            fontSize: 11,
                            color: theme.colors.textMuted,
                            lineHeight: 1.3,
                            display: "-webkit-box",
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: "vertical",
                            overflow: "hidden",
                          }}
                        >
                          {bm.description}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* ─ RIGHT PANEL: Selected Bookmark Details & Playback ────────── */}
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              background: "#040811",
              overflow: "hidden",
            }}
          >
            {selectedBookmark ? (
              <div
                style={{
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  minHeight: 0,
                }}
              >
                {/* Selected Bookmark Action Bar */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "12px 18px",
                    borderBottom: `1px solid ${theme.colors.border}`,
                    background: theme.colors.surface || "#0a1520",
                    flexShrink: 0,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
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
                        flexShrink: 0,
                      }}
                    >
                      <Bookmark size={16} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 14,
                          fontWeight: 800,
                          color: "#fff",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          letterSpacing: "0.02em",
                        }}
                      >
                        {selectedBookmark.header}
                      </div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          fontSize: 11,
                          color: theme.colors.textMuted,
                          marginTop: 2,
                        }}
                      >
                        <span>{selectedBookmark.camera_name || "Camera"}</span>
                        <span>·</span>
                        <span>Trigger: {formatDateTime(selectedBookmark.time_triggered)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <button
                      id="play-bookmark-btn"
                      onClick={() => handlePlayBookmarkInWorkspace(selectedBookmark)}
                      title="Open Playback workspace and seek to bookmark event timestamp"
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "6px 14px",
                        borderRadius: 6,
                        background: CYAN,
                        border: "none",
                        color: "#050B14",
                        fontSize: 11,
                        fontWeight: 800,
                        cursor: "pointer",
                        boxShadow: "0 0 10px rgba(0,229,255,0.3)",
                      }}
                    >
                      <Play size={12} fill="#050B14" />
                      Play Bookmark
                    </button>

                    <button
                      id="preview-bookmark-btn"
                      onClick={() => loadBookmarkPlayback(selectedBookmark)}
                      title="Stream recording inline below"
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "6px 12px",
                        borderRadius: 6,
                        background: "transparent",
                        border: `1px solid ${CYAN_BORDER}`,
                        color: CYAN,
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      <Film size={12} />
                      Preview
                    </button>

                    <button
                      id="edit-bookmark-btn"
                      onClick={() => {
                        setModalMode("edit");
                        setModalInitialData({
                          id: selectedBookmark.id,
                          camera_id: selectedBookmark.camera_id,
                          header: selectedBookmark.header,
                          description: selectedBookmark.description,
                          time_begin: selectedBookmark.time_begin,
                          time_triggered: selectedBookmark.time_triggered,
                          time_end: selectedBookmark.time_end,
                        });
                        setModalOpen(true);
                      }}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "6px 12px",
                        borderRadius: 6,
                        background: "transparent",
                        border: `1px solid ${theme.colors.border}`,
                        color: theme.colors.textMuted,
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      <Edit2 size={12} />
                      Edit
                    </button>

                    <button
                      id="delete-bookmark-btn"
                      onClick={() => {
                        setDeletingId(selectedBookmark.id);
                        setDeleteConfirmOpen(true);
                      }}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "6px 12px",
                        borderRadius: 6,
                        background: "transparent",
                        border: `1px solid ${RED}60`,
                        color: "#ff8b8b",
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      <Trash2 size={12} />
                      Delete
                    </button>
                  </div>
                </div>

                {/* Video Playback Container */}
                <div
                  style={{
                    flex: 1,
                    position: "relative",
                    background: "#000",
                    display: "flex",
                    flexDirection: "column",
                    minHeight: 320,
                  }}
                >
                  {playbackLoading && (
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        zIndex: 20,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        background: "rgba(0,0,0,0.75)",
                        gap: 12,
                      }}
                    >
                      <Loader2
                        size={36}
                        color={CYAN}
                        style={{ animation: "spin 1s linear infinite" }}
                      />
                      <span
                        style={{
                          fontSize: 12,
                          color: "#cbd5e1",
                          letterSpacing: "0.06em",
                        }}
                      >
                        Loading Milestone recorded video at event timestamp…
                      </span>
                    </div>
                  )}

                  {playbackError && !playbackLoading ? (
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        zIndex: 10,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        background: "rgba(10, 20, 32, 0.9)",
                        gap: 12,
                        padding: 24,
                        textAlign: "center",
                      }}
                    >
                      <AlertCircle size={36} color={RED} />
                      <span style={{ fontSize: 13, fontWeight: 700, color: "#fff" }}>
                        Playback Stream Unavailable
                      </span>
                      <span style={{ fontSize: 11, color: theme.colors.textMuted, maxWidth: 460 }}>
                        {playbackError}
                      </span>
                      <button
                        onClick={() => loadBookmarkPlayback(selectedBookmark)}
                        style={{
                          padding: "6px 14px",
                          borderRadius: 6,
                          background: CYAN,
                          border: "none",
                          color: "#050B14",
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: "pointer",
                          marginTop: 6,
                        }}
                      >
                        Retry Playback Stream
                      </button>
                    </div>
                  ) : playbackUrl || playbackData?.offer_sdp ? (
                    <PlaybackPlayer
                      playbackUrl={playbackUrl}
                      playbackData={playbackData}
                      cameraId={selectedBookmark.camera_id}
                      cameraName={selectedBookmark.camera_name || "Camera"}
                      start={timelineStart}
                      end={timelineEnd}
                      autoPlay={true}
                      onSeekRequested={handleSeekRequested}
                      onReturnToLive={() => useVmsStore.getState().setActiveMode("live")}
                      style={{ height: "100%", width: "100%" }}
                    />
                  ) : (
                    <div
                      style={{
                        flex: 1,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        background:
                          "radial-gradient(ellipse at center, #0B1E33 0%, #050B17 100%)",
                        gap: 12,
                      }}
                    >
                      <Film size={32} color={CYAN} style={{ opacity: 0.6 }} />
                      <span style={{ fontSize: 12, color: theme.colors.textMuted }}>
                        Click "Play Bookmark" to stream recorded video
                      </span>
                    </div>
                  )}
                </div>

                {/* Metadata & Details Card */}
                <div
                  style={{
                    padding: "16px 20px",
                    background: theme.colors.surface || "#0a1520",
                    borderTop: `1px solid ${theme.colors.border}`,
                    display: "flex",
                    flexDirection: "column",
                    gap: 12,
                    flexShrink: 0,
                  }}
                >
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(4, 1fr)",
                      gap: 14,
                    }}
                  >
                    {/* Event Trigger Time */}
                    <div
                      style={{
                        padding: "10px 12px",
                        borderRadius: 6,
                        background: "rgba(0,0,0,0.25)",
                        border: `1px solid ${theme.colors.border}`,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: CYAN,
                          letterSpacing: "0.06em",
                          textTransform: "uppercase",
                        }}
                      >
                        EVENT / TRIGGER TIME
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          color: "#fff",
                          marginTop: 4,
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {formatDateTime(selectedBookmark.time_triggered)}
                      </div>
                    </div>

                    {/* Interval Range */}
                    <div
                      style={{
                        padding: "10px 12px",
                        borderRadius: 6,
                        background: "rgba(0,0,0,0.25)",
                        border: `1px solid ${theme.colors.border}`,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: theme.colors.textMuted,
                          letterSpacing: "0.06em",
                          textTransform: "uppercase",
                        }}
                      >
                        INTERVAL (START → END)
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: "#cbd5e1",
                          marginTop: 4,
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {formatTimeOnly(selectedBookmark.time_begin)} →{" "}
                        {formatTimeOnly(selectedBookmark.time_end)} (
                        {calculateDuration(
                          selectedBookmark.time_begin,
                          selectedBookmark.time_end
                        )}
                        )
                      </div>
                    </div>

                    {/* User / Creator */}
                    <div
                      style={{
                        padding: "10px 12px",
                        borderRadius: 6,
                        background: "rgba(0,0,0,0.25)",
                        border: `1px solid ${theme.colors.border}`,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: theme.colors.textMuted,
                          letterSpacing: "0.06em",
                          textTransform: "uppercase",
                        }}
                      >
                        CREATED BY
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: "#cbd5e1",
                          marginTop: 4,
                        }}
                      >
                        {selectedBookmark.user || "System / Operator"}
                      </div>
                    </div>

                    {/* Milestone Reference ID */}
                    <div
                      style={{
                        padding: "10px 12px",
                        borderRadius: 6,
                        background: "rgba(0,0,0,0.25)",
                        border: `1px solid ${theme.colors.border}`,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: theme.colors.textMuted,
                          letterSpacing: "0.06em",
                          textTransform: "uppercase",
                        }}
                      >
                        MILESTONE ID
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          color: "#94a3b8",
                          marginTop: 4,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                        title={selectedBookmark.id}
                      >
                        {selectedBookmark.id}
                      </div>
                    </div>
                  </div>

                  {/* Description Box */}
                  <div
                    style={{
                      padding: "10px 14px",
                      borderRadius: 6,
                      background: "rgba(0,0,0,0.25)",
                      border: `1px solid ${theme.colors.border}`,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: theme.colors.textMuted,
                        letterSpacing: "0.06em",
                        textTransform: "uppercase",
                        marginBottom: 4,
                      }}
                    >
                      DESCRIPTION & OPERATIONAL NOTES
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: selectedBookmark.description ? "#e2e8f0" : theme.colors.textMuted,
                        lineHeight: 1.5,
                      }}
                    >
                      {selectedBookmark.description ||
                        "No additional description was provided for this bookmark."}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* Empty state when no bookmark is selected */
              <div
                style={{
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 16,
                  textAlign: "center",
                  padding: 24,
                }}
              >
                <div
                  style={{
                    position: "relative",
                    width: 72,
                    height: 72,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      borderRadius: "50%",
                      border: `1px solid ${CYAN_BORDER}`,
                      background: CYAN_DIM,
                    }}
                  />
                  <Bookmark size={30} color={CYAN} />
                </div>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: "#fff" }}>
                    Select a Bookmark
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      color: theme.colors.textMuted,
                      marginTop: 6,
                      maxWidth: 400,
                      lineHeight: 1.5,
                    }}
                  >
                    Choose a recorded bookmark from the list on the left to review event video,
                    inspect timeline markers, or edit details on Milestone XProtect.
                  </div>
                </div>
                <button
                  onClick={() => {
                    setModalMode("create");
                    setModalInitialData(undefined);
                    setModalOpen(true);
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "8px 18px",
                    borderRadius: 6,
                    background: CYAN,
                    border: "none",
                    color: "#050B14",
                    fontSize: 12,
                    fontWeight: 800,
                    cursor: "pointer",
                    boxShadow: "0 0 14px rgba(0,229,255,0.3)",
                    marginTop: 4,
                  }}
                >
                  <Plus size={14} strokeWidth={3} />
                  Create New Bookmark
                </button>
              </div>
            )}
          </div>

        {/* ── Bookmark Create / Edit Modal ─────────────────────────────────── */}
        <BookmarkModal
          isOpen={modalOpen}
          mode={modalMode}
          initialData={modalInitialData}
          cameras={cameras}
          onClose={() => setModalOpen(false)}
          onSuccess={(bm) => {
            fetchBookmarks();
            setSelectedBookmarkId(bm.id);
          }}
        />

        {/* ── Delete Confirmation Dialog ──────────────────────────────────── */}
        {deleteConfirmOpen && (
          <div
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 9999,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "rgba(0,0,0,0.8)",
              backdropFilter: "blur(4px)",
              padding: 16,
            }}
          >
            <div
              style={{
                width: "100%",
                maxWidth: 420,
                background: theme.colors.surface || "#0a1520",
                border: `1px solid ${RED}60`,
                borderRadius: 10,
                padding: 20,
                display: "flex",
                flexDirection: "column",
                gap: 14,
                boxShadow: "0 16px 48px rgba(0,0,0,0.8)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 8,
                    background: "rgba(255,59,59,0.15)",
                    border: `1px solid ${RED}50`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: RED,
                  }}
                >
                  <Trash2 size={16} />
                </div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: "#fff" }}>
                    Delete Milestone Bookmark?
                  </div>
                  <div style={{ fontSize: 11, color: theme.colors.textMuted, marginTop: 2 }}>
                    This will permanently remove the bookmark entry from Milestone XProtect.
                  </div>
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: 8,
                  paddingTop: 10,
                  borderTop: `1px solid ${theme.colors.border}`,
                }}
              >
                <button
                  onClick={() => setDeleteConfirmOpen(false)}
                  style={{
                    padding: "7px 14px",
                    borderRadius: 6,
                    background: "transparent",
                    border: `1px solid ${theme.colors.border}`,
                    color: theme.colors.textMuted,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  onClick={handleDeleteConfirm}
                  style={{
                    padding: "7px 16px",
                    borderRadius: 6,
                    background: RED,
                    border: "none",
                    color: "#fff",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                    boxShadow: "0 0 12px rgba(255,59,59,0.4)",
                  }}
                >
                  Delete Bookmark
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
  );
}

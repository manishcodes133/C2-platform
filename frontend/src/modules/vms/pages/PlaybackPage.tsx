import { getApiBaseUrl } from "../../../api/endpoints";
/**
 * PlaybackPage — Enterprise VMS Playback Interface (UX Polish)
 * =============================================================
 * Full redesign of visual polish only. All playback logic, API calls,
 * and state management are 100% preserved from the previous version.
 *
 * UX improvements:
 *   - Collapsible left/right panels (chevron toggle)
 *   - Maximised video area when panels are collapsed
 *   - Interactive timeline: recording segment blocks + click-to-seek markers
 *   - Enterprise toolbar below the player (play controls row)
 *   - Richer recording cards (size_mb, has_audio, index number, color-coded badges)
 *   - Professional Export Clip modal with step-indicator flow
 *   - Smooth CSS transitions on panel collapse/expand
 *
 * DO NOT modify: PlaybackPlayer, SnapshotDialog, useSnapshot, vms/api, backend.
 */

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  Calendar,
  Clock,
  Search,
  AlertCircle,
  RefreshCw,
  Play,
  Film,
  Download,
  Camera,
  Bookmark,
  X,
  ChevronLeft,
  ChevronRight,
  Radio,
  Info,
  Video,
  CheckCircle2,
  Loader2,
  Zap,
  Volume2,
  HardDrive,
  Tag,
  Maximize2,
} from "lucide-react";
import AppLayout from "../../../components/layout/AppLayout";
import PageContainer from "../../../components/layout/PageContainer";
import { useTheme } from "../../../context/ThemeContext";
import {
  vmsCameras,
  vmsRecordings,
  vmsPlaybackUrl,
  vmsCreateExport,
  type VMSCamera,
  type VMSRecording,
  type VMSPlaybackResponse,
  type VMSBookmark,
} from "../api";
import PlaybackPlayer from "../components/PlaybackPlayer";
import SnapshotDialog from "../components/SnapshotDialog";
import BookmarkModal from "../components/BookmarkModal";
import { useSnapshot, captureFrameFromVideo, type SnapshotResult } from "../hooks/useSnapshot";
import { useVmsStore } from "../store/vmsStore";
import toast from "react-hot-toast";

// ─── Types ────────────────────────────────────────────────────────────────────

interface PlaybackMetadata {
  sessionId?: number | null;
  seekTimeSeconds?: number | null;
  durationMinutes?: number | null;
}

interface RecordingWithPlayback extends VMSRecording {
  playbackUrl?: string;
  playbackData?: VMSPlaybackResponse;
  metadata?: PlaybackMetadata;
  loading?: boolean;
  error?: string;
}

type ExportStatus = "idle" | "loading" | "success" | "error";

// ─── Pure helper functions ────────────────────────────────────────────────────

function formatDuration(ms: number): string {
  const totalSec = Math.round(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function formatRecording(rec: RecordingWithPlayback) {
  const startDt = new Date(rec.start);
  const endDt = new Date(rec.end);
  const durationMs = endDt.getTime() - startDt.getTime();
  const dateStr = startDt.toLocaleDateString([], { month: "short", day: "numeric" });
  const startStr = startDt.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const endStr = endDt.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const duration = formatDuration(durationMs);
  return { dateStr, startStr, endStr, duration, durationMs };
}

function formatFileSize(mb?: number): string | null {
  if (mb == null) return null;
  if (mb < 1024) return `${mb.toFixed(0)} MB`;
  return `${(mb / 1024).toFixed(1)} GB`;
}

// ─── Design primitives ────────────────────────────────────────────────────────

const CYAN = "#00E5FF";
const CYAN_DIM = "rgba(0,229,255,0.12)";
const CYAN_BORDER = "rgba(0,229,255,0.30)";
const ORANGE = "#FFB020";
const GREEN = "#00FF9C";
const RED = "#FF3B3B";

const inputStyle = (theme: any): React.CSSProperties => ({
  width: "100%",
  padding: "7px 9px",
  borderRadius: 6,
  background: theme.colors.background,
  border: `1px solid ${theme.colors.border}`,
  color: theme.colors.textPrimary,
  fontSize: 12,
  colorScheme: "dark",
  cursor: "pointer",
  boxSizing: "border-box" as const,
  WebkitAppearance: "auto" as any,
  outline: "none",
  fontFamily: "inherit",
});

// ─── Small reusable atoms ─────────────────────────────────────────────────────

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        fontSize: 10,
        fontWeight: 700,
        letterSpacing: "0.09em",
        color: "var(--text-muted)",
        textTransform: "uppercase",
        marginBottom: 6,
      }}
    >
      {children}
    </div>
  );
}

function Badge({
  color,
  bg,
  border,
  children,
}: {
  color: string;
  bg: string;
  border: string;
  children: React.ReactNode;
}) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 3,
        padding: "2px 6px",
        borderRadius: 4,
        background: bg,
        border: `1px solid ${border}`,
        fontSize: 9,
        fontWeight: 700,
        color,
        textTransform: "uppercase",
        letterSpacing: "0.06em",
        lineHeight: 1.4,
        flexShrink: 0,
      }}
    >
      {children}
    </span>
  );
}

/** Ghost icon-button used throughout the toolbar */
function ToolBtn({
  icon,
  label,
  onClick,
  active = false,
  disabled = false,
  accent = false,
  size = 30,
}: {
  icon: React.ReactNode;
  label: string;
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
  accent?: boolean;
  size?: number;
}) {
  const [hov, setHov] = useState(false);
  return (
    <button
      title={label}
      aria-label={label}
      onClick={disabled ? undefined : onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        width: size,
        height: size,
        borderRadius: 6,
        border: `1px solid ${active ? CYAN_BORDER : "var(--border)"}`,
        background: active ? CYAN_DIM : hov && !disabled ? "rgba(255,255,255,0.04)" : "transparent",
        color: disabled ? "var(--text-muted)" : active ? CYAN : hov ? "var(--text-primary)" : "var(--text-secondary)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        cursor: disabled ? "not-allowed" : "pointer",
        transition: "all 0.15s ease",
        flexShrink: 0,
        opacity: disabled ? 0.38 : 1,
      }}
    >
      {icon}
    </button>
  );
}

/** Labelled toolbar button (text + icon) */
function ToolLabelBtn({
  icon,
  label,
  onClick,
  active = false,
  disabled = false,
  variant = "ghost",
}: {
  icon: React.ReactNode;
  label: string;
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
  variant?: "ghost" | "primary" | "danger";
}) {
  const [hov, setHov] = useState(false);
  const bg =
    variant === "primary"
      ? active || hov
        ? "rgba(0,229,255,0.2)"
        : CYAN_DIM
      : variant === "danger"
        ? "rgba(255,59,59,0.1)"
        : hov && !disabled
          ? "rgba(255,255,255,0.04)"
          : "transparent";
  const border =
    variant === "primary"
      ? CYAN_BORDER
      : variant === "danger"
        ? "rgba(255,59,59,0.3)"
        : "var(--border)";
  const color =
    disabled
      ? "var(--text-muted)"
      : variant === "primary"
        ? CYAN
        : variant === "danger"
          ? RED
          : hov
            ? "var(--text-primary)"
            : "var(--text-secondary)";

  return (
    <button
      title={label}
      onClick={disabled ? undefined : onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 5,
        padding: "0 11px",
        height: 30,
        borderRadius: 6,
        border: `1px solid ${border}`,
        background: bg,
        color,
        fontSize: 11,
        fontWeight: 700,
        cursor: disabled ? "not-allowed" : "pointer",
        transition: "all 0.15s ease",
        flexShrink: 0,
        opacity: disabled ? 0.38 : 1,
        fontFamily: "inherit",
        letterSpacing: "0.03em",
      }}
    >
      {icon}
      {label}
    </button>
  );
}

// ─── Interactive Timeline Component ──────────────────────────────────────────

interface TimelineProps {
  recordings: RecordingWithPlayback[];
  selectedRecording: RecordingWithPlayback | null;
  onSelectRecording: (rec: RecordingWithPlayback) => void;
  rangeStart: Date;
  rangeEnd: Date;
  theme: any;
}

function Timeline({
  recordings,
  selectedRecording,
  onSelectRecording,
  rangeStart,
  rangeEnd,
  theme,
}: TimelineProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [hoverPct, setHoverPct] = useState<number | null>(null);
  const totalMs = rangeEnd.getTime() - rangeStart.getTime();
  if (totalMs <= 0) return null;

  const pct = (ms: number) => Math.max(0, Math.min(100, (ms / totalMs) * 100));

  // Build 5 time-tick labels
  const ticks = Array.from({ length: 5 }, (_, i) => {
    const fraction = i / 4;
    const ts = new Date(rangeStart.getTime() + totalMs * fraction);
    return {
      pct: fraction * 100,
      label: ts.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };
  });

  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    const clickPct = (e.clientX - rect.left) / rect.width;
    const targetMs = rangeStart.getTime() + totalMs * clickPct;
    // Find the closest recording
    let best: RecordingWithPlayback | null = null;
    let bestDist = Infinity;
    for (const r of recordings) {
      const rStart = new Date(r.start).getTime();
      const rEnd = new Date(r.end).getTime();
      if (targetMs >= rStart && targetMs <= rEnd) {
        best = r;
        break;
      }
      const dist = Math.min(Math.abs(targetMs - rStart), Math.abs(targetMs - rEnd));
      if (dist < bestDist) {
        bestDist = dist;
        best = r;
      }
    }
    if (best) onSelectRecording(best);
  };

  return (
    <div
      style={{
        background: theme.colors.surface,
        border: `1px solid ${theme.colors.border}`,
        borderRadius: 8,
        padding: "10px 14px 12px",
        flexShrink: 0,
        userSelect: "none",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          marginBottom: 8,
        }}
      >
        <Clock size={11} color={CYAN} />
        <span
          style={{
            fontSize: 10,
            fontWeight: 700,
            letterSpacing: "0.08em",
            color: theme.colors.textMuted,
            textTransform: "uppercase",
          }}
        >
          Timeline
        </span>
        {recordings.length > 0 && (
          <span
            style={{
              marginLeft: "auto",
              fontSize: 10,
              color: theme.colors.textMuted,
            }}
          >
            {recordings.length} segment{recordings.length !== 1 ? "s" : ""}
          </span>
        )}
      </div>

      {/* Track area */}
      <div style={{ position: "relative" }}>
        {/* Tick labels */}
        <div
          style={{
            position: "relative",
            height: 14,
            marginBottom: 4,
          }}
        >
          {ticks.map((t, idx) => (
            <span
              key={idx}
              style={{
                position: "absolute",
                left: `${t.pct}%`,
                transform:
                  idx === 0
                    ? "translateX(0)"
                    : idx === 4
                      ? "translateX(-100%)"
                      : "translateX(-50%)",
                fontSize: 9,
                color: theme.colors.textMuted,
                whiteSpace: "nowrap",
                fontFamily: "monospace",
              }}
            >
              {t.label}
            </span>
          ))}
        </div>

        {/* Track background */}
        <div
          ref={trackRef}
          onClick={handleTrackClick}
          onMouseMove={(e) => {
            if (!trackRef.current) return;
            const rect = trackRef.current.getBoundingClientRect();
            setHoverPct(((e.clientX - rect.left) / rect.width) * 100);
          }}
          onMouseLeave={() => setHoverPct(null)}
          style={{
            height: 24,
            background: theme.colors.background,
            border: `1px solid ${theme.colors.border}`,
            borderRadius: 4,
            position: "relative",
            cursor: "crosshair",
            overflow: "hidden",
          }}
        >
          {/* Recording segment blocks */}
          {recordings.map((rec, i) => {
            const rStart = new Date(rec.start).getTime();
            const rEnd = new Date(rec.end).getTime();
            const left = pct(rStart - rangeStart.getTime());
            const width = pct(rEnd - rStart);
            const isSel = selectedRecording?.id === rec.id;

            return (
              <div
                key={rec.id || i}
                title={`Recording ${i + 1}: ${new Date(rec.start).toLocaleTimeString()} → ${new Date(rec.end).toLocaleTimeString()}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectRecording(rec);
                }}
                style={{
                  position: "absolute",
                  left: `${left}%`,
                  width: `${Math.max(width, 0.5)}%`,
                  top: 2,
                  bottom: 2,
                  borderRadius: 2,
                  background: isSel
                    ? CYAN
                    : rec.has_motion
                      ? "rgba(255,176,32,0.7)"
                      : "rgba(0,229,255,0.35)",
                  border: isSel ? `1px solid ${CYAN}` : "none",
                  boxShadow: isSel ? `0 0 6px ${CYAN}` : "none",
                  cursor: "pointer",
                  transition: "all 0.15s",
                }}
              />
            );
          })}

          {/* Hover playhead */}
          {hoverPct !== null && (
            <div
              style={{
                position: "absolute",
                left: `${hoverPct}%`,
                top: 0,
                bottom: 0,
                width: 1,
                background: "rgba(255,255,255,0.35)",
                pointerEvents: "none",
              }}
            />
          )}

          {/* Selected recording playhead */}
          {selectedRecording && (() => {
            const rStart = new Date(selectedRecording.start).getTime();
            const p = pct(rStart - rangeStart.getTime());
            return (
              <div
                style={{
                  position: "absolute",
                  left: `${p}%`,
                  top: 0,
                  bottom: 0,
                  width: 2,
                  background: CYAN,
                  boxShadow: `0 0 4px ${CYAN}`,
                  pointerEvents: "none",
                }}
              />
            );
          })()}
        </div>

        {/* Legend */}
        <div
          style={{
            display: "flex",
            gap: 14,
            marginTop: 6,
            alignItems: "center",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <div
              style={{
                width: 10,
                height: 6,
                borderRadius: 2,
                background: "rgba(0,229,255,0.35)",
              }}
            />
            <span style={{ fontSize: 9, color: theme.colors.textMuted }}>Recording</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <div
              style={{
                width: 10,
                height: 6,
                borderRadius: 2,
                background: "rgba(255,176,32,0.7)",
              }}
            />
            <span style={{ fontSize: 9, color: theme.colors.textMuted }}>Motion</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <div
              style={{
                width: 10,
                height: 6,
                borderRadius: 2,
                background: CYAN,
                boxShadow: `0 0 4px ${CYAN}`,
              }}
            />
            <span style={{ fontSize: 9, color: theme.colors.textMuted }}>Selected</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Recording Card ───────────────────────────────────────────────────────────

function RecordingCard({
  rec,
  index,
  isSelected,
  onClick,
  theme,
}: {
  rec: RecordingWithPlayback;
  index: number;
  isSelected: boolean;
  onClick: () => void;
  theme: any;
}) {
  const [hov, setHov] = useState(false);
  const { dateStr, startStr, endStr, duration, durationMs } = formatRecording(rec);
  const sizeFmt = formatFileSize(rec.size_mb);

  return (
    <button
      id={`recording-item-${index}`}
      onClick={onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        padding: "10px 10px 9px",
        borderRadius: 7,
        background: isSelected
          ? CYAN_DIM
          : hov
            ? "rgba(255,255,255,0.025)"
            : "transparent",
        border: `1px solid ${isSelected ? CYAN_BORDER : hov ? "rgba(255,255,255,0.08)" : theme.colors.border
          }`,
        cursor: "pointer",
        textAlign: "left",
        display: "flex",
        flexDirection: "column",
        gap: 5,
        transition: "all 0.15s ease",
        flexShrink: 0,
        width: "100%",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* Selected left-edge accent */}
      {isSelected && (
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            bottom: 0,
            width: 3,
            background: CYAN,
            borderRadius: "3px 0 0 3px",
          }}
        />
      )}

      {/* Row 1: index + time range */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 7,
          paddingLeft: isSelected ? 6 : 0,
        }}
      >
        {/* Index number */}
        <span
          style={{
            width: 18,
            height: 18,
            borderRadius: 4,
            background: isSelected ? "rgba(0,229,255,0.2)" : "rgba(255,255,255,0.06)",
            border: `1px solid ${isSelected ? CYAN_BORDER : theme.colors.border}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 9,
            fontWeight: 800,
            color: isSelected ? CYAN : theme.colors.textMuted,
            flexShrink: 0,
            fontFamily: "monospace",
          }}
        >
          {index + 1}
        </span>

        {/* Time range */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: isSelected ? CYAN : theme.colors.textPrimary,
              fontFamily: "monospace",
              letterSpacing: "0.02em",
            }}
          >
            {startStr}
          </span>
          <span
            style={{
              fontSize: 10,
              color: theme.colors.textMuted,
              margin: "0 4px",
            }}
          >
            →
          </span>
          <span
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: theme.colors.textSecondary,
              fontFamily: "monospace",
            }}
          >
            {endStr}
          </span>
        </div>

        {/* Loading spinner */}
        {rec.loading && (
          <Loader2
            size={12}
            color={CYAN}
            style={{ animation: "spin 1s linear infinite", flexShrink: 0 }}
          />
        )}
        {rec.error && (
          <AlertCircle size={12} color={RED} style={{ flexShrink: 0 }} />
        )}
      </div>

      {/* Row 2: date + badges */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 5,
          paddingLeft: isSelected ? 6 : 0,
          flexWrap: "wrap",
        }}
      >
        <span style={{ fontSize: 10, color: theme.colors.textMuted }}>
          {dateStr}
        </span>
        <span style={{ fontSize: 10, color: theme.colors.border }}>·</span>
        <span style={{ fontSize: 10, color: theme.colors.textMuted, fontFamily: "monospace" }}>
          {duration}
        </span>

        {rec.has_motion && (
          <Badge color={ORANGE} bg="rgba(255,176,32,0.1)" border="rgba(255,176,32,0.3)">
            <Zap size={7} />
            Motion
          </Badge>
        )}
        {rec.has_audio && (
          <Badge color="#38BDF8" bg="rgba(56,189,248,0.08)" border="rgba(56,189,248,0.25)">
            <Volume2 size={7} />
            Audio
          </Badge>
        )}
        {sizeFmt && (
          <Badge
            color={theme.colors.textMuted}
            bg="transparent"
            border={theme.colors.border}
          >
            <HardDrive size={7} />
            {sizeFmt}
          </Badge>
        )}
      </div>
    </button>
  );
}

// ─── Export Clip Modal (redesigned with step flow) ────────────────────────────

function resolveApiUrl(path: string): string {
  if (!path) return path;
  if (path.startsWith("http://") || path.startsWith("https://")) return path;

  const configuredBase = (import.meta as any).env?.VITE_API_BASE_URL as string | undefined;
  const base = configuredBase && configuredBase.trim().length > 0
    ? configuredBase
    : getApiBaseUrl();

  return `${base}${path.startsWith("/") ? "" : "/"}${path}`;
}

function ExportModal({
  open,
  onClose,
  recording,
  cameraId,
  cameraName,
  theme,
}: {
  open: boolean;
  onClose: () => void;
  recording: RecordingWithPlayback | null;
  cameraId: string;
  cameraName: string;
  theme: any;
}) {
  const [format, setFormat] = useState<"mp4">("mp4");
  const [status, setStatus] = useState<ExportStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [exportUrl, setExportUrl] = useState<string | null>(null);
  const [downloadStarted, setDownloadStarted] = useState(false);
  const [downloadingFile, setDownloadingFile] = useState(false);

  useEffect(() => {
    if (open) {
      setStatus("idle");
      setError(null);
      setExportUrl(null);
      setDownloadStarted(false);
      setDownloadingFile(false);
    }
  }, [open]);

  if (!open || !recording) return null;

  const startEpoch = new Date(recording.start).getTime();
  const rawEndEpoch = new Date(recording.end).getTime();
  // i2V enforces a maximum of 30 minutes (1800 seconds) per export clip
  const isOverMaxDuration = (rawEndEpoch - startEpoch) > 30 * 60 * 1000;
  const endEpoch = isOverMaxDuration ? startEpoch + 30 * 60 * 1000 : rawEndEpoch;
  const actualEndDate = new Date(endEpoch);

  const triggerDownload = async (url: string) => {
    setDownloadingFile(true);
    try {
      const fullUrl = resolveApiUrl(url);
      console.log("[ExportModal] Starting download from:", fullUrl);

      const response = await fetch(fullUrl, { credentials: "include" });
      if (!response.ok) {
        throw new Error(`Download failed: HTTP ${response.status}`);
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const safeName = cameraName.replace(/[^a-zA-Z0-9_\-]/g, "_");
      const filename = `export_${safeName}_${new Date().toISOString().slice(0, 10)}.mp4`;

      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);

      setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
      setDownloadStarted(true);
    } catch (err: any) {
      console.error("[ExportModal] Blob download failed, attempting window open:", err);
      const fullUrl = resolveApiUrl(url);
      window.open(fullUrl, "_blank");
    } finally {
      setDownloadingFile(false);
    }
  };

  const handleExport = async () => {
    setStatus("loading");
    setError(null);
    try {
      const { data } = await vmsCreateExport(cameraId, startEpoch, endEpoch, "mp4");

      if (data?.status === "failed") {
        setError(data.error || "Export failed on provider");
        setStatus("error");
        return;
      }

      const returnedUrl = data?.export_url || (data as any)?.ExportedVideoUrl || (data as any)?.url;

      if (returnedUrl) {
        setExportUrl(returnedUrl);
        setStatus("success");
        await triggerDownload(returnedUrl);
        return;
      }

      if (data?.status === "completed") {
        setStatus("success");
        setDownloadStarted(true);
      } else {
        setStatus("success");
      }
    } catch (err: any) {
      const msg =
        err?.response?.data?.detail ||
        (err instanceof Error ? err.message : "Export failed");
      setError(msg);
      setStatus("error");
    }
  };

  const { dateStr, startStr, endStr, duration } = formatRecording(recording);
  const displayEndStr = isOverMaxDuration
    ? actualEndDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true })
    : endStr;

  const formatMeta: Record<string, { label: string; desc: string }> = {
    mp4: { label: "MP4", desc: "H.264/AAC · Best compatibility" },
  };

  const steps = ["Configure", "Export", "Download"];
  const stepIndex = status === "idle" || status === "error" ? 0 : status === "loading" ? 1 : 2;

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={status !== "loading" ? onClose : undefined}
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0,0,0,0.72)",
          zIndex: 8000,
          backdropFilter: "blur(4px)",
        }}
      />

      {/* Modal */}
      <div
        style={{
          position: "fixed",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          zIndex: 8001,
          width: 480,
          background: theme.colors.surface,
          border: `1px solid ${theme.colors.border}`,
          borderRadius: 14,
          overflow: "hidden",
          boxShadow:
            "0 40px 80px rgba(0,0,0,0.65), 0 0 0 1px rgba(0,229,255,0.08), inset 0 1px 0 rgba(255,255,255,0.04)",
        }}
      >
        {/* Top accent stripe */}
        <div
          style={{
            height: 3,
            background: "linear-gradient(90deg, transparent 0%, #00E5FF 50%, transparent 100%)",
          }}
        />

        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "14px 20px 12px",
            borderBottom: `1px solid ${theme.colors.border}`,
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
              }}
            >
              <Download size={15} color={CYAN} />
            </div>
            <div>
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 700,
                  color: theme.colors.textPrimary,
                  lineHeight: 1.2,
                }}
              >
                Export Clip
              </div>
              <div style={{ fontSize: 10, color: theme.colors.textMuted, marginTop: 1 }}>
                {cameraName}
              </div>
            </div>
          </div>

          {/* Step indicator */}
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginRight: 40 }}>
            {steps.map((s, i) => (
              <div key={s} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <div
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: "50%",
                    background:
                      i < stepIndex
                        ? CYAN_DIM
                        : i === stepIndex
                          ? CYAN
                          : "transparent",
                    border: `1px solid ${i <= stepIndex ? CYAN_BORDER : theme.colors.border
                      }`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 9,
                    fontWeight: 800,
                    color: i === stepIndex ? "#000" : i < stepIndex ? CYAN : theme.colors.textMuted,
                  }}
                >
                  {i < stepIndex ? "✓" : i + 1}
                </div>
                {i < steps.length - 1 && (
                  <div
                    style={{
                      width: 14,
                      height: 1,
                      background: i < stepIndex ? CYAN : theme.colors.border,
                    }}
                  />
                )}
              </div>
            ))}
          </div>

          <ToolBtn
            icon={<X size={14} />}
            label="Close"
            onClick={status !== "loading" ? onClose : undefined}
            size={28}
          />
        </div>

        {/* Body */}
        <div style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: 14 }}>

          {/* Source clip info */}
          <div
            style={{
              padding: "11px 14px",
              background: "rgba(0,229,255,0.04)",
              border: `1px solid ${CYAN_BORDER}`,
              borderRadius: 8,
              display: "flex",
              alignItems: "center",
              gap: 12,
            }}
          >
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                background: CYAN_DIM,
                border: `1px solid ${CYAN_BORDER}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Film size={16} color={CYAN} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: theme.colors.textPrimary,
                  fontFamily: "monospace",
                }}
              >
                {startStr} → {displayEndStr}
              </div>
              <div style={{ fontSize: 10, color: isOverMaxDuration ? "#FFB020" : theme.colors.textMuted, marginTop: 2 }}>
                {dateStr} · {isOverMaxDuration ? "30m 0s (Max 30m clip limit)" : duration} · {cameraName}
              </div>
            </div>
            <Badge color={CYAN} bg={CYAN_DIM} border={CYAN_BORDER}>
              <Tag size={8} />
              Source
            </Badge>
          </div>

          {/* Format selector */}
          <div>
            <SectionLabel>Export Format</SectionLabel>
            <div style={{ display: "flex", gap: 8 }}>
              {(["mp4"] as const).map((f) => {
                const meta = formatMeta[f];
                const isSel = format === f;
                return (
                  <button
                    key={f}
                    onClick={() => setFormat(f)}
                    style={{
                      flex: 1,
                      padding: "10px 8px",
                      borderRadius: 8,
                      background: isSel ? CYAN_DIM : "rgba(255,255,255,0.02)",
                      border: `1px solid ${isSel ? CYAN_BORDER : theme.colors.border}`,
                      color: isSel ? CYAN : theme.colors.textSecondary,
                      cursor: "pointer",
                      textAlign: "left",
                      transition: "all 0.15s",
                      position: "relative",
                      overflow: "hidden",
                    }}
                  >
                    {isSel && (
                      <div
                        style={{
                          position: "absolute",
                          top: 4,
                          right: 4,
                          width: 6,
                          height: 6,
                          borderRadius: "50%",
                          background: CYAN,
                        }}
                      />
                    )}
                    <div style={{ fontSize: 13, fontWeight: 800 }}>{meta.label}</div>
                    <div
                      style={{
                        fontSize: 9,
                        color: isSel ? "rgba(0,229,255,0.7)" : theme.colors.textMuted,
                        marginTop: 3,
                        lineHeight: 1.3,
                      }}
                    >
                      {meta.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Status feedback */}
          {status === "error" && error && (
            <div
              style={{
                padding: "10px 13px",
                background: "rgba(255,59,59,0.07)",
                border: "1px solid rgba(255,59,59,0.25)",
                borderRadius: 8,
                fontSize: 12,
                color: "#FF6B6B",
                display: "flex",
                alignItems: "center",
                gap: 9,
              }}
            >
              <AlertCircle size={14} style={{ flexShrink: 0 }} />
              {error}
            </div>
          )}

          {status === "success" && (
            <div
              style={{
                padding: "14px 16px",
                background: "rgba(0,255,156,0.06)",
                border: "1px solid rgba(0,255,156,0.2)",
                borderRadius: 8,
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 9,
                  fontSize: 13,
                  fontWeight: 600,
                  color: GREEN,
                }}
              >
                <CheckCircle2 size={16} />
                {downloadStarted ? "Download started" : "Export queued successfully"}
              </div>
              <div style={{ fontSize: 11, color: theme.colors.textMuted }}>
                {downloadStarted
                  ? "Your recording is being downloaded. Check your browser's download manager."
                  : "Your clip is being processed. It will appear in your exports once ready."}
              </div>
              {exportUrl && (
                <button
                  onClick={() => triggerDownload(exportUrl)}
                  disabled={downloadingFile}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 7,
                    color: "#051111",
                    background: CYAN,
                    fontSize: 12,
                    fontWeight: 700,
                    border: "none",
                    borderRadius: 6,
                    padding: "8px 14px",
                    marginTop: 4,
                    cursor: downloadingFile ? "wait" : "pointer",
                    width: "fit-content",
                  }}
                >
                  {downloadingFile ? (
                    <>
                      <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} />
                      Downloading MP4 File…
                    </>
                  ) : (
                    <>
                      <Download size={14} />
                      Download MP4 File
                    </>
                  )}
                </button>
              )}
            </div>
          )}

          {status === "loading" && (
            <div
              style={{
                padding: "14px 16px",
                background: CYAN_DIM,
                border: `1px solid ${CYAN_BORDER}`,
                borderRadius: 8,
                display: "flex",
                alignItems: "center",
                gap: 12,
                fontSize: 12,
                color: CYAN,
              }}
            >
              <Loader2 size={16} style={{ animation: "spin 1s linear infinite", flexShrink: 0 }} />
              <div>
                <div style={{ fontWeight: 700 }}>Processing export…</div>
                <div style={{ fontSize: 10, color: "rgba(0,229,255,0.6)", marginTop: 2 }}>
                  This may take a few moments
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            display: "flex",
            gap: 8,
            padding: "12px 20px 16px",
            borderTop: `1px solid ${theme.colors.border}`,
          }}
        >
          <button
            onClick={status !== "loading" ? onClose : undefined}
            style={{
              flex: 1,
              padding: "9px 0",
              borderRadius: 7,
              background: "transparent",
              border: `1px solid ${theme.colors.border}`,
              color: theme.colors.textSecondary,
              fontSize: 12,
              fontWeight: 600,
              cursor: status === "loading" ? "not-allowed" : "pointer",
              opacity: status === "loading" ? 0.4 : 1,
              fontFamily: "inherit",
            }}
          >
            {status === "success" ? "Close" : "Cancel"}
          </button>

          {status === "success" && exportUrl ? (
            <button
              onClick={() => triggerDownload(exportUrl)}
              disabled={downloadingFile}
              style={{
                flex: 2,
                padding: "9px 0",
                borderRadius: 7,
                background: CYAN_DIM,
                border: `1px solid ${CYAN_BORDER}`,
                color: CYAN,
                fontSize: 12,
                fontWeight: 700,
                cursor: downloadingFile ? "wait" : "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 7,
                fontFamily: "inherit",
              }}
            >
              {downloadingFile ? (
                <>
                  <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} />
                  Downloading…
                </>
              ) : (
                <>
                  <Download size={14} />
                  Download MP4
                </>
              )}
            </button>
          ) : status !== "success" ? (
            <button
              onClick={status === "loading" ? undefined : handleExport}
              style={{
                flex: 2,
                padding: "9px 0",
                borderRadius: 7,
                background: status === "loading" ? "rgba(0,229,255,0.06)" : CYAN_DIM,
                border: `1px solid ${CYAN_BORDER}`,
                color: CYAN,
                fontSize: 12,
                fontWeight: 700,
                cursor: status === "loading" ? "wait" : "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 7,
                transition: "all 0.15s",
                fontFamily: "inherit",
                letterSpacing: "0.03em",
              }}
            >
              {status === "loading" ? (
                <>
                  <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} />
                  Exporting…
                </>
              ) : (
                <>
                  <Download size={14} />
                  Start Export
                </>
              )}
            </button>
          ) : null}
        </div>
      </div>
    </>
  );
}

// ─── Panel collapse button ────────────────────────────────────────────────────

function CollapseBtn({
  collapsed,
  onToggle,
  direction,
  theme,
}: {
  collapsed: boolean;
  onToggle: () => void;
  direction: "left" | "right";
  theme: any;
}) {
  const [hov, setHov] = useState(false);
  const icon =
    direction === "left"
      ? collapsed
        ? <ChevronRight size={12} />
        : <ChevronLeft size={12} />
      : collapsed
        ? <ChevronLeft size={12} />
        : <ChevronRight size={12} />;

  return (
    <button
      onClick={onToggle}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      title={collapsed ? "Expand panel" : "Collapse panel"}
      style={{
        width: 20,
        height: 40,
        borderRadius: direction === "left" ? "0 5px 5px 0" : "5px 0 0 5px",
        background: hov ? "rgba(0,229,255,0.1)" : theme.colors.surfaceAlt,
        border: `1px solid ${hov ? CYAN_BORDER : theme.colors.border}`,
        borderLeft: direction === "right" ? undefined : "none",
        borderRight: direction === "left" ? undefined : "none",
        color: hov ? CYAN : theme.colors.textMuted,
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        transition: "all 0.2s ease",
        flexShrink: 0,
        alignSelf: "center",
      }}
    >
      {icon}
    </button>
  );
}

// ─── Main Page Component ──────────────────────────────────────────────────────

export default function PlaybackPage() {
  const { theme } = useTheme();

  // ── Existing state (preserved exactly) ──────────────────────────────────────
  const [cameras, setCameras] = useState<VMSCamera[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>("");
  const [recordings, setRecordings] = useState<RecordingWithPlayback[]>([]);
  const [selectedRecording, setSelectedRecording] =
    useState<RecordingWithPlayback | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState("00:00");
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [endTime, setEndTime] = useState(new Date().toISOString().slice(11, 16));
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  // ── New UI state ─────────────────────────────────────────────────────────────
  const [showExportModal, setShowExportModal] = useState(false);
  const [showBookmarkModal, setShowBookmarkModal] = useState(false);
  const [bookmarkInitialTime, setBookmarkInitialTime] = useState<Date | undefined>(undefined);
  const [currentPlayheadTime, setCurrentPlayheadTime] = useState<Date>(new Date());
  const { capture: captureSnapshot, setDirectSnapshot, snapshot, reset: resetSnapshot } = useSnapshot();
  const [snapshotLoading, setSnapshotLoading] = useState(false);
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const currentSpeedRef = useRef<number>(1);

  // ── Load cameras with store synchronization ────────────────────────────────────────
  useEffect(() => {
    const fetchCameras = async () => {
      try {
        const storeCameras = useVmsStore.getState().cameras;
        if (storeCameras.length > 0 && cameras.length === 0) {
          setCameras(storeCameras);
        }
        const { data } = await vmsCameras();
        setCameras(data);
        useVmsStore.getState().setCameras(data);

        const storeCam =
          useVmsStore.getState().playbackCameraId ||
          useVmsStore.getState().selectedCameraId;
        const targetId = storeCam;
        if (targetId && data.some((c) => c.id === targetId)) {
          setSelectedCameraId(targetId);
        } else if (data.length > 0 && !selectedCameraId) {
          setSelectedCameraId(data[0].id);
        }
      } catch (err) {
        console.error("Failed to load cameras:", err);
        setError("Failed to load cameras");
      }
    };
    fetchCameras();
  }, []);

  // ── Load playback URL (preserved exactly) ───────────────────────────────────
  const loadPlayback = useCallback(
    async (recording: RecordingWithPlayback, speed?: number) => {
      const activeCamId = recording.camera_id || selectedCameraId;
      if (!activeCamId) return;
      setSelectedRecording({ ...recording, loading: true, error: undefined });
      setPlaybackError(null);

      try {
        const activeSpeed = speed ?? currentSpeedRef.current;
        console.log("[PlaybackPage] Requesting playback:", {
          cameraId: activeCamId,
          start: recording.start,
          end: recording.end,
          speed: activeSpeed,
        });
        const { data } = await vmsPlaybackUrl(activeCamId, recording.start, recording.end, activeSpeed);
        console.log("[PlaybackPage] Playback response:", data);

        const recordingWithUrl: RecordingWithPlayback = {
          ...recording,
          playbackUrl: data.playback_url || (data.protocol === "WebRTC" ? "webrtc" : ""),
          playbackData: data,
          metadata: {
            sessionId: typeof data.session_id === "number" ? data.session_id : undefined,
            seekTimeSeconds: data.seek_time_seconds,
            durationMinutes: data.duration_minutes,
          },
          loading: false,
        };
        setSelectedRecording(recordingWithUrl);
        setPlaybackError(null);
      } catch (err: any) {
        const errorMsg =
          err?.response?.data?.detail ||
          (err instanceof Error ? err.message : "Failed to load playback URL");
        setSelectedRecording({ ...recording, loading: false, error: errorMsg });
        setPlaybackError(errorMsg);
        console.error("Playback URL fetch error:", err);
      }
    },
    [selectedCameraId],
  );

  // ── Consume Bookmark Playback target from store ──────────────────────────────
  const playbackTargetBookmark = useVmsStore((s) => s.playbackTargetBookmark);

  useEffect(() => {
    if (!playbackTargetBookmark) return;
    const { cameraId, time, start, end, header, source } = playbackTargetBookmark;

    // From an alert: show the whole start–end window on the timeline and begin
    // playing at the alert time, so the play marker sits on the alert.
    if (source === "alert" && start && end) {
      const targetDt = new Date(time);
      const startDt = new Date(start);
      const endDt = new Date(end);
      const pad = (n: number) => String(n).padStart(2, "0");
      // Local date/time: the page reads its inputs as local time.
      const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

      setSelectedCameraId(cameraId);
      useVmsStore.getState().openPlayback(cameraId);
      setStartDate(localDate(startDt));
      setStartTime(localTime(startDt));
      setEndDate(localDate(endDt));
      setEndTime(localTime(endDt));
      setCurrentPlayheadTime(targetDt);
      setBookmarkInitialTime(targetDt);

      // Recordings list for the window (right panel); playback itself starts at the alert.
      setRecordings([]);
      vmsRecordings(
        cameraId,
        `${localDate(startDt)}T${localTime(startDt)}`,
        `${localDate(endDt)}T${localTime(endDt)}`
      )
        .then(({ data }) => setRecordings(Array.isArray(data) ? data : []))
        .catch((err) => console.error("[PlaybackPage] Alert window recordings fetch error:", err));

      loadPlayback({
        id: `alert-${targetDt.getTime()}`,
        camera_id: cameraId,
        start: targetDt.toISOString(),
        end: endDt.toISOString(),
      });
      if (header) {
        toast.success(`Playing alert: ${header}`);
      }
      useVmsStore.getState().setPlaybackTargetBookmark(null);
      return;
    }

    console.log("[PlaybackPage] Opening bookmark playback target:", playbackTargetBookmark);

    // 1. Select camera
    setSelectedCameraId(cameraId);
    useVmsStore.getState().openPlayback(cameraId);

    // 2. Set playhead and date/time range
    const targetDt = new Date(time);
    const startDt = start ? new Date(start) : new Date(targetDt.getTime() - 15000);
    const endDt = end ? new Date(end) : new Date(targetDt.getTime() + 15000);

    setCurrentPlayheadTime(targetDt);
    setBookmarkInitialTime(targetDt);

    // Set date and time inputs to cover the bookmark
    setStartDate(startDt.toISOString().slice(0, 10));
    setStartTime(startDt.toTimeString().slice(0, 5));
    setEndDate(endDt.toISOString().slice(0, 10));
    setEndTime(endDt.toTimeString().slice(0, 5));

    // 3. Load playback for the bookmark
    const bmRec: RecordingWithPlayback = {
      id: `bookmark-${Date.now()}`,
      camera_id: cameraId,
      start: startDt.toISOString(),
      end: endDt.toISOString(),
    };
    loadPlayback(bmRec);

    if (header) {
      toast.success(`Playing bookmark: ${header}`);
    }

    // 4. Clear target so it doesn't re-trigger
    useVmsStore.getState().setPlaybackTargetBookmark(null);
  }, [playbackTargetBookmark, loadPlayback]);

  // ── Fetch recordings ────────────────────────────────────
  const fetchRecordings = useCallback(async () => {
    if (!selectedCameraId) {
      setError("Please select a camera");
      return;
    }
    setLoading(true);
    setError(null);
    setRecordings([]);
    setSelectedRecording(null);
    setPlaybackError(null);

    try {
      const sTime = startTime.length === 5 ? `${startTime}:00` : startTime;
      const eTime = endTime.length === 5 ? `${endTime}:00` : endTime;
      const startDateTime = `${startDate}T${sTime}`;
      const endDateTime = `${endDate}T${eTime}`;

      console.log("[PlaybackPage] Fetching recordings:", {
        cameraId: selectedCameraId,
        start: startDateTime,
        end: endDateTime,
      });

      const { data } = await vmsRecordings(selectedCameraId, startDateTime, endDateTime);
      const recordingsData = Array.isArray(data) ? data : [];
      setRecordings(recordingsData);

      if (recordingsData.length > 0) {
        setSelectedRecording(recordingsData[0]);
        loadPlayback(recordingsData[0]);
      } else {
        const timeRangeRec: RecordingWithPlayback = {
          id: `range-${startDateTime}`,
          camera_id: selectedCameraId,
          start: startDateTime,
          end: endDateTime,
        };
        loadPlayback(timeRangeRec);
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : "Failed to fetch recordings";
      setError(errorMsg);
      console.error("Recording fetch error:", err);
    } finally {
      setLoading(false);
    }
  }, [selectedCameraId, startDate, startTime, endDate, endTime, loadPlayback]);

  const handleSeekRequested = useCallback(
    (newTime: Date) => {
      if (!selectedRecording) return;
      loadPlayback({
        ...selectedRecording,
        start: newTime.toISOString(),
      }, currentSpeedRef.current);
    },
    [selectedRecording, loadPlayback]
  );

  const handleSpeedRequested = useCallback(
    (speed: number) => {
      if (!selectedRecording) return;
      currentSpeedRef.current = speed;
      loadPlayback(selectedRecording, speed);
    },
    [selectedRecording, loadPlayback]
  );

  const handleReturnToLive = useCallback(() => {
    useVmsStore.getState().setActiveMode("live");
  }, []);

  // IMPORTANT: These must be stable useCallback refs - NOT inline arrows at the JSX call site.
  // Inline arrows create new function references on every render, which causes the PlaybackPlayer
  // useEffect([..., initMpegtsPlayer]) to fire on every timeupdate event, re-initializing the
  // mpegts player in a tight loop and producing the "constant refresh / black screen" symptom.
  const handlePlaybackError = useCallback((err: string) => {
    setPlaybackError(err);
  }, []);

  const handleTimeUpdate = useCallback((t: Date) => {
    setCurrentPlayheadTime(t);
  }, []);

  const handlePlayBookmark = useCallback(
    (bookmark: VMSBookmark) => {
      const targetCamId = bookmark.camera_id || selectedCameraId;
      if (targetCamId && targetCamId !== selectedCameraId) {
        setSelectedCameraId(targetCamId);
      }
      const triggerTime = bookmark.time_triggered || bookmark.time_begin;
      const trigMs = new Date(triggerTime).getTime();
      const endIso =
        bookmark.time_end && new Date(bookmark.time_end).getTime() > trigMs
          ? bookmark.time_end
          : new Date(trigMs + 3600000).toISOString();

      const bmRec: RecordingWithPlayback = {
        id: `bookmark-${bookmark.id}`,
        camera_id: targetCamId,
        start: triggerTime,
        end: endIso,
      };
      loadPlayback(bmRec);
      setShowBookmarkModal(false);
      toast.success(`Playing bookmark: ${bookmark.header}`);
    },
    [selectedCameraId, loadPlayback]
  );

  // ── Derived state (preserved exactly) ───────────────────────────────────────
  const selectedCamera = useMemo(
    () => cameras.find((c) => c.id === selectedCameraId),
    [cameras, selectedCameraId],
  );

  const isValidDateRange = useMemo(() => {
    const sTime = startTime.length === 5 ? `${startTime}:00` : startTime;
    const eTime = endTime.length === 5 ? `${endTime}:00` : endTime;
    const startDt = new Date(`${startDate}T${sTime}`);
    const endDt = new Date(`${endDate}T${eTime}`);
    const startMs = startDt.getTime();
    const endMs = endDt.getTime();
    console.log("[Validation]", {
      startDate, startTime, endDate, endTime,
      constructedStart: startDt.toISOString(),
      constructedEnd: endDt.toISOString(),
      startMs, endMs, valid: endMs > startMs,
    });
    return !isNaN(startMs) && !isNaN(endMs) && endMs > startMs;
  }, [startDate, startTime, endDate, endTime]);

  // Timeline range: based on selected Start Date/Time and End Date/Time
  const timelineStart = useMemo(() => {
    const sTime = startTime.length === 5 ? `${startTime}:00` : startTime;
    return new Date(`${startDate}T${sTime}`);
  }, [startDate, startTime]);

  const timelineEnd = useMemo(() => {
    const eTime = endTime.length === 5 ? `${endTime}:00` : endTime;
    return new Date(`${endDate}T${eTime}`);
  }, [endDate, endTime]);

  // ── Snapshot handler ─────────────────────────────────────────────────────────
  const handleSnapshot = useCallback(async (directSnap?: SnapshotResult) => {
    if (directSnap && directSnap.url) {
      setDirectSnapshot(directSnap);
      return;
    }
    if (!selectedCameraId || snapshotLoading) return;
    setSnapshotLoading(true);
    try {
      // First try to grab frame from any active video element on page
      const videoEl = document.querySelector('video') as HTMLVideoElement | null;
      if (videoEl && videoEl.readyState >= 2) {
        const snap = captureFrameFromVideo(
          videoEl,
          selectedCamera?.name,
          selectedCameraId,
          currentPlayheadTime
        );
        if (snap) {
          setDirectSnapshot(snap);
          return;
        }
      }
      await captureSnapshot(selectedCameraId, selectedCamera?.name);
    } finally {
      setSnapshotLoading(false);
    }
  }, [selectedCameraId, selectedCamera, captureSnapshot, setDirectSnapshot, currentPlayheadTime, snapshotLoading]);

  // ─────────────────────────────────────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────────────────────────────────────

  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      {/* ── Sub-bar with Camera active badge and expand button ──────────────── */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "flex-end",
          padding: "4px 14px",
          borderBottom: `1px solid ${theme.colors.border}`,
          background: theme.colors.surface,
          flexShrink: 0,
          gap: 8,
          minHeight: 32,
        }}
      >
        {selectedRecording?.playbackUrl && selectedCamera && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "2px 8px",
              background: CYAN_DIM,
              border: `1px solid ${CYAN_BORDER}`,
              borderRadius: 4,
              fontSize: 10,
              color: CYAN,
            }}
          >
            <div
              style={{
                width: 5,
                height: 5,
                borderRadius: "50%",
                background: CYAN,
                animation: "pulse 2s ease-in-out infinite",
              }}
            />
            <span style={{ fontWeight: 600 }}>{selectedCamera.name}</span>
            <span style={{ opacity: 0.6 }}>· Playback Active</span>
          </div>
        )}

        <ToolBtn
          icon={<Maximize2 size={12} />}
          label="Expand video (collapse panels)"
          onClick={() => {
            setLeftCollapsed(true);
            setRightCollapsed(true);
          }}
          size={26}
        />
      </div>

      {/* ── 3-Column Body ────────────────────────────────────────────────── */}
      <div
        style={{
          flex: 1,
          display: "flex",
          minHeight: 0,
          gap: 0,
        }}
      >
        {/* ─ LEFT PANEL ─────────────────────────────────────────────────── */}
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            transition: "width 0.25s cubic-bezier(0.4, 0, 0.2, 1)",
            width: leftCollapsed ? 0 : 262,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: 262,
              minWidth: 262,
              display: "flex",
              flexDirection: "column",
              borderRight: `1px solid ${theme.colors.border}`,
              background: theme.colors.surface,
              overflow: "hidden",
            }}
          >
            {/* Panel header */}
            <div
              style={{
                padding: "9px 12px",
                borderBottom: `1px solid ${theme.colors.border}`,
                background: theme.colors.surfaceAlt,
                display: "flex",
                alignItems: "center",
                gap: 7,
                flexShrink: 0,
              }}
            >
              {/* <Search size={12} color={CYAN} />
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      letterSpacing: "0.09em",
                      color: theme.colors.textMuted,
                      textTransform: "uppercase",
                      flex: 1,
                    }}
                  >
                    Search
                  </span> */}
            </div>

            {/* Scrollable body */}
            <div
              style={{
                flex: 1,
                overflowY: "auto",
                padding: "12px",
                display: "flex",
                flexDirection: "column",
                gap: 13,
              }}
            >
              {/* Camera selector */}
              <div>
                <SectionLabel>Camera</SectionLabel>
                <select
                  id="playback-camera-select"
                  value={selectedCameraId}
                  onChange={(e) => {
                    setSelectedCameraId(e.target.value);
                    useVmsStore.getState().setSelectedCameraId(e.target.value);
                    useVmsStore.getState().openPlayback(e.target.value);
                    setRecordings([]);
                    setSelectedRecording(null);
                    setError(null);
                  }}
                  style={{ ...inputStyle(theme), cursor: "pointer" }}
                >
                  <option value="">Select camera…</option>
                  {cameras.map((cam) => (
                    <option key={cam.id} value={cam.id}>
                      {cam.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Divider */}
              <div style={{ height: 1, background: theme.colors.border, margin: "0 -2px" }} />

              {/* Date & Time range */}
              <div>
                <SectionLabel>Date &amp; Time Range</SectionLabel>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {/* Start */}
                  <div>
                    <div
                      style={{
                        fontSize: 9,
                        color: theme.colors.textMuted,
                        marginBottom: 4,
                        display: "flex",
                        alignItems: "center",
                        gap: 3,
                        letterSpacing: "0.05em",
                        textTransform: "uppercase",
                      }}
                    >
                      <Calendar size={9} />
                      Start
                    </div>
                    <div style={{ display: "flex", gap: 5 }}>
                      <input
                        id="playback-start-date"
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        onClick={(e) => (e.target as HTMLInputElement).showPicker?.()}
                        style={{ ...inputStyle(theme), flex: 1 }}
                      />
                      <input
                        id="playback-start-time"
                        type="time"
                        value={startTime}
                        step="1"
                        onChange={(e) => setStartTime(e.target.value)}
                        onClick={(e) => (e.target as HTMLInputElement).showPicker?.()}
                        style={{ ...inputStyle(theme), flex: 1 }}
                      />
                    </div>
                  </div>
                  {/* End */}
                  <div>
                    <div
                      style={{
                        fontSize: 9,
                        color: theme.colors.textMuted,
                        marginBottom: 4,
                        display: "flex",
                        alignItems: "center",
                        gap: 3,
                        letterSpacing: "0.05em",
                        textTransform: "uppercase",
                      }}
                    >
                      <Clock size={9} />
                      End
                    </div>
                    <div style={{ display: "flex", gap: 5 }}>
                      <input
                        id="playback-end-date"
                        type="date"
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        onClick={(e) => (e.target as HTMLInputElement).showPicker?.()}
                        style={{ ...inputStyle(theme), flex: 1 }}
                      />
                      <input
                        id="playback-end-time"
                        type="time"
                        value={endTime}
                        step="1"
                        onChange={(e) => setEndTime(e.target.value)}
                        onClick={(e) => (e.target as HTMLInputElement).showPicker?.()}
                        style={{ ...inputStyle(theme), flex: 1 }}
                      />
                    </div>
                  </div>
                </div>

                {/* Validation error */}
                {!isValidDateRange && (
                  <div
                    style={{
                      marginTop: 8,
                      padding: "7px 10px",
                      background: "rgba(255,59,59,0.07)",
                      border: "1px solid rgba(255,59,59,0.22)",
                      borderRadius: 6,
                      fontSize: 11,
                      color: "#FF6B6B",
                      display: "flex",
                      alignItems: "center",
                      gap: 7,
                    }}
                  >
                    <AlertCircle size={11} />
                    End time must be after start time
                  </div>
                )}
              </div>

              {/* Fetch Button */}
              <button
                id="playback-fetch-btn"
                onClick={fetchRecordings}
                disabled={!selectedCameraId || !isValidDateRange || loading}
                style={{
                  padding: "9px 14px",
                  borderRadius: 7,
                  background:
                    isValidDateRange && selectedCameraId ? CYAN_DIM : "rgba(100,100,100,0.05)",
                  border: `1px solid ${isValidDateRange && selectedCameraId ? CYAN_BORDER : theme.colors.border
                    }`,
                  color:
                    isValidDateRange && selectedCameraId ? CYAN : theme.colors.textMuted,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor:
                    isValidDateRange && selectedCameraId && !loading ? "pointer" : "not-allowed",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 7,
                  transition: "all 0.2s",
                  letterSpacing: "0.04em",
                  fontFamily: "inherit",
                }}
              >
                {loading ? (
                  <RefreshCw size={12} style={{ animation: "spin 1s linear infinite" }} />
                ) : (
                  <Search size={12} />
                )}
                {loading ? "Searching…" : "Fetch Recordings"}
              </button>

              {/* Camera info card */}
              {selectedCamera && (
                <div
                  style={{
                    padding: "9px 11px",
                    background: theme.colors.surfaceAlt,
                    borderRadius: 7,
                    border: `1px solid ${theme.colors.border}`,
                  }}
                >
                  <SectionLabel>Camera Info</SectionLabel>
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: theme.colors.textPrimary,
                      marginBottom: 5,
                    }}
                  >
                    {selectedCamera.name}
                  </div>
                  {selectedCamera.location && (
                    <div
                      style={{ fontSize: 10, color: theme.colors.textMuted, marginBottom: 6 }}
                    >
                      {selectedCamera.location}
                    </div>
                  )}
                  <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                    <Badge
                      color={selectedCamera.status === "online" ? GREEN : "#FF6B6B"}
                      bg={
                        selectedCamera.status === "online"
                          ? "rgba(0,255,156,0.08)"
                          : "rgba(255,59,59,0.08)"
                      }
                      border={
                        selectedCamera.status === "online"
                          ? "rgba(0,255,156,0.25)"
                          : "rgba(255,59,59,0.25)"
                      }
                    >
                      {selectedCamera.status}
                    </Badge>
                    {selectedCamera.recording && (
                      <Badge color="#FF6B6B" bg="rgba(255,59,59,0.08)" border="rgba(255,59,59,0.25)">
                        ● REC
                      </Badge>
                    )}
                    {selectedCamera.is_ptz && (
                      <Badge color="#38BDF8" bg="rgba(56,189,248,0.08)" border="rgba(56,189,248,0.22)">
                        PTZ
                      </Badge>
                    )}
                    {selectedCamera.codec && (
                      <Badge
                        color={theme.colors.textMuted}
                        bg="transparent"
                        border={theme.colors.border}
                      >
                        {selectedCamera.codec}
                      </Badge>
                    )}
                  </div>
                </div>
              )}

              {/* Empty state nudge */}
              {!loading && recordings.length === 0 && selectedCameraId && !error && (
                <div
                  style={{
                    padding: "10px 8px",
                    textAlign: "center",
                    color: theme.colors.textMuted,
                    fontSize: 11,
                    lineHeight: 1.5,
                  }}
                >
                  Set a date range and click{" "}
                  <strong style={{ color: theme.colors.textSecondary }}>
                    Fetch Recordings
                  </strong>
                </div>
              )}
              {!selectedCameraId && (
                <div
                  style={{
                    padding: "10px 8px",
                    textAlign: "center",
                    color: theme.colors.textMuted,
                    fontSize: 11,
                  }}
                >
                  Select a camera to begin
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Left collapse tab */}
        <CollapseBtn
          collapsed={leftCollapsed}
          onToggle={() => setLeftCollapsed((v) => !v)}
          direction="left"
          theme={theme}
        />

        {/* ─ CENTER AREA ────────────────────────────────────────────────── */}
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            minWidth: 0,
            overflow: "hidden",
            padding: "10px 10px",
            gap: 8,
          }}
        >
          {/* Camera title + quick actions row */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexShrink: 0,
              minHeight: 30,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Film size={14} color={CYAN} />
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  color: theme.colors.textPrimary,
                }}
              >
                {selectedCamera ? selectedCamera.name : "Playback"}
              </span>
              {selectedRecording?.playbackUrl && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    paddingLeft: 8,
                    borderLeft: `1px solid ${theme.colors.border}`,
                    marginLeft: 2,
                  }}
                >
                  <span
                    style={{
                      fontSize: 11,
                      color: theme.colors.textMuted,
                      fontFamily: "monospace",
                    }}
                  >
                    {new Date(selectedRecording.start).toLocaleString([], {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}{" "}
                    →{" "}
                    {new Date(selectedRecording.end).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>

                  {/* Live Playhead Timestamp Badge */}
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 11,
                      fontWeight: 700,
                      fontFamily: "monospace",
                      color: CYAN,
                      background: CYAN_DIM,
                      border: `1px solid ${CYAN_BORDER}`,
                      borderRadius: 4,
                      padding: "1px 6px",
                    }}
                    title="Milestone Recorded Playback Position"
                  >
                    <Clock size={11} color={CYAN} />
                    {currentPlayheadTime.toLocaleDateString([], {
                      year: "numeric",
                      month: "2-digit",
                      day: "2-digit",
                    })}{" "}
                    {currentPlayheadTime.toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                      hour12: false,
                    })}
                  </span>
                </div>
              )}
            </div>

            {/* Top-right action cluster */}
            <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
              {/* Snapshot */}
              <ToolBtn
                icon={
                  snapshotLoading ? (
                    <Loader2 size={13} style={{ animation: "spin 1s linear infinite" }} />
                  ) : (
                    <Camera size={13} />
                  )
                }
                label="Capture Snapshot"
                onClick={handleSnapshot}
                disabled={!selectedCameraId || snapshotLoading}
                active={snapshotLoading}
              />

              {/* Bookmark */}
              <ToolBtn
                icon={<Bookmark size={13} />}
                label={
                  selectedCamera?.provider?.toLowerCase() === "i2v"
                    ? "Bookmarks (Milestone only — unavailable for i2V)"
                    : "Bookmark Current Moment"
                }
                onClick={() => {
                  if (!selectedCameraId) return;
                  setBookmarkInitialTime(currentPlayheadTime || new Date());
                  setShowBookmarkModal(true);
                }}
                disabled={!selectedCameraId || selectedCamera?.provider?.toLowerCase() === "i2v"}
              />

              {/* Export Clip */}
              <ToolLabelBtn
                icon={<Download size={12} />}
                label="Export Clip"
                onClick={() => setShowExportModal(true)}
                disabled={!selectedRecording?.playbackUrl}
                variant="primary"
              />
            </div>
          </div>

          {/* Video Player */}
          <div
            style={{
              flex: 1,
              background: "#000",
              borderRadius: 10,
              border: `1px solid ${theme.colors.border}`,
              overflow: "hidden",
              minHeight: 0,
              position: "relative",
            }}
          >
            {selectedRecording?.loading && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  background: "rgba(0,0,0,0.75)",
                  zIndex: 10,
                  gap: 12,
                }}
              >
                <Loader2
                  size={36}
                  color={CYAN}
                  style={{ animation: "spin 1s linear infinite" }}
                />
                <span style={{ fontSize: 12, color: theme.colors.textMuted, letterSpacing: "0.06em" }}>
                  Loading playback…
                </span>
              </div>
            )}

            {selectedRecording?.playbackUrl || selectedRecording?.playbackData?.offer_sdp ? (
              <PlaybackPlayer
                playbackUrl={selectedRecording.playbackUrl || ""}
                playbackData={selectedRecording.playbackData}
                cameraId={selectedCameraId}
                cameraName={selectedCamera?.name || "Camera"}
                recordings={recordings}
                start={timelineStart}
                end={timelineEnd}
                autoPlay={true}
                seekTimeSeconds={selectedRecording.metadata?.seekTimeSeconds ?? 0}
                onSnapshot={handleSnapshot}
                onError={handlePlaybackError}
                onSeekRequested={handleSeekRequested}
                onSpeedRequested={handleSpeedRequested}
                onReturnToLive={handleReturnToLive}
                onTimeUpdate={handleTimeUpdate}
                style={{ height: "100%" }}
              />
            ) : (
              <div
                style={{
                  height: "100%",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  background:
                    "radial-gradient(ellipse at center, #0B1E33 0%, #050B17 100%)",
                  gap: 16,
                }}
              >
                {/* Animated ring */}
                <div style={{ position: "relative", width: 80, height: 80 }}>
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      borderRadius: "50%",
                      border: `1px solid ${CYAN_BORDER}`,
                      animation: "ringPulse 2.5s ease-in-out infinite",
                    }}
                  />
                  <div
                    style={{
                      position: "absolute",
                      inset: 10,
                      borderRadius: "50%",
                      background: CYAN_DIM,
                      border: `1px solid ${CYAN_BORDER}`,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Play size={28} color="rgba(0,229,255,0.5)" />
                  </div>
                </div>
                <div style={{ textAlign: "center" }}>
                  <div
                    style={{
                      fontWeight: 700,
                      fontSize: 14,
                      color: theme.colors.textSecondary,
                      marginBottom: 6,
                    }}
                  >
                    No Recording Selected
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      color: theme.colors.textMuted,
                      maxWidth: 260,
                      lineHeight: 1.6,
                    }}
                  >
                    {recordings.length > 0
                      ? "Select a recording from the list to begin playback."
                      : "Choose a camera, set a date range, and fetch recordings."}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Playback error bar */}
          {playbackError && (
            <div
              style={{
                padding: "9px 13px",
                background: "rgba(255,59,59,0.07)",
                border: "1px solid rgba(255,59,59,0.22)",
                borderRadius: 7,
                display: "flex",
                alignItems: "center",
                gap: 9,
                fontSize: 12,
                color: "#FF6B6B",
                flexShrink: 0,
              }}
            >
              <AlertCircle size={13} style={{ flexShrink: 0 }} />
              <span style={{ flex: 1 }}>{playbackError}</span>
              <button
                onClick={() => setPlaybackError(null)}
                style={{
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                  color: "#FF6B6B",
                  display: "flex",
                  padding: 0,
                }}
              >
                <X size={13} />
              </button>
            </div>
          )}
        </div>

        {/* Right collapse tab */}
        <CollapseBtn
          collapsed={rightCollapsed}
          onToggle={() => setRightCollapsed((v) => !v)}
          direction="right"
          theme={theme}
        />

        {/* ─ RIGHT PANEL: Recordings + Session ─────────────────────────── */}
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            transition: "width 0.25s cubic-bezier(0.4, 0, 0.2, 1)",
            width: rightCollapsed ? 0 : 282,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: 282,
              minWidth: 282,
              display: "flex",
              flexDirection: "column",
              borderLeft: `1px solid ${theme.colors.border}`,
              background: theme.colors.surface,
              overflow: "hidden",
            }}
          >
            {/* Panel header */}
            <div
              style={{
                padding: "9px 12px",
                borderBottom: `1px solid ${theme.colors.border}`,
                background: theme.colors.surfaceAlt,
                display: "flex",
                alignItems: "center",
                gap: 7,
                flexShrink: 0,
              }}
            >
              <Film size={12} color={CYAN} />
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: "0.09em",
                  color: theme.colors.textMuted,
                  textTransform: "uppercase",
                  flex: 1,
                }}
              >
                Recordings
              </span>
              {recordings.length > 0 && (
                <span
                  style={{
                    padding: "2px 7px",
                    borderRadius: 10,
                    background: CYAN_DIM,
                    border: `1px solid ${CYAN_BORDER}`,
                    fontSize: 10,
                    fontWeight: 700,
                    color: CYAN,
                  }}
                >
                  {recordings.length}
                </span>
              )}
            </div>

            {/* Recording list */}
            <div
              style={{
                flex: 1,
                overflowY: "auto",
                display: "flex",
                flexDirection: "column",
                gap: 4,
                padding: "7px",
                minHeight: 0,
              }}
            >
              {loading && (
                <div
                  style={{
                    flex: 1,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 10,
                    color: theme.colors.textMuted,
                  }}
                >
                  <RefreshCw size={20} style={{ animation: "spin 1s linear infinite" }} />
                  <span style={{ fontSize: 11 }}>Fetching recordings…</span>
                </div>
              )}

              {!loading && error && recordings.length === 0 && (
                <div
                  style={{
                    flex: 1,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 10,
                    padding: 16,
                    textAlign: "center",
                  }}
                >
                  <AlertCircle size={26} color={RED} />
                  <span style={{ fontSize: 11, color: theme.colors.textMuted }}>{error}</span>
                </div>
              )}

              {!loading && recordings.length === 0 && !error && (
                <div
                  style={{
                    flex: 1,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                    color: theme.colors.textMuted,
                    fontSize: 11,
                    textAlign: "center",
                    padding: 16,
                  }}
                >
                  <Film size={22} color={theme.colors.border} />
                  No recordings yet
                </div>
              )}

              {recordings.map((rec, i) => (
                <RecordingCard
                  key={rec.id || i}
                  rec={rec}
                  index={i}
                  isSelected={selectedRecording?.id === rec.id}
                  onClick={() => loadPlayback(rec)}
                  theme={theme}
                />
              ))}
            </div>

            {/* Session metadata */}
            {selectedRecording?.metadata && selectedRecording?.playbackUrl && (
              <div
                style={{
                  borderTop: `1px solid ${theme.colors.border}`,
                  padding: "10px 12px",
                  background: theme.colors.surfaceAlt,
                  flexShrink: 0,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                    marginBottom: 8,
                  }}
                >
                  <Info size={10} color={CYAN} />
                  <SectionLabel>Session Info</SectionLabel>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  {selectedRecording.metadata.sessionId != null && (
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11 }}>
                      <span style={{ color: theme.colors.textMuted }}>Session ID</span>
                      <span style={{ color: theme.colors.textSecondary, fontFamily: "monospace" }}>
                        {selectedRecording.metadata.sessionId}
                      </span>
                    </div>
                  )}
                  {selectedRecording.metadata.durationMinutes != null && (
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11 }}>
                      <span style={{ color: theme.colors.textMuted }}>Duration</span>
                      <span style={{ color: theme.colors.textSecondary }}>
                        {selectedRecording.metadata.durationMinutes.toFixed(1)} min
                      </span>
                    </div>
                  )}
                  {selectedRecording.metadata.seekTimeSeconds != null && (
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11 }}>
                      <span style={{ color: theme.colors.textMuted }}>Seek offset</span>
                      <span style={{ color: theme.colors.textSecondary, fontFamily: "monospace" }}>
                        {selectedRecording.metadata.seekTimeSeconds}s
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Export Modal ──────────────────────────────────────────────────── */}
      <ExportModal
        open={showExportModal}
        onClose={() => setShowExportModal(false)}
        recording={selectedRecording}
        cameraId={selectedCameraId}
        cameraName={selectedCamera?.name ?? "Camera"}
        theme={theme}
      />

      {/* ── Snapshot Dialog ───────────────────────────────────────────────── */}
      <SnapshotDialog snapshot={snapshot} onClose={resetSnapshot} />

      {/* ── Bookmark Dialog ───────────────────────────────── */}
      <BookmarkModal
        isOpen={showBookmarkModal}
        onClose={() => setShowBookmarkModal(false)}
        cameras={cameras}
        initialData={
          selectedCameraId
            ? {
              camera_id: selectedCameraId,
              header: `Playback Bookmark - ${selectedCamera?.name ?? selectedCameraId}`,
              time_triggered: bookmarkInitialTime || currentPlayheadTime || new Date(),
              time_begin: new Date(
                (bookmarkInitialTime || currentPlayheadTime || new Date()).getTime() - 15000
              ),
              time_end: new Date(
                (bookmarkInitialTime || currentPlayheadTime || new Date()).getTime() + 15000
              ),
            }
            : undefined
        }
        onSuccess={() => {
          setShowBookmarkModal(false);
        }}
      />

      {/* ── Global keyframes + CSS fixes ─────────────────────────────────── */}
      <style>{`
          @keyframes spin {
            from { transform: rotate(0deg); }
            to   { transform: rotate(360deg); }
          }
          @keyframes pulse {
            0%, 100% { opacity: 1; }
            50%       { opacity: 0.3; }
          }
          @keyframes ringPulse {
            0%   { transform: scale(1);    opacity: 0.6; }
            50%  { transform: scale(1.15); opacity: 0.15; }
            100% { transform: scale(1);    opacity: 0.6; }
          }

          input[type="date"],
          input[type="time"] {
            -webkit-appearance: auto !important;
            appearance: auto !important;
          }
          input[type="date"]::-webkit-calendar-picker-indicator,
          input[type="time"]::-webkit-calendar-picker-indicator {
            filter: invert(1);
            cursor: pointer;
            opacity: 1;
            display: block;
            width: 14px;
            height: 14px;
          }
          input[type="date"]::-webkit-inner-spin-button,
          input[type="time"]::-webkit-inner-spin-button {
            display: none;
          }

          /* Ultra-thin scrollbars */
          ::-webkit-scrollbar        { width: 4px; height: 4px; }
          ::-webkit-scrollbar-track  { background: transparent; }
          ::-webkit-scrollbar-thumb  { background: rgba(255,255,255,0.07); border-radius: 2px; }
          ::-webkit-scrollbar-thumb:hover { background: rgba(255,255,255,0.14); }
        `}</style>
    </div>
  );
}

/**
 * CameraTile — Enterprise Command Center Camera Tile
 * ==================================================
 * Enhanced version with:
 * - Animated incident border (CSS keyframe)
 * - Severity color left-strip
 * - Alert / Incident count badges
 * - Camera health indicator
 * - Stream quality label
 * - Timestamp overlay
 * - No emoji — lucide icons only
 */

import { useState, useCallback, useRef, useEffect } from "react";
import {
  Star,
  Maximize2,
  Minimize2,
  Camera,
  Circle,
  Video,
  Volume2,
  VolumeX,
  Move3d,
  Play,
  Settings,
  GripVertical,
  AlertTriangle,
  ShieldAlert,
  Wifi,
  WifiOff,
  Clock,
  X,
  Bookmark,
} from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import type { VMSCamera } from "../api";
import { useVmsStore, StreamQuality } from "../store/vmsStore";
import VideoPlayer from "./VideoPlayer";
import { vmsSnapshot } from "../api";
import { captureFrameFromVideo, type SnapshotResult } from "../hooks/useSnapshot";
import type { WebRTCStatus } from "../hooks/useWebRTC";
import PTZPanel from "./PTZPanel";
import { isNativeProvider } from "../utils/nativeProviders";

const QUALITY_OPTIONS: { value: StreamQuality; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

const SEVERITY_COLORS: Record<string, string> = {
  critical: "#FF3B3B",
  high: "#FF3B3B",
  medium: "#FFB020",
  low: "#eab308",
  info: "#38bdf8",
};

function getSeverityColor(severity?: string): string {
  return SEVERITY_COLORS[(severity || "medium").toLowerCase()] ?? "#FF3B3B";
}

function getHealthColor(status: WebRTCStatus): string {
  switch (status) {
    case "connected": return "#00FF9C";
    case "connecting": return "#FFB020";
    case "error":
    case "closed": return "#FF3B3B";
    default: return "#4F6B85";
  }
}

function getHealthLabel(status: WebRTCStatus): string {
  switch (status) {
    case "connected": return "GOOD";
    case "connecting": return "CONN";
    case "error": return "ERR";
    case "closed": return "CLSD";
    default: return "IDLE";
  }
}

export default function CameraTile({
  camera,
  onDoubleClick,
  onOpenPtz,
  onClosePtz,
  onOpenPlayback,
  onBookmark,
  onSnapshot,
  draggable,
  hasActiveIncident,
  alertCount = 0,
  incidentCount = 0,
  incidentSeverity,
  isSelected = false,
}: {
  camera: VMSCamera;
  onDoubleClick: () => void;
  onOpenPtz: () => void;
  onClosePtz?: () => void;
  onOpenPlayback: () => void;
  onBookmark?: (camera: VMSCamera) => void;
  onSnapshot?: (cameraId: string, cameraName: string, directSnap?: SnapshotResult) => void;
  draggable?: boolean;
  hasActiveIncident?: boolean;
  alertCount?: number;
  incidentCount?: number;
  incidentSeverity?: string;
  isSelected?: boolean;
}) {
  const { theme } = useTheme();
  const favoriteIds = useVmsStore((s) => s.favoriteIds);
  const toggleFavorite = useVmsStore((s) => s.toggleFavorite);
  const priorityIds = useVmsStore((s) => s.priorityIds);
  const manualRecording = useVmsStore((s) => s.manualRecording);
  const toggleManualRecording = useVmsStore((s) => s.toggleManualRecording);
  const mutedCameras = useVmsStore((s) => s.mutedCameras);
  const toggleMute = useVmsStore((s) => s.toggleMute);
  const streamQuality = useVmsStore((s) => s.streamQuality);
  const setStreamQuality = useVmsStore((s) => s.setStreamQuality);
  const ptzCameraId = useVmsStore((s) => s.ptzCameraId);
  const closePtz = useVmsStore((s) => s.closePtz);

  const [hover, setHover] = useState(false);
  const [showQuality, setShowQuality] = useState(false);
  const [streamStatus, setStreamStatus] = useState<WebRTCStatus>("idle");
  const [currentTime, setCurrentTime] = useState(() =>
    new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
  );

  const tileRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const handleFullscreenChange = () => {
      const isCurrentlyFullscreen = document.fullscreenElement === tileRef.current;
      setIsFullscreen(isCurrentlyFullscreen);
      if (!isCurrentlyFullscreen && ptzCameraId === camera.id) {
        closePtz();
      }
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, [camera.id, ptzCameraId, closePtz]);

  useEffect(() => {
    if (isSelected && tileRef.current) {
      tileRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [isSelected]);

  const toggleFullscreen = useCallback(() => {
    if (!tileRef.current) return;
    if (document.fullscreenElement === tileRef.current) {
      document.exitFullscreen().catch((err) => {
        console.error("Error attempting to exit fullscreen:", err);
      });
    } else {
      tileRef.current.requestFullscreen().catch((err) => {
        console.error("Error attempting to enter fullscreen:", err);
      });
    }
  }, []);

  const isFavorite = favoriteIds.includes(camera.id);
  const isPriority = priorityIds.includes(camera.id);
  const isRecording = camera.recording || manualRecording[camera.id];
  const isMuted = mutedCameras[camera.id];
  const quality = streamQuality[camera.id] ?? "auto";
  const isOnline = camera.status === "online";
  const severityColor = getSeverityColor(incidentSeverity);
  const healthColor = getHealthColor(streamStatus);
  const isCritical = (incidentSeverity || "").toLowerCase() === "critical";

  // Live clock for tile timestamp
  useState(() => {
    const interval = setInterval(() => {
      setCurrentTime(
        new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
      );
    }, 1000);
    return () => clearInterval(interval);
  });

  const isNativeCamera = isNativeProvider(camera.provider);

  const handleSnapshot = useCallback(async () => {
    // 1. If video is currently playing in the tile, capture frame directly from canvas
    const videoEl = tileRef.current?.querySelector("video");
    if (videoEl && videoEl.readyState >= 2) {
      const direct = captureFrameFromVideo(videoEl, camera.name, camera.id);
      if (direct && onSnapshot) {
        onSnapshot(camera.id, camera.name, direct);
        return;
      }
    }

    // Native cameras have no VMS snapshot API: only the live frame can be captured.
    if (isNativeCamera) {
      return;
    }

    // 2. Otherwise trigger provider API capture
    if (onSnapshot) {
      onSnapshot(camera.id, camera.name);
      return;
    }
    try {
      const response = await vmsSnapshot(camera.id, "base64");
      const b64 = response.data?.base64;
      if (b64) {
        const url = b64.startsWith("data:") ? b64 : `data:image/jpeg;base64,${b64}`;
        window.open(url, "_blank");
      }
    } catch (err) {
      console.error(`Snapshot failed for ${camera.id}:`, err);
    }
  }, [camera.id, camera.name, onSnapshot, isNativeCamera]);

  // Incident border class
  const incidentBorderClass = hasActiveIncident
    ? isCritical
      ? "vms-incident-pulse-critical"
      : "vms-incident-pulse"
    : "";

  return (
    <div
      ref={tileRef}
      className={`${incidentBorderClass} ${isFullscreen ? "vms-camera-tile-fullscreen" : ""}`.trim()}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => {
        setHover(false);
        setShowQuality(false);
      }}
      onDoubleClick={onDoubleClick}
      style={{
        background: "#0a1520",
        borderRadius: 8,
        overflow: "hidden",
        border: isSelected
          ? "2px solid #00E5FF"
          : hasActiveIncident
          ? `2px solid ${severityColor}`
          : isPriority
          ? "1px solid #FFB020"
          : `1px solid ${theme.colors.border}`,
        position: "relative",
        width: "100%",
        height: "100%",
        minHeight: 0,
        minWidth: 0,
        boxSizing: "border-box",
        cursor: "pointer",
        boxShadow: isSelected
          ? "0 0 16px rgba(0, 229, 255, 0.6)"
          : hasActiveIncident
          ? `0 0 16px ${severityColor}40`
          : isPriority
          ? "0 0 12px rgba(255,176,32,0.25)"
          : undefined,
        transition: "all 0.3s ease",
      }}
    >
      {/* ── Severity left-strip (active incidents only) ── */}
      {hasActiveIncident && (
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            bottom: 0,
            width: 3,
            background: severityColor,
            zIndex: 5,
            boxShadow: `2px 0 8px ${severityColor}60`,
          }}
        />
      )}

      {/* ── Video player ── */}
      <div className="vms-video-container" style={{ position: "absolute", inset: 0 }}>
        {isOnline ? (
          <VideoPlayer
            cameraId={camera.id}
            provider={camera.provider}
            autoPlay={true}
            muted={isMuted}
            onStatusChange={setStreamStatus}
            className="vms-video-player"
            style={{ width: "100%", height: "100%" }}
          />
        ) : (
          <div
            style={{
              width: "100%",
              height: "100%",
              background: "linear-gradient(135deg, #0d1520 0%, #1a0f0f 100%)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <WifiOff size={24} color="#FF3B3B" style={{ opacity: 0.6 }} />
            <span style={{ fontSize: 9, color: "#FF3B3B", fontWeight: 700, letterSpacing: 1.5 }}>
              OFFLINE
            </span>
          </div>
        )}
      </div>

      {/* ── Drag handle ── */}
      {draggable && hover && (
        <div
          style={{
            position: "absolute",
            top: "50%",
            left: 4,
            transform: "translateY(-50%)",
            color: "rgba(255,255,255,0.4)",
            cursor: "grab",
            zIndex: 10,
          }}
        >
          <GripVertical size={16} />
        </div>
      )}

      {/* ── Header overlay ── */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: hasActiveIncident ? 3 : 0,
          right: 0,
          padding: "6px 8px",
          background: "linear-gradient(180deg, rgba(0,0,0,0.8) 0%, transparent 100%)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          zIndex: 6,
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 10,
              fontWeight: 700,
              color: "#fff",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              letterSpacing: 0.5,
            }}
          >
            {camera.name}
          </div>
          {camera.location && (
            <div style={{ fontSize: 8, color: "rgba(255,255,255,0.45)", marginTop: 1 }}>
              {camera.location}
            </div>
          )}
        </div>

        {/* Top-right badges cluster */}
        <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
          {/* Alert count badge */}
          {alertCount > 0 && (
            <div
              className="vms-badge-pop"
              style={{
                minWidth: 16,
                height: 16,
                borderRadius: 8,
                background: "#FFB020",
                color: "#000",
                fontSize: 8,
                fontWeight: 800,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "0 4px",
              }}
              title={`${alertCount} active alert${alertCount > 1 ? "s" : ""}`}
            >
              {alertCount > 9 ? "9+" : alertCount}
            </div>
          )}

          {/* Incident count badge */}
          {incidentCount > 0 && (
            <div
              className="vms-badge-pop"
              style={{
                minWidth: 16,
                height: 16,
                borderRadius: 8,
                background: "#FF3B3B",
                color: "#fff",
                fontSize: 8,
                fontWeight: 800,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "0 4px",
              }}
              title={`${incidentCount} active incident${incidentCount > 1 ? "s" : ""}`}
            >
              {incidentCount > 9 ? "9+" : incidentCount}
            </div>
          )}

          {/* Star / Maximize */}
          <button
            onClick={(e) => { e.stopPropagation(); toggleFavorite(camera.id); }}
            title={isFavorite ? "Remove from favorites" : "Add to favorites"}
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              padding: 2,
              color: isFavorite ? "#FFD700" : "rgba(255,255,255,0.4)",
            }}
          >
            <Star size={12} fill={isFavorite ? "#FFD700" : "none"} />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onDoubleClick(); }}
            title="Maximize"
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              padding: 2,
              color: "rgba(255,255,255,0.4)",
            }}
          >
            <Maximize2 size={12} />
          </button>
        </div>
      </div>

      {/* ── Incident banner ── */}
      {hasActiveIncident && (
        <div
          style={{
            position: "absolute",
            top: "50%",
            left: hasActiveIncident ? 3 : 0,
            right: 0,
            transform: "translateY(-50%)",
            display: "flex",
            justifyContent: "center",
            zIndex: 6,
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "4px 10px",
              borderRadius: 4,
              background: `${severityColor}25`,
              border: `1px solid ${severityColor}60`,
              backdropFilter: "blur(4px)",
            }}
          >
            <ShieldAlert size={11} color={severityColor} />
            <span
              style={{
                fontSize: 9,
                fontWeight: 800,
                color: severityColor,
                letterSpacing: 1.5,
                textTransform: "uppercase",
              }}
            >
              INCIDENT {incidentSeverity ? `· ${incidentSeverity.toUpperCase()}` : ""}
            </span>
          </div>
        </div>
      )}

      {/* ── Bottom status bar ── */}
      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: hasActiveIncident ? 3 : 0,
          right: 0,
          padding: "18px 8px 6px",
          background: "linear-gradient(0deg, rgba(0,0,0,0.85) 0%, transparent 100%)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          zIndex: 6,
        }}
      >
        {/* Left: Status badges */}
        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          {/* Online/Live badge */}
          <span
            style={{
              display: "flex",
              alignItems: "center",
              gap: 3,
              padding: "2px 5px",
              borderRadius: 3,
              background: isOnline ? "rgba(0,255,156,0.18)" : "rgba(255,59,59,0.18)",
              border: `1px solid ${isOnline ? "#00FF9C40" : "#FF3B3B40"}`,
            }}
          >
            <span
              className={isOnline ? "vms-rec-blink" : undefined}
              style={{
                width: 5,
                height: 5,
                borderRadius: "50%",
                background: isOnline ? "#00FF9C" : "#FF3B3B",
              }}
            />
            <span style={{ fontSize: 8, fontWeight: 800, color: isOnline ? "#00FF9C" : "#FF3B3B", letterSpacing: 1 }}>
              {isOnline ? "LIVE" : "OFFLINE"}
            </span>
          </span>

          {/* Recording indicator */}
          {isRecording && (
            <span
              style={{
                display: "flex",
                alignItems: "center",
                gap: 3,
                padding: "2px 5px",
                borderRadius: 3,
                background: "rgba(255,59,59,0.2)",
              }}
            >
              <Circle
                className="vms-rec-blink"
                size={6}
                fill="#FF3B3B"
                color="#FF3B3B"
              />
              <span style={{ fontSize: 8, fontWeight: 800, color: "#FF3B3B" }}>REC</span>
            </span>
          )}

          {/* PTZ indicator */}
          {camera.is_ptz && (
            <span title="PTZ enabled" style={{ color: "#00E5FF", opacity: 0.7 }}>
              <Move3d size={10} />
            </span>
          )}

          {/* Health dot */}
          {isOnline && (
            <span
              title={`Stream: ${getHealthLabel(streamStatus)}`}
              style={{
                width: 6,
                height: 6,
                borderRadius: "50%",
                background: healthColor,
                boxShadow: `0 0 4px ${healthColor}80`,
                display: "inline-block",
              }}
            />
          )}
        </div>

        {/* Right: Timestamp + Quality */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2 }}>
          <span
            style={{
              fontSize: 8,
              color: "rgba(255,255,255,0.5)",
              fontVariantNumeric: "tabular-nums",
              letterSpacing: 0.5,
            }}
          >
            {currentTime}
          </span>
          {isOnline && quality !== "auto" && (
            <span
              style={{
                fontSize: 7,
                color: "#00E5FF",
                fontWeight: 700,
                letterSpacing: 1,
              }}
            >
              {quality.toUpperCase()}
            </span>
          )}
        </div>
      </div>

      {/* ── Hover toolbar ── */}
      {hover && isOnline && (
        <div
          style={{
            position: "absolute",
            bottom: 28,
            right: 8,
            display: "flex",
            gap: 3,
            background: "rgba(0,0,0,0.75)",
            padding: "3px 5px",
            borderRadius: 6,
            backdropFilter: "blur(6px)",
            border: "1px solid rgba(255,255,255,0.08)",
            zIndex: 10,
          }}
        >
          <ToolbarBtn icon={<Camera size={12} />} title="Snapshot" onClick={handleSnapshot} />
          <ToolbarBtn
            icon={isRecording ? <Video size={12} color="#FF3B3B" /> : <Video size={12} />}
            title={isRecording ? "Stop Recording" : "Start Recording"}
            onClick={() => toggleManualRecording(camera.id)}
            active={isRecording}
          />
          <ToolbarBtn
            icon={isMuted ? <VolumeX size={12} /> : <Volume2 size={12} />}
            title={isMuted ? "Unmute" : "Mute"}
            onClick={() => toggleMute(camera.id)}
          />
          {camera.is_ptz && (
            <ToolbarBtn
              icon={<Move3d size={12} />}
              title="PTZ Controls"
              onClick={() => { onOpenPtz(); }}
              accent
            />
          )}
          {/* Recorded playback and bookmarks need an external VMS. */}
          {!isNativeCamera && (
            <ToolbarBtn
              icon={<Play size={12} />}
              title="Playback"
              onClick={onOpenPlayback}
            />
          )}
          {!isNativeCamera && (camera.provider || "milestone").toLowerCase() !== "i2v" && (
            <ToolbarBtn
              icon={<Bookmark size={12} />}
              title="Create Bookmark"
              onClick={() => {
                onBookmark?.(camera);
              }}
            />
          )}
          <ToolbarBtn
            icon={isFullscreen ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
            title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
            onClick={toggleFullscreen}
          />
          <div style={{ position: "relative" }}>
            <ToolbarBtn
              icon={<Settings size={12} />}
              title="Stream Quality"
              onClick={() => setShowQuality((s) => !s)}
            />
            {showQuality && (
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  position: "absolute",
                  bottom: 28,
                  right: 0,
                  background: "#0a1520",
                  border: "1px solid #16324F",
                  borderRadius: 6,
                  padding: 4,
                  minWidth: 80,
                  zIndex: 20,
                  boxShadow: "0 4px 16px rgba(0,0,0,0.6)",
                }}
              >
                {QUALITY_OPTIONS.map((q) => (
                  <div
                    key={q.value}
                    onClick={() => { setStreamQuality(camera.id, q.value); setShowQuality(false); }}
                    style={{
                      padding: "4px 8px",
                      fontSize: 10,
                      color: quality === q.value ? "#00E5FF" : "#64748b",
                      cursor: "pointer",
                      borderRadius: 4,
                      background: quality === q.value ? "rgba(0,229,255,0.1)" : "transparent",
                      fontWeight: quality === q.value ? 700 : 400,
                    }}
                  >
                    {q.label}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Fullscreen PTZ Controls Panel overlay */}
      {isFullscreen && ptzCameraId === camera.id && (
        <div
          className="vms-fullscreen-ptz-panel"
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onMouseUp={(e) => e.stopPropagation()}
          style={{
            position: "absolute",
            right: 24,
            bottom: 24,
            width: 320,
            height: "fit-content",
            maxHeight: "75%",
            background: theme.colors.surface || "#0a1520",
            border: `1px solid ${theme.colors.border || "#16324F"}`,
            borderRadius: 10,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            zIndex: 100,
            boxShadow: "0 8px 32px rgba(0, 0, 0, 0.6)",
          }}
        >
          <div
            style={{
              padding: "8px 12px",
              borderBottom: `1px solid ${theme.colors.border || "#16324F"}`,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              background: "rgba(0,0,0,0.12)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Move3d size={12} color="#00E5FF" />
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: "#00E5FF",
                  letterSpacing: 1,
                }}
              >
                PTZ CONTROLS
              </span>
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                closePtz();
                onClosePtz?.();
              }}
              style={{
                background: "transparent",
                border: "none",
                color: theme.colors.textMuted || "#64748b",
                cursor: "pointer",
              }}
            >
              <X size={14} />
            </button>
          </div>
          <div className="vms-scroll" style={{ flex: 1, overflowY: "auto", padding: 12 }}>
            <PTZPanel
              camera={camera}
              onClose={() => {
                closePtz();
                onClosePtz?.();
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function ToolbarBtn({
  icon,
  title,
  onClick,
  accent,
  active,
}: {
  icon: React.ReactNode;
  title: string;
  onClick: () => void;
  accent?: boolean;
  active?: boolean;
}) {
  return (
    <button
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      title={title}
      style={{
        width: 22,
        height: 22,
        borderRadius: 4,
        background: accent
          ? "rgba(0,229,255,0.15)"
          : active
          ? "rgba(255,59,59,0.15)"
          : "transparent",
        border: "none",
        color: accent ? "#00E5FF" : active ? "#FF3B3B" : "#64748b",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        cursor: "pointer",
        transition: "background 0.15s, color 0.15s",
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLButtonElement).style.background = accent
          ? "rgba(0,229,255,0.25)"
          : "rgba(255,255,255,0.1)";
        (e.currentTarget as HTMLButtonElement).style.color = "#fff";
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLButtonElement).style.background = accent
          ? "rgba(0,229,255,0.15)"
          : active
          ? "rgba(255,59,59,0.15)"
          : "transparent";
        (e.currentTarget as HTMLButtonElement).style.color = accent
          ? "#00E5FF"
          : active
          ? "#FF3B3B"
          : "#64748b";
      }}
    >
      {icon}
    </button>
  );
}

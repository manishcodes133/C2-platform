/**
 * CameraTile
 * ==========
 * Individual camera tile for the live grid with:
 * - WebRTC video streaming via VideoPlayer
 * - Status badges (live/offline, recording, health)
 * - Pin/priority stars
 * - Toolbar actions on hover (fullscreen, snapshot, record, PTZ, playback, quality)
 * - Double-click to maximize
 * - Drag handle (visual only — parent handles drag logic)
 */

import { useState, useCallback } from "react";
import {
  Star,
  Maximize2,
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
} from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import type { VMSCamera } from "../api";
import { useVmsStore, StreamQuality } from "../store/vmsStore";
import VideoPlayer from "./VideoPlayer";
import { vmsSnapshot } from "../api";
import type { WebRTCStatus } from "../hooks/useWebRTC";
import PTZPanel from "./PTZPanel";

const QUALITY_OPTIONS: { value: StreamQuality; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

export default function CameraTile({
  camera,
  onDoubleClick,
  onOpenPtz,
  onOpenPlayback,
  onSnapshot,
  draggable,
}: {
  camera: VMSCamera;
  onDoubleClick: () => void;
  onOpenPtz: () => void;
  onOpenPlayback: () => void;
  onSnapshot?: (cameraId: string, cameraName: string) => void;
  draggable?: boolean;
}) {
  const { theme } = useTheme();
  const [hover, setHover] = useState(false);
  const [showQuality, setShowQuality] = useState(false);
  const [showPTZ, setShowPTZ] = useState(false);

  const favoriteIds = useVmsStore((s) => s.favoriteIds);
  const toggleFavorite = useVmsStore((s) => s.toggleFavorite);
  const priorityIds = useVmsStore((s) => s.priorityIds);
  const togglePriority = useVmsStore((s) => s.togglePriority);
  const manualRecording = useVmsStore((s) => s.manualRecording);
  const toggleManualRecording = useVmsStore((s) => s.toggleManualRecording);
  const mutedCameras = useVmsStore((s) => s.mutedCameras);
  const toggleMute = useVmsStore((s) => s.toggleMute);
  const streamQuality = useVmsStore((s) => s.streamQuality);
  const setStreamQuality = useVmsStore((s) => s.setStreamQuality);

  const isFavorite = favoriteIds.includes(camera.id);
  const isPriority = priorityIds.includes(camera.id);
  const isRecording = camera.recording || manualRecording[camera.id];
  const isMuted = mutedCameras[camera.id];
  const quality = streamQuality[camera.id] ?? "auto";
  const isOnline = camera.status === "online";
  const [streamStatus, setStreamStatus] = useState<WebRTCStatus>("idle");

  const handleSnapshot = useCallback(async () => {
    if (onSnapshot) {
      onSnapshot(camera.id, camera.name);
      return;
    }
    // Fallback: open in new tab (legacy behavior)
    try {
      const response = await vmsSnapshot(camera.id, 'url');
      const url = response.data?.snapshot_url;
      if (url) {
        window.open(url, '_blank');
      }
    } catch (err) {
      console.error(`Snapshot failed for ${camera.id}:`, err);
    }
  }, [camera.id, camera.name, onSnapshot]);

  const handleFullscreen = () => {
    // For demo, just maximize
    onDoubleClick();
  };

  return (
    <div
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => {
        setHover(false);
        setShowQuality(false);
      }}
      onDoubleClick={onDoubleClick}
      style={{
        background: "#0f1923",
        borderRadius: 8,
        overflow: "hidden",
        border: `1px solid ${isPriority ? "#FFB020" : theme.colors.border}`,
        position: "relative",
        aspectRatio: "16/9",
        cursor: "pointer",
        boxShadow: isPriority ? "0 0 12px rgba(255,176,32,0.3)" : undefined,
      }}
    >
      {/* Video player */}
      <div
        style={{
          position: "absolute",
          inset: 0,
        }}
      >
        {isOnline ? (
          <VideoPlayer
            cameraId={camera.id}
            provider={camera.provider}
            autoPlay={true}
            muted={isMuted}
            onStatusChange={setStreamStatus}
            style={{
              width: "100%",
              height: "100%",
            }}
          />
        ) : (
          <div
            style={{
              width: "100%",
              height: "100%",
              background: "linear-gradient(135deg, #1a1a1a 0%, #2a2020 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <AlertTriangle size={28} color="#FF3B3B" style={{ opacity: 0.5 }} />
          </div>
        )}
      </div>

      {/* Drag handle */}
      {draggable && hover && (
        <div
          style={{
            position: "absolute",
            top: "50%",
            left: 4,
            transform: "translateY(-50%)",
            color: "rgba(255,255,255,0.4)",
            cursor: "grab",
          }}
        >
          <GripVertical size={16} />
        </div>
      )}

      {/* Header overlay */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          padding: "6px 8px",
          background: "linear-gradient(180deg, rgba(0,0,0,0.7) 0%, transparent 100%)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <span style={{ fontSize: 11, fontWeight: 600, color: "#fff" }}>{camera.name}</span>
        <div style={{ display: "flex", gap: 4 }}>
          <button
            onClick={(e) => {
              e.stopPropagation();
              toggleFavorite(camera.id);
            }}
            title={isFavorite ? "Remove from favorites" : "Add to favorites"}
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              padding: 2,
              color: isFavorite ? "#FFD700" : "rgba(255,255,255,0.5)",
            }}
          >
            <Star size={14} fill={isFavorite ? "#FFD700" : "none"} />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              handleFullscreen();
            }}
            title="Maximize"
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              padding: 2,
              color: "rgba(255,255,255,0.5)",
            }}
          >
            <Maximize2 size={14} />
          </button>
        </div>
      </div>

      {/* Status badges (bottom-left) */}
      <div
        style={{
          position: "absolute",
          bottom: 6,
          left: 8,
          display: "flex",
          alignItems: "center",
          gap: 6,
        }}
      >
        {/* Live/Offline badge */}
        <span
          style={{
            display: "flex",
            alignItems: "center",
            gap: 4,
            padding: "2px 6px",
            borderRadius: 4,
            background: isOnline ? "rgba(0,255,156,0.2)" : "rgba(255,59,59,0.2)",
            border: `1px solid ${isOnline ? "#00FF9C" : "#FF3B3B"}`,
          }}
        >
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: "50%",
              background: isOnline ? "#00FF9C" : "#FF3B3B",
              boxShadow: `0 0 6px ${isOnline ? "#00FF9C" : "#FF3B3B"}`,
            }}
          />
          <span style={{ fontSize: 9, fontWeight: 700, color: "#fff" }}>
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
              padding: "2px 6px",
              borderRadius: 4,
              background: "rgba(255,59,59,0.25)",
            }}
          >
            <Circle size={8} fill="#FF3B3B" color="#FF3B3B" />
            <span style={{ fontSize: 9, fontWeight: 700, color: "#FF3B3B" }}>REC</span>
          </span>
        )}

        {/* PTZ indicator */}
        {camera.is_ptz && (
          <span title="PTZ enabled" style={{ color: "#00E5FF" }}>
            <Move3d size={12} />
          </span>
        )}
      </div>

      {/* Toolbar (appears on hover) */}
      {hover && isOnline && (
        <div
          style={{
            position: "absolute",
            bottom: 6,
            right: 8,
            display: "flex",
            gap: 4,
            background: "rgba(0,0,0,0.7)",
            padding: "4px 6px",
            borderRadius: 6,
          }}
        >
          <ToolbarBtn
            icon={<Camera size={13} />}
            title="Snapshot"
            onClick={handleSnapshot}
          />
          <ToolbarBtn
            icon={isRecording ? <Video size={13} color="#FF3B3B" /> : <Video size={13} />}
            title={isRecording ? "Stop Recording" : "Start Recording"}
            onClick={() => toggleManualRecording(camera.id)}
          />
          <ToolbarBtn
            icon={isMuted ? <VolumeX size={13} /> : <Volume2 size={13} />}
            title={isMuted ? "Unmute" : "Mute"}
            onClick={() => toggleMute(camera.id)}
          />
          {camera.is_ptz && (
            <ToolbarBtn
              icon={<Move3d size={13} />}
              title="PTZ Controls"
             onClick={() => {
        setShowPTZ(true);
        onOpenPtz(); 
    }}
              accent
            />
          )}
          <ToolbarBtn
            icon={<Play size={13} />}
            title="Live Monitoring"
            onClick={onOpenPlayback}
          />
          <div style={{ position: "relative" }}>
            <ToolbarBtn
              icon={<Settings size={13} />}
              title="Quality"
              onClick={() => setShowQuality((s) => !s)}
            />
            {showQuality && (
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  position: "absolute",
                  bottom: 28,
                  right: 0,
                  background: "#0f1923",
                  border: "1px solid #1a2e4a",
                  borderRadius: 6,
                  padding: 4,
                  minWidth: 80,
                  zIndex: 10,
                }}
              >
                {QUALITY_OPTIONS.map((q) => (
                  <div
                    key={q.value}
                    onClick={() => {
                      setStreamQuality(camera.id, q.value);
                      setShowQuality(false);
                    }}
                    style={{
                      padding: "4px 8px",
                      fontSize: 11,
                      color: quality === q.value ? "#00E5FF" : "#94a3b8",
                      cursor: "pointer",
                      borderRadius: 4,
                      background: quality === q.value ? "rgba(0,229,255,0.1)" : "transparent",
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
      {/* {showPTZ && camera.is_ptz && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: "absolute",
            right: 12,
            bottom: 12,
            zIndex: 999,
          }}
        >
          <PTZPanel
            camera={camera}
            onClose={() => setShowPTZ(false)}
          />
        </div>
      )} */}
    </div>
    
  );
}

function ToolbarBtn({
  icon,
  title,
  onClick,
  accent,
}: {
  icon: React.ReactNode;
  title: string;
  onClick: () => void;
  accent?: boolean;
}) {
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title={title}
      style={{
        width: 24,
        height: 24,
        borderRadius: 5,
        background: accent ? "rgba(0,229,255,0.15)" : "transparent",
        border: "none",
        color: accent ? "#00E5FF" : "#94a3b8",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        cursor: "pointer",
      }}
    >
      {icon}
    </button>
  );
}

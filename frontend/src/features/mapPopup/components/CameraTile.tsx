import { useRef } from "react";
import { Loader2, RefreshCw, VideoOff } from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import type { PopupAlertSource, PopupCamera } from "../../../types/mapPopup";
import { useCameraStream } from "../hooks/useCameraStream";
import { formatDistance } from "../utils";

interface Props {
  camera: PopupCamera;
  alertId: string;
  alertSource: PopupAlertSource;
  /** Whether this tile may stream right now. */
  live: boolean;
  /** Why it is not streaming, when `live` is false. */
  pausedReason: "cap" | "duplicate" | null;
  onWatch: () => void;
  onAlertClosed: (alertId: string) => void;
}

export default function CameraTile({
  camera,
  alertId,
  alertSource,
  live,
  pausedReason,
  onWatch,
  onAlertClosed,
}: Props) {
  const { theme } = useTheme();
  const videoRef = useRef<HTMLVideoElement>(null);
  const { state, message, retry } = useCameraStream({
    camera,
    alertId,
    alertSource,
    active: live,
    videoRef,
    onAlertClosed,
  });

  const showVideo = state === "live";
  const overlay: { icon: JSX.Element; text: string; action?: JSX.Element } | null = (() => {
    switch (state) {
      case "loading":
      case "reconnecting":
        return {
          icon: <Loader2 size={20} style={{ animation: "mapPopupSpin 1s linear infinite" }} />,
          text: state === "loading" ? "Connecting…" : "Reconnecting…",
        };
      case "error":
        return {
          icon: <VideoOff size={20} />,
          text: message ?? "Stream error",
          action: (
            <button type="button" onClick={retry} style={buttonStyle(theme.colors.primary)}>
              <RefreshCw size={12} /> Retry
            </button>
          ),
        };
      case "offline":
        return { icon: <VideoOff size={20} />, text: "Camera offline" };
      case "paused":
        return {
          icon: <VideoOff size={20} />,
          text:
            pausedReason === "duplicate"
              ? "Streaming in another pop-up"
              : "Live view paused (stream limit)",
          action:
            pausedReason === "cap" ? (
              <button type="button" onClick={onWatch} style={buttonStyle(theme.colors.primary)}>
                Watch
              </button>
            ) : undefined,
        };
      default:
        return null;
    }
  })();

  return (
    <div
      data-testid="camera-tile"
      data-camera-id={camera.camera_id}
      data-stream-state={state}
      style={{
        border: `1px solid ${theme.colors.border}`,
        borderRadius: 8,
        overflow: "hidden",
        background: "#000",
      }}
    >
      <div style={{ position: "relative", aspectRatio: "16 / 9", background: "#000" }}>
        <video
          ref={videoRef}
          muted
          playsInline
          autoPlay
          style={{
            width: "100%",
            height: "100%",
            objectFit: "contain",
            display: showVideo ? "block" : "none",
          }}
        />
        {!showVideo && overlay && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              color: "#cbd5e1",
              fontSize: 12,
              textAlign: "center",
              padding: 8,
            }}
          >
            {overlay.icon}
            <span>{overlay.text}</span>
            {overlay.action}
          </div>
        )}
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 8,
          padding: "6px 10px",
          background: theme.colors.surfaceAlt,
          color: theme.colors.textPrimary,
          fontSize: 12,
        }}
      >
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{camera.name}</span>
        <span style={{ color: theme.colors.textSecondary, flexShrink: 0 }}>
          {formatDistance(camera.distance_m)}
          {camera.match !== "distance" ? ` · same ${camera.match}` : ""}
        </span>
      </div>
    </div>
  );
}

const buttonStyle = (color: string): React.CSSProperties => ({
  display: "inline-flex",
  alignItems: "center",
  gap: 4,
  padding: "4px 10px",
  borderRadius: 6,
  border: `1px solid ${color}`,
  background: "transparent",
  color,
  cursor: "pointer",
  fontSize: 12,
});

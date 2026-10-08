/**
 * VideoPlayer Component
 * =====================
 * Provider-aware live camera stream player.
 *
 * Provider routing:
 *   provider === "milestone"  → useMilestoneWebRTC (XProtect WebRTC pipeline)
 *   provider === "i2v" | *    → useWebRTC (MediaMTX WHEP pipeline)
 *
 * The i2V behaviour is NOT modified. Milestone plugs in via a separate hook.
 * The UI is identical for both providers — only the underlying stream source
 * differs.
 *
 * Usage:
 *   <VideoPlayer cameraId="..." provider="milestone" autoPlay />
 *   <VideoPlayer cameraId="..." provider="i2v" autoPlay />
 *   <VideoPlayer cameraId="..." autoPlay />  ← defaults to i2V / MediaMTX
 */

import { useRef, useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useTheme } from '../../../context/ThemeContext';
import { useWebRTC, WebRTCStatus } from '../hooks/useWebRTC';
import { useMilestoneWebRTC, MilestoneWebRTCStatus } from '../hooks/useMilestoneWebRTC';

// ─── Types ────────────────────────────────────────────────────────────────────

export type VideoPlayerStatus = WebRTCStatus | MilestoneWebRTCStatus;

interface VideoPlayerProps {
  cameraId: string;
  /** VMS provider identifier. Defaults to "i2v" (MediaMTX pipeline). */
  provider?: string;
  autoPlay?: boolean;
  muted?: boolean;
  showControls?: boolean;
  onStatusChange?: (status: VideoPlayerStatus) => void;
  onError?: (error: string) => void;
  className?: string;
  style?: React.CSSProperties;
}

// ─── Inner players ────────────────────────────────────────────────────────────

/**
 * Thin wrapper that uses the Milestone WebRTC hook.
 * Separated so the conditional hook rule is not violated.
 */
function MilestonePlayer({
  cameraId,
  autoPlay,
  muted,
  showControls,
  onStatusChange,
  onError,
}: Omit<VideoPlayerProps, 'provider' | 'className' | 'style'>) {
  const { stream, status, error, reconnect } = useMilestoneWebRTC(cameraId, {
    autoConnect: autoPlay,
  });

  useEffect(() => { onStatusChange?.(status); }, [status]);
  useEffect(() => { if (error) onError?.(error); }, [error]);

  return (
    <PlayerShell
      stream={stream}
      status={status}
      error={error}
      muted={muted ?? true}
      showControls={showControls ?? false}
      onRetry={reconnect}
    />
  );
}

/**
 * Thin wrapper that uses the MediaMTX WHEP hook (i2V and all other providers).
 * Separated so the conditional hook rule is not violated.
 */
function MediaMTXPlayer({
  cameraId,
  autoPlay,
  muted,
  showControls,
  onStatusChange,
  onError,
}: Omit<VideoPlayerProps, 'provider' | 'className' | 'style'>) {
  const { stream, status, error, reconnect } = useWebRTC(cameraId, {
    autoConnect: autoPlay,
  });

  useEffect(() => { onStatusChange?.(status); }, [status]);
  useEffect(() => { if (error) onError?.(error); }, [error]);

  return (
    <PlayerShell
      stream={stream}
      status={status}
      error={error}
      muted={muted ?? true}
      showControls={showControls ?? false}
      onRetry={reconnect}
    />
  );
}

// ─── Shared rendering shell ───────────────────────────────────────────────────

interface PlayerShellProps {
  stream: MediaStream | null;
  status: VideoPlayerStatus;
  error: string | null;
  muted: boolean;
  showControls: boolean;
  onRetry: () => void;
}

/** True when MediaMTX returns 404 — stream not published, camera is offline. */
function isCameraOfflineError(error: string | null): boolean {
  return !!error && /WHEP negotiation failed \(404\)/i.test(error);
}

/** True when the Milestone/VMS backend itself is unreachable (5xx session errors). */
function isServerDownError(error: string | null): boolean {
  return !!error && /Failed to start Milestone session \(\d+\)/i.test(error);
}

function PlayerShell({
  stream,
  status,
  error,
  muted,
  showControls,
  onRetry,
}: PlayerShellProps) {
  const { theme } = useTheme();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [showOverlay, setShowOverlay] = useState(true);

  // isCameraOffline: MediaMTX 404 — stream not published, camera is truly offline.
  // isServerDown:    Milestone 5xx — VMS backend unreachable, camera feed says LIVE but server is down.
  const isCameraOffline = status === 'error' && isCameraOfflineError(error);
  const isServerDown    = status === 'error' && isServerDownError(error);
  const isOffline       = isCameraOffline || isServerDown;

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
      setShowOverlay(false);
    }
  }, [stream]);

  const handleRetry = () => {
    setShowOverlay(true);
    onRetry();
  };

  const StatusIcon = () => {
    if (isOffline) return <WifiOff size={24} />;
    switch (status) {
      case 'connecting':
        return <RefreshCw size={24} className="animate-spin" />;
      case 'connected':
        return <Wifi size={24} />;
      case 'error':
        return <AlertTriangle size={24} />;
      default:
        return <WifiOff size={24} />;
    }
  };

  const statusColor: string = isOffline
    ? theme.colors.textMuted
    : ({
        idle: theme.colors.textMuted,
        connecting: '#FFB020',
        connected: '#00FF9C',
        error: '#FF3B3B',
        closed: theme.colors.textMuted,
      }[status] ?? theme.colors.textMuted);

  return (
    <>
      {/* Video element */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={muted}
        controls={showControls}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          display: stream ? 'block' : 'none',
        }}
      />

      {/* Overlay when not connected */}
      {(showOverlay || !stream) && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'linear-gradient(135deg, #0a1628 0%, #1a2a3a 100%)',
            gap: 12,
          }}
        >
          <div style={{ color: statusColor }}>
            <StatusIcon />
          </div>

          <span style={{ fontSize: 12, color: statusColor, fontWeight: 600 }}>
            {status === 'connecting' && 'Connecting...'}
            {status === 'idle' && 'Not connected'}
            {status === 'error' && (
              isServerDown || isCameraOffline ? 'Server Down' :
              (error || 'Connection failed')
            )}
            {status === 'closed' && 'Disconnected'}
          </span>

          {/* Hide Retry for WHEP 404 — camera is simply offline, retrying won't help */}
          {!isOffline && (status === 'error' || status === 'idle' || status === 'closed') && (
            <button
              onClick={handleRetry}
              style={{
                padding: '6px 16px',
                borderRadius: 6,
                background: 'rgba(0,229,255,0.15)',
                border: '1px solid #00E5FF',
                color: '#00E5FF',
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <RefreshCw size={12} />
              Retry
            </button>
          )}
        </div>
      )}

      {/* Connection indicator (small dot in corner) */}
      {stream && (
        <div
          style={{
            position: 'absolute',
            top: 8,
            right: 8,
            width: 8,
            height: 8,
            borderRadius: '50%',
            background: status === 'connected' ? '#00FF9C' : '#FFB020',
            boxShadow: `0 0 6px ${status === 'connected' ? '#00FF9C' : '#FFB020'}`,
          }}
        />
      )}
    </>
  );
}

// ─── Public component ─────────────────────────────────────────────────────────

export default function VideoPlayer({
  cameraId,
  provider = 'i2v',
  autoPlay = true,
  muted = true,
  showControls = false,
  onStatusChange,
  onError,
  className,
  style,
}: VideoPlayerProps) {
  const isMilestone = provider === 'milestone' || provider === 'genetec';

  return (
    <div
      className={className}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        background: '#0a1628',
        overflow: 'hidden',
        ...style,
      }}
    >
      {isMilestone ? (
        <MilestonePlayer
          cameraId={cameraId}
          autoPlay={autoPlay}
          muted={muted}
          showControls={showControls}
          onStatusChange={onStatusChange}
          onError={onError}
        />
      ) : (
        <MediaMTXPlayer
          cameraId={cameraId}
          autoPlay={autoPlay}
          muted={muted}
          showControls={showControls}
          onStatusChange={onStatusChange}
          onError={onError}
        />
      )}
    </div>
  );
}

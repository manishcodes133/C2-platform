/**
 * PlaybackPlayer Component
 * ========================
 * Dedicated video player for recorded video playback.
 * ONLY displays recorded video - NEVER shows live stream.
 *
 * Supports:
 * - HTML5 video (MP4, WebM)
 * - HLS streams (.m3u8) via native or hls.js
 * - MPEG-TS (.ts) via mpegts.js
 *
 * Usage:
 *   <PlaybackPlayer
 *     playbackUrl="https://vms.example.com/playback/xyz.ts"
 *     start={new Date('2024-01-15T10:00:00Z')}
 *     end={new Date('2024-01-15T11:00:00Z')}
 *     onError={handleError}
 *   />
 */

import { useRef, useEffect, useState, useCallback } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  AlertTriangle,
  RefreshCw,
  Clock,
  Camera,
} from 'lucide-react';
import mpegts from 'mpegts.js';
import type { Player as MpegtsPlayer } from 'mpegts.js';
import { useTheme } from '../../../context/ThemeContext';
import type { VMSPlaybackResponse } from '../api';
import { useMilestonePlaybackWebRTC } from '../hooks/useMilestonePlaybackWebRTC';

interface PlaybackPlayerProps {
  playbackUrl?: string;
  playbackData?: VMSPlaybackResponse | null;
  cameraId?: string;
  start: Date;
  end: Date;
  autoPlay?: boolean;
  seekTimeSeconds?: number;
  onSnapshot?: () => void;
  onError?: (error: string) => void;
  onStatusChange?: (status: 'idle' | 'loading' | 'playing' | 'paused' | 'error') => void;
  onSeekRequested?: (newTime: Date) => void;
  onSpeedRequested?: (speed: number) => void;
  onReturnToLive?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

type PlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

/**
 * Resolve a playback URL to an absolute URL.
 * The backend returns relative proxy paths like "/api/vms/playback-stream?url=..."
 * which need to be resolved against the API base for mpegts.js fetch() calls.
 */
function resolvePlaybackUrl(url: string): string {
  if (!url) return url;
  // Already absolute
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  // Relative to API host — use same pattern as useWebRTC.ts
  const apiBase = (import.meta as any).env?.VITE_API_BASE_URL
    || (import.meta as any).env?.VITE_API_URL
    || `${window.location.protocol}//${window.location.hostname}:8000`;
  return `${apiBase}${url}`;
}

/**
 * Detect media type from URL to determine playback strategy.
 */
function detectMediaType(url: string): 'mpegts' | 'hls' | 'native' {
  const lower = url.toLowerCase();
  const path = lower.split('?')[0];

  if (path.endsWith('.ts')) return 'mpegts';
  if (path.endsWith('.m3u8')) return 'hls';
  // If the URL is a proxy endpoint that serves .ts content, detect from query param
  if (lower.includes('playback-stream') && lower.includes('.ts')) return 'mpegts';
  // MP4, WebM, etc. — native HTML5 playback
  return 'native';
}

export default function PlaybackPlayer({
  playbackUrl,
  playbackData,
  cameraId,
  start,
  end,
  autoPlay = false,
  seekTimeSeconds = 0,
  onSnapshot,
  onError,
  onStatusChange,
  onSeekRequested,
  onSpeedRequested,
  onReturnToLive,
  className,
  style,
}: PlaybackPlayerProps) {
  const { theme } = useTheme();
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const mpegtsPlayerRef = useRef<MpegtsPlayer | null>(null);

  const isWebRTC = playbackData?.protocol === 'WebRTC' || Boolean(playbackData?.offer_sdp);
  const activeCameraId = cameraId || playbackData?.camera_id || '';

  const {
    stream: webrtcStream,
    status: webrtcStatus,
    error: webrtcError,
  } = useMilestonePlaybackWebRTC(activeCameraId, isWebRTC ? (playbackData ?? null) : null);

  const [status, setStatus] = useState<PlaybackStatus>('idle');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [bufferPercent, setBufferPercent] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);

  const updateStatus = useCallback((newStatus: PlaybackStatus) => {
    setStatus(newStatus);
    onStatusChange?.(newStatus);
  }, [onStatusChange]);

  // Handle WebRTC stream attachment
  useEffect(() => {
    if (!isWebRTC) return;
    const video = videoRef.current;
    if (!video) return;

    if (webrtcStream) {
      video.srcObject = webrtcStream;
      video.play().catch((err) => {
        console.warn('[PlaybackPlayer] WebRTC play error:', err.message);
      });
    } else {
      video.srcObject = null;
    }
  }, [isWebRTC, webrtcStream]);

  // Sync WebRTC status to player status
  useEffect(() => {
    if (!isWebRTC) return;
    if (webrtcStatus === 'connecting') updateStatus('loading');
    if (webrtcStatus === 'connected') {
      updateStatus('playing');
      setIsPlaying(true);
    }
    if (webrtcStatus === 'error' && webrtcError) {
      setError(webrtcError);
      updateStatus('error');
      onError?.(webrtcError);
    }
  }, [isWebRTC, webrtcStatus, webrtcError, onError, updateStatus]);

  /**
   * Destroy the mpegts.js player instance and release resources.
   */
  const destroyMpegtsPlayer = useCallback(() => {
    const player = mpegtsPlayerRef.current;
    if (player) {
      try {
        player.pause();
        player.unload();
        player.detachMediaElement();
        player.destroy();
      } catch (e) {
        console.warn('[PlaybackPlayer] mpegts cleanup error:', e);
      }
      mpegtsPlayerRef.current = null;
    }
  }, []);

  /**
   * Initialize mpegts.js player for MPEG-TS streams.
   */
  const initMpegtsPlayer = useCallback((url: string) => {
    const video = videoRef.current;
    if (!video) return;

    if (!mpegts.isSupported()) {
      const msg = 'MPEG-TS playback is not supported in this browser';
      console.error('[PlaybackPlayer]', msg);
      setError(msg);
      updateStatus('error');
      onError?.(msg);
      return;
    }

    console.info('[PlaybackPlayer] Initializing mpegts.js for:', url);

    const player = mpegts.createPlayer({
      type: 'mpegts',
      url,
      isLive: false,
    }, {
      enableWorker: true,
      lazyLoadMaxDuration: 3 * 60,
      seekType: 'range',
    });

    player.attachMediaElement(video);
    player.load();

    player.on(mpegts.Events.ERROR, (errorType: unknown, errorDetail: unknown, errorInfo: unknown) => {
      console.error('[PlaybackPlayer] mpegts error:', errorType, errorDetail, errorInfo);
      const msg = `Playback error: ${errorDetail || errorType}`;
      setError(msg);
      setIsPlaying(false);
      updateStatus('error');
      onError?.(msg);
    });

    player.on(mpegts.Events.LOADING_COMPLETE, () => {
      console.info('[PlaybackPlayer] mpegts loading complete');
    });

    mpegtsPlayerRef.current = player;

    if (autoPlay) {
      video.play().catch((err) => {
        console.warn('[PlaybackPlayer] Autoplay failed:', err.message);
      });
    }
  }, [autoPlay, onError, updateStatus]);

  /**
   * Initialize native HTML5 playback (MP4, WebM, or native HLS on Safari).
   */
  const initNativePlayer = useCallback((url: string) => {
    const video = videoRef.current;
    if (!video) return;

    console.info('[PlaybackPlayer] Using native HTML5 playback for:', url);

    video.src = url;
    video.load();

    if (autoPlay) {
      video.play().catch((err) => {
        console.warn('[PlaybackPlayer] Autoplay failed:', err.message);
      });
    }
  }, [autoPlay]);

  // ─── Video element event listeners ─────────────────────────────────────────
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleLoadedMetadata = () => {
      setDuration(video.duration);
      setError(null);
      updateStatus('paused');
      if (seekTimeSeconds > 0) {
        video.currentTime = seekTimeSeconds;
      }
    };

    const handlePlay = () => {
      setIsPlaying(true);
      updateStatus('playing');
    };

    const handlePause = () => {
      setIsPlaying(false);
      updateStatus('paused');
    };

    const handleTimeUpdate = () => {
      setCurrentTime(video.currentTime);
    };

    const handleLoadStart = () => {
      updateStatus('loading');
    };

    const handleCanPlay = () => {
      if (video.paused) {
        updateStatus('paused');
      } else {
        updateStatus('playing');
      }
    };

    const handleError = () => {
      if (isWebRTC) return;
      if (mpegtsPlayerRef.current) return;

      const mediaError = video.error;
      const errorMsg = mediaError?.message || `Media error code ${mediaError?.code || 'unknown'}`;
      console.error('[PlaybackPlayer] Native video error:', mediaError);
      setError(errorMsg);
      setIsPlaying(false);
      updateStatus('error');
      onError?.(errorMsg);
    };

    const handleProgress = () => {
      if (video.buffered.length > 0 && video.duration > 0) {
        const bufferedEnd = video.buffered.end(video.buffered.length - 1);
        const percent = (bufferedEnd / video.duration) * 100;
        setBufferPercent(Math.min(100, percent));
      }
    };

    video.addEventListener('loadedmetadata', handleLoadedMetadata);
    video.addEventListener('play', handlePlay);
    video.addEventListener('pause', handlePause);
    video.addEventListener('timeupdate', handleTimeUpdate);
    video.addEventListener('loadstart', handleLoadStart);
    video.addEventListener('canplay', handleCanPlay);
    video.addEventListener('error', handleError);
    video.addEventListener('progress', handleProgress);

    return () => {
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      video.removeEventListener('play', handlePlay);
      video.removeEventListener('pause', handlePause);
      video.removeEventListener('timeupdate', handleTimeUpdate);
      video.removeEventListener('loadstart', handleLoadStart);
      video.removeEventListener('canplay', handleCanPlay);
      video.removeEventListener('error', handleError);
      video.removeEventListener('progress', handleProgress);
    };
  }, [isWebRTC, onError, seekTimeSeconds, updateStatus]);

  // ─── Load media when playbackUrl changes ───────────────────────────────────
  useEffect(() => {
    if (isWebRTC || !playbackUrl) return;

    const resolvedUrl = resolvePlaybackUrl(playbackUrl);
    const mediaType = detectMediaType(resolvedUrl);
    console.info('[PlaybackPlayer] URL changed. Detected type:', mediaType, '| URL:', resolvedUrl);

    // Cleanup previous mpegts player if any
    destroyMpegtsPlayer();

    // Reset state
    setError(null);
    setCurrentTime(0);
    setDuration(0);
    setBufferPercent(0);

    if (mediaType === 'mpegts') {
      initMpegtsPlayer(resolvedUrl);
    } else {
      // Native HTML5 for MP4, WebM, or HLS (Safari supports natively)
      initNativePlayer(resolvedUrl);
    }
  }, [isWebRTC, playbackUrl, destroyMpegtsPlayer, initMpegtsPlayer, initNativePlayer]);

  // ─── Cleanup on unmount ────────────────────────────────────────────────────
  useEffect(() => {
    return () => {
      destroyMpegtsPlayer();
    };
  }, [destroyMpegtsPlayer]);

  // ─── Controls ──────────────────────────────────────────────────────────────

  const handlePlayPause = () => {
    if (videoRef.current) {
      if (videoRef.current.paused) {
        videoRef.current.play();
      } else {
        videoRef.current.pause();
      }
    }
  };

  const handleToggleMute = () => {
    if (videoRef.current) {
      videoRef.current.muted = !videoRef.current.muted;
      setIsMuted(!isMuted);
    }
  };

  const handleSeek = (time: number) => {
    if (videoRef.current) {
      videoRef.current.currentTime = time;
    }
  };

  const handleFrameStep = (direction: 'forward' | 'backward') => {
    if (videoRef.current) {
      const frameStep = 1 / 30;
      const newTime = direction === 'forward'
        ? videoRef.current.currentTime + frameStep
        : videoRef.current.currentTime - frameStep;
      handleSeek(Math.max(0, Math.min(newTime, duration)));
    }
  };

  const handleSpeedChange = () => {
    const speeds = isWebRTC ? [0.5, 1, 2, 4] : [0.25, 0.5, 1, 1.5, 2, 4, 8, 16];
    const currentIdx = speeds.indexOf(playbackSpeed);
    const nextIdx = (currentIdx + 1) % speeds.length;
    const newSpeed = speeds[nextIdx];
    setPlaybackSpeed(newSpeed);
    if (isWebRTC && onSpeedRequested) {
      onSpeedRequested(newSpeed);
    } else if (videoRef.current) {
      videoRef.current.playbackRate = newSpeed;
    }
  };

  const handleToggleFullscreen = async () => {
    if (!containerRef.current) return;
    try {
      if (!isFullscreen) {
        if (containerRef.current.requestFullscreen) {
          await containerRef.current.requestFullscreen();
          setIsFullscreen(true);
        }
      } else {
        if (document.fullscreenElement) {
          await document.exitFullscreen();
          setIsFullscreen(false);
        }
      }
    } catch (err) {
      console.error('[PlaybackPlayer] Fullscreen error:', err);
    }
  };

  const handleRetry = () => {
    setError(null);
    if (playbackUrl) {
      destroyMpegtsPlayer();
      const resolvedUrl = resolvePlaybackUrl(playbackUrl);
      const mediaType = detectMediaType(resolvedUrl);
      if (mediaType === 'mpegts') {
        initMpegtsPlayer(resolvedUrl);
      } else {
        initNativePlayer(resolvedUrl);
      }
    }
  };

  const formatTime = (seconds: number) => {
    if (!isFinite(seconds)) return '00:00:00';
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div
      ref={containerRef}
      className={className}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        background: '#000',
        borderRadius: 8,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        ...style,
      }}
    >
      {/* Video element */}
      <video
        ref={videoRef}
        style={{
          flex: 1,
          minHeight: 0,
          width: '100%',
          objectFit: 'contain',
          background: '#000',
          display: error ? 'none' : 'block',
        }}
      />

      {/* Error overlay */}
      {error && (
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: '#1a1a1a',
            color: '#FF3B3B',
            gap: 12,
            padding: 20,
            textAlign: 'center',
          }}
        >
          <AlertTriangle size={48} />
          <div>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>Playback Error</div>
            <div style={{ fontSize: 12, color: theme.colors.textSecondary }}>{error}</div>
          </div>
          <button
            onClick={handleRetry}
            style={{
              padding: '8px 16px',
              borderRadius: 6,
              background: 'rgba(255,59,59,0.15)',
              border: '1px solid #FF3B3B',
              color: '#FF6B6B',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <RefreshCw size={14} />
            Retry
          </button>
        </div>
      )}

      {/* Loading overlay */}
      {status === 'loading' && !error && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(0,0,0,0.5)',
            zIndex: 10,
          }}
        >
          <RefreshCw
            size={32}
            style={{
              color: '#00E5FF',
              animation: 'spin 1s linear infinite',
            }}
          />
        </div>
      )}

      {/* Control bar — pinned to bottom, never hidden by video */}
      <div
        style={{
          flexShrink: 0,
          background: 'rgba(0,0,0,0.85)',
          padding: '12px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          zIndex: 20,
        }}
      >
        {/* Progress bar */}
        <div
          style={{
            position: 'relative',
            height: 6,
            background: 'rgba(255,255,255,0.1)',
            borderRadius: 3,
            overflow: 'hidden',
            cursor: 'pointer',
          }}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const percent = (e.clientX - rect.left) / rect.width;
            handleSeek(percent * duration);
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              height: '100%',
              width: `${bufferPercent}%`,
              background: 'rgba(255,255,255,0.2)',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              height: '100%',
              width: `${duration > 0 ? (currentTime / duration) * 100 : 0}%`,
              background: '#00E5FF',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: `${duration > 0 ? (currentTime / duration) * 100 : 0}%`,
              top: '50%',
              transform: 'translate(-50%, -50%)',
              width: 12,
              height: 12,
              background: '#00E5FF',
              borderRadius: '50%',
              boxShadow: '0 0 8px #00E5FF',
              opacity: isPlaying ? 1 : 0.6,
            }}
          />
        </div>

        {/* Controls row */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          {/* Left controls */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              onClick={handlePlayPause}
              title={isPlaying ? 'Pause' : 'Play'}
              style={{
                width: 36,
                height: 36,
                borderRadius: 6,
                background: 'rgba(0,229,255,0.15)',
                border: '1px solid #00E5FF',
                color: '#00E5FF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              {isPlaying ? <Pause size={18} /> : <Play size={18} />}
            </button>

            <button
              onClick={() => {
                if (isWebRTC && onSeekRequested) {
                  const targetMs = start.getTime() + (currentTime - 10) * 1000;
                  onSeekRequested(new Date(targetMs));
                } else {
                  handleSeek(Math.max(0, currentTime - 10));
                }
              }}
              title="Seek -10 seconds"
              style={{
                height: 32,
                padding: '0 8px',
                borderRadius: 6,
                background: 'transparent',
                border: `1px solid ${theme.colors.border}`,
                color: theme.colors.textSecondary,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 700,
                fontFamily: 'monospace',
              }}
            >
              -10s
            </button>

            <button
              onClick={() => {
                if (isWebRTC && onSeekRequested) {
                  const targetMs = start.getTime() + (currentTime + 10) * 1000;
                  onSeekRequested(new Date(targetMs));
                } else {
                  handleSeek(Math.min(duration, currentTime + 10));
                }
              }}
              title="Seek +10 seconds"
              style={{
                height: 32,
                padding: '0 8px',
                borderRadius: 6,
                background: 'transparent',
                border: `1px solid ${theme.colors.border}`,
                color: theme.colors.textSecondary,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 700,
                fontFamily: 'monospace',
              }}
            >
              +10s
            </button>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                color: theme.colors.textSecondary,
                fontFamily: 'monospace',
              }}
            >
              <Clock size={14} />
              <span>{formatTime(currentTime)}</span>
              <span>/</span>
              <span>{formatTime(duration)}</span>
            </div>
          </div>

          {/* Right controls */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {onSnapshot && (
              <button
                onClick={onSnapshot}
                title="Capture snapshot"
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 6,
                  background: 'transparent',
                  border: `1px solid ${theme.colors.border}`,
                  color: theme.colors.textSecondary,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <Camera size={14} />
              </button>
            )}
            <button
              onClick={handleSpeedChange}
              title={`Playback speed: ${playbackSpeed}x (click to cycle)`}
              style={{
                height: 32,
                padding: '0 10px',
                borderRadius: 6,
                background: playbackSpeed !== 1 ? 'rgba(0,229,255,0.15)' : 'transparent',
                border: `1px solid ${playbackSpeed !== 1 ? '#00E5FF' : theme.colors.border}`,
                color: playbackSpeed !== 1 ? '#00E5FF' : theme.colors.textSecondary,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 700,
                fontFamily: 'monospace',
              }}
            >
              {playbackSpeed}x
            </button>

            <button
              onClick={handleToggleMute}
              title={isMuted ? 'Unmute' : 'Mute'}
              style={{
                width: 32,
                height: 32,
                borderRadius: 6,
                background: 'transparent',
                border: `1px solid ${theme.colors.border}`,
                color: isMuted ? '#FF3B3B' : theme.colors.textSecondary,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>

            {onReturnToLive && (
              <button
                onClick={onReturnToLive}
                title="Return to Live View"
                style={{
                  height: 32,
                  padding: '0 10px',
                  borderRadius: 6,
                  background: 'rgba(0,255,156,0.12)',
                  border: '1px solid rgba(0,255,156,0.3)',
                  color: '#00FF9C',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                ● Live
              </button>
            )}

            <button
              onClick={handleToggleFullscreen}
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              style={{
                width: 32,
                height: 32,
                borderRadius: 6,
                background: 'transparent',
                border: `1px solid ${theme.colors.border}`,
                color: isFullscreen ? '#00E5FF' : theme.colors.textSecondary,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </button>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}

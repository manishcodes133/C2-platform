import { getApiBaseUrl } from "../../../api/endpoints";
/**
 * PlaybackPlayer Component
 * ========================
 * Dedicated video player for recorded video playback with Milestone XProtect-style timeline.
 * ONLY displays recorded video - NEVER shows live stream.
 *
 * Supports:
 * - HTML5 video (MP4, WebM)
 * - HLS streams (.m3u8) via native or hls.js
 * - MPEG-TS (.ts) via mpegts.js
 * - Milestone XProtect WebRTC playback streams
 *
 * Timeline features:
 * - Absolute date/time scale with dynamic clock labels (e.g. 14:20 | 14:30 | 14:40...)
 * - Vertical tick marks for intervals
 * - Camera name column on the left of the recording track
 * - Striped recording availability bars across actual intervals with accurate gaps
 * - Vertical playhead with datetime tooltip ("11 Sep 2026, 15:20:03")
 * - Milestone-style transport controls: |<  <  || / ▶  >  >|
 * - Playback speed, volume, snapshot, Live return, and fullscreen
 */

import { useRef, useEffect, useState, useCallback, useMemo } from 'react';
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
  Camera,
  Radio,
  ChevronLeft,
  ChevronRight,
  Calendar,
  Clock,
} from 'lucide-react';
import mpegts from 'mpegts.js';
import type { Player as MpegtsPlayer } from 'mpegts.js';
import { useTheme } from '../../../context/ThemeContext';
import type { VMSPlaybackResponse, VMSRecording } from '../api';
import { useMilestonePlaybackWebRTC } from '../hooks/useMilestonePlaybackWebRTC';
import { captureFrameFromVideo, type SnapshotResult } from '../hooks/useSnapshot';

interface PlaybackPlayerProps {
  playbackUrl?: string;
  playbackData?: VMSPlaybackResponse | null;
  cameraId?: string;
  cameraName?: string;
  recordings?: VMSRecording[];
  start: Date;
  end: Date;
  autoPlay?: boolean;
  seekTimeSeconds?: number;
  onSnapshot?: (snapshot?: SnapshotResult) => void;
  onError?: (error: string) => void;
  onStatusChange?: (status: 'idle' | 'loading' | 'playing' | 'paused' | 'error') => void;
  onSeekRequested?: (newTime: Date) => void;
  onSpeedRequested?: (speed: number) => void;
  onReturnToLive?: () => void;
  onTimeUpdate?: (currentTime: Date) => void;
  className?: string;
  style?: React.CSSProperties;
}

type PlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

/**
 * Format playback date and time for Milestone-style readout:
 * - dateStr: "YYYY-MM-DD"
 * - timeStr: "HH:MM:SS"
 */
function formatPlaybackTimestamp(d: Date | number): { dateStr: string; timeStr: string; fullStr: string } {
  const date = typeof d === 'number' ? new Date(d) : d;
  if (isNaN(date.getTime())) {
    return { dateStr: '--', timeStr: '--:--:--', fullStr: '--' };
  }
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');

  const dateStr = `${year}-${month}-${day}`;
  const timeStr = `${hh}:${mm}:${ss}`;
  const fullStr = `${dateStr}  ${timeStr}`;
  return { dateStr, timeStr, fullStr };
}

/**
 * Format date for playhead tooltip: e.g. "11 Sep 2026, 15:20:03"
 */
function formatPlayheadDateTime(d: Date): string {
  if (isNaN(d.getTime())) return '--';
  const day = d.getDate();
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const month = months[d.getMonth()];
  const year = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${day} ${month} ${year}, ${hh}:${mm}:${ss}`;
}

/**
 * Calculate dynamic tick intervals based on range span.
 * Returns nice round clock interval steps (e.g. 10m for ~2h).
 */
function calculateTimelineTicks(rangeStartMs: number, rangeEndMs: number) {
  const spanMs = Math.max(1000, rangeEndMs - rangeStartMs);
  const spanSec = spanMs / 1000;

  // Nice intervals in seconds
  const candidateSteps = [
    10, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14400, 21600, 43200, 86400
  ];
  const idealStepSec = spanSec / 10;
  const stepSec = candidateSteps.reduce((prev, curr) =>
    Math.abs(curr - idealStepSec) < Math.abs(prev - idealStepSec) ? curr : prev,
    candidateSteps[0]
  );
  const stepMs = stepSec * 1000;

  const firstTickMs = Math.ceil(rangeStartMs / stepMs) * stepMs;
  const ticks: { ms: number; pct: number; label: string }[] = [];

  for (let ms = firstTickMs; ms <= rangeEndMs; ms += stepMs) {
    const pct = ((ms - rangeStartMs) / spanMs) * 100;
    const date = new Date(ms);
    const label = stepSec < 60
      ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
      : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });

    ticks.push({ ms, pct, label });
  }

  return { stepSec, ticks };
}

/**
 * Resolve a playback URL to an absolute URL.
 */
function resolvePlaybackUrl(url: string): string {
  if (!url) return url;
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  const apiBase = (import.meta as any).env?.VITE_API_BASE_URL
    || (import.meta as any).env?.VITE_API_URL
    || getApiBaseUrl();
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
  if (lower.includes('playback-stream') || lower.includes('.ts')) return 'mpegts';
  return 'native';
}

export default function PlaybackPlayer({
  playbackUrl,
  playbackData,
  cameraId,
  cameraName = 'Camera',
  recordings = [],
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
  onTimeUpdate,
  className,
  style,
}: PlaybackPlayerProps) {
  const { theme } = useTheme();
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const timelineTrackRef = useRef<HTMLDivElement>(null);
  const mpegtsPlayerRef = useRef<MpegtsPlayer | null>(null);

  const isWebRTC = playbackData?.protocol === 'WebRTC' || Boolean(playbackData?.offer_sdp);
  const activeCameraId = cameraId || playbackData?.camera_id || '';

  // ── Stable callback refs ──────────────────────────────────────────────────────
  // Callbacks from parent (onError, onStatusChange, etc.) may be recreated each
  // render if the parent doesn't memoize them. Storing them in refs means our
  // heavy useCallbacks (initMpegtsPlayer, destroyMpegtsPlayer) don't need to
  // list them as dependencies, preventing infinite re-initialization loops.
  const onErrorRef = useRef(onError);
  const onStatusChangeRef = useRef(onStatusChange);
  const onTimeUpdateRef = useRef(onTimeUpdate);
  useEffect(() => { onErrorRef.current = onError; }, [onError]);
  useEffect(() => { onStatusChangeRef.current = onStatusChange; }, [onStatusChange]);
  useEffect(() => { onTimeUpdateRef.current = onTimeUpdate; }, [onTimeUpdate]);

  const {
    stream: webrtcStream,
    status: webrtcStatus,
    error: webrtcError,
  } = useMilestonePlaybackWebRTC(activeCameraId, isWebRTC ? (playbackData ?? null) : null);

  const [status, setStatus] = useState<PlaybackStatus>('idle');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);

  // ── Absolute Date/Time Timeline State ─────────────────────────────────────
  const rangeStartMs = useMemo(() => start.getTime(), [start]);
  const rangeEndMs = useMemo(() => end.getTime(), [end]);
  const spanMs = useMemo(() => Math.max(1000, rangeEndMs - rangeStartMs), [rangeStartMs, rangeEndMs]);

  // Base timestamp for current playback session (from Milestone playbackTimeNode or start)
  const sessionBaseMs = useMemo(() => {
    const raw = playbackData?.playback_time || playbackData?.start;
    if (raw) {
      const parsed = new Date(raw).getTime();
      if (!isNaN(parsed)) return parsed;
    }
    return rangeStartMs;
  }, [playbackData?.playback_time, playbackData?.start, rangeStartMs]);

  // Current playback position in epoch ms
  const [currentPlaybackMs, setCurrentPlaybackMs] = useState<number>(sessionBaseMs);
  const [hoverMs, setHoverMs] = useState<number | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);

  // High-precision synchronization refs for continuous playback
  const isSeekingRef = useRef(false);
  const anchorPlaybackMsRef = useRef<number>(sessionBaseMs);
  const anchorVideoTimeRef = useRef<number>(0);
  const anchorWallTimeRef = useRef<number>(performance.now());
  const playbackSpeedRef = useRef<number>(playbackSpeed);
  playbackSpeedRef.current = playbackSpeed;

  // Sync sessionBaseMs to currentPlaybackMs when new playback session is initialized
  useEffect(() => {
    setCurrentPlaybackMs(sessionBaseMs);
    anchorPlaybackMsRef.current = sessionBaseMs;
    anchorVideoTimeRef.current = videoRef.current?.currentTime || 0;
    anchorWallTimeRef.current = performance.now();
    isSeekingRef.current = false;
  }, [sessionBaseMs]);

  // Continuous high-frequency playback timer ticker (runs smoothly while playing)
  useEffect(() => {
    if (!isPlaying) return;

    anchorVideoTimeRef.current = videoRef.current?.currentTime || 0;
    anchorWallTimeRef.current = performance.now();

    const interval = window.setInterval(() => {
      if (isScrubbing || isSeekingRef.current) return;

      const video = videoRef.current;
      const speed = playbackSpeedRef.current;
      const now = performance.now();

      let nextMs = anchorPlaybackMsRef.current;

      if (video && !video.paused) {
        const currentVideoSec = video.currentTime;
        const deltaSec = currentVideoSec - anchorVideoTimeRef.current;

        if (deltaSec > 0.005) {
          nextMs = Math.round(anchorPlaybackMsRef.current + (deltaSec * 1000 * speed));
        } else {
          const wallElapsedSec = (now - anchorWallTimeRef.current) / 1000;
          nextMs = Math.round(anchorPlaybackMsRef.current + (wallElapsedSec * 1000 * speed));
        }
      }

      const clampedMs = Math.max(rangeStartMs, Math.min(rangeEndMs, nextMs));
      setCurrentPlaybackMs(clampedMs);
    }, 100);

    return () => {
      clearInterval(interval);
    };
  }, [isPlaying, isScrubbing, rangeStartMs, rangeEndMs]);

  // Computed formatted timestamp object for display
  const playbackTimestamp = useMemo(
    () => formatPlaybackTimestamp(currentPlaybackMs),
    [currentPlaybackMs]
  );

  // Notify parent component of playhead position
  useEffect(() => {
    if (currentPlaybackMs) {
      onTimeUpdateRef.current?.(new Date(currentPlaybackMs));
    }
    // onTimeUpdate accessed via ref — not a dep
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPlaybackMs]);

  // Compute ticks
  const { ticks } = useMemo(
    () => calculateTimelineTicks(rangeStartMs, rangeEndMs),
    [rangeStartMs, rangeEndMs]
  );

  const updateStatus = useCallback((newStatus: PlaybackStatus) => {
    setStatus(newStatus);
    onStatusChangeRef.current?.(newStatus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // stable — reads latest onStatusChange via ref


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
      onErrorRef.current?.(msg);
      return;
    }

    updateStatus('loading');

    const player = mpegts.createPlayer({
      type: 'mpegts',
      url,
      isLive: false,
    }, {
      enableWorker: true,
      lazyLoad: false,
      lazyLoadMaxDuration: 3 * 60,
      seekType: 'range',
      // reuseRedirectedURL: true,
      autoCleanupSourceBuffer: true,
    });

    player.attachMediaElement(video);
    player.load();

    player.on(mpegts.Events.ERROR, (errorType: unknown, errorDetail: unknown, errorInfo: unknown) => {
      console.error('[PlaybackPlayer] mpegts error:', errorType, errorDetail, errorInfo);
      const msg = `Playback error: ${errorDetail || errorType}`;
      setError(msg);
      setIsPlaying(false);
      updateStatus('error');
      onErrorRef.current?.(msg);
    });

    // mpegts.js fires MEDIA_INFO once metadata is parsed and buffering begins.
    // At that point the video is ready to play — transition status to 'paused' so
    // the play button becomes active even if canplay hasn't fired yet.
    player.on(mpegts.Events.MEDIA_INFO, () => {
      console.log('[PlaybackPlayer] mpegts MEDIA_INFO received — stream ready');
      if (!video.paused) return; // already playing
      updateStatus('paused');
    });

    mpegtsPlayerRef.current = player;

    // mpegts.Player.play() returns a Promise<void> — safe to .catch().
    // Only auto-start if explicitly requested; otherwise wait for user to press play.
    if (autoPlay) {
      player.play().catch((err: Error) => {
        console.warn('[PlaybackPlayer] mpegts autoplay blocked:', err.message);
      });
    }
  }, [autoPlay, updateStatus]); // onError accessed via ref — not a dep


  /**
   * Initialize native HTML5 playback (MP4, WebM, etc.).
   */
  const initNativePlayer = useCallback((url: string) => {
    const video = videoRef.current;
    if (!video) return;

    video.src = url;
    video.load();

    if (autoPlay) {
      video.play().catch((err) => {
        console.warn('[PlaybackPlayer] Autoplay failed:', err.message);
      });
    }
  }, [autoPlay]);

  // ── Video element event listeners ──────────────────────────────────────────
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handlePlay = () => {
      setIsPlaying(true);
      updateStatus('playing');
      anchorVideoTimeRef.current = video.currentTime;
      anchorWallTimeRef.current = performance.now();
    };

    const handlePause = () => {
      setIsPlaying(false);
      updateStatus('paused');
      anchorPlaybackMsRef.current = currentPlaybackMs;
      anchorVideoTimeRef.current = video.currentTime;
      anchorWallTimeRef.current = performance.now();
    };

    const handleTimeUpdate = () => {
      if (!isScrubbing && !isSeekingRef.current) {
        const speed = playbackSpeedRef.current;
        const elapsedSec = video.currentTime;
        if (elapsedSec > 0) {
          const computedMs = Math.round(sessionBaseMs + (elapsedSec * 1000 * speed));
          const clampedMs = Math.max(rangeStartMs, Math.min(rangeEndMs, computedMs));
          setCurrentPlaybackMs(clampedMs);
          anchorPlaybackMsRef.current = clampedMs;
          anchorVideoTimeRef.current = elapsedSec;
          anchorWallTimeRef.current = performance.now();
        }
      }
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
      setError(errorMsg);
      setIsPlaying(false);
      updateStatus('error');
      onErrorRef.current?.(errorMsg);
    };

    video.addEventListener('play', handlePlay);
    video.addEventListener('pause', handlePause);
    video.addEventListener('timeupdate', handleTimeUpdate);
    video.addEventListener('loadstart', handleLoadStart);
    video.addEventListener('canplay', handleCanPlay);
    video.addEventListener('error', handleError);

    return () => {
      video.removeEventListener('play', handlePlay);
      video.removeEventListener('pause', handlePause);
      video.removeEventListener('timeupdate', handleTimeUpdate);
      video.removeEventListener('loadstart', handleLoadStart);
      video.removeEventListener('canplay', handleCanPlay);
      video.removeEventListener('error', handleError);
    };
  }, [isWebRTC, sessionBaseMs, isScrubbing, updateStatus]); // onError accessed via ref


  // Load media when playbackUrl changes (for non-WebRTC)
  useEffect(() => {
    if (isWebRTC || !playbackUrl) return;

    const resolvedUrl = resolvePlaybackUrl(playbackUrl);
    const mediaType = detectMediaType(resolvedUrl);

    destroyMpegtsPlayer();
    setError(null);

    if (mediaType === 'mpegts') {
      initMpegtsPlayer(resolvedUrl);
    } else {
      initNativePlayer(resolvedUrl);
    }
  }, [isWebRTC, playbackUrl, destroyMpegtsPlayer, initMpegtsPlayer, initNativePlayer]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      destroyMpegtsPlayer();
    };
  }, [destroyMpegtsPlayer]);

  // ── Seeking & Transport Handlers ───────────────────────────────────────────

  const seekToMs = useCallback((targetMs: number) => {
    const clampedMs = Math.max(rangeStartMs, Math.min(rangeEndMs, targetMs));
    setCurrentPlaybackMs(clampedMs);
    isSeekingRef.current = true;
    anchorPlaybackMsRef.current = clampedMs;
    anchorVideoTimeRef.current = videoRef.current ? videoRef.current.currentTime : 0;
    anchorWallTimeRef.current = performance.now();

    const targetDate = new Date(clampedMs);
    onTimeUpdate?.(targetDate);

    if (isWebRTC && onSeekRequested) {
      onSeekRequested(targetDate);
    } else if (videoRef.current) {
      // For static video, map to HTML video duration
      const offsetSeconds = Math.max(0, (clampedMs - rangeStartMs) / 1000);
      videoRef.current.currentTime = offsetSeconds;
      isSeekingRef.current = false;
    }
  }, [rangeStartMs, rangeEndMs, isWebRTC, onSeekRequested, onTimeUpdate]);

  const handleTimelineClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!timelineTrackRef.current) return;
    const rect = timelineTrackRef.current.getBoundingClientRect();
    const clickPct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetMs = rangeStartMs + Math.round(clickPct * spanMs);
    seekToMs(targetMs);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!timelineTrackRef.current) return;
    const rect = timelineTrackRef.current.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ms = rangeStartMs + Math.round(pct * spanMs);
    setHoverMs(ms);
  };

  const handlePlayPause = () => {
    const video = videoRef.current;
    if (!video) return;

    const mpegtsPlayer = mpegtsPlayerRef.current;

    if (video.paused) {
      if (mpegtsPlayer) {
        // mpegts.js manages the video element internally — calling mpegtsPlayer.play()
        // is sufficient; do NOT also call video.play() as it causes a race condition.
        mpegtsPlayer.play().catch((err: Error) => {
          console.warn('[PlaybackPlayer] mpegts play() failed:', err.message);
        });
      } else {
        // Native HTML5 player (MP4, WebM, etc.)
        video.play().catch((err: Error) => {
          console.warn('[PlaybackPlayer] play() failed:', err.message);
        });
      }
    } else {
      if (mpegtsPlayer) {
        mpegtsPlayer.pause();
      } else {
        video.pause();
      }
    }
  };

  const handleToggleMute = () => {
    if (videoRef.current) {
      videoRef.current.muted = !videoRef.current.muted;
      setIsMuted(!isMuted);
    }
  };

  const handleSnapshotClick = useCallback(() => {
    if (videoRef.current) {
      const snap = captureFrameFromVideo(
        videoRef.current,
        cameraName,
        activeCameraId,
        currentPlaybackMs ? new Date(currentPlaybackMs) : undefined
      );
      if (snap) {
        onSnapshot?.(snap);
        return;
      }
    }
    onSnapshot?.();
  }, [cameraName, activeCameraId, currentPlaybackMs, onSnapshot]);

  const handleSpeedChange = (speed: number) => {
    setPlaybackSpeed(speed);
    playbackSpeedRef.current = speed;

    if (videoRef.current) {
      try {
        videoRef.current.playbackRate = speed;
      } catch (err) {
        console.warn('[PlaybackPlayer] playbackRate error:', err);
      }
    }

    if (isWebRTC && onSpeedRequested) {
      onSpeedRequested(speed);
    }

    anchorPlaybackMsRef.current = currentPlaybackMs;
    anchorVideoTimeRef.current = videoRef.current ? videoRef.current.currentTime : 0;
    anchorWallTimeRef.current = performance.now();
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
    if (playbackUrl && !isWebRTC) {
      destroyMpegtsPlayer();
      const resolvedUrl = resolvePlaybackUrl(playbackUrl);
      const mediaType = detectMediaType(resolvedUrl);
      if (mediaType === 'mpegts') {
        initMpegtsPlayer(resolvedUrl);
      } else {
        initNativePlayer(resolvedUrl);
      }
    } else if (isWebRTC && onSeekRequested) {
      onSeekRequested(new Date(currentPlaybackMs));
    }
  };

  // Playhead percentage bounded [0, 100]
  const playheadPct = Math.max(0, Math.min(100, ((currentPlaybackMs - rangeStartMs) / spanMs) * 100));
  const hoverPct = hoverMs !== null ? Math.max(0, Math.min(100, ((hoverMs - rangeStartMs) / spanMs) * 100)) : null;

  // Recording availability intervals to render
  const visibleIntervals = useMemo(() => {
    if (recordings.length > 0) {
      return recordings
        .map((rec, i) => {
          const rStart = new Date(rec.start).getTime();
          const rEnd = new Date(rec.end).getTime();
          const vStart = Math.max(rangeStartMs, rStart);
          const vEnd = Math.min(rangeEndMs, rEnd);
          if (vEnd <= vStart) return null;
          const left = ((vStart - rangeStartMs) / spanMs) * 100;
          const width = ((vEnd - vStart) / spanMs) * 100;
          return {
            id: rec.id || `rec-${i}`,
            left,
            width,
            start: rec.start,
            end: rec.end,
            hasMotion: rec.has_motion,
          };
        })
        .filter(Boolean) as { id: string; left: number; width: number; start: string; end: string; hasMotion?: boolean }[];
    }

    // Default continuous availability across requested range if no individual segments
    return [
      {
        id: 'range-bar',
        left: 0,
        width: 100,
        start: new Date(rangeStartMs).toISOString(),
        end: new Date(rangeEndMs).toISOString(),
        hasMotion: false,
      },
    ];
  }, [recordings, rangeStartMs, rangeEndMs, spanMs]);

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div
      ref={containerRef}
      className={className}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        background: '#070b0b',
        borderRadius: 8,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        userSelect: 'none',
        ...style,
      }}
    >
      {/* Video element viewport */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          position: 'relative',
          background: '#000',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <video
          ref={videoRef}
          playsInline
          muted={isMuted}
          crossOrigin="anonymous"
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            background: '#000',
            display: error ? 'none' : 'block',
          }}
        />

        {/* Error overlay */}
        {error && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              background: '#0e1414',
              color: '#FF3B3B',
              gap: 12,
              padding: 20,
              textAlign: 'center',
              zIndex: 10,
            }}
          >
            <AlertTriangle size={44} />
            <div>
              <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 4 }}>Playback Error</div>
              <div style={{ fontSize: 12, color: theme.colors.textSecondary }}>{error}</div>
            </div>
            <button
              onClick={handleRetry}
              style={{
                padding: '7px 14px',
                borderRadius: 4,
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
              <RefreshCw size={13} />
              Retry
            </button>
          </div>
        )}

        {/* Loading spinner */}
        {status === 'loading' && !error && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'rgba(0,0,0,0.55)',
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
      </div>

      {/* ─── MILESTONE-STYLE PLAYBACK TIMELINE CONSOLE ───────────────────────── */}
      <div
        style={{
          flexShrink: 0,
          background: '#0a1111',
          borderTop: '1px solid #202b2b',
          display: 'flex',
          flexDirection: 'column',
          zIndex: 20,
        }}
      >
        {/* Milestone Ruler & Recording Lane Wrapper */}
        <div
          style={{
            position: 'relative',
            paddingTop: 28, // space for tick labels and playhead tooltip
            paddingBottom: 6,
            paddingLeft: 12,
            paddingRight: 12,
          }}
        >
          {/* Playhead Datetime Tooltip */}
          <div
            style={{
              position: 'absolute',
              left: `calc(190px + (100% - 190px - 24px) * ${playheadPct / 100})`,
              top: 4,
              transform: 'translateX(-50%)',
              background: '#e9eeee',
              color: '#131b1b',
              padding: '2px 7px',
              borderRadius: 3,
              fontSize: 10,
              fontWeight: 800,
              fontFamily: 'monospace',
              whiteSpace: 'nowrap',
              boxShadow: '0 2px 8px rgba(0,0,0,0.7)',
              zIndex: 25,
              pointerEvents: 'none',
              letterSpacing: '0.02em',
            }}
          >
            {formatPlayheadDateTime(new Date(currentPlaybackMs))}
            {/* Downward triangle pointer */}
            <div
              style={{
                position: 'absolute',
                bottom: -4,
                left: '50%',
                transform: 'translateX(-50%)',
                width: 0,
                height: 0,
                borderLeft: '4px solid transparent',
                borderRight: '4px solid transparent',
                borderTop: '4px solid #e9eeee',
              }}
            />
          </div>

          {/* Hover Tooltip */}
          {hoverMs !== null && hoverPct !== null && (
            <div
              style={{
                position: 'absolute',
                left: `calc(190px + (100% - 190px - 24px) * ${hoverPct / 100})`,
                top: 4,
                transform: 'translateX(-50%)',
                background: 'rgba(30,45,45,0.92)',
                color: '#00E5FF',
                border: '1px solid #00E5FF66',
                padding: '1px 6px',
                borderRadius: 3,
                fontSize: 9,
                fontWeight: 700,
                fontFamily: 'monospace',
                whiteSpace: 'nowrap',
                zIndex: 24,
                pointerEvents: 'none',
              }}
            >
              {formatPlayheadDateTime(new Date(hoverMs))}
            </div>
          )}

          {/* Lane Grid: Camera Column (190px) + Interactive Track Area */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '190px 1fr',
              gap: 8,
              alignItems: 'stretch',
            }}
          >
            {/* Left: Camera Name Badge */}
            <div
              style={{
                background: '#1d2727',
                border: '1px solid #2a3838',
                borderRadius: 4,
                padding: '4px 10px',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                minWidth: 0,
                height: 38,
              }}
              title={cameraName}
            >
              <Camera size={13} color="#00E5FF" style={{ flexShrink: 0 }} />
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: '#d0dfdf',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  fontFamily: 'system-ui, -apple-system, sans-serif',
                }}
              >
                {cameraName}
              </span>
            </div>

            {/* Right: Ruler + Recording Track */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                position: 'relative',
              }}
            >
              {/* Ticks Row with Vertical Tick Marks and Labels */}
              <div
                style={{
                  position: 'relative',
                  height: 18,
                  marginBottom: 2,
                }}
              >
                {ticks.map((t, idx) => (
                  <div
                    key={idx}
                    style={{
                      position: 'absolute',
                      left: `${t.pct}%`,
                      transform: 'translateX(-50%)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      pointerEvents: 'none',
                    }}
                  >
                    <span
                      style={{
                        fontSize: 9,
                        color: '#9cb1b1',
                        fontFamily: 'monospace',
                        fontWeight: 600,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {t.label}
                    </span>
                    <div
                      style={{
                        width: 1,
                        height: 5,
                        background: '#3d4f4f',
                        marginTop: 1,
                      }}
                    />
                  </div>
                ))}
              </div>

              {/* Recording Track Lane */}
              <div
                ref={timelineTrackRef}
                onClick={handleTimelineClick}
                onMouseMove={handleMouseMove}
                onMouseLeave={() => setHoverMs(null)}
                style={{
                  height: 20,
                  background: '#0d1515',
                  border: '1px solid #253333',
                  borderRadius: 3,
                  position: 'relative',
                  cursor: 'pointer',
                  overflow: 'hidden',
                }}
              >
                {/* Recording Availability Blocks */}
                {visibleIntervals.map((interval) => (
                  <div
                    key={interval.id}
                    title={`Recording: ${new Date(interval.start).toLocaleTimeString()} → ${new Date(interval.end).toLocaleTimeString()}`}
                    style={{
                      position: 'absolute',
                      left: `${interval.left}%`,
                      width: `${Math.max(interval.width, 0.4)}%`,
                      top: 1,
                      bottom: 1,
                      background: 'repeating-linear-gradient(135deg, #1d3f3f 0, #1d3f3f 6px, #132b2b 6px, #132b2b 12px)',
                      borderTop: '1px solid #00E5FF99',
                      borderBottom: '1px solid #00E5FF99',
                      borderRadius: 1,
                    }}
                  />
                ))}

                {/* Hover line */}
                {hoverPct !== null && (
                  <div
                    style={{
                      position: 'absolute',
                      left: `${hoverPct}%`,
                      top: 0,
                      bottom: 0,
                      width: 1,
                      background: 'rgba(255,255,255,0.4)',
                      pointerEvents: 'none',
                      zIndex: 8,
                    }}
                  />
                )}

                {/* Vertical Playhead Line */}
                <div
                  style={{
                    position: 'absolute',
                    left: `${playheadPct}%`,
                    top: 0,
                    bottom: 0,
                    width: 2,
                    background: '#ffffff',
                    boxShadow: '0 0 7px #00E5FF, 0 0 2px #fff',
                    pointerEvents: 'none',
                    zIndex: 10,
                  }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* ─── TRANSPORT CONTROLS ROW ────────────────────────────────────────── */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '8px 16px 10px',
            borderTop: '1px solid #162020',
          }}
        >
          {/* Milestone Transport Buttons: |<  <  || / ▶  >  >| */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {/* First / Start of timeline */}
            <button
              onClick={() => seekToMs(rangeStartMs)}
              title="Start of timeline (|<)"
              style={{
                width: 32,
                height: 32,
                borderRadius: 4,
                background: 'transparent',
                border: '1px solid #2a3b3b',
                color: '#b0c4c4',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              {'|<'}
            </button>

            {/* Back 10 seconds */}
            <button
              onClick={() => seekToMs(currentPlaybackMs - 10000)}
              title="Back 10 seconds (<)"
              style={{
                width: 32,
                height: 32,
                borderRadius: 4,
                background: 'transparent',
                border: '1px solid #2a3b3b',
                color: '#b0c4c4',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              <ChevronLeft size={16} />
            </button>

            {/* Play / Pause */}
            <button
              onClick={handlePlayPause}
              title={isPlaying ? 'Pause (||)' : 'Play (▶)'}
              style={{
                width: 36,
                height: 32,
                borderRadius: 4,
                background: 'rgba(0,229,255,0.15)',
                border: '1px solid #00E5FF',
                color: '#00E5FF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              {isPlaying ? <Pause size={16} /> : <Play size={16} />}
            </button>

            {/* Forward 10 seconds */}
            <button
              onClick={() => seekToMs(currentPlaybackMs + 10000)}
              title="Forward 10 seconds (>)"
              style={{
                width: 32,
                height: 32,
                borderRadius: 4,
                background: 'transparent',
                border: '1px solid #2a3b3b',
                color: '#b0c4c4',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              <ChevronRight size={16} />
            </button>

            {/* Last / End of timeline */}
            <button
              onClick={() => seekToMs(rangeEndMs)}
              title="End of timeline (>|)"
              style={{
                width: 32,
                height: 32,
                borderRadius: 4,
                background: 'transparent',
                border: '1px solid #2a3b3b',
                color: '#b0c4c4',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              {'>|'}
            </button>

            {/* Speed Selector */}
            <select
              value={playbackSpeed}
              onChange={(e) => handleSpeedChange(parseFloat(e.target.value))}
              aria-label="Playback speed"
              style={{
                height: 30,
                padding: '0 6px',
                borderRadius: 4,
                background: '#141d1d',
                border: '1px solid #2a3b3b',
                color: playbackSpeed !== 1 ? '#00E5FF' : '#b0c4c4',
                fontSize: 11,
                fontWeight: 700,
                fontFamily: 'monospace',
                cursor: 'pointer',
                outline: 'none',
                marginLeft: 4,
              }}
            >
              <option value="0.25">0.25x</option>
              <option value="0.5">0.5x</option>
              <option value="1">1x</option>
              <option value="2">2x</option>
              <option value="4">4x</option>
              <option value="8">8x</option>
              <option value="16">16x</option>
            </select>
          </div>

          {/* ─── MILESTONE-STYLE PLAYBACK TIMESTAMP READOUT ─────────────────── */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              background: '#0d1515',
              border: '1px solid #1f2f2f',
              borderRadius: 6,
              padding: '4px 12px',
              boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.5)',
            }}
            title="Milestone Recorded Playback Timestamp"
          >
            {/* Live / Paused playback state indicator */}
            <div
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: isPlaying ? '#00FF9C' : '#FFB020',
                boxShadow: isPlaying ? '0 0 6px #00FF9C' : '0 0 4px #FFB020',
                flexShrink: 0,
              }}
              title={isPlaying ? 'Playback Playing' : 'Playback Paused'}
            />

            {/* Date Display: YYYY-MM-DD */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <Calendar size={13} color="#00E5FF" style={{ opacity: 0.85, flexShrink: 0 }} />
              <span
                style={{
                  fontFamily: 'monospace, "Courier New", Courier',
                  fontSize: 12,
                  fontWeight: 700,
                  color: '#b0c4c4',
                  letterSpacing: '0.04em',
                }}
              >
                {playbackTimestamp.dateStr}
              </span>
            </div>

            {/* Divider */}
            <div style={{ width: 1, height: 14, background: '#253636', flexShrink: 0 }} />

            {/* Time Display: HH:MM:SS */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <Clock size={13} color="#00E5FF" style={{ opacity: 0.85, flexShrink: 0 }} />
              <span
                style={{
                  fontFamily: 'monospace, "Courier New", Courier',
                  fontSize: 13,
                  fontWeight: 800,
                  color: '#00E5FF',
                  letterSpacing: '0.06em',
                  textShadow: '0 0 8px rgba(0, 229, 255, 0.35)',
                }}
              >
                {playbackTimestamp.timeStr}
              </span>
            </div>

            {/* Playback speed indicator if not 1x */}
            {playbackSpeed !== 1 && (
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  color: '#FFB020',
                  background: 'rgba(255,176,32,0.12)',
                  border: '1px solid rgba(255,176,32,0.3)',
                  borderRadius: 3,
                  padding: '1px 4px',
                  fontFamily: 'monospace',
                  letterSpacing: '0.02em',
                }}
              >
                {playbackSpeed}x
              </span>
            )}
          </div>

          {/* Right Controls: Snapshot, Volume, Live View, Fullscreen */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {onSnapshot && (
              <button
                onClick={handleSnapshotClick}
                title="Capture Snapshot"
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 4,
                  background: 'transparent',
                  border: '1px solid #2a3b3b',
                  color: '#b0c4c4',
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
              onClick={handleToggleMute}
              title={isMuted ? 'Unmute' : 'Mute'}
              style={{
                width: 32,
                height: 32,
                borderRadius: 4,
                background: 'transparent',
                border: '1px solid #2a3b3b',
                color: isMuted ? '#FF3B3B' : '#b0c4c4',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              {isMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
            </button>

            {onReturnToLive && (
              <button
                onClick={onReturnToLive}
                title="Return to Live View"
                style={{
                  height: 30,
                  padding: '0 10px',
                  borderRadius: 4,
                  background: 'rgba(0,255,156,0.12)',
                  border: '1px solid rgba(0,255,156,0.35)',
                  color: '#00FF9C',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <Radio size={12} />
                LIVE
              </button>
            )}

            <button
              onClick={handleToggleFullscreen}
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              style={{
                width: 32,
                height: 32,
                borderRadius: 4,
                background: 'transparent',
                border: '1px solid #2a3b3b',
                color: isFullscreen ? '#00E5FF' : '#b0c4c4',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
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

/**
 * PlaybackPlayer Component
 * ========================
 * Dedicated video player for recorded video playback.
 * ONLY displays recorded video - NEVER shows live stream.
 * 
 * Supports:
 * - HTML5 video
 * - HLS streams
 * - MPEG-TS playback URLs
 * - Separate from LivePlayer
 * 
 * Usage:
 *   <PlaybackPlayer
 *     playbackUrl="https://vms.example.com/playback/xyz"
 *     start={new Date('2024-01-15T10:00:00Z')}
 *     end={new Date('2024-01-15T11:00:00Z')}
 *     onError={handleError}
 *   />
 */

import { useRef, useEffect, useState } from 'react';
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
} from 'lucide-react';
import { useTheme } from '../../../context/ThemeContext';

interface PlaybackPlayerProps {
  playbackUrl: string;
  start: Date;
  end: Date;
  autoPlay?: boolean;
  seekTimeSeconds?: number;
  onError?: (error: string) => void;
  onStatusChange?: (status: 'idle' | 'loading' | 'playing' | 'paused' | 'error') => void;
  className?: string;
  style?: React.CSSProperties;
}

type PlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

export default function PlaybackPlayer({
  playbackUrl,
  start,
  end,
  autoPlay = false,
  seekTimeSeconds = 0,
  onError,
  onStatusChange,
  className,
  style,
}: PlaybackPlayerProps) {
  const { theme } = useTheme();
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [status, setStatus] = useState<PlaybackStatus>('idle');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [bufferPercent, setBufferPercent] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);

  // Update status
  const updateStatus = (newStatus: PlaybackStatus) => {
    setStatus(newStatus);
    onStatusChange?.(newStatus);
  };

  // Load metadata
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleLoadedMetadata = () => {
      setDuration(video.duration);
      setError(null);
      updateStatus('paused');
      // Apply seek offset from backend if provided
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
      if (isPlaying) {
        updateStatus('playing');
      } else {
        updateStatus('paused');
      }
    };

    const handleError = () => {
      const errorMsg = video.error?.message || 'Playback error';
      setError(errorMsg);
      setIsPlaying(false);
      updateStatus('error');
      onError?.(errorMsg);
    };

    // Track buffer progress
    const handleProgress = () => {
      if (video.buffered.length > 0) {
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
  }, [isPlaying, onError, onStatusChange, seekTimeSeconds]);

  // Handle playback URL changes
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !playbackUrl) return;

    video.src = playbackUrl;
    video.load();

    if (autoPlay) {
      video.play().catch((err) => {
        console.warn('Autoplay failed:', err);
      });
    }
  }, [playbackUrl, autoPlay]);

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
      // Approximate frame stepping: assume 30fps
      const frameStep = 1 / 30;
      const newTime = direction === 'forward' 
        ? videoRef.current.currentTime + frameStep 
        : videoRef.current.currentTime - frameStep;
      handleSeek(Math.max(0, Math.min(newTime, duration)));
    }
  };

  const handleSpeedChange = () => {
    const speeds = [0.25, 0.5, 1, 1.5, 2, 4, 8, 16];
    const currentIdx = speeds.indexOf(playbackSpeed);
    const nextIdx = (currentIdx + 1) % speeds.length;
    const newSpeed = speeds[nextIdx];
    setPlaybackSpeed(newSpeed);
    if (videoRef.current) {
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
      console.error('Fullscreen error:', err);
    }
  };

  const formatTime = (seconds: number) => {
    if (!isFinite(seconds)) return '00:00:00';
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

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
            onClick={() => {
              setError(null);
              if (videoRef.current) {
                videoRef.current.load();
              }
            }}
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

      {/* Control bar */}
      <div
        style={{
          background: 'linear-gradient(to top, rgba(0,0,0,0.8), transparent)',
          padding: '20px 16px 12px',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        {/* Progress bar with buffer indicator */}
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
          {/* Buffer indicator */}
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
          {/* Progress indicator */}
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
          {/* Scrubber */}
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
            {/* Play/Pause */}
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

            {/* Frame backward */}
            <button
              onClick={() => handleFrameStep('backward')}
              title="Previous frame"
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
              <SkipBack size={14} />
            </button>

            {/* Frame forward */}
            <button
              onClick={() => handleFrameStep('forward')}
              title="Next frame"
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
              <SkipForward size={14} />
            </button>

            {/* Time display */}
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
            {/* Speed */}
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

            {/* Mute */}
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

            {/* Fullscreen */}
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

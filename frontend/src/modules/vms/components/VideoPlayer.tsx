/**
 * VideoPlayer Component
 * =====================
 * WebRTC video player for live camera streams.
 * Falls back to HLS if WebRTC is not available.
 * 
 * Usage:
 *   <VideoPlayer cameraId="81" autoPlay />
 */

import { useRef, useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useTheme } from '../../../context/ThemeContext';
import { useWebRTC, WebRTCStatus } from '../hooks/useWebRTC';

interface VideoPlayerProps {
  cameraId: string;
  autoPlay?: boolean;
  muted?: boolean;
  showControls?: boolean;
  onStatusChange?: (status: WebRTCStatus) => void;
  onError?: (error: string) => void;
  className?: string;
  style?: React.CSSProperties;
}

export default function VideoPlayer({
  cameraId,
  autoPlay = true,
  muted = true,
  showControls = false,
  onStatusChange,
  onError,
  className,
  style,
}: VideoPlayerProps) {
  const { theme } = useTheme();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [showOverlay, setShowOverlay] = useState(true);
  
  const {
    stream,
    status,
    error,
    connect,
    disconnect,
    reconnect,
  } = useWebRTC(cameraId, { autoConnect: autoPlay });
  
  // Attach stream to video element
  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
      setShowOverlay(false);
    }
  }, [stream]);
  
  // Notify parent of status changes
  useEffect(() => {
    onStatusChange?.(status);
  }, [status, onStatusChange]);
  
  // Notify parent of errors
  useEffect(() => {
    if (error) {
      onError?.(error);
    }
  }, [error, onError]);
  
  // Cleanup on unmount
  useEffect(() => {
    return () => {
      disconnect();
    };
  }, [disconnect]);
  
  const handleRetry = () => {
    setShowOverlay(true);
    reconnect();
  };
  
  const StatusIcon = () => {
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
  
  const statusColor = {
    idle: theme.colors.textMuted,
    connecting: '#FFB020',
    connected: '#00FF9C',
    error: '#FF3B3B',
    closed: theme.colors.textMuted,
  }[status];
  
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
          
          <span
            style={{
              fontSize: 12,
              color: statusColor,
              fontWeight: 600,
            }}
          >
            {status === 'connecting' && 'Connecting...'}
            {status === 'idle' && 'Not connected'}
            {status === 'error' && (error || 'Connection failed')}
            {status === 'closed' && 'Disconnected'}
          </span>
          
          {(status === 'error' || status === 'idle' || status === 'closed') && (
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
    </div>
  );
}

/**
 * SnapshotDialog Component
 * ========================
 * Modal overlay displaying a captured camera snapshot with:
 * - Full-resolution image preview
 * - Camera name and capture timestamp
 * - Download button (saves as JPEG with meaningful filename)
 * - Open in New Tab button
 * - Close button / backdrop click to dismiss
 *
 * Designed for dark theme VMS interfaces. Matches existing application styling.
 */

import { useState, useCallback } from 'react';
import {
  X,
  Download,
  ExternalLink,
  Camera,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { useTheme } from '../../../context/ThemeContext';
import {
  type SnapshotResult,
  generateSnapshotFilename,
  downloadSnapshot,
} from '../hooks/useSnapshot';

interface SnapshotDialogProps {
  /** Snapshot data to display (null = dialog hidden) */
  snapshot: SnapshotResult | null;
  /** Called when dialog should close */
  onClose: () => void;
}

export default function SnapshotDialog({ snapshot, onClose }: SnapshotDialogProps) {
  const { theme } = useTheme();
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const handleDownload = useCallback(async () => {
    if (!snapshot || downloading) return;
    setDownloading(true);
    try {
      const filename = generateSnapshotFilename(
        snapshot.cameraName,
        snapshot.capturedAt,
        snapshot.format,
      );
      await downloadSnapshot(snapshot.url, filename);
    } catch (err) {
      console.error('[SnapshotDialog] Download failed:', err);
    } finally {
      setDownloading(false);
    }
  }, [snapshot, downloading]);

  const handleOpenInTab = useCallback(() => {
    if (!snapshot) return;
    if (snapshot.url.startsWith('data:')) {
      const newTab = window.open();
      if (newTab) {
        newTab.document.write(
          `<!DOCTYPE html><html><head><title>${snapshot.cameraName || 'Snapshot'}</title><style>body{margin:0;background:#0e1414;display:flex;align-items:center;justify-content:center;height:100vh;}img{max-width:100%;max-height:100%;object-fit:contain;}</style></head><body><img src="${snapshot.url}" /></body></html>`
        );
        newTab.document.close();
      }
    } else {
      window.open(snapshot.url, '_blank', 'noopener,noreferrer');
    }
  }, [snapshot]);

  // Don't render if no snapshot
  if (!snapshot) return null;

  const captureDate = new Date(snapshot.capturedAt);
  const formattedTime = captureDate.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0, 0, 0, 0.75)',
          zIndex: 9000,
          backdropFilter: 'blur(4px)',
        }}
      />

      {/* Dialog */}
      <div
        style={{
          position: 'fixed',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          zIndex: 9001,
          width: '90vw',
          maxWidth: 900,
          maxHeight: '90vh',
          background: theme.colors.surface,
          border: `1px solid ${theme.colors.border}`,
          borderRadius: 12,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 24px 48px rgba(0, 0, 0, 0.5)',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '14px 20px',
            borderBottom: `1px solid ${theme.colors.border}`,
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Camera size={18} color="#00E5FF" />
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: theme.colors.textPrimary }}>
                {snapshot.cameraName || `Camera ${snapshot.cameraId}`}
              </div>
              <div style={{ fontSize: 11, color: theme.colors.textMuted, marginTop: 2 }}>
                {formattedTime} · {snapshot.format.toUpperCase()}
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            title="Close"
            style={{
              width: 32,
              height: 32,
              borderRadius: 6,
              background: 'transparent',
              border: `1px solid ${theme.colors.border}`,
              color: theme.colors.textMuted,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Image area */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: '#000',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          {/* Loading state */}
          {!imageLoaded && !imageError && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <RefreshCw
                size={32}
                color="#00E5FF"
                style={{ animation: 'spin 1s linear infinite' }}
              />
            </div>
          )}

          {/* Error state */}
          {imageError && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 8,
                color: '#FF6B6B',
              }}
            >
              <AlertTriangle size={32} />
              <span style={{ fontSize: 13 }}>Failed to load snapshot image</span>
            </div>
          )}

          {/* Snapshot image */}
          <img
            src={snapshot.url}
            alt={`Snapshot from ${snapshot.cameraName || snapshot.cameraId}`}
            onLoad={() => setImageLoaded(true)}
            onError={() => setImageError(true)}
            style={{
              maxWidth: '100%',
              maxHeight: '65vh',
              objectFit: 'contain',
              display: imageError ? 'none' : 'block',
              opacity: imageLoaded ? 1 : 0,
              transition: 'opacity 0.2s',
            }}
          />
        </div>

        {/* Footer actions */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 10,
            padding: '12px 20px',
            borderTop: `1px solid ${theme.colors.border}`,
            flexShrink: 0,
          }}
        >
          <button
            onClick={handleOpenInTab}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 16px',
              borderRadius: 6,
              background: 'transparent',
              border: `1px solid ${theme.colors.border}`,
              color: theme.colors.textSecondary,
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <ExternalLink size={14} />
            Open in New Tab
          </button>

          <button
            onClick={handleDownload}
            disabled={downloading}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 16px',
              borderRadius: 6,
              background: 'rgba(0, 229, 255, 0.12)',
              border: '1px solid #00E5FF',
              color: '#00E5FF',
              fontSize: 12,
              fontWeight: 600,
              cursor: downloading ? 'wait' : 'pointer',
              opacity: downloading ? 0.6 : 1,
            }}
          >
            {downloading ? (
              <RefreshCw size={14} style={{ animation: 'spin 1s linear infinite' }} />
            ) : (
              <Download size={14} />
            )}
            {downloading ? 'Saving...' : 'Download'}
          </button>
        </div>
      </div>

      <style>{`
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      `}</style>
    </>
  );
}

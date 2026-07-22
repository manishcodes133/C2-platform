/**
 * useSnapshot Hook
 * ================
 * Manages camera snapshot capture lifecycle:
 * - Triggers snapshot API call
 * - Resolves relative URLs to absolute
 * - Tracks loading/error state
 * - Provides download and open-in-tab utilities
 *
 * Usage:
 *   const { capture, snapshotUrl, loading, error, reset } = useSnapshot();
 *   await capture(cameraId);
 */

import { useState, useCallback, useRef } from 'react';
import { vmsSnapshot, type VMSSnapshot } from '../api';

export interface SnapshotResult {
  /** Absolute URL to the captured image */
  url: string;
  /** Camera identifier */
  cameraId: string;
  /** Camera display name (if provided) */
  cameraName?: string;
  /** ISO timestamp of capture */
  capturedAt: string;
  /** Image format (jpeg, png) */
  format: string;
}

export interface UseSnapshotReturn {
  /** Trigger a snapshot capture */
  capture: (cameraId: string, cameraName?: string) => Promise<void>;
  /** The captured snapshot result (null until captured) */
  snapshot: SnapshotResult | null;
  /** Whether a capture is in progress */
  loading: boolean;
  /** Error message if capture failed */
  error: string | null;
  /** Clear the current snapshot and error state */
  reset: () => void;
}

/**
 * Resolve a relative API path to an absolute URL using the same
 * base URL resolution as the axios instance.
 */
function resolveApiUrl(path: string): string {
  if (!path) return path;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;

  const configuredBase = (import.meta as any).env?.VITE_API_BASE_URL as string | undefined;
  const base = configuredBase && configuredBase.trim().length > 0
    ? configuredBase
    : `${window.location.protocol}//${window.location.hostname}:8000`;

  return `${base}${path.startsWith('/') ? '' : '/'}${path}`;
}

export function useSnapshot(): UseSnapshotReturn {
  const [snapshot, setSnapshot] = useState<SnapshotResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef(false);

  const capture = useCallback(async (cameraId: string, cameraName?: string) => {
    if (loading) return; // Prevent duplicate requests

    setLoading(true);
    setError(null);
    setSnapshot(null);
    abortRef.current = false;

    try {
      const { data } = await vmsSnapshot(cameraId, 'url');

      if (abortRef.current) return;

      const snapshotUrl = data.snapshot_url;
      if (!snapshotUrl) {
        throw new Error('No snapshot URL returned from server');
      }

      // Resolve relative URL to absolute
      const absoluteUrl = resolveApiUrl(snapshotUrl);

      setSnapshot({
        url: absoluteUrl,
        cameraId,
        cameraName,
        capturedAt: data.captured_at,
        format: data.format || 'jpeg',
      });
    } catch (err: unknown) {
      if (abortRef.current) return;

      let message = 'Unable to capture snapshot. Please try again.';
      if (err instanceof Error) {
        if (err.message.includes('timeout') || err.message.includes('ECONNABORTED')) {
          message = 'Snapshot request timed out. Camera may be unavailable.';
        } else if (err.message.includes('401') || err.message.includes('403')) {
          message = 'Unauthorized. Please check your credentials.';
        } else if (err.message.includes('Network Error')) {
          message = 'Network error. Cannot reach the server.';
        } else if (err.message.includes('404')) {
          message = 'Camera not found or snapshot not available.';
        }
      }
      setError(message);
    } finally {
      if (!abortRef.current) {
        setLoading(false);
      }
    }
  }, [loading]);

  const reset = useCallback(() => {
    abortRef.current = true;
    setSnapshot(null);
    setError(null);
    setLoading(false);
  }, []);

  return { capture, snapshot, loading, error, reset };
}

/**
 * Generate a download filename from camera name and timestamp.
 * Example: "Camera_2_2026-07-21_13-35-52.jpeg"
 */
export function generateSnapshotFilename(
  cameraName: string | undefined,
  capturedAt: string,
  format: string,
): string {
  const safeName = (cameraName || 'Camera')
    .replace(/[^a-zA-Z0-9_\- ]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 50);

  const date = new Date(capturedAt);
  const timestamp = date.toISOString()
    .replace('T', '_')
    .replace(/:/g, '-')
    .replace(/\.\d+Z$/, '');

  const ext = format === 'png' ? 'png' : 'jpg';
  return `${safeName}_${timestamp}.${ext}`;
}

/**
 * Trigger a file download from a URL.
 */
export async function downloadSnapshot(url: string, filename: string): Promise<void> {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) throw new Error(`Download failed: ${response.status}`);

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  URL.revokeObjectURL(objectUrl);
}

export default useSnapshot;

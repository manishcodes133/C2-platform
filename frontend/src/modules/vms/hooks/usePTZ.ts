/**
 * usePTZ Hook
 * ===========
 * React hook for PTZ camera control.
 * 
 * Usage:
 *   const { move, stop, zoom, goToPreset, presets, loading } = usePTZ(cameraId);
 *   
 *   // Move camera
 *   await move('up');
 *   await move('left');
 *   await stop();
 *   
 *   // Zoom
 *   await zoom('in');
 *   await zoom('out');
 *   
 *   // Presets
 *   await goToPreset('1');
 */

import { useState, useCallback, useEffect } from 'react';
import axios from '../../../api/axios';

export type PTZDirection = 
  | 'up' | 'down' | 'left' | 'right'
  | 'up-left' | 'up-right' | 'down-left' | 'down-right';

export type ZoomDirection = 'in' | 'out';

export interface PTZPreset {
  id: string;
  name: string;
  is_home?: boolean;
}

export interface PTZStatus {
  camera_id: string;
  pan?: number;
  tilt?: number;
  zoom?: number;
  is_moving?: boolean;
}

interface UsePTZResult {
  // Actions
  move: (direction: PTZDirection) => Promise<void>;
  stop: () => Promise<void>;
  zoom: (direction: ZoomDirection) => Promise<void>;
  zoomStop: () => Promise<void>;
  home: () => Promise<void>;
  goToPreset: (presetId: string) => Promise<void>;
  
  // State
  presets: PTZPreset[];
  status: PTZStatus | null;
  loading: boolean;
  error: string | null;
  
  // Refresh
  refreshPresets: () => Promise<void>;
  refreshStatus: () => Promise<void>;
}

/**
 * PTZ control hook
 */
export function usePTZ(cameraId: string): UsePTZResult {
  const [presets, setPresets] = useState<PTZPreset[]>([]);
  const [status, setStatus] = useState<PTZStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Move camera in direction
  const move = useCallback(async (direction: PTZDirection) => {
    // alert("MOVE: " + direction);
    setLoading(true);
    setError(null);
    
    try {
      await axios.post(`/api/vms/cameras/${cameraId}/ptz/${direction}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'PTZ command failed';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [cameraId]);
  
  // Stop camera movement
  const stop = useCallback(async () => {
    setLoading(true);
    setError(null);
    
    try {
      // alert("clicked");
      await axios.post(`/api/vms/cameras/${cameraId}/ptz/stop`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'PTZ stop failed';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [cameraId]);
  
  // Zoom camera
  const zoom = useCallback(async (direction: ZoomDirection) => {
    setLoading(true);
    setError(null);
    
    const endpoint = direction === 'in' ? 'zoom-in' : 'zoom-out';
    
    try {
      await axios.post(`/api/vms/cameras/${cameraId}/ptz/${endpoint}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Zoom command failed';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [cameraId]);
  
  // Stop zoom
  const zoomStop = useCallback(async () => {
    setLoading(true);
    setError(null);
    
    try {
      await axios.post(`/api/vms/cameras/${cameraId}/ptz/zoom-stop`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Zoom stop failed';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [cameraId]);
  
  // Go to home position
  const home = useCallback(async () => {
    setLoading(true);
    setError(null);
    
    try {
      await axios.post(`/api/vms/cameras/${cameraId}/ptz/home`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'PTZ home failed';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [cameraId]);
  
  // Go to preset
  const goToPreset = useCallback(async (presetId: string) => {
    setLoading(true);
    setError(null);
    
    try {
      await axios.post(`/api/vms/cameras/${cameraId}/ptz/preset/${presetId}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Preset command failed';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [cameraId]);
  
  // Fetch presets
  const refreshPresets = useCallback(async () => {
    try {
      const response = await axios.get<PTZPreset[]>(
        `/api/vms/cameras/${cameraId}/ptz/presets`
      );
      setPresets(response.data || []);
    } catch (err) {
      console.error('Failed to fetch PTZ presets:', err);
      setPresets([]);
    }
  }, [cameraId]);
  
  // Fetch status
  const refreshStatus = useCallback(async () => {
    try {
      const response = await axios.get<PTZStatus>(
        `/api/vms/cameras/${cameraId}/ptz/status`
      );
      setStatus(response.data);
    } catch (err) {
      console.error('Failed to fetch PTZ status:', err);
      setStatus(null);
    }
  }, [cameraId]);
  
  // Load presets on mount
  useEffect(() => {
    refreshPresets();
  }, [refreshPresets]);
  
  return {
    move,
    stop,
    zoom,
    zoomStop,
    home,
    goToPreset,
    presets,
    status,
    loading,
    error,
    refreshPresets,
    refreshStatus,
  };
}

export default usePTZ;
